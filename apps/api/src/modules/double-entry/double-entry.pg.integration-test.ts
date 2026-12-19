import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DoubleEntryService } from './double-entry.service';

function assertSafeTestEnvironment(): void {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  const activeDbUrl = process.env.DATABASE_URL;

  if (!testDbUrl || !activeDbUrl || activeDbUrl !== testDbUrl) {
    throw new Error(
      'Refusing to run PostgreSQL integration tests: TEST_DATABASE_URL and DATABASE_URL must both be set and identical.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(testDbUrl);
  } catch {
    throw new Error('Refusing to run PostgreSQL integration tests: invalid TEST_DATABASE_URL.');
  }

  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(
      `Refusing to run PostgreSQL integration tests on non-local host "${parsed.hostname}". Only localhost or 127.0.0.1 is allowed.`,
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!/(^|[_-])(test|scratch)([_-]|$)/i.test(dbName)) {
    throw new Error(
      `Refusing to run PostgreSQL integration tests on database "${dbName}": database name must explicitly include "test" or "scratch".`,
    );
  }

  // 'true' is allowed only here — after localhost + test/scratch DB checks
  // passed (isolated CI scratch sandbox). Anything else is refused.
  if (process.env.REAL_MONEY_OPERATIONS_ENABLED === 'true') {
    return;
  }
  if (process.env.REAL_MONEY_OPERATIONS_ENABLED !== 'false') {
    throw new Error(
      'Refusing to run PostgreSQL integration tests: REAL_MONEY_OPERATIONS_ENABLED must be explicitly "false" (or "true" for a local test/scratch sandbox DB).',
    );
  }
}

assertSafeTestEnvironment();

const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const MISSING_USER_ID = '00000000-0000-4000-8000-000000000000';

function getPgCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const err = error as { code?: string; meta?: { code?: string } };
  return err.meta?.code ?? err.code;
}

function isDeferredTrigger23514Error(error: unknown, expectedMessagePart: string): boolean {
  if (getPgCode(error) === '23514') {
    return true;
  }
  return (
    error instanceof Prisma.PrismaClientUnknownRequestError &&
    error.message.includes(expectedMessagePart)
  );
}

describe('DoubleEntryService (Real PostgreSQL 16 Integration Tests)', () => {
  const prisma = new PrismaService();
  const service = new DoubleEntryService(prisma);

  before(async () => {
    await prisma.$connect();
    await prisma.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: {
        id: TEST_USER_ID,
        username: 'pg16_stage2b_tester',
        email: 'pg16_stage2b_tester@rixos.local',
        passwordHash: 'not-used-in-stage2b-test',
        referralCode: 'PG16TEST01',
      },
    });
  });

  after(async () => {
    await prisma.auditLog.deleteMany({ where: { actorId: TEST_USER_ID } });
    await prisma.doubleEntryBatch.deleteMany({
      where: { referenceType: 'PG16_STAGE2B_TEST' },
    });
    await prisma.user.deleteMany({ where: { id: TEST_USER_ID } });
    await prisma.$disconnect();
  });

  it('1. commits a balanced batch with deferred triggers and AuditLog', async () => {
    const res = await service.recordBatch({
      batchType: 'PG16_BALANCED',
      referenceType: 'PG16_STAGE2B_TEST',
      referenceId: 'pg16-bal-1',
      idempotencyKey: 'pg16:balanced:1',
      actorId: TEST_USER_ID,
      reason: 'Real PG16 balanced commit test',
      entries: [
        { debitAccount: 'WALLET:test:MAIN_USDT', amount: '125.5000' },
        { creditAccount: 'SYSTEM:WITHDRAWAL_PENDING', amount: '112.9500' },
        { creditAccount: 'SYSTEM:COMPANY_FEE', amount: '6.2750' },
        { creditAccount: 'SYSTEM:CHAMPION_POOL', amount: '6.2750' },
      ],
    });

    assert.equal(res.deduplicated, false);
    const persisted = await prisma.doubleEntryBatch.findUnique({
      where: { idempotencyKey: 'pg16:balanced:1' },
      include: { entries: true },
    });
    assert.ok(persisted);
    assert.equal(persisted.isBalanced, true);
    assert.equal(persisted.entries.length, 4);

    const audit = await prisma.auditLog.findFirst({
      where: { targetId: persisted.id, actorId: TEST_USER_ID },
    });
    assert.ok(audit);
    assert.equal(audit.action, 'DOUBLE_ENTRY_BATCH_CREATED');
  });

  it('2. rejects an unbalanced batch at COMMIT via deferred PostgreSQL trigger (23514)', async () => {
    const batchId = '22222222-2222-4222-8222-222222222221';

    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "DoubleEntryBatch" ("id", "batchType", "referenceType", "referenceId", "idempotencyKey", "totalDebit", "totalCredit", "isBalanced")
            VALUES (${batchId}, 'PG16_RAW', 'PG16_STAGE2B_TEST', 'pg16-unbal', 'pg16:unbal:1', 100.0000, 100.0000, true)
          `;
          await tx.$executeRaw`
            INSERT INTO "DoubleEntryJournal" ("id", "batchId", "lineNumber", "debitAccount", "creditAccount", "amount")
            VALUES
              ('33333333-3333-4333-8333-333333333331', ${batchId}, 1, 'A', NULL, 100.0000),
              ('33333333-3333-4333-8333-333333333332', ${batchId}, 2, NULL, 'B', 90.0000)
          `;
        }),
      (err: unknown) => isDeferredTrigger23514Error(err, 'unbalanced:'),
    );
  });

  it('3. rejects empty (0-entry) and single-entry batches at COMMIT (23514)', async () => {
    const emptyBatchId = '22222222-2222-4222-8222-222222222222';
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "DoubleEntryBatch" ("id", "batchType", "referenceType", "referenceId", "idempotencyKey", "totalDebit", "totalCredit", "isBalanced")
            VALUES (${emptyBatchId}, 'PG16_RAW', 'PG16_STAGE2B_TEST', 'pg16-empty', 'pg16:empty:1', 10.0000, 10.0000, true)
          `;
        }),
      (err: unknown) =>
        isDeferredTrigger23514Error(err, 'must have at least 2 journal entries'),
    );

    const singleBatchId = '22222222-2222-4222-8222-222222222223';
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "DoubleEntryBatch" ("id", "batchType", "referenceType", "referenceId", "idempotencyKey", "totalDebit", "totalCredit", "isBalanced")
            VALUES (${singleBatchId}, 'PG16_RAW', 'PG16_STAGE2B_TEST', 'pg16-single', 'pg16:single:1', 10.0000, 10.0000, true)
          `;
          await tx.$executeRaw`
            INSERT INTO "DoubleEntryJournal" ("id", "batchId", "lineNumber", "debitAccount", "creditAccount", "amount")
            VALUES ('33333333-3333-4333-8333-333333333333', ${singleBatchId}, 1, 'A', NULL, 10.0000)
          `;
        }),
      (err: unknown) =>
        isDeferredTrigger23514Error(err, 'must have at least 2 journal entries'),
    );
  });

  it('4. rolls back DoubleEntryBatch and DoubleEntryJournal completely when AuditLog insert fails', async () => {
    const key = 'pg16:audit-rollback:1';

    await assert.rejects(
      () =>
        service.recordBatch({
          batchType: 'PG16_ROLLBACK',
          referenceType: 'PG16_STAGE2B_TEST',
          referenceId: 'pg16-rb-1',
          idempotencyKey: key,
          actorId: MISSING_USER_ID, // Triggers FK failure (23503 / P2003) on AuditLog
          entries: [
            { debitAccount: 'SYSTEM:ROI_EXPENSE', amount: '25.0000' },
            { creditAccount: 'WALLET:test:PERSONAL_ROI', amount: '25.0000' },
          ],
        }),
      (err: unknown) => {
        const code = getPgCode(err);
        return code === 'P2003' || code === '23503';
      },
    );

    const leaked = await prisma.doubleEntryBatch.findUnique({
      where: { idempotencyKey: key },
    });
    assert.equal(leaked, null);
  });

  it('5. handles concurrent same-key requests without creating duplicate batches', async () => {
    const payload = {
      batchType: 'PG16_CONCURRENT',
      referenceType: 'PG16_STAGE2B_TEST',
      referenceId: 'pg16-conc-1',
      idempotencyKey: 'pg16:concurrent:1',
      actorId: TEST_USER_ID,
      entries: [
        { debitAccount: 'SYSTEM:BSC_TREASURY', amount: '500.0000' },
        { creditAccount: 'WALLET:test:MAIN_USDT', amount: '500.0000' },
      ],
    };

    const results = await Promise.all([
      service.recordBatch(payload),
      service.recordBatch(payload),
      service.recordBatch(payload),
    ]);

    assert.equal(results.length, 3);
    const createdCount = results.filter((r) => r.deduplicated === false).length;
    const dedupCount = results.filter((r) => r.deduplicated === true).length;
    assert.equal(createdCount, 1);
    assert.equal(dedupCount, 2);

    const batchIds = new Set(results.map((r) => (r.batch as { id: string }).id));
    assert.equal(batchIds.size, 1);

    const count = await prisma.doubleEntryBatch.count({
      where: { idempotencyKey: 'pg16:concurrent:1' },
    });
    assert.equal(count, 1);
  });

  it('6. enforces invariants-only concurrency under real PG16 SERIALIZABLE contention (does not prove deterministic P2034)', async () => {
    const key = 'pg16:serializable-invariants:1';
    const payload = {
      batchType: 'PG16_SERIALIZATION',
      referenceType: 'PG16_STAGE2B_TEST',
      referenceId: 'pg16-ser-1',
      idempotencyKey: key,
      actorId: TEST_USER_ID,
      entries: [
        { debitAccount: 'SYSTEM:A', amount: '40.0000' },
        { creditAccount: 'WALLET:B', amount: '40.0000' },
      ],
    };

    // Run 5 concurrent Serializable recordBatch calls with no cross-transaction
    // app-level lock barrier (zero deadlock risk). Every call must resolve cleanly
    // (via normal commit, P2002 recovery, or natural P2034 retry if PG16 raises 40001).
    const results = await Promise.all(
      Array.from({ length: 5 }, () => service.recordBatch(payload)),
    );

    assert.equal(results.length, 5);
    assert.equal(results.filter((r) => r.deduplicated === false).length, 1);
    assert.equal(results.filter((r) => r.deduplicated === true).length, 4);

    const batchIds = new Set(results.map((r) => (r.batch as { id: string }).id));
    assert.equal(batchIds.size, 1);

    const persisted = await prisma.doubleEntryBatch.findMany({
      where: { idempotencyKey: key },
      include: { entries: true },
    });
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].isBalanced, true);
    assert.equal(persisted[0].entries.length, 2);
  });
});
