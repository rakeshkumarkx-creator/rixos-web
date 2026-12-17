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
import { DailySpinService } from './daily-spin.service';

@Controller('daily-spin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DailySpinController {
  constructor(private readonly dailySpinService: DailySpinService) {}

  @Post('spin')
  @Roles('MEMBER')
  performSpin(@Req() req: { user: AuthenticatedUser }) {
    return this.dailySpinService.performDailySpin({
      userId: req.user.userId,
      actorId: req.user.userId,
    });
  }

  @Get('history')
  @Roles('MEMBER', 'SUB_ADMIN', 'SUPER_ADMIN')
  getHistory(@Req() req: { user: AuthenticatedUser }) {
    return this.dailySpinService.getMySpinHistory(req.user.userId);
  }

  @Post('admin/run-auto-roi')
  @Roles('SUPER_ADMIN', 'SUB_ADMIN')
  runAutoRoi(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { roiDate?: string },
  ) {
    return this.dailySpinService.runAutoDailyRoiBatch({
      roiDate: body?.roiDate,
      actorId: req.user.userId,
    });
  }
}
