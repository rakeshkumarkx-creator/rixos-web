import { Module } from '@nestjs/common';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import { WalletsService } from './wallets.service';

@Module({
  imports: [DoubleEntryModule],
  providers: [WalletsService],
  exports: [WalletsService],
})
export class WalletsModule {}
