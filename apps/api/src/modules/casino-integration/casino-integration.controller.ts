import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CasinoIntegrationService } from './casino-integration.service';

@Controller('casino')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CasinoIntegrationController {
  constructor(private readonly casinoService: CasinoIntegrationService) {}

  @Get('status')
  @Roles(Role.MEMBER, Role.SUB_ADMIN, Role.SUPER_ADMIN)
  getStatus(@Req() req: { user: AuthenticatedUser }) {
    return this.casinoService.getStatus(req.user.userId);
  }
}
