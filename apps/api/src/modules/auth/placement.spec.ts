import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BinaryPlacementSide } from '@prisma/client';
import { effectivePlacementParentId, resolveAutoPlacement, type PlacementNodeInput } from './placement';

function node(partial: Partial<PlacementNodeInput> & { id: string }): PlacementNodeInput {
  return { sponsorId: null, placementParentId: null, placementSide: null, ...partial };
}

describe('resolveAutoPlacement (spillover)', () => {
  it('places LEFT under the sponsor when both legs are free', () => {
    const members = [node({ id: 'd1', sponsorId: 'sponsor', placementSide: null })];
    const res = resolveAutoPlacement('sponsor', members);
    assert.deepEqual(res, { placementParentId: 'sponsor', placementSide: BinaryPlacementSide.LEFT });
  });

  it('places RIGHT under the sponsor when LEFT is taken (legacy placement)', () => {
    const members = [
      node({ id: 'd1', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'd2', sponsorId: 'sponsor', placementSide: null }),
    ];
    const res = resolveAutoPlacement('sponsor', members);
    assert.deepEqual(res, { placementParentId: 'sponsor', placementSide: BinaryPlacementSide.RIGHT });
  });

  it('spills to the first free leg downline when sponsor legs are full', () => {
    const members = [
      node({ id: 'left', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'right', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.RIGHT }),
      // 'left' has no placed children yet -> its LEFT leg is the spill target.
      node({ id: 'new', sponsorId: 'sponsor', placementSide: null }),
    ];
    const res = resolveAutoPlacement('sponsor', members);
    assert.deepEqual(res, { placementParentId: 'left', placementSide: BinaryPlacementSide.LEFT });
  });

  it('uses breadth-first order: shallower free leg wins over deeper one', () => {
    const members = [
      node({ id: 'left', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'right', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.RIGHT }),
      node({ id: 'll', sponsorId: 'left', placementParentId: 'left', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'lr', sponsorId: 'left', placementParentId: 'left', placementSide: BinaryPlacementSide.RIGHT }),
      // 'right' still has both legs free at depth 1 -> wins over any depth-2 node.
      node({ id: 'new', sponsorId: 'sponsor', placementSide: null }),
    ];
    const res = resolveAutoPlacement('sponsor', members);
    assert.deepEqual(res, { placementParentId: 'right', placementSide: BinaryPlacementSide.LEFT });
  });

  it('finds a free leg at the shallowest leaf of a complete depth-2 tree', () => {
    const members = [
      node({ id: 'left', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'right', sponsorId: 'sponsor', placementSide: BinaryPlacementSide.RIGHT }),
      node({ id: 'll', sponsorId: 'left', placementParentId: 'left', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'lr', sponsorId: 'left', placementParentId: 'left', placementSide: BinaryPlacementSide.RIGHT }),
      node({ id: 'rl', sponsorId: 'right', placementParentId: 'right', placementSide: BinaryPlacementSide.LEFT }),
      node({ id: 'rr', sponsorId: 'right', placementParentId: 'right', placementSide: BinaryPlacementSide.RIGHT }),
    ];
    // Every internal node is full; BFS reaches leaf 'll' first, LEFT is free.
    assert.deepEqual(resolveAutoPlacement('sponsor', members), {
      placementParentId: 'll',
      placementSide: BinaryPlacementSide.LEFT,
    });
  });

  it('effectivePlacementParentId falls back to sponsor for legacy placed members', () => {
    assert.equal(
      effectivePlacementParentId(node({ id: 'x', sponsorId: 's', placementSide: BinaryPlacementSide.LEFT })),
      's',
    );
    assert.equal(
      effectivePlacementParentId(
        node({ id: 'x', sponsorId: 's', placementParentId: 'p', placementSide: BinaryPlacementSide.RIGHT }),
      ),
      'p',
    );
    assert.equal(effectivePlacementParentId(node({ id: 'x', sponsorId: 's', placementSide: null })), null);
  });
});
