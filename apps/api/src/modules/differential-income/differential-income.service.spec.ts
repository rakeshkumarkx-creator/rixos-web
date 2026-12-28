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

// Classic differential: a higher-ranked upline earns the slab difference
// between their own slab and the highest slab below them (compression).
// Rank slabs: R0=0%, R1=10%, R2=15%, R4=25%.
describe('DifferentialIncomeService.distributeOnEligibleRoi (classic, rank achiever receives)', () => {
  it('pays a Rank-1 sponsor from a Rank-0 downline ROI (rank achiever receives)', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'up1', differentialRankId: 0, ...base },
      { id: 'up1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '5.0000',
        referenceKey: 'ref-1',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'up1');
    assert.equal(capCalls[0].requestedAmountUsdt, '0.5000'); // (10% - 0%) of 5.0000
    assert.deepEqual(results, [
      { uplineId: 'up1', appliedPct: 10, creditedUsdt: '0.5000', blocked: false },
    ]);
  });

  it('does not pay a Rank-0 sponsor when a Rank-1 downline earns (sponsor slab is below)', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'up0', differentialRankId: 1, ...base },
      { id: 'up0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '5.0000',
        referenceKey: 'ref-2',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 0);
    assert.equal(ledgerCreates.length, 0);
    assert.deepEqual(results, []);
  });

  it('compresses through a Rank-0 intermediate: Rank-1 top still earns 10%', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'mid0', differentialRankId: 0, ...base },
      { id: 'mid0', sponsorId: 'top1', differentialRankId: 0, ...base },
      { id: 'top1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '10.0000',
        referenceKey: 'ref-3',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'top1');
    assert.equal(capCalls[0].requestedAmountUsdt, '1.0000'); // (10% - 0%) of 10.0000
    assert.equal(results.length, 1);
    assert.equal(results[0].uplineId, 'top1');
  });

  it('compresses slabs upward: Rank-1 mid paid 10%, Rank-2 top paid further 5%', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'mid1', differentialRankId: 0, ...base },
      { id: 'mid1', sponsorId: 'top2', differentialRankId: 1, ...base },
      { id: 'top2', sponsorId: null, differentialRankId: 2, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '10.0000',
        referenceKey: 'ref-4',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 2);
    assert.equal(capCalls[0].userId, 'mid1');
    assert.equal(capCalls[0].requestedAmountUsdt, '1.0000'); // (10% - 0%) of 10
    assert.equal(capCalls[1].userId, 'top2');
    assert.equal(capCalls[1].requestedAmountUsdt, '0.5000'); // (15% - 10%) of 10
    assert.equal(ledgerCreates.length, 0);
    assert.equal(results.length, 2);
  });

  it('never pays when upline slab equals downline slab (Rank-1 -> Rank-1)', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'up1', differentialRankId: 1, ...base },
      { id: 'up1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '5.0000',
        referenceKey: 'ref-5',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 0);
    assert.equal(ledgerCreates.length, 0);
  });

  it('records BLOCKED differential when a Rank-2 intermediate compresses out a Rank-1 top', async () => {
    const { service, client, capCalls, ledgerCreates, walletUpserts } = makeService([
      { id: 'down', sponsorId: 'mid2', differentialRankId: 0, ...base },
      { id: 'mid2', sponsorId: 'top1', differentialRankId: 2, ...base },
      { id: 'top1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '10.0000',
        referenceKey: 'ref-7',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'mid2');
    assert.equal(capCalls[0].requestedAmountUsdt, '1.5000'); // (15% - 0%) of 10
    const blocked = ledgerCreates.filter((d) => d.entryStatus === 'BLOCKED');
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0].memberId, 'top1');
    assert.equal(blocked[0].incomeAmount, '1.0000'); // would-be (10% - 0%) of 10
    assert.equal(walletUpserts.length, 1);
    assert.equal(results.length, 2);
    assert.equal(results[1].blocked, true);
  });

  it('never pays from an unranked (Rank-0) downline to a Rank-0 sponsor', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'up0', differentialRankId: 0, ...base },
      { id: 'up0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '5.0000',
        referenceKey: 'ref-6',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 0);
    assert.equal(ledgerCreates.length, 0);
    assert.deepEqual(results, []);
  });
});
