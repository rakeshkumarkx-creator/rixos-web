import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MembersModule } from './modules/members/members.module';
import { PackagesModule } from './modules/packages/packages.module';
import { WalletsModule } from './modules/wallets/wallets.module';
import { DepositsModule } from './modules/deposits/deposits.module';
import { WithdrawalsModule } from './modules/withdrawals/withdrawals.module';
import { IncomeLedgerModule } from './modules/income-ledger/income-ledger.module';
import { DailySpinModule } from './modules/daily-spin/daily-spin.module';
import { DirectIncomeModule } from './modules/direct-income/direct-income.module';
import { GenerationIncomeModule } from './modules/generation-income/generation-income.module';
import { ExcellenceAwardModule } from './modules/excellence-award/excellence-award.module';
import { TeamBusinessRewardModule } from './modules/team-business-reward/team-business-reward.module';
import { DifferentialIncomeModule } from './modules/differential-income/differential-income.module';
import { SameRankExtraModule } from './modules/same-rank-extra/same-rank-extra.module';
import { ChampionPoolModule } from './modules/champion-pool/champion-pool.module';
import { CasinoIntegrationModule } from './modules/casino-integration/casino-integration.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { SystemSettingsModule } from './modules/system-settings/system-settings.module';
import { DoubleEntryModule } from './modules/double-entry/double-entry.module';
import { SupportModule } from './modules/support/support.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    MembersModule,
    PackagesModule,
    WalletsModule,
    DepositsModule,
    WithdrawalsModule,
    IncomeLedgerModule,
    DailySpinModule,
    DirectIncomeModule,
    GenerationIncomeModule,
    ExcellenceAwardModule,
    TeamBusinessRewardModule,
    DifferentialIncomeModule,
    SameRankExtraModule,
    ChampionPoolModule,
    CasinoIntegrationModule,
    AdminModule,
    AuditLogsModule,
    SystemSettingsModule,
    DoubleEntryModule,
    SupportModule,
  ],
})
export class AppModule {}
