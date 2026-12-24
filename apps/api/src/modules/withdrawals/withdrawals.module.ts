import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChampionPoolModule } from '../champion-pool/champion-pool.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import { DepositsModule } from '../deposits/deposits.module';
import { SystemSettingsModule } from '../system-settings/system-settings.module';
import {
  AdminWithdrawalsController,
  WithdrawalsController,
} from './withdrawals.controller';
import { WithdrawalsService } from './withdrawals.service';
import { PayoutHotWalletSigner } from './payout-signer.service';

@Module({
  imports: [AuthModule, DoubleEntryModule, ChampionPoolModule, DepositsModule, SystemSettingsModule],
  controllers: [WithdrawalsController, AdminWithdrawalsController],
  providers: [WithdrawalsService, PayoutHotWalletSigner],
  exports: [WithdrawalsService, PayoutHotWalletSigner],
})
export class WithdrawalsModule {}
