import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import { DirectIncomeService } from '../direct-income/direct-income.service';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { ExcellenceAwardService } from '../excellence-award/excellence-award.service';
import { CappingService, parseNonNegativeUsdt4 } from './capping.service';
import { RankQualificationService } from './rank-qualification.service';
import { runSerializableWithRetry } from './serializable-retry.helper';

export interface ActivatePackageInput {
  userId: string;
  planId: string;
  idempotencyKey: string;
  actorId: string;
}

export interface UpgradePackageInput {
  userId: string;
  existingPackageId: string;
  targetPlanId: string;
  idempotencyKey: string;
  actorId: string;
}

@Injectable()
export class PackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doubleEntryService: DoubleEntryService,
    private readonly cappingService: CappingService,
    private readonly rankQualificationService: RankQualificationService,
    @Inject(forwardRef(() => DirectIncomeService))
    private readonly directIncomeService: DirectIncomeService,
    @Inject(forwardRef(() => ExcellenceAwardService))
    private readonly excellenceAwardService: ExcellenceAwardService,
  ) {}

  /**
   * Records cumulative leg business for every ancestor of the source member
   * (activation: full package amount; upgrade: only the additional amount),
   * populates Team BV ledgers, and recomputes each ancestor's rank
   * (monotonic — never downgrades). Runs inside the caller's transaction.
   */
  private async recordLegBusinessAndRanks(
    tx: Prisma.TransactionClient,
    params: { sourceUserId: string; sourcePackageId: string; amountUsdt2dp: string; actorId: string },
  ): Promise<void> {
    const legClient = tx as unknown as {
      legBusinessUsdtLedger?: { create: (args: unknown) => Promise<unknown> };
      teamBvLedger?: { create: (args: unknown) => Promise<unknown> };
    };
    if (
      typeof legClient.legBusinessUsdtLedger?.create !== 'function' ||
      typeof legClient.teamBvLedger?.create !== 'function'
    ) {
      // Fail loud: silently skipping leg/rank recording would corrupt
      // downstream Team BV and Differential qualification state.
      throw new Error(
        'LegBusinessUsdtLedger and TeamBvLedger delegates are required to record leg business.',
      );
    }

    let childId: string | null = params.sourceUserId;
    let ancestorId: string | null = null;
    const firstAncestor = await tx.user.findUnique({
      where: { id: params.sourceUserId },
      select: { sponsorId: true },
    });
    ancestorId = firstAncestor?.sponsorId ?? null;

    const visited = new Set<string>([params.sourceUserId]);
    while (ancestorId && !visited.has(ancestorId)) {
      visited.add(ancestorId);
      await legClient.legBusinessUsdtLedger.create({
        data: {
          userId: ancestorId,
          legRootDirectId: childId,
          sourceUserId: params.sourceUserId,
          sourcePackageId: params.sourcePackageId,
          businessAmountUsdt: params.amountUsdt2dp,
          idempotencyKey: `legbiz:${params.sourcePackageId}:${ancestorId}`,
        },
      });
      await legClient.teamBvLedger.create({
        data: {
          userId: ancestorId,
          legRootDirectId: childId,
          sourceUserId: params.sourceUserId,
          sourcePackageId: params.sourcePackageId,
          bvAmount: params.amountUsdt2dp,
          remainingFreshBv: params.amountUsdt2dp,
          idempotencyKey: `bv:${params.sourcePackageId}:${ancestorId}`,
        },
      });
      await this.rankQualificationService.recomputeRankForUser(ancestorId, tx, params.actorId);

      const ancestor = await tx.user.findUnique({
        where: { id: ancestorId },
        select: { sponsorId: true },
      });
      childId = ancestorId;
      ancestorId = ancestor?.sponsorId ?? null;
    }
  }

  async listActivePlans() {
    return this.prisma.packagePlan.findMany({
      where: { isActive: true },
      orderBy: { amountUsdt: 'asc' },
    });
  }

  async getMemberPackagesSummary(userId: string) {
    const [packages, capSummary] = await Promise.all([
      this.prisma.memberPackage.findMany({
        where: { userId },
        include: { plan: true },
        orderBy: { activatedAt: 'desc' },
      }),
      this.cappingService.getMemberCapSummary(userId),
    ]);

    return {
      capSummary,
      activePackageCount: packages.filter((p) => p.status === 'ACTIVE').length,
      packages,
    };
  }

  /**
   * Activates a new MemberPackage from Wallet.mainUsdtBalance.
   * Multiple simultaneous ACTIVE packages per member are allowed.
   * Sponsor Working qualification increments activeDirectCount at most once
   * per direct member (guarded by User.hasQualifiedSponsor).
   */
  async activatePackage(input: ActivatePackageInput) {
    assertRealMoneyEnabled();
    if (!input.userId?.trim() || !input.planId?.trim()) {
      throw new BadRequestException('userId and planId are required.');
    }
    if (!input.idempotencyKey?.trim()) {
      throw new BadRequestException('idempotencyKey is required.');
    }

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const existingPkg = await tx.memberPackage.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { plan: true },
      });
      if (existingPkg) {
        if (existingPkg.userId !== input.userId) {
          throw new BadRequestException(
            'idempotencyKey belongs to a different member.',
          );
        }
        const capSummary = await this.cappingService.getMemberCapSummary(
          input.userId,
          tx,
        );
        return {
          deduplicated: true,
          memberPackage: existingPkg,
          capSummary,
        };
      }

      // Row-lock User to serialize concurrent package activations for the same member.
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${input.userId} FOR UPDATE`;
      }

      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: {
          id: true,
          isActive: true,
          isWorking: true,
          hasQualifiedSponsor: true,
          sponsorId: true,
          combinedInvestmentUsdt: true,
        },
      });
      if (!user || !user.isActive) {
        throw new NotFoundException('Active member not found.');
      }

      const plan = await tx.packagePlan.findUnique({
        where: { id: input.planId },
      });
      if (!plan || !plan.isActive) {
        throw new NotFoundException('Active package plan not found.');
      }

      const amountScaled = parsePositiveUsdt4(plan.amountUsdt.toString());
      const amountStr4 = formatUsdt4(amountScaled);
      const amountStr2 = plan.amountUsdt.toFixed(2);

      const wallet = await tx.wallet.findUnique({
        where: { userId: input.userId },
      });
      const mainBalanceScaled = wallet
        ? parseNonNegativeUsdt4(wallet.mainUsdtBalance)
        : 0n;

      if (mainBalanceScaled < amountScaled) {
        throw new BadRequestException(
          `Insufficient mainUsdtBalance (${formatUsdt4(mainBalanceScaled)} < ${amountStr4}).`,
        );
      }

      const batchResult = await this.doubleEntryService.recordBatch(
        {
          batchType: 'PACKAGE_ACTIVATION',
          referenceType: 'PACKAGE_PLAN',
          referenceId: plan.id,
          idempotencyKey: `pkg:activate:${input.idempotencyKey}`,
          actorId: input.actorId,
          reason: `Activate ${plan.name} (${amountStr2} USDT) for member ${input.userId}`,
          entries: [
            {
              debitAccount: `WALLET:${input.userId}:MAIN_USDT`,
              amount: amountStr4,
            },
            {
              creditAccount: 'SYSTEM:PACKAGE_REVENUE',
              amount: amountStr4,
            },
          ],
        },
        tx,
      );

      await tx.wallet.update({
        where: { userId: input.userId },
        data: {
          mainUsdtBalance: { decrement: amountStr4 },
        },
      });

      const capMultiplierNum = user.isWorking ? 5n : 3n;
      const pkgMaxCapStr = formatUsdt4(amountScaled * capMultiplierNum);
      const nextSpinAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const memberPackage = await tx.memberPackage.create({
        data: {
          userId: input.userId,
          planId: plan.id,
          amountUsdt: amountStr2,
          capMultiplier: user.isWorking ? '5.00' : '3.00',
          maxCapUsdt: pkgMaxCapStr,
          nextSpinAt,
          activationBatchId: (batchResult.batch as { id: string }).id,
          idempotencyKey: input.idempotencyKey,
          status: 'ACTIVE',
        },
        include: { plan: true },
      });

      const newCombinedScaled =
        parseNonNegativeUsdt4(user.combinedInvestmentUsdt) + amountScaled;
      const shouldQualifySponsor = !user.hasQualifiedSponsor && Boolean(user.sponsorId);

      await tx.user.update({
        where: { id: input.userId },
        data: {
          combinedInvestmentUsdt: formatUsdt4(newCombinedScaled),
          ...(shouldQualifySponsor ? { hasQualifiedSponsor: true } : {}),
        },
      });

      if (shouldQualifySponsor && user.sponsorId) {
        const sponsor = await tx.user.update({
          where: { id: user.sponsorId },
          data: {
            activeDirectCount: { increment: 1 },
            isWorking: true,
          },
          select: {
            id: true,
            activeDirectCount: true,
            isWorking: true,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: input.actorId,
            action: 'SPONSOR_WORKING_QUALIFIED',
            targetType: 'User',
            targetId: sponsor.id,
            afterState: {
              qualifiedByDirectId: input.userId,
              activeDirectCount: sponsor.activeDirectCount,
              isWorking: sponsor.isWorking,
            },
            reason: `Direct member ${input.userId} qualified sponsor with package ${memberPackage.id}`,
          },
        });
      }

      await this.recordLegBusinessAndRanks(tx, {
        sourceUserId: input.userId,
        sourcePackageId: memberPackage.id,
        amountUsdt2dp: amountStr2,
        actorId: input.actorId,
      });

      await this.directIncomeService.creditDirectOnActivation(
        {
          memberPackageId: memberPackage.id,
          downlineUserId: input.userId,
          packageAmountUsdt: amountStr2,
          actorId: input.actorId,
        },
        tx,
      );

      await this.excellenceAwardService.evaluatePairMatchOnActivation(
        {
          triggeredPackageId: memberPackage.id,
          actorId: input.actorId,
        },
        tx,
      );

      const capSummary = await this.cappingService.getMemberCapSummary(
        input.userId,
        tx,
      );

      return {
        deduplicated: false,
        memberPackage,
        capSummary,
      };
    });
  }

  /**
   * Total Package Upgrade (e.g. $100 -> $500):
   * - Charges only the additional amount ($400) from Wallet.mainUsdtBalance
   * - Increases User.combinedInvestmentUsdt only by the additional amount ($400)
   * - Closes old package (status = UPGRADED), preserving its ROI & ledger history
   * - Creates new package linked to old package with FULL upgraded amount ($500) as ROI base
   * - Never increments sponsor activeDirectCount
   */
  async upgradePackage(input: UpgradePackageInput) {
    assertRealMoneyEnabled();
    if (
      !input.userId?.trim() ||
      !input.existingPackageId?.trim() ||
      !input.targetPlanId?.trim()
    ) {
      throw new BadRequestException(
        'userId, existingPackageId, and targetPlanId are required.',
      );
    }
    if (!input.idempotencyKey?.trim()) {
      throw new BadRequestException('idempotencyKey is required.');
    }

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const existingByKey = await tx.memberPackage.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { plan: true },
      });
      if (existingByKey) {
        if (existingByKey.userId !== input.userId) {
          throw new BadRequestException(
            'idempotencyKey belongs to a different member.',
          );
        }
        const capSummary = await this.cappingService.getMemberCapSummary(
          input.userId,
          tx,
        );
        return {
          deduplicated: true,
          upgradedPackage: existingByKey,
          additionalPaidUsdt: '0.0000',
          capSummary,
        };
      }

      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${input.userId} FOR UPDATE`;
      }

      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: {
          id: true,
          isActive: true,
          isWorking: true,
          combinedInvestmentUsdt: true,
        },
      });
      if (!user || !user.isActive) {
        throw new NotFoundException('Active member not found.');
      }

      const oldPkg = await tx.memberPackage.findUnique({
        where: { id: input.existingPackageId },
        include: { plan: true },
      });
      if (!oldPkg || oldPkg.userId !== input.userId) {
        throw new NotFoundException('Existing member package not found.');
      }
      if (oldPkg.status !== 'ACTIVE') {
        throw new BadRequestException(
          `Only ACTIVE packages can be upgraded (current status: ${oldPkg.status}).`,
        );
      }

      const targetPlan = await tx.packagePlan.findUnique({
        where: { id: input.targetPlanId },
      });
      if (!targetPlan || !targetPlan.isActive) {
        throw new NotFoundException('Target package plan not found.');
      }

      const oldAmountScaled = parsePositiveUsdt4(oldPkg.amountUsdt.toString());
      const targetAmountScaled = parsePositiveUsdt4(targetPlan.amountUsdt.toString());
      if (targetAmountScaled <= oldAmountScaled) {
        throw new BadRequestException(
          'Target upgrade plan must be strictly larger than the existing package.',
        );
      }

      const additionalScaled = targetAmountScaled - oldAmountScaled;
      const additionalStr4 = formatUsdt4(additionalScaled);
      const targetStr2 = targetPlan.amountUsdt.toFixed(2);

      const wallet = await tx.wallet.findUnique({
        where: { userId: input.userId },
      });
      const mainBalanceScaled = wallet
        ? parseNonNegativeUsdt4(wallet.mainUsdtBalance)
        : 0n;

      if (mainBalanceScaled < additionalScaled) {
        throw new BadRequestException(
          `Insufficient mainUsdtBalance for upgrade (${formatUsdt4(mainBalanceScaled)} < ${additionalStr4}).`,
        );
      }

      const batchResult = await this.doubleEntryService.recordBatch(
        {
          batchType: 'PACKAGE_UPGRADE',
          referenceType: 'MEMBER_PACKAGE',
          referenceId: oldPkg.id,
          idempotencyKey: `pkg:upgrade:${input.idempotencyKey}`,
          actorId: input.actorId,
          reason: `Upgrade package ${oldPkg.id} (${oldPkg.amountUsdt.toString()} -> ${targetStr2} USDT, additional ${additionalStr4})`,
          entries: [
            {
              debitAccount: `WALLET:${input.userId}:MAIN_USDT`,
              amount: additionalStr4,
            },
            {
              creditAccount: 'SYSTEM:PACKAGE_REVENUE',
              amount: additionalStr4,
            },
          ],
        },
        tx,
      );

      await tx.wallet.update({
        where: { userId: input.userId },
        data: {
          mainUsdtBalance: { decrement: additionalStr4 },
        },
      });

      const now = new Date();
      await tx.memberPackage.update({
        where: { id: oldPkg.id },
        data: {
          status: 'UPGRADED',
          expiredAt: now,
        },
      });

      const capMultiplierNum = user.isWorking ? 5n : 3n;
      const upgradedPackage = await tx.memberPackage.create({
        data: {
          userId: input.userId,
          planId: targetPlan.id,
          amountUsdt: targetStr2,
          capMultiplier: user.isWorking ? '5.00' : '3.00',
          maxCapUsdt: formatUsdt4(targetAmountScaled * capMultiplierNum),
          nextSpinAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          activationBatchId: (batchResult.batch as { id: string }).id,
          idempotencyKey: input.idempotencyKey,
          status: 'ACTIVE',
          upgradedFromPackageId: oldPkg.id,
        },
        include: { plan: true },
      });

      const newCombinedScaled =
        parseNonNegativeUsdt4(user.combinedInvestmentUsdt) + additionalScaled;

      await tx.user.update({
        where: { id: input.userId },
        data: {
          combinedInvestmentUsdt: formatUsdt4(newCombinedScaled),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: input.actorId,
          action: 'PACKAGE_UPGRADED',
          targetType: 'MemberPackage',
          targetId: upgradedPackage.id,
          beforeState: {
            oldPackageId: oldPkg.id,
            oldAmountUsdt: oldPkg.amountUsdt.toString(),
            oldCombinedInvestmentUsdt: user.combinedInvestmentUsdt.toString(),
          },
          afterState: {
            newPackageId: upgradedPackage.id,
            newAmountUsdt: targetStr2,
            additionalPaidUsdt: additionalStr4,
            newCombinedInvestmentUsdt: formatUsdt4(newCombinedScaled),
          },
          reason: `Total Package Upgrade from ${oldPkg.id} to ${targetPlan.name}`,
        },
      });

      await this.recordLegBusinessAndRanks(tx, {
        sourceUserId: input.userId,
        sourcePackageId: upgradedPackage.id,
        amountUsdt2dp: `${additionalScaled / 10_000n}.${((additionalScaled % 10_000n) / 100n).toString().padStart(2, '0')}`,
        actorId: input.actorId,
      });

      const capSummary = await this.cappingService.getMemberCapSummary(
        input.userId,
        tx,
      );

      return {
        deduplicated: false,
        previousPackageId: oldPkg.id,
        upgradedPackage,
        additionalPaidUsdt: additionalStr4,
        capSummary,
      };
    });
  }
}
