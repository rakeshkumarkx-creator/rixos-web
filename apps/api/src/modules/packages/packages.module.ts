import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import { CappingService } from './capping.service';
import { PackagesController } from './packages.controller';
import { PackagesService } from './packages.service';

@Module({
  imports: [AuthModule, DoubleEntryModule],
  controllers: [PackagesController],
  providers: [CappingService, PackagesService],
  exports: [CappingService, PackagesService],
})
export class PackagesModule {}
