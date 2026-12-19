import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4 } from '../double-entry/double-entry.types';
import { getDifferentialRankDef } from '../differential-income/differential-income.service';
import { unlockedGenerationLevels } from '../generation-income/generation-income.service';
import { CappingService, parseNonNegativeUsdt4 } from '../packages/capping.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
    @Optional() private readonly settingsService?: SystemSettingsService,
  ) {}

  async getMemberOverview(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        referralCode: true,
        sponsorId: true,
        bep20WalletAddress: true,
        isActive: true,
        isWorking: true,
        activeDirectCount: true,
        differentialRankId: true,
        createdAt: true,
      },
    });
    if (!user) {
      throw new NotFoundException(`User ${userId} not found.`);
    }

    const [capSummary, directs] = await Promise.all([
      this.cappingService.getMemberCapSummary(userId),
      this.prisma.user.findMany({
        where: { sponsorId: userId },
        select: {
          id: true,
          username: true,
          referralCode: true,
          isActive: true,
          isWorking: true,
          activeDirectCount: true,
          combinedInvestmentUsdt: true,
          differentialRankId: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const rankInfo = getDifferentialRankDef(user.differentialRankId);

    const [announcementBanner, promoBannerImageUrl] = await Promise.all([
      this.settingsService?.getSetting('MEMBER_ANNOUNCEMENT_BANNER').catch(() => null) ?? null,
      this.settingsService?.getSetting('PROMO_BANNER_IMAGE_URL').catch(() => null) ?? null,
    ]);

    return {
      user: {
        ...user,
        unlockedGenerationLevels: unlockedGenerationLevels(user.activeDirectCount),
        rankName: rankInfo?.name ?? null,
        rankDifferentialPct: rankInfo?.roiSlabPct ?? 0,
      },
      capSummary,
      announcementBanner,
      promoBannerImageUrl,
      directs: directs.map((d) => ({
        ...d,
        combinedInvestmentUsdt: d.combinedInvestmentUsdt.toString(),
      })),
    };
  }

  /**
   * Breadth-first downline tree up to 21 generation levels.
   * Capped at 1000 nodes for bounded response size; `truncated` flags overflow.
   */
  async getTeamTree(userId: string) {
    const root = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, activeDirectCount: true },
    });
    if (!root) {
      throw new NotFoundException(`User ${userId} not found.`);
    }

    const MAX_NODES = 1000;
    const visited = new Set<string>([userId]);
    const levels: Array<{
      level: number;
      count: number;
      combinedInvestmentUsdt: string;
      members: Array<Record<string, unknown>>;
    }> = [];
    let frontier: string[] = [userId];
    let totalMembers = 0;
    let truncated = false;

    for (let level = 1; level <= 21; level += 1) {
      if (frontier.length === 0) break;
      const members = await this.prisma.user.findMany({
        where: { sponsorId: { in: frontier } },
        select: {
          id: true,
          username: true,
          referralCode: true,
          sponsorId: true,
          isActive: true,
          isWorking: true,
          activeDirectCount: true,
          combinedInvestmentUsdt: true,
          differentialRankId: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      });
      const fresh = members.filter((m) => !visited.has(m.id));
      for (const m of fresh) visited.add(m.id);
      if (fresh.length === 0) break;

      let levelCombined = 0n;
      const capped = fresh.slice(0, Math.max(0, MAX_NODES - totalMembers));
      if (capped.length < fresh.length) truncated = true;
      for (const m of capped) {
        levelCombined += parseNonNegativeUsdt4(m.combinedInvestmentUsdt);
      }
      totalMembers += capped.length;
      levels.push({
        level,
        count: capped.length,
        combinedInvestmentUsdt: formatUsdt4(levelCombined),
        members: capped.map((m) => ({
          ...m,
          combinedInvestmentUsdt: m.combinedInvestmentUsdt.toString(),
          rankName: getDifferentialRankDef(m.differentialRankId)?.name ?? null,
        })),
      });
      if (totalMembers >= MAX_NODES) {
        truncated = true;
        break;
      }
      frontier = capped.map((m) => m.id);
    }

    return {
      rootUserId: userId,
      activeDirectCount: root.activeDirectCount,
      unlockedGenerationLevels: unlockedGenerationLevels(root.activeDirectCount),
      totalMembers,
      truncated,
      levels,
    };
  }
}
