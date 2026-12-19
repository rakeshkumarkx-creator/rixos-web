import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [AuthModule, DoubleEntryModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
