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

  /**
   * Read-only list of this sponsor's Excellence pair matches.
   * Optional filters: from/to (matchedAt bounds), q (match-id substring),
   * take (default 100, max 200), skip (default 0). Each row is enriched
   * with the actual IncomeLedger outcome keyed by `excellence:{matchId}`
   * (credited amount + entry status) so caps/blocks are reflected exactly;
   * pair members always share the matched plan amount by construction
   * (same-plan FIFO matching), hence left/right/matched business values.
   */
  async listMyPairs(
    sponsorId: string,
    params: { from?: string; to?: string; q?: string; take?: number; skip?: number } = {},
  ) {
    const take = Math.min(Math.max(Math.trunc(params.take ?? 100) || 100, 1), 200);
    const skip = Math.max(Math.trunc(params.skip ?? 0) || 0, 0);
    const matchedAt: { gte?: Date; lte?: Date } = {};
    if (params.from) {
      const from = new Date(params.from);
      if (!Number.isNaN(from.getTime())) matchedAt.gte = from;
    }
    if (params.to) {
      const to = new Date(params.to);
      if (!Number.isNaN(to.getTime())) matchedAt.lte = to;
    }
    const where: Prisma.ExcellencePairMatchWhereInput = {
      sponsorId,
      ...(Object.keys(matchedAt).length > 0 ? { matchedAt } : {}),
      ...(params.q ? { id: { contains: params.q, mode: 'insensitive' as const } } : {}),
    };
    const rows = await this.prisma.excellencePairMatch.findMany({
      where,
      orderBy: { matchedAt: 'desc' },
      take,
      skip,
      include: {
        packagePlan: { select: { id: true, name: true, amountUsdt: true } },
        firstDirectPkg: {
          select: { id: true, userId: true, user: { select: { username: true, gender: true, profilePhotoUrl: true } } },
        },
        secondDirectPkg: {
          select: { id: true, userId: true, user: { select: { username: true, gender: true, profilePhotoUrl: true } } },
        },
      },
    });

    const lockKeys = rows.map((r) => `excellence:${r.id}`);
    const ledgers =
      lockKeys.length > 0
        ? await this.prisma.incomeLedger.findMany({
            where: { lockKey: { in: lockKeys } },
            select: { lockKey: true, incomeAmount: true, entryStatus: true },
          })
        : [];
    const ledgerByLockKey = new Map(ledgers.map((l) => [l.lockKey, l]));

    return rows.map((r) => {
      const packageAmount = r.packagePlan.amountUsdt;
      const reward = r.rewardAmount;
      const ledger = ledgerByLockKey.get(`excellence:${r.id}`);
      const packageNum = Number(packageAmount.toString());
      const incomePct =
        packageNum > 0 ? ((Number(reward.toString()) / packageNum) * 100).toFixed(2) : '0.00';
      return {
        id: r.id,
        packagePlanName: r.packagePlan.name,
        packageAmountUsdt: packageAmount.toString(),
        firstDirect: { userId: r.firstDirectPkg.userId, username: r.firstDirectPkg.user.username, gender: r.firstDirectPkg.user.gender, profilePhotoUrl: r.firstDirectPkg.user.profilePhotoUrl },
        secondDirect: { userId: r.secondDirectPkg.userId, username: r.secondDirectPkg.user.username, gender: r.secondDirectPkg.user.gender, profilePhotoUrl: r.secondDirectPkg.user.profilePhotoUrl },
        rewardAmountUsdt: reward.toString(),
        matchedAt: r.matchedAt,
        leftBusinessUsdt: packageAmount.toString(),
        rightBusinessUsdt: packageAmount.toString(),
        matchedBusinessUsdt: packageAmount.toString(),
        incomePct,
        creditedAmountUsdt: ledger ? ledger.incomeAmount.toString() : null,
        status: ledger ? ledger.entryStatus : 'PENDING',
      };
    });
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
