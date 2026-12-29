import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AdminService } from './admin.service';
import { IncomeReportsService } from '../income-ledger/income-reports.service';
import { hashSecretValue } from '../auth/password-hash';

const ADMIN_PW = 'adminpass';
const WALLET_A = '0x' + 'ab'.repeat(20);
const WALLET_B = '0x' + 'cd'.repeat(20);

function makeService() {
  const users = new Map<string, Record<string, unknown>>([
    [
      'admin-1',
      {
        id: 'admin-1',
        username: 'Admin11',
        email: 'admin@rixos.local',
        phone: null,
        gender: null,
        bep20WalletAddress: null,
        sponsorId: null,
        passwordHash: hashSecretValue(ADMIN_PW),
      },
    ],
    [
      'u1',
      {
        id: 'u1',
        username: 'member1',
        email: 'm1@x.local',
        phone: null,
        gender: 'MALE',
        bep20WalletAddress: WALLET_A,
        sponsorId: null,
        passwordHash: hashSecretValue('memberpass'),
      },
    ],
    [
      'u2',
      {
        id: 'u2',
        username: 'member2',
        email: 'm2@x.local',
        phone: null,
        gender: null,
        bep20WalletAddress: null,
        sponsorId: 'u1',
        passwordHash: hashSecretValue('memberpass2'),
      },
    ],
  ]);
  // u1's sponsor is u2 in sponsor-chain terms for the cycle test we flip
  // u2.sponsorId = u1 by default; cycle test sets u1.sponsorId = u2 first.

  const audits: Array<Record<string, unknown>> = [];

  const findByReferral = (code: string) =>
    [...users.values()].find((u) => String(u.referralCode ?? '') === code) ?? null;

  const prismaMock = {
    user: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => {
        if (where.id) return users.get(where.id as string) ?? null;
        if (where.referralCode) return findByReferral(where.referralCode as string);
        return null;
      },
      findFirst: async ({ where }: { where: Record<string, any> }) => {
        const notId = where.NOT?.id as string | undefined;
        if (Array.isArray(where.OR)) {
          for (const cond of where.OR) {
            const hit = [...users.values()].find(
              (u) => String(u.referralCode ?? '') === (cond.referralCode as string),
            );
            if (hit) return hit;
          }
          return null;
        }
        return (
          [...users.values()].find((u) => {
            if (notId && u.id === notId) return false;
            if (where.username && u.username !== where.username) return false;
            if (where.email && u.email !== where.email) return false;
            if (where.phone && u.phone !== where.phone) return false;
            const w = where.bep20WalletAddress as { equals?: string } | undefined;
            if (w?.equals) {
              return String(u.bep20WalletAddress ?? '').toLowerCase() === w.equals.toLowerCase();
            }
            return Boolean(where.username || where.email || where.phone);
          }) ?? null
        );
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock),
    auditLog: { create: async () => ({}) },
  };

  const txMock = {
    user: {
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const row = users.get(where.id);
        if (!row) throw new Error('missing user');
        Object.assign(row, data);
        return { ...row };
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        audits.push(data);
        return data;
      },
    },
  };

  const svc = new AdminService(prismaMock as never, {} as never, {} as never);
  return { svc, users, audits };
}

describe('AdminService.updateMemberProfile', () => {
  it('rejects wallet already linked to another account (case-insensitive)', async () => {
    const { svc } = makeService();
    await assert.rejects(
      () =>
        svc.updateMemberProfile({
          memberId: 'u2',
          actorId: 'admin-1',
          bep20WalletAddress: WALLET_A.toUpperCase().replace('0X', '0x'),
          currentPassword: ADMIN_PW,
        }),
      /already linked to another account/,
    );
  });

  it('requires admin password when wallet changes', async () => {
    const { svc } = makeService();
    await assert.rejects(
      () =>
        svc.updateMemberProfile({
          memberId: 'u2',
          actorId: 'admin-1',
          bep20WalletAddress: WALLET_B,
        }),
      /password confirmation is required/,
    );
    await assert.rejects(
      () =>
        svc.updateMemberProfile({
          memberId: 'u2',
          actorId: 'admin-1',
          bep20WalletAddress: WALLET_B,
          currentPassword: 'wrong-pass',
        }),
      /password is incorrect/,
    );
  });

  it('changes wallet with correct admin password and audits it', async () => {
    const { svc, users, audits } = makeService();
    const res = await svc.updateMemberProfile({
      memberId: 'u2',
      actorId: 'admin-1',
      bep20WalletAddress: WALLET_B,
      currentPassword: ADMIN_PW,
    });
    assert.equal(res.bep20WalletAddress, WALLET_B);
    assert.equal(users.get('u2')?.bep20WalletAddress, WALLET_B);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].action, 'ADMIN_PROFILE_UPDATED');
  });

  it('basic username change works without password', async () => {
    const { svc, users } = makeService();
    const res = await svc.updateMemberProfile({
      memberId: 'u2',
      actorId: 'admin-1',
      username: 'member2new',
    });
    assert.equal(res.username, 'member2new');
    assert.equal(users.get('u2')?.username, 'member2new');
  });

  it('rejects sponsor change that would create a cycle', async () => {
    const { svc, users } = makeService();
    // u1 has no sponsor; u2's sponsor is u1. Setting u1's sponsor to u2 cycles.
    const u2 = users.get('u2') as Record<string, unknown>;
    u2.referralCode = 'RXU2';
    await assert.rejects(
      () =>
        svc.updateMemberProfile({
          memberId: 'u1',
          actorId: 'admin-1',
          sponsorReferralCode: 'RXU2',
          currentPassword: ADMIN_PW,
        }),
      /cycle/,
    );
  });

  it('changes sponsor with correct admin password', async () => {
    const { svc, users } = makeService();
    const u1 = users.get('u1') as Record<string, unknown>;
    u1.referralCode = 'RXU1';
    const res = await svc.updateMemberProfile({
      memberId: 'u2',
      actorId: 'admin-1',
      sponsorReferralCode: 'RXU1',
      currentPassword: ADMIN_PW,
    });
    assert.equal(res.sponsorId, 'u1');
    assert.equal(users.get('u2')?.sponsorId, 'u1');
  });
});

describe('IncomeReportsService.getByTypeMembers', () => {
  it('maps grouped totals to member rows sorted by amount', async () => {
    const prismaMock = {
      incomeLedger: {
        groupBy: async () => [
          { memberId: 'u1', _sum: { incomeAmount: { toString: () => '120.5000' } }, _count: { _all: 7 } },
          { memberId: 'u2', _sum: { incomeAmount: { toString: () => '45.0000' } }, _count: { _all: 3 } },
        ],
      },
      user: {
        findMany: async () => [
          { id: 'u1', username: 'member1', referralCode: 'RXU1' },
          { id: 'u2', username: 'member2', referralCode: 'RXU2' },
        ],
      },
    };
    const svc = new IncomeReportsService(prismaMock as never);
    const rows = await svc.getByTypeMembers({ incomeType: 'DIFFERENTIAL_INCOME', period: 'monthly' });
    assert.deepEqual(rows, [
      { memberId: 'u1', username: 'member1', referralCode: 'RXU1', totalUsdt: '120.5000', entries: 7 },
      { memberId: 'u2', username: 'member2', referralCode: 'RXU2', totalUsdt: '45.0000', entries: 3 },
    ]);
  });

  it('rejects an invalid income type', async () => {
    const svc = new IncomeReportsService({} as never);
    await assert.rejects(
      () => svc.getByTypeMembers({ incomeType: 'NOPE', period: 'daily' }),
      /Invalid income type/,
    );
  });
});

describe('AdminService.setWithdrawalBlock', () => {
  it('toggles withdrawal block with audit', async () => {
    const { svc, users, audits } = makeService();
    const res = await svc.setWithdrawalBlock({ memberId: 'u2', blocked: true, actorId: 'admin-1' });
    assert.equal(res.isWithdrawalFrozen, true);
    assert.equal(users.get('u2')?.isWithdrawalFrozen, true);
    assert.equal(audits.some((a) => a.action === 'ADMIN_WITHDRAWAL_BLOCK_TOGGLED'), true);
  });

  it('rejects blocking own admin account', async () => {
    const { svc } = makeService();
    await assert.rejects(
      () => svc.setWithdrawalBlock({ memberId: 'admin-1', blocked: true, actorId: 'admin-1' }),
      /own admin account/,
    );
  });
});

describe('AdminService.setRoiBlock', () => {
  it('toggles ROI block with audit', async () => {
    const { svc, users, audits } = makeService();
    const res = await svc.setRoiBlock({ memberId: 'u2', blocked: true, actorId: 'admin-1' });
    assert.equal(res.isRoiBlocked, true);
    assert.equal(users.get('u2')?.isRoiBlocked, true);
    assert.equal(audits.some((a) => a.action === 'ADMIN_ROI_BLOCK_TOGGLED'), true);
    const unblocked = await svc.setRoiBlock({ memberId: 'u2', blocked: false, actorId: 'admin-1' });
    assert.equal(unblocked.isRoiBlocked, false);
    assert.equal(users.get('u2')?.isRoiBlocked, false);
  });

  it('rejects blocking ROI on own admin account', async () => {
    const { svc } = makeService();
    await assert.rejects(
      () => svc.setRoiBlock({ memberId: 'admin-1', blocked: true, actorId: 'admin-1' }),
      /own admin account/,
    );
  });

  it('rejects ROI block for missing member', async () => {
    const { svc } = makeService();
    await assert.rejects(
      () => svc.setRoiBlock({ memberId: 'missing', blocked: true, actorId: 'admin-1' }),
      /not found/,
    );
  });
});

describe('AdminService.listAccountControl', () => {
  it('returns rows with sponsor and blocked count', async () => {
    const rows = [
      {
        id: 'u1',
        username: 'member1',
        referralCode: 'RXU1',
        bep20WalletAddress: WALLET_A,
        isActive: true,
        isWithdrawalFrozen: false,
        createdAt: new Date(),
        sponsor: null,
      },
      {
        id: 'u2',
        username: 'member2',
        referralCode: 'RXU2',
        bep20WalletAddress: null,
        isActive: true,
        isWithdrawalFrozen: true,
        createdAt: new Date(),
        sponsor: { id: 'u1', username: 'member1', referralCode: 'RXU1', bep20WalletAddress: WALLET_A },
      },
    ];
    const prismaMock = {
      user: {
        findMany: async () => rows,
        count: async () => 1,
      },
    };
    const svc = new AdminService(prismaMock as never, {} as never, {} as never);
    const res = await svc.listAccountControl({});
    assert.equal(res.blockedCount, 1);
    assert.equal(res.rows.length, 2);
    assert.equal(res.rows[1].sponsorWalletAddress, WALLET_A);
    assert.equal(res.rows[1].isWithdrawalFrozen, true);
  });
});

describe('IncomeReportsService.getByTypeLedger', () => {
  it('maps ledger rows and status totals with pagination flag', async () => {
    const dec = (v: string) => ({ toString: () => v });
    const prismaMock = {
      incomeLedger: {
        findMany: async () => [
          {
            id: 'l1',
            transactionDate: new Date('2026-12-28T00:40:00Z'),
            incomeAmount: dec('5.0000'),
            entryStatus: 'CREDITED',
            incomeType: 'DIFFERENTIAL_INCOME',
            roiPercentage: dec('10.0000'),
            member: { username: 'member1', referralCode: 'RXU1' },
            downline: { username: 'member2', referralCode: 'RXU2' },
          },
          {
            id: 'l2',
            transactionDate: new Date('2026-12-28T00:41:00Z'),
            incomeAmount: dec('1.5000'),
            entryStatus: 'BLOCKED',
            incomeType: 'DIFFERENTIAL_INCOME',
            roiPercentage: dec('15.0000'),
            member: { username: 'member2', referralCode: 'RXU2' },
            downline: null,
          },
          {
            id: 'l3',
            transactionDate: new Date('2026-12-28T00:42:00Z'),
            incomeAmount: dec('2.5000'),
            entryStatus: 'CREDITED',
            incomeType: 'DIFFERENTIAL_INCOME',
            roiPercentage: dec('10.0000'),
            member: { username: 'member2', referralCode: 'RXU2' },
            downline: null,
          },
        ],
        count: async () => 5,
        groupBy: async () => [
          { entryStatus: 'CREDITED', _sum: { incomeAmount: dec('100.0000') }, _count: { _all: 40 } },
          { entryStatus: 'BLOCKED', _sum: { incomeAmount: dec('20.0000') }, _count: { _all: 5 } },
        ],
      },
    };
    const svc = new IncomeReportsService(prismaMock as never);
    const res = await svc.getByTypeLedger({ incomeType: 'DIFFERENTIAL_INCOME', period: 'monthly', limit: 2, offset: 0 });
    assert.equal(res.rows.length, 2);
    assert.equal(res.hasMore, true);
    assert.equal(res.totals.rows, 5);
    assert.equal(res.totals.creditedUsdt, '100.0000');
    assert.equal(res.totals.earnedUsdt, '120.0000');
    assert.equal(res.totals.blockedCount, 5);
    assert.equal(res.totals.blockedUsdt, '20.0000');
    assert.equal(res.rows[0].member?.username, 'member1');
    assert.equal(res.rows[0].downline?.username, 'member2');
  });
});
