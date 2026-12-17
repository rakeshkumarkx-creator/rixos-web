import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { SystemSettingsService } from './system-settings.service';

describe('SystemSettingsService (Stage 2C-1 Unit Tests)', () => {
  const prevEncKey = process.env.SETTINGS_ENCRYPTION_KEY;
  const prevConf = process.env.REQUIRED_BSC_CONFIRMATIONS;

  beforeEach(() => {
    process.env.SETTINGS_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.REQUIRED_BSC_CONFIRMATIONS = '18';
  });

  afterEach(() => {
    if (prevEncKey === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY;
    else process.env.SETTINGS_ENCRYPTION_KEY = prevEncKey;

    if (prevConf === undefined) delete process.env.REQUIRED_BSC_CONFIRMATIONS;
    else process.env.REQUIRED_BSC_CONFIRMATIONS = prevConf;
  });

  it('encrypts and decrypts secret settings with AES-256-GCM (v1:iv:tag:cipher)', () => {
    const service = new SystemSettingsService({} as never);
    const cipher = service.encryptValue('super-secret-rpc-url');
    assert.ok(cipher.startsWith('v1:'));
    assert.equal(cipher.split(':').length, 4);
    assert.equal(service.decryptValue(cipher), 'super-secret-rpc-url');
  });

  it('masks secret settings as [REDACTED] in SystemSettingHistory, AuditLog, and listSettings', async () => {
    const store = new Map<string, { key: string; value: string; isSecret: boolean; version: number; updatedAt: Date }>();
    const histories: Array<{ oldValue: string | null; newValue: string }> = [];
    const audits: Array<{ afterState: unknown }> = [];

    const mockPrisma = {
      systemSetting: {
        findMany: async () => [...store.values()],
        findUnique: async ({ where }: { where: { key: string } }) => store.get(where.key) ?? null,
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          systemSetting: {
            findUnique: async ({ where }: { where: { key: string } }) => store.get(where.key) ?? null,
            create: async ({ data }: { data: { key: string; value: string; isSecret: boolean; version: number } }) => {
              const row = { ...data, updatedAt: new Date() };
              store.set(data.key, row);
              return row;
            },
            update: async ({ where, data }: { where: { key: string }; data: { value: string; isSecret: boolean; version: number } }) => {
              const row = { key: where.key, ...data, updatedAt: new Date() };
              store.set(where.key, row);
              return row;
            },
          },
          systemSettingHistory: {
            create: async ({ data }: { data: { oldValue: string | null; newValue: string } }) => {
              histories.push(data);
              return data;
            },
          },
          auditLog: {
            create: async ({ data }: { data: { afterState: unknown } }) => {
              audits.push(data);
              return data;
            },
          },
        }),
    };

    const service = new SystemSettingsService(mockPrisma as never);
    const saved = await service.upsertSetting({
      key: 'BSC_RPC_URL',
      value: 'https://rpc.ankr.com/bsc/secret-token',
      isSecret: true,
      actorId: 'admin-1',
      reason: 'Configure Ankr RPC',
    });

    assert.equal(saved.value, '[REDACTED]');
    assert.equal(histories[0].newValue, '[REDACTED]');
    assert.equal((audits[0].afterState as { value: string }).value, '[REDACTED]');
    assert.equal(await service.getSetting('BSC_RPC_URL'), 'https://rpc.ankr.com/bsc/secret-token');

    const listed = await service.listSettings();
    assert.equal(listed[0].value, '[REDACTED]');
  });

  it('reads configurable numeric settings from env fallback without hardcoding', async () => {
    const mockPrisma = {
      systemSetting: {
        findUnique: async () => null,
      },
    };
    const service = new SystemSettingsService(mockPrisma as never);
    assert.equal(await service.getNumberSetting('REQUIRED_BSC_CONFIRMATIONS', 15), 18);
  });

  it('validates COMPANY_DEPOSIT_WALLET_ADDRESS format before saving', async () => {
    const service = new SystemSettingsService({} as never);
    await assert.rejects(
      () =>
        service.upsertSetting({
          key: 'COMPANY_DEPOSIT_WALLET_ADDRESS',
          value: 'not-a-valid-bep20-address',
          actorId: 'admin-1',
        }),
      BadRequestException,
    );
  });
});
