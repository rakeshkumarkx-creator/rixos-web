import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SystemSettingsService } from './system-settings.service';

@Controller('admin/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.SUB_ADMIN)
export class SystemSettingsController {
  constructor(private readonly settingsService: SystemSettingsService) {}

  @Get()
  async listSettings() {
    return this.settingsService.listSettings();
  }

  @Put()
  async upsertSetting(
    @Req() req: { user: AuthenticatedUser },
    @Body()
    body: {
      key: string;
      value: string;
      isSecret?: boolean;
      reason?: string;
    },
  ) {
    return this.settingsService.upsertSetting({
      key: body.key,
      value: body.value,
      isSecret: body.isSecret,
      actorId: req.user.userId,
      reason: body.reason,
    });
  }
}
