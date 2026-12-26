import { afterEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_FOREST_TUNING,
  forestPlacements,
  getForestTuning,
  setForestTuning,
} from '../src/render/forestField.ts';
import {
  DEFAULT_BUILDING_SPAWN,
  buildingsInRange,
  getBuildingSpawn,
  setBuildingSpawn,
} from '../src/world/buildings.ts';

const flat = { at: () => 0 };
const ROW_SPACING = 4;
const forest = { seed: 'mode7', rowStart: 0, rowEnd: 256, rowSpacing: ROW_SPACING, maxX: 400 };

afterEach(() => {
  setBuildingSpawn(DEFAULT_BUILDING_SPAWN);
  setForestTuning(DEFAULT_FOREST_TUNING);
});

describe('building spawn tuning', () => {
  it('drives how many buildings spawn, which side, and how far out', () => {
    setBuildingSpawn({ chance: 0 });
    expect(buildingsInRange('mode7', 0, 2000, flat, ROW_SPACING)).toHaveLength(0);
    setBuildingSpawn({
      chance: 1,
      lotRows: 20,
      minGapM: 0,
      leftChance: 1,
      frontMinM: 30,
      frontMaxM: 31,
    });
    const all = buildingsInRange('mode7', 0, 2000, flat, ROW_SPACING);
    expect(all.length).toBeGreaterThanOrEqual(100);
    for (const b of all) {
      expect(b.side).toBe(-1);
      expect(b.frontM).toBeGreaterThanOrEqual(30);
      expect(b.frontM).toBeLessThanOrEqual(31);
    }
  });

  it('keeps the settings sane', () => {
    setBuildingSpawn({ lotRows: 1.4, minGapM: -5, frontMinM: 20, frontMaxM: 18 });
    const s = getBuildingSpawn();
    expect(s.lotRows).toBe(4);
    expect(s.minGapM).toBe(0);
    expect(s.frontMaxM).toBe(20);
    // A lot has to hold its shack and the gap after it.
    setBuildingSpawn({ lotRows: 10, minGapM: 200 });
    expect(getBuildingSpawn().lotRows).toBe(52);
  });
});

describe('forest tuning', () => {
  it('defaults to the tuned forest', () => {
    expect(getForestTuning()).toEqual(DEFAULT_FOREST_TUNING);
  });

  it('scales density, distance, height and lean', () => {
    const base = forestPlacements(forest);
    setForestTuning({ farKeep: 0, nearKeep: 0 });
    expect(forestPlacements(forest)).toHaveLength(0);
    setForestTuning({ ...DEFAULT_FOREST_TUNING, minM: 60, heightScale: 2, tiltDeg: 0 });
    const tuned = forestPlacements(forest);
    expect(tuned.length).toBeGreaterThan(0);
    expect(tuned.length).toBeLessThan(base.length);
    for (const t of tuned) {
      expect(Math.abs(t.localX)).toBeGreaterThanOrEqual(60);
      expect(Math.abs(t.tilt)).toBe(0);
    }
    const tallest = (list: typeof base) => Math.max(...list.map((t) => t.height));
    expect(tallest(tuned)).toBeGreaterThan(tallest(base));
  });
});
