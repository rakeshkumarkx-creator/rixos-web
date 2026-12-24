import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Role, TxStatus } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { WithdrawalsService } from './withdrawals.service';

@Controller('withdrawals')
@UseGuards(JwtAuthGuard, RolesGuard)
export class WithdrawalsController {
  constructor(private readonly withdrawalsService: WithdrawalsService) {}

  @Get()
  @Roles(Role.MEMBER)
  listMyWithdrawals(@Req() req: { user: AuthenticatedUser }) {
    return this.withdrawalsService.listMemberWithdrawals(req.user.userId);
  }

  @Post('request')
  @Roles(Role.MEMBER)
  async requestWithdrawal(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { grossAmountUsdt: string; toAddress: string; idempotencyKey: string; txnPassword?: string },
  ) {
    return this.withdrawalsService.requestWithdrawal({
      userId: req.user.userId,
      grossAmountUsdt: body?.grossAmountUsdt,
      toAddress: body?.toAddress,
      idempotencyKey: body?.idempotencyKey,
      actorId: req.user.userId,
      txnPassword: body?.txnPassword,
    });
  }
}

@Controller('admin/withdrawals')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class AdminWithdrawalsController {
  constructor(private readonly withdrawalsService: WithdrawalsService) {}

  @Get()
  listAll(@Query('status') status?: TxStatus) {
    return this.withdrawalsService.listAdminWithdrawals(status);
  }

  @Post(':id/approve')
  async approveWithdrawal(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { txHash?: string; autoPayout?: boolean },
  ) {
    return this.withdrawalsService.approveWithdrawal({
      withdrawalId: id,
      adminId: req.user.userId,
      txHash: body?.txHash,
      autoPayout: body?.autoPayout,
    });
  }

  @Post(':id/reject')
  async rejectWithdrawal(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    return this.withdrawalsService.rejectWithdrawal({
      withdrawalId: id,
      adminId: req.user.userId,
      reason: body?.reason ?? '',
    });
  }
}
