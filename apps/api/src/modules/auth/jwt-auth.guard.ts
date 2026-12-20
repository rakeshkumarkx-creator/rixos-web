import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      method?: string;
      headers: Record<string, string | undefined>;
      user?: AuthenticatedUser;
    }>();

    const authHeader = req.headers['authorization'] ?? req.headers['Authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer authorization token.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const payload = this.authService.verifyAccessToken(token);

    if (payload.impersonatedByAdminId) {
      const method = (req.method ?? 'GET').toUpperCase();
      if (WRITE_METHODS.has(method)) {
        throw new ForbiddenException('Read-only View-As session: mutations are disabled.');
      }

      const admin = await this.prisma.user.findUnique({
        where: { id: payload.impersonatedByAdminId },
        select: { id: true, role: true, isActive: true },
      });
      if (!admin || !admin.isActive || admin.role !== Role.SUPER_ADMIN) {
        throw new UnauthorizedException('View-As admin session is no longer valid.');
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, username: true, role: true, isActive: true, profilePhotoUrl: true },
    });

    if (!user || (!user.isActive && !payload.impersonatedByAdminId)) {
      throw new UnauthorizedException('Authenticated user is inactive or not found.');
    }

    req.user = {
      userId: user.id,
      username: user.username,
      role: user.role,
      profilePhotoUrl: user.profilePhotoUrl ?? null,
      ...(payload.impersonatedByAdminId
        ? { impersonatedByAdminId: payload.impersonatedByAdminId }
        : {}),
    };

    return true;
  }
}
