import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { getDifferentialRankDef } from '../differential-income/differential-income.service';
import { unlockedGenerationLevels } from '../generation-income/generation-income.service';
import { CappingService } from '../packages/capping.service';

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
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

    return {
      user: {
        ...user,
        unlockedGenerationLevels: unlockedGenerationLevels(user.activeDirectCount),
        rankName: rankInfo?.name ?? null,
        rankDifferentialPct: rankInfo?.roiSlabPct ?? 0,
      },
      capSummary,
      directs: directs.map((d) => ({
        ...d,
        combinedInvestmentUsdt: d.combinedInvestmentUsdt.toString(),
      })),
    };
  }
}
