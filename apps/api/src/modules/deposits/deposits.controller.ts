import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Role, TxStatus } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { DepositsService } from './deposits.service';

@Controller('deposits')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DepositsController {
  constructor(private readonly depositsService: DepositsService) {}

  @Get('config')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  async getConfig() {
    return this.depositsService.getPublicDepositConfig();
  }

  @Get()
  @Roles(Role.MEMBER)
  async listMyDeposits(@Req() req: { user: AuthenticatedUser }) {
    return this.depositsService.listMemberDeposits(req.user.userId);
  }

  @Post()
  @Roles(Role.MEMBER)
  async submitDeposit(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { txHash: string; logIndex?: number | null; expectedAmountUsdt?: string | null },
  ) {
    return this.depositsService.submitDeposit({
      userId: req.user.userId,
      txHash: body.txHash,
      logIndex: body.logIndex,
      expectedAmountUsdt: body.expectedAmountUsdt ?? null,
      actorId: req.user.userId,
    });
  }

  @Post(':id/verify')
  @Roles(Role.MEMBER)
  async verifyDeposit(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.depositsService.verifyDeposit(id, {
      actorId: req.user.userId,
      actorRole: req.user.role,
    });
  }
}

@Controller('admin/deposits')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class AdminDepositsController {
  constructor(private readonly depositsService: DepositsService) {}

  @Get()
  async listAll(@Query('status') status?: TxStatus) {
    return this.depositsService.listAdminDeposits(status);
  }

  @Post(':id/verify')
  async adminVerify(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.depositsService.verifyDeposit(id, {
      actorId: req.user.userId,
      actorRole: req.user.role,
    });
  }

  @Post(':id/reject')
  async adminReject(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { reason: string },
  ) {
    return this.depositsService.rejectDeposit(id, {
      actorId: req.user.userId,
      reason: body.reason,
    });
  }
}
