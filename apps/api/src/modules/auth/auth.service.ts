import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { BinaryPlacementSide, Prisma, Role } from '@prisma/client';
import { hashSecretValue, isValidTransactionPassword, verifySecretValue } from './password-hash';
import { normalizePhone } from './phone';
import { resolveAutoPlacement, type PlacementNodeInput } from './placement';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { AuthenticatedUser } from './auth.types';

export const SESSION_COOKIE_NAME = 'rixos_session';
const REMEMBER_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days, sliding
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // browser-session cookie lifetime

export interface SessionMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface CreatedSession {
  sessionToken: string;
  sessionId: string;
  expiresAt: Date;
}

/** Cookie attributes shared by login/register/refresh-slide/view-as responses. */
export function sessionCookieAttributes(expiresAt: Date) {
  const production = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    path: '/',
    expires: expiresAt,
    sameSite: (production ? 'none' : 'lax') as 'none' | 'lax',
    secure: production,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  hashPassword(password: string): string {
    if (!password || password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters.');
    }
    return hashSecretValue(password);
  }

  verifyPassword(password: string, storedHash: string): boolean {
    return verifySecretValue(password, storedHash);
  }

  private hashSessionToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async createSession(
    userId: string,
    opts?: {
      remember?: boolean;
      impersonatedByAdminId?: string | null;
      impersonatorSessionId?: string | null;
    } & SessionMeta,
  ): Promise<CreatedSession> {
    const sessionToken = randomBytes(32).toString('base64url');
    const ttlMs = opts?.remember === false ? SESSION_TTL_MS : REMEMBER_TTL_MS;
    const expiresAt = new Date(Date.now() + ttlMs);
    const row = await this.prisma.refreshSession.create({
      data: {
        userId,
        refreshTokenHash: this.hashSessionToken(sessionToken),
        expiresAt,
        userAgent: opts?.userAgent ?? null,
        ipAddress: opts?.ipAddress ?? null,
        impersonatedByAdminId: opts?.impersonatedByAdminId ?? null,
        impersonatorSessionId: opts?.impersonatorSessionId ?? null,
      },
    });
    return { sessionToken, sessionId: row.id, expiresAt };
  }

  async validateSession(token: string): Promise<{
    user: AuthenticatedUser;
    expiresAt: Date;
    renew: boolean;
  }> {
    const session = await this.prisma.refreshSession.findUnique({
      where: { refreshTokenHash: this.hashSessionToken(token) },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Session expired or unauthorized. Please sign in again.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, username: true, role: true, isActive: true, profilePhotoUrl: true },
    });
    if (!user || (!user.isActive && !session.impersonatedByAdminId)) {
      throw new UnauthorizedException('Authenticated user is inactive or not found.');
    }

    const durationMs = session.expiresAt.getTime() - session.createdAt.getTime();
    const remainingMs = session.expiresAt.getTime() - Date.now();
    let expiresAt = session.expiresAt;
    let renew = false;
    if (durationMs > 0 && remainingMs < durationMs / 2) {
      expiresAt = new Date(Date.now() + durationMs);
      await this.prisma.refreshSession.update({ where: { id: session.id }, data: { expiresAt } });
      renew = true;
    }

    return {
      user: {
        userId: user.id,
        username: user.username,
        role: user.role,
        profilePhotoUrl: user.profilePhotoUrl ?? null,
        sessionId: session.id,
        ...(session.impersonatedByAdminId
          ? { impersonatedByAdminId: session.impersonatedByAdminId }
          : {}),
      },
      expiresAt,
      renew,
    };
  }

  async revokeSessionByToken(token: string): Promise<void> {
    try {
      const session = await this.prisma.refreshSession.findUnique({
        where: { refreshTokenHash: this.hashSessionToken(token) },
      });
      if (session && !session.revokedAt) {
        await this.prisma.refreshSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
      }
    } catch {
      // Best-effort revoke: logout always succeeds client-side.
    }
  }

  async revokeSessionById(sessionId: string | undefined): Promise<void> {
    if (!sessionId) return;
    try {
      await this.prisma.refreshSession.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {
      // Best-effort revoke.
    }
  }

  async exitViewAs(current: AuthenticatedUser, meta?: SessionMeta) {
    if (!current.impersonatedByAdminId || !current.sessionId) {
      throw new BadRequestException('Not in a View-As session.');
    }
    const admin = await this.prisma.user.findUnique({
      where: { id: current.impersonatedByAdminId },
      select: { id: true, username: true, role: true, isActive: true },
    });
    if (!admin || !admin.isActive || admin.role !== Role.SUPER_ADMIN) {
      throw new UnauthorizedException('View-As admin session is no longer valid.');
    }

    const impersonated = await this.prisma.refreshSession.findUnique({
      where: { id: current.sessionId },
      select: { impersonatorSessionId: true },
    });
    await this.revokeSessionById(current.sessionId);
    if (impersonated?.impersonatorSessionId) {
      await this.revokeSessionById(impersonated.impersonatorSessionId);
    }

    const session = await this.createSession(admin.id, {
      remember: true,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    });
    return {
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
      user: { userId: admin.id, username: admin.username, role: admin.role },
    };
  }

  async registerMember(
    input: {
      username: string;
      email: string;
      password: string;
      referralCode?: string;
      sponsorReferralCode?: string;
      phone?: string;
      gender?: string;
      transactionPassword?: string;
      placementSide?: 'LEFT' | 'RIGHT';
      preferredPackage?: string;
      bep20WalletAddress?: string;
      rememberMe?: boolean;
    },
    meta?: SessionMeta,
  ) {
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

    let placementSide = input.placementSide ?? null;
    if (placementSide !== null && placementSide !== 'LEFT' && placementSide !== 'RIGHT') {
      throw new BadRequestException("placementSide must be 'LEFT' or 'RIGHT'.");
    }
    if (placementSide && !sponsorId) {
      throw new BadRequestException('Placement side requires a sponsor referral code.');
    }
    if (sponsorId && placementSide) {
      const occupied = await this.prisma.user.findFirst({
        where: { sponsorId, placementSide: placementSide as BinaryPlacementSide },
        select: { id: true },
      });
      if (occupied) {
        throw new ConflictException(`The ${placementSide} leg is already occupied for this sponsor.`);
      }
    }
    // Placement is structure metadata only — leg business and rewards are
    // computed from sponsor subtrees, never from placement fields. When the
    // caller did not choose a side (the registration form never asks), the
    // backend auto-places inside a transaction under a sponsor row lock:
    // sponsor's free leg first, then spillover to the first free leg
    // downline (breadth-first). @@unique([placementParentId,
    // placementSide]) backstops races; the sponsor remains the referral
    // parent either way, so income chains are unchanged.
    const genderRaw = input.gender?.trim().toUpperCase();
    const gender = genderRaw === 'MALE' || genderRaw === 'FEMALE' ? genderRaw : null;
    // Optional mobile number (normalized + unique) enables login by mobile.
    let normalizedPhone: string | null = null;
    if (input.phone !== undefined && String(input.phone).trim() !== '') {
      normalizedPhone = normalizePhone(input.phone);
      if (!normalizedPhone) {
        throw new BadRequestException('Invalid mobile number.');
      }
      const clash = await this.prisma.user.findFirst({
        where: { phone: normalizedPhone },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('Mobile number already registered.');
    }
    // Optional 6-digit transaction password (PIN) for withdrawals.
    let transactionPasswordHash: string | null = null;
    if (input.transactionPassword !== undefined && String(input.transactionPassword).trim() !== '') {
      if (!isValidTransactionPassword(input.transactionPassword)) {
        throw new BadRequestException('Transaction password must be exactly 6 digits.');
      }
      transactionPasswordHash = hashSecretValue(input.transactionPassword);
    }

    const passwordHash = this.hashPassword(input.password);
    const explicitSide = (placementSide as BinaryPlacementSide | null) ?? null;
    const autoPlaced = sponsorId !== null && explicitSide === null;
    let user: { id: string; username: string; email: string; role: Role; bep20WalletAddress: string | null } | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        user = await this.prisma.$transaction(async (tx) => {
          if (sponsorId && typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
            await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${sponsorId} FOR UPDATE`;
          }
          let placementParentId: string | null = explicitSide ? sponsorId : null;
          let resolvedSide: BinaryPlacementSide | null = explicitSide;
          if (sponsorId && !explicitSide) {
            const descendants = await this.loadPlacementSubtree(tx, sponsorId);
            const resolved = resolveAutoPlacement(sponsorId, descendants);
            placementParentId = resolved?.placementParentId ?? null;
            resolvedSide = resolved?.placementSide ?? null;
          }
          return tx.user.create({
            data: {
              username,
              email,
              passwordHash,
              role: Role.MEMBER,
              referralCode,
              sponsorId,
              placementSide: resolvedSide,
              placementParentId,
              phone: normalizedPhone,
              gender,
              transactionPasswordHash,
              bep20WalletAddress: bep20,
            },
            select: {
              id: true,
              username: true,
              email: true,
              role: true,
              referralCode: true,
              phone: true,
              gender: true,
              bep20WalletAddress: true,
            },
          });
        });
        break;
      } catch (error: unknown) {
        const isUniqueConflict =
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error as { code?: string }).code === 'P2002';
        // Lost the race for an auto-assigned leg: recompute placement once.
        if (isUniqueConflict && attempt === 0 && autoPlaced) {
          continue;
        }
        if (isUniqueConflict) {
          throw new ConflictException(
            'Username, email, or referralCode already exists, or the selected placement side was just taken.',
          );
        }
        throw error;
      }
    }
    if (!user) {
      throw new ConflictException('Could not register member; please retry.');
    }
    const session = await this.createSession(user.id, {
      remember: input.rememberMe !== false,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    });
    // Best-effort welcome email with the login details (registration never
    // fails because of email; the on-screen success view shows the same).
    void this.emailService
      ?.sendWelcomeEmail({
        email: user.email,
        name: user.username,
        username: user.username,
        password: input.password,
        transactionPassword: transactionPasswordHash ? input.transactionPassword : undefined,
        referralCode,
        sponsorCode: sponsorCode || undefined,
        registeredAt: new Date(),
        phone: normalizedPhone ?? undefined,
      })
      .catch(() => undefined);
    return { user, sessionToken: session.sessionToken, expiresAt: session.expiresAt };
  }

  /** Sponsor-chain descendants (BFS, capped like the team tree) for placement search. */
  private async loadPlacementSubtree(
    tx: Prisma.TransactionClient,
    sponsorId: string,
  ): Promise<PlacementNodeInput[]> {
    const members: PlacementNodeInput[] = [];
    const visited = new Set<string>([sponsorId]);
    let frontier: string[] = [sponsorId];
    for (let level = 1; level <= 21 && frontier.length > 0 && members.length < 1000; level += 1) {
      const rows = await tx.user.findMany({
        where: { sponsorId: { in: frontier } },
        select: { id: true, sponsorId: true, placementParentId: true, placementSide: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      });
      const fresh = rows.filter((row) => !visited.has(row.id));
      for (const row of fresh) visited.add(row.id);
      members.push(...fresh);
      frontier = fresh.map((row) => row.id);
      if (fresh.length === 0) break;
    }
    return members;
  }

  /**
   * Forgot-password request (admin-assisted): creates a high-priority
   * support ticket for the matched account so an admin can reset the
   * password through the existing admin reset flow. The response is
   * intentionally generic either way (no account enumeration), and
   * duplicate open requests within 24h are not recreated.
   */
  async requestPasswordReset(input: { usernameOrEmail?: string; contactEmail?: string; message?: string }) {
    const identifier = input.usernameOrEmail?.trim();
    if (!identifier) {
      throw new BadRequestException('Username or email is required.');
    }
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: identifier }, { email: identifier.toLowerCase() }] },
      select: { id: true, username: true },
    });
    if (user) {
      const recent = await this.prisma.supportTicket.findFirst({
        where: {
          userId: user.id,
          category: 'Password Reset',
          status: 'OPEN',
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        select: { id: true },
      });
      if (!recent) {
        const contact = input.contactEmail?.trim() || identifier;
        const note = input.message?.trim() ? ` Member note: ${input.message.trim().slice(0, 500)}` : '';
        await this.prisma.supportTicket.create({
          data: {
            userId: user.id,
            subject: 'Password Reset Request',
            category: 'Password Reset',
            priority: 'High',
            message: `Member requested a password reset for username "${user.username}". Preferred contact: ${contact}.${note}`,
          },
        });
      }
    }
    return { message: 'If an account matches, our support team will contact you to reset your password.' };
  }

  async setTransactionPassword(
    userId: string,
    input: { accountPassword: string; newTransactionPassword: string },
  ) {
    if (!input?.accountPassword) {
      throw new BadRequestException('Current account password is required.');
    }
    if (!isValidTransactionPassword(input.newTransactionPassword)) {
      throw new BadRequestException('Transaction password must be exactly 6 digits.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user || !this.verifyPassword(input.accountPassword, user.passwordHash)) {
      throw new UnauthorizedException('Invalid account password.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { transactionPasswordHash: hashSecretValue(input.newTransactionPassword) },
    });
    return { transactionPasswordSet: true };
  }

  async login(
    input: { usernameOrEmail: string; password: string; rememberMe?: boolean },
    meta?: SessionMeta,
  ) {
    const identifier = input.usernameOrEmail?.trim();
    if (!identifier || !input.password) {
      throw new BadRequestException('usernameOrEmail and password are required.');
    }

    const normalizedPhone = normalizePhone(identifier);
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: identifier },
          { email: identifier.toLowerCase() },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      },
    });

    if (!user || !user.isActive || !this.verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const session = await this.createSession(user.id, {
      remember: input.rememberMe !== false,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    });

    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
    };
  }

  async changePassword(
    input: {
      userId: string;
      currentPassword: string;
      newPassword: string;
    },
    currentSessionId?: string,
  ) {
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
      await tx.refreshSession.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
          ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      });
    });

    return { ok: true };
  }
}
