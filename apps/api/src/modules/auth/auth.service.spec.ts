import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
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

  it('signs and verifies HS256 JWT tokens and rejects tampered tokens', () => {
    const authService = new AuthService({} as never);
    const token = authService.signAccessToken({
      userId: 'user-1',
      username: 'alice',
      role: Role.MEMBER,
    });

    const payload = authService.verifyAccessToken(token);
    assert.equal(payload.sub, 'user-1');
    assert.equal(payload.role, Role.MEMBER);

    const tampered = token.slice(0, -2) + 'xx';
    assert.throws(() => authService.verifyAccessToken(tampered), UnauthorizedException);
  });

  it('JwtAuthGuard rejects missing Bearer tokens and attaches authenticated user from DB', async () => {
    const authService = new AuthService({} as never);
    const token = authService.signAccessToken({
      userId: 'user-1',
      username: 'alice',
      role: Role.MEMBER,
    });

    const mockPrisma = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'user-1'
            ? { id: 'user-1', username: 'alice', role: Role.MEMBER, isActive: true }
            : null,
      },
    };
    const guard = new JwtAuthGuard(authService, mockPrisma as never);

    const makeCtx = (headers: Record<string, string | undefined>) => {
      const req: { headers: Record<string, string | undefined>; user?: unknown } = { headers };
      return {
        req,
        ctx: {
          switchToHttp: () => ({ getRequest: () => req }),
        } as unknown as ExecutionContext,
      };
    };

    // Spoofed x-user-id without Bearer token must fail
    const unauth = makeCtx({ 'x-user-id': 'user-1' });
    await assert.rejects(() => guard.canActivate(unauth.ctx), UnauthorizedException);

    // Valid Bearer token succeeds and ignores spoofed header
    const valid = makeCtx({ authorization: `Bearer ${token}`, 'x-user-id': 'attacker' });
    assert.equal(await guard.canActivate(valid.ctx), true);
    assert.deepEqual(valid.req.user, {
      userId: 'user-1',
      username: 'alice',
      role: Role.MEMBER,
      profilePhotoUrl: null,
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
});
