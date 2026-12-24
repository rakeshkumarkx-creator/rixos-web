import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4 } from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';

export interface TeamRewardSlab {
  slabIndex: number;
  slabBv: number;
  powerLegBv: number;
  otherLegsBv: number;
  rewardUsdt: number;
}

// Rev 9 Section 4.4: All 15 Confirmed Slabs (40% Power Leg / 60% Other Legs, 1 USDT = 1 BV)
export const REV9_TEAM_REWARD_SLABS: readonly TeamRewardSlab[] = [
  { slabIndex: 1, slabBv: 500, powerLegBv: 200, otherLegsBv: 300, rewardUsdt: 10 },
  { slabIndex: 2, slabBv: 1000, powerLegBv: 400, otherLegsBv: 600, rewardUsdt: 20 },
  { slabIndex: 3, slabBv: 2500, powerLegBv: 1000, otherLegsBv: 1500, rewardUsdt: 50 },
  { slabIndex: 4, slabBv: 5000, powerLegBv: 2000, otherLegsBv: 3000, rewardUsdt: 100 },
  { slabIndex: 5, slabBv: 10000, powerLegBv: 4000, otherLegsBv: 6000, rewardUsdt: 200 },
  { slabIndex: 6, slabBv: 25000, powerLegBv: 10000, otherLegsBv: 15000, rewardUsdt: 500 },
  { slabIndex: 7, slabBv: 50000, powerLegBv: 20000, otherLegsBv: 30000, rewardUsdt: 1000 },
  { slabIndex: 8, slabBv: 100000, powerLegBv: 40000, otherLegsBv: 60000, rewardUsdt: 2000 },
  { slabIndex: 9, slabBv: 250000, powerLegBv: 100000, otherLegsBv: 150000, rewardUsdt: 5000 },
  { slabIndex: 10, slabBv: 500000, powerLegBv: 200000, otherLegsBv: 300000, rewardUsdt: 10000 },
  { slabIndex: 11, slabBv: 1500000, powerLegBv: 600000, otherLegsBv: 900000, rewardUsdt: 25000 },
  { slabIndex: 12, slabBv: 5000000, powerLegBv: 2000000, otherLegsBv: 3000000, rewardUsdt: 75000 },
  { slabIndex: 13, slabBv: 20000000, powerLegBv: 8000000, otherLegsBv: 12000000, rewardUsdt: 200000 },
  { slabIndex: 14, slabBv: 60000000, powerLegBv: 24000000, otherLegsBv: 36000000, rewardUsdt: 600000 },
  { slabIndex: 15, slabBv: 200000000, powerLegBv: 80000000, otherLegsBv: 120000000, rewardUsdt: 2000000 },
];

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function parseBv2(value: string | number | { toString(): string }): bigint {
  const str = typeof value === 'object' ? value.toString() : String(value).trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) {
    throw new BadRequestException(`Invalid BV amount: ${str}`);
  }
  const whole = BigInt(match[1]) * 100n;
  const fracRaw = (match[2] ?? '').padEnd(2, '0');
  const frac = BigInt(fracRaw.slice(0, 2));
  return whole + frac;
}

function formatBv2(scaled: bigint): string {
  const whole = scaled / 100n;
  const frac = (scaled % 100n).toString().padStart(2, '0');
  return `${whole}.${frac}`;
}

@Injectable()
export class TeamBusinessRewardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
  ) {}

  async claimSlabReward(params: {
    userId: string;
    slabIndex: number;
    actorId: string;
  }) {
    const slab = REV9_TEAM_REWARD_SLABS.find((s) => s.slabIndex === params.slabIndex);
    if (!slab) {
      throw new BadRequestException(`Invalid Team Reward slabIndex ${params.slabIndex}.`);
    }

    return runSerializableWithRetry(this.prisma, async (tx) => {
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${params.userId} FOR UPDATE`;
      }

      const user = await tx.user.findUnique({
        where: { id: params.userId },
        select: { id: true, isActive: true },
      });
      if (!user || !user.isActive) {
        throw new BadRequestException(`User ${params.userId} is inactive or not found.`);
      }

      const priorClaims = await tx.teamRewardClaim.findMany({
        where: { userId: params.userId, slabIndex: slab.slabIndex },
        orderBy: { claimedAt: 'desc' },
        take: 1,
      });

      const now = new Date();
      const latestClaim = priorClaims[0];
      // One-time rewards: each slab can be claimed exactly once. A prior
      // claim blocks any repeat, regardless of cooldown dates.
      if (latestClaim) {
        throw new BadRequestException(
          `Reward ${slab.slabIndex} has already been claimed. Each reward can be claimed only once.`,
        );
      }

      const claimNumber = 1;
      // First (and only) claim requires 100% of the slab (40% Power / 60% Other).
      const pctNum = 100n;
      const requiredPowerScaled = (BigInt(slab.powerLegBv) * 100n * pctNum) / 100n;
      const requiredOtherScaled = (BigInt(slab.otherLegsBv) * 100n * pctNum) / 100n;

      const allEntries = await tx.teamBvLedger.findMany({
        where: { userId: params.userId },
        orderBy: { createdAt: 'asc' },
      });
      // Business-model eligibility (BV was only the legacy name for the
      // package amount, 1 USDT = 1 BV): slabs are judged on GROSS team
      // business per direct leg and nothing is consumed, so earlier slab
      // claims never shrink later slab progress. Each slab is one-time.
      const entryBusiness = (entry: { bvAmount?: unknown; remainingFreshBv?: unknown }) =>
        parseBv2((entry.bvAmount ?? entry.remainingFreshBv ?? 0) as never);
      const freshEntries = allEntries;

      // Group business by legRootDirectId to determine Power Leg (largest) vs Other Legs
      const legTotals = new Map<string, bigint>();
      for (const entry of freshEntries) {
        const cur = legTotals.get(entry.legRootDirectId) ?? 0n;
        legTotals.set(entry.legRootDirectId, cur + entryBusiness(entry));
      }

      let powerLegId: string | null = null;
      let maxLegBvScaled = -1n;
      for (const [legId, total] of legTotals.entries()) {
        if (total > maxLegBvScaled) {
          maxLegBvScaled = total;
          powerLegId = legId;
        }
      }

      let otherLegsTotalScaled = 0n;
      for (const [legId, total] of legTotals.entries()) {
        if (legId !== powerLegId) {
          otherLegsTotalScaled += total;
        }
      }

      if (
        !powerLegId ||
        maxLegBvScaled < requiredPowerScaled ||
        otherLegsTotalScaled < requiredOtherScaled
      ) {
        throw new BadRequestException(
          `Insufficient 40:60 team business for slab ${slab.slabIndex} (need Power ${formatBv2(requiredPowerScaled)}, Other ${formatBv2(requiredOtherScaled)}).`,
        );
      }

      const lockKey = `team-reward:${params.userId}:slab${slab.slabIndex}:claim${claimNumber}`;
      const requalifyDeadlineAt = new Date(now.getTime() + THIRTY_DAYS_MS);

      const claim = await tx.teamRewardClaim.create({
        data: {
          userId: params.userId,
          slabIndex: slab.slabIndex,
          slabBv: slab.slabBv.toFixed(2),
          rewardAmount: slab.rewardUsdt.toFixed(2),
          claimNumber,
          qualifyingBvUsed: formatBv2(requiredPowerScaled + requiredOtherScaled),
          requalifyDeadlineAt,
          lockKey,
        },
      });

      // Record the qualifying business allocation for audit. Nothing is
      // consumed: slab eligibility for later slabs stays based on gross
      // business (repeat claims are gated by the new-business delta above
      // plus the 30-day cooldown, not by spending the same business twice).
      let powerRemaining = requiredPowerScaled;
      let otherRemaining = requiredOtherScaled;
      for (const entry of freshEntries) {
        const avail = entryBusiness(entry);
        if (avail <= 0n) continue;

        if (entry.legRootDirectId === powerLegId && powerRemaining > 0n) {
          const take = avail < powerRemaining ? avail : powerRemaining;
          powerRemaining -= take;
          await tx.teamRewardBvAllocation.create({
            data: {
              claimId: claim.id,
              bvLedgerId: entry.id,
              legBucket: 'POWER_LEG',
              allocatedBv: formatBv2(take),
            },
          });
        } else if (entry.legRootDirectId !== powerLegId && otherRemaining > 0n) {
          const take = avail < otherRemaining ? avail : otherRemaining;
          otherRemaining -= take;
          await tx.teamRewardBvAllocation.create({
            data: {
              claimId: claim.id,
              bvLedgerId: entry.id,
              legBucket: 'OTHER_LEGS',
              allocatedBv: formatBv2(take),
            },
          });
        }

        if (powerRemaining <= 0n && otherRemaining <= 0n) break;
      }

      const rewardStr4 = formatUsdt4(BigInt(slab.rewardUsdt) * 10_000n);
      const capResult = await this.cappingService.applyIncomeWithCap(
        {
          userId: params.userId,
          incomeType: 'TEAM_BUSINESS_REWARD',
          targetWalletField: 'rewardPoolWallet',
          requestedAmountUsdt: rewardStr4,
          lockKey,
          actorId: params.actorId,
          reason: `Team Business Reward Slab #${slab.slabIndex} (Claim #${claimNumber})`,
        },
        tx,
      );

      return { claim, capResult };
    });
  }

  async getRewardStatus(userId: string) {
    const [allEntries, claims] = await Promise.all([
      this.prisma.teamBvLedger.findMany({
        where: { userId },
        select: { legRootDirectId: true, bvAmount: true, remainingFreshBv: true, createdAt: true },
      }),
      this.prisma.teamRewardClaim.findMany({
        where: { userId },
        orderBy: [{ slabIndex: 'asc' }, { claimedAt: 'desc' }],
      }),
    ]);

    // Gross team business per direct leg (BV column kept for storage
    // compatibility; values are package amounts, 1 USDT = 1 BV).
    const entryBusiness = (entry: { bvAmount?: unknown; remainingFreshBv?: unknown }) =>
      parseBv2((entry.bvAmount ?? entry.remainingFreshBv ?? 0) as never);
    const legTotals = new Map<string, bigint>();
    let totalFreshBvScaled = 0n;
    for (const entry of allEntries) {
      const val = entryBusiness(entry);
      totalFreshBvScaled += val;
      legTotals.set(entry.legRootDirectId, (legTotals.get(entry.legRootDirectId) ?? 0n) + val);
    }

    let powerLegId: string | null = null;
    let powerLegBvScaled = 0n;
    for (const [legId, total] of legTotals.entries()) {
      if (total > powerLegBvScaled) {
        powerLegBvScaled = total;
        powerLegId = legId;
      }
    }
    const otherLegsBvScaled = totalFreshBvScaled - powerLegBvScaled;

    const latestBySlab = new Map<number, (typeof claims)[number]>();
    for (const c of claims) {
      if (!latestBySlab.has(c.slabIndex)) {
        latestBySlab.set(c.slabIndex, c);
      }
    }

    const nowMs = Date.now();
    const slabs = REV9_TEAM_REWARD_SLABS.map((slab) => {
      const latest = latestBySlab.get(slab.slabIndex);
      // One-time rewards: full slab amounts, judged on gross business.
      // Once claimed, a slab stays claimed (no repeat/cooldown cycle).
      const pctNum = 100n;
      const reqPowerScaled = (BigInt(slab.powerLegBv) * 100n * pctNum) / 100n;
      const reqOtherScaled = (BigInt(slab.otherLegsBv) * 100n * pctNum) / 100n;
      const inCooldown = false;

      return {
        ...slab,
        claimCount: latest?.claimNumber ?? 0,
        lastClaimedAt: latest?.claimedAt ?? null,
        requalifyDeadlineAt: latest?.requalifyDeadlineAt ?? null,
        inCooldown,
        requiredPowerBv: formatBv2(reqPowerScaled),
        requiredOtherBv: formatBv2(reqOtherScaled),
        eligibleNow:
          !latest &&
          powerLegBvScaled >= reqPowerScaled &&
          otherLegsBvScaled >= reqOtherScaled,
      };
    });

    return {
      powerLegId,
      powerLegBv: formatBv2(powerLegBvScaled),
      otherLegsBv: formatBv2(otherLegsBvScaled),
      totalFreshBv: formatBv2(totalFreshBvScaled),
      slabs,
    };
  }
}
