import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { SESSION_COOKIE_NAME, sessionCookieAttributes } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AdminService } from './admin.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  getOverview() {
    return this.adminService.getOverview();
  }

  @Get('funds/summary')
  getFundsSummary() {
    return this.adminService.getFundsSummary();
  }

  @Get('members')
  listMembers(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.listMembers({
      search,
      status,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('members/:id/income-detail')
  getMemberIncomeDetail(@Param('id') memberId: string) {
    return this.adminService.getMemberIncomeDetail(memberId);
  }

  @Patch('members/:id/status')
  updateMemberStatus(
    @Param('id') memberId: string,
    @Body() body: { isActive: boolean; reason?: string },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.updateMemberStatus({
      memberId,
      isActive: body.isActive,
      reason: body.reason,
      actorId: req.user.userId,
    });
  }

  @Get('dashboard-summary')
  getDashboardSummary() {
    return this.adminService.getDashboardSummary();
  }

  @Get('account-control')
  listAccountControl(
    @Query('search') search?: string,
    @Query('blockedOnly') blockedOnly?: string,
    @Query('roiBlockedOnly') roiBlockedOnly?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.listAccountControl({
      search,
      blockedOnly: blockedOnly === 'true',
      roiBlockedOnly: roiBlockedOnly === 'true',
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Patch('members/:id/withdrawal-block')
  setWithdrawalBlock(
    @Param('id') memberId: string,
    @Body() body: { blocked: boolean; reason?: string },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.setWithdrawalBlock({
      memberId,
      blocked: body.blocked,
      reason: body.reason,
      actorId: req.user.userId,
    });
  }

  @Patch('members/:id/roi-block')
  setRoiBlock(
    @Param('id') memberId: string,
    @Body() body: { blocked: boolean; reason?: string },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.setRoiBlock({
      memberId,
      blocked: body.blocked,
      reason: body.reason,
      actorId: req.user.userId,
    });
  }

  @Patch('members/:id/profile')
  updateMemberProfile(
    @Param('id') memberId: string,
    @Body()
    body: {
      username?: string;
      email?: string;
      phone?: string | null;
      gender?: string | null;
      bep20WalletAddress?: string | null;
      sponsorReferralCode?: string | null;
      currentPassword?: string;
    },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.updateMemberProfile({
      memberId,
      ...body,
      actorId: req.user.userId,
    });
  }

  @Post('members/:id/reset-password')
  resetMemberPassword(
    @Param('id') memberId: string,
    @Body() body: { newPassword: string },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.resetMemberPassword({
      memberId,
      newPassword: body.newPassword,
      actorId: req.user.userId,
    });
  }

  @Post('members/:id/view-as')
  async startViewAs(
    @Param('id') memberId: string,
    @Req() req: { user: AuthenticatedUser; headers: Record<string, string | undefined>; ip?: string },
    @Res({ passthrough: true })
    res: { cookie(name: string, value: string, options: unknown): void },
  ) {
    const result = await this.adminService.startViewAs({
      memberId,
      actorId: req.user.userId,
      actorSessionId: req.user.sessionId ?? null,
      userAgent: req.headers['user-agent'] ?? null,
      ipAddress: req.ip ?? null,
    });
    res.cookie(SESSION_COOKIE_NAME, result.sessionToken, sessionCookieAttributes(result.expiresAt));
    const { sessionToken: _token, expiresAt: _exp, ...pub } = result;
    return pub;
  }

  @Post('wallet-adjustments')
  adjustMemberWallet(
    @Body()
    body: {
      userId: string;
      direction: 'CREDIT' | 'DEBIT';
      amountUsdt: string;
      reason: string;
      idempotencyKey?: string;
    },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.adjustMemberWallet({
      ...body,
      actorId: req.user.userId,
    });
  }

  @Post('members/:id/top-up-activate')
  topUpAndActivateMember(
    @Param('id') memberId: string,
    @Body()
    body: {
      amountUsdt: string;
      planId?: string;
      reason: string;
      idempotencyKey?: string;
    },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.topUpAndActivateMember({
      userId: memberId,
      amountUsdt: body.amountUsdt,
      planId: body.planId,
      reason: body.reason,
      actorId: req.user.userId,
      idempotencyKey: body.idempotencyKey,
    });
  }

  @Post('members/:id/activate-package')
  activatePackageForMember(
    @Param('id') memberId: string,
    @Body()
    body: {
      planId: string;
      reason: string;
      idempotencyKey?: string;
    },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.activatePackageForMember({
      userId: memberId,
      planId: body.planId,
      reason: body.reason,
      actorId: req.user.userId,
      idempotencyKey: body.idempotencyKey,
    });
  }
}
