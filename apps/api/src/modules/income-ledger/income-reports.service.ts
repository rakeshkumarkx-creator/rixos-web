import { BadRequestException, Injectable } from '@nestjs/common';
import { IncomeType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4 } from '../double-entry/double-entry.types';
import { parseNonNegativeUsdt4 } from '../packages/capping.service';

export type ReportPeriod = 'daily' | 'monthly' | 'all';

const REPORT_TYPES: Array<{ key: string; incomeTypes: IncomeType[] }> = [
  { key: 'personalRoi', incomeTypes: ['PERSONAL_ROI'] },
  { key: 'directReferral', incomeTypes: ['DIRECT_REFERRAL'] },
  { key: 'generationLevel', incomeTypes: ['GENERATION_LEVEL'] },
  { key: 'excellenceAward', incomeTypes: ['EXCELLENCE_AWARD'] },
  { key: 'teamBusinessReward', incomeTypes: ['TEAM_BUSINESS_REWARD'] },
  { key: 'differentialIncome', incomeTypes: ['DIFFERENTIAL_INCOME'] },
  { key: 'sameRankExtra', incomeTypes: ['SAME_RANK_EXTRA_20'] },
  { key: 'championPoolPayout', incomeTypes: ['CHAMPION_POOL_PAYOUT'] },
];

@Injectable()
export class IncomeReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private parseDateBound(value: string | undefined, label: string): Date | undefined {
    if (!value) return undefined;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException(`Invalid ${label} date.`);
    }
    return d;
  }

  async getSummary(params: {
    userId?: string;
    period: ReportPeriod;
    from?: string;
    to?: string;
  }) {
    const from = this.parseDateBound(params.from, 'from');
    const to = this.parseDateBound(params.to, 'to');
    const rows = await this.prisma.incomeLedger.findMany({
      where: {
        ...(params.userId ? { memberId: params.userId } : {}),
        entryStatus: 'CREDITED',
        ...(from || to
          ? { transactionDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
          : {}),
      },
      select: { incomeType: true, incomeAmount: true, transactionDate: true },
      take: 10000,
    });

    const groups = new Map<
      string,
      {
        personalRoi: bigint;
        directReferral: bigint;
        generationLevel: bigint;
        excellenceAward: bigint;
        teamBusinessReward: bigint;
        differentialIncome: bigint;
        sameRankExtra: bigint;
        championPoolPayout: bigint;
        total: bigint;
      }
    >();
    for (const row of rows) {
      const d = row.transactionDate;
      const key =
        params.period === 'daily'
          ? d.toISOString().slice(0, 10)
          : params.period === 'all'
            ? 'all'
            : d.toISOString().slice(0, 7);
      const group = groups.get(key) ?? {
        personalRoi: 0n,
        directReferral: 0n,
        generationLevel: 0n,
        excellenceAward: 0n,
        teamBusinessReward: 0n,
        differentialIncome: 0n,
        sameRankExtra: 0n,
        championPoolPayout: 0n,
        total: 0n,
      };
      const scaled = parseNonNegativeUsdt4(row.incomeAmount.toString());
      if (row.incomeType === 'PERSONAL_ROI') group.personalRoi += scaled;
      else if (row.incomeType === 'DIRECT_REFERRAL') group.directReferral += scaled;
      else if (row.incomeType === 'GENERATION_LEVEL') group.generationLevel += scaled;
      else if (row.incomeType === 'EXCELLENCE_AWARD') group.excellenceAward += scaled;
      else if (row.incomeType === 'TEAM_BUSINESS_REWARD') group.teamBusinessReward += scaled;
      else if (row.incomeType === 'DIFFERENTIAL_INCOME') group.differentialIncome += scaled;
      else if (row.incomeType === 'SAME_RANK_EXTRA_20') group.sameRankExtra += scaled;
      else if (row.incomeType === 'CHAMPION_POOL_PAYOUT') group.championPoolPayout += scaled;
      group.total += scaled;
      groups.set(key, group);
    }

    return Array.from(groups.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([period, g]) => ({
        period,
        personalRoiUsdt: formatUsdt4(g.personalRoi),
        directReferralUsdt: formatUsdt4(g.directReferral),
        generationLevelUsdt: formatUsdt4(g.generationLevel),
        excellenceAwardUsdt: formatUsdt4(g.excellenceAward),
        teamBusinessRewardUsdt: formatUsdt4(g.teamBusinessReward),
        differentialIncomeUsdt: formatUsdt4(g.differentialIncome),
        sameRankExtraUsdt: formatUsdt4(g.sameRankExtra),
        championPoolPayoutUsdt: formatUsdt4(g.championPoolPayout),
        totalIncomeUsdt: formatUsdt4(g.total),
      }));
  }

  /**
   * Admin per-type member list: every member who received credited income
   * of one type in the selected period, with totals — so admin never has
   * to open accounts one by one to see who got which income.
   */
  async getByTypeMembers(params: {
    incomeType: string;
    period: ReportPeriod;
    search?: string;
    limit?: number;
  }) {
    const validTypes = REPORT_TYPES.flatMap((t) => t.incomeTypes) as string[];
    if (!validTypes.includes(params.incomeType)) {
      throw new BadRequestException('Invalid income type.');
    }
    const now = new Date();
    const periodStart =
      params.period === 'daily'
        ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
        : params.period === 'all'
          ? new Date(0)
          : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const search = params.search?.trim();
    const take = Math.min(Math.max(Number(params.limit) || 250, 1), 500);

    const grouped = await this.prisma.incomeLedger.groupBy({
      by: ['memberId'],
      where: {
        incomeType: params.incomeType as IncomeType,
        entryStatus: 'CREDITED',
        transactionDate: { gte: periodStart },
        ...(search
          ? {
              member: {
                OR: [
                  { username: { contains: search, mode: 'insensitive' as const } },
                  { referralCode: { contains: search, mode: 'insensitive' as const } },
                ],
              },
            }
          : {}),
      },
      _sum: { incomeAmount: true },
      _count: { _all: true },
      orderBy: { _sum: { incomeAmount: 'desc' } },
      take,
    });

    const memberIds = grouped.map((g) => g.memberId);
    const users = memberIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: memberIds } },
          select: { id: true, username: true, referralCode: true },
        })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));

    return grouped.map((g) => ({
      memberId: g.memberId,
      username: byId.get(g.memberId)?.username ?? null,
      referralCode: byId.get(g.memberId)?.referralCode ?? null,
      totalUsdt: formatUsdt4(parseNonNegativeUsdt4(g._sum.incomeAmount?.toString() ?? '0')),
      entries: g._count._all,
    }));
  }

  /**
   * Admin per-type ledger detail (Voltera-style): KPI totals plus paged
   * rows for one income type, with optional date range and member search.
   */
  async getByTypeLedger(params: {
    incomeType: string;
    period: ReportPeriod;
    search?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }) {
    const validTypes = REPORT_TYPES.flatMap((t) => t.incomeTypes) as string[];
    if (!validTypes.includes(params.incomeType)) {
      throw new BadRequestException('Invalid income type.');
    }
    const now = new Date();
    const periodStart =
      params.period === 'daily'
        ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
        : params.period === 'all'
          ? new Date(0)
          : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const from = this.parseDateBound(params.from, 'from') ?? periodStart;
    const to = this.parseDateBound(params.to, 'to');
    const search = params.search?.trim();
    const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
    const offset = Math.max(Number(params.offset) || 0, 0);

    const where: Record<string, unknown> = {
      incomeType: params.incomeType as IncomeType,
      transactionDate: { gte: from, ...(to ? { lte: to } : {}) },
      ...(search
        ? {
            OR: [
              { memberId: { contains: search } },
              {
                member: {
                  OR: [
                    { username: { contains: search, mode: 'insensitive' as const } },
                    { referralCode: { contains: search, mode: 'insensitive' as const } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const [rows, totalCount, statusGroups] = await Promise.all([
      this.prisma.incomeLedger.findMany({
        where: where as never,
        orderBy: { transactionDate: 'desc' },
        skip: offset,
        take: limit + 1,
        select: {
          id: true,
          transactionDate: true,
          incomeAmount: true,
          entryStatus: true,
          incomeType: true,
          roiPercentage: true,
          member: { select: { id: true, username: true, referralCode: true } },
          downline: { select: { id: true, username: true, referralCode: true } },
        },
      }),
      this.prisma.incomeLedger.count({ where: where as never }),
      this.prisma.incomeLedger.groupBy({
        by: ['entryStatus'],
        where: where as never,
        _sum: { incomeAmount: true },
        _count: { _all: true },
      }),
    ]);

    const byStatus = new Map(statusGroups.map((g) => [g.entryStatus, g]));
    const sumOf = (s: string) =>
      formatUsdt4(parseNonNegativeUsdt4(byStatus.get(s as never)?._sum.incomeAmount?.toString() ?? '0'));
    const creditedScaled = parseNonNegativeUsdt4(byStatus.get('CREDITED' as never)?._sum.incomeAmount?.toString() ?? '0');
    const blockedScaled = parseNonNegativeUsdt4(byStatus.get('BLOCKED' as never)?._sum.incomeAmount?.toString() ?? '0');

    const hasMore = offset + rows.length > limit && totalCount > offset + limit;
    return {
      incomeType: params.incomeType,
      period: params.period,
      totals: {
        rows: totalCount,
        earnedUsdt: formatUsdt4(creditedScaled + blockedScaled),
        creditedUsdt: formatUsdt4(creditedScaled),
        blockedCount: byStatus.get('BLOCKED' as never)?._count._all ?? 0,
        blockedUsdt: formatUsdt4(blockedScaled),
      },
      hasMore,
      rows: rows.slice(0, limit).map((r) => ({
        id: r.id,
        transactionDate: r.transactionDate,
        incomeType: r.incomeType,
        incomeAmount: r.incomeAmount.toString(),
        entryStatus: r.entryStatus,
        roiPercentage: r.roiPercentage?.toString() ?? null,
        member: r.member,
        downline: r.downline,
      })),
    };
  }

  async listTransactions(params: {
    userId?: string;
    incomeType?: string;
    from?: string;
    to?: string;
    take?: number;
    skip?: number;
  }) {
    const from = this.parseDateBound(params.from, 'from');
    const to = this.parseDateBound(params.to, 'to');
    const rows = await this.prisma.incomeLedger.findMany({
      where: {
        ...(params.userId ? { memberId: params.userId } : {}),
        ...(params.incomeType ? { incomeType: params.incomeType as IncomeType } : {}),
        ...(from || to
          ? { transactionDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
          : {}),
      },
      orderBy: { transactionDate: 'desc' },
      take: Math.min(Math.max(params.take ?? 100, 1), 500),
      skip: Math.max(params.skip ?? 0, 0),
    });
    const levelFromLockKey = (lockKey: string): number | null => {
      const m = /:L(\d+)$/.exec(lockKey ?? '');
      return m ? Number.parseInt(m[1], 10) : null;
    };
    // Resolve display names so members can tell whose referral/income a row
    // is (raw UUIDs are unreadable). Additive fields only; ids unchanged.
    const relatedIds = [
      ...new Set(
        rows.flatMap((row) => [row.memberId, row.uplineId, row.downlineId].filter((v): v is string => Boolean(v))),
      ),
    ];
    const relatedUsers =
      relatedIds.length > 0 && typeof this.prisma.user?.findMany === 'function'
        ? await this.prisma.user.findMany({
            where: { id: { in: relatedIds } },
            select: { id: true, username: true, referralCode: true, gender: true, profilePhotoUrl: true },
          })
        : [];
    const userById = new Map(relatedUsers.map((u) => [u.id, u]));
    const nameOf = (id: string | null) => (id ? (userById.get(id)?.username ?? null) : null);
    const codeOf = (id: string | null) => (id ? (userById.get(id)?.referralCode ?? null) : null);
    return rows.map((row) => ({
      id: row.id,
      memberId: row.memberId,
      memberUsername: nameOf(row.memberId),
      memberReferralCode: codeOf(row.memberId),
      uplineId: row.uplineId,
      uplineUsername: nameOf(row.uplineId),
      uplineReferralCode: codeOf(row.uplineId),
      downlineId: row.downlineId,
      downlineUsername: nameOf(row.downlineId),
      downlineReferralCode: codeOf(row.downlineId),
      memberGender: row.memberId ? (userById.get(row.memberId)?.gender ?? null) : null,
      memberProfilePhotoUrl: row.memberId ? (userById.get(row.memberId)?.profilePhotoUrl ?? null) : null,
      uplineGender: row.uplineId ? (userById.get(row.uplineId)?.gender ?? null) : null,
      uplineProfilePhotoUrl: row.uplineId ? (userById.get(row.uplineId)?.profilePhotoUrl ?? null) : null,
      downlineGender: row.downlineId ? (userById.get(row.downlineId)?.gender ?? null) : null,
      downlineProfilePhotoUrl: row.downlineId ? (userById.get(row.downlineId)?.profilePhotoUrl ?? null) : null,
      rankName: row.rankName,
      roiPercentage: row.roiPercentage.toString(),
      eligibleRoiBase: row.eligibleRoiBase.toString(),
      incomeType: row.incomeType,
      incomeAmount: row.incomeAmount.toString(),
      entryStatus: row.entryStatus,
      qualificationStatus: row.qualificationStatus,
      levelNumber: row.levelNumber ?? levelFromLockKey(row.lockKey),
      transactionDate: row.transactionDate,
    }));
  }
}

export { REPORT_TYPES };
