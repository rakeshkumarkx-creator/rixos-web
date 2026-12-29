import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { assertRealMoneyEnabled } from '../../common/assert-real-money';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { CappingService } from '../packages/capping.service';
import { DifferentialIncomeService } from '../differential-income/differential-income.service';
import { GenerationIncomeService } from '../generation-income/generation-income.service';
import { SameRankExtraService } from '../same-rank-extra/same-rank-extra.service';
import { runSerializableWithRetry } from '../packages/serializable-retry.helper';

export type DailyRoiSource = 'SPIN' | 'AUTO_ROI';

const MIN_SPIN_BPS = 40; // 0.40%
const MAX_SPIN_BPS = 70; // 0.70%
const AUTO_ROI_BPS = 50; // 0.50%
const SCHEDULER_ADVISORY_LOCK_KEY = 2026121701;

export function formatUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function computeDailyRoiAmount4(
  qualifyingInvestmentUsdt: string,
  bps: number,
): string {
  if (!Number.isInteger(bps) || bps < MIN_SPIN_BPS || bps > MAX_SPIN_BPS) {
    throw new BadRequestException(
      `ROI basis points must be an integer between ${MIN_SPIN_BPS} (0.40%) and ${MAX_SPIN_BPS} (0.70%).`,
    );
  }
  const investmentScaled = parsePositiveUsdt4(qualifyingInvestmentUsdt);
  const roiScaled = (investmentScaled * BigInt(bps)) / 10_000n;
  if (roiScaled <= 0n) {
    throw new BadRequestException('Calculated daily ROI is zero.');
  }
  return formatUsdt4(roiScaled);
}

@Injectable()
export class DailySpinService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DailySpinService.name);
  private schedulerTimer: NodeJS.Timeout | null = null;
  private schedulerRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cappingService: CappingService,
    private readonly differentialIncomeService: DifferentialIncomeService,
    private readonly sameRankExtraService: SameRankExtraService,
    private readonly generationIncomeService: GenerationIncomeService,
  ) {}

  onModuleInit() {
    if (process.env.ENABLE_DAILY_ROI_SCHEDULER === 'true') {
      const intervalMs = Number(
        process.env.DAILY_ROI_SCHEDULER_INTERVAL_MS ?? 60 * 60 * 1000,
      );
      this.schedulerTimer = setInterval(() => {
        void this.runScheduledAutoRoiTick().catch((err) => {
          this.logger.error(
            `Scheduled Auto Daily ROI tick failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }, intervalMs);
    }
  }

  onModuleDestroy() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  async runScheduledAutoRoiTick(roiDate: string = formatUtcDateKey(new Date())) {
    const systemActorId = process.env.SYSTEM_ACTOR_ID?.trim();
    if (!systemActorId) {
      const message =
        'SYSTEM_ACTOR_ID is missing; refusing to run automatic daily ROI scheduler.';
      this.logger.error(message);
      throw new Error(message);
    }

    if (this.schedulerRunning) {
      return {
        skippedDueToLock: true,
        roiDate,
      };
    }

    this.schedulerRunning = true;
    try {
      if (typeof (this.prisma as { $transaction?: unknown }).$transaction === 'function') {
        return await this.prisma.$transaction(async (lockTx) => {
          if (typeof (lockTx as { $queryRaw?: unknown }).$queryRaw === 'function') {
            const rows = (await lockTx.$queryRaw`
              SELECT pg_try_advisory_xact_lock(${SCHEDULER_ADVISORY_LOCK_KEY}) AS locked
            `) as Array<{ locked: boolean }>;
            if (!rows?.[0]?.locked) {
              return {
                skippedDueToLock: true,
                roiDate,
              };
            }
          }

          return this.runAutoDailyRoiBatch({
            roiDate,
            actorId: systemActorId,
          });
          // The advisory xact lock is held by this transaction for the whole
          // batch; give it a generous timeout so long batches are not killed
          // by Prisma's 5s interactive-transaction default. The lock is
          // released automatically when this transaction commits/rolls back.
        }, { timeout: 30 * 60 * 1000, maxWait: 10_000 });
      }

      return await this.runAutoDailyRoiBatch({
        roiDate,
        actorId: systemActorId,
      });
    } finally {
      this.schedulerRunning = false;
    }
  }

  /**
   * Member Daily Spin (0.40% - 0.70%) once per member per day on Total Qualifying Investment.
   */
  async performDailySpin(params: {
    userId: string;
    roiDate?: string;
    actorId: string;
    spinBpsOverride?: number;
  }) {
    assertRealMoneyEnabled();
    const roiDate = params.roiDate ?? formatUtcDateKey(new Date());
    const bps =
      params.spinBpsOverride ?? randomInt(MIN_SPIN_BPS, MAX_SPIN_BPS + 1);

    if (bps < MIN_SPIN_BPS || bps > MAX_SPIN_BPS) {
      throw new BadRequestException(
        'Spin ROI must be between 0.40% and 0.70%.',
      );
    }

    // Demo test accounts (e.g. demo-member @rixos.local): allow unlimited
    // repeat spins for UI testing, but ROI is credited only once per day.
    // Repeat spins return today's existing cycle with zero new credit.
    let isDemoAccount = false;
    try {
      const demoUser =
        typeof this.prisma.user?.findUnique === 'function'
          ? await this.prisma.user.findUnique({
              where: { id: params.userId },
              select: { username: true, email: true, role: true },
            })
          : null;
      isDemoAccount =
        !!demoUser &&
        demoUser.role === Role.MEMBER &&
        (demoUser.username === 'demo-member' ||
          String(demoUser.username ?? '').toLowerCase().startsWith('demo-') ||
          String(demoUser.email ?? '').toLowerCase().endsWith('@rixos.local'));
    } catch {
      isDemoAccount = false;
    }

    if (isDemoAccount) {
      const existing = await this.prisma.spinCycle
        .findUnique({
          where: { userId_roiDate: { userId: params.userId, roiDate } },
        })
        .catch(() => null);
      if (existing) {
        const capSummary = await this.cappingService
          .getMemberCapSummary(params.userId)
          .catch(() => null);
        return {
          deduplicated: true,
          demoRepeat: true,
          spinCycle: existing,
          capResult: {
            deduplicated: true,
            creditedUsdt: '0.0000',
            overflowUsdt: '0.0000',
            cappedOut: capSummary?.remainingCapUsdt === '0.0000',
            capSummary,
          },
        };
      }
    }

    return this.creditDailyRoi({
      userId: params.userId,
      roiDate,
      roiSource: 'SPIN',
      bps,
      actorId: params.actorId,
      rejectIfAlreadyCredited: true,
      demoBypassEligibility: isDemoAccount,
    });
  }

  /**
   * Automatic 0.50% Daily ROI for all eligible members who have not spun on `roiDate`.
   * Processes each member independently inside per-member try/catch so one failure
   * never aborts the batch, and always writes a batch summary AuditLog.
   */
  async runAutoDailyRoiBatch(params: {
    roiDate?: string;
    actorId: string;
  }) {
    assertRealMoneyEnabled();
    const roiDate = params.roiDate ?? formatUtcDateKey(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(roiDate)) {
      throw new BadRequestException('roiDate must be YYYY-MM-DD.');
    }

    const activeUsers = await this.prisma.user.findMany({
      where: {
        isActive: true,
        isRoiBlocked: false,
        // Auto ROI follows the same eligibility rule as manual spin:
        // an ACTIVE package whose nextSpinAt has been reached.
        packages: { some: { status: 'ACTIVE', nextSpinAt: { lte: new Date() } } },
        spinCycles: { none: { roiDate } },
      },
      select: { id: true },
    });

    const successfulMembers: string[] = [];
    const skippedMembers: string[] = [];
    const failedMembers: Array<{ userId: string; error: string }> = [];
    let cappedCount = 0;

    for (const u of activeUsers) {
      try {
        const result = await this.creditDailyRoi({
          userId: u.id,
          roiDate,
          roiSource: 'AUTO_ROI',
          bps: AUTO_ROI_BPS,
          actorId: params.actorId,
          rejectIfAlreadyCredited: false,
        });
        if (result.deduplicated) {
          skippedMembers.push(u.id);
        } else {
          successfulMembers.push(u.id);
          if (result.capResult.cappedOut) {
            cappedCount += 1;
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        failedMembers.push({ userId: u.id, error: message });
        this.logger.error(
          `Auto Daily ROI failed for user ${u.id} on ${roiDate}: ${message}`,
        );
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: params.actorId,
        action: 'AUTO_DAILY_ROI_BATCH_COMPLETED',
        targetType: 'SpinCycle',
        targetId: roiDate,
        afterState: {
          roiDate,
          eligibleCount: activeUsers.length,
          creditedCount: successfulMembers.length,
          skippedCount: skippedMembers.length,
          failedCount: failedMembers.length,
          cappedCount,
          successfulMembers,
          skippedMembers,
          failedMembers,
        },
        reason: `Automatic 0.50% daily ROI batch for ${roiDate}`,
      },
    });

    return {
      roiDate,
      eligibleCount: activeUsers.length,
      creditedCount: successfulMembers.length,
      skippedCount: skippedMembers.length,
      failedCount: failedMembers.length,
      cappedCount,
      successfulMembers,
      skippedMembers,
      failedMembers,
    };
  }

  async getMySpinHistory(userId: string) {
    return this.prisma.spinCycle.findMany({
      where: { userId },
      orderBy: { spunAt: 'desc' },
    });
  }

  private async resolveActualCreditedFromLedger(
    client: Prisma.TransactionClient | PrismaService,
    lockKey: string,
  ): Promise<{ creditedUsdt: string; overflowUsdt: string }> {
    const creditedLedger = await client.incomeLedger.findUnique({
      where: { lockKey },
    });
    if (creditedLedger) {
      return {
        creditedUsdt: creditedLedger.incomeAmount.toString(),
        overflowUsdt: creditedLedger.capAppliedAmount.toString(),
      };
    }

    const overflowLedger = await client.incomeLedger.findUnique({
      where: { lockKey: `${lockKey}:overflow` },
    });
    if (overflowLedger) {
      return {
        creditedUsdt: '0.0000',
        overflowUsdt: overflowLedger.incomeAmount.toString(),
      };
    }

    return {
      creditedUsdt: '0.0000',
      overflowUsdt: '0.0000',
    };
  }

  private async creditDailyRoi(params: {
    userId: string;
    roiDate: string;
    roiSource: DailyRoiSource;
    bps: number;
    actorId: string;
    rejectIfAlreadyCredited: boolean;
    demoBypassEligibility?: boolean;
  }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(params.roiDate)) {
      throw new BadRequestException('roiDate must be YYYY-MM-DD.');
    }

    try {
      return await runSerializableWithRetry(this.prisma, async (tx) => {
        if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
          await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${params.userId} FOR UPDATE`;
        }

        const existing = await tx.spinCycle.findUnique({
          where: {
            userId_roiDate: {
              userId: params.userId,
              roiDate: params.roiDate,
            },
          },
        });

        if (existing) {
          if (params.rejectIfAlreadyCredited) {
            throw new ConflictException(
              `Daily ROI already credited for ${params.roiDate} via ${existing.roiSource}.`,
            );
          }
          const [capSummary, actualAmounts] = await Promise.all([
            this.cappingService.getMemberCapSummary(params.userId, tx),
            this.resolveActualCreditedFromLedger(tx, existing.idempotencyKey),
          ]);
          return {
            deduplicated: true,
            spinCycle: existing,
            capResult: {
              deduplicated: true,
              creditedUsdt: actualAmounts.creditedUsdt,
              overflowUsdt: actualAmounts.overflowUsdt,
              cappedOut: capSummary.remainingCapUsdt === '0.0000',
              capSummary,
            },
          };
        }

        const user = await tx.user.findUnique({
          where: { id: params.userId },
          select: { id: true, isActive: true, isRoiBlocked: true },
        });
        if (!user || !user.isActive) {
          throw new NotFoundException('Active member not found.');
        }
        if (user.isRoiBlocked) {
          throw new BadRequestException('ROI is blocked for this account. Please contact support.');
        }

        // Sum ONLY ACTIVE packages so upgraded/closed old packages are never double-counted.
        const activePackages = await tx.memberPackage.findMany({
          where: { userId: params.userId, status: 'ACTIVE' },
          orderBy: { activatedAt: 'asc' },
          select: { id: true, amountUsdt: true, nextSpinAt: true },
        });

        if (activePackages.length === 0) {
          throw new BadRequestException(
            'No active qualifying packages found for Daily ROI.',
          );
        }

        // Rev 9 unified eligibility: spin only when now >= nextSpinAt of the
        // earliest due ACTIVE package (once-per-day dedupe above still applies).
        const now = new Date();
        const earliestNextSpinAt = activePackages.reduce<Date | null>((earliest, pkg) => {
          const candidate = pkg.nextSpinAt ? new Date(pkg.nextSpinAt) : null;
          if (!candidate || Number.isNaN(candidate.getTime())) return earliest;
          return earliest === null || candidate < earliest ? candidate : earliest;
        }, null);
        if (!params.demoBypassEligibility && earliestNextSpinAt && now.getTime() < earliestNextSpinAt.getTime()) {
          throw new BadRequestException(
            `Daily spin is not yet available. Next spin at ${earliestNextSpinAt.toISOString()}.`,
          );
        }

        const totalActiveScaled = activePackages.reduce(
          (sum, pkg) => sum + parsePositiveUsdt4(pkg.amountUsdt.toString()),
          0n,
        );
        const qualifyingStr = formatUsdt4(totalActiveScaled);
        const requestedRoiStr = computeDailyRoiAmount4(
          qualifyingStr,
          params.bps,
        );
        const roiPctStr = (params.bps / 100).toFixed(2);

        const priorCount = await tx.spinCycle.count({
          where: { userId: params.userId },
        });
        const nextSpinAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const idempotencyKey = `daily-roi:${params.userId}:${params.roiDate}`;

        const spinCycle = await tx.spinCycle.create({
          data: {
            userId: params.userId,
            packageId: activePackages.length === 1 ? activePackages[0].id : null,
            cycleNumber: priorCount + 1,
            roiDate: params.roiDate,
            roiSource: params.roiSource,
            qualifyingInvestmentUsdt: qualifyingStr,
            roiPct: roiPctStr,
            roiAmount: requestedRoiStr,
            isAutoCron: params.roiSource === 'AUTO_ROI',
            idempotencyKey,
            nextSpinAt,
          },
        });

        const capResult = await this.cappingService.applyIncomeWithCap(
          {
            userId: params.userId,
            memberPackageId:
              activePackages.length === 1 ? activePackages[0].id : null,
            spinCycleId: spinCycle.id,
            incomeType: 'PERSONAL_ROI',
            targetWalletField: 'personalRoiWallet',
            requestedAmountUsdt: requestedRoiStr,
            lockKey: idempotencyKey,
            actorId: params.actorId,
            reason: `Daily ${params.roiSource} (${roiPctStr}%) on ${qualifyingStr} USDT for ${params.roiDate}`,
          },
          tx,
        );

        // Differential + Same-Rank Extra are calculated on the member's ACTUAL
        // credited Daily ROI amount (post-cap), inside the same transaction so
        // spin, ROI credit, and upline streams commit or roll back together.
        if (capResult.creditedUsdt !== '0.0000') {
          const streamMemberPackageId =
            activePackages.length === 1 ? activePackages[0].id : null;
          await this.differentialIncomeService.distributeOnEligibleRoi(
            {
              downlineUserId: params.userId,
              eligibleRoiBaseUsdt: capResult.creditedUsdt,
              spinCycleId: spinCycle.id,
              memberPackageId: streamMemberPackageId,
              referenceKey: idempotencyKey,
              actorId: params.actorId,
            },
            tx,
          );
          await this.sameRankExtraService.creditIfDirectSameRank(
            {
              downlineUserId: params.userId,
              eligibleRoiBaseUsdt: capResult.creditedUsdt,
              spinCycleId: spinCycle.id,
              memberPackageId: streamMemberPackageId,
              referenceKey: idempotencyKey,
              actorId: params.actorId,
            },
            tx,
          );
          await this.generationIncomeService.distributeOnSpinCycle(
            {
              spinCycleId: spinCycle.id,
              downlineUserId: params.userId,
              downlinePackageId: streamMemberPackageId,
              roiAmountUsdt: capResult.creditedUsdt,
              actorId: params.actorId,
            },
            tx,
          );
        }

        return {
          deduplicated: false,
          spinCycle,
          capResult,
        };
      });
    } catch (error) {
      if (
        !params.rejectIfAlreadyCredited &&
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        const existing = await this.prisma.spinCycle.findUniqueOrThrow({
          where: {
            userId_roiDate: {
              userId: params.userId,
              roiDate: params.roiDate,
            },
          },
        });
        const [capSummary, actualAmounts] = await Promise.all([
          this.cappingService.getMemberCapSummary(params.userId),
          this.resolveActualCreditedFromLedger(
            this.prisma,
            existing.idempotencyKey,
          ),
        ]);
        return {
          deduplicated: true,
          spinCycle: existing,
          capResult: {
            deduplicated: true,
            creditedUsdt: actualAmounts.creditedUsdt,
            overflowUsdt: actualAmounts.overflowUsdt,
            cappedOut: capSummary.remainingCapUsdt === '0.0000',
            capSummary,
          },
        };
      }
      throw error;
    }
  }
}
