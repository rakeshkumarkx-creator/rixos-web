import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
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
  startViewAs(
    @Param('id') memberId: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.adminService.startViewAs({
      memberId,
      actorId: req.user.userId,
    });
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
}
