import { describe, expect, it } from 'vitest';

import { buildWreckGeometry, paintWreck, wreckStance } from '../src/render/wreck.ts';
import { BUILDING_SHAPES, isAbandoned, type BuildingInstance } from '../src/world/buildings.ts';
import { placeStyle } from '../src/world/places.ts';

const ROW_SPACING = 4;
const WRECKS = ['rustedCar', 'burntCar'] as const;
const cars: BuildingInstance[] = WRECKS.flatMap((design) =>
  Array.from({ length: 20 }, (_, i) => ({
    design,
    row: 50 + i * 71,
    side: i % 2 ? (1 as const) : (-1 as const),
    frontM: 15,
  })),
);

const build = (
  building: BuildingInstance,
  ground: (row: number, x: number) => number,
  shift = (_row: number): number => 0,
) => {
  const { positions } = buildWreckGeometry({
    building,
    style: placeStyle(building),
    rowSpacing: ROW_SPACING,
    shift,
    baseY: 0,
    ground,
  });
  return Array.from({ length: positions.length / 3 }, (_, i) => ({
    row: building.row - (positions[i * 3 + 2] ?? NaN) / ROW_SPACING,
    x: positions[i * 3] ?? NaN,
    y: positions[i * 3 + 1] ?? NaN,
  }));
};

describe('wrecked cars', () => {
  it('can be searched', () => {
    expect(WRECKS.every(isAbandoned)).toBe(true);
  });

  it('stand on their own side of the road, about where their lot says', () => {
    for (const b of cars) {
      const { lengthM, depthM } = BUILDING_SHAPES[b.design];
      for (const v of build(b, () => 0)) {
        expect(v.x * b.side).toBeGreaterThan(b.frontM - 0.4);
        expect(v.x * b.side).toBeLessThan(b.frontM + depthM + 0.4);
        expect(v.row).toBeGreaterThan(b.row - 0.1);
        expect(v.row).toBeLessThan(b.row + lengthM / ROW_SPACING + 0.1);
        expect(v.y).toBeLessThan(1.7);
        expect(v.y).toBeGreaterThan(-0.4);
      }
    }
  });

  it('lie along a slope and follow the bend of the road', () => {
    const [b] = cars;
    if (!b) throw new Error('expected a car');
    const flat = build(b, () => 0);
    const slope = (row: number, x: number): number => (row - b.row) * 0.8 + x * 0.1;
    const lean = (row: number): number => (row - b.row) * 1.5;
    build(b, slope, lean).forEach((v, i) => {
      const was = flat[i];
      if (!was) throw new Error('expected the same corners');
      expect(v.x).toBeCloseTo(was.x + lean(was.row), 4);
      // The four wheels are on one plane here, so the whole car tips with it.
      expect(v.y - was.y).toBeCloseTo(slope(was.row, was.x), 4);
    });
  });

  it('are missing the wheel nearest the rider, unless the fire had them all', () => {
    for (const b of cars) {
      const { away, missing } = wreckStance(b, placeStyle(b));
      expect(missing).toBe(b.design === 'burntCar' ? null : away ? 'back' : 'front');
    }
  });

  it('are darker burnt than rusted, with more to see through', () => {
    const measure = (design: (typeof WRECKS)[number]) => {
      const { data } = paintWreck(design, placeStyle({ design, row: 100, side: 1, frontM: 15 }));
      let [light, solid] = [0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        solid++;
        light += (data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0);
      }
      return { solid, light: light / solid };
    };
    const [rusted, burnt] = [measure('rustedCar'), measure('burntCar')];
    expect(burnt.light).toBeLessThan(rusted.light * 0.8);
    expect(burnt.solid).toBeLessThan(rusted.solid);
  });
});
