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
 * Owner-confirmed differential amount for the nearest ranked upline:
 * their fixed rank slab % always applies, plus the difference up to the
 * earner's slab when the earner outranks them — i.e. the greater of the
 * two slabs, applied to the eligible ROI base.
 */
export function computeDifferentialAmount4(
  eligibleRoiBaseUsdt: string,
  downlineRoiPct: number,
  uplineRoiPct: number,
): { appliedPct: number; amountUsdt: string } {
  const appliedPct = Math.max(uplineRoiPct, downlineRoiPct);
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
   * Distributes Differential Income upward along the sponsor chain.
   * The nearest ranked (Rank >= 1) active upline is the claimant: they
   * receive max(own slab %, earner slab %) of the eligible ROI base
   * (fixed rank slab, plus the difference when the earner outranks them).
   * Ranked uplines above the claimant are blocked from claiming the same
   * differential through the claimant. Unranked uplines receive nothing
   * and do not block. A direct sponsor on the exact same rank receives no
   * differential here (Same Rank Extra pays them separately instead).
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
    let claimantSlabPct: number | null = null;
    let claimantRankId = -1;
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

      // Unranked uplines receive no differential and do not block anyone.
      if (uplineRank.rankId <= 0) {
        currentSponsorId = upline.sponsorId;
        continue;
      }

      if (claimantSlabPct === null) {
        claimantSlabPct = uplineRank.roiSlabPct;
        claimantRankId = uplineRank.rankId;
        const sameRankDirect =
          upline.id === downline.sponsorId && uplineRank.rankId === downlineRank.rankId;
        if (!sameRankDirect) {
        const diff = computeDifferentialAmount4(
          params.eligibleRoiBaseUsdt,
          downlineRank.roiSlabPct,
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
              reason: `Differential ${diff.appliedPct}% (fixed ${uplineRank.roiSlabPct}% + difference ${Math.max(0, downlineRank.roiSlabPct - uplineRank.roiSlabPct)}%)`,
              differentialSnapshot: {
                rankName: uplineRank.name,
                roiPercentage: diff.appliedPct.toFixed(2),
                eligibleRoiBase: params.eligibleRoiBaseUsdt,
                downlineRoiPct: downlineRank.roiSlabPct.toFixed(2),
                uplineRoiPct: uplineRank.roiSlabPct.toFixed(2),
                appliedDifferentialPct: diff.appliedPct.toFixed(2),
                fixedSlabPct: uplineRank.roiSlabPct.toFixed(2),
                differencePct: Math.max(0, downlineRank.roiSlabPct - uplineRank.roiSlabPct).toFixed(2),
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
        }
      } else {
        const blockedPct = Math.max(
          0,
          uplineRank.roiSlabPct - Math.max(claimantSlabPct, downlineRank.roiSlabPct),
        );
        const blockedDiff = {
          appliedPct: blockedPct,
          amountUsdt: formatUsdt4(
            (parsePositiveUsdt4(params.eligibleRoiBaseUsdt) * BigInt(blockedPct)) / 100n,
          ),
        };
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
              qualificationStatus: `Blocked by intermediate rank ${claimantRankId} (nearest ranked claimant)`,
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

      currentSponsorId = upline.sponsorId;
    }

    return results;
  }
}
