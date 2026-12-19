import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { MembersService } from './members.service';

@Controller('members')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Get('overview')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  getOverview(@Req() req: { user: AuthenticatedUser }) {
    return this.membersService.getMemberOverview(req.user.userId);
  }

  @Get('team')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  getTeamTree(@Req() req: { user: AuthenticatedUser }) {
    return this.membersService.getTeamTree(req.user.userId);
  }
}
