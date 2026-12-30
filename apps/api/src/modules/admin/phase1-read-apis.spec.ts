import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, it } from 'node:test';
import { RolesGuard } from '../auth/roles.guard';
import { CasinoIntegrationController } from '../casino-integration/casino-integration.controller';
import { CasinoIntegrationService } from '../casino-integration/casino-integration.service';
import { AdminIncomeReportsController, IncomeReportsController } from '../income-ledger/income-reports.controller';
import { IncomeReportsService } from '../income-ledger/income-reports.service';
import { MembersController } from '../members/members.controller';
import { MembersService } from '../members/members.service';
import { TeamBusinessRewardController } from '../team-business-reward/team-business-reward.controller';
import { TeamBusinessRewardService } from '../team-business-reward/team-business-reward.service';
import { WalletsController } from '../wallets/wallets.controller';
import { AdminWithdrawalsController, WithdrawalsController } from '../withdrawals/withdrawals.controller';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

describe('Phase 1 Backend Read/List APIs & Authorization', () => {
  it('1. WalletsController.getMyWalletSummary scopes strictly to req.user.userId', async () => {
    let calledUserId = '';
    const walletsService = {
      getWalletSummary: async (userId: string) => {
        calledUserId = userId;
        return {
          userId,
          mainUsdtBalance: '100.0000',
          personalRoiWallet: '5.0000',
          directLevelWallet: '10.0000',
          differentialWallet: '0.0000',
          sameRankExtraWallet: '0.0000',
          rewardPoolWallet: '0.0000',
          blockedDifferential: '0.0000',
          totalDeposited: '100.0000',
          totalWithdrawn: '0.0000',
          updatedAt: new Date(),
        };
      },
    };
    const controller = new WalletsController(walletsService as never);
    const res = await controller.getMyWalletSummary({
      user: { userId: 'u-1', username: 'alice', role: 'MEMBER' },
    });
    assert.equal(calledUserId, 'u-1');
    assert.equal(res.mainUsdtBalance, '100.0000');
  });

  it('2. MembersController.getOverview reuses unlockedGenerationLevels (2/direct, 21 at 10+) and CappingService', async () => {
    const prisma = {
      user: {
        findUnique: async () => ({
          id: 'u-1',
          username: 'alice',
          email: 'a@b.c',
          role: 'MEMBER',
          referralCode: 'ALICE01',
          sponsorId: null,
          bep20WalletAddress: null,
          isActive: true,
          isWorking: true,
          activeDirectCount: 4,
          differentialRankId: 2,
          createdAt: new Date(),
        }),
        findMany: async () => [
          {
            id: 'd-1',
            username: 'bob',
            referralCode: 'BOB01',
            isActive: true,
            isWorking: false,
            activeDirectCount: 0,
            combinedInvestmentUsdt: '500.0000',
            differentialRankId: 0,
            createdAt: new Date(),
          },
        ],
      },
    };
    const cappingService = {
      getMemberCapSummary: async (userId: string) => ({
        userId,
        isWorking: true,
        capMultiplier: 5,
        totalCapUsdt: '2500.0000',
        consumedCapUsdt: '50.0000',
        remainingCapUsdt: '2450.0000',
      }),
    };
    const service = new MembersService(prisma as never, cappingService as never);
    const controller = new MembersController(service);
    const res = await controller.getOverview({
      user: { userId: 'u-1', username: 'alice', role: 'MEMBER' },
    });
    assert.equal(res.user.unlockedGenerationLevels, 8);
    assert.equal(res.user.rankName, 'Digital Vanguard');
    assert.equal(res.capSummary.capMultiplier, 5);
    assert.equal(res.directs.length, 1);
  });

  it('3. Withdrawals list routes scope member to req.user.userId and allow admin status filter', async () => {
    let memberQueried = '';
    let adminStatus: string | undefined;
    const wdService = {
      listMemberWithdrawals: async (userId: string) => {
        memberQueried = userId;
        return [{ id: 'wd-1', userId, status: 'PENDING' }];
      },
      listAdminWithdrawals: async (status?: string) => {
        adminStatus = status;
        return [{ id: 'wd-1', status: status ?? 'PENDING' }];
      },
    };
    const memberCtrl = new WithdrawalsController(wdService as never);
    const adminCtrl = new AdminWithdrawalsController(wdService as never);

    const mRes = await memberCtrl.listMyWithdrawals({
      user: { userId: 'u-2', username: 'bob', role: 'MEMBER' },
    });
    assert.equal(memberQueried, 'u-2');
    assert.equal(mRes.length, 1);

    const aRes = await adminCtrl.listAll('PENDING');
    assert.equal(adminStatus, 'PENDING');
    assert.equal(aRes.length, 1);
  });

  it('4. TeamBusinessRewardController.getStatus returns Power/Other BV and all 15 slabs', async () => {
    const prisma = {
      teamBvLedger: {
        findMany: async () => [
          { legRootDirectId: 'leg-a', remainingFreshBv: '250.00' },
          { legRootDirectId: 'leg-b', remainingFreshBv: '200.00' },
          { legRootDirectId: 'leg-c', remainingFreshBv: '150.00' },
        ],
      },
      teamRewardClaim: {
        findMany: async () => [],
      },
    };
    const service = new TeamBusinessRewardService(prisma as never, {} as never);
    const controller = new TeamBusinessRewardController(service);
    const res = await controller.getStatus({
      user: { userId: 'u-1', username: 'alice', role: 'MEMBER' },
    });
    assert.equal(res.powerLegId, 'leg-a');
    assert.equal(res.powerLegBv, '250.00');
    assert.equal(res.otherLegsBv, '350.00');
    assert.equal(res.slabs.length, 15);
    assert.equal(res.slabs[0]?.eligibleNow, true);
  });

  it('5. AdminIncomeReportsController supports platform-wide queries when userId is omitted', async () => {
    const capturedWheres: unknown[] = [];
    const prisma = {
      incomeLedger: {
        findMany: async (args: { where: unknown }) => {
          capturedWheres.push(args.where);
          return [];
        },
      },
    };
    const service = new IncomeReportsService(prisma as never);
    const adminCtrl = new AdminIncomeReportsController(service);
    const memberCtrl = new IncomeReportsController(service);

    await adminCtrl.getSummary(undefined, 'daily');
    await memberCtrl.getSummary({
      user: { userId: 'u-9', username: 'z', role: 'MEMBER' },
    });

    assert.deepEqual(capturedWheres[0], { entryStatus: 'CREDITED' });
    assert.deepEqual(capturedWheres[1], { memberId: 'u-9', entryStatus: 'CREDITED' });
  });

  it('6. AdminController enforces SUPER_ADMIN role and CasinoIntegrationController enforces safety gate', async () => {
    const guard = new RolesGuard(new Reflector());
    const memberCtx = {
      getHandler: () => AdminController.prototype.getOverview,
      getClass: () => AdminController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { userId: 'u-1', role: 'MEMBER' } }),
      }),
    };
    assert.throws(() => guard.canActivate(memberCtx as never), ForbiddenException);

    const adminPrisma = {
      user: { count: async () => 5, findMany: async () => [] },
      wallet: { aggregate: async () => ({ _sum: { mainUsdtBalance: '100', totalDeposited: '200', totalWithdrawn: '50' } }) },
      memberPackage: { count: async () => 3, aggregate: async () => ({ _sum: { amountUsdt: '300' } }) },
      depositRequest: { count: async () => 1 },
      withdrawalRequest: { count: async () => 2 },
    };
    const adminCtrl = new AdminController(
      new AdminService(adminPrisma as never, {} as never, {} as never),
    );
    const overview = await adminCtrl.getOverview();
    assert.equal(overview.stats.totalUsers, 5);
    assert.equal(overview.stats.pendingWithdrawalsCount, 2);

    const casinoPrisma = {
      casinoSession: { findMany: async () => [] },
      casinoTransaction: { findMany: async () => [] },
    };
    const casinoCtrl = new CasinoIntegrationController(
      new CasinoIntegrationService(casinoPrisma as never),
    );
    // Deterministic safety-gate assertion regardless of job-level env
    // (CI sandbox sets REAL_MONEY_OPERATIONS_ENABLED=true for PG suites).
    const prevRealMoney = process.env.REAL_MONEY_OPERATIONS_ENABLED;
    process.env.REAL_MONEY_OPERATIONS_ENABLED = 'false';
    try {
      const casinoRes = await casinoCtrl.getStatus({
        user: { userId: 'u-1', username: 'alice', role: 'MEMBER' },
      });
      assert.equal(casinoRes.realMoneyEnabled, false);
      assert.equal(casinoRes.integrationStatus, 'PENDING_PROVIDER_CONFIG');
    } finally {
      if (prevRealMoney === undefined) delete process.env.REAL_MONEY_OPERATIONS_ENABLED;
      else process.env.REAL_MONEY_OPERATIONS_ENABLED = prevRealMoney;
    }
  });
  it('AdminService.getMemberIncomeDetail returns directs with investment and packages with ROI earned', async () => {
    const prisma = {
      incomeLedger: {
        groupBy: async () => [
          { incomeType: 'PERSONAL_ROI', _sum: { incomeAmount: { toString: () => '12.5000' } } },
          { incomeType: 'DIFFERENTIAL_INCOME', _sum: { incomeAmount: { toString: () => '2.5000' } } },
        ],
      },
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'm1'
            ? {
                id: 'm1',
                username: 'alice',
                referralCode: 'ALICE01',
                email: 'alice@x.local',
                bep20WalletAddress: '0x' + 'ef'.repeat(20),
                isActive: true,
                isWorking: true,
                combinedInvestmentUsdt: '100.0000',
                differentialRankId: 1,
                createdAt: new Date('2026-01-01T00:00:00Z'),
                sponsor: { id: 's1', username: 'sponsor1', referralCode: 'SPON01', bep20WalletAddress: null },
                wallet: {
                  mainUsdtBalance: '40.0000',
                  personalRoiWallet: '10.0000',
                  directLevelWallet: '1.0000',
                  differentialWallet: '2.5000',
                  sameRankExtraWallet: '0.0000',
                  rewardPoolWallet: '0.0000',
                  totalDeposited: '100.0000',
                  totalWithdrawn: '5.0000',
                },
              }
            : null,
        findMany: async () => [
          {
            id: 'd1',
            username: 'bob',
            email: 'b@x.c',
            referralCode: 'BOB01',
            isActive: true,
            isWorking: true,
            combinedInvestmentUsdt: '500.0000',
            createdAt: new Date('2026-01-01T00:00:00Z'),
            wallet: { mainUsdtBalance: '25.0000' },
            packages: [{ amountUsdt: '500.00' }],
          },
        ],
      },
      memberPackage: {
        findMany: async () => [
          {
            id: 'pkg1',
            plan: { name: 'Starter', amountUsdt: '100.00' },
            amountUsdt: '100.00',
            roiEarnedUsdt: '1.2300',
            totalEarnedUsdt: '2.3400',
            status: 'ACTIVE',
            capMultiplier: '3.00',
            maxCapUsdt: '300.0000',
            activatedAt: new Date('2026-01-02T00:00:00Z'),
            nextSpinAt: new Date('2026-01-03T00:00:00Z'),
          },
        ],
      },
    };
    const svc = new AdminService(prisma as never, {} as never, {} as never);
    const res = await svc.getMemberIncomeDetail('m1');
    assert.equal(res.username, 'alice');
    assert.equal(res.directs.length, 1);
    assert.equal(res.directs[0].referralCode, 'BOB01');
    assert.equal(res.directs[0].activePackageUsdt, '500.0000');
    assert.equal(res.directs[0].mainUsdtBalance, '25.0000');
    assert.equal(res.packages.length, 1);
    assert.equal(res.packages[0].planName, 'Starter');
    assert.equal(res.packages[0].roiEarnedUsdt, '1.2300');
    assert.equal(res.profile?.sponsor?.username, 'sponsor1');
    assert.equal(res.wallets.mainUsdtBalance, '40.0000');
    assert.equal(res.wallets.totalDeposited, '100.0000');
    assert.equal(res.incomeByType.length, 2);
    assert.equal(res.totalIncomeUsdt, '15.0000');
    await assert.rejects(() => svc.getMemberIncomeDetail('missing'), /not found/i);
  });

});
