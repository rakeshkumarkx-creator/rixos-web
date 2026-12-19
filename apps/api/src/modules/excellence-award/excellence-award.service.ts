import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4, parsePositiveUsdt4 } from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ExcellenceAwardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
  ) {}

  /** Read-only list of this sponsor's Excellence pair matches. */
  async listMyPairs(sponsorId: string) {
    const rows = await this.prisma.excellencePairMatch.findMany({
      where: { sponsorId },
      orderBy: { matchedAt: 'desc' },
      take: 100,
      include: {
        packagePlan: { select: { id: true, name: true, amountUsdt: true } },
        firstDirectPkg: {
          select: { id: true, userId: true, user: { select: { username: true } } },
        },
        secondDirectPkg: {
          select: { id: true, userId: true, user: { select: { username: true } } },
        },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      packagePlanName: r.packagePlan.name,
      packageAmountUsdt: r.packagePlan.amountUsdt.toString(),
      firstDirect: { userId: r.firstDirectPkg.userId, username: r.firstDirectPkg.user.username },
      secondDirect: { userId: r.secondDirectPkg.userId, username: r.secondDirectPkg.user.username },
      rewardAmountUsdt: r.rewardAmount.toString(),
      matchedAt: r.matchedAt,
    }));
  }

  /**
   * Rev 9 Section 4.3 FIFO Excellence Pair Matching (24h window, 1:1 direct pairs):
   * - Locks sponsor User row FOR UPDATE
   * - Enforces distinct direct userIds (two packages of the SAME direct never pair)
   * - Matches same planId within 24 hours in FIFO activatedAt order
   */
  async evaluatePairMatchOnActivation(
    params: {
      triggeredPackageId: string;
      actorId: string;
    },
    existingTx?: Prisma.TransactionClient,
  ) {
    const execute = async (tx: Prisma.TransactionClient) => {
      const triggeredPkg = await tx.memberPackage.findUnique({
        where: { id: params.triggeredPackageId },
        include: {
          plan: true,
          user: { select: { id: true, sponsorId: true } },
        },
      });
      if (!triggeredPkg || !triggeredPkg.user.sponsorId) {
        return { matched: false, reason: 'No sponsor' };
      }

      const sponsorId = triggeredPkg.user.sponsorId;
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${sponsorId} FOR UPDATE`;
      }

      const sponsor = await tx.user.findUnique({
        where: { id: sponsorId },
        select: { id: true, isActive: true },
      });
      if (!sponsor || !sponsor.isActive) {
        return { matched: false, reason: 'Sponsor inactive or not found' };
      }

      const windowStart = new Date(
        triggeredPkg.activatedAt.getTime() - TWENTY_FOUR_HOURS_MS,
      );

      // Query unmatched direct packages for this sponsor & plan within 24h FIFO
      const candidates = await tx.memberPackage.findMany({
        where: {
          planId: triggeredPkg.planId,
          activatedAt: { gte: windowStart },
          user: { sponsorId },
          firstPairMatch: null,
          secondPairMatch: null,
        },
        orderBy: { activatedAt: 'asc' },
        select: {
          id: true,
          userId: true,
          activatedAt: true,
        },
      });

      if (candidates.length < 2) {
        return { matched: false, reason: 'Insufficient unmatched direct packages' };
      }

      // Find earliest FIFO pair (P1, P2) with DISTINCT direct userIds and <= 24h apart
      let pair: { first: typeof candidates[0]; second: typeof candidates[0] } | null = null;
      for (let i = 0; i < candidates.length && !pair; i += 1) {
        for (let j = i + 1; j < candidates.length; j += 1) {
          const p1 = candidates[i];
          const p2 = candidates[j];
          if (
            p1.id !== p2.id &&
            p1.userId !== p2.userId &&
            p2.activatedAt.getTime() - p1.activatedAt.getTime() <= TWENTY_FOUR_HOURS_MS
          ) {
            pair = { first: p1, second: p2 };
            break;
          }
        }
      }

      if (!pair) {
        return {
          matched: false,
          reason: 'No eligible pair from distinct direct members within 24h',
        };
      }

      if (Number(triggeredPkg.plan.excellenceAward) <= 0) {
        return { matched: false, reason: 'Plan has no excellence award' };
      }
      const rewardScaled = parsePositiveUsdt4(
        triggeredPkg.plan.excellenceAward.toString(),
      );
      const rewardStr4 = formatUsdt4(rewardScaled);

      const matchRecord = await tx.excellencePairMatch.create({
        data: {
          sponsorId,
          packagePlanId: triggeredPkg.planId,
          firstDirectPkgId: pair.first.id,
          secondDirectPkgId: pair.second.id,
          rewardAmount: triggeredPkg.plan.excellenceAward.toFixed(2),
        },
      });

      const capResult = await this.cappingService.applyIncomeWithCap(
        {
          userId: sponsorId,
          uplineId: sponsorId,
          downlineId: pair.second.userId,
          memberPackageId: pair.second.id,
          incomeType: 'EXCELLENCE_AWARD',
          targetWalletField: 'directLevelWallet',
          requestedAmountUsdt: rewardStr4,
          lockKey: `excellence:${matchRecord.id}`,
          actorId: params.actorId,
          reason: `Excellence Pair Match (${triggeredPkg.plan.name}) for directs ${pair.first.userId} & ${pair.second.userId}`,
        },
        tx as Prisma.TransactionClient,
      );

      return {
        matched: true,
        matchId: matchRecord.id,
        sponsorId,
        firstDirectUserId: pair.first.userId,
        secondDirectUserId: pair.second.userId,
        capResult,
      };
    };

    if (existingTx) {
      return execute(existingTx);
    }
    return runSerializableWithRetry(this.prisma, execute);
  }
}
