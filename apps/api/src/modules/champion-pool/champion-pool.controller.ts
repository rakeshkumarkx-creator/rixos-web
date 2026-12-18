import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ChampionPoolService } from './champion-pool.service';

@Controller('champion-pool')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ChampionPoolController {
  constructor(private readonly championPoolService: ChampionPoolService) {}

  @Get('status')
  @Roles(Role.MEMBER, Role.SUB_ADMIN, Role.SUPER_ADMIN)
  async getStatus() {
    return this.championPoolService.getPoolStatus();
  }
}

@Controller('admin/champion-pool')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.SUB_ADMIN)
export class AdminChampionPoolController {
  constructor(private readonly championPoolService: ChampionPoolService) {}

  @Get('status')
  async getAdminStatus() {
    return this.championPoolService.getAdminPoolOverview();
  }

  @Post('freeze')
  async freezeExpired() {
    return this.championPoolService.freezeExpiredCycles();
  }

  @Post('release')
  async releaseCycle(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { cycleId: string; idempotencyKey: string; reason?: string },
  ) {
    return this.championPoolService.approveAndReleaseCycle({
      cycleId: body?.cycleId,
      adminId: req.user.userId,
      idempotencyKey: body?.idempotencyKey,
      reason: body?.reason,
    });
  }
}
