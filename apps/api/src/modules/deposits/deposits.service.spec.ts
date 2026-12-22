import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Role, TxStatus } from '@prisma/client';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { WalletsService } from '../wallets/wallets.service';
import { BEP20_TRANSFER_TOPIC, BscRpcVerifierService } from './bsc-rpc-verifier.service';
import { DepositsService } from './deposits.service';
// Financial sandbox for unit tests: mocked Prisma, no real DB/funds involved.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';


const COMPANY_WALLET = '0x721C3af506e08FBb051CC4301349e1d1b0D77bEE';
const USDT_CONTRACT = '0x55d398326f99059fF775485246999027B3197955';
const SENDER_WALLET = '0x1111111111111111111111111111111111111111';
const OTHER_WALLET = '0x2222222222222222222222222222222222222222';
const TX_HASH = '0x' + 'a'.repeat(64);
const USER_ID = 'user-1';
const OTHER_USER_ID = 'user-2';

function encodeAmountWei(wei: bigint): string {
  return '0x' + wei.toString(16).padStart(64, '0');
}

function padAddr(addr: string): string {
  return '0x' + addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

describe('DepositsService & BscRpcVerifierService (Stage 2C-1 Security & Unit Tests)', () => {
  function setup(opts?: {
    confirmations?: number;
    weiAmount?: bigint;
    recipient?: string;
    contract?: string;
    sender?: string;
    boundWallet?: string | null;
    minDeposit?: string;
    extraDuplicateLog?: boolean;
  }) {
    const deposits: Array<Record<string, unknown>> = [];
    const wallets = new Map<string, { userId: string; mainUsdtBalance: number; totalDeposited: number }>();
    const batches: Array<Record<string, unknown>> = [];
    const audits: Array<Record<string, unknown>> = [];
    let seq = 1;

    const users = new Map<string, { id: string; bep20WalletAddress: string | null }>([
      [
        USER_ID,
        {
          id: USER_ID,
          bep20WalletAddress: opts?.boundWallet === undefined ? SENDER_WALLET : opts.boundWallet,
        },
      ],
      [OTHER_USER_ID, { id: OTHER_USER_ID, bep20WalletAddress: OTHER_WALLET }],
    ]);

    const settingsMap = new Map<string, string>([
      ['COMPANY_DEPOSIT_WALLET_ADDRESS', COMPANY_WALLET],
      ['BSC_RPC_URL', 'https://rpc.ankr.com/bsc/test-key'],
      ['REQUIRED_BSC_CONFIRMATIONS', '15'],
      ['MIN_DEPOSIT_USDT', opts?.minDeposit ?? '100'],
      ['BSC_CHAIN_ID', '56'],
      ['USDT_CONTRACT_ADDRESS', USDT_CONTRACT],
    ]);

    const mockPrisma = {
      systemSetting: {
        findUnique: async ({ where }: { where: { key: string } }) => {
          const val = settingsMap.get(where.key);
          return val !== undefined ? { key: where.key, value: val, isSecret: false, version: 1 } : null;
        },
      },
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
        findFirst: async ({ where }: { where: { bep20WalletAddress: { equals: string } } }) => {
          const needle = where.bep20WalletAddress.equals.toLowerCase();
          for (const u of users.values()) {
            if (u.bep20WalletAddress?.toLowerCase() === needle) return { id: u.id };
          }
          return null;
        },
      },
      depositRequest: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          deposits.find((d) => d.id === where.id) ?? null,
        findFirst: async ({ where }: { where: { txHash: string } }) =>
          deposits
            .filter((d) => d.txHash === where.txHash)
            .sort((a, b) => {
              const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
              const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
              return ta - tb;
            })[0] ?? null,
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = deposits.findIndex((d) => d.id === where.id);
          deposits[idx] = { ...deposits[idx], ...data };
          return deposits[idx];
        },
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
        const tx = {
          depositRequest: {
            findUnique: async ({ where }: { where: { id: string } }) =>
              deposits.find((d) => d.id === where.id) ?? null,
            findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
              const found = deposits.find((d) => d.id === where.id);
              if (!found) throw new Error('Not found');
              return found;
            },
            findFirst: async ({
              where,
            }: {
              where: {
                id: { not: string };
                txHash: string;
                status: { in: string[] };
                OR: Array<{ logIndex: number | null }>;
              };
            }) =>
              deposits.find(
                (d) =>
                  d.id !== where.id.not &&
                  d.txHash === where.txHash &&
                  where.status.in.includes(String(d.status)) &&
                  where.OR.some((cond) => (d.logIndex ?? null) === cond.logIndex),
              ) ?? null,
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const dup = deposits.find(
                (d) =>
                  d.txHash === data.txHash &&
                  (d.logIndex ?? null) === (data.logIndex ?? null),
              );
              if (dup) throw { code: 'P2002' };
              const row = { id: `dep-${seq++}`, ...data, createdAt: new Date() };
              deposits.push(row);
              return row;
            },
            update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
              const idx = deposits.findIndex((d) => d.id === where.id);
              const next = { ...deposits[idx], ...data };
              const dup = deposits.find(
                (d, i) =>
                  i !== idx &&
                  d.txHash === next.txHash &&
                  (d.logIndex ?? null) === (next.logIndex ?? null),
              );
              if (dup) throw { code: 'P2002' };
              deposits[idx] = next;
              return next;
            },
          },
          wallet: {
            upsert: async ({ where }: { where: { userId: string } }) => {
              if (!wallets.has(where.userId)) {
                wallets.set(where.userId, { userId: where.userId, mainUsdtBalance: 0, totalDeposited: 0 });
              }
              return wallets.get(where.userId)!;
            },
            findUniqueOrThrow: async ({ where }: { where: { userId: string } }) => wallets.get(where.userId)!,
            update: async ({
              where,
              data,
            }: {
              where: { userId: string };
              data: { mainUsdtBalance: { increment: string }; totalDeposited: { increment: string } };
            }) => {
              const w = wallets.get(where.userId)!;
              w.mainUsdtBalance += Number(data.mainUsdtBalance.increment);
              w.totalDeposited += Number(data.totalDeposited.increment);
              return w;
            },
          },
          doubleEntryBatch: {
            findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
              batches.find((b) => b.idempotencyKey === where.idempotencyKey) ?? null,
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: `batch-${seq++}`, ...data, entries: [] };
              batches.push(row);
              return row;
            },
          },
          auditLog: {
            create: async ({ data }: { data: Record<string, unknown> }) => {
              audits.push(data);
              return data;
            },
          },
        };
        return fn(tx);
      },
    };

    const settingsService = new SystemSettingsService(mockPrisma as never);
    const doubleEntryService = new DoubleEntryService(mockPrisma as never);
    const walletsService = new WalletsService(mockPrisma as never, doubleEntryService);
    const verifier = new BscRpcVerifierService();

    const confirmations = opts?.confirmations ?? 15;
    const txBlock = 1000n;
    const latestBlock = txBlock + BigInt(confirmations) - 1n;
    const blockHash = '0x' + 'b'.repeat(64);
    const wei = opts?.weiAmount ?? 250n * 10n ** 18n;

    verifier.setRpcCallForTesting((async (_url: string, method: string) => {
      if (method === 'eth_chainId') return '0x38';
      if (method === 'eth_blockNumber') return '0x' + latestBlock.toString(16);
      if (method === 'eth_getLogs') {
        const mkLog = (sender: string, amountWei: bigint, logIndexHex: string, tx: string) => ({
          address: USDT_CONTRACT,
          topics: [BEP20_TRANSFER_TOPIC, padAddr(sender), padAddr(COMPANY_WALLET)],
          data: encodeAmountWei(amountWei),
          logIndex: logIndexHex,
          blockNumber: '0x' + txBlock.toString(16),
          blockHash,
          transactionHash: tx,
        });
        return [
          mkLog(SENDER_WALLET, 250n * 10n ** 18n, '0x2', TX_HASH),
          mkLog('0x3333333333333333333333333333333333333333', 250n * 10n ** 18n, '0x3', '0x' + 'c'.repeat(64)),
          mkLog(SENDER_WALLET, 50n * 10n ** 18n, '0x4', '0x' + 'd'.repeat(64)),
        ];
      }
      if (method === 'eth_getBlockByNumber') return { hash: blockHash };
      if (method === 'eth_getTransactionReceipt') {
        const log1 = {
          address: opts?.contract ?? USDT_CONTRACT,
          topics: [
            BEP20_TRANSFER_TOPIC,
            padAddr(opts?.sender ?? SENDER_WALLET),
            padAddr(opts?.recipient ?? COMPANY_WALLET),
          ],
          data: encodeAmountWei(wei),
          logIndex: '0x2',
          blockNumber: '0x' + txBlock.toString(16),
          blockHash,
        };
        return {
          status: '0x1',
          blockNumber: '0x' + txBlock.toString(16),
          blockHash,
          logs: opts?.extraDuplicateLog ? [log1, { ...log1, logIndex: '0x3' }] : [log1],
        };
      }
      throw new Error(`Unexpected RPC method: ${method}`);
    }) as never);

    const depositsService = new DepositsService(
      mockPrisma as never,
      settingsService,
      walletsService,
      verifier,
    );

    return { depositsService, deposits, wallets, batches, audits };
  }

  it('falls back to another BSC RPC endpoint when the primary returns HTTP 403', async () => {
    const verifier = new BscRpcVerifierService();
    const originalFetch = globalThis.fetch;
    const seenUrls: string[] = [];
    globalThis.fetch = (async (url: string, init?: { body?: string }) => {
      seenUrls.push(String(url));
      if (String(url).includes('publicnode')) {
        return { ok: false, status: 403, json: async () => ({}) } as Response;
      }
      const body = JSON.parse(init?.body ?? '{}') as { method?: string };
      const result = body.method === 'eth_chainId' ? '0x38' : null;
      return { ok: true, status: 200, json: async () => ({ result }) } as Response;
    }) as never;
    try {
      await assert.rejects(
        verifier.verifyTransferToCompanyWallet({
          rpcUrl: 'https://bsc-rpc.publicnode.com',
          expectedChainId: 56,
          usdtContractAddress: USDT_CONTRACT,
          companyDepositWalletAddress: COMPANY_WALLET,
          txHash: TX_HASH,
        }),
        /receipt not found/i,
      );
      assert.ok(
        seenUrls.some((u) => u.includes('bsc-dataseed.binance.org')),
        'expected fallback endpoint to be called after primary 403',
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('verifies a valid BEP-20 USDT deposit with matching bound wallet and credits Wallet.mainUsdtBalance', async () => {
    const { depositsService, wallets, batches } = setup();
    const submitted = await depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });

    const result = await depositsService.verifyDeposit(submitted.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal(result.deduplicated, false);
    assert.equal(result.deposit.status, TxStatus.VERIFIED);
    assert.equal(wallets.get(USER_ID)?.mainUsdtBalance, 250);
    assert.equal(batches.length, 1);

    // Duplicate verification is idempotent
    const second = await depositsService.verifyDeposit(submitted.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal(second.deduplicated, true);
    assert.equal(batches.length, 1);
  });

  it('enforces IDOR protection: blocks Member from verifying another Member deposit', async () => {
    const { depositsService } = setup();
    const submitted = await depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });

    await assert.rejects(
      () =>
        depositsService.verifyDeposit(submitted.id as string, {
          actorId: OTHER_USER_ID,
          actorRole: Role.MEMBER,
        }),
      ForbiddenException,
    );
  });

  it('credits deposit from any wallet, even if sender mismatches bound wallet or member is unbound', async () => {
    const mismatch = setup({ sender: OTHER_WALLET, boundWallet: SENDER_WALLET });
    const subMismatch = await mismatch.depositsService.submitDeposit({
      userId: USER_ID,
      txHash: TX_HASH,
    });
    const resMismatch = await mismatch.depositsService.verifyDeposit(subMismatch.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal((resMismatch as { manualReviewRequired?: boolean }).manualReviewRequired, undefined);
    assert.equal(resMismatch.deposit.status, TxStatus.VERIFIED);
    assert.equal(mismatch.wallets.get(USER_ID)?.mainUsdtBalance, 250);

    // Unbound member wallet: any-wallet payment still auto-credits the submitter
    const unbound = setup({ boundWallet: null });
    const subUnbound = await unbound.depositsService.submitDeposit({
      userId: USER_ID,
      txHash: TX_HASH,
    });
    const memberTry = await unbound.depositsService.verifyDeposit(subUnbound.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal((memberTry as { manualReviewRequired?: boolean }).manualReviewRequired, undefined);
    assert.equal(memberTry.deposit.status, TxStatus.VERIFIED);
    assert.equal(unbound.wallets.get(USER_ID)?.mainUsdtBalance, 250);

    // Admin verifying an already credited deposit is a no-op (deduplicated)
    const adminApprove = await unbound.depositsService.verifyDeposit(subUnbound.id as string, {
      actorId: 'admin-1',
      actorRole: Role.SUPER_ADMIN,
    });
    assert.equal(adminApprove.deposit.status, TxStatus.VERIFIED);
    assert.equal(unbound.wallets.get(USER_ID)?.mainUsdtBalance, 250);
  });

  it('never credits the same txHash twice: resubmit returns existing, other account is rejected at submit, second credit is blocked', async () => {
    const { depositsService, deposits, wallets } = setup();

    const first = await depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    const again = await depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    assert.equal(again.id, first.id);
    assert.equal(deposits.length, 1);

    await assert.rejects(
      () => depositsService.submitDeposit({ userId: OTHER_USER_ID, txHash: TX_HASH }),
      ConflictException,
    );
    assert.equal(deposits.length, 1);

    const credited = await depositsService.verifyDeposit(first.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal(credited.deposit.status, TxStatus.VERIFIED);
    assert.equal(wallets.get(USER_ID)?.mainUsdtBalance, 250);

    // Simulate a pre-fix duplicate row for another account: crediting it must be blocked.
    deposits.push({
      id: 'dep-dup',
      userId: OTHER_USER_ID,
      txHash: TX_HASH,
      logIndex: null,
      amountUsdt: '250.0000',
      status: TxStatus.PENDING,
      createdAt: new Date(),
    });
    await assert.rejects(
      () =>
        depositsService.verifyDeposit('dep-dup', {
          actorId: OTHER_USER_ID,
          actorRole: Role.MEMBER,
        }),
      ConflictException,
    );
    assert.equal(wallets.has(OTHER_USER_ID), false);
    assert.equal(wallets.get(USER_ID)?.mainUsdtBalance, 250);
  });

  it('rejects wrong USDT contract, wrong recipient, >4 decimal truncation, ambiguous multi-log, and decimal min deposit', async () => {
    const wrongContract = setup({ contract: '0x9999999999999999999999999999999999999999' });
    const d1 = await wrongContract.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    await assert.rejects(
      () =>
        wrongContract.depositsService.verifyDeposit(d1.id as string, {
          actorId: USER_ID,
          actorRole: Role.MEMBER,
        }),
      BadRequestException,
    );

    const wrongTo = setup({ recipient: OTHER_WALLET });
    const d2 = await wrongTo.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    await assert.rejects(
      () =>
        wrongTo.depositsService.verifyDeposit(d2.id as string, {
          actorId: USER_ID,
          actorRole: Role.MEMBER,
        }),
      BadRequestException,
    );

    // Finer than 4 decimals (e.g. + 1 wei) rejected to prevent silent truncation
    const fineWei = setup({ weiAmount: 150n * 10n ** 18n + 1n });
    const d3 = await fineWei.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    await assert.rejects(
      () =>
        fineWei.depositsService.verifyDeposit(d3.id as string, {
          actorId: USER_ID,
          actorRole: Role.MEMBER,
        }),
      BadRequestException,
    );

    // Multiple Transfer logs without logIndex rejected
    const multiLog = setup({ extraDuplicateLog: true });
    const d4 = await multiLog.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    await assert.rejects(
      () =>
        multiLog.depositsService.verifyDeposit(d4.id as string, {
          actorId: USER_ID,
          actorRole: Role.MEMBER,
        }),
      BadRequestException,
    );

    // Decimal MIN_DEPOSIT_USDT (100.5) rejects 100.4999
    const decMin = setup({
      minDeposit: '100.5',
      weiAmount: 1004999n * 10n ** 14n,
    });
    const d5 = await decMin.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    await assert.rejects(
      () =>
        decMin.depositsService.verifyDeposit(d5.id as string, {
          actorId: USER_ID,
          actorRole: Role.MEMBER,
        }),
      BadRequestException,
    );

    // Duplicate txHash submission by the same member returns the existing
    // record (idempotent) instead of creating a second row
    const dup = setup();
    const firstDup = await dup.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    const againDup = await dup.depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH });
    assert.equal(againDup.id, firstDup.id);
    assert.equal(dup.deposits.length, 1);
  });

  it('credits when on-chain amount matches the expected amount stated at submit', async () => {
    const { depositsService, wallets } = setup();
    const submitted = await depositsService.submitDeposit({
      userId: USER_ID,
      txHash: TX_HASH,
      expectedAmountUsdt: '250',
    });
    assert.equal(String((submitted as unknown as { amountUsdt: unknown }).amountUsdt), '250.0000');
    const result = await depositsService.verifyDeposit(submitted.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal(result.deposit.status, TxStatus.VERIFIED);
    assert.equal(wallets.get(USER_ID)?.mainUsdtBalance, 250);
  });

  it('queues manual review (no credit) when on-chain amount differs from expected amount', async () => {
    const { depositsService, wallets } = setup();
    const submitted = await depositsService.submitDeposit({
      userId: USER_ID,
      txHash: TX_HASH,
      expectedAmountUsdt: '200',
    });
    const result = await depositsService.verifyDeposit(submitted.id as string, {
      actorId: USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal((result as { manualReviewRequired?: boolean }).manualReviewRequired, true);
    assert.equal(result.deposit.status, TxStatus.PENDING);
    assert.equal(wallets.size, 0);
  });

  it('rejects submit when expected amount is below the configured minimum', async () => {
    const { depositsService } = setup();
    await assert.rejects(
      () => depositsService.submitDeposit({ userId: USER_ID, txHash: TX_HASH, expectedAmountUsdt: '50' }),
      BadRequestException,
    );
  });

  it('auto-detects incoming transfers: records only bound-sender transfers at/above minimum, skips duplicates', async () => {
    const { depositsService, deposits } = setup();
    const created = await depositsService.scanIncomingTransfers();
    assert.equal(created, 1);
    assert.equal(deposits.length, 1);
    assert.equal((deposits[0] as { userId: string }).userId, USER_ID);
    assert.equal((deposits[0] as { txHash: string }).txHash, TX_HASH);
    assert.equal((deposits[0] as { amountUsdt: string }).amountUsdt, '250.0000');
    // Second scan: same log is a duplicate and must not create another record
    const createdAgain = await depositsService.scanIncomingTransfers();
    assert.equal(createdAgain, 0);
    assert.equal(deposits.length, 1);
  });
});
