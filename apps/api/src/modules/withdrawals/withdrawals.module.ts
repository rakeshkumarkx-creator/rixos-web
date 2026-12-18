import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChampionPoolModule } from '../champion-pool/champion-pool.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import {
  AdminWithdrawalsController,
  WithdrawalsController,
} from './withdrawals.controller';
import { WithdrawalsService } from './withdrawals.service';

@Module({
  imports: [AuthModule, DoubleEntryModule, ChampionPoolModule],
  controllers: [WithdrawalsController, AdminWithdrawalsController],
  providers: [WithdrawalsService],
  exports: [WithdrawalsService],
})
export class WithdrawalsModule {}
