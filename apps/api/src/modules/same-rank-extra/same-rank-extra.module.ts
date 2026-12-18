import { Module } from '@nestjs/common';
import { PackagesModule } from '../packages/packages.module';
import { SameRankExtraService } from './same-rank-extra.service';

@Module({
  imports: [PackagesModule],
  providers: [SameRankExtraService],
  exports: [SameRankExtraService],
})
export class SameRankExtraModule {}
