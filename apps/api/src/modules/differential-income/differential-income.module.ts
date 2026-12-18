import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PackagesModule } from '../packages/packages.module';
import { DifferentialDashboardController } from './differential-dashboard.controller';
import { DifferentialDashboardService } from './differential-dashboard.service';
import { DifferentialIncomeService } from './differential-income.service';

@Module({
  imports: [AuthModule, PackagesModule],
  controllers: [DifferentialDashboardController],
  providers: [DifferentialIncomeService, DifferentialDashboardService],
  exports: [DifferentialIncomeService, DifferentialDashboardService],
})
export class DifferentialIncomeModule {}
