import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ExcellenceAwardService } from './excellence-award.service';

type FindManyArgs = {
  where: Record<string, unknown>;
  orderBy?: unknown;
  take?: number;
  skip?: number;
};

function makeService(rows: Array<Record<string, unknown>>, ledgers: Array<Record<string, unknown>>) {
  const calls: FindManyArgs[] = [];
  const prisma = {
    excellencePairMatch: {
      findMany: async (args: FindManyArgs) => {
        calls.push(args);
        return rows;
      },
    },
    incomeLedger: {
      findMany: async () => ledgers,
    },
  };
  const svc = new ExcellenceAwardService(prisma as never, {} as never);
  return { svc, calls };
}

const baseRow = {
  id: 'match-1',
  packagePlan: { id: 'plan-1', name: 'Starter (Demo)', amountUsdt: { toString: () => '100' } },
  firstDirectPkg: { id: 'pkg-1', userId: 'u1', user: { username: 'baba jii' } },
  secondDirectPkg: { id: 'pkg-2', userId: 'u2', user: { username: 'baba' } },
  rewardAmount: { toString: () => '25' },
  matchedAt: new Date('2026-12-21T15:38:58.524Z'),
};

describe('ExcellenceAwardService.listMyPairs', () => {
  it('enriches rows with ledger credited amount, status and pair business', async () => {
    const { svc } = makeService([baseRow], [
      { lockKey: 'excellence:match-1', incomeAmount: { toString: () => '25.0000' }, entryStatus: 'CREDITED' },
    ]);
    const res = await svc.listMyPairs('sponsor-1');
    assert.equal(res.length, 1);
    assert.equal(res[0].id, 'match-1');
    assert.equal(res[0].leftBusinessUsdt, '100');
    assert.equal(res[0].rightBusinessUsdt, '100');
    assert.equal(res[0].matchedBusinessUsdt, '100');
    assert.equal(res[0].incomePct, '25.00');
    assert.equal(res[0].creditedAmountUsdt, '25.0000');
    assert.equal(res[0].status, 'CREDITED');
    assert.equal(res[0].rewardAmountUsdt, '25');
  });

  it('reports PENDING with null credited amount when no ledger entry exists', async () => {
    const { svc } = makeService([baseRow], []);
    const res = await svc.listMyPairs('sponsor-1');
    assert.equal(res[0].status, 'PENDING');
    assert.equal(res[0].creditedAmountUsdt, null);
  });

  it('passes date, search and pagination filters through with clamping', async () => {
    const { svc, calls } = makeService([], []);
    await svc.listMyPairs('sponsor-1', {
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-31T23:59:59.999Z',
      q: 'match',
      take: 500,
      skip: -5,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].take, 200);
    assert.equal(calls[0].skip, 0);
    const where = calls[0].where as {
      sponsorId: string;
      matchedAt: { gte: Date; lte: Date };
      id: { contains: string; mode: string };
    };
    assert.equal(where.sponsorId, 'sponsor-1');
    assert.equal(where.matchedAt.gte.toISOString(), '2026-12-01T00:00:00.000Z');
    assert.equal(where.matchedAt.lte.toISOString(), '2026-12-31T23:59:59.999Z');
    assert.equal(where.id.contains, 'match');
  });

  it('ignores invalid dates and defaults take/skip', async () => {
    const { svc, calls } = makeService([], []);
    await svc.listMyPairs('sponsor-1', { from: 'not-a-date' });
    assert.equal(calls[0].take, 100);
    assert.equal(calls[0].skip, 0);
    assert.equal((calls[0].where as { matchedAt?: unknown }).matchedAt, undefined);
  });
});
