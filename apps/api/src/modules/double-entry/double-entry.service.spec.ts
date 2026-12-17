import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DoubleEntryService } from './double-entry.service';

interface MockBatchRow {
  id: string;
  batchType: string;
  referenceType: string;
  referenceId: string;
  idempotencyKey: string;
  totalDebit: string;
  totalCredit: string;
  isBalanced: boolean;
  entries: Array<{
    id: string;
    batchId: string;
    lineNumber: number;
    debitAccount: string | null;
    creditAccount: string | null;
    amount: string;
  }>;
}

interface MockAuditRow {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string | null;
  afterState: unknown;
}

function createTransactionalMockPrisma(options?: {
  failOnAuditCreate?: boolean;
  p2002OnAttempt?: number;
  p2034Count?: number;
  preSeedCommittedOnP2002?: MockBatchRow;
  preSeedCommittedOnRetry?: { attempt: number; row: MockBatchRow };
}) {
  let batches: MockBatchRow[] = [];
  let audits: MockAuditRow[] = [];
  let seq = 1;
  let txAttempts = 0;
  let p2034Remaining = options?.p2034Count ?? 0;
  let lastIsolationLevel: unknown = null;

  const makeTxClient = (
    txBatches: MockBatchRow[],
    txAudits: MockAuditRow[],
    attemptNumber: number,
  ) => ({
    doubleEntryBatch: {
      findUnique: async ({ where }: { where: { idempotencyKey: string } }) => {
        return txBatches.find((b) => b.idempotencyKey === where.idempotencyKey) ?? null;
      },
      create: async ({
        data,
      }: {
        data: {
          batchType: string;
          referenceType: string;
          referenceId: string;
          idempotencyKey: string;
          totalDebit: string;
          totalCredit: string;
          isBalanced: boolean;
          entries: {
            create: Array<{
              lineNumber: number;
              debitAccount: string | null;
              creditAccount: string | null;
              amount: string;
            }>;
          };
        };
      }) => {
        if (options?.p2002OnAttempt === attemptNumber) {
          if (options.preSeedCommittedOnP2002) {
            batches.push(structuredClone(options.preSeedCommittedOnP2002));
          }
          throw { code: 'P2002' };
        }
        const batchId = `batch-${seq++}`;
        const row: MockBatchRow = {
          id: batchId,
          batchType: data.batchType,
          referenceType: data.referenceType,
          referenceId: data.referenceId,
          idempotencyKey: data.idempotencyKey,
          totalDebit: data.totalDebit,
          totalCredit: data.totalCredit,
          isBalanced: data.isBalanced,
          entries: data.entries.create.map((e) => ({
            id: `journal-${seq++}`,
            batchId,
            lineNumber: e.lineNumber,
            debitAccount: e.debitAccount,
            creditAccount: e.creditAccount,
            amount: e.amount,
          })),
        };
        txBatches.push(row);
        return row;
      },
    },
    auditLog: {
      create: async ({
        data,
      }: {
        data: {
          actorId: string;
          action: string;
          targetType: string;
          targetId?: string;
          afterState?: unknown;
        };
      }) => {
        if (options?.failOnAuditCreate) {
          throw new Error('Simulated DB failure during AuditLog insert');
        }
        const audit: MockAuditRow = {
          id: `audit-${seq++}`,
          actorId: data.actorId,
          action: data.action,
          targetType: data.targetType,
          targetId: data.targetId ?? null,
          afterState: data.afterState,
        };
        txAudits.push(audit);
        return audit;
      },
    },
  });

  const prisma = {
    doubleEntryBatch: {
      findUnique: async ({ where }: { where: { idempotencyKey: string } }) => {
        return batches.find((b) => b.idempotencyKey === where.idempotencyKey) ?? null;
      },
    },
    $transaction: async <T>(
      fn: (tx: unknown) => Promise<T>,
      opts?: { isolationLevel?: unknown },
    ): Promise<T> => {
      txAttempts++;
      lastIsolationLevel = opts?.isolationLevel ?? null;

      if (
        options?.preSeedCommittedOnRetry &&
        txAttempts === options.preSeedCommittedOnRetry.attempt
      ) {
        batches.push(structuredClone(options.preSeedCommittedOnRetry.row));
      }

      if (p2034Remaining > 0) {
        p2034Remaining--;
        throw { code: 'P2034', meta: { code: '40001' } };
      }

      const stagedBatches = structuredClone(batches);
      const stagedAudits = structuredClone(audits);
      const result = await fn(makeTxClient(stagedBatches, stagedAudits, txAttempts));
      batches = stagedBatches;
      audits = stagedAudits;
      return result;
    },
    _makeTxClient: () => makeTxClient(batches, audits, 0),
    _state: () => ({ batches, audits, lastIsolationLevel, txAttempts }),
  };

  return prisma;
}

describe('DoubleEntryService (Stage 2B Unit & Mock-Transactional Tests)', () => {
  it('records a balanced multi-line batch inside a Serializable transaction with AuditLog', async () => {
    const mockPrisma = createTransactionalMockPrisma();
    const service = new DoubleEntryService(mockPrisma as never);

    const res = await service.recordBatch({
      batchType: 'WITHDRAWAL_SPLIT',
      referenceType: 'WITHDRAWAL_REQUEST',
      referenceId: 'wd-001',
      idempotencyKey: 'wd:split:001',
      actorId: 'admin-1',
      reason: 'Stage 2B mock test',
      entries: [
        { debitAccount: 'WALLET:user1:MAIN_USDT', amount: '100.0000' },
        { creditAccount: 'SYSTEM:WITHDRAWAL_PENDING', amount: '90.0000' },
        { creditAccount: 'SYSTEM:COMPANY_FEE', amount: '5.0000' },
        { creditAccount: 'SYSTEM:CHAMPION_POOL', amount: '5.0000' },
      ],
    });

    assert.equal(res.deduplicated, false);
    const batch = res.batch as MockBatchRow;
    assert.equal(batch.totalDebit, '100.0000');
    assert.equal(batch.totalCredit, '100.0000');
    assert.equal(batch.isBalanced, true);
    assert.equal(batch.entries.length, 4);
    assert.deepEqual(
      batch.entries.map((e) => e.lineNumber),
      [1, 2, 3, 4],
    );

    const state = mockPrisma._state();
    assert.equal(state.lastIsolationLevel, Prisma.TransactionIsolationLevel.Serializable);
    assert.equal(state.batches.length, 1);
    assert.equal(state.audits.length, 1);
    assert.equal(state.audits[0].action, 'DOUBLE_ENTRY_BATCH_CREATED');
  });

  it('rejects unbalanced entries before touching the database', async () => {
    const mockPrisma = createTransactionalMockPrisma();
    const service = new DoubleEntryService(mockPrisma as never);

    await assert.rejects(
      () =>
        service.recordBatch({
          batchType: 'DEPOSIT_CREDIT',
          referenceType: 'DEPOSIT_REQUEST',
          referenceId: 'dep-001',
          idempotencyKey: 'dep:001',
          actorId: 'system',
          entries: [
            { debitAccount: 'SYSTEM:BSC_TREASURY', amount: '100.0000' },
            { creditAccount: 'WALLET:user1:MAIN_USDT', amount: '99.9999' },
          ],
        }),
      (err: unknown) =>
        err instanceof BadRequestException &&
        err.message.includes('Unbalanced DoubleEntryBatch'),
    );

    assert.equal(mockPrisma._state().batches.length, 0);
    assert.equal(mockPrisma._state().audits.length, 0);
  });

  it('compares complete journal lines (accounts, sides, amounts) during idempotency checks', async () => {
    const mockPrisma = createTransactionalMockPrisma();
    const service = new DoubleEntryService(mockPrisma as never);

    const payload = {
      batchType: 'DEPOSIT_CREDIT',
      referenceType: 'DEPOSIT_REQUEST',
      referenceId: 'dep-002',
      idempotencyKey: 'dep:002',
      actorId: 'system',
      entries: [
        { debitAccount: 'SYSTEM:BSC_TREASURY', amount: '250.0000' },
        { creditAccount: 'WALLET:user1:MAIN_USDT', amount: '200.0000' },
        { creditAccount: 'WALLET:user2:MAIN_USDT', amount: '50.0000' },
      ],
    };

    const first = await service.recordBatch(payload);
    assert.equal(first.deduplicated, false);

    // Exact replay -> deduplicated
    const second = await service.recordBatch(payload);
    assert.equal(second.deduplicated, true);
    assert.equal(mockPrisma._state().batches.length, 1);

    // Same totals (250.0000), different account ID -> ConflictException
    await assert.rejects(
      () =>
        service.recordBatch({
          ...payload,
          entries: [
            { debitAccount: 'SYSTEM:BSC_TREASURY', amount: '250.0000' },
            { creditAccount: 'WALLET:attacker:MAIN_USDT', amount: '200.0000' },
            { creditAccount: 'WALLET:user2:MAIN_USDT', amount: '50.0000' },
          ],
        }),
      ConflictException,
    );

    // Same totals (250.0000), different per-line split -> ConflictException
    await assert.rejects(
      () =>
        service.recordBatch({
          ...payload,
          entries: [
            { debitAccount: 'SYSTEM:BSC_TREASURY', amount: '250.0000' },
            { creditAccount: 'WALLET:user1:MAIN_USDT', amount: '150.0000' },
            { creditAccount: 'WALLET:user2:MAIN_USDT', amount: '100.0000' },
          ],
        }),
      ConflictException,
    );

    // Swapped debit/credit sides -> ConflictException
    await assert.rejects(
      () =>
        service.recordBatch({
          ...payload,
          entries: [
            { creditAccount: 'SYSTEM:BSC_TREASURY', amount: '250.0000' },
            { debitAccount: 'WALLET:user1:MAIN_USDT', amount: '200.0000' },
            { debitAccount: 'WALLET:user2:MAIN_USDT', amount: '50.0000' },
          ],
        }),
      ConflictException,
    );
  });

  it('enforces string-only amounts and PostgreSQL DECIMAL(18,4) maximum range', async () => {
    const mockPrisma = createTransactionalMockPrisma();
    const service = new DoubleEntryService(mockPrisma as never);

    // Max valid DECIMAL(18,4): 99999999999999.9999
    const maxOk = await service.recordBatch({
      batchType: 'LIMIT_TEST',
      referenceType: 'LIMIT',
      referenceId: 'lim-1',
      idempotencyKey: 'lim:1',
      actorId: 'system',
      entries: [
        { debitAccount: 'A', amount: '99999999999999.9999' },
        { creditAccount: 'B', amount: '99999999999999.9999' },
      ],
    });
    assert.equal((maxOk.batch as MockBatchRow).totalDebit, '99999999999999.9999');

    // Exceeds DECIMAL(18,4)
    await assert.rejects(
      () =>
        service.recordBatch({
          batchType: 'LIMIT_TEST',
          referenceType: 'LIMIT',
          referenceId: 'lim-2',
          idempotencyKey: 'lim:2',
          actorId: 'system',
          entries: [
            { debitAccount: 'A', amount: '100000000000000.0000' },
            { creditAccount: 'B', amount: '100000000000000.0000' },
          ],
        }),
      BadRequestException,
    );

    // Runtime numeric input rejected (string-only financial inputs)
    await assert.rejects(
      () =>
        service.recordBatch({
          batchType: 'LIMIT_TEST',
          referenceType: 'LIMIT',
          referenceId: 'lim-3',
          idempotencyKey: 'lim:3',
          actorId: 'system',
          entries: [
            { debitAccount: 'A', amount: 100 as unknown as string },
            { creditAccount: 'B', amount: 100 as unknown as string },
          ],
        }),
      BadRequestException,
    );
  });

  it('retries boundedly on P2034 / 40001 serialization failure and rechecks idempotency', async () => {
    const preCommitted: MockBatchRow = {
      id: 'batch-concurrent',
      batchType: 'DEPOSIT_CREDIT',
      referenceType: 'DEPOSIT_REQUEST',
      referenceId: 'dep-race',
      idempotencyKey: 'dep:race',
      totalDebit: '50.0000',
      totalCredit: '50.0000',
      isBalanced: true,
      entries: [
        { id: 'j1', batchId: 'batch-concurrent', lineNumber: 1, debitAccount: 'A', creditAccount: null, amount: '50.0000' },
        { id: 'j2', batchId: 'batch-concurrent', lineNumber: 2, debitAccount: null, creditAccount: 'B', amount: '50.0000' },
      ],
    };

    const mockPrisma = createTransactionalMockPrisma({
      p2034Count: 2,
      preSeedCommittedOnRetry: { attempt: 3, row: preCommitted },
    });
    const service = new DoubleEntryService(mockPrisma as never);

    const res = await service.recordBatch({
      batchType: 'DEPOSIT_CREDIT',
      referenceType: 'DEPOSIT_REQUEST',
      referenceId: 'dep-race',
      idempotencyKey: 'dep:race',
      actorId: 'system',
      entries: [
        { debitAccount: 'A', amount: '50.0000' },
        { creditAccount: 'B', amount: '50.0000' },
      ],
    });

    assert.equal(res.deduplicated, true);
    assert.equal(mockPrisma._state().txAttempts, 3);

    // Exhausted retries (> 3 P2034s) throws
    const exhaustedPrisma = createTransactionalMockPrisma({ p2034Count: 5 });
    const exhaustedService = new DoubleEntryService(exhaustedPrisma as never);
    await assert.rejects(
      () =>
        exhaustedService.recordBatch({
          batchType: 'DEPOSIT_CREDIT',
          referenceType: 'DEPOSIT_REQUEST',
          referenceId: 'dep-fail',
          idempotencyKey: 'dep:fail',
          actorId: 'system',
          entries: [
            { debitAccount: 'A', amount: '10.0000' },
            { creditAccount: 'B', amount: '10.0000' },
          ],
        }),
      (err: unknown) => (err as { code?: string }).code === 'P2034',
    );
    assert.equal(exhaustedPrisma._state().txAttempts, 4);
  });

  it('recovers safely from P2002 unique constraint race on idempotencyKey', async () => {
    const preCommitted: MockBatchRow = {
      id: 'batch-p2002',
      batchType: 'DEPOSIT_CREDIT',
      referenceType: 'DEPOSIT_REQUEST',
      referenceId: 'dep-p2002',
      idempotencyKey: 'dep:p2002',
      totalDebit: '75.0000',
      totalCredit: '75.0000',
      isBalanced: true,
      entries: [
        { id: 'j1', batchId: 'batch-p2002', lineNumber: 1, debitAccount: 'A', creditAccount: null, amount: '75.0000' },
        { id: 'j2', batchId: 'batch-p2002', lineNumber: 2, debitAccount: null, creditAccount: 'B', amount: '75.0000' },
      ],
    };

    const mockPrisma = createTransactionalMockPrisma({
      p2002OnAttempt: 1,
      preSeedCommittedOnP2002: preCommitted,
    });
    const service = new DoubleEntryService(mockPrisma as never);

    const res = await service.recordBatch({
      batchType: 'DEPOSIT_CREDIT',
      referenceType: 'DEPOSIT_REQUEST',
      referenceId: 'dep-p2002',
      idempotencyKey: 'dep:p2002',
      actorId: 'system',
      entries: [
        { debitAccount: 'A', amount: '75.0000' },
        { creditAccount: 'B', amount: '75.0000' },
      ],
    });

    assert.equal(res.deduplicated, true);
    assert.equal((res.batch as MockBatchRow).id, 'batch-p2002');
  });

  it('supports joining an existingTx and getBatchByIdempotencyKey lookups', async () => {
    const mockPrisma = createTransactionalMockPrisma();
    const service = new DoubleEntryService(mockPrisma as never);
    const tx = mockPrisma._makeTxClient();

    const res = await service.recordBatch(
      {
        batchType: 'PACKAGE_ACTIVATION',
        referenceType: 'MEMBER_PACKAGE',
        referenceId: 'pkg-1',
        idempotencyKey: 'pkg:act:1',
        actorId: 'user-1',
        entries: [
          { debitAccount: 'WALLET:user-1:MAIN_USDT', amount: '100.0000' },
          { creditAccount: 'SYSTEM:PACKAGE_REVENUE', amount: '100.0000' },
        ],
      },
      tx as never,
    );

    assert.equal(res.deduplicated, false);
    assert.equal(mockPrisma._state().txAttempts, 0);

    const found = await service.getBatchByIdempotencyKey('pkg:act:1');
    assert.ok(found);
    assert.equal(found.referenceId, 'pkg-1');

    const missing = await service.getBatchByIdempotencyKey('non-existent');
    assert.equal(missing, null);

    await assert.rejects(() => service.getBatchByIdempotencyKey('   '), BadRequestException);
  });

  it('rolls back batch and journal writes if AuditLog fails mid-transaction', async () => {
    const mockPrisma = createTransactionalMockPrisma({ failOnAuditCreate: true });
    const service = new DoubleEntryService(mockPrisma as never);

    await assert.rejects(
      () =>
        service.recordBatch({
          batchType: 'ROI_CREDIT',
          referenceType: 'SPIN_CYCLE',
          referenceId: 'spin-001',
          idempotencyKey: 'spin:001',
          actorId: 'system',
          entries: [
            { debitAccount: 'SYSTEM:ROI_EXPENSE', amount: '5.5000' },
            { creditAccount: 'WALLET:user1:PERSONAL_ROI', amount: '5.5000' },
          ],
        }),
      /Simulated DB failure/,
    );

    assert.equal(mockPrisma._state().batches.length, 0);
    assert.equal(mockPrisma._state().audits.length, 0);
  });

  it('rejects zero, negative, >4 decimal amounts, and invalid debit/credit XOR lines', async () => {
    const mockPrisma = createTransactionalMockPrisma();
    const service = new DoubleEntryService(mockPrisma as never);

    const base = {
      batchType: 'TEST',
      referenceType: 'TEST',
      referenceId: 't-1',
      idempotencyKey: 't:1',
      actorId: 'system',
    };

    for (const badAmount of ['0', '-10', '1.12345', 'NaN', 'abc']) {
      await assert.rejects(
        () =>
          service.recordBatch({
            ...base,
            entries: [
              { debitAccount: 'A', amount: badAmount },
              { creditAccount: 'B', amount: badAmount },
            ],
          }),
        BadRequestException,
      );
    }

    await assert.rejects(
      () =>
        service.recordBatch({
          ...base,
          entries: [
            { debitAccount: 'A', creditAccount: 'B', amount: '10' },
            { creditAccount: 'C', amount: '10' },
          ],
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.recordBatch({
          ...base,
          entries: [
            { amount: '10' },
            { creditAccount: 'C', amount: '10' },
          ],
        }),
      BadRequestException,
    );
  });
});
