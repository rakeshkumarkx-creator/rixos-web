import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { TeamBusinessRewardService } from './team-business-reward.service';

@Controller('team-business-reward')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TeamBusinessRewardController {
  constructor(private readonly teamBusinessRewardService: TeamBusinessRewardService) {}

  @Get('status')
  @Roles(Role.MEMBER)
  getStatus(@Req() req: { user: AuthenticatedUser }) {
    return this.teamBusinessRewardService.getRewardStatus(req.user.userId);
  }

  @Post('claim')
  @Roles(Role.MEMBER)
  async claimSlab(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { slabIndex: number },
  ) {
    return this.teamBusinessRewardService.claimSlabReward({
      userId: req.user.userId,
      slabIndex: body?.slabIndex,
      actorId: req.user.userId,
    });
  }
}
