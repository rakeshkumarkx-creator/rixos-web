import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  DailySpinService,
  computeDailyRoiAmount4,
} from './daily-spin.service';
// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';


const differentialStub = { distributeOnEligibleRoi: async () => [] };
const sameRankStub = {
  creditIfDirectSameRank: async () => ({ eligible: false, reason: 'stub' }),
};

describe('DailySpinService (Stage 2C-2 Unit Tests)', () => {
  it('computes Daily Spin (0.40% - 0.70%) and Automatic ROI (0.50%) on Total Qualifying Investment', () => {
    assert.equal(computeDailyRoiAmount4('1000.0000', 60), '6.0000'); // 0.60% spin
    assert.equal(computeDailyRoiAmount4('1000.0000', 50), '5.0000'); // 0.50% auto ROI
    assert.equal(computeDailyRoiAmount4('1600.0000', 40), '6.4000'); // 0.40% min spin
    assert.equal(computeDailyRoiAmount4('1600.0000', 70), '11.2000'); // 0.70% max spin

    assert.throws(() => computeDailyRoiAmount4('1000.0000', 39), BadRequestException);
    assert.throws(() => computeDailyRoiAmount4('1000.0000', 71), BadRequestException);
  });

  it('credits Spin ROI once per day on Total Active Investment and blocks duplicate spin on same day', async () => {
    const spinCycles = new Map<string, Record<string, unknown>>();
    let capInputAmount = '';

    const txMock = {
      spinCycle: {
        findUnique: async ({
          where,
        }: {
          where: { userId_roiDate: { userId: string; roiDate: string } };
        }) => spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
        count: async () => spinCycles.size,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `spin-${spinCycles.size + 1}`, ...data };
          spinCycles.set(`${data.userId}:${data.roiDate}`, row);
          return row;
        },
      },
      user: {
        findUnique: async () => ({ id: 'u1', isActive: true }),
      },
      memberPackage: {
        findMany: async () => [
          { id: 'pkg-1', amountUsdt: { toString: () => '400.00' } },
          { id: 'pkg-2', amountUsdt: { toString: () => '600.00' } },
        ],
      },
    };

    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => {
        capInputAmount = input.requestedAmountUsdt;
        return {
          deduplicated: false,
          creditedUsdt: input.requestedAmountUsdt,
          overflowUsdt: '0.0000',
          cappedOut: false,
          capSummary: { remainingCapUsdt: '2994.0000' },
        };
      },
    };

    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);
    const res = await service.performDailySpin({
      userId: 'u1',
      roiDate: '2026-12-17',
      actorId: 'u1',
      spinBpsOverride: 60, // 0.60% on $400 + $600 = $1000 -> $6.0000
    });

    assert.equal(res.deduplicated, false);
    assert.equal(capInputAmount, '6.0000');
    assert.equal(res.spinCycle.roiSource, 'SPIN');

    await assert.rejects(
      () =>
        service.performDailySpin({
          userId: 'u1',
          roiDate: '2026-12-17',
          actorId: 'u1',
          spinBpsOverride: 50,
        }),
      ConflictException,
    );
  });

  it('rejects spin when ROI is blocked for the member, crediting nothing', async () => {
    const spinCycles = new Map<string, Record<string, unknown>>();
    let capCalls = 0;
    const txMock = {
      spinCycle: {
        findUnique: async ({
          where,
        }: {
          where: { userId_roiDate: { userId: string; roiDate: string } };
        }) => spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
        count: async () => spinCycles.size,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `spin-${spinCycles.size + 1}`, ...data };
          spinCycles.set(`${data.userId}:${data.roiDate}`, row);
          return row;
        },
      },
      user: {
        findUnique: async () => ({ id: 'u1', isActive: true, isRoiBlocked: true }),
      },
      memberPackage: {
        findMany: async () => [
          { id: 'pkg-1', amountUsdt: { toString: () => '1000.00' }, nextSpinAt: new Date(Date.now() - 1000) },
        ],
      },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => {
        capCalls += 1;
        return {
          deduplicated: false,
          creditedUsdt: input.requestedAmountUsdt,
          overflowUsdt: '0.0000',
          cappedOut: false,
          capSummary: { remainingCapUsdt: '2994.0000' },
        };
      },
    };
    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);

    await assert.rejects(
      () => service.performDailySpin({ userId: 'u1', roiDate: '2026-12-19', actorId: 'u1', spinBpsOverride: 50 }),
      /ROI is blocked/,
    );
    assert.equal(spinCycles.size, 0);
    assert.equal(capCalls, 0);
  });

  it('rejects spin before nextSpinAt and allows spin once nextSpinAt is reached', async () => {
    const spinCycles = new Map<string, Record<string, unknown>>();
    let capCalls = 0;
    let nextSpinAt = new Date(Date.now() + 60 * 60 * 1000); // 1h in the future
    const txMock = {
      spinCycle: {
        findUnique: async ({
          where,
        }: {
          where: { userId_roiDate: { userId: string; roiDate: string } };
        }) => spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
        count: async () => spinCycles.size,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `spin-${spinCycles.size + 1}`, ...data };
          spinCycles.set(`${data.userId}:${data.roiDate}`, row);
          return row;
        },
      },
      user: {
        findUnique: async () => ({ id: 'u1', isActive: true }),
      },
      memberPackage: {
        findMany: async () => [
          { id: 'pkg-1', amountUsdt: { toString: () => '1000.00' }, nextSpinAt },
        ],
      },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => {
        capCalls += 1;
        return {
          deduplicated: false,
          creditedUsdt: input.requestedAmountUsdt,
          overflowUsdt: '0.0000',
          cappedOut: false,
          capSummary: { remainingCapUsdt: '2994.0000' },
        };
      },
    };
    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);

    // Early spin: rejected, nothing recorded, cap never called.
    await assert.rejects(
      () => service.performDailySpin({ userId: 'u1', roiDate: '2026-12-18', actorId: 'u1', spinBpsOverride: 50 }),
      BadRequestException,
    );
    assert.equal(spinCycles.size, 0);
    assert.equal(capCalls, 0);

    // Once nextSpinAt is reached, the same spin succeeds exactly once.
    nextSpinAt = new Date(Date.now() - 1000);
    const res = await service.performDailySpin({ userId: 'u1', roiDate: '2026-12-18', actorId: 'u1', spinBpsOverride: 50 });
    assert.equal(res.deduplicated, false);
    assert.equal(capCalls, 1);
    assert.equal(spinCycles.size, 1);
  });

  it('wires Differential and Same-Rank Extra into the spin tx on ACTUAL credited ROI base', async () => {
    const spinCycles = new Map<string, Record<string, unknown>>();
    const txMock = {
      spinCycle: {
        findUnique: async ({
          where,
        }: {
          where: { userId_roiDate: { userId: string; roiDate: string } };
        }) => spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
        count: async () => spinCycles.size,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `spin-${spinCycles.size + 1}`, ...data };
          spinCycles.set(`${data.userId}:${data.roiDate}`, row);
          return row;
        },
      },
      user: { findUnique: async () => ({ id: 'u1', isActive: true }) },
      memberPackage: {
        findMany: async () => [{ id: 'pkg-1', amountUsdt: { toString: () => '1000.00' } }],
      },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => ({
        deduplicated: false,
        creditedUsdt: '4.0000', // partial credit (requested 6.0000, capped)
        overflowUsdt: '2.0000',
        cappedOut: false,
        capSummary: {},
      }),
    };
    const diffCalls: Array<Record<string, unknown>> = [];
    const sameRankCalls: Array<Record<string, unknown>> = [];
    const genCalls: Array<Record<string, unknown>> = [];
    const differentialMock = {
      distributeOnEligibleRoi: async (input: Record<string, unknown>) => {
        diffCalls.push(input);
        return [];
      },
    };
    const sameRankMock = {
      creditIfDirectSameRank: async (input: Record<string, unknown>) => {
        sameRankCalls.push(input);
        return { eligible: false };
      },
    };
    const generationMock = {
      distributeOnSpinCycle: async (input: Record<string, unknown>) => {
        genCalls.push(input);
        return [];
      },
    };

    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialMock as never, sameRankMock as never, generationMock as never);
    await service.performDailySpin({ userId: 'u1', roiDate: '2026-12-18', actorId: 'u1', spinBpsOverride: 60 });

    assert.equal(diffCalls.length, 1);
    assert.equal(diffCalls[0].eligibleRoiBaseUsdt, '4.0000'); // actual credited, not requested 6.0000
    assert.equal(diffCalls[0].referenceKey, 'daily-roi:u1:2026-12-18');
    assert.equal(sameRankCalls.length, 1);
    assert.equal(sameRankCalls[0].eligibleRoiBaseUsdt, '4.0000');
    assert.equal(genCalls.length, 1);
    assert.equal(genCalls[0].roiAmountUsdt, '4.0000');
  });

  it('Automatic 0.50% ROI scheduler excludes members who already spun and credits others once', async () => {
    const spinCycles = new Map<string, Record<string, unknown>>([
      [
        'u-spun:2026-12-17',
        {
          id: 'spin-existing',
          userId: 'u-spun',
          roiDate: '2026-12-17',
          roiSource: 'SPIN',
          roiAmount: { toString: () => '6.0000' },
        },
      ],
    ]);

    const txMock = {
      spinCycle: {
        findUnique: async ({
          where,
        }: {
          where: { userId_roiDate: { userId: string; roiDate: string } };
        }) => spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
        count: async () => spinCycles.size,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `spin-${spinCycles.size + 1}`, ...data };
          spinCycles.set(`${data.userId}:${data.roiDate}`, row);
          return row;
        },
      },
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          isActive: true,
        }),
      },
      memberPackage: {
        findMany: async () => [
          { id: 'pkg-auto', amountUsdt: { toString: () => '1000.00' } },
        ],
      },
    };

    const prismaMock = {
      user: {
        findMany: async () => [{ id: 'u-auto' }],
      },
      auditLog: {
        create: async () => ({ id: 'audit-batch' }),
      },
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => ({
        deduplicated: false,
        creditedUsdt: input.requestedAmountUsdt,
        overflowUsdt: '0.0000',
        cappedOut: false,
        capSummary: { remainingCapUsdt: '2995.0000' },
      }),
      getMemberCapSummary: async () => ({ remainingCapUsdt: '2995.0000' }),
    };

    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);
    const batch = await service.runAutoDailyRoiBatch({
      roiDate: '2026-12-17',
      actorId: 'admin-1',
    });

    assert.equal(batch.eligibleCount, 1);
    assert.equal(batch.creditedCount, 1);
    assert.equal(batch.skippedCount, 0);
    assert.equal(batch.failedCount, 0);
    assert.equal(spinCycles.get('u-auto:2026-12-17')?.roiSource, 'AUTO_ROI');
    assert.equal(spinCycles.get('u-auto:2026-12-17')?.roiAmount, '5.0000');
  });

  it('continues Auto ROI batch when one member fails, tracks failedMembers, and writes AuditLog', async () => {
    let auditCreated = false;
    const txOk = {
      spinCycle: {
        findUnique: async () => null,
        count: async () => 0,
        create: async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'spin-ok',
          ...data,
        }),
      },
      user: {
        findUnique: async () => ({ id: 'u-ok', isActive: true }),
      },
      memberPackage: {
        findMany: async () => [{ id: 'pkg-ok', amountUsdt: { toString: () => '1000.00' } }],
      },
    };

    let callIdx = 0;
    const prismaMock = {
      user: {
        findMany: async () => [{ id: 'u-fail' }, { id: 'u-ok' }],
      },
      auditLog: {
        create: async ({ data }: { data: { afterState: { failedCount: number; creditedCount: number } } }) => {
          auditCreated = true;
          assert.equal(data.afterState.failedCount, 1);
          assert.equal(data.afterState.creditedCount, 1);
          return { id: 'audit-partial' };
        },
      },
      $transaction: async (fn: (tx: typeof txOk) => Promise<unknown>) => {
        callIdx += 1;
        if (callIdx === 1) {
          throw new Error('Simulated member DB failure');
        }
        return fn(txOk);
      },
    };

    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => ({
        deduplicated: false,
        creditedUsdt: input.requestedAmountUsdt,
        overflowUsdt: '0.0000',
        cappedOut: false,
        capSummary: { remainingCapUsdt: '2995.0000' },
      }),
    };

    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);
    const batch = await service.runAutoDailyRoiBatch({
      roiDate: '2026-12-17',
      actorId: 'admin-1',
    });

    assert.equal(batch.eligibleCount, 2);
    assert.equal(batch.creditedCount, 1);
    assert.equal(batch.failedCount, 1);
    assert.deepEqual(batch.successfulMembers, ['u-ok']);
    assert.equal(batch.failedMembers[0].userId, 'u-fail');
    assert.equal(auditCreated, true);
  });

  it('throws clear error when SYSTEM_ACTOR_ID is missing for scheduler tick and skips when advisory lock is held', async () => {
    const prevActor = process.env.SYSTEM_ACTOR_ID;
    delete process.env.SYSTEM_ACTOR_ID;

    let usedXactLock = false;
    const prismaMock = {
      $transaction: async (
        fn: (tx: { $queryRaw: (strings: TemplateStringsArray) => Promise<Array<{ locked: boolean }>> }) => Promise<unknown>,
      ) =>
        fn({
          $queryRaw: async (strings: TemplateStringsArray) => {
            usedXactLock = strings.join('').includes('pg_try_advisory_xact_lock');
            return [{ locked: false }];
          },
        }),
    };
    const service = new DailySpinService(prismaMock as never, {} as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);

    await assert.rejects(
      () => service.runScheduledAutoRoiTick('2026-12-17'),
      /SYSTEM_ACTOR_ID is missing/,
    );

    process.env.SYSTEM_ACTOR_ID = 'sys-actor-1';
    const lockedRes = await service.runScheduledAutoRoiTick('2026-12-17');
    assert.equal(usedXactLock, true);
    assert.equal((lockedRes as { skippedDueToLock?: boolean }).skippedDueToLock, true);

    if (prevActor === undefined) {
      delete process.env.SYSTEM_ACTOR_ID;
    } else {
      process.env.SYSTEM_ACTOR_ID = prevActor;
    }
  });

  it('reports actual credited ROI from IncomeLedger on dedup for full, partial, and 100% capped cases', async () => {
    const cases = [
      {
        name: 'full credit',
        ledger: { incomeAmount: { toString: () => '5.0000' }, capAppliedAmount: { toString: () => '0.0000' } },
        overflow: null,
        expectedCredited: '5.0000',
        expectedOverflow: '0.0000',
      },
      {
        name: 'partial credit',
        ledger: { incomeAmount: { toString: () => '2.0000' }, capAppliedAmount: { toString: () => '3.0000' } },
        overflow: null,
        expectedCredited: '2.0000',
        expectedOverflow: '3.0000',
      },
      {
        name: '100% capped',
        ledger: null,
        overflow: { incomeAmount: { toString: () => '5.0000' } },
        expectedCredited: '0.0000',
        expectedOverflow: '5.0000',
      },
    ];

    for (const c of cases) {
      const txMock = {
        spinCycle: {
          findUnique: async () => ({
            id: 'spin-1',
            idempotencyKey: 'daily-roi:u1:2026-12-17',
            roiAmount: { toString: () => '5.0000' },
          }),
        },
        incomeLedger: {
          findUnique: async ({ where }: { where: { lockKey: string } }) =>
            where.lockKey.endsWith(':overflow') ? c.overflow : c.ledger,
        },
      };

      const prismaMock = {
        user: { findMany: async () => [{ id: 'u1' }] },
        auditLog: { create: async () => ({ id: 'a1' }) },
        $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
      };
      const cappingMock = {
        getMemberCapSummary: async () => ({ remainingCapUsdt: '0.0000' }),
      };

      const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);
      const res = await service['creditDailyRoi']({
        userId: 'u1',
        roiDate: '2026-12-17',
        roiSource: 'AUTO_ROI',
        bps: 50,
        actorId: 'admin-1',
        rejectIfAlreadyCredited: false,
      });

      assert.equal(res.deduplicated, true, c.name);
      assert.equal(res.capResult.creditedUsdt, c.expectedCredited, c.name);
      assert.equal(res.capResult.overflowUsdt, c.expectedOverflow, c.name);
    }
  });

  it('demo account: first spin may bypass nextSpinAt, repeats same day return existing result with zero new credit', async () => {
    const spinCycles = new Map<string, Record<string, unknown>>();
    let capCalls = 0;
    const txMock = {
      spinCycle: {
        findUnique: async ({ where }: { where: { userId_roiDate: { userId: string; roiDate: string } } }) =>
          spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
        count: async () => spinCycles.size,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `spin-${spinCycles.size + 1}`, ...data };
          spinCycles.set(`${data.userId}:${data.roiDate}`, row);
          return row;
        },
      },
      user: { findUnique: async () => ({ id: 'demo-1', isActive: true }) },
      memberPackage: {
        findMany: async () => [
          { id: 'pkg-1', amountUsdt: { toString: () => '1000.00' }, nextSpinAt: new Date(Date.now() + 60 * 60 * 1000) },
        ],
      },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
      user: {
        findUnique: async () => ({ username: 'demo-member', email: 'demo-member@rixos.local', role: 'MEMBER' }),
      },
      spinCycle: {
        findUnique: async ({ where }: { where: { userId_roiDate: { userId: string; roiDate: string } } }) =>
          spinCycles.get(`${where.userId_roiDate.userId}:${where.userId_roiDate.roiDate}`) ?? null,
      },
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => {
        capCalls += 1;
        return {
          deduplicated: false,
          creditedUsdt: input.requestedAmountUsdt,
          overflowUsdt: '0.0000',
          cappedOut: false,
          capSummary: { remainingCapUsdt: '2994.0000' },
        };
      },
      getMemberCapSummary: async () => ({ remainingCapUsdt: '2994.0000' }),
    };
    const service = new DailySpinService(prismaMock as never, cappingMock as never, differentialStub as never, sameRankStub as never, { distributeOnSpinCycle: async () => [] } as never);

    const first = await service.performDailySpin({ userId: 'demo-1', roiDate: '2026-12-18', actorId: 'demo-1', spinBpsOverride: 60 });
    assert.equal(first.deduplicated, false);
    assert.equal(capCalls, 1);
    assert.equal(spinCycles.size, 1);

    const repeat = await service.performDailySpin({ userId: 'demo-1', roiDate: '2026-12-18', actorId: 'demo-1', spinBpsOverride: 50 });
    assert.equal(repeat.deduplicated, true);
    assert.equal((repeat as { demoRepeat?: boolean }).demoRepeat, true);
    assert.equal(repeat.capResult.creditedUsdt, '0.0000');
    assert.equal(repeat.spinCycle.id, first.spinCycle.id);
    assert.equal(capCalls, 1);
    assert.equal(spinCycles.size, 1);
  });
});
