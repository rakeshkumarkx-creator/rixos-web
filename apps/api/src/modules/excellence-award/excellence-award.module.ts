import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PackagesModule } from '../packages/packages.module';
import { ExcellenceAwardController } from './excellence-award.controller';
import { ExcellenceAwardService } from './excellence-award.service';

@Module({
  imports: [AuthModule, forwardRef(() => PackagesModule)],
  controllers: [ExcellenceAwardController],
  providers: [ExcellenceAwardService],
  exports: [ExcellenceAwardService],
})
export class ExcellenceAwardModule {}
