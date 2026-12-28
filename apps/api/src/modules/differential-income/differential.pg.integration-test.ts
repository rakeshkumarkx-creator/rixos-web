import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { DailySpinService } from '../daily-spin/daily-spin.service';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import { CappingService } from '../packages/capping.service';
import { PackagesService } from '../packages/packages.service';
import { RankQualificationService } from '../packages/rank-qualification.service';
import { assertSafeTestEnvironment } from '../packages/pg-test-safety';
import { DirectIncomeService } from '../direct-income/direct-income.service';
import { ExcellenceAwardService } from '../excellence-award/excellence-award.service';
import { GenerationIncomeService } from '../generation-income/generation-income.service';
import { DifferentialIncomeService } from './differential-income.service';
import { SameRankExtraService } from '../same-rank-extra/same-rank-extra.service';

assertSafeTestEnvironment();

describe('Stage 2C-3 Differential Income (Real PostgreSQL 16 Integration)', () => {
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
  const differentialService = new DifferentialIncomeService(prisma as never, capping);
  const sameRankService = new SameRankExtraService(prisma as never, capping);
  const dailySpinService = new DailySpinService(
    prisma as never,
    capping,
    differentialService,
    sameRankService,
    new GenerationIncomeService(prisma as never, capping),
  );

  const runTag = `pgdiff-${Date.now()}`;
  const userIds: string[] = [];
  let plan2500Id = '';
  let plan625Id = '';
  let plan500Id = '';

  async function makeUser(label: string, sponsorId: string | null, balance: string) {
    const user = await prisma.user.create({
      data: {
        username: `${label}_${runTag}`,
        email: `${label}_${runTag}@rixos.test`,
        passwordHash: 'hash',
        referralCode: `REF_${label}_${runTag}`.toUpperCase().slice(0, 32),
        sponsorId,
      },
    });
    userIds.push(user.id);
    await prisma.wallet.create({
      data: { userId: user.id, mainUsdtBalance: balance, totalDeposited: balance },
    });
    return user;
  }

  before(async () => {
    await prisma.$connect();
    const [p2500, p625, p500] = await Promise.all([
      prisma.packagePlan.create({
        data: { name: `P2500_${runTag}`, amountUsdt: '2500.00', bvValue: '2500.00', excellenceAward: '0.00' },
      }),
      prisma.packagePlan.create({
        data: { name: `P625_${runTag}`, amountUsdt: '625.00', bvValue: '625.00', excellenceAward: '0.00' },
      }),
      prisma.packagePlan.create({
        data: { name: `P500_${runTag}`, amountUsdt: '500.00', bvValue: '500.00', excellenceAward: '0.00' },
      }),
    ]);
    plan2500Id = p2500.id;
    plan625Id = p625.id;
    plan500Id = p500.id;
  });

  after(async () => {
    await prisma.incomeLedger.deleteMany({ where: { memberId: { in: userIds } } });
    await prisma.spinCycle.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.legBusinessUsdtLedger.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.teamBvLedger.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.memberPackage.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.doubleEntryBatch.deleteMany({
      where: {
        OR: [
          { idempotencyKey: { contains: runTag } },
          { referenceId: { in: [plan2500Id, plan625Id, plan500Id] } },
        ],
      },
    });
    await prisma.wallet.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.packagePlan.deleteMany({
      where: { id: { in: [plan2500Id, plan625Id, plan500Id] } },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('1. assigns Rank 1 from cumulative leg business (first $2500 / second $625)', async () => {
    const sponsor = await makeUser('sponsor', null, '0.0000');
    const directA = await makeUser('directA', sponsor.id, '10000.0000');
    const directB = await makeUser('directB', sponsor.id, '10000.0000');

    await packagesService.activatePackage({
      userId: directA.id,
      planId: plan2500Id,
      idempotencyKey: `${runTag}:a2500`,
      actorId: directA.id,
    });
    await packagesService.activatePackage({
      userId: directB.id,
      planId: plan625Id,
      idempotencyKey: `${runTag}:b625`,
      actorId: directB.id,
    });

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: sponsor.id } });
    assert.equal(updated.differentialRankId, 1);
    const legRows = await prisma.legBusinessUsdtLedger.findMany({ where: { userId: sponsor.id } });
    assert.ok(legRows.length >= 2);
  });

  it('2. blocked differential persists on PG16 and differential credits the intermediate', async () => {
    // Chain: Top(R2,10%) -> Mid(R4,20%) -> Down(R6,30%)
    const top = await makeUser('top', null, '10000.0000');
    const mid = await makeUser('mid', top.id, '10000.0000');
    const down = await makeUser('down', mid.id, '10000.0000');
    await prisma.user.updateMany({
      where: { id: { in: [top.id, mid.id, down.id] } },
      data: {},
    });
    await prisma.user.update({ where: { id: top.id }, data: { differentialRankId: 2 } });
    await prisma.user.update({ where: { id: mid.id }, data: { differentialRankId: 4 } });
    await prisma.user.update({ where: { id: down.id }, data: { differentialRankId: 6 } });

    await packagesService.activatePackage({
      userId: down.id,
      planId: plan2500Id,
      idempotencyKey: `${runTag}:down-pkg`,
      actorId: down.id,
    });
    // Give Mid/Top their own packages so cap headroom exists.
    await packagesService.activatePackage({
      userId: mid.id,
      planId: plan500Id,
      idempotencyKey: `${runTag}:mid-pkg`,
      actorId: mid.id,
    });
    await packagesService.activatePackage({
      userId: top.id,
      planId: plan500Id,
      idempotencyKey: `${runTag}:top-pkg`,
      actorId: top.id,
    });
    // Restore intended ranks (activation recompute is monotonic and must not lower them).
    await prisma.user.update({ where: { id: top.id }, data: { differentialRankId: 2 } });
    await prisma.user.update({ where: { id: mid.id }, data: { differentialRankId: 4 } });
    await prisma.user.update({ where: { id: down.id }, data: { differentialRankId: 6 } });

    await prisma.memberPackage.updateMany({
      where: { userId: down.id, status: 'ACTIVE' },
      data: { nextSpinAt: new Date(Date.now() - 1000) },
    });
    await dailySpinService.performDailySpin({
      userId: down.id,
      roiDate: '2026-12-17',
      actorId: down.id,
      spinBpsOverride: 50, // 0.50% of $2500 = $12.5000 credited ROI base
    });

    const midWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: mid.id } });
    // Mid differential = 12.5000 * (30% - 20%) = 1.2500
    assert.equal(midWallet.differentialWallet.toString(), '1.25');

    const blockedRows = await prisma.incomeLedger.findMany({
      where: { memberId: top.id, incomeType: 'DIFFERENTIAL_INCOME', entryStatus: 'BLOCKED' },
    });
    assert.equal(blockedRows.length, 1);
    // Blocked amount = 12.5000 * (30% - 10%) = 2.5000 recorded without any batch.
    assert.equal(blockedRows[0].incomeAmount.toString(), '2.5');
    assert.equal(blockedRows[0].doubleEntryBatchId, null);

    const topWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: top.id } });
    assert.equal(topWallet.blockedDifferential.toString(), '2.5');
    assert.equal(topWallet.differentialWallet.toString(), '0');
  });

  it('3. Same Rank Extra credits 20% of direct downline credited daily ROI', async () => {
    const sponsor = await makeUser('srSponsor', null, '10000.0000');
    const direct = await makeUser('srDirect', sponsor.id, '10000.0000');
    await prisma.user.update({ where: { id: sponsor.id }, data: { differentialRankId: 1 } });
    await prisma.user.update({ where: { id: direct.id }, data: { differentialRankId: 1 } });

    await packagesService.activatePackage({
      userId: direct.id,
      planId: plan2500Id,
      idempotencyKey: `${runTag}:sr-direct-pkg`,
      actorId: direct.id,
    });
    await packagesService.activatePackage({
      userId: sponsor.id,
      planId: plan500Id,
      idempotencyKey: `${runTag}:sr-sponsor-pkg`,
      actorId: sponsor.id,
    });
    await prisma.user.update({ where: { id: sponsor.id }, data: { differentialRankId: 1 } });
    await prisma.user.update({ where: { id: direct.id }, data: { differentialRankId: 1 } });

    await prisma.memberPackage.updateMany({
      where: { userId: direct.id, status: 'ACTIVE' },
      data: { nextSpinAt: new Date(Date.now() - 1000) },
    });
    await dailySpinService.performDailySpin({
      userId: direct.id,
      roiDate: '2026-12-17',
      actorId: direct.id,
      spinBpsOverride: 50, // credited ROI $12.5000
    });

    const sponsorWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: sponsor.id } });
    // Same-rank extra = 20% * 12.5000 = 2.5000; differential = (5%-5%) = 0.
    assert.equal(sponsorWallet.sameRankExtraWallet.toString(), '2.5');
    assert.equal(sponsorWallet.differentialWallet.toString(), '0');
  });
});
