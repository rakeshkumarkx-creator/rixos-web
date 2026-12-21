/**
 * One-off spillover placement backfill.
 * Assigns placementParentId + placementSide to every sponsored member who
 * has none yet, using the same resolveAutoPlacement BFS the registration
 * flow uses (sponsor's free leg first, then spillover downline).
 * Sponsor (referral) chain is never touched.
 *
 * Usage (inside the api container):
 *   node backfill-placement.cjs --dry-run   # print assignments, no writes
 *   node backfill-placement.cjs             # apply in one transaction
 */
const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveAutoPlacement, effectivePlacementParentId } = require('/app/apps/api/dist/modules/auth/placement.js');

const dryRun = process.argv.includes('--dry-run');

function sponsorSubtree(users, sponsorId) {
  const subtree = [];
  const visited = new Set([sponsorId]);
  let frontier = [sponsorId];
  while (frontier.length > 0) {
    const next = [];
    for (const user of users) {
      if (user.sponsorId && frontier.includes(user.sponsorId) && !visited.has(user.id)) {
        visited.add(user.id);
        subtree.push(user);
        next.push(user.id);
      }
    }
    frontier = next;
  }
  return subtree;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const users = await prisma.user.findMany({
      select: { id: true, username: true, sponsorId: true, placementParentId: true, placementSide: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    const simulated = users.map((u) => ({ ...u }));
    const byId = new Map(simulated.map((u) => [u.id, u]));
    const pending = simulated.filter((u) => u.sponsorId && !effectivePlacementParentId(u));

    const assignments = [];
    for (const member of pending) {
      const subtree = sponsorSubtree(simulated, member.sponsorId);
      const resolved = resolveAutoPlacement(member.sponsorId, subtree);
      if (!resolved) {
        assignments.push({ id: member.id, username: member.username, unresolved: true });
        continue;
      }
      assignments.push({
        id: member.id,
        username: member.username,
        sponsorUsername: byId.get(member.sponsorId)?.username ?? member.sponsorId,
        placementParentUsername:
          resolved.placementParentId === member.sponsorId
            ? byId.get(member.sponsorId)?.username ?? member.sponsorId
            : byId.get(resolved.placementParentId)?.username ?? resolved.placementParentId,
        placementParentId: resolved.placementParentId,
        placementSide: resolved.placementSide,
      });
      member.placementParentId = resolved.placementParentId;
      member.placementSide = resolved.placementSide;
    }

    console.log(
      JSON.stringify(
        {
          dryRun,
          pendingTotal: pending.length,
          assigned: assignments.filter((a) => !a.unresolved).length,
          unresolved: assignments.filter((a) => a.unresolved).length,
          assignments,
        },
        null,
        1,
      ),
    );

    if (!dryRun) {
      await prisma.$transaction(async (tx) => {
        for (const a of assignments) {
          if (a.unresolved) continue;
          await tx.user.update({
            where: { id: a.id },
            data: { placementParentId: a.placementParentId, placementSide: a.placementSide },
          });
        }
      });
      console.log('BACKFILL_APPLIED');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
