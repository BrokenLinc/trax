import { describe, expect, it } from 'vitest';

import { sampleDayNight } from '../src/render/dayNight.ts';
import {
  ShadowMask,
  shadowSunFrom,
  sunMoved,
  type ShadowCaster,
  type ShadowSun,
} from '../src/render/shadowMask.ts';

const ROW_SPACING = 4;
/** Sun low in the west of the road: shadows fall toward +X and slightly forward. */
const LOW_SUN: ShadowSun = { dirX: 1, dirZ: 0, lengthPerM: 2, strength: 1 };

function maskWith(sun: ShadowSun, ...casters: ShadowCaster[]): ShadowMask {
  const mask = new ShadowMask(ROW_SPACING);
  mask.setChunk(0, 0, 256, casters);
  mask.setSun(sun);
  mask.flush();
  return mask;
}

describe('ShadowMask', () => {
  it('casts a tree shadow away from the sun, as long as height × lengthPerM', () => {
    const mask = maskWith(LOW_SUN, { kind: 'tree', row: 100, localX: -20, height: 15, width: 8 });
    // Length 30 m toward +X: the crown's shadow covers the road at x = 0.
    expect(mask.sample(0, 100)).toBeGreaterThan(0.5);
    // Nothing on the sun's side of the trunk, nothing past the tip.
    expect(mask.sample(-30, 100)).toBe(0);
    expect(mask.sample(15, 100)).toBe(0);
  });

  it('sweeps a building footprint along the shadow', () => {
    const mask = maskWith(LOW_SUN, {
      kind: 'box',
      rowStart: 200,
      rowEnd: 201.5,
      xMin: -14,
      xMax: -9,
      height: 3.5,
    });
    expect(mask.sample(-12, 200.5)).toBe(1);
    expect(mask.sample(-3, 200.5)).toBe(1);
    expect(mask.sample(0, 200.5)).toBe(0);
  });

  it('wraps rows around the ring without leaking between far-apart chunks', () => {
    const mask = new ShadowMask(ROW_SPACING);
    mask.setChunk(0, 0, 64, [{ kind: 'tree', row: 30, localX: -10, height: 10, width: 6 }]);
    mask.setSun(LOW_SUN);
    mask.flush();
    expect(mask.sample(0, 30)).toBeGreaterThan(0.5);
    mask.removeChunk(0);
    mask.setChunk(8, 512, 576, [{ kind: 'tree', row: 30 + 512, localX: 30, height: 10, width: 6 }]);
    mask.flush();
    expect(mask.sample(0, 30)).toBe(0);
  });

  it('draws a new chunk without disturbing shadows a neighbour casts into it', () => {
    const mask = new ShadowMask(ROW_SPACING);
    mask.setSun({ dirX: 0, dirZ: -1, lengthPerM: 2, strength: 1 });
    // A tree near the end of chunk 0 throws its shadow forward into chunk 1's rows.
    mask.setChunk(0, 0, 64, [{ kind: 'tree', row: 62, localX: 0, height: 20, width: 8 }]);
    mask.flush();
    expect(mask.sample(0, 70)).toBeGreaterThan(0.5);
    mask.setChunk(1, 64, 128, []);
    expect(mask.flush()).toBe(true);
    expect(mask.sample(0, 70)).toBeGreaterThan(0.5);
  });

  it('only re-bakes when the sun moves enough to see', () => {
    const mask = new ShadowMask(ROW_SPACING);
    mask.setSun(LOW_SUN);
    expect(mask.flush()).toBe(true);
    mask.setSun({ ...LOW_SUN, lengthPerM: 2.02 });
    expect(mask.flush()).toBe(false);
    mask.setSun({ ...LOW_SUN, dirX: 0.8, dirZ: -0.6 });
    expect(mask.flush()).toBe(true);
    expect(sunMoved(LOW_SUN, { ...LOW_SUN, lengthPerM: 3 })).toBe(true);
  });
});

describe('shadowSunFrom', () => {
  it('casts long, strong shadows at golden hour and none at night', () => {
    const gold = sampleDayNight(0.7);
    const goldSun = shadowSunFrom(gold.sun, gold.sunElevation, gold.sun.intensity);
    expect(goldSun.strength).toBe(1);
    expect(goldSun.lengthPerM).toBeGreaterThan(2);
    expect(Math.hypot(goldSun.dirX, goldSun.dirZ)).toBeCloseTo(1, 9);

    const noon = sampleDayNight(0.5);
    expect(shadowSunFrom(noon.sun, noon.sunElevation, noon.sun.intensity).lengthPerM).toBeLessThan(
      0.2,
    );

    const night = sampleDayNight(0.95);
    expect(shadowSunFrom(night.sun, night.sunElevation, night.sun.intensity).strength).toBe(0);
  });
});
