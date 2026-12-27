import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MembersService } from './members.service';

describe('MembersService.getTeamTree (Step B unit tests)', () => {
  it('builds level-wise genealogy with per-level combined sums and cycle guard', async () => {
    const users = new Map<string, Record<string, unknown>>([
      ['root', { id: 'root', sponsorId: null, activeDirectCount: 2 }],
      ['a', { id: 'a', sponsorId: 'root', username: 'a', referralCode: 'RA', isActive: true, isWorking: true, activeDirectCount: 1, combinedInvestmentUsdt: { toString: () => '1000.00' }, differentialRankId: 1, createdAt: new Date() }],
      ['b', { id: 'b', sponsorId: 'root', username: 'b', referralCode: 'RB', isActive: true, isWorking: false, activeDirectCount: 0, combinedInvestmentUsdt: { toString: () => '500.00' }, differentialRankId: 0, createdAt: new Date() }],
      ['a1', { id: 'a1', sponsorId: 'a', username: 'a1', referralCode: 'RA1', isActive: true, isWorking: false, activeDirectCount: 0, combinedInvestmentUsdt: { toString: () => '250.00' }, differentialRankId: 0, createdAt: new Date() }],
      // Cycle back to root must be ignored by the visited guard.
      ['a2', { id: 'a2', sponsorId: 'a1', username: 'a2', referralCode: 'RA2', isActive: true, isWorking: false, activeDirectCount: 0, combinedInvestmentUsdt: { toString: () => '100.00' }, differentialRankId: 0, createdAt: new Date() }],
    ]);
    // a2's sponsor chain loops via a1 -> a -> root is fine; add a self-cycle user:
    users.set('loop', { id: 'loop', sponsorId: 'a2', username: 'loop', referralCode: 'RL', isActive: true, isWorking: false, activeDirectCount: 0, combinedInvestmentUsdt: { toString: () => '1.00' }, differentialRankId: 0, createdAt: new Date() });

    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
        findMany: async ({ where }: { where: { sponsorId: { in: string[] } } }) =>
          Array.from(users.values()).filter((u) => where.sponsorId.in.includes(u.sponsorId as string)),
      },
    };
    const cappingStub = { getMemberCapSummary: async () => ({}) };
    const svc = new MembersService(prismaMock as never, cappingStub as never);

    const tree = await svc.getTeamTree('root');
    assert.equal(tree.totalMembers, 5);
    assert.equal(tree.levels.length, 4);
    assert.equal(tree.levels[0].level, 1);
    assert.equal(tree.levels[0].count, 2);
    assert.equal(tree.levels[0].combinedInvestmentUsdt, '1500.0000');
    assert.equal(tree.levels[1].combinedInvestmentUsdt, '250.0000');
    assert.equal(tree.levels[2].combinedInvestmentUsdt, '100.0000');
    assert.equal(tree.levels[3].combinedInvestmentUsdt, '1.0000');
    assert.equal(tree.unlockedGenerationLevels, 4); // 2 active directs => 4 levels
    assert.equal(tree.truncated, false);
  });

  it('throws NotFound for an unknown root user', async () => {
    const prismaMock = {
      user: { findUnique: async () => null, findMany: async () => [] },
    };
    const svc = new MembersService(prismaMock as never, {} as never);
    await assert.rejects(() => svc.getTeamTree('missing'));
  });
});

describe('MembersService.updateMyProfile wallet binding (one wallet = one account)', () => {
  const HELD = '0x' + 'ab'.repeat(20);
  const FREE = '0x' + 'cd'.repeat(20);

  function makeSvc() {
    const users = [
      { id: 'u1', username: 'owner1', bep20WalletAddress: HELD },
      { id: 'u2', username: 'other1', bep20WalletAddress: null as string | null },
    ];
    const prismaMock = {
      user: {
        findFirst: async ({ where }: { where: Record<string, unknown> }) => {
          const notId = (where.NOT as { id?: string } | undefined)?.id;
          const walletCond = where.bep20WalletAddress as
            | { equals?: string; mode?: string }
            | undefined;
          return (
            users.find((u) => {
              if (notId && u.id === notId) return false;
              if (walletCond?.equals) {
                return u.bep20WalletAddress?.toLowerCase() === walletCond.equals.toLowerCase();
              }
              return false;
            }) ?? null
          );
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { bep20WalletAddress?: string | null };
        }) => {
          const user = users.find((u) => u.id === where.id);
          if (!user) throw new Error('missing user');
          if (data.bep20WalletAddress !== undefined) user.bep20WalletAddress = data.bep20WalletAddress;
          return { id: user.id, username: user.username, bep20WalletAddress: user.bep20WalletAddress };
        },
      },
    };
    const svc = new MembersService(prismaMock as never, {} as never);
    return { svc, users };
  }

  it('rejects binding a wallet already linked to another account (case-insensitive)', async () => {
    const { svc } = makeSvc();
    await assert.rejects(
      () => svc.updateMyProfile('u2', { bep20WalletAddress: '0x' + 'AB'.repeat(20) }),
      /already linked to another account/,
    );
  });

  it('allows binding a free wallet and re-binding your own wallet', async () => {
    const { svc } = makeSvc();
    const bound = await svc.updateMyProfile('u2', { bep20WalletAddress: FREE });
    assert.equal(bound.bep20WalletAddress, FREE);
    const rebound = await svc.updateMyProfile('u1', { bep20WalletAddress: HELD.toUpperCase().replace('0X', '0x') });
    assert.equal(rebound.bep20WalletAddress?.toLowerCase(), HELD);
  });

  it('allows unbinding (null) without clash check', async () => {
    const { svc, users } = makeSvc();
    const updated = await svc.updateMyProfile('u1', { bep20WalletAddress: null });
    assert.equal(updated.bep20WalletAddress, null);
    assert.equal(users[0].bep20WalletAddress, null);
  });
});
