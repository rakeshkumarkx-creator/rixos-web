import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';

export interface DifferentialRankDef {
  rankId: number;
  name: string;
  firstLegUsdt: number;
  secondLegUsdt: number;
  roiSlabPct: number;
}

// Rev 9 Section 4.5 Official 9-Rank Table (+ Rank 0 Unranked)
export const REV9_DIFFERENTIAL_RANKS: readonly DifferentialRankDef[] = [
  { rankId: 0, name: 'Unranked', firstLegUsdt: 0, secondLegUsdt: 0, roiSlabPct: 0 },
  { rankId: 1, name: 'Crypto Initiate', firstLegUsdt: 2500, secondLegUsdt: 625, roiSlabPct: 10 },
  { rankId: 2, name: 'Digital Vanguard', firstLegUsdt: 5000, secondLegUsdt: 1250, roiSlabPct: 15 },
  { rankId: 3, name: 'Chain Architect', firstLegUsdt: 10000, secondLegUsdt: 2500, roiSlabPct: 20 },
  { rankId: 4, name: 'Block Commander', firstLegUsdt: 25000, secondLegUsdt: 6250, roiSlabPct: 25 },
  { rankId: 5, name: 'Token Sovereign', firstLegUsdt: 50000, secondLegUsdt: 12500, roiSlabPct: 30 },
  { rankId: 6, name: 'Quantum Captain', firstLegUsdt: 100000, secondLegUsdt: 25000, roiSlabPct: 35 },
  { rankId: 7, name: 'Nexus Strategist', firstLegUsdt: 250000, secondLegUsdt: 62500, roiSlabPct: 40 },
  { rankId: 8, name: 'Cyber Titan', firstLegUsdt: 500000, secondLegUsdt: 125000, roiSlabPct: 45 },
  { rankId: 9, name: 'Blockchain Oracle', firstLegUsdt: 1000000, secondLegUsdt: 250000, roiSlabPct: 50 },
];

export function getDifferentialRankDef(rankId: number): DifferentialRankDef {
  return REV9_DIFFERENTIAL_RANKS[rankId] ?? REV9_DIFFERENTIAL_RANKS[0];
}

/**
 * Classic differential (owner-confirmed): the higher-ranked upline earns
 * Eligible ROI Base * (Upline ROI % - slab % below them). The slab below is
 * the greater of the downline's own slab and any intermediate upline's slab
 * already paid in this chain (compression), passed in as downlineRoiPct.
 */
export function computeDifferentialAmount4(
  eligibleRoiBaseUsdt: string,
  downlineRoiPct: number,
  uplineRoiPct: number,
): { appliedPct: number; amountUsdt: string } {
  if (uplineRoiPct <= downlineRoiPct) {
    return { appliedPct: 0, amountUsdt: '0.0000' };
  }
  const appliedPct = uplineRoiPct - downlineRoiPct;
  const baseScaled = parsePositiveUsdt4(eligibleRoiBaseUsdt);
  const amountScaled = (baseScaled * BigInt(appliedPct)) / 100n;
  return {
    appliedPct,
    amountUsdt: formatUsdt4(amountScaled),
  };
}

@Injectable()
export class DifferentialIncomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
  ) {}

  /**
   * Distributes classic Differential Income upward along the sponsor chain:
   * each ranked upline earns the slab difference between their own slab and
   * the highest slab already below them (compression). Uplines whose slab
   * does not exceed the slab below them receive nothing; if they outrank the
   * downline but are compressed out by an intermediate, the would-be amount
   * is recorded as BLOCKED differential.
   */
  async distributeOnEligibleRoi(
    params: {
      downlineUserId: string;
      eligibleRoiBaseUsdt: string;
      spinCycleId?: string | null;
      memberPackageId?: string | null;
      referenceKey: string;
      actorId: string;
    },
    existingTx?: Prisma.TransactionClient,
  ) {
    const client = existingTx ?? this.prisma;
    const downline = await client.user.findUnique({
      where: { id: params.downlineUserId },
      select: { id: true, sponsorId: true, differentialRankId: true },
    });
    if (!downline) return [];

    const downlineRank = getDifferentialRankDef(downline.differentialRankId);
    // Track highest intermediate rank along the upline chain;
    // A -> B -> C blocking: if B has rank >= A (or >= downline), higher uplines are blocked.
    // Starts at -1 (no intermediate seen yet) so a Rank-0 direct upline can
    // be eligible for a ranked downline; starting at 0 would permanently
    // exclude every Rank-0 upline via the strictly-greater check below.
    let highestIntermediateRankId = -1;
    let currentSponsorId = downline.sponsorId;
    const visited = new Set<string>([downline.id]);
    const results: Array<{
      uplineId: string;
      appliedPct: number;
      creditedUsdt: string;
      blocked: boolean;
    }> = [];

    while (currentSponsorId && !visited.has(currentSponsorId)) {
      visited.add(currentSponsorId);
      const upline = await client.user.findUnique({
        where: { id: currentSponsorId },
        select: {
          id: true,
          isActive: true,
          isWorking: true,
          sponsorId: true,
          differentialRankId: true,
        },
      });
      if (!upline) break;

      // FINAL RULE: an inactive intermediate is skipped entirely — it neither
      // receives Differential Income nor blocks eligible uplines above it.
      if (!upline.isActive) {
        currentSponsorId = upline.sponsorId;
        continue;
      }

      const uplineRank = getDifferentialRankDef(upline.differentialRankId);

      // Classic differential with compression: an upline earns the slab
      // difference between their own slab and the highest slab already
      // seen below them in this chain (downline slab or a paid intermediate).
      const belowRank =
        highestIntermediateRankId >= 0
          ? getDifferentialRankDef(highestIntermediateRankId)
          : downlineRank;
      const belowSlabPct = Math.max(downlineRank.roiSlabPct, belowRank.roiSlabPct);
      const isEligible = upline.isActive && uplineRank.roiSlabPct > belowSlabPct;

      if (isEligible) {
        const diff = computeDifferentialAmount4(
          params.eligibleRoiBaseUsdt,
          belowSlabPct,
          uplineRank.roiSlabPct,
        );
        if (diff.amountUsdt !== '0.0000') {
          const capRes = await this.cappingService.applyIncomeWithCap(
            {
              userId: upline.id,
              uplineId: upline.id,
              downlineId: downline.id,
              memberPackageId: params.memberPackageId ?? null,
              spinCycleId: params.spinCycleId ?? null,
              incomeType: 'DIFFERENTIAL_INCOME',
              targetWalletField: 'differentialWallet',
              requestedAmountUsdt: diff.amountUsdt,
              lockKey: `diff:${params.referenceKey}:${upline.id}`,
              actorId: params.actorId,
              reason: `Differential ${diff.appliedPct}% (${uplineRank.name} ${uplineRank.roiSlabPct}% - ${belowRank.name} ${belowSlabPct}%)`,
              differentialSnapshot: {
                rankName: uplineRank.name,
                roiPercentage: diff.appliedPct.toFixed(2),
                eligibleRoiBase: params.eligibleRoiBaseUsdt,
                downlineRoiPct: downlineRank.roiSlabPct.toFixed(2),
                uplineRoiPct: uplineRank.roiSlabPct.toFixed(2),
                appliedDifferentialPct: diff.appliedPct.toFixed(2),
                downlineRankId: downlineRank.rankId,
                downlineRankName: downlineRank.name,
                uplineRankId: uplineRank.rankId,
                uplineRankName: uplineRank.name,
              },
            },
            existingTx,
          );
          results.push({
            uplineId: upline.id,
            appliedPct: diff.appliedPct,
            creditedUsdt: capRes.creditedUsdt,
            blocked: false,
          });
        }
      } else if (
        upline.isActive &&
        uplineRank.roiSlabPct > downlineRank.roiSlabPct &&
        uplineRank.rankId <= highestIntermediateRankId
      ) {
        const blockedDiff = computeDifferentialAmount4(
          params.eligibleRoiBaseUsdt,
          downlineRank.roiSlabPct,
          uplineRank.roiSlabPct,
        );
        const blockedLockKey = `diff-blocked:${params.referenceKey}:${upline.id}`;
        const existingBlocked = await client.incomeLedger.findUnique({
          where: { lockKey: blockedLockKey },
        });
        if (!existingBlocked) {
          await client.incomeLedger.create({
            data: {
              memberId: upline.id,
              uplineId: upline.id,
              downlineId: downline.id,
              memberPackageId: params.memberPackageId ?? null,
              doubleEntryBatchId: null,
              spinCycleId: params.spinCycleId ?? null,
              rankName: uplineRank.name,
              roiPercentage: blockedDiff.appliedPct.toFixed(2),
              eligibleRoiBase: params.eligibleRoiBaseUsdt,
              downlineRoiPct: downlineRank.roiSlabPct.toFixed(2),
              uplineRoiPct: uplineRank.roiSlabPct.toFixed(2),
              appliedDifferentialPct: '0.00',
              downlineRankId: downlineRank.rankId,
              downlineRankName: downlineRank.name,
              uplineRankId: uplineRank.rankId,
              uplineRankName: uplineRank.name,
              capMultiplierSnapshot: upline.isWorking ? '5.00' : '3.00',
              incomeType: 'DIFFERENTIAL_INCOME',
              incomeAmount: blockedDiff.amountUsdt,
              entryStatus: 'BLOCKED',
              qualificationStatus: `Blocked by intermediate rank ${highestIntermediateRankId} >= ${uplineRank.rankId}`,
              lockKey: blockedLockKey,
            },
          });
          if (blockedDiff.amountUsdt !== '0.0000') {
            await client.wallet.upsert({
              where: { userId: upline.id },
              update: {
                blockedDifferential: { increment: blockedDiff.amountUsdt },
              },
              create: {
                userId: upline.id,
                blockedDifferential: blockedDiff.amountUsdt,
              },
            });
          }
        }
        results.push({
          uplineId: upline.id,
          appliedPct: 0,
          creditedUsdt: '0.0000',
          blocked: true,
        });
      }

      if (uplineRank.rankId > highestIntermediateRankId) {
        highestIntermediateRankId = uplineRank.rankId;
      }
      currentSponsorId = upline.sponsorId;
    }

    return results;
  }
}
