import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4 } from '../double-entry/double-entry.types';
import { parseNonNegativeUsdt4 } from '../packages/capping.service';
import { computeLegBusinessTotals } from '../packages/rank-qualification.service';
import { REV9_DIFFERENTIAL_RANKS, getDifferentialRankDef } from './differential-income.service';
import { REV9_GENERATION_LEVEL_RATES_PCT } from '../generation-income/generation-income.service';

@Injectable()
export class DifferentialDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, differentialRankId: true },
    });
    if (!user) {
      throw new NotFoundException(`User ${userId} not found.`);
    }

    const currentRank = getDifferentialRankDef(user.differentialRankId);
    const nextRank =
      user.differentialRankId < 9 ? REV9_DIFFERENTIAL_RANKS[user.differentialRankId + 1] : null;

    const [legRows, wallet, differentialRows, sameRankRows, sameRankDirectCount, recentEvents] =
      await Promise.all([
        this.prisma.legBusinessUsdtLedger.findMany({
          where: { userId },
          select: { legRootDirectId: true, businessAmountUsdt: true },
        }),
        this.prisma.wallet.findUnique({ where: { userId } }),
        this.prisma.incomeLedger.findMany({
          where: { memberId: userId, incomeType: 'DIFFERENTIAL_INCOME' },
          select: { incomeAmount: true, entryStatus: true },
        }),
        this.prisma.incomeLedger.findMany({
          where: { memberId: userId, incomeType: 'SAME_RANK_EXTRA_20', entryStatus: 'CREDITED' },
          select: { incomeAmount: true },
        }),
        user.differentialRankId > 0
          ? this.prisma.user.count({
              where: { sponsorId: userId, differentialRankId: user.differentialRankId },
            })
          : Promise.resolve(0),
        this.prisma.incomeLedger.findMany({
          where: {
            memberId: userId,
            incomeType: { in: ['DIFFERENTIAL_INCOME', 'SAME_RANK_EXTRA_20'] },
          },
          orderBy: { transactionDate: 'desc' },
          take: 20,
        }),
      ]);

    const legTotals = computeLegBusinessTotals(legRows);
    const sumRows = (
      rows: Array<{ incomeAmount: { toString(): string }; entryStatus?: string }>,
      status?: string,
    ): string => {
      let total = 0n;
      for (const row of rows) {
        if (status && row.entryStatus !== status) continue;
        total += parseNonNegativeUsdt4(row.incomeAmount.toString());
      }
      return formatUsdt4(total);
    };

    return {
      currentRank: user.differentialRankId,
      currentRankName: currentRank.name,
      currentRoiSlabPct: currentRank.roiSlabPct.toFixed(2),
      firstLegBusinessUsdt: legTotals.firstLegUsdt,
      secondLegBusinessUsdt: legTotals.secondLegUsdt,
      legs: legTotals.legs,
      requiredSecondLegBusinessUsdt: (nextRank ?? currentRank).secondLegUsdt.toFixed(2),
      nextRank: nextRank
        ? {
            rankId: nextRank.rankId,
            rankName: nextRank.name,
            firstLegUsdt: nextRank.firstLegUsdt.toFixed(2),
            secondLegUsdt: nextRank.secondLegUsdt.toFixed(2),
            roiSlabPct: nextRank.roiSlabPct.toFixed(2),
          }
        : null,
      blockedDifferentialUsdt: wallet ? wallet.blockedDifferential.toString() : '0',
      totalDifferentialIncomeUsdt: sumRows(differentialRows, 'CREDITED'),
      totalBlockedDifferentialUsdt: sumRows(differentialRows, 'BLOCKED'),
      totalExtraIncomeUsdt: sumRows(sameRankRows),
      directSameRank: {
        status: sameRankDirectCount > 0,
        sameRankDirectCount,
        extraIncomeRatePct: '20.00',
      },
      generationRatesPct: [...REV9_GENERATION_LEVEL_RATES_PCT],
      recentEvents: recentEvents.map((row) => ({
        id: row.id,
        incomeType: row.incomeType,
        entryStatus: row.entryStatus,
        downlineId: row.downlineId,
        downlineRankId: row.downlineRankId,
        downlineRankName: row.downlineRankName,
        downlineRoiPct: row.downlineRoiPct?.toString() ?? null,
        eligibleRoiBase: row.eligibleRoiBase.toString(),
        appliedDifferentialPct: row.appliedDifferentialPct?.toString() ?? null,
        incomeAmount: row.incomeAmount.toString(),
        transactionDate: row.transactionDate,
        qualificationStatus: row.qualificationStatus,
      })),
    };
  }
}
