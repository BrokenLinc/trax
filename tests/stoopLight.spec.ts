import { describe, expect, it } from 'vitest';

import { buildBuildingGeometry } from '../src/render/buildingLayer.ts';
import { sampleDayNight } from '../src/render/dayNight.ts';
import {
  BULB_OUT_M,
  POOL_RADIUS_M,
  lightPoolPatch,
  paintLightPool,
} from '../src/render/stoopLight.ts';
import {
  BUILDING_SHAPES,
  FACADES,
  frontWallRow,
  buildingFloor,
  type BuildingInstance,
} from '../src/world/buildings.ts';

const ROW_SPACING = 4;
const shack = BUILDING_SHAPES.shack;
const right: BuildingInstance = { design: 'shack', row: 100, side: 1, frontM: 17 };
const left: BuildingInstance = { ...right, side: -1 };

describe('lamps in the day cycle', () => {
  it('is off at noon, on at midnight, and on by the end of sunset', () => {
    expect(sampleDayNight(0.5).lamps).toBe(0);
    expect(sampleDayNight(0).lamps).toBe(1);
    expect(sampleDayNight(0.78).lamps).toBe(1);
    const dusk = sampleDayNight(0.735).lamps;
    expect(dusk).toBeGreaterThan(0);
    expect(dusk).toBeLessThan(1);
    // Morning mirrors evening.
    expect(sampleDayNight(0.265).lamps).toBeCloseTo(dusk, 6);
  });
});

describe('frontWallRow', () => {
  it('reads the wall left to right from the road, so the two sides mirror', () => {
    const end = right.row + shack.lengthM / ROW_SPACING;
    expect(frontWallRow(left, ROW_SPACING, 0)).toBeCloseTo(left.row, 9);
    expect(frontWallRow(left, ROW_SPACING, shack.lengthM)).toBeCloseTo(end, 9);
    expect(frontWallRow(right, ROW_SPACING, 0)).toBeCloseTo(end, 9);
    expect(frontWallRow(right, ROW_SPACING, shack.lengthM)).toBeCloseTo(right.row, 9);
  });
});

describe('stoop bulb', () => {
  it('hangs just proud of the front wall at the lamp, above the door', () => {
    for (const b of [left, right]) {
      const shift = (row: number) => 0.3 * (row - b.row);
      const ground = { min: 2, max: 2.6 };
      const g = buildBuildingGeometry({ building: b, rowSpacing: ROW_SPACING, shift, ground });
      const row = b.row - g.bulb.z / ROW_SPACING;
      expect(row).toBeCloseTo(frontWallRow(b, ROW_SPACING, FACADES.shack.lampAlongM), 9);
      expect(g.bulb.x - shift(row)).toBeCloseTo(b.side * (b.frontM - BULB_OUT_M), 9);
      // y is mesh-local; the wall sprite's foot sits on the floor.
      const floor = buildingFloor({ max: ground.max, door: ground.max });
      expect(g.bulb.y + g.baseY).toBeCloseTo(floor + FACADES.shack.lampUpM, 9);
      expect(FACADES.shack.lampUpM).toBeGreaterThan(FACADES.shack.doorHeightM);
    }
  });
});

describe('light pool', () => {
  it('sits in front of the door, on the road side of the wall', () => {
    for (const b of [left, right]) {
      const p = lightPoolPatch(b, ROW_SPACING);
      expect(p.x1).toBeGreaterThan(b.frontM);
      expect(p.x1).toBeLessThan(b.frontM + 0.5);
      expect(p.x0).toBeGreaterThan(6);
      expect((p.rowEnd - p.rowStart) * ROW_SPACING).toBeCloseTo(2 * POOL_RADIUS_M, 9);
      const lampRow = frontWallRow(b, ROW_SPACING, FACADES.shack.lampAlongM);
      expect(Math.abs(p.centreRow - lampRow) * ROW_SPACING).toBeLessThan(1);
    }
  });

  it('is brightest at the centre and black at the rim', () => {
    const t = paintLightPool();
    const lum = (i: number, j: number) => {
      const k = (j * t.width + i) * 4;
      return (t.data[k] ?? 0) + (t.data[k + 1] ?? 0) + (t.data[k + 2] ?? 0);
    };
    const spanX = t.width / 8; // 8 texels per metre
    // Centre is POOL_RADIUS_M from the inner edge; along the road it is mid-height.
    const ci = Math.floor((POOL_RADIUS_M / spanX) * t.width);
    const cj = Math.floor(t.height / 2);
    expect(lum(ci, cj)).toBeGreaterThan(300);
    expect(lum(0, 0)).toBe(0);
    expect(lum(0, cj)).toBe(0);
    expect(lum(ci, 0)).toBe(0);
    // Warm: red over blue everywhere it's lit.
    for (let k = 0; k < t.data.length; k += 4) {
      expect(t.data[k] ?? 0).toBeGreaterThanOrEqual(t.data[k + 2] ?? 0);
    }
  });
});
