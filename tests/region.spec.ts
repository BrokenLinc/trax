import { describe, expect, it } from 'vitest';
import {
  DepthMap,
  DEFAULT_DEPTH_PARAMS,
  depthColToMetres,
  metresToDepthCol,
} from '../src/world/depthMap.ts';
import {
  DEFAULT_REGION_PARAMS,
  REGION_KINDS,
  REGION_PROFILES,
  RegionField,
  type RegionWeights,
} from '../src/world/region.ts';
import { World } from '../src/world/world.ts';

function total(w: RegionWeights): number {
  return REGION_KINDS.reduce((sum, k) => sum + w[k], 0);
}

describe('RegionField', () => {
  it('weights sum to 1 everywhere, negative rows included', () => {
    const field = new RegionField('mode7');
    for (let row = -3000; row <= 6000; row += 7) {
      expect(total(field.sample(row))).toBeCloseTo(1, 9);
    }
  });

  it('is a pure function of seed and row', () => {
    const a = new RegionField('mode7');
    const b = new RegionField('mode7');
    for (let row = 0; row < 5000; row += 97) {
      expect(a.sample(row)).toEqual(b.sample(row));
      expect(a.side(row)).toBe(b.side(row));
    }
  });

  it('is one region in the middle of a stretch', () => {
    const field = new RegionField('mode7');
    const len = DEFAULT_REGION_PARAMS.stretchRows;
    for (let i = -3; i < 10; i++) {
      const w = field.sample(i * len + len / 2);
      expect(w[field.stretchKind(i)]).toBe(1);
    }
  });

  it('crossfades without jumps: no row-to-row weight change bigger than a smooth fade allows', () => {
    const field = new RegionField('mode7');
    const { fadeRows } = DEFAULT_REGION_PARAMS;
    // A smoothstep over half the fade peaks at 1.5 / (fadeRows / 2) per row, split in halves.
    const maxStep = (1.5 / (fadeRows / 2)) * 0.5 + 1e-9;
    let prev = field.sample(-2000);
    for (let row = -1999; row <= 8000; row++) {
      const next = field.sample(row);
      for (const kind of REGION_KINDS) {
        expect(Math.abs(next[kind] - prev[kind])).toBeLessThanOrEqual(maxStep);
      }
      prev = next;
    }
  });

  it('uses every region somewhere along the default seed', () => {
    const field = new RegionField('mode7');
    const seen = new Set(Array.from({ length: 40 }, (_, i) => field.stretchKind(i)));
    expect(seen.size).toBe(REGION_KINDS.length);
  });

  it('pinning forces one region everywhere', () => {
    const field = new RegionField('mode7', { ...DEFAULT_REGION_PARAMS, pinned: 'coast' });
    for (let row = 0; row < 3000; row += 61) {
      expect(field.sample(row)).toEqual({ forest: 0, coast: 1, alpine: 0 });
      expect(field.dominant(row)).toBe('coast');
    }
  });

  it('keeps the side signal inside ±1 and lets it cross zero', () => {
    const field = new RegionField('mode7');
    let left = false;
    let right = false;
    for (let row = 0; row < 20000; row += 13) {
      const s = field.side(row);
      expect(Math.abs(s)).toBeLessThanOrEqual(1);
      if (s < -0.9) left = true;
      if (s > 0.9) right = true;
    }
    expect(left && right).toBe(true);
  });
});

describe('RegionField.crossSection', () => {
  const pinned = (kind: 'forest' | 'coast' | 'alpine'): RegionField =>
    new RegionField('mode7', { ...DEFAULT_REGION_PARAMS, pinned: kind });

  it('leaves the road and shoulder level', () => {
    for (const kind of REGION_KINDS) {
      const field = pinned(kind);
      for (let row = 0; row < 4000; row += 37) {
        for (const x of [-15, -6, 0, 6, 15]) {
          expect(Math.abs(field.crossSection(row, x))).toBe(0);
        }
      }
    }
  });

  it('drops on one side and rises on the other, by the profile amounts at full side', () => {
    const field = pinned('coast');
    const profile = REGION_PROFILES.coast;
    let row = 0;
    while (Math.abs(field.side(row)) < 1) row++;
    const dropSign = Math.sign(field.side(row));
    expect(field.crossSection(row, dropSign * 200)).toBeCloseTo(-profile.dropM, 6);
    expect(field.crossSection(row, -dropSign * 200)).toBeCloseTo(profile.riseM, 6);
  });

  it('makes the coast a cliff: most of the fall inside the 15–30 m shoulder columns', () => {
    const field = pinned('coast');
    let row = 0;
    while (Math.abs(field.side(row)) < 1) row++;
    const d = Math.sign(field.side(row));
    const fall = field.crossSection(row, d * 15) - field.crossSection(row, d * 30);
    expect(fall).toBeGreaterThan(REGION_PROFILES.coast.dropM * 0.9);
  });
});

describe('DepthMap with regions', () => {
  it('round-trips depth columns and metres', () => {
    for (const x of [-500, -56, -30, -15, -6, -2, 0, 3, 6, 15, 30, 56, 1556]) {
      expect(depthColToMetres(metresToDepthCol(x))).toBeCloseTo(x, 9);
    }
  });

  it('adds the cross-section beside the road and nothing on it', () => {
    const region = new RegionField('mode7', { ...DEFAULT_REGION_PARAMS, pinned: 'alpine' });
    const plain = new DepthMap('mode7', DEFAULT_DEPTH_PARAMS);
    const ledged = new DepthMap('mode7', DEFAULT_DEPTH_PARAMS, region);
    for (let row = 0; row < 2000; row += 41) {
      expect(ledged.sample(row, 0)).toBe(plain.sample(row, 0));
      expect(ledged.sample(row, 1)).toBe(plain.sample(row, 1));
      for (const col of [-3, -2, -1.48, 1.48, 2, 3]) {
        const expected = plain.sample(row, col) + region.crossSection(row, depthColToMetres(col));
        expect(ledged.sample(row, col)).toBeCloseTo(expected, 9);
      }
    }
  });

  it('World wires the same region into its depth map and keeps it on reseed', () => {
    const world = new World('mode7');
    world.region.setParams({ ...DEFAULT_REGION_PARAMS, pinned: 'coast' });
    expect(world.region.dominant(100)).toBe('coast');
    world.reseed('other');
    expect(world.region.getParams().pinned).toBe('coast');
    expect(world.getParams().region?.pinned).toBe('coast');
  });
});

describe('rock shading', () => {
  it('is soil on flat ground and rock on a cliff, for either normal winding', async () => {
    const { rockWeight } = await import('../src/render/rockTexture.ts');
    expect(rockWeight(1)).toBe(0);
    expect(rockWeight(-1)).toBe(0);
    expect(rockWeight(-Math.cos((30 * Math.PI) / 180))).toBe(0);
    expect(rockWeight(Math.cos((60 * Math.PI) / 180))).toBe(1);
    expect(rockWeight(0)).toBe(1);
  });

  it('paints an opaque, deterministic tile', async () => {
    const { paintRockFace } = await import('../src/render/rockTexture.ts');
    const a = paintRockFace(32);
    expect(a).toEqual(paintRockFace(32));
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
  });

  it('bakes rock weights onto the coast cliff and none on the road', async () => {
    const { bakeChunk } = await import('../src/render/chunkBaker.ts');
    const world = new World('mode7');
    world.region.setParams({ ...DEFAULT_REGION_PARAMS, pinned: 'coast' });
    let fullRow = 0;
    while (Math.abs(world.region.side(fullRow)) < 1) fullRow++;
    const chunk = bakeChunk(world, Math.floor(fullRow / 16), {
      rowsPerChunk: 16,
      cols: 13,
      rowSpacing: 4,
      roadColSpacing: 6,
      landscapeColSpacing: 50,
    });
    const rock = chunk.geometry.getAttribute('rock');
    const cols = 13;
    const centre = 6;
    let roadMax = 0;
    let shoulderMax = 0;
    for (let r = 0; r < 17; r++) {
      roadMax = Math.max(roadMax, rock.getX(r * cols + centre));
      for (const c of [centre - 3, centre - 2, centre + 2, centre + 3]) {
        shoulderMax = Math.max(shoulderMax, rock.getX(r * cols + c));
      }
    }
    expect(roadMax).toBe(0);
    expect(shoulderMax).toBeGreaterThan(0.9);
  });
});
