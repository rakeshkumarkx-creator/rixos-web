import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

describe('AuthService, JwtAuthGuard & RolesGuard (Stage 2C-1 Security Tests)', () => {
  const prevJwtSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-chars-long';
  });

  afterEach(() => {
    if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwtSecret;
  });

  interface FakeSessionRow {
    id: string;
    userId: string;
    refreshTokenHash: string;
    expiresAt: Date;
    createdAt: Date;
    revokedAt: Date | null;
    impersonatedByAdminId: string | null;
    impersonatorSessionId: string | null;
  }

  function makeSessionPrisma() {
    const sessions = new Map<string, FakeSessionRow>();
    const auditActs: Array<Record<string, unknown>> = [];
    let seq = 0;
    const prisma = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          if (where.id === 'user-1') {
            return { id: 'user-1', username: 'alice', role: Role.MEMBER, isActive: true, profilePhotoUrl: null };
          }
          if (where.id === 'admin-1') {
            return { id: 'admin-1', username: 'superadmin', role: Role.SUPER_ADMIN, isActive: true, profilePhotoUrl: null };
          }
          return null;
        },
      },
      refreshSession: {
        create: async ({ data }: { data: { userId: string; refreshTokenHash: string; expiresAt: Date; impersonatedByAdminId?: string | null; impersonatorSessionId?: string | null } }) => {
          seq += 1;
          const row: FakeSessionRow = {
            id: `session-${seq}`,
            userId: data.userId,
            refreshTokenHash: data.refreshTokenHash,
            expiresAt: data.expiresAt,
            createdAt: new Date(),
            revokedAt: null,
            impersonatedByAdminId: data.impersonatedByAdminId ?? null,
            impersonatorSessionId: data.impersonatorSessionId ?? null,
          };
          sessions.set(row.refreshTokenHash, row);
          return row;
        },
        findUnique: async ({ where }: { where: { refreshTokenHash: string } }) =>
          sessions.get(where.refreshTokenHash) ?? null,
        update: async ({ where, data }: { where: { id: string }; data: Partial<FakeSessionRow> }) => {
          const row = [...sessions.values()].find((s) => s.id === where.id);
          if (row) Object.assign(row, data);
          return row;
        },
        updateMany: async () => ({ count: 0 }),
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          auditActs.push(data);
          return data;
        },
      },
    };
    return { prisma, sessions, auditActs };
  }

  it('creates and validates cookie sessions, rejects after revoke', async () => {
    const { prisma } = makeSessionPrisma();
    const authService = new AuthService(prisma as never);
    const { sessionToken, sessionId } = await authService.createSession('user-1', { remember: true });
    assert.equal(sessionId, 'session-1');

    const validated = await authService.validateSession(sessionToken);
    assert.equal(validated.user.userId, 'user-1');
    assert.equal(validated.user.sessionId, 'session-1');
    assert.equal(validated.renew, false);

    await authService.revokeSessionByToken(sessionToken);
    await assert.rejects(() => authService.validateSession(sessionToken), UnauthorizedException);
    await assert.rejects(() => authService.validateSession('bogus-token'), UnauthorizedException);
  });

  it('Session guard rejects missing cookie and attaches authenticated user from DB', async () => {
    const fake = makeSessionPrisma();
    const authService = new AuthService(fake.prisma as never);
    const guard = new JwtAuthGuard(authService, fake.prisma as never);
    const { sessionToken } = await authService.createSession('user-1', {});

    const makeCtx = (headers: Record<string, string | undefined>, method = 'GET') => {
      const req: { method: string; url: string; headers: Record<string, string | undefined>; user?: unknown } = {
        method,
        url: '/test',
        headers,
      };
      return {
        req,
        ctx: {
          switchToHttp: () => ({
            getRequest: () => req,
            getResponse: () => ({ cookie: () => undefined }),
          }),
        } as unknown as ExecutionContext,
      };
    };

    // Spoofed x-user-id without session cookie must fail
    const unauth = makeCtx({ 'x-user-id': 'user-1' });
    await assert.rejects(() => guard.canActivate(unauth.ctx), UnauthorizedException);

    // Valid session cookie succeeds and ignores spoofed header
    const valid = makeCtx({ cookie: `rixos_session=${sessionToken}`, 'x-user-id': 'attacker' });
    assert.equal(await guard.canActivate(valid.ctx), true);
    assert.deepEqual(valid.req.user, {
      userId: 'user-1',
      username: 'alice',
      role: Role.MEMBER,
      profilePhotoUrl: null,
      sessionId: 'session-1',
    });
  });

  it('RolesGuard blocks Member on Admin-only endpoints and allows Admin', () => {
    const reflector = {
      getAllAndOverride: () => [Role.SUPER_ADMIN],
    } as unknown as Reflector;
    const rolesGuard = new RolesGuard(reflector);

    const makeCtx = (role: Role) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: { userId: 'u1', username: 'u', role } }),
        }),
      }) as unknown as ExecutionContext;

    assert.throws(() => rolesGuard.canActivate(makeCtx(Role.MEMBER)), ForbiddenException);
    assert.equal(rolesGuard.canActivate(makeCtx(Role.SUPER_ADMIN)), true);
  });

  function makeRegisterPrisma(occupiedSides: Array<'LEFT' | 'RIGHT'>) {
    const created: Array<Record<string, unknown>> = [];
    const prisma = {
      user: {
        findUnique: async ({ where }: { where: { referralCode?: string; id?: string } }) => {
          if (where.referralCode === 'SPONSOR1') return { id: 'sponsor-1' };
          return null;
        },
        findFirst: async ({ where }: { where: { sponsorId: string; placementSide: string } }) =>
          occupiedSides.includes(where.placementSide as 'LEFT' | 'RIGHT') ? { id: 'existing-direct' } : null,
        findMany: async ({ where }: { where: { sponsorId?: { in?: string[] } } }) =>
          (where.sponsorId?.in ?? []).includes('sponsor-1')
            ? occupiedSides.map((placementSide) => ({
                id: `existing-${placementSide}`,
                sponsorId: 'sponsor-1',
                placementParentId: null,
                placementSide,
                createdAt: new Date(),
              }))
            : [],
        create: async ({ data }: { data: Record<string, unknown> }) => {
          created.push(data);
          return { id: 'new-user', username: data.username, email: data.email, role: Role.MEMBER, referralCode: data.referralCode, bep20WalletAddress: data.bep20WalletAddress ?? null };
        },
      },
      refreshSession: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'sess-1',
          sessionToken: 'tok',
          expiresAt: new Date(Date.now() + 1000),
          ...data,
        }),
      },
    };
    (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
      async (fn) => fn(prisma);
    return { prisma, created };
  }

  const registerInput = {
    username: 'newmember',
    email: 'new@example.com',
    password: 'password123',
    sponsorReferralCode: 'SPONSOR1',
  };

  it('registerMember persists the chosen LEFT placement', async () => {
    const { prisma, created } = makeRegisterPrisma([]);
    const svc = new AuthService(prisma as never);
    await svc.registerMember({ ...registerInput, placementSide: 'LEFT' });
    assert.equal(created.length, 1);
    assert.equal(created[0].placementSide, 'LEFT');
    assert.equal(created[0].sponsorId, 'sponsor-1');
    assert.equal(created[0].placementParentId, 'sponsor-1');
  });

  it('registerMember rejects an already occupied placement side', async () => {
    const { prisma, created } = makeRegisterPrisma(['RIGHT']);
    const svc = new AuthService(prisma as never);
    await assert.rejects(
      () => svc.registerMember({ ...registerInput, placementSide: 'RIGHT' }),
      ConflictException,
    );
    assert.equal(created.length, 0);
  });

  it('registerMember rejects placement without a sponsor and auto-places LEFT when no side chosen', async () => {
    const { prisma, created } = makeRegisterPrisma([]);
    const svc = new AuthService(prisma as never);
    const { sponsorReferralCode: _omit, ...noSponsor } = registerInput;
    await assert.rejects(
      () => svc.registerMember({ ...noSponsor, placementSide: 'LEFT' }),
      BadRequestException,
    );
    await svc.registerMember({ ...registerInput });
    assert.equal(created[0].placementSide, 'LEFT');
    assert.equal(created[0].placementParentId, 'sponsor-1');
  });

  it('registerMember auto-places RIGHT when LEFT is already occupied', async () => {
    const { prisma, created } = makeRegisterPrisma(['LEFT']);
    const svc = new AuthService(prisma as never);
    await svc.registerMember({ ...registerInput });
    assert.equal(created[0].placementSide, 'RIGHT');
    assert.equal(created[0].sponsorId, 'sponsor-1');
    assert.equal(created[0].placementParentId, 'sponsor-1');
  });

  it('registerMember spills over when both sponsor legs are occupied', async () => {
    const { prisma, created } = makeRegisterPrisma(['LEFT', 'RIGHT']);
    const svc = new AuthService(prisma as never);
    await svc.registerMember({ ...registerInput });
    assert.equal(created[0].placementSide, 'LEFT');
    assert.equal(created[0].placementParentId, 'existing-LEFT');
    // Sponsor chain is untouched by spillover placement.
    assert.equal(created[0].sponsorId, 'sponsor-1');
  });
});
