import { createRng, deriveSeed } from './rng.ts';
import { makeNoise2D, type Noise2D } from './noise.ts';
import type { RegionWeights } from './region.ts';
import { wetnessAt } from './waterline.ts';

export type SceneryKind =
  | 'shrub'
  | 'bloom'
  | 'flowers'
  | 'post'
  | 'rock'
  | 'fern'
  | 'beachGrass'
  | 'salal'
  | 'huckleberry'
  | 'boulder'
  | 'nurseLog';

/** Kinds that are not alive and so may sit on bare rock. */
const INERT: ReadonlySet<SceneryKind> = new Set(['rock', 'boulder', 'post']);

/** How many baked hue stops each kind has. A patch shares one index. */
export const HUE_STOPS: Record<SceneryKind, number> = {
  shrub: 3,
  bloom: 3,
  flowers: 3,
  post: 1,
  rock: 1,
  fern: 1,
  beachGrass: 1,
  salal: 1,
  huckleberry: 1,
  boulder: 1,
  nurseLog: 1,
};

/** Region weights for one row. Omitted means forest, the pre-region mix. */
export interface ScenerySampler {
  sample(row: number): RegionWeights;
}

const FOREST_ONLY: RegionWeights = { forest: 1, coast: 0, alpine: 0 };

export interface SceneryInstance {
  kind: SceneryKind;
  /** Absolute world row. The sprite sits on this row's depth sample. */
  row: number;
  /** Metres right of the centreline, before the bend offset is applied. */
  localX: number;
  /** Sprite height in metres. */
  height: number;
  /** Mirror the card on X. The plane still faces world +Z. */
  flip: boolean;
  /** Index into this kind's hue stops. A grove shares one value. */
  hue: number;
}

/** Ground height in metres at a row and a road-local X. */
export interface SceneryHeight {
  at(row: number, localX: number): number;
}

/** Nothing is allowed inside this distance of the centreline. */
export const SCENERY_CLEARANCE_M = 8;

/** A spot this far below the road is a valley floor. Grass carpets it; the forest does too. */
export const VALLEY_DROP_M = 6;

const SHOULDER_MAX_M = 28;

/**
 * Cross-slope (rise over run) where soil gives way to bare rock: tan 38°,
 * the angle the terrain shader starts blending in the rock texture.
 */
export const ROCK_SLOPE = Math.tan((38 * Math.PI) / 180);

/**
 * Steepest cross-slope within `windowM` metres either side of `localX`.
 * A window wider than zero also catches a plant standing on a cliff lip,
 * where the ground under it is flat but falls away a step farther out.
 */
export function crossSlope(
  height: SceneryHeight,
  row: number,
  localX: number,
  windowM = 0,
): number {
  const step = 1.5;
  let worst = 0;
  for (let x = localX - windowM; x <= localX + windowM + 1e-9; x += step) {
    const dy = height.at(row, x + step * 0.5) - height.at(row, x - step * 0.5);
    worst = Math.max(worst, Math.abs(dy) / step);
  }
  return worst;
}

/** True where a plant would hang off rock: on a face, or within `windowM` of one. */
export function onRock(height: SceneryHeight, row: number, localX: number, windowM = 0): boolean {
  return crossSlope(height, row, localX, windowM) > ROCK_SLOPE;
}
const forestNoise = new Map<string, Noise2D>();

function noiseFor(seed: string): Noise2D {
  const hit = forestNoise.get(seed);
  if (hit) return hit;
  const noise = makeNoise2D(deriveSeed(seed, 'forest'));
  forestNoise.set(seed, noise);
  return noise;
}

function unit(noise: Noise2D, x: number, y: number): number {
  return noise(x, y) * 0.5 + 0.5;
}

function hueIndex(value: number, stops: number): number {
  if (stops <= 1) return 0;
  const i = Math.floor(value * stops);
  return i >= stops ? stops - 1 : i;
}

/** Stand height, then a small individual jitter that cannot drop below `min`. */
function standHeight(min: number, max: number, stand: number, jitter: number): number {
  const span = max - min;
  const base = min + stand * span;
  const wobble = (jitter - 0.5) * span * 0.18;
  return Math.max(min, base + wobble);
}

interface Plant {
  kind: SceneryKind;
  localX: number;
  height: number;
  hue: number;
}

/**
 * Shoulder props for one integer row. Trees live in the chunk-baked forest.
 * Shrubs, flowers, posts, and rocks stay here, off the asphalt.
 */
export function sceneryForRow(
  seed: string,
  row: number,
  height: SceneryHeight,
  region?: ScenerySampler,
): SceneryInstance[] {
  const rng = createRng(deriveSeed(seed, `scenery:${row}`));
  const w = region?.sample(row) ?? FOREST_ONLY;
  const noise = noiseFor(seed);
  const plants: Plant[] = [];

  for (const side of [-1, 1] as const) {
    const shrubStand = unit(noise, row * 0.05, side * 3.2);
    // The generic shrub thins out on the headland and the pass, where the
    // regional species below take its place.
    const shrubGate = 0.4 + 0.35 * w.coast + 0.25 * w.alpine;
    if (unit(noise, row * 0.09, side * 3.2) > shrubGate) {
      plants.push({
        kind: 'shrub',
        localX:
          side * (SCENERY_CLEARANCE_M + 0.6 + rng() * (SHOULDER_MAX_M - SCENERY_CLEARANCE_M - 0.6)),
        height: standHeight(0.5, 2.2, shrubStand, rng()),
        hue: hueIndex(shrubStand, HUE_STOPS.shrub),
      });
    }

    const flowerStand = unit(noise, row * 0.045, side * 7.2);
    if (flowerStand > 0.64) {
      plants.push({
        kind: 'flowers',
        localX: side * (SCENERY_CLEARANCE_M + 1 + rng() * 22),
        height: standHeight(0.45, 0.9, flowerStand, rng()),
        hue: hueIndex(flowerStand, HUE_STOPS.flowers),
      });
    }

    const bloomStand = unit(noise, row * 0.03, side * 9.4);
    if (bloomStand > 0.73 + 0.27 * (w.coast + w.alpine)) {
      plants.push({
        kind: 'bloom',
        localX: side * (SCENERY_CLEARANCE_M + 2 + rng() * 16),
        height: standHeight(0.7, 1.8, bloomStand, rng()),
        hue: hueIndex(bloomStand, HUE_STOPS.bloom),
      });
    }
  }

  if (rng() < 0.03) {
    const side = rng() < 0.5 ? -1 : 1;
    const kind: SceneryKind = rng() < 0.55 ? 'post' : 'rock';
    plants.push({
      kind,
      localX: side * (SCENERY_CLEARANCE_M + 0.4 + rng() * 6),
      height: kind === 'post' ? 1.1 + rng() * 0.35 : 0.55 + rng() * 0.6,
      hue: 0,
    });
  }

  regionalPlants(seed, row, noise, w, plants);

  // Rocks may sit on a face or in the shallows; everything that grows needs dry soil.
  // The grass field plants the shore with reeds.
  const rooted = plants.filter((p) => {
    const wet = wetnessAt(height.at(row, p.localX));
    if (INERT.has(p.kind)) return wet !== 'deep';
    return wet === 'dry' && !onRock(height, row, p.localX);
  });
  return rooted.map((plant) => ({
    kind: plant.kind,
    row,
    localX: plant.localX,
    height: plant.height,
    flip: plant.kind === 'post' || plant.kind === 'rock' ? false : rng() < 0.5,
    hue: plant.hue,
  }));
}

/**
 * Each region's own shoulder species. A separate stream from the generic
 * layer, so adding these did not reshuffle the forest's existing shoulder.
 * Each species is gated by its region's weight, which makes crossfades mix.
 */
function regionalPlants(
  seed: string,
  row: number,
  noise: Noise2D,
  w: RegionWeights,
  out: Plant[],
): void {
  const rng = createRng(deriveSeed(seed, `scenery-region:${row}`));
  for (const side of [-1, 1] as const) {
    const near = (minM: number, spanM: number): number =>
      side * (SCENERY_CLEARANCE_M + minM + rng() * spanM);

    const fernStand = unit(noise, row * 0.06 + 200, side * 5.1);
    if (fernStand > 0.42 && rng() < w.forest) {
      out.push({
        kind: 'fern',
        localX: near(0.8, 16),
        height: standHeight(0.6, 1.2, fernStand, rng()),
        hue: 0,
      });
    }
    const salalStand = unit(noise, row * 0.04 + 260, side * 6.3);
    if (salalStand > 0.55 && rng() < w.forest * 0.7 + w.coast) {
      out.push({
        kind: 'salal',
        localX: near(1, 18),
        height: standHeight(0.6, 1.4, salalStand, rng()),
        hue: 0,
      });
    }
    const grassStand = unit(noise, row * 0.07 + 320, side * 4.4);
    if (grassStand > 0.3 && rng() < w.coast) {
      out.push({
        kind: 'beachGrass',
        localX: near(0.4, 20),
        height: standHeight(0.6, 1.1, grassStand, rng()),
        hue: 0,
      });
    }
    const huckStand = unit(noise, row * 0.05 + 380, side * 8.2);
    if (huckStand > 0.48 && rng() < w.alpine) {
      out.push({
        kind: 'huckleberry',
        localX: near(0.6, 18),
        height: standHeight(0.5, 1.0, huckStand, rng()),
        hue: 0,
      });
    }
    if (rng() < 0.05 * w.alpine + 0.012 * w.coast) {
      out.push({ kind: 'boulder', localX: near(1, 20), height: 0.9 + rng() * 1.3, hue: 0 });
    }
    if (rng() < 0.012 * w.forest) {
      out.push({ kind: 'nurseLog', localX: near(3, 14), height: 1.0 + rng() * 0.6, hue: 0 });
    }
  }
}

export function sceneryInRange(
  seed: string,
  rowStart: number,
  rowEnd: number,
  height: SceneryHeight,
  region?: ScenerySampler,
): SceneryInstance[] {
  const out: SceneryInstance[] = [];
  const a = Math.ceil(Math.min(rowStart, rowEnd));
  const b = Math.floor(Math.max(rowStart, rowEnd));
  for (let row = a; row <= b; row++) {
    for (const inst of sceneryForRow(seed, row, height, region)) out.push(inst);
  }
  return out;
}

/** Flat ground. Tests and a missing depth sample use this. */
export function flatHeight(y = 0): SceneryHeight {
  return { at: () => y };
}
