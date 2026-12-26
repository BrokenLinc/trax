import * as THREE from 'three';

import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import type { World } from '../world/world.ts';
import { deriveSeed } from '../world/rng.ts';
import { makeNoise2D, type Noise2D } from '../world/noise.ts';
import type { BakedChunk } from './chunkBaker.ts';
import { cumulativeOffsetAt } from './bendMath.ts';
import { latticeVertexY, meshLateralBounds, signedColFromWorldX } from './meshLattice.ts';
import { loadColorTexture } from './loadTexture.ts';
import { CARD_GAIN, depthHeight } from './spriteLayer.ts';
import {
  BUILDING_TREE_APPROACH_M,
  BUILDING_TREE_MARGIN_M,
  buildingsInRange,
  insideBuildingLot,
} from '../world/buildings.ts';
import { onRock } from '../world/scenery.ts';
import { treesGrowAt } from '../world/waterline.ts';
import type { RegionKind, RegionWeights } from '../world/region.ts';

/** Trees start just past the dirt shoulder, close enough that the road is not a corridor. */
export const FOREST_MIN_M = MODE7_DEFAULTS.forest.minM;

/** Past this the fog has already taken the hill. The mesh runs much farther. */
export const FOREST_REACH_M = MODE7_DEFAULTS.forest.reachM;

/** Inside this band the woods stay thin so the view can enter the stand. */
export const FOREST_NEAR_M = MODE7_DEFAULTS.forest.nearM;

export type ForestKind =
  | 'pine'
  | 'broadleaf'
  | 'cedar'
  | 'maple'
  | 'birch'
  | 'spruce'
  | 'larch'
  | 'snag'
  | 'giant';

export const FOREST_KINDS: readonly ForestKind[] = [
  'pine',
  'broadleaf',
  'cedar',
  'maple',
  'birch',
  'spruce',
  'larch',
  'snag',
  'giant',
];

/** Giants keep to this band, close enough that their size reads against the road. */
export const GIANT_MAX_M = 70;

/** 1.5× the old roadside cards. A stand shares a size, then each tree jitters. */
export const FOREST_HEIGHT: Record<ForestKind, { min: number; max: number }> = {
  pine: { min: 14, max: 38 },
  broadleaf: { min: 14, max: 33 },
  cedar: { min: 15, max: 32 },
  maple: { min: 12, max: 27 },
  birch: { min: 12, max: 24 },
  // Wind keeps coastal spruce short; snags are whatever height the tree died at.
  spruce: { min: 10, max: 26 },
  larch: { min: 12, max: 30 },
  snag: { min: 8, max: 17 },
  // Up close the crown is above the view and the trunk frames it; far off the whole tree shows.
  giant: { min: 44, max: 60 },
};

/**
 * Degrees from the painted sprite, warm direction only. 0 keeps the painted
 * green. Negative runs through yellow and gold into orange, red, and brown.
 * Bark is not shifted by this; the shader leaves browns and whites alone.
 */
export const FOREST_HUE: Record<ForestKind, { min: number; max: number }> = {
  pine: { min: -105, max: 0 },
  broadleaf: { min: -115, max: 0 },
  cedar: { min: -90, max: 0 },
  maple: { min: -130, max: 0 },
  birch: { min: -75, max: 0 },
  spruce: { min: -30, max: 0 },
  // Larch is painted in its autumn gold, and the shader only turns green-led
  // pixels, so a shift range would do nothing. Snag and giant are bark.
  larch: { min: 0, max: 0 },
  snag: { min: 0, max: 0 },
  giant: { min: 0, max: 0 },
};

/** Lean either way, in degrees. The base stays planted. */
export const FOREST_TILT_DEG = MODE7_DEFAULTS.forest.tiltDeg;

const ASPECT: Record<ForestKind, number> = {
  pine: 49 / 112,
  broadleaf: 41 / 112,
  cedar: 53 / 120,
  maple: 71 / 112,
  birch: 46 / 120,
  spruce: 96 / 128,
  larch: 46 / 112,
  snag: 42 / 128,
  giant: 84 / 256,
};

const SINK: Record<ForestKind, number> = {
  pine: 1.28,
  broadleaf: 1.65,
  cedar: 1.35,
  maple: 1.58,
  birch: 1.05,
  spruce: 1.1,
  larch: 1.0,
  snag: 0.9,
  giant: 1.2,
};

const SPRITE_URL: Record<ForestKind, string> = {
  pine: '/sprites/tree-pine.png',
  broadleaf: '/sprites/tree-broadleaf.png',
  cedar: '/sprites/tree-cedar.png',
  maple: '/sprites/tree-maple.png',
  birch: '/sprites/tree-birch.png',
  spruce: '/sprites/tree-spruce-flagged.png',
  larch: '/sprites/tree-larch.png',
  snag: '/sprites/tree-snag-tall.png',
  giant: '/sprites/tree-redwood.png',
};

const forestNoise = new Map<string, Noise2D>();

/** Metres either side of a trunk that must be soil, not rock. */
const TREE_ROOT_M = 4;

/**
 * Live randomisation knobs for the forest. Defaults reproduce the tuned
 * look; the debug panel edits a copy and the app rebakes the chunks.
 */
export interface ForestTuning {
  /** Nearest a tree may stand to the centreline, metres. */
  minM: number;
  /** Farthest trees are placed, metres. */
  reachM: number;
  /** Inside this distance the woods are thinned to `nearKeep`. */
  nearM: number;
  /** Placement grid spacing, metres. Smaller is denser. */
  stepM: number;
  /** Chance a grid cell holds a tree, inside and beyond `nearM`. */
  nearKeep: number;
  farKeep: number;
  /** How far a tree wanders from its grid cell, as a fraction of `stepM`. */
  jitter: number;
  /** Multiplies every species' height range. */
  heightScale: number;
  /** Per-tree size wobble within a stand, as a fraction of the species range. */
  heightWobble: number;
  /** Scales the warm (autumn) hue shift; 0 keeps the painted greens. */
  hueScale: number;
  /** Per-tree brightness spread around 1. */
  shadeSpread: number;
  /** Maximum lean either way, degrees. */
  tiltDeg: number;
  /**
   * Per-tree width change either way, as a fraction. Trees are never mirrored for
   * variety: every sprite is painted with light from the left.
   */
  stretch: number;
}

/** @see MODE7_DEFAULTS.forest in `src/mode7Defaults.ts` */
export const DEFAULT_FOREST_TUNING: Readonly<ForestTuning> = MODE7_DEFAULTS.forest;

let tuning: ForestTuning = { ...DEFAULT_FOREST_TUNING };

export function getForestTuning(): ForestTuning {
  return { ...tuning };
}

export function setForestTuning(params: Partial<ForestTuning>): void {
  const next = { ...tuning, ...params };
  next.stepM = Math.max(4, next.stepM);
  next.reachM = Math.max(next.minM, next.reachM);
  tuning = next;
}

export interface ForestTree {
  kind: ForestKind;
  localX: number;
  row: number;
  height: number;
  width: number;
  /** Foliage hue rotation in degrees, unique to this tree. */
  hue: number;
  /** Brightness multiply, kept near 1 so it does not repaint the hue. */
  shade: number;
  /** Degrees of lean about the trunk base, within ±FOREST_TILT_DEG. */
  tilt: number;
}

/** Region weights by row. `World.region` satisfies it. */
export interface RegionSampler {
  sample(row: number): RegionWeights;
}

export interface ForestGround {
  at(row: number, localX: number): number;
}

/** Chance a grid cell becomes a tree. Distance only: valleys are not thinned. */
export function forestKeepChance(distanceM: number): number {
  if (distanceM < tuning.nearM) return tuning.nearKeep;
  return tuning.farKeep;
}

export function forestPlacements(opts: {
  seed: string;
  rowStart: number;
  rowEnd: number;
  rowSpacing: number;
  maxX: number;
  /** Omitted means forest everywhere, the pre-region mix. */
  region?: RegionSampler;
}): ForestTree[] {
  const t = tuning;
  const step = t.stepM;
  const reach = Math.min(t.reachM, opts.maxX);
  if (reach <= t.minM) return [];
  const noise = noiseFor(opts.seed);
  const salt = seedSalt(opts.seed);
  const length = (opts.rowEnd - opts.rowStart) * opts.rowSpacing;
  const out: ForestTree[] = [];
  let iz = 0;
  for (let z = step * 0.5; z < length; z += step) {
    const row = opts.rowStart + z / opts.rowSpacing;
    const weights = opts.region?.sample(row) ?? null;
    const xOrigin = t.minM + (iz % 2) * (step * 0.5);
    for (let x = xOrigin; x <= reach; x += step) {
      for (const side of [-1, 1] as const) {
        const cell = hash(iz, Math.round(x) * side, salt);
        if (cell > forestKeepChance(x)) continue;
        const jx = (hash(iz, side * 13 + Math.round(x), salt + 1) - 0.5) * step * t.jitter;
        const jz = (hash(iz + 3, side * 29 + Math.round(x), salt + 2) - 0.5) * step * t.jitter;
        const localX = side * x + jx;
        if (Math.abs(localX) < t.minM || Math.abs(localX) > reach) continue;
        const treeRow = row + jz / opts.rowSpacing;
        if (treeRow < opts.rowStart || treeRow >= opts.rowEnd) continue;
        const pick = hash(iz, side * 31 + Math.round(localX), salt + 12);
        const kind = kindAt(noise, treeRow, localX, regionAt(weights, pick));
        const stand = unit(noise, treeRow * 0.005, localX * 0.003);
        const jitter = hash(iz, side * 7 + Math.round(localX), salt + 4);
        const limits = FOREST_HEIGHT[kind];
        const height =
          standHeight(limits.min, limits.max, stand, jitter, t.heightWobble) * t.heightScale;
        const hueSpan = FOREST_HUE[kind];
        const hueT = hash(iz, side * 17 + Math.round(localX * 3), salt + 8);
        const shadeT = hash(iz, side * 19 + Math.round(treeRow), salt + 9);
        const stretchT = hash(iz, side * 37 + Math.round(localX), salt + 5);
        const tiltT = hash(iz, side * 23 + Math.round(localX), salt + 11);
        out.push({
          kind,
          localX,
          row: treeRow,
          height,
          width: height * ASPECT[kind] * (1 + (stretchT - 0.5) * 2 * t.stretch),
          hue: (hueSpan.min + hueT * (hueSpan.max - hueSpan.min)) * t.hueScale,
          shade: 1 + (shadeT - 0.5) * t.shadeSpread,
          tilt: (tiltT - 0.5) * 2 * t.tiltDeg,
        });
      }
    }
    iz += 1;
  }
  return out;
}

/**
 * +Z cards in the chunk's local frame, split by species so each draw uses
 * one cutout. Empty species are omitted.
 */
export function bakeForestGeometries(
  trees: readonly ForestTree[],
  ground: ForestGround,
  bend: {
    rowStart: number;
    bends: ArrayLike<number>;
    prefix: Float32Array;
    rowSpacing: number;
  },
): Partial<Record<ForestKind, THREE.BufferGeometry>> {
  const grouped = new Map<ForestKind, ForestTree[]>();
  for (const tree of trees) {
    const list = grouped.get(tree.kind);
    if (list) list.push(tree);
    else grouped.set(tree.kind, [tree]);
  }
  const out: Partial<Record<ForestKind, THREE.BufferGeometry>> = {};
  for (const [kind, list] of grouped) {
    out[kind] = bakeKind(list, ground, bend);
  }
  return out;
}

/** The trees one chunk holds, after the water, rock and building-lot filters. */
export function forestTreesForChunk(
  world: World,
  baked: BakedChunk,
  params: {
    cols: number;
    rowSpacing: number;
    roadColSpacing: number;
    landscapeColSpacing: number;
  },
): ForestTree[] {
  const bounds = meshLateralBounds(params.cols, params.roadColSpacing, params.landscapeColSpacing);
  const ground = chunkGround(world, params.roadColSpacing, params.landscapeColSpacing);
  const placed = forestPlacements({
    seed: world.getSeed(),
    rowStart: baked.rowStart,
    rowEnd: baked.rowEnd,
    rowSpacing: params.rowSpacing,
    maxX: bounds.maxX,
    region: world.region,
  });
  // A tree needs soil under it and a few metres around it, or it stands on the face or the lip.
  const rooted = placed.filter(
    (t) => treesGrowAt(ground.at(t.row, t.localX)) && !onRock(ground, t.row, t.localX, TREE_ROOT_M),
  );
  return clearBuildingLots(rooted, world, baked.rowStart, baked.rowEnd, params);
}

export function bakeForestForChunk(
  world: World,
  baked: BakedChunk,
  params: {
    cols: number;
    rowSpacing: number;
    roadColSpacing: number;
    landscapeColSpacing: number;
  },
  trees: readonly ForestTree[] = forestTreesForChunk(world, baked, params),
): Partial<Record<ForestKind, THREE.BufferGeometry>> {
  const ground = chunkGround(world, params.roadColSpacing, params.landscapeColSpacing);
  return bakeForestGeometries(trees, ground, {
    rowStart: baked.rowStart,
    bends: baked.bends,
    prefix: baked.prefix,
    rowSpacing: params.rowSpacing,
  });
}

/**
 * Drop trees standing in a building's lot. Uses the building layer's own
 * height sampler, so both agree on which lots hold a building.
 */
export function clearBuildingLots(
  trees: readonly ForestTree[],
  world: World,
  rowStart: number,
  rowEnd: number,
  params: { rowSpacing: number; roadColSpacing: number; landscapeColSpacing: number },
): ForestTree[] {
  // A building in the next chunk still clears the trees on the way up to it.
  const approach = Math.ceil(BUILDING_TREE_APPROACH_M / params.rowSpacing) + 1;
  const lots = buildingsInRange(
    world.getSeed(),
    rowStart - 2,
    rowEnd + approach,
    depthHeight(world, params.roadColSpacing, params.landscapeColSpacing),
    params.rowSpacing,
  );
  if (!lots.length) return trees.slice();
  return trees.filter(
    (t) =>
      !insideBuildingLot(
        lots,
        t.row,
        t.localX,
        params.rowSpacing,
        BUILDING_TREE_MARGIN_M,
        BUILDING_TREE_APPROACH_M,
      ),
  );
}

export function createForestMaterials(): Record<ForestKind, THREE.MeshLambertMaterial> {
  const materials = {} as Record<ForestKind, THREE.MeshLambertMaterial>;
  for (const kind of FOREST_KINDS) {
    materials[kind] = createForestMaterial(loadForestMap(SPRITE_URL[kind]));
  }
  return materials;
}

/**
 * Lambert cutout. Foliage takes this tree's hue. Brown and white bark stay
 * as painted. Dark green bark, which the pine sprite is drawn with, is
 * pulled toward brown instead of riding along with the leaves.
 */
export function createForestMaterial(map: THREE.Texture): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.58,
    side: THREE.DoubleSide,
    toneMapped: false,
    depthWrite: true,
    color: new THREE.Color().setScalar(CARD_GAIN),
  });
  material.customProgramCacheKey = () => 'mode7-forest-hue-v3';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = mustReplace(
      shader.vertexShader,
      '#include <uv_pars_vertex>',
      `#include <uv_pars_vertex>
attribute float treeHue;
attribute float treeShade;
varying float vTreeHue;
varying float vTreeShade;`,
    );
    shader.vertexShader = mustReplace(
      shader.vertexShader,
      '#include <uv_vertex>',
      `#include <uv_vertex>
vTreeHue = treeHue;
vTreeShade = treeShade;`,
    );
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <uv_pars_fragment>',
      `#include <uv_pars_fragment>
varying float vTreeHue;
varying float vTreeShade;

vec3 hueRotate(vec3 color, float deg) {
  float angle = radians(deg);
  float c = cos(angle);
  float s = sin(angle);
  // mat3() is column-major, so this is the CSS hue-rotate matrix transposed.
  mat3 m = mat3(
    0.213 + c * 0.787 - s * 0.213, 0.213 - c * 0.213 + s * 0.143, 0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 - s * 0.715, 0.715 + c * 0.285 + s * 0.140, 0.715 - c * 0.715 + s * 0.715,
    0.072 - c * 0.072 + s * 0.928, 0.072 - c * 0.072 - s * 0.283, 0.072 + c * 0.928 + s * 0.072
  );
  return clamp(m * color, 0.0, 1.0);
}

vec3 forestHue(vec3 color, float deg) {
  float greenLead = color.g - max(color.r, color.b);
  if (greenLead <= 0.0) return color;
  float maxc = max(color.r, max(color.g, color.b));
  // Pine trunks are a dark green. Leaves are brighter, so only the dark end
  // is forced toward brown.
  float trunk = 1.0 - smoothstep(0.015, 0.08, maxc);
  return hueRotate(color, mix(deg, -95.0, trunk));
}`,
    );
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <map_fragment>',
      `vec4 texelColor = texture2D(map, vMapUv);
texelColor.rgb = forestHue(texelColor.rgb, vTreeHue) * vTreeShade;
diffuseColor *= texelColor;`,
    );
  };
  return material;
}

function bakeKind(
  trees: readonly ForestTree[],
  ground: ForestGround,
  bend: {
    rowStart: number;
    bends: ArrayLike<number>;
    prefix: Float32Array;
    rowSpacing: number;
  },
): THREE.BufferGeometry {
  const positions = new Float32Array(trees.length * 4 * 3);
  const uvs = new Float32Array(trees.length * 4 * 2);
  const hues = new Float32Array(trees.length * 4);
  const shades = new Float32Array(trees.length * 4);
  const indices = new Uint32Array(trees.length * 6);
  trees.forEach((tree, i) => {
    const phi = cumulativeOffsetAt(tree.row, bend.rowStart, bend.bends, bend.prefix);
    const x = tree.localX + phi;
    const y = ground.at(tree.row, tree.localX);
    const z = -(tree.row - bend.rowStart) * bend.rowSpacing;
    const sink = SINK[tree.kind];
    const hw = tree.width * 0.5;
    const left = -hw;
    const right = hw;
    const tilt = (tree.tilt * Math.PI) / 180;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const base = i * 12;
    const place = (dx: number, dy: number, offset: number): void => {
      writeCorner(positions, offset, x + dx * c - dy * s, y + dx * s + dy * c, z);
    };
    place(left, -sink, base);
    place(right, -sink, base + 3);
    place(right, tree.height - sink, base + 6);
    place(left, tree.height - sink, base + 9);
    const uv = i * 8;
    uvs[uv] = 0;
    uvs[uv + 1] = 0;
    uvs[uv + 2] = 1;
    uvs[uv + 3] = 0;
    uvs[uv + 4] = 1;
    uvs[uv + 5] = 1;
    uvs[uv + 6] = 0;
    uvs[uv + 7] = 1;
    for (let c = 0; c < 4; c++) {
      hues[i * 4 + c] = tree.hue;
      shades[i * 4 + c] = tree.shade;
    }
    const v = i * 4;
    const k = i * 6;
    indices[k] = v;
    indices[k + 1] = v + 1;
    indices[k + 2] = v + 2;
    indices[k + 3] = v;
    indices[k + 4] = v + 2;
    indices[k + 5] = v + 3;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('treeHue', new THREE.BufferAttribute(hues, 1));
  geometry.setAttribute('treeShade', new THREE.BufferAttribute(shades, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

/**
 * One region per tree, drawn in proportion to the weights, so a crossfade
 * interleaves both mixes instead of averaging them.
 */
function regionAt(weights: RegionWeights | null, pick: number): RegionKind {
  if (!weights) return 'forest';
  const total = weights.forest + weights.coast + weights.alpine;
  const p = pick * total;
  if (p < weights.forest) return 'forest';
  if (p < weights.forest + weights.coast) return 'coast';
  return 'alpine';
}

function kindAt(noise: Noise2D, row: number, localX: number, region: RegionKind): ForestKind {
  const conifer = unit(noise, row * 0.006, localX * 0.004);
  const maple = unit(noise, row * 0.012 + 40, localX * 0.008);
  const birch = unit(noise, row * 0.02 + 80, localX * 0.012);
  if (region === 'coast') {
    // Wind-cut spruce on the headland, cedar in the hollows, the odd dead snag.
    if (birch > 0.88) return 'snag';
    return conifer > 0.3 ? 'spruce' : 'cedar';
  }
  if (region === 'alpine') {
    // Larch grows in stands, so the gold comes in patches rather than speckle.
    if (birch > 0.88) return 'snag';
    if (maple > 0.5) return 'larch';
    return conifer > 0.82 ? 'spruce' : 'pine';
  }
  // Old-growth: a giant trunk now and then in the near band, inside cedar stands.
  const old = unit(noise, row * 0.01 + 120, localX * 0.02);
  if (Math.abs(localX) < GIANT_MAX_M && conifer < 0.5 && old > 0.68) return 'giant';
  if (maple > 0.62 && conifer < 0.78) return 'maple';
  if (birch > 0.72 && conifer > 0.25 && conifer < 0.7) return 'birch';
  if (conifer > 0.66) return 'pine';
  if (conifer > 0.42) return 'broadleaf';
  return 'cedar';
}

function standHeight(
  min: number,
  max: number,
  stand: number,
  jitter: number,
  wobbleSpan: number,
): number {
  const span = max - min;
  const base = min + stand * span;
  const wobble = (jitter - 0.5) * span * wobbleSpan;
  return Math.max(min, base + wobble);
}

function chunkGround(
  world: World,
  roadColSpacing: number,
  landscapeColSpacing: number,
): ForestGround {
  const cache = new Map<number, number>();
  const sample = (row: number, col: number): number => {
    const r = Math.floor(row);
    const c = Math.floor(col);
    const key = (r + 8192) * 16384 + (c + 8192);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const y = latticeVertexY(world.depth, r, c);
    cache.set(key, y);
    return y;
  };
  return {
    at(row, localX) {
      const col = signedColFromWorldX(localX, roadColSpacing, landscapeColSpacing);
      const c0 = Math.floor(col);
      const cx = col - c0;
      const r0 = Math.floor(row);
      const ry = row - r0;
      const y00 = sample(r0, c0);
      const y10 = sample(r0, c0 + 1);
      const y01 = sample(r0 + 1, c0);
      const y11 = sample(r0 + 1, c0 + 1);
      const y0 = y00 + (y10 - y00) * cx;
      const y1 = y01 + (y11 - y01) * cx;
      return y0 + (y1 - y0) * ry;
    },
  };
}

function noiseFor(seed: string): Noise2D {
  const hit = forestNoise.get(seed);
  if (hit) return hit;
  const noise = makeNoise2D(deriveSeed(seed, 'forest-field'));
  forestNoise.set(seed, noise);
  return noise;
}

function unit(noise: Noise2D, x: number, y: number): number {
  return noise(x, y) * 0.5 + 0.5;
}

function configureCutout(tex: THREE.Texture): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (tex.image) tex.needsUpdate = true;
}

function loadForestMap(url: string): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    tex.needsUpdate = true;
    configureCutout(tex);
    return tex;
  }
  return loadColorTexture(url, configureCutout);
}

function mustReplace(source: string, token: string, replacement: string): string {
  if (!source.includes(token)) {
    throw new Error(`forest shader is missing ${token}`);
  }
  return source.replace(token, replacement);
}

function writeCorner(out: Float32Array, offset: number, x: number, y: number, z: number): void {
  out[offset] = x;
  out[offset + 1] = y;
  out[offset + 2] = z;
}

function seedSalt(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash(a: number, b: number, salt: number): number {
  let x = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ salt;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
