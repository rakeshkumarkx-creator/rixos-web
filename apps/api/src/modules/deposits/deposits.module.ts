import { Module } from '@nestjs/common';
import { SystemSettingsModule } from '../system-settings/system-settings.module';
import { WalletsModule } from '../wallets/wallets.module';
import { BscRpcVerifierService } from './bsc-rpc-verifier.service';
import { AdminDepositsController, DepositsController } from './deposits.controller';
import { DepositsService } from './deposits.service';

@Module({
  imports: [SystemSettingsModule, WalletsModule],
  controllers: [DepositsController, AdminDepositsController],
  providers: [BscRpcVerifierService, DepositsService],
  exports: [DepositsService, BscRpcVerifierService],
})
export class DepositsModule {}
