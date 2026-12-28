import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';

import { buildDecorGeometry, buildingPoi } from '../src/render/buildingLayer.ts';
import { hasGlyph } from '../src/render/pixelFont.ts';
import { paintFront, paintRoofSign, paintSide } from '../src/render/placePaint.ts';
import {
  BUILDING_DESIGNS,
  BUILDING_SHAPES,
  DEFAULT_BUILDING_SPAWN,
  FACADES,
  buildingForLot,
  designForLot,
  hasPumps,
  isAbandoned,
  isWreck,
  setBuildingSpawn,
  type BuildingInstance,
} from '../src/world/buildings.ts';
import { DECOR, DECOR_KINDS, DECOR_SHEET, PLACE_PX_PER_M } from '../src/world/decor.ts';
import { placeStyle } from '../src/world/places.ts';
import { PULL_OFF_LANE_HALF_M, pullOffFor } from '../src/world/pullOff.ts';
import { flatHeight } from '../src/world/scenery.ts';

const ROW_SPACING = 4;
/** A spread of buildings of every kind, both sides of the road. */
const samples: BuildingInstance[] = BUILDING_DESIGNS.flatMap((design) =>
  Array.from({ length: 60 }, (_, i) => ({
    design,
    row: 50 + i * 71,
    side: i % 2 ? (1 as const) : (-1 as const),
    frontM: 15 + (i % 7) * 0.2 + BUILDING_SHAPES[design].yardM,
  })),
);

describe('kinds of place', () => {
  afterEach(() => setBuildingSpawn(DEFAULT_BUILDING_SPAWN));

  it('take turns: all of them in every run of lots, never two alike in a row', () => {
    const n = BUILDING_DESIGNS.length;
    for (const seed of ['mode7', 'other-day']) {
      const kinds = Array.from({ length: n * 40 }, (_, i) => designForLot(seed, i - n * 10));
      for (let i = 0; i < kinds.length; i += n) {
        expect(new Set(kinds.slice(i, i + n)).size).toBe(n);
      }
      for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
    }
  });

  it('can be held to one kind', () => {
    setBuildingSpawn({ design: 'diner', chance: 1 });
    for (let lot = 0; lot < 10; lot++) {
      expect(buildingForLot('mode7', lot, flatHeight(), ROW_SPACING)?.design).toBe('diner');
    }
  });

  it('gives way to a shack where the ground is too uneven for the kind it wanted', () => {
    setBuildingSpawn({ chance: 1 });
    // Steep enough that only a short, shallow building spans little enough of it.
    const slope = { at: (row: number, x: number) => row * 4 * 0.26 + Math.abs(x) * 0.18 };
    const lots = Array.from({ length: 30 }, (_, i) => i);
    const garage = lots.find((lot) => designForLot('mode7', lot) === 'garage') ?? -1;
    expect(buildingForLot('mode7', garage, slope, ROW_SPACING)?.design).toBe('shack');
  });
});

describe('place style', () => {
  it('is the same on every visit and differs between places', () => {
    for (const b of samples.slice(0, 5)) expect(placeStyle(b)).toEqual(placeStyle({ ...b }));
    for (const design of BUILDING_DESIGNS) {
      const looks = samples.filter((b) => b.design === design).map(placeStyle);
      const paints = new Set(looks.map((s) => `${s.wall}|${s.wallColor.join()}|${s.roof}`));
      // A burnt car has no paint left to tell it by.
      if (design !== 'burntCar') expect(paints.size).toBe(60);
      expect(new Set(looks.map((s) => s.name)).size).toBeGreaterThan(5);
    }
  });

  it('only uses letters the sign font has', () => {
    for (const b of samples) {
      const s = placeStyle(b);
      for (const char of `${s.name}${s.roofSign ?? ''}`) expect(hasGlyph(char)).toBe(true);
    }
  });

  it('names the marker after the sign', () => {
    const b = samples[70];
    if (!b) throw new Error('expected a sample');
    expect(buildingPoi(b, flatHeight(), ROW_SPACING).name).toBe(placeStyle(b).name);
  });
});

describe('decor placement', () => {
  it('stands outside the walls and clear of the lane, the door and the name', () => {
    for (const b of samples) {
      const shape = BUILDING_SHAPES[b.design];
      const f = FACADES[b.design];
      const lane = pullOffFor(b, ROW_SPACING).padM + PULL_OFF_LANE_HALF_M;
      for (const d of placeStyle(b).decor) {
        const { w, h } = DECOR[d.kind];
        const inner = d.outM - w / 2;
        if (isWreck(b.design)) {
          // Dumped behind the car, off the side the rider sees.
          expect(inner).toBeGreaterThan(b.frontM + shape.depthM);
          continue;
        }
        if (d.alongM < 0) {
          expect(inner).toBeGreaterThanOrEqual(b.frontM);
          if (h > 1.5) expect(inner).toBeGreaterThanOrEqual(b.frontM + shape.depthM - 1e-9);
          continue;
        }
        expect(d.outM + w / 2).toBeLessThanOrEqual(b.frontM);
        // Something small may lean over the worn edge of the lane, never its wheel ruts.
        expect(inner).toBeGreaterThan(lane - 1);
        if (d.kind === 'gasPump') continue;
        const along = b.side > 0 ? shape.lengthM - d.alongM : d.alongM;
        const inDoorway = along > f.doorAlongM && along < f.doorAlongM + f.doorWidthM;
        expect(inDoorway).toBe(false);
      }
    }
  });

  it('puts pumps wherever the tank can be filled and produce at every stand', () => {
    for (const b of samples) {
      const kinds = placeStyle(b).decor.map((d) => d.kind);
      // A pump to see is a pump to use.
      if (hasPumps(b.design)) expect(kinds).toContain('gasPump');
      else expect(kinds).not.toContain('gasPump');
      if (b.design === 'produce') expect(kinds).toContain('produceStand');
    }
  });

  it('rests each card on the ground under it, on the skewed road line', () => {
    const b: BuildingInstance = { design: 'junk', row: 50, side: 1, frontM: 17 };
    const shift = (row: number): number => 0.3 * (row - 50) ** 2;
    const ground = (row: number, x: number): number => 0.1 * x + 0.05 * row;
    const decor = [{ kind: 'tires' as const, alongM: 2, outM: 16, mirrored: false }];
    const { positions } = buildDecorGeometry({
      building: b,
      decor,
      rowSpacing: ROW_SPACING,
      shift,
      baseY: 1,
      ground,
    });
    const xs = [...positions].filter((_, i) => i % 3 === 0);
    const ys = [...positions].filter((_, i) => i % 3 === 1);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(shift(50.5) + 16, 5);
    const foot = Math.min(...ys) + 1;
    expect(foot).toBeLessThanOrEqual(ground(50.5, 16 - DECOR.tires.w / 2));
    expect(foot).toBeGreaterThan(ground(50.5, 16 - DECOR.tires.w / 2) - 0.1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(DECOR.tires.h, 5);
  });
});

describe('decor sheet', () => {
  it('matches the layout, with a picture in every box standing on its bottom edge', async () => {
    const { data, info } = await sharp('public/sprites/buildings/decor.png')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([DECOR_SHEET.width, DECOR_SHEET.height]);
    const drawn = (x: number, y: number): boolean => (data[(y * info.width + x) * 4 + 3] ?? 0) > 0;
    for (const kind of DECOR_KINDS) {
      const r = DECOR_SHEET.rects[kind];
      const columns = Array.from({ length: r.w }, (_, i) => r.x + i);
      expect(columns.some((x) => drawn(x, r.y + r.h - 1))).toBe(true);
      let count = 0;
      for (const x of columns) for (let y = r.y; y < r.y + r.h; y++) if (drawn(x, y)) count++;
      expect(count).toBeGreaterThan(r.w * r.h * 0.15);
    }
  });
});

describe('painted walls', () => {
  const lit = (data: Uint8Array): number => {
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if ((data[i] ?? 0) > 60) n++;
    return n;
  };

  it('paints every house at its own size, lit at night unless abandoned', () => {
    for (const design of BUILDING_DESIGNS.filter((d) => !isWreck(d))) {
      const shape = BUILDING_SHAPES[design];
      const b: BuildingInstance = { design, row: 100, side: 1, frontM: 16 };
      const style = placeStyle(b);
      const front = paintFront(design, style);
      const side = paintSide(design, style);
      expect(front.color.width).toBe(Math.round(shape.lengthM * PLACE_PX_PER_M));
      expect(front.color.height).toBe(Math.round(shape.wallM * PLACE_PX_PER_M));
      expect(side.color.width).toBe(Math.round(shape.depthM * PLACE_PX_PER_M));
      if (isAbandoned(design)) {
        expect(lit(front.glow.data) + lit(side.glow.data)).toBe(0);
        expect(style.roofSign).toBeNull();
      } else expect(lit(front.glow.data)).toBeGreaterThan(50);
      // The gable is cut to a point: nothing at the top corners, wall at the peak and foot.
      expect(side.color.alpha(0, 0)).toBe(0);
      expect(side.color.alpha(side.color.width >> 1, 1)).toBe(255);
      expect(side.color.alpha(1, side.color.height - 1)).toBe(255);
    }
  });

  it('shows more bare wall the more worn a place is', () => {
    const style = { ...placeStyle({ design: 'diner', row: 100, side: 1, frontM: 16 }), patches: 0 };
    const painted = (wear: number): number => {
      const { data } = paintSide('diner', {
        ...style,
        wall: 'clapboard',
        wallColor: [20, 60, 200],
        trimColor: [20, 60, 200],
        wear,
      }).color;
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if ((data[i + 2] ?? 0) > (data[i] ?? 0) + 30) n++;
      return n;
    };
    expect(painted(0.1)).toBeGreaterThan(painted(0.5) * 1.1);
    expect(painted(0.5)).toBeGreaterThan(painted(0.95) * 1.2);
  });

  it('has a roof sign only for a place with a word for it', () => {
    const style = placeStyle({ design: 'diner', row: 100, side: 1, frontM: 16 });
    expect(paintRoofSign({ ...style, roofSign: null })).toBeNull();
    const sign = paintRoofSign({ ...style, roofSign: 'EATS' });
    expect(sign && lit(sign.glow.data)).toBeGreaterThan(200);
  });
});
