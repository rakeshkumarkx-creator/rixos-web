import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DifferentialIncomeModule } from '../differential-income/differential-income.module';
import { GenerationIncomeModule } from '../generation-income/generation-income.module';
import { PackagesModule } from '../packages/packages.module';
import { SameRankExtraModule } from '../same-rank-extra/same-rank-extra.module';
import { DailySpinController } from './daily-spin.controller';
import { DailySpinService } from './daily-spin.service';

@Module({
  imports: [
    AuthModule,
    PackagesModule,
    DifferentialIncomeModule,
    GenerationIncomeModule,
    SameRankExtraModule,
  ],
  controllers: [DailySpinController],
  providers: [DailySpinService],
  exports: [DailySpinService],
})
export class DailySpinModule {}
