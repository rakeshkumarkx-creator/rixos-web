import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { CappingService, computeMemberCapState } from './capping.service';
import { PackagesService } from './packages.service';
import {
  RankQualificationService,
  computeLegBusinessTotals,
  computeQualifyingRankId,
} from './rank-qualification.service';
import { assertSafeTestEnvironment } from './pg-test-safety';
import { runSerializableWithRetry } from './serializable-retry.helper';
// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';


describe('CappingService & PackagesService (Stage 2C-2 Unit Tests)', () => {
  it('enforces assertSafeTestEnvironment safety guard for PostgreSQL integration tests', () => {
    assert.throws(
      () =>
        assertSafeTestEnvironment({
          REAL_MONEY_OPERATIONS_ENABLED: 'false',
        }),
      /TEST_DATABASE_URL and DATABASE_URL/,
    );
    assert.throws(
      () =>
        assertSafeTestEnvironment({
          TEST_DATABASE_URL: 'postgresql://u:p@prod.db.example.com:5432/rixos_test',
          DATABASE_URL: 'postgresql://u:p@prod.db.example.com:5432/rixos_test',
          REAL_MONEY_OPERATIONS_ENABLED: 'false',
        }),
      /non-local host/,
    );
    assert.throws(
      () =>
        assertSafeTestEnvironment({
          TEST_DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_prod',
          DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_prod',
          REAL_MONEY_OPERATIONS_ENABLED: 'false',
        }),
      /non-test database/,
    );
    // 'true' is allowed ONLY on a proven local test/scratch sandbox DB.
    assert.doesNotThrow(() =>
      assertSafeTestEnvironment({
        TEST_DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_test',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/rixos_test',
        REAL_MONEY_OPERATIONS_ENABLED: 'true',
      }),
    );
    assert.throws(
      () =>
        assertSafeTestEnvironment({
          TEST_DATABASE_URL: 'postgresql://u:p@prod.db.example.com:5432/rixos_test',
          DATABASE_URL: 'postgresql://u:p@prod.db.example.com:5432/rixos_test',
          REAL_MONEY_OPERATIONS_ENABLED: 'true',
        }),
      /non-local host/,
    );
    assert.doesNotThrow(() =>
      assertSafeTestEnvironment({
        TEST_DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/rixos_scratch',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/rixos_scratch',
        REAL_MONEY_OPERATIONS_ENABLED: 'false',
      }),
    );
  });

  it('acquires User FOR UPDATE lock BEFORE checking lockKey to prevent duplicate ledger race', async () => {
    const callOrder: string[] = [];
    let ledgerRow: { incomeAmount: { toString: () => string }; capAppliedAmount: { toString: () => string } } | null = null;
    let rowLock: Promise<void> = Promise.resolve();

    const makeTx = (id: string, releaseLock: () => void) => ({
      $executeRaw: async () => {
        callOrder.push(`lock:${id}`);
      },
      incomeLedger: {
        findUnique: async ({ where }: { where: { lockKey: string } }) => {
          callOrder.push(`find:${id}:${where.lockKey}`);
          if (where.lockKey === 'same-lock-key') {
            return ledgerRow;
          }
          return null;
        },
        create: async ({ data }: { data: { incomeAmount: string; capAppliedAmount: string } }) => {
          ledgerRow = {
            incomeAmount: { toString: () => data.incomeAmount },
            capAppliedAmount: { toString: () => data.capAppliedAmount },
          };
          return { id: 'led-1' };
        },
      },
      user: {
        findUnique: async () => ({
          id: 'u1',
          isWorking: false,
          activeDirectCount: 0,
          combinedInvestmentUsdt: '1000.0000',
          roiCapConsumedUsdt: ledgerRow ? '10.0000' : '0.0000',
          workingCapConsumedUsdt: '0.0000',
        }),
        update: async () => ({}),
      },
      wallet: { upsert: async () => ({}) },
      memberPackage: { updateMany: async () => ({ count: 0 }) },
      _release: releaseLock,
    });

    let txCount = 0;
    const prismaMock = {
      $transaction: async (fn: (tx: ReturnType<typeof makeTx>) => Promise<unknown>) => {
        txCount += 1;
        const id = `tx${txCount}`;
        const prev = rowLock;
        let release!: () => void;
        rowLock = new Promise((r) => {
          release = r;
        });
        await prev;
        try {
          return await fn(makeTx(id, release));
        } finally {
          release();
        }
      },
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'b-same' }, deduplicated: false }),
    };

    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const [r1, r2] = await Promise.all([
      capping.applyIncomeWithCap({
        userId: 'u1',
        incomeType: 'PERSONAL_ROI',
        targetWalletField: 'personalRoiWallet',
        requestedAmountUsdt: '10.0000',
        lockKey: 'same-lock-key',
        actorId: 'u1',
      }),
      capping.applyIncomeWithCap({
        userId: 'u1',
        incomeType: 'PERSONAL_ROI',
        targetWalletField: 'personalRoiWallet',
        requestedAmountUsdt: '10.0000',
        lockKey: 'same-lock-key',
        actorId: 'u1',
      }),
    ]);

    assert.equal(callOrder[0], 'lock:tx1');
    assert.equal(callOrder[1], 'find:tx1:same-lock-key');
    assert.equal(r1.deduplicated, false);
    assert.equal(r2.deduplicated, true);
    assert.equal(r2.creditedUsdt, '10.0000');
  });
  it('computes Combined Investment 3X Non-Working and 5X Working caps without resetting history', () => {
    const nonWorking = computeMemberCapState({
      userId: 'u1',
      isWorking: false,
      activeDirectCount: 0,
      combinedInvestmentUsdt: '1600.0000',
      roiCapConsumedUsdt: '1200.0000',
      workingCapConsumedUsdt: '400.0000',
    });

    assert.equal(nonWorking.summary.capMultiplier, '3.00');
    assert.equal(nonWorking.summary.maxCapUsdt, '4800.0000');
    // FINAL RULE: overall cap counts ALL streams combined (ROI 1200 + working 400).
    assert.equal(nonWorking.summary.totalConsumedForCapUsdt, '1600.0000');
    assert.equal(nonWorking.summary.remainingCapUsdt, '3200.0000');

    const working = computeMemberCapState({
      userId: 'u1',
      isWorking: true,
      activeDirectCount: 1,
      combinedInvestmentUsdt: '1600.0000',
      roiCapConsumedUsdt: '1200.0000',
      workingCapConsumedUsdt: '400.0000',
    });

    assert.equal(working.summary.capMultiplier, '5.00');
    assert.equal(working.summary.maxCapUsdt, '8000.0000');
    assert.equal(working.summary.totalConsumedForCapUsdt, '1600.0000');
    assert.equal(working.summary.remainingCapUsdt, '6400.0000');
  });

  it('activates multiple packages for one member and increments sponsor activeDirectCount only once (guarded by hasQualifiedSponsor)', async () => {
    const state = {
      user: {
        id: 'member-1',
        isActive: true,
        isWorking: false,
        hasQualifiedSponsor: false,
        activeDirectCount: 0,
        sponsorId: 'sponsor-1',
        combinedInvestmentUsdt: '0.0000',
        roiCapConsumedUsdt: '0.0000',
        workingCapConsumedUsdt: '0.0000',
      },
      sponsor: {
        id: 'sponsor-1',
        activeDirectCount: 0,
        isWorking: false,
      },
      wallet: { userId: 'member-1', mainUsdtBalance: '2000.0000' },
      plans: new Map([
        ['plan-100', { id: 'plan-100', name: 'Starter', amountUsdt: { toString: () => '100.00', toFixed: () => '100.00' }, isActive: true }],
        ['plan-500', { id: 'plan-500', name: 'Bronze', amountUsdt: { toString: () => '500.00', toFixed: () => '500.00' }, isActive: true }],
      ]),
      packages: [] as Array<{ id: string; userId: string; status: string; amountUsdt: { toString: () => string } }>,
    };

    const legBusinessRows: Array<Record<string, unknown>> = [];
    const bvLedgerRows: Array<Record<string, unknown>> = [];
    const txMock = {
      legBusinessUsdtLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          legBusinessRows.push(data);
          return data;
        },
        findMany: async () =>
          legBusinessRows.map((r) => ({
            legRootDirectId: r.legRootDirectId as string,
            businessAmountUsdt: r.businessAmountUsdt as string,
          })),
      },
      teamBvLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          bvLedgerRows.push(data);
          return data;
        },
      },
      memberPackage: {
        findUnique: async () => null,
        create: async ({ data }: { data: { userId: string; status: string; amountUsdt: string } }) => {
          const pkg = {
            id: `pkg-${state.packages.length + 1}`,
            userId: data.userId,
            status: data.status,
            amountUsdt: { toString: () => data.amountUsdt },
          };
          state.packages.push(pkg);
          return pkg;
        },
      },
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'member-1' ? state.user : state.sponsor,
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          if (where.id === 'member-1') {
            state.user.combinedInvestmentUsdt = data.combinedInvestmentUsdt as string;
            if (data.hasQualifiedSponsor) {
              state.user.hasQualifiedSponsor = true;
            }
            return state.user;
          }
          state.sponsor.activeDirectCount += 1;
          state.sponsor.isWorking = true;
          return state.sponsor;
        },
      },
      packagePlan: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          state.plans.get(where.id) ?? null,
      },
      wallet: {
        findUnique: async () => state.wallet,
        update: async ({ data }: { data: { mainUsdtBalance: { decrement: string } } }) => {
          const bal = Number(state.wallet.mainUsdtBalance) - Number(data.mainUsdtBalance.decrement);
          state.wallet.mainUsdtBalance = bal.toFixed(4);
          return state.wallet;
        },
      },
      auditLog: {
        create: async () => ({ id: 'audit-1' }),
      },
    };

    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-1' }, deduplicated: false }),
    };

    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const directCalls: Array<Record<string, unknown>> = [];
    const excellenceCalls: Array<Record<string, unknown>> = [];
    const directStub = {
      creditDirectOnActivation: async (input: Record<string, unknown>) => {
        directCalls.push(input);
        return { skipped: false };
      },
    };
    const excellenceStub = {
      evaluatePairMatchOnActivation: async (input: Record<string, unknown>) => {
        excellenceCalls.push(input);
        return { matched: false };
      },
    };
    const service = new PackagesService(
      prismaMock as never,
      doubleEntryMock as never,
      capping,
      new RankQualificationService(prismaMock as never),
      directStub as never,
      excellenceStub as never,
    );

    const r1 = await service.activatePackage({
      userId: 'member-1',
      planId: 'plan-100',
      idempotencyKey: 'k1',
      actorId: 'member-1',
    });
    assert.equal(r1.capSummary.combinedInvestmentUsdt, '100.0000');
    assert.equal(state.sponsor.activeDirectCount, 1);
    assert.equal(state.user.hasQualifiedSponsor, true);
    assert.equal(directCalls.length, 1);
    assert.equal(directCalls[0].packageAmountUsdt, '100.00');
    assert.equal(excellenceCalls.length, 1);

    // Even if package 1 were CAPPED, package 2 must NOT re-increment sponsor activeDirectCount
    state.packages[0].status = 'CAPPED';
    const r2 = await service.activatePackage({
      userId: 'member-1',
      planId: 'plan-500',
      idempotencyKey: 'k2',
      actorId: 'member-1',
    });
    assert.equal(r2.capSummary.combinedInvestmentUsdt, '600.0000');
    assert.equal(state.sponsor.activeDirectCount, 1);
    // Leg population: one LegBusiness + one TeamBV row per ancestor per package,
    // each carrying its required idempotencyKey (regression: missing legbiz key
    // broke real PostgreSQL activations while mocks skipped the path).
    assert.equal(legBusinessRows.length, 2);
    assert.equal(legBusinessRows[0].businessAmountUsdt, '100.00');
    assert.equal(legBusinessRows[0].idempotencyKey, 'legbiz:pkg-1:sponsor-1');
    assert.equal(legBusinessRows[1].businessAmountUsdt, '500.00');
    assert.equal(legBusinessRows[1].idempotencyKey, 'legbiz:pkg-2:sponsor-1');
    assert.equal(bvLedgerRows.length, 2);
    assert.equal(bvLedgerRows[0].idempotencyKey, 'bv:pkg-1:sponsor-1');
    assert.equal(bvLedgerRows[1].idempotencyKey, 'bv:pkg-2:sponsor-1');
  });

  it('performs Total Package Upgrade ($100 -> $500): charges only $400, closes old package, sets ROI base = $500', async () => {
    const state = {
      user: {
        id: 'member-1',
        isActive: true,
        isWorking: false,
        activeDirectCount: 0,
        combinedInvestmentUsdt: '100.0000',
        roiCapConsumedUsdt: '0.0000',
        workingCapConsumedUsdt: '0.0000',
      },
      wallet: { userId: 'member-1', mainUsdtBalance: '500.0000' },
      oldPkg: {
        id: 'pkg-100',
        userId: 'member-1',
        status: 'ACTIVE',
        amountUsdt: { toString: () => '100.00' },
        plan: { id: 'plan-100', name: 'Starter' },
      },
      newPkg: null as null | Record<string, unknown>,
      chargedAmount: '',
    };

    const legBusinessRows: Array<Record<string, unknown>> = [];
    const bvLedgerRows: Array<Record<string, unknown>> = [];
    const txMock = {
      memberPackage: {
        findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) =>
          where.id === 'pkg-100' ? state.oldPkg : null,
        update: async ({ data }: { data: { status: string } }) => {
          state.oldPkg.status = data.status;
          return state.oldPkg;
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          state.newPkg = { id: 'pkg-500', ...data };
          return state.newPkg;
        },
      },
      user: {
        findUnique: async () => ({ ...state.user, sponsorId: 'sponsor-1' }),
        update: async ({ data }: { data: { combinedInvestmentUsdt: string } }) => {
          state.user.combinedInvestmentUsdt = data.combinedInvestmentUsdt;
          return state.user;
        },
      },
      legBusinessUsdtLedger: {
        create: async ({ data }: { data: { businessAmountUsdt: string } }) => {
          legBusinessRows.push(data);
          return data;
        },
        findMany: async () => [],
      },
      teamBvLedger: {
        create: async ({ data }: { data: { bvAmount: string } }) => {
          bvLedgerRows.push(data);
          return data;
        },
      },
      packagePlan: {
        findUnique: async () => ({
          id: 'plan-500',
          name: 'Bronze',
          amountUsdt: { toString: () => '500.00', toFixed: () => '500.00' },
          isActive: true,
        }),
      },
      wallet: {
        findUnique: async () => state.wallet,
        update: async ({ data }: { data: { mainUsdtBalance: { decrement: string } } }) => {
          state.chargedAmount = data.mainUsdtBalance.decrement;
          state.wallet.mainUsdtBalance = (
            Number(state.wallet.mainUsdtBalance) - Number(state.chargedAmount)
          ).toFixed(4);
          return state.wallet;
        },
      },
      auditLog: { create: async () => ({ id: 'audit-upg' }) },
    };

    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-upg' }, deduplicated: false }),
    };

    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const noopDirect = { creditDirectOnActivation: async () => ({ skipped: true }) };
    const noopExcellence = { evaluatePairMatchOnActivation: async () => ({ matched: false }) };
    const service = new PackagesService(
      prismaMock as never,
      doubleEntryMock as never,
      capping,
      new RankQualificationService(prismaMock as never),
      noopDirect as never,
      noopExcellence as never,
    );

    const res = await service.upgradePackage({
      userId: 'member-1',
      existingPackageId: 'pkg-100',
      targetPlanId: 'plan-500',
      idempotencyKey: 'upg-1',
      actorId: 'member-1',
    });

    assert.equal(res.additionalPaidUsdt, '400.0000');
    assert.equal(state.chargedAmount, '400.0000');
    assert.equal(state.wallet.mainUsdtBalance, '100.0000');
    assert.equal(state.oldPkg.status, 'UPGRADED');
    assert.equal(state.newPkg?.amountUsdt, '500.00');
    assert.equal(state.newPkg?.upgradedFromPackageId, 'pkg-100');
    assert.equal(res.capSummary.combinedInvestmentUsdt, '500.0000');
    assert.equal(legBusinessRows.length, 1);
    assert.equal(legBusinessRows[0].businessAmountUsdt, '400.00');
    assert.equal(legBusinessRows[0].idempotencyKey, 'legbiz:pkg-500:sponsor-1');
    assert.equal(bvLedgerRows.length, 1);
    assert.equal(bvLedgerRows[0].bvAmount, '400.00');
    assert.equal(bvLedgerRows[0].idempotencyKey, 'bv:pkg-500:sponsor-1');
  });

  it('P1 incremental upgrade chain ($500 -> $1000): charges only the $500 delta and sets ROI base = $1000', async () => {
    const state = {
      user: {
        id: 'member-1',
        isActive: true,
        isWorking: false,
        activeDirectCount: 1,
        combinedInvestmentUsdt: '500.0000',
        roiCapConsumedUsdt: '0.0000',
        workingCapConsumedUsdt: '0.0000',
      },
      wallet: { userId: 'member-1', mainUsdtBalance: '1500.0000' },
      oldPkg: {
        id: 'pkg-500',
        userId: 'member-1',
        status: 'ACTIVE',
        amountUsdt: { toString: () => '500.00' },
        plan: { id: 'plan-500', name: 'Bronze' },
      },
      newPkg: null as null | Record<string, unknown>,
      chargedAmount: '',
    };
    const legBusinessRows: Array<Record<string, unknown>> = [];
    const txMock = {
      memberPackage: {
        findUnique: async ({ where }: { where: { id?: string } }) =>
          where.id === 'pkg-500' ? state.oldPkg : null,
        update: async ({ data }: { data: { status: string } }) => {
          state.oldPkg.status = data.status;
          return state.oldPkg;
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          state.newPkg = { id: 'pkg-1000', ...data };
          return state.newPkg;
        },
      },
      user: {
        findUnique: async () => ({ ...state.user, sponsorId: 'sponsor-1' }),
        update: async ({ data }: { data: { combinedInvestmentUsdt: string } }) => {
          state.user.combinedInvestmentUsdt = data.combinedInvestmentUsdt;
          return state.user;
        },
      },
      legBusinessUsdtLedger: {
        create: async ({ data }: { data: { businessAmountUsdt: string } }) => {
          legBusinessRows.push(data);
          return data;
        },
        findMany: async () => [],
      },
      teamBvLedger: { create: async () => ({}) },
      packagePlan: {
        findUnique: async () => ({
          id: 'plan-1000',
          name: 'Silver',
          amountUsdt: { toString: () => '1000.00', toFixed: () => '1000.00' },
          isActive: true,
        }),
      },
      wallet: {
        findUnique: async () => state.wallet,
        update: async ({ data }: { data: { mainUsdtBalance: { decrement: string } } }) => {
          state.chargedAmount = data.mainUsdtBalance.decrement;
          state.wallet.mainUsdtBalance = (
            Number(state.wallet.mainUsdtBalance) - Number(state.chargedAmount)
          ).toFixed(4);
          return state.wallet;
        },
      },
      auditLog: { create: async () => ({ id: 'audit-upg2' }) },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-upg2' }, deduplicated: false }),
    };
    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const noopDirect = { creditDirectOnActivation: async () => ({ skipped: true }) };
    const noopExcellence = { evaluatePairMatchOnActivation: async () => ({ matched: false }) };
    const service = new PackagesService(
      prismaMock as never,
      doubleEntryMock as never,
      capping,
      new RankQualificationService(prismaMock as never),
      noopDirect as never,
      noopExcellence as never,
    );

    const res = await service.upgradePackage({
      userId: 'member-1',
      existingPackageId: 'pkg-500',
      targetPlanId: 'plan-1000',
      idempotencyKey: 'upg-2',
      actorId: 'member-1',
    });

    assert.equal(res.additionalPaidUsdt, '500.0000');
    assert.equal(state.chargedAmount, '500.0000');
    assert.equal(state.wallet.mainUsdtBalance, '1000.0000');
    assert.equal(state.oldPkg.status, 'UPGRADED');
    assert.equal(state.newPkg?.amountUsdt, '1000.00');
    assert.equal(res.capSummary.combinedInvestmentUsdt, '1000.0000');
    assert.equal(legBusinessRows.length, 1);
    assert.equal(legBusinessRows[0].businessAmountUsdt, '500.00');
  });

  it('logs CAPPED_OVERFLOW for both partial cap and 100% overflow cases', async () => {
    const ledgerRows: Array<Record<string, unknown>> = [];
    const legBusinessRows: Array<Record<string, unknown>> = [];
    const bvLedgerRows: Array<Record<string, unknown>> = [];
    const txMock = {
      incomeLedger: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          ledgerRows.push(data);
          return { id: `led-${ledgerRows.length}` };
        },
      },
      user: {
        findUnique: async () => ({
          id: 'u1',
          isWorking: false,
          activeDirectCount: 0,
          combinedInvestmentUsdt: '100.0000',
          roiCapConsumedUsdt: '300.0000', // Already 100% capped at 3X
          workingCapConsumedUsdt: '0.0000',
        }),
        update: async () => ({}),
      },
      wallet: { upsert: async () => ({}) },
      memberPackage: { updateMany: async () => ({ count: 1 }) },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const capping = new CappingService(prismaMock as never, {} as never);

    const res = await capping.applyIncomeWithCap({
      userId: 'u1',
      incomeType: 'PERSONAL_ROI',
      targetWalletField: 'personalRoiWallet',
      requestedAmountUsdt: '10.0000',
      lockKey: 'roi:u1:full-cap',
      actorId: 'system',
    });

    assert.equal(res.creditedUsdt, '0.0000');
    assert.equal(res.overflowUsdt, '10.0000');
    assert.equal(res.cappedOut, true);
    assert.equal(ledgerRows.length, 1);
    assert.equal(ledgerRows[0].incomeType, 'CAPPED_OVERFLOW');
    assert.equal(ledgerRows[0].entryStatus, 'CAPPED');
    assert.equal(ledgerRows[0].doubleEntryBatchId, null);
  });

  it('retries boundedly up to 3 times on P2034 / 40001 serialization errors', async () => {
    let attempts = 0;
    const prismaMock = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        attempts += 1;
        if (attempts < 3) {
          const err = new Error('could not serialize access') as Error & { code: string };
          err.code = 'P2034';
          throw err;
        }
        return fn({});
      },
    };

    const result = await runSerializableWithRetry(prismaMock as never, async () => 'ok');
    assert.equal(result, 'ok');
    assert.equal(attempts, 3);
  });

  it('rejects package activation when Wallet.mainUsdtBalance is insufficient', async () => {
    const legBusinessRows: Array<Record<string, unknown>> = [];
    const bvLedgerRows: Array<Record<string, unknown>> = [];
    const txMock = {
      memberPackage: { findUnique: async () => null },
      user: {
        findUnique: async () => ({
          id: 'member-1',
          isActive: true,
          isWorking: false,
          hasQualifiedSponsor: false,
          sponsorId: null,
          combinedInvestmentUsdt: '0.0000',
        }),
      },
      packagePlan: {
        findUnique: async () => ({
          id: 'plan-500',
          name: 'Bronze',
          amountUsdt: { toString: () => '500.00', toFixed: () => '500.00' },
          isActive: true,
        }),
      },
      wallet: {
        findUnique: async () => ({ userId: 'member-1', mainUsdtBalance: '100.0000' }),
      },
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const capping = new CappingService(prismaMock as never, {} as never);
    const noopDirect = { creditDirectOnActivation: async () => ({ skipped: true }) };
    const noopExcellence = { evaluatePairMatchOnActivation: async () => ({ matched: false }) };
    const service = new PackagesService(
      prismaMock as never,
      {} as never,
      capping,
      new RankQualificationService(prismaMock as never),
      noopDirect as never,
      noopExcellence as never,
    );

    await assert.rejects(
      () =>
        service.activatePackage({
          userId: 'member-1',
          planId: 'plan-500',
          idempotencyKey: 'k-low',
          actorId: 'member-1',
        }),
      BadRequestException,
    );
  });

  it('enforces overall 3X cap across all streams for non-working members (FINAL RULE)', async () => {
    const ledgerRows: Array<Record<string, unknown>> = [];
    let packageCappedCount = 0;
    const legBusinessRows: Array<Record<string, unknown>> = [];
    const bvLedgerRows: Array<Record<string, unknown>> = [];
    const txMock = {
      incomeLedger: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          ledgerRows.push(data);
          return { id: `led-${ledgerRows.length}` };
        },
      },
      user: {
        findUnique: async () => ({
          id: 'u1',
          isWorking: false,
          activeDirectCount: 0,
          combinedInvestmentUsdt: '100.0000',
          roiCapConsumedUsdt: '300.0000',
          workingCapConsumedUsdt: '190.0000',
        }),
        update: async () => ({}),
      },
      wallet: { upsert: async () => ({}) },
      memberPackage: {
        updateMany: async () => {
          packageCappedCount += 1;
          return { count: 1 };
        },
      },
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-1' } }),
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);

    const res = await capping.applyIncomeWithCap({
      userId: 'u1',
      incomeType: 'DIRECT_REFERRAL',
      targetWalletField: 'directLevelWallet',
      requestedAmountUsdt: '25.0000',
      lockKey: 'direct:u1:5x-ceiling',
      actorId: 'system',
    });

    // FINAL RULE: Non-Working overall cap is 3X ($300); already consumed $490
    // (300 ROI + 190 working) exceeds it, so nothing more can credit.
    assert.equal(res.creditedUsdt, '0.0000');
    assert.equal(res.overflowUsdt, '25.0000');
    assert.equal(res.cappedOut, true);
    assert.equal(packageCappedCount, 1);
    assert.equal(ledgerRows.length, 1);
    assert.equal(ledgerRows[0].incomeType, 'CAPPED_OVERFLOW');
  });

  it('overall 3X cap already exceeded by working consumption blocks PERSONAL_ROI (FINAL RULE)', async () => {
    const ledgerRows: Array<Record<string, unknown>> = [];
    let packageCappedCount = 0;
    const legBusinessRows: Array<Record<string, unknown>> = [];
    const bvLedgerRows: Array<Record<string, unknown>> = [];
    const txMock = {
      incomeLedger: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          ledgerRows.push(data);
          return { id: `led-${ledgerRows.length}` };
        },
      },
      user: {
        findUnique: async () => ({
          id: 'u1',
          isWorking: false,
          activeDirectCount: 0,
          combinedInvestmentUsdt: '100.0000',
          roiCapConsumedUsdt: '0.0000',
          workingCapConsumedUsdt: '450.0000',
        }),
        update: async () => ({}),
      },
      wallet: { upsert: async () => ({}) },
      memberPackage: {
        updateMany: async () => {
          packageCappedCount += 1;
          return { count: 1 };
        },
      },
    };
    const doubleEntryMock = {
      recordBatch: async () => ({ batch: { id: 'batch-1' } }),
    };
    const prismaMock = {
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    };
    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);

    const res = await capping.applyIncomeWithCap({
      userId: 'u1',
      incomeType: 'PERSONAL_ROI',
      targetWalletField: 'personalRoiWallet',
      requestedAmountUsdt: '100.0000',
      lockKey: 'roi:u1:5x-symmetric',
      actorId: 'system',
    });

    // FINAL RULE: Non-Working overall cap 3X ($300) already exceeded by
    // workingCapConsumed $450, so PERSONAL_ROI credits 0.
    assert.equal(res.creditedUsdt, '0.0000');
    assert.equal(res.overflowUsdt, '100.0000');
    assert.equal(res.cappedOut, true);
    assert.equal(packageCappedCount, 1);
  });

  it('computes leg business totals (largest = first leg, second-largest = second) and rank boundaries', () => {
    const totals = computeLegBusinessTotals([
      { legRootDirectId: 'leg-A', businessAmountUsdt: '1000.00' },
      { legRootDirectId: 'leg-B', businessAmountUsdt: '4000.00' },
      { legRootDirectId: 'leg-A', businessAmountUsdt: '1500.00' },
      { legRootDirectId: 'leg-C', businessAmountUsdt: '500.00' },
    ]);
    assert.equal(totals.firstLegUsdt, '4000.0000');
    assert.equal(totals.secondLegUsdt, '2500.0000');
    assert.equal(totals.legs[0].legRootDirectId, 'leg-B');

    // Rank 1 requires BOTH legs at exact targets ($2,500 / $625 = 25% of first target).
    assert.equal(computeQualifyingRankId('2500.0000', '625.0000'), 1);
    assert.equal(computeQualifyingRankId('2500.0000', '624.9999'), 0);
    assert.equal(computeQualifyingRankId('2499.9999', '625.0000'), 0);
    assert.equal(computeQualifyingRankId('100000.0000', '25000.0000'), 6);
    assert.equal(computeQualifyingRankId('100000.0000', '0.0000'), 0);
  });

  it('rank assignment is monotonic: upgrades once, never downgrades', async () => {
    const rows = [
      { legRootDirectId: 'leg-A', businessAmountUsdt: '5000.00' },
      { legRootDirectId: 'leg-B', businessAmountUsdt: '1250.00' },
    ];
    let updates = 0;
    const makeTx = (currentRank: number) => ({
      legBusinessUsdtLedger: { findMany: async () => rows },
      user: {
        findUnique: async () => ({ differentialRankId: currentRank }),
        update: async () => {
          updates += 1;
          return {};
        },
      },
      auditLog: { create: async () => ({}) },
    });

    const engine = new RankQualificationService({} as never);
    const upgraded = await engine.recomputeRankForUser('u1', makeTx(0) as never, 'actor-1');
    assert.equal(upgraded.rankId, 2);
    assert.equal(upgraded.changed, true);
    assert.equal(updates, 1);

    const kept = await engine.recomputeRankForUser('u1', makeTx(5) as never, 'actor-1');
    assert.equal(kept.rankId, 5);
    assert.equal(kept.changed, false);
    assert.equal(updates, 1);
  });

  it('records leg business across a multi-hop chain (member -> sponsor -> grandparent) and ranks the sponsor', async () => {
    const users = new Map<string, Record<string, unknown>>([
      ['member-1', { id: 'member-1', isActive: true, isWorking: false, hasQualifiedSponsor: false, sponsorId: 'sponsor-1', combinedInvestmentUsdt: '0.0000', differentialRankId: 0 }],
      ['member-2', { id: 'member-2', isActive: true, isWorking: false, hasQualifiedSponsor: false, sponsorId: 'sponsor-1', combinedInvestmentUsdt: '0.0000', differentialRankId: 0 }],
      ['sponsor-1', { id: 'sponsor-1', isActive: true, isWorking: false, hasQualifiedSponsor: false, sponsorId: 'grandparent-1', combinedInvestmentUsdt: '0.0000', differentialRankId: 0, activeDirectCount: 0 }],
      ['grandparent-1', { id: 'grandparent-1', isActive: true, isWorking: false, hasQualifiedSponsor: false, sponsorId: null, combinedInvestmentUsdt: '0.0000', differentialRankId: 0, activeDirectCount: 0 }],
    ]);
    const wallets = new Map<string, { mainUsdtBalance: string }>([
      ['member-1', { mainUsdtBalance: '10000.0000' }],
      ['member-2', { mainUsdtBalance: '10000.0000' }],
    ]);
    const plans = new Map([
      ['plan-2500', { id: 'plan-2500', name: 'Gold', amountUsdt: { toString: () => '2500.00', toFixed: () => '2500.00' }, isActive: true }],
      ['plan-625', { id: 'plan-625', name: 'Silver', amountUsdt: { toString: () => '625.00', toFixed: () => '625.00' }, isActive: true }],
    ]);
    const legRows: Array<Record<string, unknown>> = [];
    const bvRows: Array<Record<string, unknown>> = [];
    const createdPkgs: Array<Record<string, unknown>> = [];
    const txMock = {
      memberPackage: {
        findUnique: async ({ where }: { where: { idempotencyKey?: string } }) =>
          createdPkgs.find((p) => p.idempotencyKey === where.idempotencyKey) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const pkg = { id: `pkg-${createdPkgs.length + 1}`, ...data };
          createdPkgs.push(pkg);
          return { ...pkg, plan: plans.get(data.planId as string) };
        },
      },
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          const u = users.get(where.id);
          return u
            ? { roiCapConsumedUsdt: '0.0000', workingCapConsumedUsdt: '0.0000', ...u }
            : null;
        },
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const u = users.get(where.id)!;
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === 'object' && 'increment' in (v as Record<string, unknown>)) {
              u[k] = Number(u[k] ?? 0) + Number((v as { increment: unknown }).increment);
            } else {
              u[k] = v;
            }
          }
          return u;
        },
      },
      packagePlan: { findUnique: async ({ where }: { where: { id: string } }) => plans.get(where.id) ?? null },
      wallet: {
        findUnique: async ({ where }: { where: { userId: string } }) => wallets.get(where.userId) ?? null,
        update: async ({ where, data }: { where: { userId: string }; data: { mainUsdtBalance: { decrement: string } } }) => {
          const w = wallets.get(where.userId)!;
          w.mainUsdtBalance = (Number(w.mainUsdtBalance) - Number(data.mainUsdtBalance.decrement)).toFixed(4);
          return w;
        },
      },
      legBusinessUsdtLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          legRows.push(data);
          return data;
        },
        findMany: async ({ where }: { where: { userId: string } }) =>
          legRows.filter((r) => r.userId === where.userId),
      },
      teamBvLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          bvRows.push(data);
          return data;
        },
      },
      auditLog: { create: async () => ({ id: 'audit-x' }) },
    };
    const prismaMock = { $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock) };
    const doubleEntryMock = { recordBatch: async () => ({ batch: { id: 'batch-x' }, deduplicated: false }) };
    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const service = new PackagesService(
      prismaMock as never,
      doubleEntryMock as never,
      capping,
      new RankQualificationService(prismaMock as never),
      { creditDirectOnActivation: async () => ({ skipped: false }) } as never,
      { evaluatePairMatchOnActivation: async () => ({ matched: false }) } as never,
    );

    await service.activatePackage({ userId: 'member-1', planId: 'plan-2500', idempotencyKey: 'mh-1', actorId: 'member-1' });
    await service.activatePackage({ userId: 'member-2', planId: 'plan-625', idempotencyKey: 'mh-2', actorId: 'member-2' });

    const sponsorLegs = legRows.filter((r) => r.userId === 'sponsor-1');
    assert.equal(sponsorLegs.length, 2);
    assert.equal(sponsorLegs[0].legRootDirectId, 'member-1');
    assert.equal(sponsorLegs[0].businessAmountUsdt, '2500.00');
    assert.equal(sponsorLegs[0].idempotencyKey, 'legbiz:pkg-1:sponsor-1');
    assert.equal(sponsorLegs[1].legRootDirectId, 'member-2');
    assert.equal(sponsorLegs[1].businessAmountUsdt, '625.00');
    assert.equal(sponsorLegs[1].idempotencyKey, 'legbiz:pkg-2:sponsor-1');

    const grandLegs = legRows.filter((r) => r.userId === 'grandparent-1');
    assert.equal(grandLegs.length, 2);
    assert.equal(grandLegs[0].legRootDirectId, 'sponsor-1');
    assert.equal(grandLegs[0].idempotencyKey, 'legbiz:pkg-1:grandparent-1');
    assert.equal(bvRows.filter((r) => r.userId === 'grandparent-1').length, 2);

    // Sponsor: first $2500 + second $625 => Rank 1. Grandparent: one leg only => Rank 0.
    assert.equal(users.get('sponsor-1')!.differentialRankId, 1);
    assert.equal(users.get('grandparent-1')!.differentialRankId, 0);
    // Two distinct directs qualified the sponsor (once per member) => count 2.
    assert.equal(users.get('sponsor-1')!.activeDirectCount, 2);
  });

  it('idempotent activation retry does not duplicate packages, leg rows, or sponsor credits', async () => {
    const createdPkgs: Array<Record<string, unknown>> = [];
    const legRows: Array<Record<string, unknown>> = [];
    const bvRows: Array<Record<string, unknown>> = [];
    const state = {
      user: { id: 'member-1', isActive: true, isWorking: false, hasQualifiedSponsor: false, sponsorId: 'sponsor-1', combinedInvestmentUsdt: '0.0000', differentialRankId: 0, roiCapConsumedUsdt: '0.0000', workingCapConsumedUsdt: '0.0000' },
      sponsor: { id: 'sponsor-1', isActive: true, isWorking: false, activeDirectCount: 0, sponsorId: null, differentialRankId: 0, roiCapConsumedUsdt: '0.0000', workingCapConsumedUsdt: '0.0000' },
      wallet: { mainUsdtBalance: '1000.0000' },
    };
    const txMock = {
      memberPackage: {
        findUnique: async ({ where }: { where: { idempotencyKey?: string } }) =>
          createdPkgs.find((p) => p.idempotencyKey === where.idempotencyKey) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const pkg = { id: 'pkg-1', ...data };
          createdPkgs.push(pkg);
          return pkg;
        },
      },
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'member-1' ? state.user : state.sponsor,
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const target = where.id === 'member-1' ? state.user : state.sponsor;
          if (typeof data.combinedInvestmentUsdt === 'string') {
            (target as Record<string, unknown>).combinedInvestmentUsdt = data.combinedInvestmentUsdt;
          }
          if (data.hasQualifiedSponsor) (target as Record<string, unknown>).hasQualifiedSponsor = true;
          if (data.activeDirectCount && typeof data.activeDirectCount === 'object') {
            (target as Record<string, unknown>).activeDirectCount = 1;
            (target as Record<string, unknown>).isWorking = true;
          }
          return target;
        },
      },
      packagePlan: {
        findUnique: async () => ({
          id: 'plan-100',
          name: 'Starter',
          amountUsdt: { toString: () => '100.00', toFixed: () => '100.00' },
          isActive: true,
        }),
      },
      wallet: {
        findUnique: async () => state.wallet,
        update: async ({ data }: { data: { mainUsdtBalance: { decrement: string } } }) => {
          state.wallet.mainUsdtBalance = (Number(state.wallet.mainUsdtBalance) - Number(data.mainUsdtBalance.decrement)).toFixed(4);
          return state.wallet;
        },
      },
      legBusinessUsdtLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          legRows.push(data);
          return data;
        },
        findMany: async () => legRows,
      },
      teamBvLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          bvRows.push(data);
          return data;
        },
      },
      auditLog: { create: async () => ({ id: 'audit-1' }) },
    };
    const prismaMock = { $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock) };
    const doubleEntryMock = { recordBatch: async () => ({ batch: { id: 'batch-1' }, deduplicated: false }) };
    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const directCalls: Array<Record<string, unknown>> = [];
    const service = new PackagesService(
      prismaMock as never,
      doubleEntryMock as never,
      capping,
      new RankQualificationService(prismaMock as never),
      {
        creditDirectOnActivation: async (input: Record<string, unknown>) => {
          directCalls.push(input);
          return { skipped: false };
        },
      } as never,
      { evaluatePairMatchOnActivation: async () => ({ matched: false }) } as never,
    );

    const first = await service.activatePackage({ userId: 'member-1', planId: 'plan-100', idempotencyKey: 'retry-k1', actorId: 'member-1' });
    assert.equal(first.deduplicated, false);
    const second = await service.activatePackage({ userId: 'member-1', planId: 'plan-100', idempotencyKey: 'retry-k1', actorId: 'member-1' });
    assert.equal(second.deduplicated, true);
    assert.equal(createdPkgs.length, 1);
    assert.equal(legRows.length, 1);
    assert.equal(legRows[0].idempotencyKey, 'legbiz:pkg-1:sponsor-1');
    assert.equal(bvRows.length, 1);
    assert.equal(directCalls.length, 1);
    assert.equal(state.wallet.mainUsdtBalance, '900.0000');
    assert.equal(state.sponsor.activeDirectCount, 1);
  });

  it('idempotent upgrade retry does not re-charge wallet or duplicate leg rows', async () => {
    const legRows: Array<Record<string, unknown>> = [];
    const bvRows: Array<Record<string, unknown>> = [];
    const state = {
      user: { id: 'member-1', isActive: true, isWorking: false, sponsorId: 'sponsor-1', combinedInvestmentUsdt: '100.0000', differentialRankId: 0, roiCapConsumedUsdt: '0.0000', workingCapConsumedUsdt: '0.0000' },
      wallet: { mainUsdtBalance: '500.0000' },
      oldPkg: {
        id: 'pkg-100',
        userId: 'member-1',
        status: 'ACTIVE',
        amountUsdt: { toString: () => '100.00', toFixed: () => '100.00' },
        plan: { id: 'plan-100', name: 'Starter' },
      } as Record<string, unknown>,
      newPkg: null as Record<string, unknown> | null,
    };
    const txMock = {
      memberPackage: {
        findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) => {
          if (where.idempotencyKey === 'upg-retry-1' && state.newPkg) return state.newPkg;
          return where.id === 'pkg-100' ? state.oldPkg : null;
        },
        update: async ({ data }: { data: { status: string } }) => {
          state.oldPkg.status = data.status;
          return state.oldPkg;
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          state.newPkg = { id: 'pkg-500', ...data };
          return state.newPkg;
        },
      },
      user: {
        findUnique: async () => ({ ...state.user }),
        update: async ({ data }: { data: { combinedInvestmentUsdt?: string; differentialRankId?: number } }) => {
          if (data.combinedInvestmentUsdt) state.user.combinedInvestmentUsdt = data.combinedInvestmentUsdt;
          if (data.differentialRankId !== undefined) state.user.differentialRankId = data.differentialRankId;
          return state.user;
        },
      },
      legBusinessUsdtLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          legRows.push(data);
          return data;
        },
        findMany: async () => legRows,
      },
      teamBvLedger: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          bvRows.push(data);
          return data;
        },
      },
      packagePlan: {
        findUnique: async () => ({
          id: 'plan-500',
          name: 'Bronze',
          amountUsdt: { toString: () => '500.00', toFixed: () => '500.00' },
          isActive: true,
        }),
      },
      wallet: {
        findUnique: async () => state.wallet,
        update: async ({ data }: { data: { mainUsdtBalance: { decrement: string } } }) => {
          state.wallet.mainUsdtBalance = (Number(state.wallet.mainUsdtBalance) - Number(data.mainUsdtBalance.decrement)).toFixed(4);
          return state.wallet;
        },
      },
      auditLog: { create: async () => ({ id: 'audit-upg' }) },
    };
    const prismaMock = { $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock) };
    const doubleEntryMock = { recordBatch: async () => ({ batch: { id: 'batch-upg' }, deduplicated: false }) };
    const capping = new CappingService(prismaMock as never, doubleEntryMock as never);
    const service = new PackagesService(
      prismaMock as never,
      doubleEntryMock as never,
      capping,
      new RankQualificationService(prismaMock as never),
      { creditDirectOnActivation: async () => ({ skipped: true }) } as never,
      { evaluatePairMatchOnActivation: async () => ({ matched: false }) } as never,
    );

    const first = await service.upgradePackage({ userId: 'member-1', existingPackageId: 'pkg-100', targetPlanId: 'plan-500', idempotencyKey: 'upg-retry-1', actorId: 'member-1' });
    assert.equal(first.deduplicated, false);
    const second = await service.upgradePackage({ userId: 'member-1', existingPackageId: 'pkg-100', targetPlanId: 'plan-500', idempotencyKey: 'upg-retry-1', actorId: 'member-1' });
    assert.equal(second.deduplicated, true);
    assert.equal(legRows.length, 1);
    assert.equal(legRows[0].idempotencyKey, 'legbiz:pkg-500:sponsor-1');
    assert.equal(legRows[0].businessAmountUsdt, '400.00');
    assert.equal(bvRows.length, 1);
    assert.equal(state.wallet.mainUsdtBalance, '100.0000');
    assert.equal(state.oldPkg.status, 'UPGRADED');
  });
});
