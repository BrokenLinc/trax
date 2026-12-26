import { describe, expect, it } from 'vitest';

import { bakeEdgeGeometries, paintGuardrail, paintStoneWall } from '../src/render/edgeRibbon.ts';
import { depthHeight } from '../src/render/spriteLayer.ts';
import { buildingsInRange } from '../src/world/buildings.ts';
import { ROAD_EASEMENT_M } from '../src/render/roadEasement.ts';
import { EDGE_X_M, edgeRideLimits, edgeRows } from '../src/world/edges.ts';
import { pullOffFor } from '../src/world/pullOff.ts';
import { DEFAULT_REGION_PARAMS, type RegionKind } from '../src/world/region.ts';
import { flatHeight } from '../src/world/scenery.ts';
import { World } from '../src/world/world.ts';

const ROW_SPACING = 4;

function pinned(kind: RegionKind): World {
  const world = new World('mode7');
  world.region.setParams({ ...DEFAULT_REGION_PARAMS, pinned: kind });
  return world;
}

function rows(world: World, rowStart: number, rowEnd: number, withBuildings = false) {
  const height = depthHeight(world, 6, 50);
  return edgeRows({
    region: world.region,
    height,
    buildings: withBuildings
      ? buildingsInRange(world.getSeed(), rowStart - 16, rowEnd + 16, height, ROW_SPACING)
      : [],
    rowStart,
    rowEnd,
    rowSpacing: ROW_SPACING,
  });
}

describe('edgeRows', () => {
  it('builds walls on the coast, rails in the mountains, nothing in the forest', () => {
    const kinds = (w: World) => {
      const e = rows(w, 0, 3000);
      return new Set([...e.left, ...e.right].filter(Boolean));
    };
    expect(kinds(pinned('coast'))).toEqual(new Set(['wall']));
    expect(kinds(pinned('alpine'))).toEqual(new Set(['rail']));
    expect(kinds(pinned('forest')).size).toBe(0);
  });

  it('never builds on level ground', () => {
    const world = pinned('alpine');
    const e = edgeRows({
      region: world.region,
      height: flatHeight(),
      buildings: [],
      rowStart: 0,
      rowEnd: 500,
      rowSpacing: ROW_SPACING,
    });
    expect([...e.left, ...e.right].every((k) => k === null)).toBe(true);
  });

  it('agrees with itself across chunk boundaries', () => {
    const world = pinned('coast');
    const whole = rows(world, 0, 256);
    for (const start of [0, 64, 128, 192]) {
      const part = rows(world, start, start + 64);
      expect(part.left).toEqual(whole.left.slice(start, start + 65));
      expect(part.right).toEqual(whole.right.slice(start, start + 65));
    }
  });

  it('opens a gap wherever a pull-off reaches the road', () => {
    const world = pinned('forest');
    const height = depthHeight(world, 6, 50);
    const [b] = buildingsInRange('mode7', 0, 2000, height, ROW_SPACING);
    if (!b) throw new Error('expected a building');
    const lane = pullOffFor(b, ROW_SPACING);
    // Alpine everywhere, over forest's level ground: force a drop with a falling height field.
    const alpine = pinned('alpine');
    const cliff = { at: (_row: number, x: number) => (Math.abs(x) > 14 ? -40 : 0) };
    const e = edgeRows({
      region: alpine.region,
      height: cliff,
      buildings: [b],
      rowStart: Math.floor(lane.rowStart) - 20,
      rowEnd: Math.ceil(lane.rowEnd) + 20,
      rowSpacing: ROW_SPACING,
    });
    const own = b.side < 0 ? e.left : e.right;
    const other = b.side < 0 ? e.right : e.left;
    const at = (r: number) => own[r - e.rowStart];
    expect(at(Math.round((lane.padRowStart + lane.padRowEnd) / 2))).toBeNull();
    expect(at(e.rowStart)).toBe('rail');
    expect(other.every((k) => k === 'rail')).toBe(true);
  });
});

describe('edgeRideLimits', () => {
  const OPEN_M = ROAD_EASEMENT_M;
  const OPEN = { minX: -OPEN_M, maxX: OPEN_M };
  // A rail on the right for rows 0–9 and from 30 on, with a pull-off's gap between.
  const right = Array.from({ length: 50 }, (_, r) =>
    r < 10 || r >= 30 ? ('rail' as const) : null,
  );
  const e = { rowStart: 0, left: right.map(() => null), right };

  it('stops the bike short of a structure on its side only', () => {
    const limits = edgeRideLimits(e, 5, OPEN);
    expect(limits.maxX).toBeLessThan(EDGE_X_M);
    expect(limits.minX).toBe(-OPEN_M);
  });

  it('opens fully in the middle of a gap', () => {
    expect(edgeRideLimits(e, 19.5, OPEN).maxX).toBeCloseTo(OPEN_M, 0);
  });

  it('eases the bike back in before the structure resumes, without a jump', () => {
    const beside = edgeRideLimits(e, 5, OPEN).maxX;
    expect(edgeRideLimits(e, 29, OPEN).maxX).toBeCloseTo(beside, 6);
    let last = edgeRideLimits(e, 0, OPEN).maxX;
    for (let row = 0; row < 45; row += 0.05) {
      const now = edgeRideLimits(e, row, OPEN).maxX;
      // Under 1.5 m sideways per 4 m row: a lane change, not a shove.
      expect(Math.abs(now - last)).toBeLessThan(1.5 * 0.05);
      last = now;
    }
  });
});

describe('edge ribbons', () => {
  it('paints a cutout rail and an opaque wall', () => {
    const rail = paintGuardrail();
    const wall = paintStoneWall();
    const alphas = (d: Uint8Array) => Array.from(d.filter((_, i) => i % 4 === 3));
    expect(alphas(rail.data)).toContain(0);
    expect(alphas(rail.data)).toContain(255);
    expect(alphas(wall.data).every((a) => a === 255)).toBe(true);
  });

  it('bakes one quad per covered row step, two for the capped wall', () => {
    const bends = new Float32Array(5);
    const prefix = new Float32Array(6);
    const e = {
      rowStart: 0,
      left: ['wall' as const, 'wall' as const, 'wall' as const, null, null],
      right: ['rail' as const, 'rail' as const, null, null, null],
    };
    const g = bakeEdgeGeometries(e, flatHeight(), { rowStart: 0, bends, prefix, rowSpacing: 4 });
    expect(g.wall?.getIndex()?.count).toBe(2 * 2 * 6);
    expect(g.rail?.getIndex()?.count).toBe(1 * 6);
    const x = g.rail?.getAttribute('position').getX(0);
    expect(x).toBe(EDGE_X_M);
  });
});
