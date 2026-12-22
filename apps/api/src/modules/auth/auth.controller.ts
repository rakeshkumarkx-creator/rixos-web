import { Body, Controller, Get, Ip, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthService, SESSION_COOKIE_NAME, SessionMeta, sessionCookieAttributes } from './auth.service';
import { AuthenticatedUser } from './auth.types';
import { Role } from '@prisma/client';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';
import { JwtAuthGuard } from './jwt-auth.guard';

interface CookieResponse {
  cookie(name: string, value: string, options: unknown): void;
  clearCookie(name: string, options: unknown): void;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private meta(req: { headers: Record<string, string | undefined>; ip?: string }): SessionMeta {
    return {
      userAgent: req.headers['user-agent'] ?? null,
      ipAddress: req.ip ?? null,
    };
  }

  @Post('register')
  async register(
    @Body()
    body: {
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
    @Req() req: { headers: Record<string, string | undefined>; ip?: string },
    @Res({ passthrough: true }) res: CookieResponse,
  ) {
    const { user, sessionToken, expiresAt } = await this.authService.registerMember(body, this.meta(req));
    res.cookie(SESSION_COOKIE_NAME, sessionToken, sessionCookieAttributes(expiresAt));
    return { user };
  }

  @Post('forgot-password')
  async forgotPassword(
    @Body() body: { usernameOrEmail?: string; contactEmail?: string; message?: string },
  ) {
    return this.authService.requestPasswordReset(body ?? {});
  }

  @Post('transaction-password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  async setTransactionPassword(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { accountPassword: string; newTransactionPassword: string },
  ) {
    return this.authService.setTransactionPassword(req.user.userId, body ?? ({} as never));
  }

  @Post('login')
  async login(
    @Body() body: { usernameOrEmail: string; password: string; rememberMe?: boolean },
    @Req() req: { headers: Record<string, string | undefined>; ip?: string },
    @Res({ passthrough: true }) res: CookieResponse,
  ) {
    const { user, sessionToken, expiresAt } = await this.authService.login(body, this.meta(req));
    res.cookie(SESSION_COOKIE_NAME, sessionToken, sessionCookieAttributes(expiresAt));
    return { user };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: { user: AuthenticatedUser }) {
    const { sessionId: _sessionId, ...pub } = req.user;
    return pub;
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  async logout(
    @Req() req: { user: AuthenticatedUser },
    @Res({ passthrough: true }) res: CookieResponse,
  ) {
    await this.authService.revokeSessionById(req.user.sessionId);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/', httpOnly: true });
    return { ok: true };
  }

  @Post('view-as/exit')
  @UseGuards(JwtAuthGuard)
  async exitViewAs(
    @Req() req: { user: AuthenticatedUser; headers: Record<string, string | undefined>; ip?: string },
    @Res({ passthrough: true }) res: CookieResponse,
  ) {
    const { sessionToken, expiresAt, user } = await this.authService.exitViewAs(req.user, this.meta(req));
    res.cookie(SESSION_COOKIE_NAME, sessionToken, sessionCookieAttributes(expiresAt));
    return { user };
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return this.authService.changePassword(
      {
        userId: req.user.userId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      },
      req.user.sessionId,
    );
  }
}
