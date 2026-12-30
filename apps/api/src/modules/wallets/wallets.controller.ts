import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { WalletsService } from './wallets.service';

@Controller('wallets')
@UseGuards(JwtAuthGuard, RolesGuard)
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Get('me')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  getMyWalletSummary(@Req() req: { user: AuthenticatedUser }) {
    return this.walletsService.getWalletSummary(req.user.userId);
  }

  @Get('p2p-transfer/lookup')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  lookupP2PReceiver(
    @Req() req: { user: AuthenticatedUser },
    @Query('receiver') receiver?: string,
  ) {
    return this.walletsService.lookupP2PReceiver(req.user.userId, receiver ?? '');
  }

  @Get('p2p-transfers')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  listMyP2PTransfers(@Req() req: { user: AuthenticatedUser }) {
    return this.walletsService.listMyP2PTransfers(req.user.userId);
  }

  @Post('p2p-transfer')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  transferP2P(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { receiver?: string; amountUsdt?: string; idempotencyKey?: string; senderWalletType?: string; receiverWalletType?: string },
  ) {
    return this.walletsService.transferP2P(req.user.userId, {
      receiver: body?.receiver ?? '',
      amountUsdt: body?.amountUsdt ?? '',
      idempotencyKey: body?.idempotencyKey ?? '',
      senderWalletType: body?.senderWalletType as 'MAIN' | 'EARNING' | undefined,
      receiverWalletType: body?.receiverWalletType as 'MAIN' | 'EARNING' | undefined,
    });
  }
}
