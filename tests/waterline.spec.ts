import { afterEach, describe, expect, it } from 'vitest';
import { ROAD_HALF_M } from '../src/world/road.ts';

import { bakeChunk } from '../src/render/chunkBaker.ts';
import { forestTreesForChunk } from '../src/render/forestField.ts';
import { grassPlacements } from '../src/render/grassField.ts';
import { DEFAULT_TERRAIN } from '../src/render/terrainMesh.ts';
import { depthHeight } from '../src/render/spriteLayer.ts';
import { flatHeight, sceneryInRange } from '../src/world/scenery.ts';
import {
  DEFAULT_WATER_PARAMS,
  REED_BANK_M,
  REED_DEPTH_M,
  setWaterline,
  wetnessAt,
} from '../src/world/waterline.ts';
import { World } from '../src/world/world.ts';

const WATER_Y = DEFAULT_WATER_PARAMS.y;

afterEach(() => setWaterline(DEFAULT_WATER_PARAMS));

function tufts(y: number) {
  return grassPlacements({
    seed: 'mode7',
    rowStart: 0,
    rowEnd: 64,
    rowSpacing: 4,
    roadColSpacing: ROAD_HALF_M,
    landscapeColSpacing: 50,
    maxX: 200,
    ground: { at: () => y, roadAt: () => 0 },
  });
}

describe('waterline', () => {
  it('sorts ground into deep, shore and dry', () => {
    expect(wetnessAt(WATER_Y - REED_DEPTH_M - 0.1)).toBe('deep');
    expect(wetnessAt(WATER_Y)).toBe('shore');
    expect(wetnessAt(WATER_Y + REED_BANK_M + 0.1)).toBe('dry');
  });

  it('never floods the road', () => {
    for (const seed of ['mode7', 'other-day', 'a', 'b']) {
      const { depth } = new World(seed);
      for (let row = 0; row < 6000; row++) expect(depth.sample(row, 0)).toBeGreaterThan(WATER_Y);
    }
  });

  it('keeps every tree clear of the water', () => {
    const world = new World('mode7');
    const ground = depthHeight(world, 6, 50);
    const lowest = () => {
      let low = Infinity;
      for (let i = 0; i < 6; i++) {
        const chunk = bakeChunk(world, i, DEFAULT_TERRAIN);
        for (const t of forestTreesForChunk(world, chunk, DEFAULT_TERRAIN)) {
          // The sampler works on whole rows, and trees stand between them.
          const near = Math.max(
            ground.at(Math.floor(t.row), t.localX),
            ground.at(Math.floor(t.row) + 1, t.localX),
          );
          low = Math.min(low, near);
        }
      }
      return low;
    };
    expect(lowest()).toBeGreaterThanOrEqual(WATER_Y + DEFAULT_WATER_PARAMS.treeClearM);
    // The rule is what holds them back: with the water far down, trees reach lower ground.
    setWaterline({ y: -500 });
    expect(lowest()).toBeLessThan(WATER_Y + DEFAULT_WATER_PARAMS.treeClearM);
  });

  it('plants reeds at the shore, grass above it and nothing in deep water', () => {
    const shore = tufts(WATER_Y - 0.2);
    expect(shore.length).toBeGreaterThan(0);
    expect(shore.every((t) => t.reed)).toBe(true);
    const dry = tufts(WATER_Y + REED_BANK_M + 1);
    expect(dry.length).toBeGreaterThan(0);
    expect(dry.some((t) => t.reed)).toBe(false);
    expect(tufts(WATER_Y - 5)).toHaveLength(0);
  });

  it('keeps shrubs off wet ground but leaves rocks in the shallows', () => {
    const alpine = { sample: () => ({ forest: 0, coast: 0, alpine: 1 }) };
    const at = (y: number) => sceneryInRange('mode7', 0, 600, flatHeight(y), alpine);
    const shore = new Set(at(WATER_Y).map((i) => i.kind));
    expect(shore.has('boulder')).toBe(true);
    expect(shore.has('huckleberry')).toBe(false);
    expect(at(WATER_Y - 5)).toHaveLength(0);
  });
});
