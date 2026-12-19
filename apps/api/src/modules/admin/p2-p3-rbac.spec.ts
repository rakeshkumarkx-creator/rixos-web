import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
// Mocked unit tests only: no DB, no real funds, no network.
process.env.REAL_MONEY_OPERATIONS_ENABLED = 'true';

import { RolesGuard } from '../auth/roles.guard';
import { AdminController } from './admin.controller';
import { AdminDepositsController } from '../deposits/deposits.controller';
import { AdminWithdrawalsController, WithdrawalsController } from '../withdrawals/withdrawals.controller';
import { AdminIncomeReportsController, IncomeReportsController } from '../income-ledger/income-reports.controller';
import { AdminChampionPoolController } from '../champion-pool/champion-pool.controller';
import { SystemSettingsController } from '../system-settings/system-settings.controller';
import { AuditLogsController } from '../audit-logs/audit-logs.controller';
import { DailySpinController } from '../daily-spin/daily-spin.controller';
import { MembersController } from '../members/members.controller';
import { PackagesController } from '../packages/packages.controller';
import { TeamBusinessRewardController } from '../team-business-reward/team-business-reward.controller';
import { ExcellenceAwardController } from '../excellence-award/excellence-award.controller';
import { DifferentialDashboardController } from '../differential-income/differential-dashboard.controller';

/**
 * P2/P3 functional QA — authorization matrix:
 * MEMBER must never reach any SUPER_ADMIN controller/method, and member-scoped
 * endpoints must always be driven by the authenticated token user (no cross-account leakage).
 */
describe('P2/P3 RBAC matrix & cross-account scoping', () => {
  const guard = new RolesGuard(new Reflector());

  const canAccess = (controllerClass: Function, methodName: string, role: Role): boolean => {
    const handler = (controllerClass.prototype as Record<string, unknown>)[methodName] as Function;
    assert.equal(typeof handler, 'function', `${controllerClass.name}.${methodName} must exist`);
    const ctx = {
      getHandler: () => handler,
      getClass: () => controllerClass,
      switchToHttp: () => ({
        getRequest: () => ({ user: { userId: 'u-test', role } }),
      }),
    };
    return guard.canActivate(ctx as never);
  };

  const ADMIN_ONLY: Array<[Function, string]> = [
    [AdminController, 'getOverview'],
    [AdminDepositsController, 'listAll'],
    [AdminDepositsController, 'adminVerify'],
    [AdminDepositsController, 'adminReject'],
    [AdminWithdrawalsController, 'listAll'],
    [AdminWithdrawalsController, 'approveWithdrawal'],
    [AdminWithdrawalsController, 'rejectWithdrawal'],
    [AdminIncomeReportsController, 'getTransactions'],
    [AdminIncomeReportsController, 'getSummary'],
    [AdminChampionPoolController, 'getAdminStatus'],
    [AdminChampionPoolController, 'freezeExpired'],
    [AdminChampionPoolController, 'releaseCycle'],
    [SystemSettingsController, 'listSettings'],
    [SystemSettingsController, 'upsertSetting'],
    [AuditLogsController, 'list'],
    [DailySpinController, 'runAutoRoi'],
  ];

  it('MEMBER is forbidden from every Super Admin endpoint; SUPER_ADMIN is allowed', () => {
    for (const [cls, method] of ADMIN_ONLY) {
      assert.throws(
        () => canAccess(cls, method, Role.MEMBER),
        ForbiddenException,
        `${cls.name}.${method} must block MEMBER`,
      );
      assert.equal(canAccess(cls, method, Role.SUPER_ADMIN), true, `${cls.name}.${method} must allow SUPER_ADMIN`);
    }
  });

  it('MEMBER retains access to member-scoped endpoints', () => {
    const memberEndpoints: Array<[Function, string]> = [
      [MembersController, 'getOverview'],
      [MembersController, 'getTeamTree'],
      [IncomeReportsController, 'getSummary'],
      [IncomeReportsController, 'getTransactions'],
      [WithdrawalsController, 'listMyWithdrawals'],
      [WithdrawalsController, 'requestWithdrawal'],
      [PackagesController, 'activatePackage'],
      [DailySpinController, 'performSpin'],
      [TeamBusinessRewardController, 'getStatus'],
      [ExcellenceAwardController, 'listMyPairs'],
      [DifferentialDashboardController, 'getDashboard'],
    ];
    for (const [cls, method] of memberEndpoints) {
      assert.equal(canAccess(cls, method, Role.MEMBER), true, `${cls.name}.${method} must allow MEMBER`);
    }
  });

  it('member-scoped controllers always pass the token userId to services (no query/body userId trust)', async () => {
    const captured: Array<{ svc: string; arg: unknown }> = [];
    const capture = (svc: string) => ({
      getSummary: async (arg: unknown) => { captured.push({ svc, arg }); return []; },
      listTransactions: async (arg: unknown) => { captured.push({ svc, arg }); return []; },
      getOverview: async (arg: unknown) => { captured.push({ svc, arg }); return {}; },
      getMemberOverview: async (arg: unknown) => { captured.push({ svc, arg }); return {}; },
      getRewardStatus: async (arg: unknown) => { captured.push({ svc, arg }); return {}; },
      getTeamTree: async (arg: unknown) => { captured.push({ svc, arg }); return {}; },
      getStatus: async (arg: unknown) => { captured.push({ svc, arg }); return {}; },
      listMyPairs: async (arg: unknown) => { captured.push({ svc, arg }); return []; },
      getDashboard: async (arg: unknown) => { captured.push({ svc, arg }); return {}; },
    });
    const asUserId = (arg: unknown): string => {
      if (typeof arg === 'string') return arg;
      const obj = arg as { userId?: string };
      return obj?.userId ?? JSON.stringify(arg);
    };
    const reqA = { user: { userId: 'user-A', role: Role.MEMBER } } as never;
    const reqB = { user: { userId: 'user-B', role: Role.MEMBER } } as never;

    const reports = new IncomeReportsController(capture('reports') as never);
    await reports.getSummary(reqA, 'monthly');
    await reports.getTransactions(reqB, 'DIRECT_REFERRAL');
    assert.equal(asUserId(captured[0].arg), 'user-A');
    assert.equal(asUserId(captured[1].arg), 'user-B');

    const members = new MembersController(capture('members') as never);
    await members.getOverview(reqA);
    await members.getTeamTree(reqB);
    assert.equal(asUserId(captured[2].arg), 'user-A');
    assert.equal(asUserId(captured[3].arg), 'user-B');

    const teamRewards = new TeamBusinessRewardController(capture('teamRewards') as never);
    await teamRewards.getStatus(reqA);
    assert.equal(asUserId(captured[4].arg), 'user-A');

    const excellence = new ExcellenceAwardController(capture('excellence') as never);
    await excellence.listMyPairs(reqB);
    assert.equal(asUserId(captured[5].arg), 'user-B');

    const differential = new DifferentialDashboardController(capture('differential') as never);
    await differential.getDashboard(reqA);
    assert.equal(asUserId(captured[6].arg), 'user-A');
  });
});
