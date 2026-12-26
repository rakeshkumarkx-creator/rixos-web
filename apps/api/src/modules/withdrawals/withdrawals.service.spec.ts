import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { WithdrawalsService } from './withdrawals.service';
import { hashSecretValue } from '../auth/password-hash';
// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';

const USER_ID = 'user-1';

function makeService(
  walletState: Record<string, string>,
  existing: Array<Record<string, unknown>> = [],
  txnHash: string | null = hashSecretValue('123456'),
  signerMock?: unknown,
) {
  const wallet: Record<string, string> = {
    mainUsdtBalance: '0.0000',
    personalRoiWallet: '0.0000',
    directLevelWallet: '0.0000',
    differentialWallet: '0.0000',
    sameRankExtraWallet: '0.0000',
    rewardPoolWallet: '0.0000',
    totalWithdrawn: '0.0000',
    earningWithdrawn: '0.0000',
    ...walletState,
  };
  const withdrawals = new Map<string, Record<string, unknown>>();
  for (const w of existing) {
    withdrawals.set(String(w.idempotencyKey), w);
    withdrawals.set(String(w.id), w);
  }
  const batches: Array<{ entries: Array<Record<string, string>> }> = [];
  const holdBatches = new Map<string, { entries: Array<Record<string, string>> }>();

  const applyDelta = (data: Record<string, { decrement?: string; increment?: string }>) => {
    for (const [field, delta] of Object.entries(data)) {
      const cur = Number(wallet[field] ?? '0');
      const dec = delta.decrement ? Number(delta.decrement) : 0;
      const inc = delta.increment ? Number(delta.increment) : 0;
      wallet[field] = (cur - dec + inc).toFixed(4);
    }
  };

  const txMock = {
    user: {
      findUnique: async () => ({ transactionPasswordHash: txnHash }),
    },
    wallet: {
      findUnique: async () => ({ userId: USER_ID, ...wallet }),
      update: async ({ data }: { data: Record<string, { decrement?: string; increment?: string }> }) => {
        applyDelta(data);
        return { userId: USER_ID, ...wallet };
      },
    },
    withdrawalRequest: {
      findFirst: async () => null,
      findUnique: async ({ where }: { where: { idempotencyKey?: string; id?: string } }) =>
        withdrawals.get(where.idempotencyKey ?? where.id ?? '') ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `wd-${withdrawals.size + 1}`, ...data };
        withdrawals.set(String(data.idempotencyKey), row);
        withdrawals.set(String(row.id), row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = withdrawals.get(where.id);
        if (row) Object.assign(row, data);
        return row;
      },
    },
    systemTreasuryWallet: {
      upsert: async () => ({}),
    },
    doubleEntryBatch: {
      findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
        holdBatches.get(where.idempotencyKey) ?? null,
    },
    auditLog: {
      create: async () => ({}),
    },
  };

  const prismaMock = {
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    withdrawalRequest: {
      findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) =>
        withdrawals.get(where.id ?? where.idempotencyKey ?? '') ?? null,
      findFirst: async () => null,
      count: async ({ where }: { where: { userId: string; status: string } }) =>
        [...withdrawals.values()].filter((w) => w.userId === where.userId && w.status === where.status).length,
      aggregate: async ({ where }: { where: { userId: string; status: string } }) => {
        const sum = [...withdrawals.values()]
          .filter((w) => w.userId === where.userId && w.status === where.status)
          .reduce((acc, w) => acc + Number(w.netUserAmount ?? 0), 0);
        return { _sum: { netUserAmount: sum > 0 ? String(sum) : null } };
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = withdrawals.get(where.id);
        if (row) Object.assign(row, data);
        return row;
      },
      findMany: async () =>
        [...new Map([...withdrawals.values()].map((w) => [w.id, w])).values()].filter(
          (w) => w.status === 'PENDING',
        ),
    },
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        isActive: true,
        isWithdrawalFrozen: false,
        transactionPasswordHash: txnHash,
      }),
    },
  };
  const doubleEntryMock = {
    recordBatch: async (input: { batchType?: string; idempotencyKey?: string; entries: Array<Record<string, string>> }) => {
      batches.push({ entries: input.entries });
      if (input.batchType === 'WITHDRAWAL_HOLD' && input.idempotencyKey) {
        holdBatches.set(input.idempotencyKey, { entries: input.entries });
      }
      return {};
    },
  };

  const service = new WithdrawalsService(
    prismaMock as never,
    doubleEntryMock as never,
    { recordWithdrawalContribution: async () => ({ deduplicated: false }) } as never,
    undefined,
    undefined,
    signerMock as never,
  );
  return { service, wallet, batches, withdrawals };
}

describe('WithdrawalsService waterfall debit (main + earning wallets)', () => {
  it('debits earning wallets first when they fully cover the withdrawal', async () => {
    const { service, wallet, batches } = makeService({
      mainUsdtBalance: '100.0000',
      personalRoiWallet: '50.0000',
    });
    const res = await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      txnPassword: '123456',
      idempotencyKey: 'wd-test-earning-first',
      actorId: USER_ID,
    });
    assert.equal(res.deduplicated, false);
    assert.equal(wallet.mainUsdtBalance, '100.0000');
    assert.equal(wallet.personalRoiWallet, '10.0000');
    const debits = batches[0].entries.filter((e) => e.debitAccount);
    assert.equal(debits.length, 1);
    assert.equal(debits[0].debitAccount, `WALLET:${USER_ID}:PERSONAL_ROI`);
    assert.equal(debits[0].amount, '40.0000');
  });

  it('waterfalls across earning wallets first, then main wallet last', async () => {
    const { service, wallet, batches } = makeService({
      mainUsdtBalance: '25.0000',
      personalRoiWallet: '33.0000',
      directLevelWallet: '5.0000',
    });
    await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      txnPassword: '123456',
      idempotencyKey: 'wd-test-waterfall',
      actorId: USER_ID,
    });
    assert.equal(wallet.mainUsdtBalance, '23.0000');
    assert.equal(wallet.personalRoiWallet, '0.0000');
    assert.equal(wallet.directLevelWallet, '0.0000');
    const debits = batches[0].entries.filter((e) => e.debitAccount);
    assert.equal(debits.length, 3);
    assert.equal(debits[0].debitAccount, `WALLET:${USER_ID}:PERSONAL_ROI`);
    assert.equal(debits[0].amount, '33.0000');
    assert.equal(debits[1].debitAccount, `WALLET:${USER_ID}:DIRECT_LEVEL`);
    assert.equal(debits[1].amount, '5.0000');
    assert.equal(debits[2].debitAccount, `WALLET:${USER_ID}:MAIN_USDT`);
    assert.equal(debits[2].amount, '2.0000');
    const credit = batches[0].entries.find((e) => e.creditAccount);
    assert.equal(credit?.creditAccount, 'TREASURY:WITHDRAWAL_ESCROW');
    assert.equal(credit?.amount, '40.0000');
  });

  it('rejects when total withdrawable (main + earnings) is below the gross amount', async () => {
    const { service, wallet, batches } = makeService({
      mainUsdtBalance: '10.0000',
      personalRoiWallet: '5.0000',
    });
    await assert.rejects(
      () =>
        service.requestWithdrawal({
          userId: USER_ID,
          grossAmountUsdt: '20.0000',
          toAddress: '0x1111111111111111111111111111111111111111',
          txnPassword: '123456',
      idempotencyKey: 'wd-test-insufficient',
          actorId: USER_ID,
        }),
      BadRequestException,
    );
    assert.equal(batches.length, 0);
    assert.equal(wallet.mainUsdtBalance, '10.0000');
    assert.equal(wallet.personalRoiWallet, '5.0000');
  });

  it('rejection refunds the full gross amount back to main wallet balance', async () => {
    const { service, wallet } = makeService(
      { mainUsdtBalance: '0.0000', personalRoiWallet: '18.0000' },
      [
        {
          id: 'wd-1',
          userId: USER_ID,
          status: 'PENDING',
          grossAmount: '40.0000',
          netUserAmount: '36.0000',
          companyFee: '2.0000',
          poolFee: '2.0000',
          toAddress: '0x1111111111111111111111111111111111111111',
          txnPassword: '123456',
      idempotencyKey: 'wd-test-refund',
        },
      ],
    );
    const res = await service.rejectWithdrawal({
      withdrawalId: 'wd-1',
      adminId: 'admin-1',
      reason: 'Invalid destination address',
    });
    assert.equal(res.deduplicated, false);
    assert.equal(res.refundedAmountUsdt, '40.0000');
    assert.equal(wallet.mainUsdtBalance, '40.0000');
    assert.equal(wallet.personalRoiWallet, '18.0000');
  });

  it('settlement increments totalWithdrawn by gross and earningWithdrawn by earning-bucket debits only', async () => {
    const { service, wallet } = makeService({
      mainUsdtBalance: '25.0000',
      personalRoiWallet: '33.0000',
      directLevelWallet: '5.0000',
    });
    const req = await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      txnPassword: '123456',
      idempotencyKey: 'wd-test-counters-waterfall',
      actorId: USER_ID,
    });
    const txHash = `0x${'a'.repeat(64)}`;
    const approved = await service.approveWithdrawal({
      withdrawalId: String(req.withdrawal.id),
      adminId: 'admin-1',
      txHash,
    });
    assert.equal(approved.deduplicated, false);
    assert.equal(wallet.totalWithdrawn, '40.0000');
    assert.equal(wallet.earningWithdrawn, '38.0000');

    // Dedup: approving the same withdrawal again must not double-count.
    const again = await service.approveWithdrawal({
      withdrawalId: String(req.withdrawal.id),
      adminId: 'admin-1',
      txHash,
    });
    assert.equal(again.deduplicated, true);
    assert.equal(wallet.totalWithdrawn, '40.0000');
    assert.equal(wallet.earningWithdrawn, '38.0000');
  });

  it('settlement with earning-only funding increments both counters by gross', async () => {
    const { service, wallet } = makeService({
      mainUsdtBalance: '100.0000',
      personalRoiWallet: '50.0000',
    });
    const req = await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      txnPassword: '123456',
      idempotencyKey: 'wd-test-counters-earning',
      actorId: USER_ID,
    });
    await service.approveWithdrawal({
      withdrawalId: String(req.withdrawal.id),
      adminId: 'admin-1',
      txHash: `0x${'b'.repeat(64)}`,
    });
    assert.equal(wallet.totalWithdrawn, '40.0000');
    assert.equal(wallet.earningWithdrawn, '40.0000');
    assert.equal(wallet.mainUsdtBalance, '100.0000');
  });

  it('settlement with main-only funding (no earnings) increments totalWithdrawn but not earningWithdrawn', async () => {
    const { service, wallet } = makeService({
      mainUsdtBalance: '100.0000',
      personalRoiWallet: '0.0000',
    });
    const req = await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      txnPassword: '123456',
      idempotencyKey: 'wd-test-counters-main',
      actorId: USER_ID,
    });
    await service.approveWithdrawal({
      withdrawalId: String(req.withdrawal.id),
      adminId: 'admin-1',
      txHash: `0x${'c'.repeat(64)}`,
    });
    assert.equal(wallet.totalWithdrawn, '40.0000');
    assert.equal(wallet.earningWithdrawn, '0.0000');
    assert.equal(wallet.mainUsdtBalance, '60.0000');
  });

  it('rejection after waterfall request leaves both withdrawn counters at zero', async () => {
    const { service, wallet } = makeService({
      mainUsdtBalance: '25.0000',
      personalRoiWallet: '33.0000',
    });
    const req = await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      txnPassword: '123456',
      idempotencyKey: 'wd-test-counters-reject',
      actorId: USER_ID,
    });
    await service.rejectWithdrawal({
      withdrawalId: String(req.withdrawal.id),
      adminId: 'admin-1',
      reason: 'Smoke test rejection',
    });
    assert.equal(wallet.totalWithdrawn, '0.0000');
    assert.equal(wallet.earningWithdrawn, '0.0000');
    // Full gross refunded to main wallet (conserves total withdrawable:
    // request drained ROI 33 + main 7, rejection returns 40 to main).
    assert.equal(wallet.mainUsdtBalance, '58.0000');
    assert.equal(wallet.personalRoiWallet, '0.0000');
  });

  it('rejects withdrawal with a wrong transaction password and debits nothing', async () => {
    const { service, wallet, batches } = makeService({ mainUsdtBalance: '100.0000' });
    await assert.rejects(
      () =>
        service.requestWithdrawal({
          userId: USER_ID,
          grossAmountUsdt: '40.0000',
          toAddress: '0x1111111111111111111111111111111111111111',
          txnPassword: '999999',
          idempotencyKey: 'wd-test-wrong-txn',
          actorId: USER_ID,
        }),
      BadRequestException,
    );
    assert.equal(wallet.mainUsdtBalance, '100.0000');
    assert.equal(batches.length, 0);
  });

  it('rejects withdrawal when transaction password is not set', async () => {
    const { service, wallet, batches } = makeService({ mainUsdtBalance: '100.0000' }, [], null);
    await assert.rejects(
      () =>
        service.requestWithdrawal({
          userId: USER_ID,
          grossAmountUsdt: '40.0000',
          toAddress: '0x1111111111111111111111111111111111111111',
          txnPassword: '123456',
          idempotencyKey: 'wd-test-unset-txn',
          actorId: USER_ID,
        }),
      /not set/,
    );
    assert.equal(wallet.mainUsdtBalance, '100.0000');
    assert.equal(batches.length, 0);
  });
  describe('auto payout (Phase 2/3)', () => {
    const AUTO_HASH = `0x${'a'.repeat(64)}`;
    const pendingRow = () => ({
      id: 'wd-pending',
      userId: USER_ID,
      grossAmount: '100.0000',
      netUserAmount: '90.0000',
      companyFee: '5.0000',
      poolFee: '5.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      idempotencyKey: 'wd-pending-key',
      status: 'PENDING',
      txHash: null,
      processedAt: null,
      user: { id: USER_ID, isActive: true, isWithdrawalFrozen: false },
    });
    const completedRow = () => ({
      id: 'wd-done',
      userId: USER_ID,
      grossAmount: '10.0000',
      netUserAmount: '9.0000',
      companyFee: '0.5000',
      poolFee: '0.5000',
      toAddress: '0x1111111111111111111111111111111111111111',
      idempotencyKey: 'wd-done-key',
      status: 'COMPLETED',
      txHash: `0x${'b'.repeat(64)}`,
      processedAt: new Date(),
      user: { id: USER_ID, isActive: true, isWithdrawalFrozen: false },
    });
    const makeSigner = () => {
      const sent: Array<{ toAddress: string; amountUsdt: string }> = [];
      return {
        sent,
        signer: {
          sendUsdtPayout: async (args: { toAddress: string; amountUsdt: string }) => {
            sent.push(args);
            return { txHash: AUTO_HASH, fromAddress: '0x2222222222222222222222222222222222222222' };
          },
          getBalances: async () => ({ address: '0x2222222222222222222222222222222222222222', usdt: '10000', bnb: '1' }),
        },
      };
    };
    const withAutoEnv = async (extra: Record<string, string>, fn: () => Promise<void>) => {
      const keys = ['PAYOUT_AUTO_ENABLED', 'PAYOUT_HOT_WALLET_PRIVATE_KEY', 'PAYOUT_AUTO_MAX_PER_TX_USDT', 'PAYOUT_AUTO_DAILY_LIMIT_USDT', ...Object.keys(extra)];
      const prev = new Map(keys.map((k) => [k, process.env[k]]));
      process.env.PAYOUT_AUTO_ENABLED = 'true';
      process.env.PAYOUT_HOT_WALLET_PRIVATE_KEY = `0x${'1'.repeat(64)}`;
      delete process.env.PAYOUT_AUTO_MAX_PER_TX_USDT;
      delete process.env.PAYOUT_AUTO_DAILY_LIMIT_USDT;
      for (const [k, v] of Object.entries(extra)) process.env[k] = v;
      try {
        await fn();
      } finally {
        for (const k of keys) {
          const v = prev.get(k);
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    };

    it('stays manual when auto payout flag is off (signer never called)', async () => {
      const { signer, sent } = makeSigner();
      const { service } = makeService({ mainUsdtBalance: '0.0000' }, [completedRow(), pendingRow()], hashSecretValue('123456'), signer);
      const prev = process.env.PAYOUT_AUTO_ENABLED;
      delete process.env.PAYOUT_AUTO_ENABLED;
      try {
        const res = await service.processAutoPayout('wd-pending', USER_ID);
        assert.equal(res.skipped, true);
        assert.equal(res.reason, 'auto-disabled');
        assert.equal(sent.length, 0);
      } finally {
        if (prev === undefined) delete process.env.PAYOUT_AUTO_ENABLED;
        else process.env.PAYOUT_AUTO_ENABLED = prev;
      }
    });

    it('eligible non-first withdrawal: broadcasts once, stores hash, settles COMPLETED', async () => {
      await withAutoEnv({}, async () => {
        const { signer, sent } = makeSigner();
        const { service, withdrawals } = makeService(
          { mainUsdtBalance: '0.0000' },
          [completedRow(), pendingRow()],
          hashSecretValue('123456'),
          signer,
        );
        const res = await service.processAutoPayout('wd-pending', USER_ID);
        assert.equal(res.skipped, false);
        assert.equal(sent.length, 1);
        assert.equal(sent[0].amountUsdt, '90.0000');
        const row = withdrawals.get('wd-pending');
        assert.equal(row?.status, 'COMPLETED');
        assert.equal(row?.txHash, AUTO_HASH);
        // Second call: already completed, no second broadcast/payment.
        const again = await service.processAutoPayout('wd-pending', USER_ID);
        assert.equal(again.skipped, true);
        assert.equal(sent.length, 1);
      });
    });

    it('first-ever withdrawal also auto-pays within limits (no manual gate)', async () => {
      await withAutoEnv({}, async () => {
        const { signer, sent } = makeSigner();
        const { service, withdrawals } = makeService({ mainUsdtBalance: '0.0000' }, [pendingRow()], hashSecretValue('123456'), signer);
        const res = await service.processAutoPayout('wd-pending', USER_ID);
        assert.equal(res.skipped, false);
        assert.equal(sent.length, 1);
        assert.equal(withdrawals.get('wd-pending')?.status, 'COMPLETED');
      });
    });

    it('amount above per-tx cap stays manual', async () => {
      await withAutoEnv({ PAYOUT_AUTO_MAX_PER_TX_USDT: '50' }, async () => {
        const { signer, sent } = makeSigner();
        const { service } = makeService(
          { mainUsdtBalance: '0.0000' },
          [completedRow(), pendingRow()],
          hashSecretValue('123456'),
          signer,
        );
        const res = await service.processAutoPayout('wd-pending', USER_ID);
        assert.equal(res.skipped, true);
        assert.equal(res.reason, 'above-per-tx-limit');
        assert.equal(sent.length, 0);
      });
    });

    it('retry tick auto-pays an eligible pending withdrawal that never broadcast', async () => {
      await withAutoEnv({}, async () => {
        const prevActor = process.env.SYSTEM_ACTOR_ID;
        process.env.SYSTEM_ACTOR_ID = 'system-actor';
        try {
          const { signer, sent } = makeSigner();
          const { service, withdrawals } = makeService(
            { mainUsdtBalance: '0.0000' },
            [completedRow(), pendingRow()],
            hashSecretValue('123456'),
            signer,
          );
          await (
            service as unknown as { runAutoPayoutRetryTick: () => Promise<void> }
          ).runAutoPayoutRetryTick();
          assert.equal(sent.length, 1);
          assert.equal(withdrawals.get('wd-pending')?.status, 'COMPLETED');
        } finally {
          if (prevActor === undefined) delete process.env.SYSTEM_ACTOR_ID;
          else process.env.SYSTEM_ACTOR_ID = prevActor;
        }
      });
    });

    it('retry tick leaves above-limit pending withdrawal manual (no broadcast)', async () => {
      await withAutoEnv({ PAYOUT_AUTO_MAX_PER_TX_USDT: '50' }, async () => {
        const prevActor = process.env.SYSTEM_ACTOR_ID;
        process.env.SYSTEM_ACTOR_ID = 'system-actor';
        try {
          const { signer, sent } = makeSigner();
          const { service, withdrawals } = makeService(
            { mainUsdtBalance: '0.0000' },
            [completedRow(), pendingRow()],
            hashSecretValue('123456'),
            signer,
          );
          await (
            service as unknown as { runAutoPayoutRetryTick: () => Promise<void> }
          ).runAutoPayoutRetryTick();
          assert.equal(sent.length, 0);
          assert.equal(withdrawals.get('wd-pending')?.status, 'PENDING');
        } finally {
          if (prevActor === undefined) delete process.env.SYSTEM_ACTOR_ID;
          else process.env.SYSTEM_ACTOR_ID = prevActor;
        }
      });
    });
  });

});
