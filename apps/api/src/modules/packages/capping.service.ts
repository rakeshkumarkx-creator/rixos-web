import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IncomeType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DoubleEntryService } from '../double-entry/double-entry.service';
import {
  formatUsdt4,
  parsePositiveUsdt4,
} from '../double-entry/double-entry.types';
import { runSerializableWithRetry } from './serializable-retry.helper';

export type CapTargetWalletField =
  | 'personalRoiWallet'
  | 'directLevelWallet'
  | 'differentialWallet'
  | 'sameRankExtraWallet'
  | 'rewardPoolWallet';

const WALLET_ACCOUNT_BY_FIELD: Record<CapTargetWalletField, string> = {
  personalRoiWallet: 'PERSONAL_ROI',
  directLevelWallet: 'DIRECT_LEVEL',
  differentialWallet: 'DIFFERENTIAL',
  sameRankExtraWallet: 'SAME_RANK_EXTRA',
  rewardPoolWallet: 'REWARD_POOL',
};

export interface MemberCapSummary {
  userId: string;
  isWorking: boolean;
  activeDirectCount: number;
  capMultiplier: string;
  combinedInvestmentUsdt: string;
  maxCapUsdt: string;
  roiCapConsumedUsdt: string;
  workingCapConsumedUsdt: string;
  totalConsumedForCapUsdt: string;
  remainingCapUsdt: string;
}

export interface ApplyIncomeWithCapInput {
  userId: string;
  memberPackageId?: string | null;
  spinCycleId?: string | null;
  incomeType: Exclude<IncomeType, 'CAPPED_OVERFLOW'>;
  targetWalletField: CapTargetWalletField;
  requestedAmountUsdt: string;
  lockKey: string;
  actorId: string;
  reason?: string;
}

export interface ApplyIncomeWithCapResult {
  deduplicated: boolean;
  creditedUsdt: string;
  overflowUsdt: string;
  cappedOut: boolean;
  capSummary: MemberCapSummary;
}

export function parseNonNegativeUsdt4(value: string | number | Prisma.Decimal): bigint {
  const str = typeof value === 'object' ? value.toString() : String(value).trim();
  if (/^0(\.0+)?$/.test(str)) {
    return 0n;
  }
  return parsePositiveUsdt4(str);
}

export function computeMemberCapState(params: {
  userId: string;
  isWorking: boolean;
  activeDirectCount: number;
  combinedInvestmentUsdt: string | number | Prisma.Decimal;
  roiCapConsumedUsdt: string | number | Prisma.Decimal;
  workingCapConsumedUsdt: string | number | Prisma.Decimal;
}): {
  summary: MemberCapSummary;
  combinedInvestmentScaled: bigint;
  maxCapScaled: bigint;
  roiConsumedScaled: bigint;
  workingConsumedScaled: bigint;
  consumedForCapScaled: bigint;
  remainingCapScaled: bigint;
} {
  const combinedInvestmentScaled = parseNonNegativeUsdt4(params.combinedInvestmentUsdt);
  const roiConsumedScaled = parseNonNegativeUsdt4(params.roiCapConsumedUsdt);
  const workingConsumedScaled = parseNonNegativeUsdt4(params.workingCapConsumedUsdt);

  const multiplier = params.isWorking ? 5n : 3n;
  const maxCapScaled = combinedInvestmentScaled * multiplier;

  // Non-Working 3X cap: ONLY PERSONAL_ROI consumes the 3X cap.
  // Working 5X cap: ALL applicable income streams (ROI + working) consume 5X without resetting history.
  const consumedForCapScaled = params.isWorking
    ? roiConsumedScaled + workingConsumedScaled
    : roiConsumedScaled;

  const remainingCapScaled =
    maxCapScaled > consumedForCapScaled ? maxCapScaled - consumedForCapScaled : 0n;

  return {
    summary: {
      userId: params.userId,
      isWorking: params.isWorking,
      activeDirectCount: params.activeDirectCount,
      capMultiplier: params.isWorking ? '5.00' : '3.00',
      combinedInvestmentUsdt: formatUsdt4(combinedInvestmentScaled),
      maxCapUsdt: formatUsdt4(maxCapScaled),
      roiCapConsumedUsdt: formatUsdt4(roiConsumedScaled),
      workingCapConsumedUsdt: formatUsdt4(workingConsumedScaled),
      totalConsumedForCapUsdt: formatUsdt4(consumedForCapScaled),
      remainingCapUsdt: formatUsdt4(remainingCapScaled),
    },
    combinedInvestmentScaled,
    maxCapScaled,
    roiConsumedScaled,
    workingConsumedScaled,
    consumedForCapScaled,
    remainingCapScaled,
  };
}

@Injectable()
export class CappingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doubleEntryService: DoubleEntryService,
  ) {}

  async getMemberCapSummary(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<MemberCapSummary> {
    const client = tx ?? this.prisma;
    const user = await client.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isWorking: true,
        activeDirectCount: true,
        combinedInvestmentUsdt: true,
        roiCapConsumedUsdt: true,
        workingCapConsumedUsdt: true,
      },
    });
    if (!user) {
      throw new NotFoundException(`User ${userId} not found.`);
    }
    return computeMemberCapState({
      userId: user.id,
      isWorking: user.isWorking,
      activeDirectCount: user.activeDirectCount,
      combinedInvestmentUsdt: user.combinedInvestmentUsdt,
      roiCapConsumedUsdt: user.roiCapConsumedUsdt,
      workingCapConsumedUsdt: user.workingCapConsumedUsdt,
    }).summary;
  }

  /**
   * Atomically evaluates member-level combined 3X/5X capping, credits the allowed
   * portion via DoubleEntryService + Wallet + IncomeLedger, logs CAPPED_OVERFLOW
   * (including 100% overflow cases), and marks active packages CAPPED if remaining cap is 0.
   */
  async applyIncomeWithCap(
    input: ApplyIncomeWithCapInput,
    existingTx?: Prisma.TransactionClient,
  ): Promise<ApplyIncomeWithCapResult> {
    const requestedScaled = parsePositiveUsdt4(input.requestedAmountUsdt);
    if (!input.lockKey?.trim()) {
      throw new BadRequestException('lockKey is required.');
    }

    const execute = async (
      tx: Prisma.TransactionClient,
    ): Promise<ApplyIncomeWithCapResult> => {
      // Acquire User row lock FIRST so concurrent same-lockKey or same-user credits serialize cleanly.
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${input.userId} FOR UPDATE`;
      }

      const existingLedger = await tx.incomeLedger.findUnique({
        where: { lockKey: input.lockKey },
      });
      if (existingLedger) {
        const summary = await this.getMemberCapSummary(input.userId, tx);
        return {
          deduplicated: true,
          creditedUsdt: existingLedger.incomeAmount.toString(),
          overflowUsdt: existingLedger.capAppliedAmount.toString(),
          cappedOut: summary.remainingCapUsdt === '0.0000',
          capSummary: summary,
        };
      }

      const existingOverflow = await tx.incomeLedger.findUnique({
        where: { lockKey: `${input.lockKey}:overflow` },
      });
      if (existingOverflow) {
        const summary = await this.getMemberCapSummary(input.userId, tx);
        return {
          deduplicated: true,
          creditedUsdt: '0.0000',
          overflowUsdt: existingOverflow.incomeAmount.toString(),
          cappedOut: summary.remainingCapUsdt === '0.0000',
          capSummary: summary,
        };
      }

      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: {
          id: true,
          isWorking: true,
          activeDirectCount: true,
          combinedInvestmentUsdt: true,
          roiCapConsumedUsdt: true,
          workingCapConsumedUsdt: true,
        },
      });
      if (!user) {
        throw new NotFoundException(`User ${input.userId} not found.`);
      }

      const capState = computeMemberCapState({
        userId: user.id,
        isWorking: user.isWorking,
        activeDirectCount: user.activeDirectCount,
        combinedInvestmentUsdt: user.combinedInvestmentUsdt,
        roiCapConsumedUsdt: user.roiCapConsumedUsdt,
        workingCapConsumedUsdt: user.workingCapConsumedUsdt,
      });

      const isPersonalRoi = input.incomeType === 'PERSONAL_ROI';
      // Non-Working 3X cap only restricts PERSONAL_ROI; other streams do not consume 3X cap.
      const subjectToCap = user.isWorking || isPersonalRoi;

      const creditedScaled = subjectToCap
        ? requestedScaled <= capState.remainingCapScaled
          ? requestedScaled
          : capState.remainingCapScaled
        : requestedScaled;
      const overflowScaled = requestedScaled - creditedScaled;

      const creditedStr = formatUsdt4(creditedScaled);
      const overflowStr = formatUsdt4(overflowScaled);

      const newRoiConsumed = isPersonalRoi
        ? capState.roiConsumedScaled + creditedScaled
        : capState.roiConsumedScaled;
      const newWorkingConsumed = !isPersonalRoi
        ? capState.workingConsumedScaled + creditedScaled
        : capState.workingConsumedScaled;

      let doubleEntryBatchId: string | null = null;

      if (creditedScaled > 0n) {
        const walletAccount = WALLET_ACCOUNT_BY_FIELD[input.targetWalletField];
        const batchResult = await this.doubleEntryService.recordBatch(
          {
            batchType: `INCOME_${input.incomeType}`,
            referenceType: 'INCOME_LEDGER',
            referenceId: input.lockKey,
            idempotencyKey: `income:batch:${input.lockKey}`,
            actorId: input.actorId,
            reason: input.reason ?? `${input.incomeType} credit`,
            entries: [
              {
                debitAccount: 'SYSTEM:INCOME_POOL',
                amount: creditedStr,
              },
              {
                creditAccount: `WALLET:${input.userId}:${walletAccount}`,
                amount: creditedStr,
              },
            ],
          },
          tx,
        );
        doubleEntryBatchId = (batchResult.batch as { id: string }).id;

        await tx.wallet.upsert({
          where: { userId: input.userId },
          update: {
            [input.targetWalletField]: { increment: creditedStr },
          },
          create: {
            userId: input.userId,
            [input.targetWalletField]: creditedStr,
          },
        });

        await tx.incomeLedger.create({
          data: {
            memberId: input.userId,
            memberPackageId: input.memberPackageId ?? null,
            doubleEntryBatchId,
            spinCycleId: input.spinCycleId ?? null,
            capMultiplierSnapshot: capState.summary.capMultiplier,
            capAppliedAmount: overflowStr,
            incomeType: input.incomeType,
            incomeAmount: creditedStr,
            entryStatus: 'CREDITED',
            lockKey: input.lockKey,
          },
        });

        await tx.user.update({
          where: { id: input.userId },
          data: {
            roiCapConsumedUsdt: formatUsdt4(newRoiConsumed),
            workingCapConsumedUsdt: formatUsdt4(newWorkingConsumed),
          },
        });
      }

      // Record all uncredited amounts as CAPPED_OVERFLOW (including 100% overflow cases).
      if (overflowScaled > 0n) {
        await tx.incomeLedger.create({
          data: {
            memberId: input.userId,
            memberPackageId: input.memberPackageId ?? null,
            doubleEntryBatchId,
            spinCycleId: input.spinCycleId ?? null,
            capMultiplierSnapshot: capState.summary.capMultiplier,
            capAppliedAmount: overflowStr,
            incomeType: 'CAPPED_OVERFLOW',
            incomeAmount: overflowStr,
            entryStatus: 'CAPPED',
            qualificationStatus: `Overflow from ${input.incomeType}`,
            lockKey: `${input.lockKey}:overflow`,
          },
        });
      }

      const updatedState = computeMemberCapState({
        userId: user.id,
        isWorking: user.isWorking,
        activeDirectCount: user.activeDirectCount,
        combinedInvestmentUsdt: user.combinedInvestmentUsdt,
        roiCapConsumedUsdt: formatUsdt4(newRoiConsumed),
        workingCapConsumedUsdt: formatUsdt4(newWorkingConsumed),
      });

      const cappedOut =
        subjectToCap && updatedState.remainingCapScaled === 0n;

      if (cappedOut) {
        await tx.memberPackage.updateMany({
          where: { userId: input.userId, status: 'ACTIVE' },
          data: { status: 'CAPPED', cappedAt: new Date() },
        });
      }

      return {
        deduplicated: false,
        creditedUsdt: creditedStr,
        overflowUsdt: overflowStr,
        cappedOut,
        capSummary: updatedState.summary,
      };
    };

    if (existingTx) {
      return execute(existingTx);
    }

    return runSerializableWithRetry(this.prisma, execute);
  }
}
