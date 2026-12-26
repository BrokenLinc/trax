import { describe, expect, it } from 'vitest';
import { ROAD_HALF_M } from '../src/world/road.ts';

import { mowAroundBuildings, type GrassTuft } from '../src/render/grassField.ts';
import { SHOULDER_FRACTIONS, latticeVertexY } from '../src/render/meshLattice.ts';
import { DEFAULT_REGION_PARAMS } from '../src/world/region.ts';
import { buildPullOffGeometry, latticeHeight, paintPullOff } from '../src/render/pullOffDecal.ts';
import {
  BUILDING_SHAPES,
  buildingsInRange,
  type BuildingInstance,
} from '../src/world/buildings.ts';
import {
  MOWN_GRASS_SCALE,
  PULL_OFF_LANE_HALF_M,
  PULL_OFF_ROAD_EDGE_M,
  grassScaleNear,
  insidePullOff,
  pullOffCentre,
  pullOffFor,
} from '../src/world/pullOff.ts';
import { World } from '../src/world/world.ts';
import { depthHeight } from '../src/render/spriteLayer.ts';

const ROW_SPACING = 4;
const shack = BUILDING_SHAPES.shack;
const b: BuildingInstance = { design: 'shack', row: 100, side: 1, frontM: 17 };
const p = pullOffFor(b, ROW_SPACING);

describe('pullOff', () => {
  it('leaves the road, runs along the front, and rejoins the road', () => {
    expect(p.rowStart).toBeLessThan(b.row);
    expect(p.rowEnd).toBeGreaterThan(b.row + shack.lengthM / ROW_SPACING);
    expect(pullOffCentre(p, p.rowStart)).toBeCloseTo(p.roadM, 6);
    expect(pullOffCentre(p, p.rowEnd)).toBeCloseTo(p.roadM, 6);
    expect(pullOffCentre(p, b.row + 0.5)).toBeCloseTo(p.padM, 6);
    // The lane is still wholly under the asphalt at its ends, so it slides out as a sliver.
    expect(p.roadM + PULL_OFF_LANE_HALF_M).toBeCloseTo(PULL_OFF_ROAD_EDGE_M, 6);
    // Two to three times the 16–26 m tapers it began with.
    expect((p.padRowStart - p.rowStart) * ROW_SPACING).toBeGreaterThanOrEqual(40);
    expect((p.rowEnd - p.padRowEnd) * ROW_SPACING).toBeLessThanOrEqual(65);
    expect(p.padM).toBeLessThan(b.frontM);
    let prev = -Infinity;
    for (let row = p.rowStart; row <= p.padRowStart; row += 0.1) {
      const c = pullOffCentre(p, row);
      expect(c).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = c;
    }
  });

  it('is stable for a building', () => {
    expect(pullOffFor(b, ROW_SPACING)).toEqual(p);
  });

  it('covers the lane and the pad up to the wall, never the asphalt', () => {
    const partWay = (p.rowStart + p.padRowStart) / 2;
    expect(insidePullOff(p, partWay, pullOffCentre(p, partWay))).toBe(true);
    expect(insidePullOff(p, p.rowStart + 0.2, p.roadM)).toBe(false);
    expect(insidePullOff(p, b.row + 0.5, p.padM)).toBe(true);
    expect(insidePullOff(p, b.row + 0.5, b.frontM - 0.1)).toBe(true);
    expect(insidePullOff(p, b.row + 0.5, 3)).toBe(false);
    expect(insidePullOff(p, p.rowStart - 1, p.roadM)).toBe(false);
    expect(insidePullOff(p, p.rowStart + 0.2, p.padM + 2)).toBe(false);
  });
});

describe('grassScaleNear', () => {
  it('clears the lane, mows the yard, and leaves the field alone', () => {
    expect(grassScaleNear([b], b.row + 0.5, p.padM, ROW_SPACING)).toBe(0);
    expect(grassScaleNear([b], b.row + 0.5, b.frontM + 1, ROW_SPACING)).toBe(0);
    const behind = b.frontM + shack.depthM + 2;
    expect(grassScaleNear([b], b.row + 0.5, behind, ROW_SPACING)).toBe(MOWN_GRASS_SCALE);
    const fading = grassScaleNear([b], b.row + 0.5, behind + 5, ROW_SPACING);
    expect(fading).toBeGreaterThan(MOWN_GRASS_SCALE);
    expect(fading).toBeLessThan(1);
    expect(grassScaleNear([b], b.row + 0.5, behind + 20, ROW_SPACING)).toBe(1);
    expect(grassScaleNear([b], b.row + 0.5, -behind, ROW_SPACING)).toBe(1);
  });
});

describe('mowAroundBuildings', () => {
  it('shortens and clears tufts only around real buildings', () => {
    // Forest keeps the land level enough for shacks near the start; coast and alpine banks reject most sites.
    const world = new World('mode7');
    world.region.setParams({ ...DEFAULT_REGION_PARAMS, pinned: 'forest' });
    const spacing = {
      rowSpacing: ROW_SPACING,
      roadColSpacing: ROAD_HALF_M,
      landscapeColSpacing: 50,
    };
    const height = depthHeight(world, spacing.roadColSpacing, spacing.landscapeColSpacing);
    const [real] = buildingsInRange('mode7', 0, 400, height, ROW_SPACING);
    if (!real) throw new Error('expected a building');
    const tuft = (row: number, localX: number): GrassTuft => ({
      localX,
      row,
      height: 1,
      width: 1.2,
      flip: false,
      tint: 0xffffff,
      reed: false,
    });
    const behind = real.side * (real.frontM + shack.depthM + 2);
    const tufts = [
      tuft(real.row + 0.5, real.side * (real.frontM + 1)),
      tuft(real.row + 0.5, behind),
      tuft(real.row + 0.5, -behind),
    ];
    const out = mowAroundBuildings(tufts, world, real.row - 40, real.row + 40, spacing);
    expect(out).toHaveLength(2);
    expect(out[0]?.height).toBeCloseTo(MOWN_GRASS_SCALE, 6);
    expect(out[1]).toEqual(tufts[2]);
  });
});

describe('latticeHeight', () => {
  const world = new World('mode7');
  it('hits the lattice samples and follows the baker’s triangle split', () => {
    const at = (row: number, col: number) => latticeVertexY(world.depth, row, col);
    // Lattice column 1 is the road edge (6 m), column 2 the first shoulder column (15 m).
    expect(latticeHeight(world, 40, 6, 6, 50)).toBeCloseTo(at(40, 1), 6);
    expect(latticeHeight(world, 41, 15, 6, 50)).toBeCloseTo(at(41, 2), 6);
    expect(latticeHeight(world, 41, 56, 6, 50)).toBeCloseTo(
      at(41, 2 + SHOULDER_FRACTIONS.length),
      6,
    );
    // Below the (r, c+1)–(r+1, c) diagonal: triangle a, cc, b.
    const lo = latticeHeight(world, 40.25, 6 + 9 * 0.25, 6, 50);
    expect(lo).toBeCloseTo(
      at(40, 1) + 0.25 * (at(41, 1) - at(40, 1)) + 0.25 * (at(40, 2) - at(40, 1)),
      6,
    );
    // Above it: triangle b, cc, d.
    const hi = latticeHeight(world, 40.75, 6 + 9 * 0.75, 6, 50);
    expect(hi).toBeCloseTo(
      at(41, 2) + 0.25 * (at(40, 2) - at(41, 2)) + 0.25 * (at(41, 1) - at(41, 2)),
      6,
    );
  });
});

describe('paintPullOff', () => {
  const t = paintPullOff(p, ROW_SPACING, 7);
  const texel = (row: number, absX: number) => {
    const i = Math.floor((absX - t.x0) * (t.width / (t.x1 - t.x0)));
    const j = Math.floor(((row - p.rowStart) / (p.rowEnd - p.rowStart)) * t.height);
    const k = (j * t.width + i) * 4;
    return [t.data[k] ?? 0, t.data[k + 1] ?? 0, t.data[k + 2] ?? 0, t.data[k + 3] ?? 0];
  };

  it('spans from the road edge to just under the front wall', () => {
    expect(t.x0).toBeCloseTo(PULL_OFF_ROAD_EDGE_M, 6);
    expect(t.x1).toBeGreaterThan(b.frontM);
    expect(t.data.length).toBe(t.width * t.height * 4);
  });

  it('paints the lane, darker ruts, and leaves the field clear', () => {
    const mid = b.row + 0.75;
    expect(texel(mid, p.padM)[3]).toBe(255);
    expect(texel(p.rowStart + 0.3, p.padM + 1)[3]).toBe(0);
    // Ruts have random gaps, so look along the pad and expect most rows to show one.
    const lum = (c: number[]) => (c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0);
    let darker = 0;
    const samples = 12;
    for (let k = 0; k < samples; k++) {
      const row = p.padRowStart + ((k + 0.5) / samples) * (p.padRowEnd - p.padRowStart);
      // The ruts wander up to a quarter metre, so look across that band.
      const band = Array.from({ length: 9 }, (_, i) => texel(row, p.padM + 0.4 + i * 0.1));
      const darkest = Math.min(...band.filter((c) => c[3] === 255).map(lum));
      if (darkest < 310) darker++;
    }
    expect(darker).toBeGreaterThan(samples * 0.6);
  });
});

describe('paintPullOff wear', () => {
  const t = paintPullOff(p, ROW_SPACING, 7);
  /** Share of painted texels in a box around (row, |x|). */
  const cover = (row: number, absX: number, rows = 1, halfM = 0.25): number => {
    let hit = 0;
    let all = 0;
    const perRow = t.height / (p.rowEnd - p.rowStart);
    const perM = t.width / (t.x1 - t.x0);
    for (
      let j = Math.round((row - rows - p.rowStart) * perRow);
      j < (row + rows - p.rowStart) * perRow;
      j++
    ) {
      for (
        let i = Math.round((absX - halfM - t.x0) * perM);
        i < (absX + halfM - t.x0) * perM;
        i++
      ) {
        all++;
        if (t.data[(j * t.width + i) * 4 + 3]) hit++;
      }
    }
    return hit / all;
  };

  it('thins out across the edge instead of stopping at it', () => {
    const row = p.padRowStart - 3;
    const c = pullOffCentre(p, row);
    const inRut = cover(row, c - 0.8);
    const edge = cover(row, c - PULL_OFF_LANE_HALF_M);
    expect(inRut).toBeGreaterThan(0.8);
    expect(edge).toBeGreaterThan(0.1);
    expect(edge).toBeLessThan(0.75);
    expect(cover(row, c - PULL_OFF_LANE_HALF_M - 1.9)).toBe(0);
  });

  it('is barely there where it leaves the road, and builds up toward the pad', () => {
    const at = (share: number): number => {
      const row = p.rowStart + share * (p.padRowStart - p.rowStart);
      return cover(row, Math.max(PULL_OFF_ROAD_EDGE_M + 0.4, pullOffCentre(p, row) + 0.8), 0.5);
    };
    expect(at(0.08)).toBeLessThan(0.15);
    expect(at(0.3)).toBeGreaterThan(at(0.08));
    expect(at(0.8)).toBeGreaterThan(0.85);
  });
});

describe('buildPullOffGeometry', () => {
  it('lays every vertex on the skewed ground just above the terrain', () => {
    const shift = (row: number) => 0.2 * (row - 100) ** 2;
    const ground = (row: number, x: number) => 3 + 0.1 * row + 0.05 * x;
    for (const side of [-1, 1] as const) {
      const lane = pullOffFor({ ...b, side }, ROW_SPACING);
      const g = buildPullOffGeometry({
        pullOff: lane,
        originRow: 100,
        originY: 2,
        rowSpacing: ROW_SPACING,
        shift,
        ground,
        x0: PULL_OFF_ROAD_EDGE_M,
        x1: 17.5,
      });
      for (let i = 0; i < g.positions.length; i += 3) {
        const row = 100 - (g.positions[i + 2] ?? 0) / ROW_SPACING;
        const localX = (g.positions[i] ?? 0) - shift(row);
        expect(Math.abs(localX)).toBeGreaterThanOrEqual(PULL_OFF_ROAD_EDGE_M - 1e-5);
        expect(Math.sign(localX)).toBe(side);
        const lift = (g.positions[i + 1] ?? 0) + 2 - ground(row, localX);
        expect(lift).toBeGreaterThan(0);
        expect(lift).toBeLessThan(0.1);
      }
      expect(g.indices.length % 3).toBe(0);
    }
  });
});
