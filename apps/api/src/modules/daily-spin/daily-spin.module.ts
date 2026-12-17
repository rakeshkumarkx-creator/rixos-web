import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PackagesModule } from '../packages/packages.module';
import { DailySpinController } from './daily-spin.controller';
import { DailySpinService } from './daily-spin.service';

@Module({
  imports: [AuthModule, PackagesModule],
  controllers: [DailySpinController],
  providers: [DailySpinService],
  exports: [DailySpinService],
})
export class DailySpinModule {}
