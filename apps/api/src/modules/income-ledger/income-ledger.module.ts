import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminIncomeReportsController, IncomeReportsController } from './income-reports.controller';
import { IncomeReportsService } from './income-reports.service';

@Module({
  imports: [AuthModule],
  controllers: [IncomeReportsController, AdminIncomeReportsController],
  providers: [IncomeReportsService],
  exports: [IncomeReportsService],
})
export class IncomeLedgerModule {}
