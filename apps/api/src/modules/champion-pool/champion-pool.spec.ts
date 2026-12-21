import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Role } from '@prisma/client';
// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';

import { ROLES_KEY } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  AdminChampionPoolController,
  ChampionPoolController,
} from './champion-pool.controller';
import {
  ChampionPoolService,
  computeWithdrawalSplit4,
} from './champion-pool.service';
import {
  AdminWithdrawalsController,
  WithdrawalsController,
} from '../withdrawals/withdrawals.controller';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';

describe('Leadership Champion Pool & 90/5/5 Withdrawals', () => {
  it('1. computes exact 90% / 5% / 5% withdrawal split with 4-decimal precision', () => {
    const split = computeWithdrawalSplit4('100.0000');
    assert.equal(split.grossAmountUsdt, '100.0000');
    assert.equal(split.netUserAmountUsdt, '90.0000');
    assert.equal(split.poolFeeUsdt, '5.0000');
    assert.equal(split.companyFeeUsdt, '5.0000');

    const oddSplit = computeWithdrawalSplit4('33.3333');
    assert.equal(oddSplit.poolFeeUsdt, '1.6666');
    assert.equal(oddSplit.companyFeeUsdt, '1.6666');
    assert.equal(oddSplit.netUserAmountUsdt, '30.0001');
  });

  it('2. starts 100-day collection on first contribution and prevents duplicate contributions', async () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const contributions = new Map<string, Record<string, unknown>>();
    const cycleState = {
      id: 'cycle-1',
      cycleNumber: 1,
      status: 'AWAITING_FIRST_CONTRIBUTION',
      totalCollected: '0.0000',
      startedAt: null as Date | null,
      endsAt: null as Date | null,
    };

    const txMock = {
      championPoolContribution: {
        findUnique: async ({
          where,
        }: {
          where: { idempotencyKey?: string; withdrawalId?: string };
        }) => {
          if (where.idempotencyKey) return contributions.get(where.idempotencyKey) ?? null;
          if (where.withdrawalId) {
            return (
              Array.from(contributions.values()).find(
                (c) => c.withdrawalId === where.withdrawalId,
              ) ?? null
            );
          }
          return null;
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          contributions.set(String(data.idempotencyKey), data);
          return data;
        },
      },
      championPoolCycle: {
        findFirst: async () => cycleState,
        update: async ({
          data,
        }: {
          data: {
            status: string;
            startedAt: Date;
            endsAt: Date;
            totalCollected: { increment: string };
          };
        }) => {
          cycleState.status = data.status;
          cycleState.startedAt = data.startedAt;
          cycleState.endsAt = data.endsAt;
          cycleState.totalCollected = (
            Number(cycleState.totalCollected) + Number(data.totalCollected.increment)
          ).toFixed(4);
          return cycleState;
        },
      },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };

    const svc = new ChampionPoolService(prismaMock as never, {} as never);
    const r1 = await svc.recordWithdrawalContribution({
      withdrawalId: 'wd-1',
      poolFeeUsdt: '5.0000',
      idempotencyKey: 'pool-contrib:wd-1',
      now,
    });
    assert.equal(r1.deduplicated, false);
    assert.equal(cycleState.status, 'COLLECTING');
    assert.equal(cycleState.totalCollected, '5.0000');
    assert.equal(
      cycleState.endsAt?.toISOString(),
      new Date(now.getTime() + 100 * 24 * 60 * 60 * 1000).toISOString(),
    );

    const r2 = await svc.recordWithdrawalContribution({
      withdrawalId: 'wd-1',
      poolFeeUsdt: '5.0000',
      idempotencyKey: 'pool-contrib:wd-1',
      now,
    });
    assert.equal(r2.deduplicated, true);
    assert.equal(cycleState.totalCollected, '5.0000');
  });

  it('3. blocks pool distribution before Day 100 ends', async () => {
    const startedAt = new Date('2026-12-01T00:00:00Z');
    const endsAt = new Date(startedAt.getTime() + 100 * 24 * 60 * 60 * 1000);
    const prismaMock = {
      $transaction: async (fn: (tx: Record<string, unknown>) => Promise<unknown>) =>
        fn({
          championPoolPayout: { findUnique: async () => null },
          championPoolCycle: {
            findUnique: async () => ({
              id: 'cycle-1',
              cycleNumber: 1,
              status: 'COLLECTING',
              totalCollected: '250.0000',
              startedAt,
              endsAt,
              payouts: [],
            }),
          },
        }),
    };
    const svc = new ChampionPoolService(prismaMock as never, {} as never);
    await assert.rejects(
      () =>
        svc.approveAndReleaseCycle({
          cycleId: 'cycle-1',
          adminId: 'admin-1',
          idempotencyKey: 'rel-early',
          now: new Date(startedAt.getTime() + 99 * 24 * 60 * 60 * 1000),
        }),
      BadRequestException,
    );
  });

  it('4. identifies single highest active rank winner, allocates 100%, logs AuditLog, and blocks duplicate release', async () => {
    const startedAt = new Date('2026-09-01T00:00:00Z');
    const endsAt = new Date(startedAt.getTime() + 100 * 24 * 60 * 60 * 1000);
    const releaseTime = new Date(endsAt.getTime() + 1000);
    const payouts: Array<Record<string, unknown>> = [];
    const audits: Array<Record<string, unknown>> = [];
    const ledgers: Array<Record<string, unknown>> = [];
    let cycleStatus = 'COLLECTING';
    let nextCycleCreated = false;

    const txMock = {
      championPoolPayout: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          payouts.push(data);
          return { id: 'payout-1', ...data };
        },
      },
      championPoolCycle: {
        findUnique: async () => ({
          id: 'cycle-1',
          cycleNumber: 1,
          status: cycleStatus,
          totalCollected: '500.0000',
          startedAt,
          endsAt,
          payouts,
        }),
        findFirst: async () => null,
        create: async () => {
          nextCycleCreated = true;
          return { id: 'cycle-2', cycleNumber: 2 };
        },
        update: async ({ data }: { data: { status: string } }) => {
          cycleStatus = data.status;
          return { id: 'cycle-1', status: cycleStatus };
        },
      },
      user: {
        findMany: async () => [
          { id: 'leader-top', email: 'top@rixos.io', differentialRankId: 7, createdAt: startedAt },
          { id: 'leader-mid', email: 'mid@rixos.io', differentialRankId: 5, createdAt: startedAt },
        ],
      },
      legBusinessUsdtLedger: {
        findMany: async () => [{ businessAmountUsdt: '250000.00' }],
      },
      systemTreasuryWallet: { upsert: async () => ({}) },
      wallet: { upsert: async () => ({}) },
      incomeLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          ledgers.push(data);
          return data;
        },
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          audits.push(data);
          return data;
        },
      },
    };

    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-pool-1' } }),
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };

    const svc = new ChampionPoolService(prismaMock as never, doubleEntryMock as never);
    const res = await svc.approveAndReleaseCycle({
      cycleId: 'cycle-1',
      adminId: 'admin-1',
      idempotencyKey: 'rel-1',
      now: releaseTime,
    });

    assert.equal(res.deduplicated, false);
    assert.equal(payouts.length, 1); // Single winner only
    assert.equal(payouts[0].userId, 'leader-top');
    assert.equal(payouts[0].rankPosition, 1);
    assert.equal(payouts[0].splitPct, '100.00');
    assert.equal(payouts[0].amountUsdt, '500.0000');
    assert.equal(ledgers[0].incomeType, 'CHAMPION_POOL_PAYOUT');
    // P1 §7: payout is exempt from the normal earnings cap (100% credited, no cap applied).
    assert.equal(ledgers[0].capAppliedAmount, '0.0000');
    assert.equal(ledgers[0].incomeAmount, '500.0000');
    assert.equal(audits[0].action, 'CHAMPION_POOL_RELEASED');
    assert.equal(cycleStatus, 'RELEASED');
    assert.equal(nextCycleCreated, true);

    await assert.rejects(
      () =>
        svc.approveAndReleaseCycle({
          cycleId: 'cycle-1',
          adminId: 'admin-1',
          idempotencyKey: 'rel-different-key',
          now: releaseTime,
        }),
      ConflictException,
    );
  });

  it('5. WithdrawalsService settles 90/5/5 and records 5% contribution in ChampionPoolService', async () => {
    const poolCalls: Array<{ withdrawalId: string; poolFeeUsdt: string }> = [];
    const wdRow = {
      id: 'wd-99',
      userId: 'u1',
      grossAmount: { toString: () => '200.0000' },
      netUserAmount: { toString: () => '180.0000' },
      companyFee: { toString: () => '10.0000' },
      poolFee: { toString: () => '10.0000' },
      status: 'PENDING',
    };
    const prismaMock = {
      $transaction: async (fn: (tx: Record<string, unknown>) => Promise<unknown>) =>
        fn({
          withdrawalRequest: {
            findFirst: async () => null,
            findUnique: async () => wdRow,
            update: async ({ data }: { data: { status: string } }) => ({
              ...wdRow,
              status: data.status,
            }),
          },
          systemTreasuryWallet: { upsert: async () => ({}) },
          auditLog: { create: async () => ({}) },
        }),
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-wd-1' } }),
    };
    const poolMock = {
      recordWithdrawalContribution: async (input: {
        withdrawalId: string;
        poolFeeUsdt: string;
      }) => {
        poolCalls.push(input);
        return { deduplicated: false };
      },
    };

    const wdSvc = new WithdrawalsService(
      prismaMock as never,
      doubleEntryMock as never,
      poolMock as never,
    );
    const res = await wdSvc.approveWithdrawal({
      withdrawalId: 'wd-99',
      adminId: 'admin-1',
      txHash: `0x${'a'.repeat(64)}`,
    });

    assert.equal(res.deduplicated, false);
    assert.equal(poolCalls.length, 1);
    assert.equal(poolCalls[0].withdrawalId, 'wd-99');
    assert.equal(poolCalls[0].poolFeeUsdt, '10.0000');
  });

  it('6. freezes Day-100 winner snapshot and ignores post-Day-100 rank changes on admin release', async () => {
    const startedAt = new Date('2026-09-01T00:00:00Z');
    const day100 = new Date(startedAt.getTime() + 100 * 24 * 60 * 60 * 1000);
    const postDay100 = new Date(day100.getTime() + 2 * 24 * 60 * 60 * 1000);

    let activeHighestUserId = 'leader-day100';
    let createdNextCycle = false;
    const cycleState: Record<string, unknown> = {
      id: 'cycle-100',
      cycleNumber: 1,
      status: 'COLLECTING',
      totalCollected: '250.0000',
      startedAt,
      endsAt: day100,
      frozenWinnerUserId: null,
      frozenWinnerRankId: null,
      frozenWinnerRankName: null,
      frozenWinnerBusinessUsdt: null,
      frozenAt: null,
      payouts: [],
    };
    const users = new Map<string, { id: string; email: string; differentialRankId: number }>([
      ['leader-day100', { id: 'leader-day100', email: 'day100@rixos.io', differentialRankId: 4 }],
      ['leader-late', { id: 'leader-late', email: 'late@rixos.io', differentialRankId: 6 }],
    ]);

    const txMock: Record<string, unknown> = {
      championPoolCycle: {
        findMany: async () => (cycleState.status === 'COLLECTING' ? [cycleState] : []),
        findUnique: async () => cycleState,
        findFirst: async ({ where }: { where?: { status?: { in?: string[] } } }) => {
          if (where?.status?.in) return null;
          return { cycleNumber: 1 };
        },
        create: async ({ data }: { data: { cycleNumber: number; status: string } }) => {
          createdNextCycle = true;
          return { id: 'cycle-101', ...data };
        },
        update: async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(cycleState, data);
          return cycleState;
        },
      },
      championPoolPayout: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      user: {
        findMany: async () => [users.get(activeHighestUserId)!],
        findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
      },
      legBusinessUsdtLedger: {
        findMany: async () => [{ businessAmountUsdt: '25000.0000' }],
      },
      systemTreasuryWallet: { upsert: async () => ({}) },
      wallet: { upsert: async () => ({}) },
      incomeLedger: { create: async ({ data }: { data: Record<string, unknown> }) => data },
      auditLog: { create: async () => ({}) },
    };

    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-freeze-rel' } }),
    };

    const svc = new ChampionPoolService(prismaMock as never, doubleEntryMock as never);
    await svc.freezeExpiredCycles(day100);

    assert.equal(cycleState.status, 'PENDING_ADMIN_APPROVAL');
    assert.equal(cycleState.frozenWinnerUserId, 'leader-day100');
    assert.equal(createdNextCycle, true);

    // Simulate another member overtaking rank after Day 100
    activeHighestUserId = 'leader-late';

    const releaseRes = await svc.approveAndReleaseCycle({
      cycleId: 'cycle-100',
      adminId: 'admin-1',
      idempotencyKey: 'rel-100',
      now: postDay100,
    });

    assert.equal(releaseRes.deduplicated, false);
    assert.equal((releaseRes.winner as { userId: string }).userId, 'leader-day100');
    assert.equal(cycleState.status, 'RELEASED');
  });

  it('7. WithdrawalsService.rejectWithdrawal refunds 100% escrow, writes AuditLog, and prevents double refund', async () => {
    const wdRow = {
      id: 'wd-reject-1',
      userId: 'u1',
      grossAmount: { toString: () => '150.0000' },
      status: 'PENDING',
    };
    let walletCredited = '0.0000';
    let escrowDecremented = '0.0000';
    let auditCreated = false;
    let poolContribCount = 0;

    const prismaMock = {
      $transaction: async (fn: (tx: Record<string, unknown>) => Promise<unknown>) =>
        fn({
          withdrawalRequest: {
            findUnique: async () => wdRow,
            update: async ({ data }: { data: { status: string } }) => {
              wdRow.status = data.status;
              return wdRow;
            },
          },
          systemTreasuryWallet: {
            upsert: async ({ update }: { update: { balance: { decrement: string } } }) => {
              escrowDecremented = update.balance.decrement;
              return {};
            },
          },
          wallet: {
            update: async ({ data }: { data: { mainUsdtBalance: { increment: string } } }) => {
              walletCredited = data.mainUsdtBalance.increment;
              return {};
            },
          },
          auditLog: {
            create: async () => {
              auditCreated = true;
              return {};
            },
          },
        }),
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-wd-refund-1' } }),
    };
    const poolMock = {
      recordWithdrawalContribution: async () => {
        poolContribCount += 1;
        return { deduplicated: false };
      },
    };

    const wdSvc = new WithdrawalsService(
      prismaMock as never,
      doubleEntryMock as never,
      poolMock as never,
    );

    const res1 = await wdSvc.rejectWithdrawal({
      withdrawalId: 'wd-reject-1',
      adminId: 'admin-1',
      reason: 'Invalid BEP-20 destination address',
    });
    assert.equal(res1.deduplicated, false);
    assert.equal(walletCredited, '150.0000');
    assert.equal(escrowDecremented, '150.0000');
    assert.equal(auditCreated, true);
    assert.equal(poolContribCount, 0);

    // Second rejection call must deduplicate without double refund
    const res2 = await wdSvc.rejectWithdrawal({
      withdrawalId: 'wd-reject-1',
      adminId: 'admin-1',
      reason: 'Duplicate reject attempt',
    });
    assert.equal(res2.deduplicated, true);
  });

  it('8. Security & Authorization: RolesGuard blocks MEMBER from Admin Champion Pool & Withdrawal endpoints', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);

    const checkAccess = (
      controllerClass: Function,
      methodName: string,
      role: Role,
    ) => {
      const proto = controllerClass.prototype as Record<string, unknown>;
      const handler = proto[methodName] as Function;
      const ctx = {
        getHandler: () => handler,
        getClass: () => controllerClass,
        switchToHttp: () => ({
          getRequest: () => ({ user: { userId: 'u-test', role } }),
        }),
      };
      return guard.canActivate(ctx as never);
    };

    assert.equal(
      reflector.getAllAndOverride(ROLES_KEY, [
        AdminChampionPoolController.prototype.releaseCycle,
        AdminChampionPoolController,
      ])?.includes(Role.MEMBER),
      false,
    );
    assert.throws(() => checkAccess(AdminChampionPoolController, 'releaseCycle', Role.MEMBER), ForbiddenException);
    assert.throws(() => checkAccess(AdminChampionPoolController, 'getAdminStatus', Role.MEMBER), ForbiddenException);
    assert.equal(checkAccess(AdminChampionPoolController, 'releaseCycle', Role.SUPER_ADMIN), true);
    assert.equal(checkAccess(ChampionPoolController, 'getStatus', Role.MEMBER), true);

    assert.throws(() => checkAccess(AdminWithdrawalsController, 'rejectWithdrawal', Role.MEMBER), ForbiddenException);
    assert.throws(() => checkAccess(AdminWithdrawalsController, 'approveWithdrawal', Role.MEMBER), ForbiddenException);
    assert.equal(checkAccess(AdminWithdrawalsController, 'rejectWithdrawal', Role.SUPER_ADMIN), true);
    assert.equal(checkAccess(WithdrawalsController, 'requestWithdrawal', Role.MEMBER), true);
  });

  it('9. P1 requestWithdrawal validates minimum/balance/address, holds balanced escrow, and deduplicates by idempotencyKey', async () => {
    const withdrawalsByKey = new Map<string, Record<string, unknown>>();
    const batches: Array<Record<string, unknown>> = [];
    let walletBalance = '500.0000';
    let seq = 1;

    const txMock = {
      withdrawalRequest: {
        findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
          withdrawalsByKey.get(where.idempotencyKey) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `wd-req-${seq++}`, ...data };
          withdrawalsByKey.set(String(data.idempotencyKey), row);
          return row;
        },
      },
      wallet: {
        findUnique: async () => ({ userId: 'u1', mainUsdtBalance: walletBalance }),
        update: async ({ data }: { data: { mainUsdtBalance: { decrement: string } } }) => {
          walletBalance = (Number(walletBalance) - Number(data.mainUsdtBalance.decrement)).toFixed(4);
          return { userId: 'u1', mainUsdtBalance: walletBalance };
        },
      },
      systemTreasuryWallet: { upsert: async () => ({}) },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const doubleEntryMock = {
      recordBatch: async (batch: Record<string, unknown>) => {
        batches.push(batch);
        return { batch: { id: 'batch-hold' }, deduplicated: false };
      },
    };
    const poolMock = { recordWithdrawalContribution: async () => ({ deduplicated: false }) };
    const wdSvc = new WithdrawalsService(prismaMock as never, doubleEntryMock as never, poolMock as never);

    const base = {
      userId: 'u1',
      toAddress: '0x1111111111111111111111111111111111111111',
      actorId: 'u1',
    };
    // Below 10 USDT minimum, empty address, and insufficient balance are all rejected.
    await assert.rejects(
      () => wdSvc.requestWithdrawal({ ...base, grossAmountUsdt: '5.0000', idempotencyKey: 'wd-min' }),
      BadRequestException,
    );
    await assert.rejects(
      () => wdSvc.requestWithdrawal({ ...base, grossAmountUsdt: '100.0000', toAddress: '  ', idempotencyKey: 'wd-addr' }),
      BadRequestException,
    );
    await assert.rejects(
      () => wdSvc.requestWithdrawal({ ...base, grossAmountUsdt: '600.0000', idempotencyKey: 'wd-insufficient' }),
      BadRequestException,
    );
    assert.equal(batches.length, 0);
    assert.equal(walletBalance, '500.0000');

    const res = await wdSvc.requestWithdrawal({
      ...base,
      grossAmountUsdt: '100.0000',
      idempotencyKey: 'wd-ok-1',
    });
    assert.equal(res.deduplicated, false);
    assert.equal(String(res.withdrawal.netUserAmount), '90.0000');
    assert.equal(String(res.withdrawal.companyFee), '5.0000');
    assert.equal(String(res.withdrawal.poolFee), '5.0000');
    assert.equal(walletBalance, '400.0000');
    assert.equal(batches.length, 1);
    const entries = batches[0].entries as Array<{ debitAccount?: string; creditAccount?: string; amount: string }>;
    const totalDebit = entries.reduce((s, e) => s + (e.debitAccount ? Number(e.amount) : 0), 0);
    const totalCredit = entries.reduce((s, e) => s + (e.creditAccount ? Number(e.amount) : 0), 0);
    assert.equal(totalDebit, totalCredit);
    assert.equal(totalDebit, 100);

    // Same idempotencyKey: deduplicated, no second hold or wallet debit.
    const dup = await wdSvc.requestWithdrawal({ ...base, grossAmountUsdt: '100.0000', idempotencyKey: 'wd-ok-1' });
    assert.equal(dup.deduplicated, true);
    assert.equal(batches.length, 1);
    assert.equal(walletBalance, '400.0000');
  });

  it('10. P1 double-approve prevention: COMPLETED withdrawal deduplicates without pool or ledger side effects', async () => {
    let batchCount = 0;
    let poolCalls = 0;
    const wdRow = {
      id: 'wd-done',
      userId: 'u1',
      grossAmount: { toString: () => '100.0000' },
      netUserAmount: { toString: () => '90.0000' },
      companyFee: { toString: () => '5.0000' },
      poolFee: { toString: () => '5.0000' },
      status: 'COMPLETED',
    };
    const prismaMock = {
      $transaction: async (fn: (tx: Record<string, unknown>) => Promise<unknown>) =>
        fn({
          withdrawalRequest: { findUnique: async () => wdRow },
          systemTreasuryWallet: { upsert: async () => ({}) },
          auditLog: { create: async () => ({}) },
        }),
    };
    const doubleEntryMock = {
      recordBatch: async () => {
        batchCount += 1;
        return { batch: { id: 'batch-x' } };
      },
    };
    const poolMock = {
      recordWithdrawalContribution: async () => {
        poolCalls += 1;
        return { deduplicated: false };
      },
    };
    const wdSvc = new WithdrawalsService(prismaMock as never, doubleEntryMock as never, poolMock as never);
    const res = await wdSvc.approveWithdrawal({ withdrawalId: 'wd-done', adminId: 'admin-1' });
    assert.equal(res.deduplicated, true);
    assert.equal(batchCount, 0);
    assert.equal(poolCalls, 0);
  });

  it('11. manual payout gate: missing/invalid txHash rejected, duplicate txHash rejected, nothing settled', async () => {
    const makeSvc = (duplicate: boolean) => {
      let batchCountLocal = 0;
      const wdRow = {
        id: 'wd-payout',
        userId: 'u1',
        grossAmount: { toString: () => '100.0000' },
        netUserAmount: { toString: () => '90.0000' },
        companyFee: { toString: () => '5.0000' },
        poolFee: { toString: () => '5.0000' },
        toAddress: '0x1111111111111111111111111111111111111111',
        status: 'PENDING',
      };
      const prismaMock = {
        $transaction: async (fn: (tx: Record<string, unknown>) => Promise<unknown>) =>
          fn({
            withdrawalRequest: {
              findUnique: async () => wdRow,
              findFirst: async () => (duplicate ? { id: 'wd-other' } : null),
              update: async ({ data }: { data: Record<string, unknown> }) => ({ ...wdRow, ...data }),
            },
            systemTreasuryWallet: { upsert: async () => ({}) },
            auditLog: { create: async () => ({}) },
          }),
      };
      const doubleEntryMock = {
        recordBatch: async () => {
          batchCountLocal += 1;
          return { batch: { id: 'batch-payout' } };
        },
      };
      const poolMock = { recordWithdrawalContribution: async () => ({ deduplicated: false }) };
      const svc = new WithdrawalsService(prismaMock as never, doubleEntryMock as never, poolMock as never);
      return { svc, batchCount: () => batchCountLocal };
    };

    const missing = makeSvc(false);
    await assert.rejects(
      () => missing.svc.approveWithdrawal({ withdrawalId: 'wd-payout', adminId: 'admin-1' }),
      BadRequestException,
    );
    assert.equal(missing.batchCount(), 0);

    const invalid = makeSvc(false);
    await assert.rejects(
      () => invalid.svc.approveWithdrawal({ withdrawalId: 'wd-payout', adminId: 'admin-1', txHash: '0x1234' }),
      BadRequestException,
    );
    assert.equal(invalid.batchCount(), 0);

    const dup = makeSvc(true);
    await assert.rejects(
      () => dup.svc.approveWithdrawal({ withdrawalId: 'wd-payout', adminId: 'admin-1', txHash: `0x${'c'.repeat(64)}` }),
      ConflictException,
    );
    assert.equal(dup.batchCount(), 0);
  });
});
