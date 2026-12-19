import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser, JwtPayload } from './auth.types';

const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes per Rev 9

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  hashPassword(password: string): string {
    if (!password || password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters.');
    }
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  verifyPassword(password: string, storedHash: string): boolean {
    const [salt, expectedHex] = storedHash.split(':');
    if (!salt || !expectedHex) return false;
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  }

  signAccessToken(user: AuthenticatedUser): string {
    const secret = this.getJwtSecret();
    const now = Math.floor(Date.now() / 1000);
    const payload: JwtPayload = {
      sub: user.userId,
      username: user.username,
      role: user.role,
      ...(user.impersonatedByAdminId ? { impersonatedByAdminId: user.impersonatedByAdminId } : {}),
      iat: now,
      exp: now + ACCESS_TTL_SECONDS,
    };

    const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signingInput = `${headerB64}.${payloadB64}`;
    const sigB64 = createHmac('sha256', secret).update(signingInput).digest('base64url');
    return `${signingInput}.${sigB64}`;
  }

  signViewAsToken(params: { targetUser: AuthenticatedUser; adminUserId: string }): string {
    return this.signAccessToken({
      userId: params.targetUser.userId,
      username: params.targetUser.username,
      role: params.targetUser.role,
      impersonatedByAdminId: params.adminUserId,
    });
  }

  verifyAccessToken(token: string): JwtPayload {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Invalid JWT format.');
    }
    const [headerB64, payloadB64, sigB64] = parts;
    // Explicit algorithm pinning (defense in depth): verification below always
    // recomputes HMAC-SHA256, and any non-HS256 header is rejected outright.
    let header: { alg?: string };
    try {
      header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as { alg?: string };
    } catch {
      throw new UnauthorizedException('Invalid JWT header.');
    }
    if (header.alg !== 'HS256') {
      throw new UnauthorizedException('Invalid JWT algorithm.');
    }
    const secret = this.getJwtSecret();
    const expectedSig = createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');

    if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
      throw new UnauthorizedException('Invalid JWT signature.');
    }

    let payload: JwtPayload;
    try {
      payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid JWT payload.');
    }

    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.role || typeof payload.exp !== 'number' || payload.exp <= now) {
      throw new UnauthorizedException('JWT token expired or malformed.');
    }

    return payload;
  }

  async registerMember(input: {
    username: string;
    email: string;
    password: string;
    referralCode?: string;
    sponsorReferralCode?: string;
    placementSide?: 'LEFT' | 'RIGHT';
    preferredPackage?: string;
    bep20WalletAddress?: string;
  }) {
    const username = input.username?.trim();
    const email = input.email?.trim().toLowerCase();
    const referralCode =
      input.referralCode?.trim() ||
      `RX${randomBytes(4).toString('hex').toUpperCase()}`;
    if (!username || !email) {
      throw new BadRequestException('username, email, and password are required.');
    }

    const bep20 = input.bep20WalletAddress?.trim() || null;
    if (bep20 && !/^0x[0-9a-fA-F]{40}$/.test(bep20)) {
      throw new BadRequestException('Invalid bep20WalletAddress.');
    }

    let sponsorId: string | null = null;
    const sponsorCode = input.sponsorReferralCode?.trim();
    if (sponsorCode) {
      const sponsor = await this.prisma.user.findUnique({
        where: { referralCode: sponsorCode },
        select: { id: true },
      });
      if (!sponsor) {
        throw new BadRequestException('Invalid sponsor referral code.');
      }
      sponsorId = sponsor.id;
    }

    const passwordHash = this.hashPassword(input.password);
    try {
      const user = await this.prisma.user.create({
        data: {
          username,
          email,
          passwordHash,
          role: Role.MEMBER,
          referralCode,
          sponsorId,
          bep20WalletAddress: bep20,
        },
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          bep20WalletAddress: true,
        },
      });
      const accessToken = this.signAccessToken({
        userId: user.id,
        username: user.username,
        role: user.role,
      });
      return { user, accessToken };
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        throw new ConflictException('Username, email, or referralCode already exists.');
      }
      throw error;
    }
  }

  async login(input: { usernameOrEmail: string; password: string }) {
    const identifier = input.usernameOrEmail?.trim();
    if (!identifier || !input.password) {
      throw new BadRequestException('usernameOrEmail and password are required.');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: identifier }, { email: identifier.toLowerCase() }],
      },
    });

    if (!user || !user.isActive || !this.verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const accessToken = this.signAccessToken({
      userId: user.id,
      username: user.username,
      role: user.role,
    });

    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
      accessToken,
    };
  }

  async changePassword(input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
  }) {
    if (!input.currentPassword || !input.newPassword) {
      throw new BadRequestException('currentPassword and newPassword are required.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { id: true, passwordHash: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Authenticated user is inactive or not found.');
    }

    if (!this.verifyPassword(input.currentPassword, user.passwordHash)) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    const newHash = this.hashPassword(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'USER_PASSWORD_CHANGED',
          targetType: 'User',
          targetId: user.id,
        },
      });
    });

    return { ok: true };
  }

  private getJwtSecret(): string {
    const secret = process.env.JWT_SECRET?.trim();
    if (!secret || secret.length < 16 || secret.toLowerCase().startsWith('change_me')) {
      throw new UnauthorizedException('JWT_SECRET is not configured.');
    }
    return secret;
  }
}
