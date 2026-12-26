import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import { SystemSettingsModule } from '../system-settings/system-settings.module';
import { WalletsController } from './wallets.controller';
import { WalletsService } from './wallets.service';

@Module({
  imports: [AuthModule, DoubleEntryModule, SystemSettingsModule],
  controllers: [WalletsController],
  providers: [WalletsService],
  exports: [WalletsService],
})
export class WalletsModule {}
