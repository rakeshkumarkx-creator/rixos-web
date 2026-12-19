import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminService } from './admin.service';

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const out = fn();
    if (out && typeof (out as Promise<void>).finally === 'function') {
      return (out as Promise<void>).finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

describe('Super Admin Controls & View-As Read-Only Mode', () => {
  it('JwtAuthGuard allows GET in View-As mode and blocks POST/PATCH/DELETE mutations', async () => {
    await withEnv({ JWT_SECRET: 'test_super_secret_key_for_unit_specs_only' }, async () => {
      const prismaMock = {
        user: {
          findUnique: async ({ where }: { where: { id: string } }) => {
            if (where.id === 'admin-1') {
              return { id: 'admin-1', username: 'superadmin', role: Role.SUPER_ADMIN, isActive: true };
            }
            if (where.id === 'member-1') {
              return { id: 'member-1', username: 'alice', role: Role.MEMBER, isActive: false };
            }
            return null;
          },
        },
      };
      const authService = new AuthService(prismaMock as never);
      const guard = new JwtAuthGuard(authService, prismaMock as never);

      const viewAsToken = authService.signViewAsToken({
        targetUser: { userId: 'member-1', username: 'alice', role: Role.MEMBER },
        adminUserId: 'admin-1',
      });

      const makeCtx = (method: string) => {
        const req: Record<string, unknown> = {
          method,
          headers: { authorization: `Bearer ${viewAsToken}` },
        };
        return {
          req,
          ctx: {
            switchToHttp: () => ({ getRequest: () => req }),
          },
        };
      };

      const getCall = makeCtx('GET');
      const ok = await guard.canActivate(getCall.ctx as never);
      assert.equal(ok, true);
      assert.equal((getCall.req.user as { impersonatedByAdminId?: string }).impersonatedByAdminId, 'admin-1');

      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        const writeCall = makeCtx(method);
        await assert.rejects(
          () => guard.canActivate(writeCall.ctx as never),
          ForbiddenException,
        );
      }
    });
  });

  it('AdminService.startViewAs issues token for MEMBER, blocks SUPER_ADMIN/self, and writes AuditLog', async () => {
    await withEnv({ JWT_SECRET: 'test_super_secret_key_for_unit_specs_only' }, async () => {
      const auditLogs: Array<Record<string, unknown>> = [];
      const prismaMock = {
        user: {
          findUnique: async ({ where }: { where: { id: string } }) => {
            if (where.id === 'member-1') {
              return { id: 'member-1', username: 'alice', email: 'a@x.com', role: Role.MEMBER, isActive: true };
            }
            if (where.id === 'admin-2') {
              return { id: 'admin-2', username: 'otheradmin', email: 'b@x.com', role: Role.SUPER_ADMIN, isActive: true };
            }
            return null;
          },
        },
        auditLog: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            auditLogs.push(data);
            return data;
          },
        },
      };
      const authService = new AuthService(prismaMock as never);
      const service = new AdminService(prismaMock as never, authService, {} as never);

      await assert.rejects(
        () => service.startViewAs({ memberId: 'admin-1', actorId: 'admin-1' }),
        BadRequestException,
      );
      await assert.rejects(
        () => service.startViewAs({ memberId: 'admin-2', actorId: 'admin-1' }),
        BadRequestException,
      );

      const res = await service.startViewAs({ memberId: 'member-1', actorId: 'admin-1' });
      assert.equal(res.readOnly, true);
      assert.equal(res.targetUser.username, 'alice');
      const verified = authService.verifyAccessToken(res.accessToken);
      assert.equal(verified.sub, 'member-1');
      assert.equal(verified.impersonatedByAdminId, 'admin-1');
      assert.equal(auditLogs.length, 1);
      assert.equal(auditLogs[0].action, 'ADMIN_VIEW_AS_STARTED');
    });
  });

  it('AdminService.updateMemberStatus blocks self-freeze, updates isActive, and writes AuditLog', async () => {
    const auditLogs: Array<Record<string, unknown>> = [];
    let isActive = true;
    const prismaMock = {
      user: {
        findUnique: async () => ({ id: 'member-1', username: 'alice', role: Role.MEMBER, isActive }),
        update: async ({ data }: { data: { isActive: boolean } }) => {
          isActive = data.isActive;
          return { id: 'member-1', username: 'alice', role: Role.MEMBER, isActive };
        },
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          auditLogs.push(data);
          return data;
        },
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
    };
    const service = new AdminService(prismaMock as never, {} as never, {} as never);

    await assert.rejects(
      () => service.updateMemberStatus({ memberId: 'admin-1', isActive: false, actorId: 'admin-1' }),
      BadRequestException,
    );

    const updated = await service.updateMemberStatus({
      memberId: 'member-1',
      isActive: false,
      actorId: 'admin-1',
      reason: 'Compliance review',
    });
    assert.equal(updated.isActive, false);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'ADMIN_MEMBER_STATUS_UPDATED');
  });

  it('AdminService.adjustMemberWallet enforces sandbox gate, double-entry balance, and debit floor', async () => {
    await withEnv({ REAL_MONEY_OPERATIONS_ENABLED: 'false' }, async () => {
      const service = new AdminService({} as never, {} as never, {} as never);
      await assert.rejects(
        () =>
          service.adjustMemberWallet({
            userId: 'member-1',
            direction: 'CREDIT',
            amountUsdt: '25.0000',
            reason: 'Promo credit',
            actorId: 'admin-1',
          }),
        ServiceUnavailableException,
      );
    });

    await withEnv(
      {
        REAL_MONEY_OPERATIONS_ENABLED: 'true',
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://rixos_test:pw@localhost:5432/rixos_stage2b_test',
      },
      async () => {
        let balance = '10.0000';
        const batches: Array<Record<string, unknown>> = [];
        const txMock = {
          $executeRaw: async () => 1,
          user: {
            findUnique: async () => ({ id: 'member-1', username: 'alice' }),
          },
          wallet: {
            upsert: async () => ({ id: 'wal-1', userId: 'member-1', mainUsdtBalance: balance }),
            update: async ({ data }: { data: { mainUsdtBalance: string } }) => {
              balance = data.mainUsdtBalance;
              return { id: 'wal-1', mainUsdtBalance: balance };
            },
          },
          systemTreasuryWallet: {
            upsert: async () => ({ accountKey: 'SYSTEM:TREASURY', balance: '0.0000' }),
            update: async () => ({ accountKey: 'SYSTEM:TREASURY', balance: '-25.0000' }),
          },
          auditLog: {
            create: async ({ data }: { data: Record<string, unknown> }) => data,
          },
        };
        const prismaMock = {
          $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock),
        };
        const doubleEntryMock = {
          recordBatch: async (input: Record<string, unknown>) => {
            batches.push(input);
            return { batch: { id: 'batch-1' }, deduplicated: false };
          },
        };
        const service = new AdminService(prismaMock as never, {} as never, doubleEntryMock as never);

        await assert.rejects(
          () =>
            service.adjustMemberWallet({
              userId: 'member-1',
              direction: 'DEBIT',
              amountUsdt: '20.0000',
              reason: 'Exceeds balance',
              actorId: 'admin-1',
            }),
          BadRequestException,
        );

        const res = await service.adjustMemberWallet({
          userId: 'member-1',
          direction: 'CREDIT',
          amountUsdt: '25.0000',
          reason: 'Manual adjustment',
          actorId: 'admin-1',
          idempotencyKey: 'adj-test-1',
        });

        assert.equal(res.mainUsdtBalance, '35.0000');
        assert.equal(batches.length, 1);
        assert.equal(batches[0].batchType, 'ADMIN_WALLET_ADJUSTMENT');
      },
    );
  });

  it('AuthService.changePassword verifies currentPassword and updates passwordHash', async () => {
    const authHelper = new AuthService({} as never);
    let storedHash = authHelper.hashPassword('OldPass123!');
    const auditLogs: Array<Record<string, unknown>> = [];
    const prismaMock = {
      user: {
        findUnique: async () => ({ id: 'u-1', passwordHash: storedHash, isActive: true }),
        update: async ({ data }: { data: { passwordHash: string } }) => {
          storedHash = data.passwordHash;
          return { id: 'u-1' };
        },
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          auditLogs.push(data);
          return data;
        },
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
    };

    const service = new AuthService(prismaMock as never);
    await service.changePassword({
      userId: 'u-1',
      currentPassword: 'OldPass123!',
      newPassword: 'NewPass456!',
    });

    assert.equal(service.verifyPassword('NewPass456!', storedHash), true);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'USER_PASSWORD_CHANGED');
  });
});
