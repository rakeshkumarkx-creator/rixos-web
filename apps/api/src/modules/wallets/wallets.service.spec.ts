import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { WalletsService } from './wallets.service';

// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';

const SENDER = {
  id: 'u-sender',
  username: 'sender1',
  referralCode: 'RXSENDER01',
  isActive: true,
  role: 'MEMBER',
};
const RECEIVER = {
  id: 'u-receiver',
  username: 'recv1',
  referralCode: 'RXRECV0001',
  isActive: true,
  role: 'MEMBER',
};
const FROZEN = {
  id: 'u-frozen',
  username: 'frozen1',
  referralCode: 'RXFROZEN01',
  isActive: false,
  role: 'MEMBER',
};
const USERS = [SENDER, RECEIVER, FROZEN];

function makeService(opts?: {
  senderBalance?: string;
  receiverBalance?: string;
  senderEarning?: Record<string, string>;
  settings?: Record<string, string>;
}) {
  const wallets = new Map<string, Record<string, string>>();
  wallets.set(SENDER.id, {
    userId: SENDER.id,
    mainUsdtBalance: opts?.senderBalance ?? '100.0000',
    personalRoiWallet: opts?.senderEarning?.personalRoiWallet ?? '0.0000',
    directLevelWallet: opts?.senderEarning?.directLevelWallet ?? '0.0000',
    differentialWallet: opts?.senderEarning?.differentialWallet ?? '0.0000',
    sameRankExtraWallet: opts?.senderEarning?.sameRankExtraWallet ?? '0.0000',
    rewardPoolWallet: opts?.senderEarning?.rewardPoolWallet ?? '0.0000',
  });
  wallets.set(RECEIVER.id, {
    userId: RECEIVER.id,
    mainUsdtBalance: opts?.receiverBalance ?? '5.0000',
  });
  wallets.set(FROZEN.id, { userId: FROZEN.id, mainUsdtBalance: '0.0000' });

  const batches = new Map<string, Record<string, unknown>>();
  const audits: Array<Record<string, unknown>> = [];

  const findUserByWhere = (where: Record<string, unknown>) => {
    const or = (where.OR ?? []) as Array<Record<string, string>>;
    return (
      USERS.find((u) =>
        or.some(
          (cond) =>
            (cond.referralCode !== undefined && u.referralCode === cond.referralCode) ||
            (cond.username !== undefined && u.username === cond.username),
        ),
      ) ?? null
    );
  };

  const walletMock = {
    upsert: async ({ where, create }: { where: { userId: string }; create: { userId: string } }) => {
      const existing = wallets.get(where.userId);
      if (existing) return existing;
      const row = { userId: create.userId, mainUsdtBalance: '0.0000' };
      wallets.set(create.userId, row);
      return row;
    },
    findUnique: async ({ where }: { where: { userId: string } }) =>
      wallets.get(where.userId) ?? null,
    findUniqueOrThrow: async ({ where }: { where: { userId: string } }) => {
      const row = wallets.get(where.userId);
      if (!row) throw new Error('wallet not found');
      return row;
    },
    update: async ({
      where,
      data,
    }: {
      where: { userId: string };
      data: Record<string, { increment?: string; decrement?: string }>;
    }) => {
      const row = wallets.get(where.userId);
      if (!row) throw new Error('wallet not found');
      for (const [field, delta] of Object.entries(data)) {
        const next =
          Number(row[field] ?? '0') -
          (delta.decrement ? Number(delta.decrement) : 0) +
          (delta.increment ? Number(delta.increment) : 0);
        row[field] = next.toFixed(4);
      }
      return row;
    },
  };

  const userMock = {
    findUnique: async ({ where }: { where: { id: string } }) =>
      USERS.find((u) => u.id === where.id) ?? null,
    findFirst: async ({ where }: { where: Record<string, unknown> }) => findUserByWhere(where),
  };

  const txMock = {
    user: userMock,
    wallet: walletMock,
    doubleEntryBatch: {
      findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
        batches.get(where.idempotencyKey) ?? null,
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        audits.push(data);
        return data;
      },
    },
  };

  const prismaMock = {
    $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    user: userMock,
    wallet: walletMock,
  };

  const doubleEntryMock = {
    recordBatch: async (input: {
      idempotencyKey: string;
      entries: Array<{ debitAccount?: string; creditAccount?: string; amount: string }>;
    }) => {
      const existing = batches.get(input.idempotencyKey);
      if (existing) return { batch: existing, deduplicated: true };
      const batch = {
        id: `batch-${batches.size + 1}`,
        entries: input.entries.map((e) => ({
          debitAccount: e.debitAccount ?? null,
          creditAccount: e.creditAccount ?? null,
          amount: e.amount,
        })),
      };
      batches.set(input.idempotencyKey, batch);
      return { batch, deduplicated: false };
    },
  };

  const settings = opts?.settings ?? {};
  const settingsMock = {
    getSetting: async (key: string) => settings[key] ?? null,
  };

  const service = new WalletsService(
    prismaMock as never,
    doubleEntryMock as never,
    settingsMock as never,
  );
  return { service, wallets, audits, batches };
}

describe('WalletsService P2P transfer', () => {
  it('transfers main balance to receiver by referral code', async () => {
    const { service, wallets } = makeService();
    const res = await service.transferP2P(SENDER.id, {
      receiver: 'RXRECV0001',
      amountUsdt: '25',
      idempotencyKey: 'idem-1',
    });
    assert.equal(res.deduplicated, false);
    assert.equal(res.amountUsdt, '25.0000');
    assert.equal(res.receiver.username, 'recv1');
    assert.equal(res.senderMainBalanceAfter, '75.0000');
    assert.equal(wallets.get(SENDER.id)?.mainUsdtBalance, '75.0000');
    assert.equal(wallets.get(RECEIVER.id)?.mainUsdtBalance, '30.0000');
  });

  it('replay with same idempotency key does not move money twice', async () => {
    const { service, wallets } = makeService();
    const first = await service.transferP2P(SENDER.id, {
      receiver: 'recv1',
      amountUsdt: '10',
      idempotencyKey: 'idem-replay',
    });
    assert.equal(first.deduplicated, false);
    const second = await service.transferP2P(SENDER.id, {
      receiver: 'recv1',
      amountUsdt: '10',
      idempotencyKey: 'idem-replay',
    });
    assert.equal(second.deduplicated, true);
    assert.equal(wallets.get(SENDER.id)?.mainUsdtBalance, '90.0000');
    assert.equal(wallets.get(RECEIVER.id)?.mainUsdtBalance, '15.0000');
  });

  it('rejects transfer above sender balance', async () => {
    const { service, wallets } = makeService();
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'recv1',
          amountUsdt: '150',
          idempotencyKey: 'idem-big',
        }),
      (err: unknown) => err instanceof BadRequestException && /Insufficient/.test(err.message),
    );
    assert.equal(wallets.get(SENDER.id)?.mainUsdtBalance, '100.0000');
    assert.equal(wallets.get(RECEIVER.id)?.mainUsdtBalance, '5.0000');
  });

  it('rejects transfer below 10 USDT minimum', async () => {
    const { service } = makeService();
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'recv1',
          amountUsdt: '5',
          idempotencyKey: 'idem-small',
        }),
      (err: unknown) => err instanceof BadRequestException && /Minimum/.test(err.message),
    );
  });

  it('rejects transfer to self', async () => {
    const { service } = makeService();
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'RXSENDER01',
          amountUsdt: '10',
          idempotencyKey: 'idem-self',
        }),
      (err: unknown) => err instanceof BadRequestException && /yourself/.test(err.message),
    );
  });

  it('rejects unknown receiver and frozen receiver', async () => {
    const { service } = makeService();
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'nosuchuser',
          amountUsdt: '10',
          idempotencyKey: 'idem-unknown',
        }),
      (err: unknown) => err instanceof BadRequestException && /not found/.test(err.message),
    );
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'frozen1',
          amountUsdt: '10',
          idempotencyKey: 'idem-frozen',
        }),
      (err: unknown) => err instanceof BadRequestException && /not available/.test(err.message),
    );
  });

  it('rejects when P2P setting is disabled', async () => {
    const { service } = makeService({ settings: { P2P_TRANSFER_ENABLED: 'false' } });
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'recv1',
          amountUsdt: '10',
          idempotencyKey: 'idem-disabled',
        }),
      (err: unknown) => err instanceof BadRequestException && /disabled/.test(err.message),
    );
    const lookup = await service.lookupP2PReceiver(SENDER.id, 'recv1');
    assert.equal(lookup.enabled, false);
    assert.equal(lookup.receiver, null);
  });

  it('EARNING -> MAIN debits earning buckets in waterfall order, main untouched', async () => {
    const { service, wallets, batches } = makeService({
      senderEarning: { personalRoiWallet: '12.0000', directLevelWallet: '20.0000' },
    });
    const res = await service.transferP2P(SENDER.id, {
      receiver: 'recv1',
      amountUsdt: '25',
      idempotencyKey: 'idem-earn-main',
      senderWalletType: 'EARNING',
      receiverWalletType: 'MAIN',
    });
    assert.equal(res.senderWalletType, 'EARNING');
    assert.equal(res.receiverWalletType, 'MAIN');
    assert.equal(wallets.get(SENDER.id)?.personalRoiWallet, '0.0000');
    assert.equal(wallets.get(SENDER.id)?.directLevelWallet, '7.0000');
    assert.equal(wallets.get(SENDER.id)?.mainUsdtBalance, '100.0000');
    assert.equal(wallets.get(RECEIVER.id)?.mainUsdtBalance, '30.0000');
    const batch = [...batches.values()][0] as { entries: Array<{ debitAccount: string | null; creditAccount: string | null; amount: string }> };
    const debitTotal = batch.entries.filter((e) => e.debitAccount).reduce((a, e) => a + Number(e.amount), 0);
    const creditTotal = batch.entries.filter((e) => e.creditAccount).reduce((a, e) => a + Number(e.amount), 0);
    assert.equal(debitTotal, 25);
    assert.equal(creditTotal, 25);
    // replay same key dedupes for earning route too
    const replay = await service.transferP2P(SENDER.id, {
      receiver: 'recv1',
      amountUsdt: '25',
      idempotencyKey: 'idem-earn-main',
      senderWalletType: 'EARNING',
      receiverWalletType: 'MAIN',
    });
    assert.equal(replay.deduplicated, true);
    assert.equal(wallets.get(SENDER.id)?.directLevelWallet, '7.0000');
  });

  it('MAIN -> EARNING credits receiver Personal ROI (earning) bucket', async () => {
    const { service, wallets } = makeService();
    const res = await service.transferP2P(SENDER.id, {
      receiver: 'recv1',
      amountUsdt: '40',
      idempotencyKey: 'idem-main-earn',
      senderWalletType: 'MAIN',
      receiverWalletType: 'EARNING',
    });
    assert.equal(res.receiverWalletType, 'EARNING');
    assert.equal(wallets.get(SENDER.id)?.mainUsdtBalance, '60.0000');
    assert.equal(wallets.get(RECEIVER.id)?.personalRoiWallet, '40.0000');
    assert.equal(wallets.get(RECEIVER.id)?.mainUsdtBalance, '5.0000');
  });

  it('rejects EARNING source when earning balance insufficient even if main has funds', async () => {
    const { service, wallets } = makeService({
      senderEarning: { personalRoiWallet: '5.0000' },
    });
    await assert.rejects(
      () =>
        service.transferP2P(SENDER.id, {
          receiver: 'recv1',
          amountUsdt: '10',
          idempotencyKey: 'idem-earn-low',
          senderWalletType: 'EARNING',
        }),
      (err: unknown) => err instanceof BadRequestException && /Insufficient Earning/.test(err.message),
    );
    assert.equal(wallets.get(SENDER.id)?.mainUsdtBalance, '100.0000');
    assert.equal(wallets.get(SENDER.id)?.personalRoiWallet, '5.0000');
  });

  it('lookup resolves by username and referral code, flags self', async () => {
    const { service } = makeService();
    const byName = await service.lookupP2PReceiver(SENDER.id, 'recv1');
    assert.equal(byName.enabled, true);
    assert.equal(byName.receiver?.referralCode, 'RXRECV0001');
    const byCodeLower = await service.lookupP2PReceiver(SENDER.id, 'rxrecv0001');
    assert.equal(byCodeLower.receiver?.username, 'recv1');
    const self = await service.lookupP2PReceiver(SENDER.id, 'sender1');
    assert.equal(self.isSelf, true);
    assert.equal(self.receiver, null);
    const missing = await service.lookupP2PReceiver(SENDER.id, 'ghost');
    assert.equal(missing.receiver, null);
    assert.equal(missing.isSelf, false);
  });
});
