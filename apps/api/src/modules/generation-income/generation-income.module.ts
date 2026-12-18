import { Module } from '@nestjs/common';
import { PackagesModule } from '../packages/packages.module';
import { GenerationIncomeService } from './generation-income.service';

@Module({
  imports: [PackagesModule],
  providers: [GenerationIncomeService],
  exports: [GenerationIncomeService],
})
export class GenerationIncomeModule {}
