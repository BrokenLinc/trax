import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';

import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import { RIDER_BASE_URL, RIDER_HAIR_URL } from '../src/render/riderGear.ts';
import {
  DEFAULT_RIDER_MOTION,
  HAIR_REACH,
  RiderMotion,
  TREAD_PITCH_PX,
  TYRE,
  gustAt,
  hairShift,
  paintHair,
  paintTread,
  treadSmear,
  treadStep,
  tyreLight,
  type HairWind,
  type Pixels,
} from '../src/render/riderMotion.ts';

const load = async (url: string): Promise<Pixels> => {
  const { data, info } = await sharp(readFileSync(`public${url}`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
};
const copy = (p: Pixels): Pixels => ({ ...p, data: p.data.slice() });
let base: Pixels;
let hair: Pixels;
beforeAll(async () => {
  [base, hair] = await Promise.all([load(RIDER_BASE_URL), load(RIDER_HAIR_URL)]);
});

const ride = (speed: number, seconds: number): RiderMotion => {
  const m = new RiderMotion();
  for (let i = 0; i < seconds * 60; i++) m.step(1 / 60, speed, 4);
  return m;
};

describe('wheel', () => {
  it('turns at true speed when crawling and never far enough to look backwards', () => {
    const metres = 0.01;
    expect(treadStep(metres)).toBeCloseTo((metres * 120) / 1.82, 1);
    expect(treadStep(-metres)).toBeCloseTo(-treadStep(metres), 9);
    let last = 0;
    for (let m = 0.01; m < 2; m += 0.01) {
      const step = treadStep(m);
      expect(step).toBeGreaterThanOrEqual(last);
      expect(step).toBeLessThan(TREAD_PITCH_PX / 2);
      last = step;
    }
  });

  it('shows separate blocks at a crawl and a blur at road speed', () => {
    expect(treadSmear(0.5)).toBe(0);
    expect(treadSmear(-6)).toBe(1);
  });

  it('paints only the tyre, and moves when rolled', () => {
    const light = tyreLight(base);
    const a = copy(base);
    const b = copy(base);
    paintTread(a, light, 0, 0, 1);
    paintTread(b, light, 3, 0, 1);
    expect(a.data).not.toEqual(b.data);
    for (let i = 0; i < a.data.length; i++) {
      const x = (i >> 2) % base.width;
      const y = Math.floor((i >> 2) / base.width);
      const tyre = x >= TYRE.x0 && x <= TYRE.x1 && y >= TYRE.y0 && y <= TYRE.y1;
      if (!tyre || i % 4 === 3) expect(a.data[i]).toBe(base.data[i]);
    }
  });
});

describe('hair', () => {
  const wind = (over: Partial<HairWind> = {}): HairWind => ({
    wind: 0.6,
    gust: 1,
    wave: 0,
    flutter: 0,
    ...over,
  });

  it('stays put at the roots and moves most at the tips', () => {
    expect(hairShift(30, 6, wind(), 1)).toEqual({ dx: 0, dy: 0 });
    const reach = (x: number): number => {
      let most = 0;
      for (let k = 0; k < 40; k++) {
        const { dx, dy } = hairShift(x, 8, wind({ wind: 1, wave: k, flutter: k * 1.7 }), 1);
        most = Math.max(most, Math.hypot(dx, dy));
      }
      return most;
    };
    expect(reach(46)).toBeGreaterThan(reach(39) * 2);
  });

  it('blows wider the faster the bike goes', () => {
    const swing = (speed: number): number => {
      const m = ride(speed, 3);
      const ys: number[] = [];
      for (let i = 0; i < 240; i++) {
        m.step(1 / 60, speed, 4);
        ys.push(hairShift(46, 8, m.hair, 1).dy);
      }
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(swing(0)).toBeGreaterThan(0.5);
    expect(swing(5)).toBeGreaterThan(swing(0) * 1.5);
    expect(swing(12)).toBeGreaterThan(swing(5));
  });

  it('never leaves pixels floating off the head, at any speed', () => {
    for (const speed of [0, 3, 7, 13.5]) {
      const m = ride(speed, 2);
      for (let f = 0; f < 30; f++) {
        for (let i = 0; i < 5; i++) m.step(1 / 60, speed, 4);
        const out: Pixels = { ...base, data: new Uint8ClampedArray(base.data.length) };
        paintHair(out, hair, m.hair, 1);
        const solid = (x: number, y: number): boolean =>
          (out.data[(y * out.width + x) * 4 + 3] ?? 0) > 0;
        for (let y = HAIR_REACH.y0; y <= HAIR_REACH.y1; y++) {
          for (let x = 40; x <= HAIR_REACH.x1; x++) {
            if (!solid(x, y)) continue;
            let near = 0;
            for (let j = -1; j <= 1; j++)
              for (let i = -1; i <= 1; i++) if (solid(x + i, y + j)) near++;
            expect(near).toBeGreaterThan(1);
          }
        }
      }
    }
  });

  it('gusts stay within bounds', () => {
    for (let t = 0; t < 200; t += 0.1) expect(Math.abs(gustAt(t) - 1)).toBeLessThanOrEqual(0.351);
  });
});

describe('RiderMotion', () => {
  it('takes its defaults from mode7Defaults', () => {
    expect(DEFAULT_RIDER_MOTION).toEqual(MODE7_DEFAULTS.riderMotion);
  });

  it('redraws a parked bike only for the hair, at the chosen rate', () => {
    const m = new RiderMotion();
    let draws = 0;
    for (let i = 0; i < 120; i++) if (m.step(1 / 60, 0, 4)) draws++;
    expect(draws).toBe(24);
    expect(m.rolled).toBe(0);
    m.params.hair = false;
    expect(m.step(1 / 60, 0, 4)).toBe(false);
    expect(m.step(1 / 60, 3, 4)).toBe(true);
  });
});
