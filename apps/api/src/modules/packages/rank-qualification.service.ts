import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { formatUsdt4 } from '../double-entry/double-entry.types';
import { REV9_DIFFERENTIAL_RANKS, getDifferentialRankDef } from '../differential-income/differential-income.service';
import { parseNonNegativeUsdt4 } from './capping.service';

export interface LegTotal {
  legRootDirectId: string;
  amountUsdt: string;
}

export interface LegBusinessTotals {
  firstLegUsdt: string;
  secondLegUsdt: string;
  legs: LegTotal[];
}

/**
 * Groups cumulative leg-business rows by direct subtree (legRootDirectId).
 * First Leg = largest direct subtree; Second Leg = second-largest.
 */
export function computeLegBusinessTotals(
  rows: Array<{ legRootDirectId: string; businessAmountUsdt: string | number | Prisma.Decimal }>,
): LegBusinessTotals {
  const sums = new Map<string, bigint>();
  for (const row of rows) {
    const scaled = parseNonNegativeUsdt4(row.businessAmountUsdt);
    sums.set(row.legRootDirectId, (sums.get(row.legRootDirectId) ?? 0n) + scaled);
  }
  const legs = Array.from(sums.entries())
    .map(([legRootDirectId, scaled]) => ({ legRootDirectId, scaled }))
    .sort((a, b) => (a.scaled === b.scaled ? 0 : a.scaled > b.scaled ? -1 : 1));
  const first = legs[0]?.scaled ?? 0n;
  const second = legs[1]?.scaled ?? 0n;
  return {
    firstLegUsdt: formatUsdt4(first),
    secondLegUsdt: formatUsdt4(second),
    legs: legs.map((l) => ({ legRootDirectId: l.legRootDirectId, amountUsdt: formatUsdt4(l.scaled) })),
  };
}

/**
 * Highest rank whose BOTH leg targets are met.
 * First Leg target and Second Leg target are the exact table values
 * (Second Leg target = 25% of the First Leg target for that rank).
 */
export function computeQualifyingRankId(firstLegUsdt: string, secondLegUsdt: string): number {
  const firstScaled = parseNonNegativeUsdt4(firstLegUsdt);
  const secondScaled = parseNonNegativeUsdt4(secondLegUsdt);
  for (let rankId = 9; rankId >= 1; rankId -= 1) {
    const def = REV9_DIFFERENTIAL_RANKS[rankId];
    const firstTarget = BigInt(def.firstLegUsdt) * 10_000n;
    const secondTarget = BigInt(def.secondLegUsdt) * 10_000n;
    if (firstScaled >= firstTarget && secondScaled >= secondTarget) {
      return rankId;
    }
  }
  return 0;
}

@Injectable()
export class RankQualificationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Recomputes a member's rank from cumulative leg business.
   * Rank is permanently monotonic: it never downgrades (leg business is
   * cumulative and never decreases; upgrades only add the additional amount).
   */
  async recomputeRankForUser(
    userId: string,
    tx: Prisma.TransactionClient,
    actorId: string,
  ): Promise<{ rankId: number; changed: boolean }> {
    const client = tx as unknown as {
      legBusinessUsdtLedger?: {
        findMany: (args: unknown) => Promise<
          Array<{ legRootDirectId: string; businessAmountUsdt: string | number | Prisma.Decimal }>
        >;
      };
      user: {
        findUnique: (args: unknown) => Promise<{ differentialRankId: number } | null>;
        update: (args: unknown) => Promise<unknown>;
      };
      auditLog: { create: (args: unknown) => Promise<unknown> };
    };

    if (typeof client.legBusinessUsdtLedger?.findMany !== 'function') {
      const current = await client.user.findUnique({
        where: { id: userId },
        select: { differentialRankId: true },
      });
      return { rankId: current?.differentialRankId ?? 0, changed: false };
    }

    const rows = await client.legBusinessUsdtLedger.findMany({
      where: { userId },
      select: { legRootDirectId: true, businessAmountUsdt: true },
    });
    const totals = computeLegBusinessTotals(rows);
    const computed = computeQualifyingRankId(totals.firstLegUsdt, totals.secondLegUsdt);

    const current = await client.user.findUnique({
      where: { id: userId },
      select: { differentialRankId: true },
    });
    const currentRankId = current?.differentialRankId ?? 0;
    const nextRankId = Math.max(currentRankId, computed);
    if (nextRankId === currentRankId) {
      return { rankId: currentRankId, changed: false };
    }

    await client.user.update({
      where: { id: userId },
      data: { differentialRankId: nextRankId },
    });
    await client.auditLog.create({
      data: {
        actorId,
        action: 'RANK_QUALIFIED',
        targetType: 'User',
        targetId: userId,
        beforeState: {
          differentialRankId: currentRankId,
          rankName: getDifferentialRankDef(currentRankId).name,
        },
        afterState: {
          differentialRankId: nextRankId,
          rankName: getDifferentialRankDef(nextRankId).name,
          firstLegUsdt: totals.firstLegUsdt,
          secondLegUsdt: totals.secondLegUsdt,
        },
        reason: 'Rank qualification from cumulative leg business (monotonic, never downgrades)',
      },
    });
    return { rankId: nextRankId, changed: true };
  }
}
