import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DifferentialDashboardService } from '../differential-income/differential-dashboard.service';
import { IncomeReportsService } from './income-reports.service';

describe('Differential Dashboard & Income Reports (Stage 2C-3 Unit Tests)', () => {
  it('builds dashboard from leg aggregates, blocked wallet field, and ledger totals', async () => {
    const prismaMock = {
      user: {
        findUnique: async () => ({ id: 'u1', differentialRankId: 1 }),
        count: async () => 1,
      },
      legBusinessUsdtLedger: {
        findMany: async () => [
          { legRootDirectId: 'leg-A', businessAmountUsdt: '2500.00' },
          { legRootDirectId: 'leg-B', businessAmountUsdt: '625.00' },
        ],
      },
      wallet: {
        findUnique: async () => ({ blockedDifferential: { toString: () => '60.0000' } }),
      },
      incomeLedger: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          const where = args.where as { incomeType?: unknown; entryStatus?: unknown };
          if (where.incomeType === 'DIFFERENTIAL_INCOME') {
            return [
              { incomeAmount: { toString: () => '5.0000' }, entryStatus: 'CREDITED' },
              { incomeAmount: { toString: () => '60.0000' }, entryStatus: 'BLOCKED' },
            ];
          }
          if (where.incomeType === 'SAME_RANK_EXTRA_20') {
            return [{ incomeAmount: { toString: () => '25.0000' } }];
          }
          return [
            {
              id: 'led-1',
              incomeType: 'DIFFERENTIAL_INCOME',
              entryStatus: 'CREDITED',
              downlineId: 'd1',
              downlineRankId: 1,
              downlineRankName: 'Crypto Initiate',
              downlineRoiPct: { toString: () => '5.00' },
              eligibleRoiBase: { toString: () => '125.0000' },
              appliedDifferentialPct: { toString: () => '5.00' },
              incomeAmount: { toString: () => '6.2500' },
              transactionDate: new Date('2026-12-17T00:00:00Z'),
              qualificationStatus: 'Qualified',
            },
          ];
        },
      },
    };

    const svc = new DifferentialDashboardService(prismaMock as never);
    const dash = await svc.getDashboard('u1');
    assert.equal(dash.currentRank, 1);
    assert.equal(dash.currentRankName, 'Crypto Initiate');
    assert.equal(dash.currentRoiSlabPct, '10.00');
    assert.equal(dash.firstLegBusinessUsdt, '2500.0000');
    assert.equal(dash.secondLegBusinessUsdt, '625.0000');
    assert.equal(dash.requiredSecondLegBusinessUsdt, '1250.00'); // next rank (2) second-leg target
    assert.equal(dash.blockedDifferentialUsdt, '60.0000');
    assert.equal(dash.totalDifferentialIncomeUsdt, '5.0000');
    assert.equal(dash.totalBlockedDifferentialUsdt, '60.0000');
    assert.equal(dash.totalExtraIncomeUsdt, '25.0000');
    assert.equal(dash.directSameRank.status, true);
    assert.equal(dash.recentEvents.length, 1);
    assert.equal(dash.recentEvents[0].eligibleRoiBase, '125.0000');
  });

  it('groups income summary by daily/monthly period with separate stream totals', async () => {
    const row = (
      type: string,
      amount: string,
      date: string,
    ) => ({
      incomeType: type,
      incomeAmount: { toString: () => amount },
      transactionDate: new Date(date),
    });
    const prismaMock = {
      incomeLedger: {
        findMany: async () => [
          row('PERSONAL_ROI', '5.0000', '2026-12-17T01:00:00Z'),
          row('PERSONAL_ROI', '5.0000', '2026-12-17T02:00:00Z'),
          row('DIRECT_REFERRAL', '5.0000', '2026-12-17T02:30:00Z'),
          row('GENERATION_LEVEL', '1.5000', '2026-12-17T02:45:00Z'),
          row('DIFFERENTIAL_INCOME', '6.2500', '2026-12-17T03:00:00Z'),
          row('SAME_RANK_EXTRA_20', '25.0000', '2026-11-02T03:00:00Z'),
          row('TEAM_BUSINESS_REWARD', '10.0000', '2026-11-02T04:00:00Z'),
          row('EXCELLENCE_AWARD', '25.0000', '2026-11-02T05:00:00Z'),
          row('CHAMPION_POOL_PAYOUT', '150.0000', '2026-11-02T06:00:00Z'),
        ],
      },
    };
    const svc = new IncomeReportsService(prismaMock as never);

    const daily = await svc.getSummary({ userId: 'u1', period: 'daily' });
    const dec17 = daily.find((d) => d.period === '2026-12-17');
    assert.ok(dec17);
    assert.equal('otherIncomeUsdt' in dec17, false);
    assert.equal(dec17.personalRoiUsdt, '10.0000');
    assert.equal(dec17.directReferralUsdt, '5.0000');
    assert.equal(dec17.generationLevelUsdt, '1.5000');
    assert.equal(dec17.differentialIncomeUsdt, '6.2500');
    assert.equal(dec17.totalIncomeUsdt, '22.7500');

    const monthly = await svc.getSummary({ userId: 'u1', period: 'monthly' });
    const nov = monthly.find((m) => m.period === '2026-11');
    assert.ok(nov);
    assert.equal('otherIncomeUsdt' in nov, false);
    assert.equal(nov.sameRankExtraUsdt, '25.0000');
    assert.equal(nov.teamBusinessRewardUsdt, '10.0000');
    assert.equal(nov.excellenceAwardUsdt, '25.0000');
    assert.equal(nov.championPoolPayoutUsdt, '150.0000');
    assert.equal(nov.totalIncomeUsdt, '210.0000');
  });

  it('exposes levelNumber on transactions (column wins, else parsed from generation lockKey)', async () => {
    const base = {
      memberId: 'u1',
      uplineId: 'u0',
      downlineId: 'u2',
      rankName: 'Unranked',
      roiPercentage: { toString: () => '0.50' },
      eligibleRoiBase: { toString: () => '1000.0000' },
      entryStatus: 'CREDITED',
      qualificationStatus: 'Qualified',
      transactionDate: new Date('2026-12-17T00:00:00Z'),
    };
    const prismaMock = {
      incomeLedger: {
        findMany: async () => [
          { ...base, id: 'a', incomeType: 'GENERATION_LEVEL', incomeAmount: { toString: () => '1.5000' }, levelNumber: 3, lockKey: 'gen:spin1:u1:L3' },
          { ...base, id: 'b', incomeType: 'GENERATION_LEVEL', incomeAmount: { toString: () => '0.7500' }, levelNumber: null, lockKey: 'gen:spin2:u1:L7' },
          { ...base, id: 'c', incomeType: 'PERSONAL_ROI', incomeAmount: { toString: () => '5.0000' }, levelNumber: null, lockKey: 'spin:spin3:u1' },
        ],
      },
    };
    const svc = new IncomeReportsService(prismaMock as never);
    const rows = await svc.listTransactions({ userId: 'u1' });
    assert.equal(rows[0].levelNumber, 3);
    assert.equal(rows[1].levelNumber, 7);
    assert.equal(rows[2].levelNumber, null);
  });
});
