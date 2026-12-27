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

describe('DifferentialIncomeService.distributeOnEligibleRoi', () => {
  it('pays a Rank-0 direct sponsor when a Rank-1 downline earns ROI', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'up0', differentialRankId: 1, ...base },
      { id: 'up0', sponsorId: null, differentialRankId: 0, ...base },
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
    assert.equal(capCalls[0].userId, 'up0');
    assert.equal(capCalls[0].requestedAmountUsdt, '0.5000'); // 10% of 5.0000
    assert.deepEqual(results, [
      { uplineId: 'up0', appliedPct: 10, creditedUsdt: '0.5000', blocked: false },
    ]);
  });

  it('pays only the nearest Rank-0 upline, not higher Rank-0 uplines', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'mid0', differentialRankId: 2, ...base },
      { id: 'mid0', sponsorId: 'top0', differentialRankId: 0, ...base },
      { id: 'top0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '10.0000',
        referenceKey: 'ref-2',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'mid0');
    assert.equal(capCalls[0].requestedAmountUsdt, '1.5000'); // 15% of 10.0000
    assert.equal(results.length, 1);
    assert.equal(results[0].uplineId, 'mid0');
  });

  it('pays a Rank-1 intermediate for a Rank-2 downline and blocks the Rank-0 above', async () => {
    const { service, client, capCalls, ledgerCreates, walletUpserts } = makeService([
      { id: 'down', sponsorId: 'mid1', differentialRankId: 2, ...base },
      { id: 'mid1', sponsorId: 'top0', differentialRankId: 1, ...base },
      { id: 'top0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '10.0000',
        referenceKey: 'ref-3',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 1);
    assert.equal(capCalls[0].userId, 'mid1');
    assert.equal(capCalls[0].requestedAmountUsdt, '0.5000'); // (15-10)% of 10
    const blocked = ledgerCreates.filter((d) => d.entryStatus === 'BLOCKED');
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0].memberId, 'top0');
    assert.equal(walletUpserts.length, 1);
  });

  it('never pays when upline slab equals downline slab (Rank-1 -> Rank-1)', async () => {
    const { service, client, capCalls } = makeService([
      { id: 'down', sponsorId: 'up1', differentialRankId: 1, ...base },
      { id: 'up1', sponsorId: null, differentialRankId: 1, ...base },
    ]);
    await service.distributeOnEligibleRoi(
      {
        downlineUserId: 'down',
        eligibleRoiBaseUsdt: '5.0000',
        referenceKey: 'ref-4',
        actorId: 'down',
      },
      client as never,
    );
    assert.equal(capCalls.length, 0);
  });

  it('never pays from an unranked (Rank-0) downline', async () => {
    const { service, client, capCalls, ledgerCreates } = makeService([
      { id: 'down', sponsorId: 'up0', differentialRankId: 0, ...base },
      { id: 'up0', sponsorId: null, differentialRankId: 0, ...base },
    ]);
    const results = await service.distributeOnEligibleRoi(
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
    assert.deepEqual(results, []);
  });
});
