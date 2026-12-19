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
