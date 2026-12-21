import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';

// Rev 9 Section 4.3: 21-Level Generation Rates (%) on downline SpinCycle.roiAmount
export const REV9_GENERATION_LEVEL_RATES_PCT: readonly number[] = [
  15, // L1
  10, // L2
  7,  // L3
  5,  // L4
  4,  // L5
  4,  // L6
  3,  // L7
  3,  // L8
  2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, // L9-L19
  1, 1, // L20-L21
];

export function unlockedGenerationLevels(activeDirectCount: number): number {
  if (activeDirectCount <= 0) return 0;
  if (activeDirectCount >= 10) return 21;
  return activeDirectCount * 2;
}

export function computeGenerationLevelAmount4(
  roiAmountUsdt: string,
  levelNumber: number,
): string {
  if (levelNumber < 1 || levelNumber > REV9_GENERATION_LEVEL_RATES_PCT.length) {
    throw new BadRequestException(`Invalid generation level ${levelNumber}.`);
  }
  const roiScaled = parsePositiveUsdt4(roiAmountUsdt);
  const pct = BigInt(REV9_GENERATION_LEVEL_RATES_PCT[levelNumber - 1]);
  // pct is whole percent (e.g. 15 -> 15 / 100)
  const amountScaled = (roiScaled * pct) / 100n;
  return formatUsdt4(amountScaled);
}

@Injectable()
export class GenerationIncomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
  ) {}

  /**
   * Distributes up to 21 levels of Generation Income on a downline's SpinCycle ROI,
   * gated by each upline's User.activeDirectCount (2 levels per active direct; 21 at 10+).
   */
  async distributeOnSpinCycle(
    params: {
      spinCycleId: string;
      downlineUserId: string;
      downlinePackageId?: string | null;
      roiAmountUsdt: string;
      actorId: string;
    },
    existingTx?: Prisma.TransactionClient,
  ) {
    const client = existingTx ?? this.prisma;
    const results: Array<{
      uplineId: string;
      level: number;
      creditedUsdt: string;
      unlocked: boolean;
    }> = [];

    let currentUserId: string | null = params.downlineUserId;
    const visited = new Set<string>([params.downlineUserId]);

    for (let level = 1; level <= 21; level += 1) {
      if (!currentUserId) break;
      const current: { sponsorId: string | null } | null =
        await client.user.findUnique({
          where: { id: currentUserId },
          select: { sponsorId: true },
        });
      const uplineId: string | null = current?.sponsorId ?? null;
      if (!uplineId || visited.has(uplineId)) break;
      visited.add(uplineId);

      const upline = await client.user.findUnique({
        where: { id: uplineId },
        select: { id: true, isActive: true, activeDirectCount: true },
      });

      if (upline && upline.isActive) {
        const unlocked = unlockedGenerationLevels(upline.activeDirectCount);
        if (level <= unlocked) {
          const amountStr = computeGenerationLevelAmount4(
            params.roiAmountUsdt,
            level,
          );
          if (amountStr !== '0.0000') {
            const lockKey = `gen:${params.spinCycleId}:${upline.id}:L${level}`;
            const capRes = await this.cappingService.applyIncomeWithCap(
              {
                userId: upline.id,
                uplineId: upline.id,
                downlineId: params.downlineUserId,
                memberPackageId: params.downlinePackageId ?? null,
                spinCycleId: params.spinCycleId,
                incomeType: 'GENERATION_LEVEL',
                targetWalletField: 'directLevelWallet',
                requestedAmountUsdt: amountStr,
                lockKey,
                levelNumber: level,
                actorId: params.actorId,
                reason: `L${level} Generation Income (${REV9_GENERATION_LEVEL_RATES_PCT[level - 1]}%) from spin ${params.spinCycleId}`,
              },
              existingTx,
            );
            results.push({
              uplineId: upline.id,
              level,
              creditedUsdt: capRes.creditedUsdt,
              unlocked: true,
            });
          }
        } else {
          results.push({
            uplineId: upline.id,
            level,
            creditedUsdt: '0.0000',
            unlocked: false,
          });
        }
      }

      currentUserId = uplineId;
    }

    return results;
  }
}
