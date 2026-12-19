import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateDoubleEntryBatchInput,
  DoubleEntryBatchResult,
  MAX_DECIMAL_18_4_SCALED,
  formatUsdt4,
  parsePositiveUsdt4,
} from './double-entry.types';

interface NormalizedJournalLine {
  lineNumber: number;
  debitAccount: string | null;
  creditAccount: string | null;
  amountScaled: bigint;
  amountStr: string;
}

const MAX_SERIALIZATION_RETRIES = 3;

@Injectable()
export class DoubleEntryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Atomically records a balanced DoubleEntryBatch, its DoubleEntryJournal lines,
   * and an AuditLog entry inside a Serializable transaction.
   * Retries boundedly on Prisma P2034 / PostgreSQL 40001 serialization failures
   * when this service owns the transaction.
   */
  async recordBatch(
    input: CreateDoubleEntryBatchInput,
    existingTx?: Prisma.TransactionClient,
  ): Promise<DoubleEntryBatchResult> {
    const validated = this.validateAndNormalize(input);

    const runInTx = async (tx: Prisma.TransactionClient): Promise<DoubleEntryBatchResult> => {
      const existing = await tx.doubleEntryBatch.findUnique({
        where: { idempotencyKey: validated.idempotencyKey },
        include: { entries: { orderBy: { lineNumber: 'asc' } } },
      });

      if (existing) {
        this.assertIdempotentPayloadMatch(existing, validated);
        return { batch: existing, deduplicated: true };
      }

      const batch = await tx.doubleEntryBatch.create({
        data: {
          batchType: validated.batchType,
          referenceType: validated.referenceType,
          referenceId: validated.referenceId,
          idempotencyKey: validated.idempotencyKey,
          totalDebit: validated.totalDebitStr,
          totalCredit: validated.totalCreditStr,
          isBalanced: true,
          entries: {
            create: validated.lines.map((line) => ({
              lineNumber: line.lineNumber,
              debitAccount: line.debitAccount,
              creditAccount: line.creditAccount,
              amount: line.amountStr,
            })),
          },
        },
        include: {
          entries: { orderBy: { lineNumber: 'asc' } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: validated.actorId,
          action: 'DOUBLE_ENTRY_BATCH_CREATED',
          targetType: 'DoubleEntryBatch',
          targetId: batch.id,
          afterState: {
            batchType: validated.batchType,
            referenceType: validated.referenceType,
            referenceId: validated.referenceId,
            idempotencyKey: validated.idempotencyKey,
            totalDebit: validated.totalDebitStr,
            totalCredit: validated.totalCreditStr,
            isBalanced: true,
            entryCount: validated.lines.length,
          },
          reason: input.reason ?? null,
          ipAddress: input.ipAddress ?? null,
        },
      });

      return { batch, deduplicated: false };
    };

    if (existingTx) {
      return runInTx(existingTx);
    }

    for (let attempt = 0; attempt <= MAX_SERIALIZATION_RETRIES; attempt++) {
      try {
        return await this.prisma.$transaction(runInTx, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error: unknown) {
        if (this.isUniqueConstraintError(error)) {
          const existing = await this.prisma.doubleEntryBatch.findUnique({
            where: { idempotencyKey: validated.idempotencyKey },
            include: { entries: { orderBy: { lineNumber: 'asc' } } },
          });
          if (existing) {
            this.assertIdempotentPayloadMatch(existing, validated);
            return { batch: existing, deduplicated: true };
          }
        }

        if (this.isSerializationError(error) && attempt < MAX_SERIALIZATION_RETRIES) {
          continue;
        }

        throw error;
      }
    }

    throw new ConflictException('Exhausted serialization retries while recording DoubleEntryBatch.');
  }

  async getBatchByIdempotencyKey(idempotencyKey: string) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException('idempotencyKey is required.');
    }
    return this.prisma.doubleEntryBatch.findUnique({
      where: { idempotencyKey: idempotencyKey.trim() },
      include: { entries: { orderBy: { lineNumber: 'asc' } } },
    });
  }

  private validateAndNormalize(input: CreateDoubleEntryBatchInput) {
    const batchType = input.batchType?.trim();
    const referenceType = input.referenceType?.trim();
    const referenceId = input.referenceId?.trim();
    const idempotencyKey = input.idempotencyKey?.trim();
    const actorId = input.actorId?.trim();

    if (!batchType || !referenceType || !referenceId || !idempotencyKey || !actorId) {
      throw new BadRequestException(
        'batchType, referenceType, referenceId, idempotencyKey, and actorId are required.',
      );
    }

    if (!Array.isArray(input.entries) || input.entries.length < 2) {
      throw new BadRequestException('At least two journal entries (debit and credit) are required.');
    }

    let totalDebitScaled = 0n;
    let totalCreditScaled = 0n;
    const lines: NormalizedJournalLine[] = [];

    input.entries.forEach((entry, idx) => {
      const debit = entry.debitAccount?.trim() || null;
      const credit = entry.creditAccount?.trim() || null;

      if ((debit === null && credit === null) || (debit !== null && credit !== null)) {
        throw new BadRequestException(
          `Journal line ${idx + 1} must specify exactly one of debitAccount or creditAccount.`,
        );
      }

      let amountScaled: bigint;
      try {
        amountScaled = parsePositiveUsdt4(entry.amount);
      } catch (err: unknown) {
        throw new BadRequestException(err instanceof Error ? err.message : 'Invalid amount.');
      }

      if (debit !== null) {
        totalDebitScaled += amountScaled;
      } else {
        totalCreditScaled += amountScaled;
      }

      if (totalDebitScaled > MAX_DECIMAL_18_4_SCALED || totalCreditScaled > MAX_DECIMAL_18_4_SCALED) {
        throw new BadRequestException('Batch total exceeds PostgreSQL DECIMAL(18,4) maximum.');
      }

      lines.push({
        lineNumber: idx + 1,
        debitAccount: debit,
        creditAccount: credit,
        amountScaled,
        amountStr: formatUsdt4(amountScaled),
      });
    });

    if (totalDebitScaled <= 0n || totalCreditScaled <= 0n) {
      throw new BadRequestException('Batch must contain positive debit and credit totals.');
    }

    if (totalDebitScaled !== totalCreditScaled) {
      throw new BadRequestException(
        `Unbalanced DoubleEntryBatch: totalDebit (${formatUsdt4(totalDebitScaled)}) !== totalCredit (${formatUsdt4(totalCreditScaled)}).`,
      );
    }

    return {
      batchType,
      referenceType,
      referenceId,
      idempotencyKey,
      actorId,
      totalDebitStr: formatUsdt4(totalDebitScaled),
      totalCreditStr: formatUsdt4(totalCreditScaled),
      lines,
    };
  }

  private assertIdempotentPayloadMatch(
    existing: {
      batchType: string;
      referenceType: string;
      referenceId: string;
      totalDebit: Prisma.Decimal | string | number;
      totalCredit: Prisma.Decimal | string | number;
      entries: Array<{
        lineNumber: number;
        debitAccount: string | null;
        creditAccount: string | null;
        amount: Prisma.Decimal | string | number;
      }>;
    },
    incoming: {
      batchType: string;
      referenceType: string;
      referenceId: string;
      totalDebitStr: string;
      totalCreditStr: string;
      lines: NormalizedJournalLine[];
    },
  ): void {
    const sameMetadata =
      existing.batchType === incoming.batchType &&
      existing.referenceType === incoming.referenceType &&
      existing.referenceId === incoming.referenceId;

    const existingDebit = formatUsdt4(parsePositiveUsdt4(existing.totalDebit.toString()));
    const existingCredit = formatUsdt4(parsePositiveUsdt4(existing.totalCredit.toString()));
    const sameTotals =
      existingDebit === incoming.totalDebitStr && existingCredit === incoming.totalCreditStr;

    const sortedExistingEntries = [...existing.entries].sort(
      (a, b) => a.lineNumber - b.lineNumber,
    );

    const sameEntries =
      sortedExistingEntries.length === incoming.lines.length &&
      sortedExistingEntries.every((existingLine, idx) => {
        const incomingLine = incoming.lines[idx];
        const existingAmount = formatUsdt4(parsePositiveUsdt4(existingLine.amount.toString()));
        return (
          existingLine.lineNumber === incomingLine.lineNumber &&
          (existingLine.debitAccount ?? null) === incomingLine.debitAccount &&
          (existingLine.creditAccount ?? null) === incomingLine.creditAccount &&
          existingAmount === incomingLine.amountStr
        );
      });

    if (!sameMetadata || !sameTotals || !sameEntries) {
      throw new ConflictException(
        'Idempotency key already used with different batch metadata, totals, or journal lines.',
      );
    }
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    );
  }

  private isSerializationError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }
    const errObj = error as { code?: string; message?: string; meta?: { code?: string } };
    return (
      errObj.code === 'P2034' ||
      errObj.meta?.code === '40001' ||
      errObj.meta?.code === '40P01' ||
      (typeof errObj.message === 'string' &&
        (errObj.message.includes('deadlock detected') ||
          errObj.message.includes('write conflict or a deadlock')))
    );
  }
}
