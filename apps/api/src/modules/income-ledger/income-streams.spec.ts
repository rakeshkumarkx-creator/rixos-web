import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import {
  DirectIncomeService,
  computeDirectReferralAmount4,
} from '../direct-income/direct-income.service';
import {
  GenerationIncomeService,
  REV9_GENERATION_LEVEL_RATES_PCT,
  computeGenerationLevelAmount4,
  unlockedGenerationLevels,
} from '../generation-income/generation-income.service';
import { ExcellenceAwardService } from '../excellence-award/excellence-award.service';
import {
  DifferentialIncomeService,
  REV9_DIFFERENTIAL_RANKS,
  computeDifferentialAmount4,
} from '../differential-income/differential-income.service';
import {
  SameRankExtraService,
  computeSameRankExtraAmount4,
} from '../same-rank-extra/same-rank-extra.service';
import {
  REV9_TEAM_REWARD_SLABS,
  TeamBusinessRewardService,
} from '../team-business-reward/team-business-reward.service';

describe('Stage 2C-3 Rev 9 Income Modules (Unit Tests)', () => {
  it('1. DirectIncomeService computes 5% Direct Referral and routes through CappingService', async () => {
    assert.equal(computeDirectReferralAmount4('1000.0000'), '50.0000');

    let capturedAmount = '';
    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'down-1'
            ? { id: 'down-1', sponsorId: 'sp-1' }
            : { id: 'sp-1', isActive: true, activeDirectCount: 1 },
      },
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => {
        capturedAmount = input.requestedAmountUsdt;
        return { creditedUsdt: input.requestedAmountUsdt, overflowUsdt: '0.0000' };
      },
    };

    const svc = new DirectIncomeService(prismaMock as never, cappingMock as never);
    const res = await svc.creditDirectOnActivation({
      memberPackageId: 'pkg-1',
      downlineUserId: 'down-1',
      packageAmountUsdt: '500.0000',
      actorId: 'down-1',
    });

    assert.equal(res.skipped, false);
    assert.equal(capturedAmount, '25.0000');
  });

  it('2. GenerationIncomeService enforces 21-level Rev 9 rates and activeDirectCount level gating', async () => {
    assert.equal(REV9_GENERATION_LEVEL_RATES_PCT.length, 21);
    assert.equal(unlockedGenerationLevels(0), 0);
    assert.equal(unlockedGenerationLevels(1), 2);
    assert.equal(unlockedGenerationLevels(9), 18);
    assert.equal(unlockedGenerationLevels(10), 21);
    assert.equal(computeGenerationLevelAmount4('100.0000', 1), '15.0000');
    assert.equal(computeGenerationLevelAmount4('100.0000', 21), '1.0000');

    const creditedLevels: number[] = [];
    const users = new Map([
      ['u-down', { sponsorId: 'u-l1', isActive: true, activeDirectCount: 1 }],
      ['u-l1', { sponsorId: 'u-l2', isActive: true, activeDirectCount: 1 }], // unlocks 2 levels
      ['u-l2', { sponsorId: 'u-l3', isActive: true, activeDirectCount: 1 }], // unlocks 2 levels
      ['u-l3', { sponsorId: null, isActive: true, activeDirectCount: 1 }], // L3 locked (1 direct = 2 levels)
    ]);
    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          users.get(where.id) ?? null,
      },
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { lockKey: string; requestedAmountUsdt: string }) => {
        const match = input.lockKey.match(/:L(\d+)$/);
        if (match) creditedLevels.push(Number(match[1]));
        return { creditedUsdt: input.requestedAmountUsdt };
      },
    };

    const svc = new GenerationIncomeService(prismaMock as never, cappingMock as never);
    const res = await svc.distributeOnSpinCycle({
      spinCycleId: 'spin-1',
      downlineUserId: 'u-down',
      roiAmountUsdt: '100.0000',
      actorId: 'sys',
    });

    assert.deepEqual(creditedLevels, [1, 2]);
    assert.equal(res.find((r) => r.level === 3)?.unlocked, false);
  });

  it('3. ExcellenceAwardService pairs distinct direct userIds within 24h and never pairs same direct packages', async () => {
    const now = new Date();
    const sameDirectCandidates = [
      { id: 'pkg-a1', userId: 'direct-A', activatedAt: new Date(now.getTime() - 1000) },
      { id: 'pkg-a2', userId: 'direct-A', activatedAt: now },
    ];
    let matchedCreated = false;

    const makePrisma = (candidates: typeof sameDirectCandidates) => ({
      $transaction: async (
        fn: (tx: Record<string, unknown>) => Promise<unknown>,
      ) =>
        fn({
          user: {
            findUnique: async () => ({ id: 'sponsor-1', isActive: true }),
          },
          memberPackage: {
            findUnique: async () => ({
              id: candidates[1].id,
              planId: 'plan-silver',
              activatedAt: candidates[1].activatedAt,
              plan: { name: 'Silver', excellenceAward: { toFixed: () => '200.00', toString: () => '200.00' } },
              user: { id: candidates[1].userId, sponsorId: 'sponsor-1' },
            }),
            findMany: async () => candidates,
          },
          excellencePairMatch: {
            create: async () => {
              matchedCreated = true;
              return { id: 'match-1' };
            },
          },
        }),
    });

    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => ({
        creditedUsdt: input.requestedAmountUsdt,
      }),
    };

    const svcSame = new ExcellenceAwardService(
      makePrisma(sameDirectCandidates) as never,
      cappingMock as never,
    );
    const sameRes = await svcSame.evaluatePairMatchOnActivation({
      triggeredPackageId: 'pkg-a2',
      actorId: 'sys',
    });
    assert.equal(sameRes.matched, false);
    assert.equal(matchedCreated, false);

    const distinctCandidates = [
      { id: 'pkg-a1', userId: 'direct-A', activatedAt: new Date(now.getTime() - 1000) },
      { id: 'pkg-b1', userId: 'direct-B', activatedAt: now },
    ];
    const svcDistinct = new ExcellenceAwardService(
      makePrisma(distinctCandidates) as never,
      cappingMock as never,
    );
    const okRes = await svcDistinct.evaluatePairMatchOnActivation({
      triggeredPackageId: 'pkg-b1',
      actorId: 'sys',
    });
    assert.equal(okRes.matched, true);
    assert.equal(matchedCreated, true);
  });

  it('4. DifferentialIncomeService implements classic differential (Upline - below slab) & A->B->C compression/blocking', async () => {
    assert.equal(REV9_DIFFERENTIAL_RANKS.length, 10); // Rank 0..9
    const calc = computeDifferentialAmount4('300.0000', 20, 30);
    assert.equal(calc.appliedPct, 10);
    assert.equal(calc.amountUsdt, '30.0000');

    // Chain: Downline (Rank 0 = 0%) -> Mid (Rank 4 = 25%) -> LowerUpline (Rank 2 = 15%) -> Top (Rank 6 = 35%)
    // Mid gets (25%-0%)=25%, LowerUpline is BLOCKED by Mid (slab below it is 25% > its 15%),
    // Top gets the increment above Mid: (35%-25%)=10%.
    const users = new Map([
      ['u-down', { id: 'u-down', sponsorId: 'u-mid', differentialRankId: 0 }],
      ['u-mid', { id: 'u-mid', isActive: true, sponsorId: 'u-low', differentialRankId: 4 }],
      ['u-low', { id: 'u-low', isActive: true, sponsorId: 'u-top', differentialRankId: 2 }],
      ['u-top', { id: 'u-top', isActive: true, sponsorId: null, differentialRankId: 6 }],
    ]);

    const snapshots: Array<Record<string, unknown>> = [];
    const blockedLedgers: Array<Record<string, unknown>> = [];
    const blockedWalletIncrements: Array<{ userId: string; amount: string }> = [];
    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          users.get(where.id) ?? null,
      },
      incomeLedger: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          blockedLedgers.push(data);
          return { id: `blocked-${blockedLedgers.length}` };
        },
      },
      wallet: {
        upsert: async ({
          where,
          update,
        }: {
          where: { userId: string };
          update: { blockedDifferential: { increment: string } };
        }) => {
          blockedWalletIncrements.push({
            userId: where.userId,
            amount: update.blockedDifferential.increment,
          });
          return {};
        },
      },
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: {
        requestedAmountUsdt: string;
        differentialSnapshot?: Record<string, unknown>;
      }) => {
        if (input.differentialSnapshot) snapshots.push(input.differentialSnapshot);
        return { creditedUsdt: input.requestedAmountUsdt };
      },
    };

    const svc = new DifferentialIncomeService(prismaMock as never, cappingMock as never);
    const res = await svc.distributeOnEligibleRoi({
      downlineUserId: 'u-down',
      eligibleRoiBaseUsdt: '300.0000',
      referenceKey: 'spin-99',
      actorId: 'sys',
    });

    assert.equal(res.length, 3);
    assert.equal(res[0].uplineId, 'u-mid');
    assert.equal(res[0].creditedUsdt, '75.0000');
    assert.equal(res[0].blocked, false);
    assert.equal(res[1].uplineId, 'u-low');
    assert.equal(res[1].blocked, true);
    assert.equal(res[1].creditedUsdt, '0.0000');
    assert.equal(res[2].uplineId, 'u-top');
    assert.equal(res[2].blocked, false);
    assert.equal(res[2].creditedUsdt, '30.0000');
    assert.equal(snapshots[0].appliedDifferentialPct, '25.00');
    assert.equal(blockedLedgers.length, 1);
    assert.equal(blockedLedgers[0].entryStatus, 'BLOCKED');
    assert.equal(blockedLedgers[0].doubleEntryBatchId, null);
    assert.equal(blockedWalletIncrements.length, 1);
    assert.equal(blockedWalletIncrements[0].userId, 'u-low');
    assert.equal(blockedWalletIncrements[0].amount, '45.0000');
  });

  it('5. SameRankExtraService credits 20% only for direct downline on exact same rank', async () => {
    assert.equal(computeSameRankExtraAmount4('300.0000'), '60.0000');

    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'u-down'
            ? { id: 'u-down', sponsorId: 'u-sp', differentialRankId: 5 }
            : { id: 'u-sp', isActive: true, differentialRankId: 5 },
      },
    };
    let capturedSameRankInput: Record<string, unknown> = {};
    const cappingMock = {
      applyIncomeWithCap: async (input: Record<string, unknown>) => {
        capturedSameRankInput = input;
        return { creditedUsdt: input.requestedAmountUsdt as string };
      },
    };

    const svc = new SameRankExtraService(prismaMock as never, cappingMock as never);
    const res = await svc.creditIfDirectSameRank({
      downlineUserId: 'u-down',
      eligibleRoiBaseUsdt: '300.0000',
      referenceKey: 'spin-100',
      actorId: 'sys',
    });

    assert.equal(res.eligible, true);
    assert.equal((res.capResult as { creditedUsdt: string }).creditedUsdt, '60.0000');
    assert.equal(capturedSameRankInput.ledgerEligibleRoiBase, '300.0000');
    assert.equal(capturedSameRankInput.ledgerRoiPercentage, '20.00');
    assert.equal(capturedSameRankInput.ledgerRankName, 'Token Sovereign');
    assert.equal(capturedSameRankInput.uplineId, 'u-sp');
    assert.equal(capturedSameRankInput.downlineId, 'u-down');
  });

  it('7. DifferentialIncomeService skips inactive intermediate (neither receives nor blocks)', async () => {
    // Downline R0 (0%) -> Mid R4 INACTIVE -> Top R2 (15%): Top must be PAID (15-0=15%),
    // Mid receives nothing and blocks nothing.
    const users = new Map([
      ['u-down', { id: 'u-down', sponsorId: 'u-mid', differentialRankId: 0, isActive: true }],
      ['u-mid', { id: 'u-mid', isActive: false, sponsorId: 'u-top', differentialRankId: 4, isWorking: false }],
      ['u-top', { id: 'u-top', isActive: true, sponsorId: null, differentialRankId: 2, isWorking: false }],
    ]);
    const credited: Array<{ userId: string; amount: string }> = [];
    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
      },
      incomeLedger: {
        findUnique: async () => null,
        create: async () => {
          throw new Error('blocked ledger must not be created for skipped inactive intermediate');
        },
      },
      wallet: { upsert: async () => ({}) },
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { userId: string; requestedAmountUsdt: string }) => {
        credited.push({ userId: input.userId, amount: input.requestedAmountUsdt });
        return { creditedUsdt: input.requestedAmountUsdt };
      },
    };

    const svc = new DifferentialIncomeService(prismaMock as never, cappingMock as never);
    const res = await svc.distributeOnEligibleRoi({
      downlineUserId: 'u-down',
      eligibleRoiBaseUsdt: '300.0000',
      referenceKey: 'spin-inactive',
      actorId: 'sys',
    });

    assert.deepEqual(credited, [{ userId: 'u-top', amount: '45.0000' }]);
    assert.equal(res.length, 1);
    assert.equal(res[0].uplineId, 'u-top');
    assert.equal(res[0].blocked, false);
  });

  it('6. TeamBusinessRewardService validates 15 slabs and consumes 40:60 Power/Other BV', async () => {
    assert.equal(REV9_TEAM_REWARD_SLABS.length, 15);
    assert.equal(REV9_TEAM_REWARD_SLABS[0].rewardUsdt, 10);
    assert.equal(REV9_TEAM_REWARD_SLABS[14].rewardUsdt, 2000000);

    const allocations: Array<{ legBucket: string; allocatedBv: string }> = [];
    const prismaMock = {
      $transaction: async (
        fn: (tx: Record<string, unknown>) => Promise<unknown>,
      ) =>
        fn({
          user: {
            findUnique: async () => ({ id: 'u1', isActive: true }),
          },
          teamRewardClaim: {
            findMany: async () => [],
            create: async () => ({ id: 'claim-1' }),
          },
          teamBvLedger: {
            findMany: async () => [
              { id: 'bv-1', legRootDirectId: 'leg-A', remainingFreshBv: 250 },
              { id: 'bv-2', legRootDirectId: 'leg-B', remainingFreshBv: 200 },
              { id: 'bv-3', legRootDirectId: 'leg-C', remainingFreshBv: 100 },
            ],
            update: async () => ({}),
          },
          teamRewardBvAllocation: {
            create: async ({ data }: { data: { legBucket: string; allocatedBv: string } }) => {
              allocations.push(data);
              return data;
            },
          },
        }),
    };
    const cappingMock = {
      applyIncomeWithCap: async (input: { requestedAmountUsdt: string }) => ({
        creditedUsdt: input.requestedAmountUsdt,
      }),
    };

    const svc = new TeamBusinessRewardService(prismaMock as never, cappingMock as never);
    const res = await svc.claimSlabReward({
      userId: 'u1',
      slabIndex: 1, // $500 BV: 200 Power / 300 Other -> $10
      actorId: 'u1',
    });

    assert.equal((res.capResult as { creditedUsdt: string }).creditedUsdt, '10.0000');
    assert.equal(allocations.length, 3);
  });

  it('6b. TeamBusinessRewardService slab eligibility uses gross business per leg (no BV consumption)', async () => {
    const prismaMock = {
      teamBvLedger: {
        findMany: async () => [
          { legRootDirectId: 'leg-A', bvAmount: '1300.00', remainingFreshBv: '700.00', createdAt: new Date('2026-12-01T00:00:00Z') },
          { legRootDirectId: 'leg-B', bvAmount: '1100.00', remainingFreshBv: '200.00', createdAt: new Date('2026-12-02T00:00:00Z') },
          { legRootDirectId: 'leg-C', bvAmount: '400.00', remainingFreshBv: '400.00', createdAt: new Date('2026-12-03T00:00:00Z') },
        ],
      },
      teamRewardClaim: {
        findMany: async () => [
          { slabIndex: 1, claimNumber: 1, claimedAt: new Date('2026-12-23T00:00:00Z'), requalifyDeadlineAt: new Date('2027-01-22T00:00:00Z') },
          { slabIndex: 2, claimNumber: 1, claimedAt: new Date('2026-12-23T00:00:00Z'), requalifyDeadlineAt: new Date('2027-01-22T00:00:00Z') },
        ],
      },
    };
    const svc = new TeamBusinessRewardService(prismaMock as never, {} as never);
    const status = await svc.getRewardStatus('u1');
    // Power leg = largest direct business (1300), others = 1100 + 400 = 1500.
    assert.equal(status.powerLegBv, '1300.00');
    assert.equal(status.otherLegsBv, '1500.00');
    const slab3 = status.slabs.find((s) => s.slabIndex === 3);
    assert.equal(slab3?.eligibleNow, true);
  });

  it('6c. TeamBusinessRewardService blocks repeat claim of the same slab (one-time reward)', async () => {
    const prismaMock = {
      $transaction: async (
        fn: (tx: Record<string, unknown>) => Promise<unknown>,
      ) =>
        fn({
          user: {
            findUnique: async () => ({ id: 'u1', isActive: true }),
          },
          teamRewardClaim: {
            findMany: async () => [
              {
                claimNumber: 1,
                claimedAt: new Date('2026-01-01T00:00:00Z'),
                requalifyDeadlineAt: new Date('2026-01-31T00:00:00Z'),
              },
            ],
            create: async () => ({ id: 'claim-2' }),
          },
          teamBvLedger: {
            findMany: async () => [],
            update: async () => ({}),
          },
          teamRewardBvAllocation: {
            create: async () => ({}),
          },
        }),
    };
    const svc = new TeamBusinessRewardService(prismaMock as never, {} as never);
    await assert.rejects(
      () => svc.claimSlabReward({ userId: 'u1', slabIndex: 1, actorId: 'u1' }),
      (err: unknown) =>
        err instanceof BadRequestException && /already been claimed/.test(err.message),
    );
  });

  it('P1 invariants: generation rates descend over 21 levels, differential is never negative, team slabs are 40:60', () => {
    assert.equal(REV9_GENERATION_LEVEL_RATES_PCT.length, 21);
    assert.equal(REV9_GENERATION_LEVEL_RATES_PCT[0], 15);
    assert.equal(REV9_GENERATION_LEVEL_RATES_PCT[20], 1);
    for (let i = 1; i < REV9_GENERATION_LEVEL_RATES_PCT.length; i += 1) {
      assert.ok(
        REV9_GENERATION_LEVEL_RATES_PCT[i] <= REV9_GENERATION_LEVEL_RATES_PCT[i - 1],
        `generation rate must not increase at level ${i + 1}`,
      );
    }

    // Differential (classic): positive only when upline slab exceeds the slab below them.
    assert.deepEqual(computeDifferentialAmount4('1000.0000', 20, 20), { appliedPct: 0, amountUsdt: '0.0000' });
    assert.deepEqual(computeDifferentialAmount4('1000.0000', 10, 25), { appliedPct: 15, amountUsdt: '150.0000' });
    assert.deepEqual(computeDifferentialAmount4('1000.0000', 25, 10), { appliedPct: 0, amountUsdt: '0.0000' });

    // Differential rank slabs strictly increase with rank.
    for (let i = 1; i < REV9_DIFFERENTIAL_RANKS.length; i += 1) {
      assert.ok(REV9_DIFFERENTIAL_RANKS[i].roiSlabPct > REV9_DIFFERENTIAL_RANKS[i - 1].roiSlabPct);
    }

    // Team Business Reward: exactly 15 slabs, BV strictly ascending, 40% Power + 60% Other.
    assert.equal(REV9_TEAM_REWARD_SLABS.length, 15);
    for (const slab of REV9_TEAM_REWARD_SLABS) {
      assert.equal(slab.powerLegBv + slab.otherLegsBv, slab.slabBv);
      assert.equal(slab.powerLegBv, slab.slabBv * 0.4);
    }
    for (let i = 1; i < REV9_TEAM_REWARD_SLABS.length; i += 1) {
      assert.ok(REV9_TEAM_REWARD_SLABS[i].slabBv > REV9_TEAM_REWARD_SLABS[i - 1].slabBv);
      assert.ok(REV9_TEAM_REWARD_SLABS[i].rewardUsdt > REV9_TEAM_REWARD_SLABS[i - 1].rewardUsdt);
    }

    // Same Rank Extra is exactly 20% of the eligible base.
    assert.equal(computeSameRankExtraAmount4('1000.0000'), '200.0000');
    assert.equal(computeSameRankExtraAmount4('333.3333'), '66.6666');
  });
});
