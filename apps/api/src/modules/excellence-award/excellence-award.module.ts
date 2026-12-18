import { Module, forwardRef } from '@nestjs/common';
import { PackagesModule } from '../packages/packages.module';
import { ExcellenceAwardService } from './excellence-award.service';

@Module({
  imports: [forwardRef(() => PackagesModule)],
  providers: [ExcellenceAwardService],
  exports: [ExcellenceAwardService],
})
export class ExcellenceAwardModule {}
