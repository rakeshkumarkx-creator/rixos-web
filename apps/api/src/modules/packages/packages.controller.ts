import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PackagesService } from './packages.service';

@Controller('packages')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PackagesController {
  constructor(private readonly packagesService: PackagesService) {}

  @Get('plans')
  @Roles('MEMBER', 'SUB_ADMIN', 'SUPER_ADMIN')
  listPlans() {
    return this.packagesService.listActivePlans();
  }

  @Get('me')
  @Roles('MEMBER', 'SUB_ADMIN', 'SUPER_ADMIN')
  getMyPackages(@Req() req: { user: AuthenticatedUser }) {
    return this.packagesService.getMemberPackagesSummary(req.user.userId);
  }

  @Post('activate')
  @Roles('MEMBER')
  activatePackage(
    @Req() req: { user: AuthenticatedUser },
    @Body()
    body: {
      planId: string;
      idempotencyKey: string;
    },
  ) {
    return this.packagesService.activatePackage({
      userId: req.user.userId,
      planId: body?.planId,
      idempotencyKey: body?.idempotencyKey,
      actorId: req.user.userId,
    });
  }

  @Post('upgrade')
  @Roles('MEMBER')
  upgradePackage(
    @Req() req: { user: AuthenticatedUser },
    @Body()
    body: {
      existingPackageId: string;
      targetPlanId: string;
      idempotencyKey: string;
    },
  ) {
    return this.packagesService.upgradePackage({
      userId: req.user.userId,
      existingPackageId: body?.existingPackageId,
      targetPlanId: body?.targetPlanId,
      idempotencyKey: body?.idempotencyKey,
      actorId: req.user.userId,
    });
  }
}
