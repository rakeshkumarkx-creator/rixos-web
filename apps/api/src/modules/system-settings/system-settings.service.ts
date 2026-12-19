import { BadRequestException, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface UpsertSystemSettingInput {
  key: string;
  value: string;
  isSecret?: boolean;
  actorId: string;
  reason?: string;
}

const ENC_PREFIX = 'v1';

@Injectable()
export class SystemSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSetting(key: string): Promise<string | null> {
    const normalizedKey = key.trim();
    if (!normalizedKey) {
      throw new BadRequestException('Setting key is required.');
    }

    const row = await this.prisma.systemSetting.findUnique({
      where: { key: normalizedKey },
    });

    if (row) {
      return row.isSecret ? this.decryptValue(row.value) : row.value;
    }

    const envVal = process.env[normalizedKey];
    return envVal !== undefined && envVal.trim() !== '' ? envVal.trim() : null;
  }

  async getRequiredSetting(key: string): Promise<string> {
    const val = await this.getSetting(key);
    if (!val) {
      throw new BadRequestException(`Missing required configuration setting: ${key}`);
    }
    return val;
  }

  async getNumberSetting(key: string, defaultValue: number): Promise<number> {
    const raw = await this.getSetting(key);
    if (raw === null) {
      return defaultValue;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new BadRequestException(`Invalid numeric setting for ${key}: "${raw}"`);
    }
    return parsed;
  }

  async listSettings() {
    const rows = await this.prisma.systemSetting.findMany({
      orderBy: { key: 'asc' },
    });
    return rows.map((row) => ({
      key: row.key,
      value: row.isSecret ? '[REDACTED]' : row.value,
      isSecret: row.isSecret,
      version: row.version,
      updatedAt: row.updatedAt,
    }));
  }

  async upsertSetting(input: UpsertSystemSettingInput) {
    const key = input.key?.trim();
    const actorId = input.actorId?.trim();
    if (!key || !actorId || typeof input.value !== 'string') {
      throw new BadRequestException('key, value, and actorId are required.');
    }

    const isSecret = Boolean(input.isSecret);
    this.validateSettingValue(key, input.value);
    const storedValue = isSecret ? this.encryptValue(input.value) : input.value;

    return this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.systemSetting.findUnique({ where: { key } });
        const nextVersion = existing ? existing.version + 1 : 1;

        const saved = existing
          ? await tx.systemSetting.update({
              where: { key },
              data: { value: storedValue, isSecret, version: nextVersion },
            })
          : await tx.systemSetting.create({
              data: { key, value: storedValue, isSecret, version: nextVersion },
            });

        const maskedOld = existing
          ? existing.isSecret
            ? '[REDACTED]'
            : existing.value
          : null;
        const maskedNew = isSecret ? '[REDACTED]' : input.value;

        await tx.systemSettingHistory.create({
          data: {
            settingKey: key,
            oldValue: maskedOld,
            newValue: maskedNew,
            version: nextVersion,
            changedByAdminId: actorId,
            reason: input.reason ?? null,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId,
            action: 'SYSTEM_SETTING_UPDATED',
            targetType: 'SystemSetting',
            targetId: key,
            beforeState: existing ? { value: maskedOld, version: existing.version } : Prisma.JsonNull,
            afterState: { value: maskedNew, isSecret, version: nextVersion },
            reason: input.reason ?? null,
          },
        });

        return {
          key: saved.key,
          value: isSecret ? '[REDACTED]' : saved.value,
          isSecret: saved.isSecret,
          version: saved.version,
          updatedAt: saved.updatedAt,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  encryptValue(plaintext: string): string {
    const key = this.deriveEncryptionKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENC_PREFIX}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decryptValue(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 4 || parts[0] !== ENC_PREFIX) {
      throw new BadRequestException('Invalid encrypted SystemSetting payload format.');
    }
    const [, ivHex, tagHex, cipherHex] = parts;
    const key = this.deriveEncryptionKey();
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private validateSettingValue(key: string, value: string): void {
    const trimmed = value.trim();
    if (key === 'COMPANY_DEPOSIT_WALLET_ADDRESS') {
      if (!/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
        throw new BadRequestException(
          'COMPANY_DEPOSIT_WALLET_ADDRESS must be a valid 42-char BEP-20 address.',
        );
      }
    } else if (key === 'BSC_RPC_URL') {
      if (!/^https?:\/\/.+/.test(trimmed)) {
        throw new BadRequestException('BSC_RPC_URL must be a valid http(s) URL.');
      }
    } else if (key === 'REQUIRED_BSC_CONFIRMATIONS' || key === 'MIN_DEPOSIT_USDT') {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n <= 0) {
        throw new BadRequestException(`${key} must be a positive number.`);
      }
    }
  }

  private deriveEncryptionKey(): Buffer {
    const rawKey = process.env.SETTINGS_ENCRYPTION_KEY?.trim();
    if (!rawKey || rawKey.toLowerCase().startsWith('change_me')) {
      throw new BadRequestException('SETTINGS_ENCRYPTION_KEY is not configured.');
    }
    if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
      return Buffer.from(rawKey, 'hex');
    }
    return createHash('sha256').update(rawKey, 'utf8').digest();
  }
}
