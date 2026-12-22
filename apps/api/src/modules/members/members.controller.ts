import { Body, Controller, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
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

  @Patch('me')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  updateMyProfile(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { username?: string; email?: string; bep20WalletAddress?: string | null; phone?: string | null; gender?: string | null },
  ) {
    return this.membersService.updateMyProfile(req.user.userId, body ?? {});
  }

  @Post('me/photo')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  updateMyPhoto(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { photoDataUrl?: string },
  ) {
    return this.membersService.updateMyPhoto(req.user.userId, body?.photoDataUrl ?? '');
  }

  @Get('team')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  getTeamTree(@Req() req: { user: AuthenticatedUser }) {
    return this.membersService.getTeamTree(req.user.userId);
  }
}
