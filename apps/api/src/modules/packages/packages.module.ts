import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DirectIncomeModule } from '../direct-income/direct-income.module';
import { DoubleEntryModule } from '../double-entry/double-entry.module';
import { ExcellenceAwardModule } from '../excellence-award/excellence-award.module';
import { CappingService } from './capping.service';
import { PackagesController } from './packages.controller';
import { PackagesService } from './packages.service';
import { RankQualificationService } from './rank-qualification.service';

@Module({
  imports: [
    AuthModule,
    DoubleEntryModule,
    forwardRef(() => DirectIncomeModule),
    forwardRef(() => ExcellenceAwardModule),
  ],
  controllers: [PackagesController],
  providers: [CappingService, PackagesService, RankQualificationService],
  exports: [CappingService, PackagesService, RankQualificationService],
})
export class PackagesModule {}
