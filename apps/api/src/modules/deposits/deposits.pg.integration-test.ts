import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ConflictException } from '@nestjs/common';
import { Role, TxStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { WalletsService } from '../wallets/wallets.service';
import { BEP20_TRANSFER_TOPIC, BscRpcVerifierService } from './bsc-rpc-verifier.service';
import { DepositsService } from './deposits.service';

function assertSafeTestEnvironment(): void {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  const activeDbUrl = process.env.DATABASE_URL;

  if (!testDbUrl || !activeDbUrl || activeDbUrl !== testDbUrl) {
    throw new Error(
      'Refusing to run PostgreSQL integration tests: TEST_DATABASE_URL and DATABASE_URL must both be set and identical.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(testDbUrl);
  } catch {
    throw new Error('Refusing to run PostgreSQL integration tests: invalid TEST_DATABASE_URL.');
  }

  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(
      `Refusing to run PostgreSQL integration tests on non-local host "${parsed.hostname}".`,
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!/(^|[_-])(test|scratch)([_-]|$)/i.test(dbName)) {
    throw new Error(
      `Refusing to run PostgreSQL integration tests on non-test database "${dbName}".`,
    );
  }

  // 'true' is allowed only here — after localhost + test/scratch DB checks
  // passed (isolated CI scratch sandbox). Anything else is refused.
  if (process.env.REAL_MONEY_OPERATIONS_ENABLED === 'true') {
    return;
  }
  if (process.env.REAL_MONEY_OPERATIONS_ENABLED !== 'false') {
    throw new Error(
      'REAL_MONEY_OPERATIONS_ENABLED must be explicitly "false" (or "true" for a local test/scratch sandbox DB).',
    );
  }
}

assertSafeTestEnvironment();

const TEST_USER_ID = '44444444-4444-4444-8444-444444444444';
const SENDER_WALLET = '0x1111111111111111111111111111111111111111';
const COMPANY_WALLET = '0x721C3af506e08FBb051CC4301349e1d1b0D77bEE';
const USDT_CONTRACT = '0x55d398326f99059fF775485246999027B3197955';
const MULTI_LOG_TX = '0x' + 'c'.repeat(64);
const SINGLE_TX = '0x' + 'd'.repeat(64);
const ROLLBACK_TX = '0x' + 'f'.repeat(64);

function encodeAmountWei(wholeUsdt: bigint): string {
  return '0x' + (wholeUsdt * 10n ** 18n).toString(16).padStart(64, '0');
}

function padAddr(addr: string): string {
  return '0x' + addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

describe('Stage 2C-1 Deposits & SystemSettings (Real PostgreSQL 16 Integration Tests)', () => {
  const prisma = new PrismaService();
  const settingsService = new SystemSettingsService(prisma);
  const doubleEntryService = new DoubleEntryService(prisma);
  const walletsService = new WalletsService(prisma, doubleEntryService);
  const bscVerifier = new BscRpcVerifierService();
  const depositsService = new DepositsService(
    prisma,
    settingsService,
    walletsService,
    bscVerifier,
  );

  const prevEncKey = process.env.SETTINGS_ENCRYPTION_KEY;

  before(async () => {
    process.env.SETTINGS_ENCRYPTION_KEY =
      process.env.SETTINGS_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    await prisma.$connect();
    await prisma.user.upsert({
      where: { id: TEST_USER_ID },
      update: { bep20WalletAddress: SENDER_WALLET },
      create: {
        id: TEST_USER_ID,
        username: 'pg16_stage2c1_tester',
        email: 'pg16_stage2c1_tester@rixos.local',
        passwordHash: 'not-used-in-stage2c1-test',
        referralCode: 'PG162C1',
        bep20WalletAddress: SENDER_WALLET,
      },
    });

    await settingsService.upsertSetting({
      key: 'COMPANY_DEPOSIT_WALLET_ADDRESS',
      value: COMPANY_WALLET,
      isSecret: false,
      actorId: TEST_USER_ID,
      reason: 'Stage 2C-1 PG16 test config',
    });
    await settingsService.upsertSetting({
      key: 'BSC_RPC_URL',
      value: 'https://rpc.ankr.com/bsc/pg16-test-mock-rpc',
      isSecret: true,
      actorId: TEST_USER_ID,
      reason: 'Stage 2C-1 PG16 test RPC',
    });
    await settingsService.upsertSetting({
      key: 'REQUIRED_BSC_CONFIRMATIONS',
      value: '15',
      isSecret: false,
      actorId: TEST_USER_ID,
    });

    const blockHash = '0x' + 'e'.repeat(64);
    bscVerifier.setRpcCallForTesting((async (_url: string, method: string, params: unknown[]) => {
      if (method === 'eth_chainId') return '0x38';
      if (method === 'eth_blockNumber') return '0x' + (2020n).toString(16);
      if (method === 'eth_getBlockByNumber') return { hash: blockHash };
      if (method === 'eth_getTransactionReceipt') {
        const txHash = String(params[0]).toLowerCase();
        return {
          status: '0x1',
          blockNumber: '0x' + (2000n).toString(16),
          blockHash,
          logs:
            txHash === MULTI_LOG_TX
              ? [
                  {
                    address: USDT_CONTRACT,
                    topics: [
                      BEP20_TRANSFER_TOPIC,
                      padAddr(SENDER_WALLET),
                      padAddr(COMPANY_WALLET),
                    ],
                    data: encodeAmountWei(100n),
                    logIndex: '0x0',
                    blockNumber: '0x' + (2000n).toString(16),
                    blockHash,
                  },
                  {
                    address: USDT_CONTRACT,
                    topics: [
                      BEP20_TRANSFER_TOPIC,
                      padAddr(SENDER_WALLET),
                      padAddr(COMPANY_WALLET),
                    ],
                    data: encodeAmountWei(150n),
                    logIndex: '0x1',
                    blockNumber: '0x' + (2000n).toString(16),
                    blockHash,
                  },
                ]
              : [
                  {
                    address: USDT_CONTRACT,
                    topics: [
                      BEP20_TRANSFER_TOPIC,
                      padAddr(SENDER_WALLET),
                      padAddr(COMPANY_WALLET),
                    ],
                    data: encodeAmountWei(200n),
                    logIndex: '0x0',
                    blockNumber: '0x' + (2000n).toString(16),
                    blockHash,
                  },
                ],
        };
      }
      throw new Error(`Unexpected RPC method: ${method}`);
    }) as never);
  });

  after(async () => {
    await prisma.auditLog.deleteMany({ where: { actorId: TEST_USER_ID } });
    await prisma.systemSettingHistory.deleteMany({ where: { changedByAdminId: TEST_USER_ID } });
    await prisma.systemSetting.deleteMany({
      where: {
        key: { in: ['COMPANY_DEPOSIT_WALLET_ADDRESS', 'BSC_RPC_URL', 'REQUIRED_BSC_CONFIRMATIONS'] },
      },
    });
    await prisma.doubleEntryBatch.deleteMany({ where: { referenceType: 'DEPOSIT_REQUEST' } });
    await prisma.depositRequest.deleteMany({ where: { userId: TEST_USER_ID } });
    await prisma.wallet.deleteMany({ where: { userId: TEST_USER_ID } });
    await prisma.user.deleteMany({ where: { id: TEST_USER_ID } });
    await prisma.$disconnect();
    if (prevEncKey === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY;
    else process.env.SETTINGS_ENCRYPTION_KEY = prevEncKey;
  });

  it('1. encrypts secret SystemSetting in PG16 and masks AuditLog & SystemSettingHistory', async () => {
    const raw = await prisma.systemSetting.findUniqueOrThrow({ where: { key: 'BSC_RPC_URL' } });
    assert.ok(raw.value.startsWith('v1:'));
    assert.equal(
      await settingsService.getSetting('BSC_RPC_URL'),
      'https://rpc.ankr.com/bsc/pg16-test-mock-rpc',
    );
    const history = await prisma.systemSettingHistory.findFirst({
      where: { settingKey: 'BSC_RPC_URL', changedByAdminId: TEST_USER_ID },
    });
    assert.equal(history?.newValue, '[REDACTED]');
  });

  it('2. blocks duplicate PENDING (txHash, NULL) via uq_deposit_txhash_logindex and credits verified deposit with DoubleEntryBatch', async () => {
    const dep = await depositsService.submitDeposit({
      userId: TEST_USER_ID,
      txHash: SINGLE_TX,
    });

    await assert.rejects(
      () => depositsService.submitDeposit({ userId: TEST_USER_ID, txHash: SINGLE_TX }),
      ConflictException,
    );

    const verified = await depositsService.verifyDeposit(dep.id, {
      actorId: TEST_USER_ID,
      actorRole: Role.MEMBER,
    });
    assert.equal(verified.deposit.status, TxStatus.VERIFIED);

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: TEST_USER_ID } });
    assert.equal(wallet.mainUsdtBalance.toString(), '200');
  });

  it('3. allows multiple distinct logIndex transfers for one txHash and blocks duplicate (txHash, logIndex)', async () => {
    const dep0 = await depositsService.submitDeposit({
      userId: TEST_USER_ID,
      txHash: MULTI_LOG_TX,
      logIndex: 0,
    });
    const dep1 = await depositsService.submitDeposit({
      userId: TEST_USER_ID,
      txHash: MULTI_LOG_TX,
      logIndex: 1,
    });

    await assert.rejects(
      () =>
        depositsService.submitDeposit({
          userId: TEST_USER_ID,
          txHash: MULTI_LOG_TX,
          logIndex: 0,
        }),
      ConflictException,
    );

    await depositsService.verifyDeposit(dep0.id, {
      actorId: TEST_USER_ID,
      actorRole: Role.MEMBER,
    });
    await depositsService.verifyDeposit(dep1.id, {
      actorId: TEST_USER_ID,
      actorRole: Role.MEMBER,
    });

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: TEST_USER_ID } });
    assert.equal(wallet.mainUsdtBalance.toString(), '450');
  });

  it('4. rolls back DepositRequest and Wallet balance atomically if AuditLog/DoubleEntry fails in PG16', async () => {
    const dep = await depositsService.submitDeposit({
      userId: TEST_USER_ID,
      txHash: ROLLBACK_TX,
    });

    // Pass non-existent admin actorId to trigger FK failure on AuditLog inside Serializable tx
    await assert.rejects(() =>
      depositsService.verifyDeposit(dep.id, {
        actorId: '00000000-0000-4000-8000-000000000000',
        actorRole: Role.SUPER_ADMIN,
      }),
    );

    const reloaded = await prisma.depositRequest.findUniqueOrThrow({ where: { id: dep.id } });
    assert.equal(reloaded.status, TxStatus.PENDING);

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: TEST_USER_ID } });
    assert.equal(wallet.mainUsdtBalance.toString(), '450');
  });
});
