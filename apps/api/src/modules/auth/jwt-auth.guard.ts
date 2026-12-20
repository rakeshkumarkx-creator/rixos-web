import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AuthService,
  SESSION_COOKIE_NAME,
  sessionCookieAttributes,
} from './auth.service';
import { AuthenticatedUser } from './auth.types';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Cookie-session guard (legacy class name kept for import compatibility).
 * Authenticates via the httpOnly `rixos_session` cookie, slides expiry, and
 * audit-logs every mutating request made inside an admin View-As session.
 * View-As sessions have FULL member access; writes are attributed to the admin.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<{
      method?: string;
      url?: string;
      originalUrl?: string;
      headers: Record<string, string | undefined>;
      user?: AuthenticatedUser;
    }>();

    const token = this.readSessionCookie(req.headers.cookie);
    if (!token) {
      throw new UnauthorizedException('Missing session cookie. Please sign in again.');
    }

    const validated = await this.authService.validateSession(token);
    req.user = validated.user;

    if (validated.user.impersonatedByAdminId) {
      const admin = await this.prisma.user.findUnique({
        where: { id: validated.user.impersonatedByAdminId },
        select: { id: true, role: true, isActive: true },
      });
      if (!admin || !admin.isActive || admin.role !== Role.SUPER_ADMIN) {
        throw new UnauthorizedException('View-As admin session is no longer valid.');
      }

      const method = (req.method ?? 'GET').toUpperCase();
      if (WRITE_METHODS.has(method)) {
        try {
          await this.prisma.auditLog.create({
            data: {
              actorId: validated.user.impersonatedByAdminId,
              action: 'VIEW_AS_WRITE',
              targetType: 'User',
              targetId: validated.user.userId,
              afterState: { method, path: req.originalUrl ?? req.url ?? '' },
            },
          });
        } catch {
          // Audit is best-effort: never break the underlying member action.
        }
      }
    }

    if (validated.renew) {
      const res = http.getResponse<{ cookie?: (name: string, value: string, options: unknown) => void }>();
      res?.cookie?.(SESSION_COOKIE_NAME, token, sessionCookieAttributes(validated.expiresAt));
    }

    return true;
  }

  private readSessionCookie(cookieHeader: string | undefined): string | null {
    if (!cookieHeader) return null;
    for (const part of cookieHeader.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) {
        const value = trimmed.slice(SESSION_COOKIE_NAME.length + 1);
        try {
          return decodeURIComponent(value) || null;
        } catch {
          return value || null;
        }
      }
    }
    return null;
  }
}
