import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PackagesModule } from '../packages/packages.module';
import { TeamBusinessRewardController } from './team-business-reward.controller';
import { TeamBusinessRewardService } from './team-business-reward.service';

@Module({
  imports: [AuthModule, PackagesModule],
  controllers: [TeamBusinessRewardController],
  providers: [TeamBusinessRewardService],
  exports: [TeamBusinessRewardService],
})
export class TeamBusinessRewardModule {}
