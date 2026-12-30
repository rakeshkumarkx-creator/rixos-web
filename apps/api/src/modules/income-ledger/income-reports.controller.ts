import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { IncomeReportsService, ReportPeriod } from './income-reports.service';

@Controller('income-reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class IncomeReportsController {
  constructor(private readonly reportsService: IncomeReportsService) {}

  @Get('summary')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  async getSummary(
    @Req() req: { user: AuthenticatedUser },
    @Query('period') period?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const p: ReportPeriod = period === 'monthly' ? 'monthly' : period === 'all' ? 'all' : 'daily';
    return this.reportsService.getSummary({ userId: req.user.userId, period: p, from, to });
  }

  @Get('transactions')
  @Roles(Role.MEMBER, Role.SUPER_ADMIN)
  async getTransactions(
    @Req() req: { user: AuthenticatedUser },
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.listTransactions({
      userId: req.user.userId,
      incomeType: type,
      from,
      to,
    });
  }
}

@Controller('admin/income-reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class AdminIncomeReportsController {
  constructor(private readonly reportsService: IncomeReportsService) {}

  @Get('transactions')
  async getTransactions(
    @Query('userId') userId?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.reportsService.listTransactions({
      userId: userId || undefined,
      incomeType: type,
      from,
      to,
      take: take ? Number(take) : undefined,
      skip: skip ? Number(skip) : undefined,
    });
  }

  @Get('summary')
  async getSummary(
    @Query('userId') userId?: string,
    @Query('period') period?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const p: ReportPeriod = period === 'monthly' ? 'monthly' : period === 'all' ? 'all' : 'daily';
    return this.reportsService.getSummary({ userId: userId || undefined, period: p, from, to });
  }

  @Get('by-type')
  async getByType(
    @Query('incomeType') incomeType?: string,
    @Query('period') period?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const p: ReportPeriod = period === 'monthly' ? 'monthly' : period === 'all' ? 'all' : 'daily';
    return this.reportsService.getByTypeMembers({
      incomeType: incomeType ?? '',
      period: p,
      search: search || undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('by-type/ledger')
  async getByTypeLedger(
    @Query('incomeType') incomeType?: string,
    @Query('period') period?: string,
    @Query('search') search?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const p: ReportPeriod = period === 'monthly' ? 'monthly' : period === 'all' ? 'all' : 'daily';
    return this.reportsService.getByTypeLedger({
      incomeType: incomeType ?? '',
      period: p,
      search: search || undefined,
      from,
      to,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }
}
