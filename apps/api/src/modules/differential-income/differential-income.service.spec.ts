import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DifferentialIncomeService } from './differential-income.service';

interface FakeUser {
  id: string;
  sponsorId: string | null;
  differentialRankId: number;
  isActive: boolean;
  isWorking: boolean;
}

function makeService(users: FakeUser[]) {
  const byId = new Map(users.map((u) => [u.id, u]));
  const capCalls: Array<Record<string, unknown>> = [];
  const ledgerCreates: Array<Record<string, unknown>> = [];
  const walletUpserts: Array<Record<string, unknown>> = [];

  const client = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => byId.get(where.id) ?? null,
    },
    incomeLedger: {
      findUnique: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        ledgerCreates.push(data);
        return data;
      },
    },
    wallet: {
      upsert: async (args: Record<string, unknown>) => {
        walletUpserts.push(args);
        return args;
      },
    },
  };

  const cappingMock = {
    applyIncomeWithCap: async (params: Record<string, unknown>) => {
      capCalls.push(params);
      return {
        creditedUsdt: params.requestedAmountUsdt as string,
        overflowUsdt: '0.0000',
        cappedOut: false,
      };
    },
  };

  const service = new DifferentialIncomeService({} as never, cappingMock as never);
  return { service, client, capCalls, ledgerCreates, walletUpserts };
}

const base = { isActive: true, isWorking: true };

// Owner rules:
// - Rank benefit: the nearest ranked upline always receives their fixed
//   slab % (Rank1=10, Rank2=15, Rank3=20, Rank4=25...) of the earner's ROI.
// - Differential (blocking): when the earner outranks the claimant, the
//   claimant additionally receives the difference up to the earner's slab;
//   ranked uplines above the claimant are blocked.
// - Unranked uplines receive nothing and do not block.
// - A direct sponsor on the exact same rank gets no differential here
//   (Same Rank Extra pays them separately).
describe('DifferentialIncomeService.distributeOnEligibleRoi (owner rules)', () => {
  it('pays fixed 10% to Rank-1 sponsor from Rank-0 downline ROI', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'up1', differentialRankId: 0, ...base },
      { id: 'up1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'down', eligibleRoiBaseUsdt: '5.0000', referenceKey: 'ref-1', actorId: 'down' },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'up1');
    assert.equal(capCalls[0].requestedAmountUsdt, '0.5000');
    assert.deepEqual(results, [
      { uplineId: 'up1', appliedPct: 10, creditedUsdt: '0.5000', blocked: false },
    ]);
  });

  it('pays nothing to an unranked sponsor of a Rank-1 downline (no ranked upline above)', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'up0', differentialRankId: 1, ...base },
      { id: 'up0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'down', eligibleRoiBaseUsdt: '5.0000', referenceKey: 'ref-2', actorId: 'down' },
      client as never,
    );
    assert.equal(capCalls.length, 0);
    assert.equal(ledgerCreates.length, 0);
    assert.deepEqual(results, []);
  });

  it('example A(10)/B(20)/C(30): B receives fixed+difference (30%), A blocked', async () => {
    // Chain: C (Rank5, 30%) -> B (Rank3, 20%) -> A (Rank1, 10%), C earns 100.0000
    const { service, client, capCalls, ledgerCreates, walletUpserts } = makeService([
      { id: 'C', sponsorId: 'B', differentialRankId: 5, ...base },
      { id: 'B', sponsorId: 'A', differentialRankId: 3, ...base },
      { id: 'A', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'C', eligibleRoiBaseUsdt: '100.0000', referenceKey: 'ref-3', actorId: 'C' },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'B');
    assert.equal(capCalls[0].requestedAmountUsdt, '30.0000'); // fixed 20% + difference 10%
    const snap = capCalls[0].differentialSnapshot as Record<string, unknown>;
    assert.equal(snap.fixedSlabPct, '20.00');
    assert.equal(snap.differencePct, '10.00');
    const blocked = ledgerCreates.filter((d) => d.entryStatus === 'BLOCKED');
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0].memberId, 'A');
    assert.equal(blocked[0].incomeAmount, '0.0000'); // A slab 10 is below max(B 20, C 30) -> nothing incremental
    assert.equal(walletUpserts.length, 0);
    assert.equal(results.length, 2);
    assert.equal(results[0].blocked, false);
    assert.equal(results[1].blocked, true);
  });

  it('compresses through unranked intermediate: Rank-1 top still receives fixed 10%', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'mid0', differentialRankId: 0, ...base },
      { id: 'mid0', sponsorId: 'top1', differentialRankId: 0, ...base },
      { id: 'top1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'down', eligibleRoiBaseUsdt: '10.0000', referenceKey: 'ref-4', actorId: 'down' },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'top1');
    assert.equal(capCalls[0].requestedAmountUsdt, '1.0000');
    assert.equal(results.length, 1);
    assert.equal(results[0].uplineId, 'top1');
  });

  it('direct sponsor on exact same rank: no differential (Same Rank Extra handles it), above blocked with incremental amount', async () => {
    const { service, client, capCalls, ledgerCreates, walletUpserts } = makeService([
      { id: 'down', sponsorId: 'sp1', differentialRankId: 1, ...base },
      { id: 'sp1', sponsorId: 'top4', differentialRankId: 1, ...base },
      { id: 'top4', sponsorId: null, differentialRankId: 4, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'down', eligibleRoiBaseUsdt: '10.0000', referenceKey: 'ref-5', actorId: 'down' },
      client as never,
    );
    assert.equal(capCalls.length, 0);
    const blocked = ledgerCreates.filter((d) => d.entryStatus === 'BLOCKED');
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0].memberId, 'top4');
    assert.equal(blocked[0].incomeAmount, '1.5000'); // incremental (25%-10%) tracked as blocked
    assert.equal(walletUpserts.length, 1);
    assert.equal(results.length, 1);
    assert.equal(results[0].blocked, true);
  });

  it('stacked slabs: Rank-1 mid gets fixed 10%, Rank-2 top gets only further 5% increment', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'mid1', differentialRankId: 0, ...base },
      { id: 'mid1', sponsorId: 'top2', differentialRankId: 1, ...base },
      { id: 'top2', sponsorId: null, differentialRankId: 2, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'down', eligibleRoiBaseUsdt: '10.0000', referenceKey: 'ref-6', actorId: 'down' },
      client as never,
    );
    // Nearest ranked (mid1) claims the full max(10, 0) = 10%; top2 is above
    // the claimant and therefore blocked (incremental amount tracked).
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'mid1');
    assert.equal(capCalls[0].requestedAmountUsdt, '1.0000');
    assert.equal(results.length, 2);
    assert.equal(results[1].uplineId, 'top2');
    assert.equal(results[1].blocked, true);
  });

  it('never pays when nobody in the chain is ranked', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'up0', differentialRankId: 0, ...base },
      { id: 'up0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      { downlineUserId: 'down', eligibleRoiBaseUsdt: '5.0000', referenceKey: 'ref-7', actorId: 'down' },
      client as never,
    );
    assert.equal(capCalls.length, 0);
    assert.equal(ledgerCreates.length, 0);
    assert.deepEqual(results, []);
  });
});
