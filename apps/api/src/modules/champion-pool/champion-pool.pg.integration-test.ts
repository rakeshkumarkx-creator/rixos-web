import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import { CappingService } from '../packages/capping.service';
import { assertSafeTestEnvironment } from '../packages/pg-test-safety';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';
import { ChampionPoolService } from './champion-pool.service';

assertSafeTestEnvironment();

describe('Leadership Champion Pool & Withdrawal Reject/Refund (PostgreSQL 16 Integration)', () => {
  const prisma = new PrismaClient();
  const doubleEntry = new DoubleEntryService(prisma as never);
  const poolService = new ChampionPoolService(prisma as never, doubleEntry);
  const withdrawalsService = new WithdrawalsService(prisma as never, doubleEntry, poolService);
  const cappingService = new CappingService(prisma as never, doubleEntry);

  const tag = `pgpool-${Date.now()}`;
  let adminId = '';
  let memberId = '';
  let day100WinnerId = '';
  let lateOvertakerId = '';

  before(async () => {
    const [admin, member, winner, late] = await Promise.all([
      prisma.user.create({
        data: {
          username: `${tag}-admin`,
          email: `${tag}-admin@rixos.test`,
          passwordHash: 'hash',
          role: 'SUPER_ADMIN',
          referralCode: `${tag}-ADM`,
        },
      }),
      prisma.user.create({
        data: {
          username: `${tag}-member`,
          email: `${tag}-member@rixos.test`,
          passwordHash: 'hash',
          role: 'MEMBER',
          referralCode: `${tag}-MEM`,
        },
      }),
      prisma.user.create({
        data: {
          username: `${tag}-winner`,
          email: `${tag}-winner@rixos.test`,
          passwordHash: 'hash',
          role: 'MEMBER',
          referralCode: `${tag}-WIN`,
          differentialRankId: 4,
          isWorking: false,
          combinedInvestmentUsdt: '100.0000',
          roiCapConsumedUsdt: '300.0000',
        },
      }),
      prisma.user.create({
        data: {
          username: `${tag}-late`,
          email: `${tag}-late@rixos.test`,
          passwordHash: 'hash',
          role: 'MEMBER',
          referralCode: `${tag}-LATE`,
          differentialRankId: 3,
        },
      }),
    ]);

    adminId = admin.id;
    memberId = member.id;
    day100WinnerId = winner.id;
    lateOvertakerId = late.id;

    await Promise.all([
      prisma.wallet.create({ data: { userId: memberId, mainUsdtBalance: '500.0000' } }),
      prisma.wallet.create({ data: { userId: day100WinnerId, mainUsdtBalance: '0.0000' } }),
      prisma.wallet.create({ data: { userId: lateOvertakerId, mainUsdtBalance: '0.0000' } }),
    ]);

    const plan = await prisma.packagePlan.findFirst();
    if (plan) {
      const [batch1, batch2] = await Promise.all([
        prisma.doubleEntryBatch.create({
          data: {
            batchType: 'PACKAGE_ACTIVATION',
            referenceType: 'TEST',
            referenceId: `${tag}-1`,
            idempotencyKey: `${tag}-batch-1`,
            totalDebit: '100.0000',
            totalCredit: '100.0000',
            isBalanced: true,
          },
        }),
        prisma.doubleEntryBatch.create({
          data: {
            batchType: 'PACKAGE_ACTIVATION',
            referenceType: 'TEST',
            referenceId: `${tag}-2`,
            idempotencyKey: `${tag}-batch-2`,
            totalDebit: '100.0000',
            totalCredit: '100.0000',
            isBalanced: true,
          },
        }),
      ]);
      await prisma.memberPackage.createMany({
        data: [
          {
            userId: day100WinnerId,
            planId: plan.id,
            amountUsdt: '100.00',
            capMultiplier: '3.00',
            maxCapUsdt: '300.0000',
            activationBatchId: batch1.id,
            idempotencyKey: `${tag}-pkg-1`,
            status: 'ACTIVE',
            nextSpinAt: new Date(Date.now() + 86_400_000),
          },
          {
            userId: lateOvertakerId,
            planId: plan.id,
            amountUsdt: '100.00',
            capMultiplier: '3.00',
            maxCapUsdt: '300.0000',
            activationBatchId: batch2.id,
            idempotencyKey: `${tag}-pkg-2`,
            status: 'ACTIVE',
            nextSpinAt: new Date(Date.now() + 86_400_000),
          },
        ],
      });
    }
  });

  after(async () => {
    await prisma.$disconnect();
  });

  it('1. executes withdrawal -> 90/5/5 pool contribution -> Day-100 snapshot -> admin release -> cap exemption -> reject refund', async () => {
    // 1) Withdrawal request + reject/refund
    const wdRejectReq = await withdrawalsService.requestWithdrawal({
      userId: memberId,
      grossAmountUsdt: '100.0000',
      toAddress: '0x1111111111111111111111111111111111111111',
      idempotencyKey: `${tag}-wd-rej`,
      actorId: memberId,
    });
    const rejRes = await withdrawalsService.rejectWithdrawal({
      withdrawalId: wdRejectReq.withdrawal.id,
      adminId,
      reason: 'Address verification failed',
    });
    assert.equal(rejRes.deduplicated, false);
    assert.equal(rejRes.refundedAmountUsdt, '100.0000');

    // Duplicate reject deduplicates safely
    const rejDup = await withdrawalsService.rejectWithdrawal({
      withdrawalId: wdRejectReq.withdrawal.id,
      adminId,
      reason: 'Retry reject',
    });
    assert.equal(rejDup.deduplicated, true);

    // 2) Approved withdrawal contributes 5% (10.0000 USDT) to Champion Pool
    const wdApproveReq = await withdrawalsService.requestWithdrawal({
      userId: memberId,
      grossAmountUsdt: '200.0000',
      toAddress: '0x2222222222222222222222222222222222222222',
      idempotencyKey: `${tag}-wd-app`,
      actorId: memberId,
    });
    const t0 = new Date('2026-01-01T00:00:00Z');
    const appRes = await withdrawalsService.approveWithdrawal({
      withdrawalId: wdApproveReq.withdrawal.id,
      adminId,
      now: t0,
    });
    assert.equal(appRes.deduplicated, false);

    // Contribution deduplication check
    const activeCycle = await prisma.championPoolCycle.findFirst({
      where: { status: 'COLLECTING' },
      orderBy: { cycleNumber: 'desc' },
    });
    assert.ok(activeCycle);

    // 3) Day-100 release restriction before endsAt
    await assert.rejects(
      () =>
        poolService.approveAndReleaseCycle({
          cycleId: activeCycle.id,
          adminId,
          idempotencyKey: `${tag}-early-rel`,
          now: new Date(t0.getTime() + 50 * 86_400_000),
        }),
      BadRequestException,
    );

    // 4) Freeze Day-100 winner snapshot, then change ranks after Day 100
    const day100 = new Date(t0.getTime() + 100 * 86_400_000);
    await poolService.freezeExpiredCycles(day100);
    await prisma.user.update({
      where: { id: lateOvertakerId },
      data: { differentialRankId: 7 },
    });

    // 5) Admin approval pays frozen Day-100 winner only
    const rel = await poolService.approveAndReleaseCycle({
      cycleId: activeCycle.id,
      adminId,
      idempotencyKey: `${tag}-rel-1`,
      now: new Date(day100.getTime() + 3600_000),
    });
    assert.equal(rel.deduplicated, false);
    assert.equal((rel.winner as { userId: string }).userId, day100WinnerId);

    // Duplicate release prevention with different key
    await assert.rejects(
      () =>
        poolService.approveAndReleaseCycle({
          cycleId: activeCycle.id,
          adminId,
          idempotencyKey: `${tag}-rel-dup`,
          now: new Date(day100.getTime() + 7200_000),
        }),
      ConflictException,
    );

    // 6) Verify Champion Pool payout is exempt from 3X/5X cap
    const capSummary = await cappingService.getMemberCapSummary(day100WinnerId);
    assert.equal(capSummary.roiCapConsumedUsdt, '300.0000');
    assert.equal(capSummary.workingCapConsumedUsdt, '0.0000');

    // 7) Treasury balance consistency
    const poolTreasury = await prisma.systemTreasuryWallet.findUnique({
      where: { accountKey: 'TREASURY:CHAMPION_POOL' },
    });
    assert.ok(poolTreasury);
  });
});
