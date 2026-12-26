import { afterEach, describe, expect, it } from 'vitest';
import { ROAD_HALF_M } from '../src/world/road.ts';

import { cumulativeOffsetAt, prefixSum } from '../src/render/bendMath.ts';
import {
  BUILDING_PART,
  STEP_RISE_M,
  buildBuildingGeometry,
  centrelineShift,
  rowBreaks,
} from '../src/render/buildingLayer.ts';
import { clearBuildingLots, forestPlacements } from '../src/render/forestField.ts';
import { ROAD_EASEMENT_M } from '../src/render/roadEasement.ts';
import { depthHeight } from '../src/render/spriteLayer.ts';
import {
  BUILDING_TREE_APPROACH_M,
  BUILDING_TREE_MARGIN_M,
  BUILDING_FRONT_BAND,
  BUILDING_LOT_ROWS,
  BUILDING_SHAPES,
  BURY_MAX_M,
  DEFAULT_BUILDING_SPAWN,
  FLOOR_LIFT_M,
  FACADES,
  buildingForLot,
  buildingsInRange,
  footprintGround,
  frontWallRow,
  insideBuildingLot,
  setBuildingSpawn,
  buildingFloor,
  stoopRise,
  type BuildingInstance,
} from '../src/world/buildings.ts';
import { DEFAULT_POI } from '../src/world/pointsOfInterest.ts';
import { flatHeight } from '../src/world/scenery.ts';
import { World } from '../src/world/world.ts';

const flat = flatHeight(0);
const ROW_SPACING = 4;
const shack = BUILDING_SHAPES.shack;

describe('building placement', () => {
  it('is deterministic, sparse, and changes with the seed', () => {
    const a = buildingsInRange('mode7', 0, 2000, flat, ROW_SPACING);
    expect(buildingsInRange('mode7', 0, 2000, flat, ROW_SPACING)).toEqual(a);
    expect(a.length).toBeGreaterThan(5);
    expect(a.length).toBeLessThanOrEqual(Math.ceil(2000 / BUILDING_LOT_ROWS) + 1);
    expect(buildingsInRange('other-day', 0, 2000, flat, ROW_SPACING)).not.toEqual(a);
  });

  it("keeps each building inside its lot and out of the bike's reach", () => {
    for (let lot = -20; lot < 60; lot++) {
      const b = buildingForLot('mode7', lot, flat, ROW_SPACING);
      if (!b) continue;
      const end = b.row + shack.lengthM / ROW_SPACING;
      expect(b.row).toBeGreaterThanOrEqual(lot * BUILDING_LOT_ROWS);
      expect(end).toBeLessThan((lot + 1) * BUILDING_LOT_ROWS);
      // The rider is about a metre wide; the eave clears a wheel at the riding limit.
      expect(b.frontM - shack.overhangM).toBeGreaterThan(ROAD_EASEMENT_M + 0.5);
    }
    expect(BUILDING_FRONT_BAND.min).toBeLessThan(BUILDING_FRONT_BAND.max);
  });

  it('keeps the minimum gap between neighbours, whichever side they are on', () => {
    const smallestGap = (): number => {
      let least = Infinity;
      for (const seed of ['mode7', 'other-day', 'third']) {
        const all = buildingsInRange(seed, 0, 20000, flat, ROW_SPACING);
        for (let i = 1; i < all.length; i++) {
          const between = (all[i]?.row ?? 0) - (all[i - 1]?.row ?? 0);
          least = Math.min(least, between * ROW_SPACING - shack.lengthM);
        }
      }
      return least;
    };
    try {
      expect(DEFAULT_BUILDING_SPAWN.minGapM).toBeGreaterThan(2 * DEFAULT_POI.actionRangeM - 1);
      expect(smallestGap()).toBeGreaterThanOrEqual(DEFAULT_BUILDING_SPAWN.minGapM);
      // Holds with every lot built, and when the lot asked for is too short for the gap.
      for (const [lotRows, minGapM] of [
        [72, 200],
        [48, 90],
        [20, 150],
      ] as const) {
        setBuildingSpawn({ chance: 1, lotRows, minGapM });
        expect(smallestGap()).toBeGreaterThanOrEqual(minGapM);
      }
    } finally {
      setBuildingSpawn(DEFAULT_BUILDING_SPAWN);
    }
  });

  it('skips lots on ground too steep to stand on', () => {
    const cliff = { at: (_row: number, x: number) => Math.abs(x) * 2 };
    expect(buildingsInRange('mode7', 0, 2000, cliff, ROW_SPACING)).toEqual([]);
  });

  it('returns a building whose footprint only clips the range', () => {
    const [first] = buildingsInRange('mode7', 0, 2000, flat, ROW_SPACING);
    if (!first) throw new Error('expected a building');
    const tail = first.row + 1;
    expect(buildingsInRange('mode7', tail, tail + 1, flat, ROW_SPACING)).toContainEqual(first);
  });
});

describe('insideBuildingLot', () => {
  const b: BuildingInstance = { design: 'shack', row: 100, side: 1, frontM: 12 };
  it('covers the footprint plus its margin, on its own side only', () => {
    expect(insideBuildingLot([b], 100.5, 14, ROW_SPACING)).toBe(true);
    expect(insideBuildingLot([b], 100.5, 10.5, ROW_SPACING)).toBe(true);
    expect(insideBuildingLot([b], 100.5, -14, ROW_SPACING)).toBe(false);
    expect(insideBuildingLot([b], 100.5, 4, ROW_SPACING)).toBe(false);
    expect(insideBuildingLot([b], 104, 14, ROW_SPACING)).toBe(false);
    expect(insideBuildingLot([b], 99, 14, ROW_SPACING)).toBe(false);
  });
});

describe('centrelineShift', () => {
  it('matches the bend integral the chunks are baked with', () => {
    const world = new World('mode7');
    const start = 37;
    const bends = Array.from({ length: 40 }, (_, i) => world.bend.sample(start + i));
    const prefix = prefixSum(bends);
    const phi = (row: number): number => cumulativeOffsetAt(row, start, bends, prefix);
    for (const [a, b] of [
      [40, 41],
      [40.25, 47.75],
      [52, 44.5],
      [45.5, 45.5],
    ] as const) {
      expect(centrelineShift(world.bend, a, b)).toBeCloseTo(phi(b) - phi(a), 4);
    }
  });
});

describe('rowBreaks', () => {
  it('splits at every whole row inside the span', () => {
    expect(rowBreaks(10, 11.5)).toEqual([10, 11, 11.5]);
    expect(rowBreaks(9.9, 12)).toEqual([9.9, 10, 11, 12]);
    expect(rowBreaks(3, 3.5)).toEqual([3, 3.5]);
  });
});

describe('buildBuildingGeometry', () => {
  // A curving shift: the road leans more every row, the case a single quad would get wrong.
  const shift = (row: number): number => 0.3 * (row - 50) ** 2;
  const ground = { min: 1, max: 2 };

  for (const side of [-1, 1] as const) {
    const b: BuildingInstance = { design: 'shack', row: 50, side, frontM: 12 };
    const geo = buildBuildingGeometry({ building: b, rowSpacing: ROW_SPACING, shift, ground });
    const groupOf = (part: keyof typeof BUILDING_PART) => {
      const g = geo.groups.find((x) => x.materialIndex === BUILDING_PART[part]);
      if (!g) throw new Error(`missing ${part}`);
      const verts: { row: number; x: number; y: number }[] = [];
      for (let i = g.start; i < g.start + g.count; i++) {
        const x = geo.positions[i * 3] ?? NaN;
        const y = geo.positions[i * 3 + 1] ?? NaN;
        const z = geo.positions[i * 3 + 2] ?? NaN;
        verts.push({ row: b.row - z / ROW_SPACING, x, y });
      }
      return verts;
    };

    it(`puts every front-wall vertex on the skewed road line (side ${side})`, () => {
      const front = groupOf('front');
      expect(front.length).toBeGreaterThan(0);
      for (const v of front) expect(v.x).toBeCloseTo(shift(v.row) + side * b.frontM, 5);
      const rows = new Set(front.map((v) => Math.round(v.row * 1e6) / 1e6));
      expect(rows.has(51)).toBe(true);
    });

    it(`keeps the gable a flat card at the near row (side ${side})`, () => {
      const gable = groupOf('side');
      const lo = Math.min(side * b.frontM, side * (b.frontM + shack.depthM));
      const hi = Math.max(side * b.frontM, side * (b.frontM + shack.depthM));
      for (const v of gable) {
        expect(v.row).toBeCloseTo(b.row, 6);
        expect(v.x).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(v.x).toBeLessThanOrEqual(hi + 1e-6);
      }
    });

    it(`stands on the ground and tops out at the ridge (side ${side})`, () => {
      const all = [...groupOf('front'), ...groupOf('side'), ...groupOf('roof')];
      const minY = Math.min(...all.map((v) => v.y)) + geo.baseY;
      const maxY = Math.max(...all.map((v) => v.y)) + geo.baseY;
      expect(minY).toBeLessThan(ground.min);
      // No door height given: the floor sits a footing above the highest ground.
      const floor = buildingFloor({ max: ground.max, door: ground.max });
      expect(floor).toBeCloseTo(ground.max + FLOOR_LIFT_M, 9);
      expect(maxY).toBeCloseTo(floor + shack.wallM + shack.ridgeM, 5);
      for (const v of groupOf('roof')) {
        const out = v.x - shift(v.row);
        expect(out * side).toBeGreaterThan(b.frontM - shack.overhangM - 1e-6);
        expect(out * side).toBeLessThan(b.frontM + shack.depthM + shack.overhangM + 1e-6);
      }
    });
  }
});

describe('clearBuildingLots', () => {
  it('removes the trees standing in a shack, and only those', () => {
    const world = new World('mode7');
    const spacing = {
      rowSpacing: ROW_SPACING,
      roadColSpacing: ROAD_HALF_M,
      landscapeColSpacing: 50,
    };
    const height = depthHeight(world, spacing.roadColSpacing, spacing.landscapeColSpacing);
    // Chunk-aligned like the game: the forest grid counts from the window start.
    const ROWS_PER_CHUNK = 64;
    const window = (b: BuildingInstance) => {
      const rowStart = Math.floor(b.row / ROWS_PER_CHUNK) * ROWS_PER_CHUNK;
      const rowEnd = rowStart + ROWS_PER_CHUNK;
      const trees = forestPlacements({
        seed: 'mode7',
        rowStart,
        rowEnd,
        rowSpacing: ROW_SPACING,
        maxX: 300,
      });
      const inLot = (t: { row: number; localX: number }): boolean =>
        insideBuildingLot(
          [b],
          t.row,
          t.localX,
          ROW_SPACING,
          BUILDING_TREE_MARGIN_M,
          BUILDING_TREE_APPROACH_M,
        );
      return { rowStart, rowEnd, trees, inLot };
    };
    // The near woods are sparse, so take the first shack that actually has trees to clear.
    const found = buildingsInRange('mode7', 0, 4000, height, ROW_SPACING)
      .map(window)
      .find((w) => w.trees.some(w.inLot));
    if (!found) throw new Error('expected a shack with trees in its lot');
    const { rowStart, rowEnd, trees, inLot } = found;
    const kept = clearBuildingLots(trees, world, rowStart, rowEnd, spacing);
    expect(kept.some(inLot)).toBe(false);
    expect(kept.length).toBe(trees.filter((t) => !inLot(t)).length);
    expect(kept.length).toBeGreaterThan(0);
  });
});

describe('shack floor', () => {
  it('sits a footing above the door, rising only when the uphill side would bury too deep', () => {
    expect(buildingFloor({ door: 3, max: 3.5 })).toBeCloseTo(3 + FLOOR_LIFT_M, 9);
    expect(stoopRise({ door: 3, max: 3.5 })).toBeCloseTo(FLOOR_LIFT_M, 9);
    // Door well downhill: the floor holds the back's burial to BURY_MAX_M; the stoop grows.
    expect(buildingFloor({ door: 3, max: 5 })).toBeCloseTo(5 - BURY_MAX_M, 9);
    expect(stoopRise({ door: 3, max: 5 })).toBeCloseTo(2 - BURY_MAX_M, 9);
  });
});

describe('site choice', () => {
  afterEach(() => setBuildingSpawn(DEFAULT_BUILDING_SPAWN));
  // Right of the road the ground climbs steeply away from it; left is flat.
  const rightSlope = { at: (_row: number, x: number) => (x > 0 ? 0.25 * x : 0) };

  it('takes the flatter side of the road over its preferred side', () => {
    setBuildingSpawn({ chance: 1, leftChance: 0 });
    for (let lot = 0; lot < 20; lot++) {
      expect(buildingForLot('mode7', lot, rightSlope, ROW_SPACING)?.side).toBe(-1);
    }
  });

  it('keeps its preferred side when both are alike', () => {
    setBuildingSpawn({ chance: 1, leftChance: 0 });
    for (let lot = 0; lot < 20; lot++) {
      expect(buildingForLot('mode7', lot, flatHeight(), ROW_SPACING)?.side).toBe(1);
    }
  });

  it('skips a lot that is steep everywhere', () => {
    setBuildingSpawn({ chance: 1 });
    const steep = { at: (row: number, x: number) => 2 * Math.abs(x) + row };
    expect(buildingForLot('mode7', 3, steep, ROW_SPACING)).toBeNull();
  });

  it('measures the door and stoop ground in front of the door', () => {
    const b: BuildingInstance = { design: 'shack', row: 10, side: 1, frontM: 17 };
    const doorRow = frontWallRow(
      b,
      ROW_SPACING,
      FACADES.shack.doorAlongM + FACADES.shack.doorWidthM / 2,
    );
    const g = footprintGround(b, { at: (row, x) => row * 100 + x }, ROW_SPACING);
    expect(g.door).toBeCloseTo(doorRow * 100 + 17 - 0.3, 6);
    expect(g.stoop).toBeLessThanOrEqual(g.door);
  });
});

describe('stoop', () => {
  const shift = (row: number): number => 0.3 * (row - 50);
  for (const side of [-1, 1] as const) {
    const b: BuildingInstance = { design: 'shack', row: 50, side, frontM: 17 };
    const steps = (ground: { min: number; max: number; door: number; stoop: number }) => {
      const geo = buildBuildingGeometry({ building: b, rowSpacing: ROW_SPACING, shift, ground });
      const g = geo.groups.find((x) => x.materialIndex === BUILDING_PART.steps);
      const verts: { row: number; out: number; y: number }[] = [];
      for (let i = g?.start ?? 0; i < (g?.start ?? 0) + (g?.count ?? 0); i++) {
        const row = b.row - (geo.positions[i * 3 + 2] ?? NaN) / ROW_SPACING;
        verts.push({
          row,
          out: ((geo.positions[i * 3] ?? NaN) - shift(row)) * side,
          y: (geo.positions[i * 3 + 1] ?? NaN) + geo.baseY,
        });
      }
      return verts;
    };

    it(`climbs from the ground to the sill in even steps, toward the road (side ${side})`, () => {
      const ground = { min: 3, max: 4.5, door: 3, stoop: 2.9 };
      const v = steps(ground);
      const floor = buildingFloor(ground);
      const rise = floor - ground.door;
      const n = Math.ceil(rise / STEP_RISE_M);
      expect(v.length).toBeGreaterThan(0);
      expect(Math.max(...v.map((p) => p.y))).toBeCloseTo(floor, 6);
      expect(Math.min(...v.map((p) => p.y))).toBeLessThan(ground.stoop);
      const treads = new Set(
        v
          .map((p) => p.y)
          .filter((y) => y > ground.door)
          .map((y) => y.toFixed(4)),
      );
      expect(treads.size).toBe(n);
      for (const p of v) {
        expect(p.out).toBeLessThanOrEqual(b.frontM + 1e-6);
        expect(p.out).toBeGreaterThan(b.frontM - 2.5);
      }
      // Centred on the door, along the road.
      const doorRow = frontWallRow(
        b,
        ROW_SPACING,
        FACADES.shack.doorAlongM + FACADES.shack.doorWidthM / 2,
      );
      const rows = v.map((p) => p.row);
      expect((Math.min(...rows) + Math.max(...rows)) / 2).toBeCloseTo(doorRow, 6);
    });

    it(`keeps one step for the footing on flat ground (side ${side})`, () => {
      const flat = { min: 3, max: 3, door: 3, stoop: 3 };
      const treads = new Set(
        steps(flat)
          .map((p) => p.y)
          .filter((y) => y > flat.door)
          .map((y) => y.toFixed(4)),
      );
      expect([...treads]).toEqual([(3 + FLOOR_LIFT_M).toFixed(4)]);
    });
  }
});
