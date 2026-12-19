import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { getDifferentialRankDef } from '../differential-income/differential-income.service';
import { parseNonNegativeUsdt4 } from '../packages/capping.service';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';

const HUNDRED_DAYS_MS = 100 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WithdrawalSplit4 {
  grossAmountUsdt: string;
  netUserAmountUsdt: string;
  poolFeeUsdt: string;
  companyFeeUsdt: string;
}

/**
 * Computes exact 90% / 5% / 5% withdrawal split with 4-decimal ROUND_DOWN
 * and residual subtraction so netUser + poolFee + companyFee === gross.
 */
export function computeWithdrawalSplit4(grossAmountUsdt: string): WithdrawalSplit4 {
  const grossScaled = parsePositiveUsdt4(grossAmountUsdt);
  const companyFeeScaled = (grossScaled * 500n) / 10_000n;
  const poolFeeScaled = (grossScaled * 500n) / 10_000n;
  const netUserScaled = grossScaled - companyFeeScaled - poolFeeScaled;
  return {
    grossAmountUsdt: formatUsdt4(grossScaled),
    netUserAmountUsdt: formatUsdt4(netUserScaled),
    poolFeeUsdt: formatUsdt4(poolFeeScaled),
    companyFeeUsdt: formatUsdt4(companyFeeScaled),
  };
}

export interface HighestRankLeader {
  userId: string;
  email: string;
  differentialRankId: number;
  rankName: string;
  cumulativeLegBusinessUsdt: string;
}

@Injectable()
export class ChampionPoolService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doubleEntryService: DoubleEntryService,
  ) {}

  /**
   * Records a 5% Champion Pool contribution from an approved withdrawal inside
   * the caller's transaction (or a new Serializable transaction).
   */
  async recordWithdrawalContribution(
    params: {
      withdrawalId: string;
      poolFeeUsdt: string;
      idempotencyKey: string;
      now?: Date;
    },
    existingTx?: Prisma.TransactionClient,
  ) {
    assertRealMoneyEnabled();
    const feeScaled = parsePositiveUsdt4(params.poolFeeUsdt);
    const feeStr4 = formatUsdt4(feeScaled);
    const now = params.now ?? new Date();

    const execute = async (tx: Prisma.TransactionClient) => {
      const existingByKey = await tx.championPoolContribution.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existingByKey) {
        return { deduplicated: true, contribution: existingByKey };
      }

      const existingByWithdrawal = await tx.championPoolContribution.findUnique({
        where: { withdrawalId: params.withdrawalId },
      });
      if (existingByWithdrawal) {
        return { deduplicated: true, contribution: existingByWithdrawal };
      }

      await this.freezeExpiredCycles(now, tx);

      let cycle = await tx.championPoolCycle.findFirst({
        where: {
          status: { in: ['AWAITING_FIRST_CONTRIBUTION', 'COLLECTING'] },
          OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        },
        orderBy: { cycleNumber: 'asc' },
      });

      if (!cycle) {
        const latest = await tx.championPoolCycle.findFirst({
          orderBy: { cycleNumber: 'desc' },
          select: { cycleNumber: true },
        });
        cycle = await tx.championPoolCycle.create({
          data: {
            cycleNumber: (latest?.cycleNumber ?? 0) + 1,
            totalCollected: '0.0000',
            status: 'AWAITING_FIRST_CONTRIBUTION',
          },
        });
      }

      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "ChampionPoolCycle" WHERE id = ${cycle.id} FOR UPDATE`;
      }

      const isFirstContribution = cycle.status === 'AWAITING_FIRST_CONTRIBUTION';
      const startedAt = isFirstContribution ? now : (cycle.startedAt ?? now);
      const endsAt = isFirstContribution
        ? new Date(startedAt.getTime() + HUNDRED_DAYS_MS)
        : (cycle.endsAt ?? new Date(startedAt.getTime() + HUNDRED_DAYS_MS));

      const updatedCycle = await tx.championPoolCycle.update({
        where: { id: cycle.id },
        data: {
          status: 'COLLECTING',
          startedAt,
          endsAt,
          totalCollected: { increment: feeStr4 },
        },
      });

      const contribution = await tx.championPoolContribution.create({
        data: {
          cycleId: cycle.id,
          withdrawalId: params.withdrawalId,
          amountUsdt: feeStr4,
          status: 'ACTIVE',
          idempotencyKey: params.idempotencyKey,
        },
      });

      return { deduplicated: false, contribution, cycle: updatedCycle };
    };

    if (existingTx) {
      return execute(existingTx);
    }
    return runSerializableWithRetry(this.prisma, execute);
  }

  /**
   * Identifies the SINGLE active leader holding the company's highest active Rank.
   * Tie-breaker: highest cumulative LegBusinessUsdtLedger total, then earliest createdAt, then id.
   */
  async identifyHighestActiveRankWinner(
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<HighestRankLeader | null> {
    const candidates = await client.user.findMany({
      where: {
        isActive: true,
        differentialRankId: { gt: 0 },
        packages: { some: { status: 'ACTIVE' } },
      },
      orderBy: [{ differentialRankId: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        email: true,
        differentialRankId: true,
        createdAt: true,
      },
    });

    if (candidates.length === 0) return null;

    const topRankId = candidates[0].differentialRankId;
    const tied = candidates.filter((c) => c.differentialRankId === topRankId);

    let best = tied[0];
    let bestBusinessScaled = -1n;

    for (const candidate of tied) {
      const legRows = await client.legBusinessUsdtLedger.findMany({
        where: { userId: candidate.id },
        select: { businessAmountUsdt: true },
      });
      let sumScaled = 0n;
      for (const row of legRows) {
        sumScaled += parseNonNegativeUsdt4(row.businessAmountUsdt);
      }
      if (sumScaled > bestBusinessScaled) {
        bestBusinessScaled = sumScaled;
        best = candidate;
      }
    }

    const rankDef = getDifferentialRankDef(best.differentialRankId);
    return {
      userId: best.id,
      email: best.email,
      differentialRankId: best.differentialRankId,
      rankName: rankDef.name,
      cumulativeLegBusinessUsdt: formatUsdt4(
        bestBusinessScaled < 0n ? 0n : bestBusinessScaled,
      ),
    };
  }

  /**
   * Transitions any COLLECTING cycle whose Day-100 boundary (endsAt <= now) has been reached
   * into PENDING_ADMIN_APPROVAL, freezes the single highest active Rank holder snapshot,
   * and ensures the next continuous cycle (AWAITING_FIRST_CONTRIBUTION) is created.
   */
  async freezeExpiredCycles(
    now: Date = new Date(),
    existingTx?: Prisma.TransactionClient,
    actorId?: string,
  ) {
    const execute = async (tx: Prisma.TransactionClient) => {
      if (typeof (tx as { championPoolCycle?: { findMany?: unknown } }).championPoolCycle?.findMany !== 'function') {
        return [];
      }

      const expiredCycles = await tx.championPoolCycle.findMany({
        where: {
          status: 'COLLECTING',
          endsAt: { lte: now },
        },
        orderBy: { cycleNumber: 'asc' },
      });

      const frozen: Array<Record<string, unknown>> = [];
      for (const item of expiredCycles) {
        if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
          await tx.$executeRaw`SELECT id FROM "ChampionPoolCycle" WHERE id = ${item.id} FOR UPDATE`;
        }
        const cycle = await tx.championPoolCycle.findUnique({ where: { id: item.id } });
        if (!cycle || cycle.status !== 'COLLECTING' || !cycle.endsAt || cycle.endsAt.getTime() > now.getTime()) {
          continue;
        }

        const winner = await this.identifyHighestActiveRankWinner(tx);
        const updated = await tx.championPoolCycle.update({
          where: { id: cycle.id },
          data: {
            status: 'PENDING_ADMIN_APPROVAL',
            frozenWinnerUserId: winner?.userId ?? null,
            frozenWinnerRankId: winner?.differentialRankId ?? null,
            frozenWinnerRankName: winner?.rankName ?? null,
            frozenWinnerBusinessUsdt: winner?.cumulativeLegBusinessUsdt ?? null,
            frozenAt: now,
          },
        });

        const auditActorId = actorId ?? winner?.userId;
        if (auditActorId && typeof (tx as { auditLog?: { create?: unknown } }).auditLog?.create === 'function') {
          await tx.auditLog.create({
            data: {
              actorId: auditActorId,
              action: 'CHAMPION_POOL_WINNER_FROZEN',
              targetType: 'ChampionPoolCycle',
              targetId: cycle.id,
              afterState: {
                cycleNumber: cycle.cycleNumber,
                status: 'PENDING_ADMIN_APPROVAL',
                frozenWinnerUserId: winner?.userId ?? null,
                frozenWinnerRankId: winner?.differentialRankId ?? null,
                frozenWinnerRankName: winner?.rankName ?? null,
                frozenWinnerBusinessUsdt: winner?.cumulativeLegBusinessUsdt ?? null,
                frozenAt: now.toISOString(),
              },
              reason: `Day-100 boundary reached for Cycle #${cycle.cycleNumber}; winner snapshot frozen`,
            },
          });
        }

        frozen.push(updated as unknown as Record<string, unknown>);
      }

      if (frozen.length > 0) {
        const nextActive = await tx.championPoolCycle.findFirst({
          where: {
            status: { in: ['AWAITING_FIRST_CONTRIBUTION', 'COLLECTING'] },
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
        });
        if (!nextActive) {
          const latest = await tx.championPoolCycle.findFirst({
            orderBy: { cycleNumber: 'desc' },
            select: { cycleNumber: true },
          });
          await tx.championPoolCycle.create({
            data: {
              cycleNumber: (latest?.cycleNumber ?? 0) + 1,
              totalCollected: '0.0000',
              status: 'AWAITING_FIRST_CONTRIBUTION',
            },
          });
        }
      }

      return frozen;
    };

    if (existingTx) {
      return execute(existingTx);
    }
    return runSerializableWithRetry(this.prisma, execute);
  }

  /**
   * Returns complete Leadership Champion Pool status:
   * - Total Pool Collection
   * - Remaining Days Countdown
   * - Current Highest Rank Holder
   * - Frozen Winner Details (at Day 100 / PENDING_ADMIN_APPROVAL)
   * - Pool Distribution History
   */
  async getPoolStatus(now: Date = new Date()) {
    await this.freezeExpiredCycles(now);

    const [activeCycle, pendingCycle, currentHolder, releasedCycles] = await Promise.all([
      this.prisma.championPoolCycle.findFirst({
        where: { status: { in: ['AWAITING_FIRST_CONTRIBUTION', 'COLLECTING'] } },
        orderBy: { cycleNumber: 'desc' },
      }),
      this.prisma.championPoolCycle.findFirst({
        where: { status: 'PENDING_ADMIN_APPROVAL' },
        orderBy: { cycleNumber: 'desc' },
        include: {
          frozenWinnerUser: { select: { id: true, email: true, differentialRankId: true } },
        },
      }),
      this.identifyHighestActiveRankWinner(this.prisma),
      this.prisma.championPoolCycle.findMany({
        where: { status: 'RELEASED' },
        orderBy: { cycleNumber: 'desc' },
        take: 25,
        include: {
          payouts: {
            include: {
              user: { select: { id: true, email: true, differentialRankId: true } },
            },
          },
        },
      }),
    ]);

    const displayCycle = pendingCycle ?? activeCycle;
    const remainingMs =
      displayCycle?.endsAt
        ? Math.max(0, displayCycle.endsAt.getTime() - now.getTime())
        : displayCycle?.status === 'AWAITING_FIRST_CONTRIBUTION'
          ? HUNDRED_DAYS_MS
          : 0;
    const remainingDaysCountdown = Math.ceil(remainingMs / DAY_MS);

    const frozenWinnerDetails =
      pendingCycle?.frozenWinnerUserId && pendingCycle.frozenWinnerUser
        ? {
            userId: pendingCycle.frozenWinnerUserId,
            email: pendingCycle.frozenWinnerUser.email,
            differentialRankId:
              pendingCycle.frozenWinnerRankId ?? pendingCycle.frozenWinnerUser.differentialRankId,
            rankName:
              pendingCycle.frozenWinnerRankName ??
              getDifferentialRankDef(pendingCycle.frozenWinnerUser.differentialRankId).name,
            cumulativeLegBusinessUsdt:
              pendingCycle.frozenWinnerBusinessUsdt?.toString() ?? '0.0000',
            frozenAt: pendingCycle.frozenAt,
            isFrozen: true,
          }
        : null;

    return {
      activeCycle: displayCycle
        ? {
            id: displayCycle.id,
            cycleNumber: displayCycle.cycleNumber,
            status: displayCycle.status,
            totalPoolCollectionUsdt: displayCycle.totalCollected.toString(),
            startedAt: displayCycle.startedAt,
            endsAt: displayCycle.endsAt,
            frozenAt: displayCycle.frozenAt ?? null,
            remainingDaysCountdown,
            remainingMs,
            day100Completed:
              displayCycle.endsAt !== null && now.getTime() >= displayCycle.endsAt.getTime(),
          }
        : null,
      collectingCycle: activeCycle
        ? {
            id: activeCycle.id,
            cycleNumber: activeCycle.cycleNumber,
            status: activeCycle.status,
            totalPoolCollectionUsdt: activeCycle.totalCollected.toString(),
            startedAt: activeCycle.startedAt,
            endsAt: activeCycle.endsAt,
          }
        : null,
      currentHighestRankHolder: currentHolder,
      winnerDetails:
        frozenWinnerDetails ??
        (displayCycle &&
        displayCycle.endsAt !== null &&
        now.getTime() >= displayCycle.endsAt.getTime() &&
        currentHolder
          ? { ...currentHolder, frozenAt: null, isFrozen: false }
          : null),
      distributionHistory: releasedCycles.map((c) => ({
        cycleId: c.id,
        cycleNumber: c.cycleNumber,
        totalCollectedUsdt: c.totalCollected.toString(),
        startedAt: c.startedAt,
        endsAt: c.endsAt,
        frozenAt: c.frozenAt ?? null,
        releasedAt: c.releasedAt,
        releasedByAdminId: c.releasedByAdminId,
        winner: c.payouts[0]
          ? {
              userId: c.payouts[0].userId,
              email: c.payouts[0].user.email,
              rankId: c.frozenWinnerRankId ?? c.payouts[0].user.differentialRankId,
              rankName:
                c.frozenWinnerRankName ??
                getDifferentialRankDef(c.payouts[0].user.differentialRankId).name,
              amountUsdt: c.payouts[0].amountUsdt.toString(),
              splitPct: c.payouts[0].splitPct?.toString() ?? '100.00',
              releasedAt: c.payouts[0].releasedAt,
            }
          : null,
      })),
    };
  }

  async getAdminPoolOverview(now: Date = new Date()) {
    const status = await this.getPoolStatus(now);
    const auditLogs =
      typeof (this.prisma as { auditLog?: { findMany?: unknown } }).auditLog?.findMany === 'function'
        ? await this.prisma.auditLog.findMany({
            where: { targetType: 'ChampionPoolCycle' },
            orderBy: { createdAt: 'desc' },
            take: 25,
            include: {
              actor: { select: { id: true, email: true, role: true } },
            },
          })
        : [];

    return {
      ...status,
      auditHistory: auditLogs.map((a) => ({
        id: a.id,
        action: a.action,
        targetId: a.targetId,
        actorId: a.actorId,
        actorEmail: a.actor?.email ?? null,
        actorRole: a.actor?.role ?? null,
        reason: a.reason,
        afterState: a.afterState,
        createdAt: a.createdAt,
      })),
    };
  }

  /**
   * Releases 100% of a completed Day-100 Champion Pool cycle to the single
   * automatically identified highest active Rank holder, gated by Admin approval.
   */
  async approveAndReleaseCycle(params: {
    cycleId: string;
    adminId: string;
    idempotencyKey: string;
    reason?: string;
    now?: Date;
  }) {
    assertRealMoneyEnabled();
    if (!params.cycleId?.trim() || !params.adminId?.trim() || !params.idempotencyKey?.trim()) {
      throw new BadRequestException('cycleId, adminId, and idempotencyKey are required.');
    }

    const now = params.now ?? new Date();

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const existingByKey = await tx.championPoolPayout.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existingByKey) {
        return { deduplicated: true, payout: existingByKey };
      }

      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "ChampionPoolCycle" WHERE id = ${params.cycleId} FOR UPDATE`;
      }

      const cycle = await tx.championPoolCycle.findUnique({
        where: { id: params.cycleId },
        include: { payouts: true },
      });
      if (!cycle) {
        throw new NotFoundException(`ChampionPoolCycle ${params.cycleId} not found.`);
      }
      if (cycle.status === 'RELEASED' || cycle.payouts.length > 0) {
        throw new ConflictException(`ChampionPoolCycle ${cycle.cycleNumber} is already released.`);
      }
      if (!cycle.endsAt || now.getTime() < cycle.endsAt.getTime()) {
        throw new BadRequestException(
          'Leadership Champion Pool cannot be distributed before Day 100 ends.',
        );
      }

      const totalScaled = parseNonNegativeUsdt4(cycle.totalCollected);
      if (totalScaled <= 0n) {
        throw new BadRequestException('Champion Pool totalCollected must be greater than 0.');
      }

      // Use frozen Day-100 winner if already snapshotted; otherwise freeze on Day-100 boundary
      let winner: HighestRankLeader | null = null;
      if (cycle.frozenWinnerUserId) {
        const frozenUser = await tx.user.findUnique({
          where: { id: cycle.frozenWinnerUserId },
          select: { id: true, email: true, differentialRankId: true },
        });
        const rankId = cycle.frozenWinnerRankId ?? frozenUser?.differentialRankId ?? 0;
        winner = {
          userId: cycle.frozenWinnerUserId,
          email: frozenUser?.email ?? '',
          differentialRankId: rankId,
          rankName: cycle.frozenWinnerRankName ?? getDifferentialRankDef(rankId).name,
          cumulativeLegBusinessUsdt: cycle.frozenWinnerBusinessUsdt?.toString() ?? '0.0000',
        };
      } else {
        winner = await this.identifyHighestActiveRankWinner(tx);
      }

      if (!winner) {
        throw new BadRequestException(
          'No eligible active ranked leader found for Champion Pool distribution.',
        );
      }

      const totalStr4 = formatUsdt4(totalScaled);
      const batchResult = await this.doubleEntryService.recordBatch(
        {
          batchType: 'CHAMPION_POOL_PAYOUT',
          referenceType: 'CHAMPION_POOL_CYCLE',
          referenceId: cycle.id,
          idempotencyKey: `champion-pool:batch:${cycle.id}`,
          actorId: params.adminId,
          reason:
            params.reason ??
            `Leadership Champion Pool Cycle #${cycle.cycleNumber} 100% release to ${winner.userId} (${winner.rankName})`,
          entries: [
            {
              debitAccount: 'TREASURY:CHAMPION_POOL',
              amount: totalStr4,
            },
            {
              creditAccount: `WALLET:${winner.userId}:REWARD_POOL`,
              amount: totalStr4,
            },
          ],
        },
        tx,
      );
      const doubleEntryBatchId = (batchResult.batch as { id: string }).id;

      await tx.systemTreasuryWallet.upsert({
        where: { accountKey: 'TREASURY:CHAMPION_POOL' },
        update: { balance: { decrement: totalStr4 } },
        create: { accountKey: 'TREASURY:CHAMPION_POOL', balance: '0.0000' },
      });

      await tx.wallet.upsert({
        where: { userId: winner.userId },
        update: { rewardPoolWallet: { increment: totalStr4 } },
        create: { userId: winner.userId, rewardPoolWallet: totalStr4 },
      });

      await tx.incomeLedger.create({
        data: {
          memberId: winner.userId,
          doubleEntryBatchId,
          rankName: winner.rankName,
          capMultiplierSnapshot: '0.00',
          capAppliedAmount: '0.0000',
          incomeType: 'CHAMPION_POOL_PAYOUT',
          incomeAmount: totalStr4,
          entryStatus: 'CREDITED',
          qualificationStatus: `Cycle #${cycle.cycleNumber} Highest Rank Winner`,
          lockKey: `champion-pool:payout:${cycle.id}`,
        },
      });

      const payout = await tx.championPoolPayout.create({
        data: {
          cycleId: cycle.id,
          userId: winner.userId,
          rankPosition: 1,
          splitPct: '100.00',
          amountUsdt: totalStr4,
          releasedByAdminId: params.adminId,
          doubleEntryBatchId,
          transactionRef: `POOL-C${cycle.cycleNumber}-${winner.userId.slice(0, 8)}`,
          idempotencyKey: params.idempotencyKey,
          releasedAt: now,
        },
      });

      await tx.championPoolCycle.update({
        where: { id: cycle.id },
        data: {
          status: 'RELEASED',
          frozenWinnerUserId: cycle.frozenWinnerUserId ?? winner.userId,
          frozenWinnerRankId: cycle.frozenWinnerRankId ?? winner.differentialRankId,
          frozenWinnerRankName: cycle.frozenWinnerRankName ?? winner.rankName,
          frozenWinnerBusinessUsdt:
            cycle.frozenWinnerBusinessUsdt ?? winner.cumulativeLegBusinessUsdt,
          frozenAt: cycle.frozenAt ?? now,
          releasedByAdminId: params.adminId,
          releasedAt: now,
        },
      });

      // Ensure continuous next 100-day cycle exists
      const nextActive = await tx.championPoolCycle.findFirst({
        where: { status: { in: ['AWAITING_FIRST_CONTRIBUTION', 'COLLECTING'] } },
      });
      if (!nextActive) {
        await tx.championPoolCycle.create({
          data: {
            cycleNumber: cycle.cycleNumber + 1,
            totalCollected: '0.0000',
            status: 'AWAITING_FIRST_CONTRIBUTION',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: params.adminId,
          action: 'CHAMPION_POOL_RELEASED',
          targetType: 'ChampionPoolCycle',
          targetId: cycle.id,
          afterState: {
            cycleNumber: cycle.cycleNumber,
            winnerUserId: winner.userId,
            winnerRankId: winner.differentialRankId,
            winnerRankName: winner.rankName,
            amountUsdt: totalStr4,
            splitPct: '100.00',
          },
          reason:
            params.reason ??
            `Admin approved Leadership Champion Pool release for Cycle #${cycle.cycleNumber}`,
        },
      });

      return { deduplicated: false, payout, winner };
    });
  }
}
