import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';
import { getDifferentialRankDef } from '../differential-income/differential-income.service';

const SAME_RANK_EXTRA_PCT = 20n; // 20%

export function computeSameRankExtraAmount4(eligibleRoiBaseUsdt: string): string {
  const baseScaled = parsePositiveUsdt4(eligibleRoiBaseUsdt);
  return formatUsdt4((baseScaled * SAME_RANK_EXTRA_PCT) / 100n);
}

@Injectable()
export class SameRankExtraService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
  ) {}

  /**
   * Rev 9 Section 4.5 (P-07):
   * Applies ONLY to Direct Downline on the exact same Rank (>= 1):
   * Upline Extra Income = Direct Downline Eligible ROI Base * 20%
   */
  async creditIfDirectSameRank(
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

    if (!downline?.sponsorId || downline.differentialRankId <= 0) {
      return { eligible: false, reason: 'No sponsor or unranked downline' };
    }

    const sponsor = await client.user.findUnique({
      where: { id: downline.sponsorId },
      select: { id: true, isActive: true, differentialRankId: true },
    });

    if (
      !sponsor ||
      !sponsor.isActive ||
      sponsor.differentialRankId !== downline.differentialRankId
    ) {
      return { eligible: false, reason: 'Direct sponsor is not on the same rank' };
    }

    const extraAmountStr = computeSameRankExtraAmount4(params.eligibleRoiBaseUsdt);
    const capResult = await this.cappingService.applyIncomeWithCap(
      {
        userId: sponsor.id,
        uplineId: sponsor.id,
        downlineId: downline.id,
        memberPackageId: params.memberPackageId ?? null,
        spinCycleId: params.spinCycleId ?? null,
        incomeType: 'SAME_RANK_EXTRA_20',
        targetWalletField: 'sameRankExtraWallet',
        requestedAmountUsdt: extraAmountStr,
        lockKey: `same-rank:${params.referenceKey}:${sponsor.id}`,
        actorId: params.actorId,
        ledgerEligibleRoiBase: params.eligibleRoiBaseUsdt,
        ledgerRoiPercentage: '20.00',
        ledgerRankName: getDifferentialRankDef(sponsor.differentialRankId).name,
        reason: `20% Same-Rank Extra (Rank ${sponsor.differentialRankId}) from direct ${downline.id}`,
      },
      existingTx,
    );

    return {
      eligible: true,
      sponsorId: sponsor.id,
      rankId: sponsor.differentialRankId,
      capResult,
    };
  }
}
