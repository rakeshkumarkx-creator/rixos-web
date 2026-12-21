import { BinaryPlacementSide } from '@prisma/client';

export interface PlacementNodeInput {
  id: string;
  sponsorId: string | null;
  placementParentId: string | null;
  placementSide: BinaryPlacementSide | null;
  createdAt?: Date | string;
}

/**
 * Effective placement parent: explicit placementParentId wins; legacy
 * members (placed before spillover existed) were placed directly under
 * their sponsor, so their sponsorId is the placement parent.
 */
export function effectivePlacementParentId(node: PlacementNodeInput): string | null {
  if (node.placementParentId) return node.placementParentId;
  if (node.placementSide && node.sponsorId) return node.sponsorId;
  return null;
}

function sideRank(side: BinaryPlacementSide | null): number {
  if (side === BinaryPlacementSide.LEFT) return 0;
  if (side === BinaryPlacementSide.RIGHT) return 1;
  return 2;
}

function createdTime(node: PlacementNodeInput): number {
  if (!node.createdAt) return 0;
  const ms = new Date(node.createdAt).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Spillover auto-placement: breadth-first from the sponsor over the
 * placement tree; the first free leg wins (LEFT before RIGHT at each
 * node). Returns null when every loaded node already has both legs
 * occupied. The sponsor itself is checked first, so plain LEFT/RIGHT
 * assignment is the common case.
 */
export function resolveAutoPlacement(
  sponsorId: string,
  members: PlacementNodeInput[],
): { placementParentId: string; placementSide: BinaryPlacementSide } | null {
  const children = new Map<string, PlacementNodeInput[]>();
  for (const member of members) {
    const parentId = effectivePlacementParentId(member);
    if (!parentId || parentId === member.id) continue;
    const list = children.get(parentId) ?? [];
    list.push(member);
    children.set(parentId, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => sideRank(a.placementSide) - sideRank(b.placementSide) || createdTime(a) - createdTime(b));
  }

  const visited = new Set<string>([sponsorId]);
  const queue: string[] = [sponsorId];
  while (queue.length > 0) {
    const parentId = queue.shift() as string;
    const kids = children.get(parentId) ?? [];
    const taken = new Set(kids.map((k) => k.placementSide).filter((s): s is BinaryPlacementSide => s !== null));
    if (!taken.has(BinaryPlacementSide.LEFT)) {
      return { placementParentId: parentId, placementSide: BinaryPlacementSide.LEFT };
    }
    if (!taken.has(BinaryPlacementSide.RIGHT)) {
      return { placementParentId: parentId, placementSide: BinaryPlacementSide.RIGHT };
    }
    for (const kid of kids) {
      if (!visited.has(kid.id)) {
        visited.add(kid.id);
        queue.push(kid.id);
      }
    }
  }
  return null;
}
