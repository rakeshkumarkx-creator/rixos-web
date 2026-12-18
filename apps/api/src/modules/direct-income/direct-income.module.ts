import { Module, forwardRef } from '@nestjs/common';
import { PackagesModule } from '../packages/packages.module';
import { DirectIncomeService } from './direct-income.service';

@Module({
  imports: [forwardRef(() => PackagesModule)],
  providers: [DirectIncomeService],
  exports: [DirectIncomeService],
})
export class DirectIncomeModule {}
