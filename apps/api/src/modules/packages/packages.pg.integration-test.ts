import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import { DailySpinService } from '../daily-spin/daily-spin.service';
import { DifferentialIncomeService } from '../differential-income/differential-income.service';
import { DirectIncomeService } from '../direct-income/direct-income.service';
import { ExcellenceAwardService } from '../excellence-award/excellence-award.service';
import { GenerationIncomeService } from '../generation-income/generation-income.service';
import { SameRankExtraService } from '../same-rank-extra/same-rank-extra.service';
import { CappingService } from './capping.service';
import { PackagesService } from './packages.service';
import { RankQualificationService } from './rank-qualification.service';
import { assertSafeTestEnvironment } from './pg-test-safety';

assertSafeTestEnvironment();

describe(
  'Stage 2C-2 Multiple Packages, Upgrade, Daily ROI & Combined Capping (Real PostgreSQL 16 Integration)',
  () => {
    const prisma = new PrismaClient();
    const doubleEntry = new DoubleEntryService(prisma as never);
    const capping = new CappingService(prisma as never, doubleEntry);
    const packagesService = new PackagesService(
      prisma as never,
      doubleEntry,
      capping,
      new RankQualificationService(prisma as never),
      new DirectIncomeService(prisma as never, capping),
      new ExcellenceAwardService(prisma as never, capping),
    );
    const dailySpinService = new DailySpinService(
      prisma as never,
      capping,
      new DifferentialIncomeService(prisma as never, capping),
      new SameRankExtraService(prisma as never, capping),
      new GenerationIncomeService(prisma as never, capping),
    );

    const runTag = `pg2c2-${Date.now()}`;
    let sponsorId = '';
    let memberId = '';
    let autoUserId = '';
    let plan100Id = '';
    let plan500Id = '';
    let plan1000Id = '';

    before(async () => {
      await prisma.$connect();

      const sponsor = await prisma.user.create({
        data: {
          username: `sponsor_${runTag}`,
          email: `sponsor_${runTag}@rixos.test`,
          passwordHash: 'hash',
          referralCode: `REF_SP_${runTag}`,
        },
      });
      sponsorId = sponsor.id;

      const member = await prisma.user.create({
        data: {
          username: `member_${runTag}`,
          email: `member_${runTag}@rixos.test`,
          passwordHash: 'hash',
          referralCode: `REF_MB_${runTag}`,
          sponsorId,
        },
      });
      memberId = member.id;

      const autoUser = await prisma.user.create({
        data: {
          username: `auto_${runTag}`,
          email: `auto_${runTag}@rixos.test`,
          passwordHash: 'hash',
          referralCode: `REF_AU_${runTag}`,
        },
      });
      autoUserId = autoUser.id;

      await prisma.wallet.createMany({
        data: [
          {
            userId: memberId,
            mainUsdtBalance: '5000.0000',
            totalDeposited: '5000.0000',
          },
          {
            userId: autoUserId,
            mainUsdtBalance: '2000.0000',
            totalDeposited: '2000.0000',
          },
        ],
      });

      const [p100, p500, p1000] = await Promise.all([
        prisma.packagePlan.create({
          data: {
            name: `Starter_${runTag}`,
            amountUsdt: '100.00',
            bvValue: '100.00',
            excellenceAward: '25.00',
          },
        }),
        prisma.packagePlan.create({
          data: {
            name: `Bronze_${runTag}`,
            amountUsdt: '500.00',
            bvValue: '500.00',
            excellenceAward: '100.00',
          },
        }),
        prisma.packagePlan.create({
          data: {
            name: `Silver_${runTag}`,
            amountUsdt: '1000.00',
            bvValue: '1000.00',
            excellenceAward: '200.00',
          },
        }),
      ]);
      plan100Id = p100.id;
      plan500Id = p500.id;
      plan1000Id = p1000.id;
    });

    after(async () => {
      const userIds = [memberId, sponsorId, autoUserId].filter(Boolean);
      const planIds = [plan100Id, plan500Id, plan1000Id].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.incomeLedger.deleteMany({ where: { memberId: { in: userIds } } });
        await prisma.spinCycle.deleteMany({ where: { userId: { in: userIds } } });
        // Delete package-referencing ledgers BEFORE packages (FK restrict):
        // BV allocations -> claims -> BV/leg ledgers -> excellence pairs.
        await prisma.teamRewardBvAllocation.deleteMany({
          where: { claim: { userId: { in: userIds } } },
        });
        await prisma.teamRewardClaim.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.teamBvLedger.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.legBusinessUsdtLedger.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.excellencePairMatch.deleteMany({ where: { sponsorId: { in: userIds } } });
        await prisma.memberPackage.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      }
      await prisma.doubleEntryBatch.deleteMany({
        where: {
          OR: [
            { idempotencyKey: { contains: runTag } },
            ...(planIds.length > 0 ? [{ referenceId: { in: planIds } }] : []),
          ],
        },
      });
      if (userIds.length > 0) {
        await prisma.wallet.deleteMany({ where: { userId: { in: userIds } } });
      }
      if (planIds.length > 0) {
        await prisma.packagePlan.deleteMany({
          where: { id: { in: planIds } },
        });
      }
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma.$disconnect();
    });

    it('1. handles concurrent package activations cleanly without corrupting Combined Investment or Direct Count', async () => {
      const [r1, r2] = await Promise.all([
        packagesService.activatePackage({
          userId: memberId,
          planId: plan100Id,
          idempotencyKey: `${runTag}:conc-pkg1`,
          actorId: memberId,
        }),
        packagesService.activatePackage({
          userId: memberId,
          planId: plan500Id,
          idempotencyKey: `${runTag}:conc-pkg2`,
          actorId: memberId,
        }),
      ]);

      assert.equal(r1.deduplicated, false);
      assert.equal(r2.deduplicated, false);

      const user = await prisma.user.findUniqueOrThrow({ where: { id: memberId } });
      assert.equal(user.combinedInvestmentUsdt.toFixed(4), '600.0000');

      const sponsor = await prisma.user.findUniqueOrThrow({ where: { id: sponsorId } });
      assert.equal(sponsor.activeDirectCount, 1);
      assert.equal(sponsor.isWorking, true);
    });

    it('2. performs Total Package Upgrade ($100 -> $500) + prevents concurrent duplicate upgrades + maintains ROI base', async () => {
      const pkg100 = await prisma.memberPackage.findFirstOrThrow({
        where: { userId: memberId, planId: plan100Id, status: 'ACTIVE' },
      });

      const [u1, u2] = await Promise.allSettled([
        packagesService.upgradePackage({
          userId: memberId,
          existingPackageId: pkg100.id,
          targetPlanId: plan500Id,
          idempotencyKey: `${runTag}:upg-1`,
          actorId: memberId,
        }),
        packagesService.upgradePackage({
          userId: memberId,
          existingPackageId: pkg100.id,
          targetPlanId: plan500Id,
          idempotencyKey: `${runTag}:upg-2`,
          actorId: memberId,
        }),
      ]);

      const fulfilled = [u1, u2].filter((r) => r.status === 'fulfilled');
      assert.equal(fulfilled.length, 1);

      // Combined Investment was $600 ($100 + $500), upgraded $100 -> $500 (+$400) => $1000
      const user = await prisma.user.findUniqueOrThrow({ where: { id: memberId } });
      assert.equal(user.combinedInvestmentUsdt.toFixed(4), '1000.0000');

      // Sponsor Direct Count still 1
      const sponsor = await prisma.user.findUniqueOrThrow({ where: { id: sponsorId } });
      assert.equal(sponsor.activeDirectCount, 1);
    });

    it('3. enforces 1 Daily Spin per day on Total Qualifying Investment ($1000) and Auto 0.50% ROI excludes spun member', async () => {
      await packagesService.activatePackage({
        userId: autoUserId,
        planId: plan1000Id,
        idempotencyKey: `${runTag}:auto-pkg`,
        actorId: autoUserId,
      });

      // Make memberId's package due (nextSpinAt in the past) for spin eligibility tests.
      await prisma.memberPackage.updateMany({
        where: { userId: memberId, status: 'ACTIVE' },
        data: { nextSpinAt: new Date(Date.now() - 1000) },
      });

      // Concurrent spin attempts for memberId on the same roiDate -> exactly 1 succeeds
      const [s1, s2] = await Promise.allSettled([
        dailySpinService.performDailySpin({
          userId: memberId,
          roiDate: '2026-12-17',
          actorId: memberId,
          spinBpsOverride: 60, // 0.60% on $1000 = $6.0000
        }),
        dailySpinService.performDailySpin({
          userId: memberId,
          roiDate: '2026-12-17',
          actorId: memberId,
          spinBpsOverride: 70,
        }),
      ]);

      const spinSuccess = [s1, s2].filter((r) => r.status === 'fulfilled');
      assert.equal(spinSuccess.length, 1);

      await prisma.memberPackage.updateMany({
        where: { userId: autoUserId, status: 'ACTIVE' },
        data: { nextSpinAt: new Date(Date.now() - 1000) },
      });

      // Auto ROI batch for 2026-12-17: memberId already spun, autoUserId gets 0.50% of $1000 = $5.0000
      const batch = await dailySpinService.runAutoDailyRoiBatch({
        roiDate: '2026-12-17',
        actorId: sponsorId,
      });
      assert.ok(batch.creditedCount >= 1);

      const autoWallet = await prisma.wallet.findUniqueOrThrow({
        where: { userId: autoUserId },
      });
      assert.equal(autoWallet.personalRoiWallet.toFixed(4), '5.0000');
    });

    it('4. preserves historical consumption on Non-Working -> Working 5X transition and serializes concurrent cap credits', async () => {
      // autoUser has $1000 investment, $5 ROI already credited (Non-Working 3X = $3000)
      await capping.applyIncomeWithCap({
        userId: autoUserId,
        incomeType: 'DIRECT_REFERRAL',
        targetWalletField: 'directLevelWallet',
        requestedAmountUsdt: '200.0000',
        lockKey: `${runTag}:dir-auto`,
        actorId: autoUserId,
      });

      await prisma.user.update({
        where: { id: autoUserId },
        data: { isWorking: true, activeDirectCount: 1 },
      });

      const summary = await capping.getMemberCapSummary(autoUserId);
      assert.equal(summary.maxCapUsdt, '5000.0000');
      assert.equal(summary.totalConsumedForCapUsdt, '205.0000');
      assert.equal(summary.remainingCapUsdt, '4795.0000');

      const [c1, c2] = await Promise.all([
        capping.applyIncomeWithCap({
          userId: autoUserId,
          incomeType: 'PERSONAL_ROI',
          targetWalletField: 'personalRoiWallet',
          requestedAmountUsdt: '3000.0000',
          lockKey: `${runTag}:conc-cap-1`,
          actorId: autoUserId,
        }),
        capping.applyIncomeWithCap({
          userId: autoUserId,
          incomeType: 'GENERATION_LEVEL',
          targetWalletField: 'directLevelWallet',
          requestedAmountUsdt: '3000.0000',
          lockKey: `${runTag}:conc-cap-2`,
          actorId: autoUserId,
        }),
      ]);

      const creditedTotal = Number(c1.creditedUsdt) + Number(c2.creditedUsdt);
      assert.equal(creditedTotal, 4795);

      const overflowRows = await prisma.incomeLedger.count({
        where: { memberId: autoUserId, incomeType: 'CAPPED_OVERFLOW' },
      });
      assert.ok(overflowRows >= 1);
    });
  },
);
