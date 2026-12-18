import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { DifferentialDashboardService } from './differential-dashboard.service';

@Controller('differential')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DifferentialDashboardController {
  constructor(private readonly dashboardService: DifferentialDashboardService) {}

  @Get('dashboard')
  @Roles(Role.MEMBER, Role.SUB_ADMIN, Role.SUPER_ADMIN)
  async getDashboard(@Req() req: { user: AuthenticatedUser }) {
    return this.dashboardService.getDashboard(req.user.userId);
  }
}
