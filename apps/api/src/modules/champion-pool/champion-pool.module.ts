import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import {
  AdminChampionPoolController,
  ChampionPoolController,
} from './champion-pool.controller';
import { ChampionPoolService } from './champion-pool.service';

@Module({
  imports: [AuthModule, DoubleEntryModule],
  controllers: [ChampionPoolController, AdminChampionPoolController],
  providers: [ChampionPoolService],
  exports: [ChampionPoolService],
})
export class ChampionPoolModule {}
