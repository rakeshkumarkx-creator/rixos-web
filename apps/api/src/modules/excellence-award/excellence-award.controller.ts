import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ExcellenceAwardService } from './excellence-award.service';

@Controller('excellence')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ExcellenceAwardController {
  constructor(private readonly excellenceAwardService: ExcellenceAwardService) {}

  @Get('pairs')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  async listMyPairs(
    @Req() req: { user: AuthenticatedUser },
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.excellenceAwardService.listMyPairs(req.user.userId, {
      from,
      to,
      q,
      take: take ? Number(take) : undefined,
      skip: skip ? Number(skip) : undefined,
    });
  }
}
