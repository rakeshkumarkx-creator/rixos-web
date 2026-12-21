import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { WithdrawalsService } from './withdrawals.service';
// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';

const USER_ID = 'user-1';

function makeService(walletState: Record<string, string>, existing: Array<Record<string, unknown>> = []) {
  const wallet: Record<string, string> = {
    mainUsdtBalance: '0.0000',
    personalRoiWallet: '0.0000',
    directLevelWallet: '0.0000',
    differentialWallet: '0.0000',
    sameRankExtraWallet: '0.0000',
    rewardPoolWallet: '0.0000',
    ...walletState,
  };
  const withdrawals = new Map<string, Record<string, unknown>>();
  for (const w of existing) {
    withdrawals.set(String(w.idempotencyKey), w);
    withdrawals.set(String(w.id), w);
  }
  const batches: Array<{ entries: Array<Record<string, string>> }> = [];

  const applyDelta = (data: Record<string, { decrement?: string; increment?: string }>) => {
    for (const [field, delta] of Object.entries(data)) {
      const cur = Number(wallet[field] ?? '0');
      const dec = delta.decrement ? Number(delta.decrement) : 0;
      const inc = delta.increment ? Number(delta.increment) : 0;
      wallet[field] = (cur - dec + inc).toFixed(4);
    }
  };

  const txMock = {
    wallet: {
      findUnique: async () => ({ userId: USER_ID, ...wallet }),
      update: async ({ data }: { data: Record<string, { decrement?: string; increment?: string }> }) => {
        applyDelta(data);
        return { userId: USER_ID, ...wallet };
      },
    },
    withdrawalRequest: {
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
    auditLog: {
      create: async () => ({}),
    },
  };

  const prismaMock = {
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  };
  const doubleEntryMock = {
    recordBatch: async (input: { entries: Array<Record<string, string>> }) => {
      batches.push({ entries: input.entries });
      return {};
    },
  };

  const service = new WithdrawalsService(
    prismaMock as never,
    doubleEntryMock as never,
    {} as never,
  );
  return { service, wallet, batches, withdrawals };
}

describe('WithdrawalsService waterfall debit (main + earning wallets)', () => {
  it('debits only mainUsdtBalance when it fully covers the withdrawal', async () => {
    const { service, wallet, batches } = makeService({
      mainUsdtBalance: '100.0000',
      personalRoiWallet: '50.0000',
    });
    const res = await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      idempotencyKey: 'wd-test-main-only',
      actorId: USER_ID,
    });
    assert.equal(res.deduplicated, false);
    assert.equal(wallet.mainUsdtBalance, '60.0000');
    assert.equal(wallet.personalRoiWallet, '50.0000');
    const debits = batches[0].entries.filter((e) => e.debitAccount);
    assert.equal(debits.length, 1);
    assert.equal(debits[0].debitAccount, `WALLET:${USER_ID}:MAIN_USDT`);
    assert.equal(debits[0].amount, '40.0000');
  });

  it('waterfalls across earning wallets when main balance is insufficient', async () => {
    const { service, wallet, batches } = makeService({
      mainUsdtBalance: '25.0000',
      personalRoiWallet: '33.0000',
      directLevelWallet: '5.0000',
    });
    await service.requestWithdrawal({
      userId: USER_ID,
      grossAmountUsdt: '40.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      idempotencyKey: 'wd-test-waterfall',
      actorId: USER_ID,
    });
    assert.equal(wallet.mainUsdtBalance, '0.0000');
    assert.equal(wallet.personalRoiWallet, '18.0000');
    assert.equal(wallet.directLevelWallet, '5.0000');
    const debits = batches[0].entries.filter((e) => e.debitAccount);
    assert.equal(debits.length, 2);
    assert.equal(debits[0].debitAccount, `WALLET:${USER_ID}:MAIN_USDT`);
    assert.equal(debits[0].amount, '25.0000');
    assert.equal(debits[1].debitAccount, `WALLET:${USER_ID}:PERSONAL_ROI`);
    assert.equal(debits[1].amount, '15.0000');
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
});
