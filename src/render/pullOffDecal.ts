import * as THREE from 'three';

import type { World } from '../world/world.ts';
import {
  PULL_OFF_GAUGE_M,
  PULL_OFF_LANE_HALF_M,
  PULL_OFF_ROAD_EDGE_M,
  pullOffCentre,
  type PullOff,
} from '../world/pullOff.ts';
import { latticeVertexY, rowBreaks, signedColFromWorldX } from './meshLattice.ts';

/** Decal texels per metre: chunky, like the ground tile it sits on. */
const PX_PER_M = 8;
/** Lift off the terrain; polygon offset does the rest of the depth work. */
const LIFT_M = 0.04;
/** Reach past the front wall, so the pad has no seam against it and can fade beside it. */
const UNDER_WALL_M = 1.6;
/** The lane's edge thins out over this far either side of its nominal width. */
const LANE_FEATHER_M = 1.2;
const PAD_FEATHER_M = 1.6;
/** Share of each taper over which the wear builds up from the road. */
const END_FADE = 0.45;
/** Wear on the hump between the ruts, next to 1 in them. */
const HUMP_WEAR = 0.62;
const STEP_M = 1;
const STEP_ROWS = 0.5;

/**
 * Terrain height exactly as the chunk mesh draws it. The baker splits each
 * lattice cell (rows r..r+1, columns c..c+1) along the (r, c+1)–(r+1, c)
 * diagonal, so this interpolates over the same two triangles rather than
 * blending all four corners. A decal on this surface neither floats nor sinks.
 */
export function latticeHeight(
  world: Pick<World, 'depth'>,
  row: number,
  localX: number,
  roadColSpacing: number,
  landscapeColSpacing: number,
): number {
  const col = signedColFromWorldX(localX, roadColSpacing, landscapeColSpacing);
  const r = Math.floor(row);
  const c = Math.floor(col);
  const fr = row - r;
  const fc = col - c;
  const a = latticeVertexY(world.depth, r, c);
  const b = latticeVertexY(world.depth, r, c + 1);
  const cc = latticeVertexY(world.depth, r + 1, c);
  const d = latticeVertexY(world.depth, r + 1, c + 1);
  if (fr + fc <= 1) return a + fr * (cc - a) + fc * (b - a);
  return d + (1 - fr) * (b - d) + (1 - fc) * (cc - d);
}

export interface PulledOffTexture {
  data: Uint8Array;
  width: number;
  height: number;
  /** Metres from the centreline covered by u = 0 and u = 1. */
  x0: number;
  x1: number;
}

type Rgb = readonly [number, number, number];
const DIRT: Rgb = [160, 134, 94];
/** The road shoulder's own colour, which the lane fades into at its ends. */
const GRAVEL: Rgb = [146, 114, 66];
const RUT: Rgb = [112, 88, 60];
const PEBBLE: Rgb = [190, 172, 138];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function hash(a: number, b: number, salt: number): number {
  let x = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ salt;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 0..1 noise with features about one unit across. */
function noise(x: number, y: number, salt: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smoothstep(0, 1, x - i);
  const v = smoothstep(0, 1, y - j);
  const near = hash(i, j, salt) * (1 - u) + hash(i + 1, j, salt) * u;
  const far = hash(i, j + 1, salt) * (1 - u) + hash(i + 1, j + 1, salt) * u;
  return near * (1 - v) + far * v;
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/**
 * Paint the lane, its pad and the tyre ruts. Texel rows run along the road
 * (v = 0 at `rowStart`), columns outward from the road edge.
 *
 * Every texel gets a wear, 0 untouched to 1 bare, and is painted where the
 * wear beats a dither threshold. Wheels wear it: most in the ruts, less on
 * the hump between them, thinning over a metre or so outside, and thinnest
 * at the road ends where every vehicle takes its own line.
 */
export function paintPullOff(p: PullOff, rowSpacing: number, salt = 0): PulledOffTexture {
  const x0 = PULL_OFF_ROAD_EDGE_M;
  const x1 = p.frontM + UNDER_WALL_M;
  const width = Math.max(1, Math.ceil((x1 - x0) * PX_PER_M));
  const lengthM = (p.rowEnd - p.rowStart) * rowSpacing;
  const height = Math.max(1, Math.ceil(lengthM * PX_PER_M));
  const data = new Uint8Array(width * height * 4);
  const step = 255 / 31;
  for (let j = 0; j < height; j++) {
    const alongM = (j + 0.5) / PX_PER_M;
    const row = p.rowStart + alongM / rowSpacing;
    // The ruts wander a little, as tracks do.
    const centre = pullOffCentre(p, row) + (noise(alongM * 0.22, 0, salt + 5) - 0.5) * 0.5;
    const padRowDist = Math.max(p.padRowStart - row, row - p.padRowEnd) * rowSpacing;
    const taper =
      row < p.padRowStart
        ? (row - p.rowStart) / (p.padRowStart - p.rowStart)
        : (p.rowEnd - row) / (p.rowEnd - p.padRowEnd);
    const use = smoothstep(0, END_FADE, taper);
    // Only visit texels the lane or pad can reach: most of the box is untouched field.
    const onPad = padRowDist < PAD_FEATHER_M;
    const reach = PULL_OFF_LANE_HALF_M + LANE_FEATHER_M;
    const iMin = Math.max(0, Math.floor((centre - reach - x0) * PX_PER_M));
    const iMax = onPad ? width : Math.min(width, Math.ceil((centre + reach - x0) * PX_PER_M));
    for (let i = iMin; i < iMax; i++) {
      const x = x0 + (i + 0.5) / PX_PER_M;
      const dx = x - centre;
      const rutM = Math.abs(Math.abs(dx) - PULL_OFF_GAUGE_M / 2);
      const body =
        1 -
        smoothstep(
          PULL_OFF_LANE_HALF_M - LANE_FEATHER_M,
          PULL_OFF_LANE_HALF_M + LANE_FEATHER_M,
          Math.abs(dx),
        );
      const tread = Math.exp(-((rutM / 0.55) ** 2));
      const lane = body * use * (HUMP_WEAR + (1 - HUMP_WEAR) * tread);
      const padM = Math.max(p.padM - x, x - p.frontM, padRowDist);
      const pad = onPad ? 1 - smoothstep(-0.6, PAD_FEATHER_M, padM) : 0;
      let wear = Math.max(lane, pad);
      if (wear <= 0.02) continue;
      // Patches a metre across, then a few texels across, so no edge runs straight.
      const patchy =
        noise(x * 0.9, alongM * 0.9, salt + 1) * 0.6 + hash(i >> 1, j >> 1, salt) * 0.4;
      wear += (patchy - 0.5) * 0.7 * Math.min(1, wear * 3) * (1.15 - wear);
      const bayer = ((BAYER[(j % 4) * 4 + (i % 4)] ?? 0) + 0.5) / 16;
      if (wear <= bayer * 0.65 + hash(i, j, salt + 6) * 0.35) continue;

      const rut = Math.exp(-((rutM / 0.2) ** 2)) * use * 0.95;
      const onRut = rut * (0.7 + patchy * 0.6) > 0.2 + hash(i, j >> 1, salt + 2) * 0.7;
      const grain = 0.86 + hash(i, j, salt + 3) * 0.2;
      let rgb: Rgb = onRut ? RUT : hash(i, j, salt + 7) < use * 0.75 ? DIRT : GRAVEL;
      if (!onRut && hash(i, j, salt + 4) > 0.97) rgb = PEBBLE;
      const k = (j * width + i) * 4;
      for (let c = 0; c < 3; c++) {
        const v = Math.min(255, (rgb[c] ?? 0) * grain);
        data[k + c] = Math.round(Math.round(v / step) * step);
      }
      data[k + 3] = 255;
    }
  }
  return { data, width, height, x0, x1 };
}

export interface PullOffGeometryInput {
  pullOff: PullOff;
  /** The building's near row: the mesh frame this geometry is built in. */
  originRow: number;
  /** World Y of the mesh origin. */
  originY: number;
  rowSpacing: number;
  shift: (row: number) => number;
  ground: (row: number, localX: number) => number;
  x0: number;
  x1: number;
}

export interface GroundPatchInput {
  side: -1 | 1;
  rowStart: number;
  rowEnd: number;
  /** Distance from the centreline, metres, inner to outer edge. */
  x0: number;
  x1: number;
  /** The building's near row: the mesh frame this geometry is built in. */
  originRow: number;
  /** World Y of the mesh origin. */
  originY: number;
  rowSpacing: number;
  shift: (row: number) => number;
  ground: (row: number, localX: number) => number;
  /** Height above the terrain. */
  lift?: number;
}

export interface GroundPatch {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/**
 * A grid over a road-local rectangle, laid on the terrain and mapped
 * through the road skew in the building's own frame:
 *
 *   local(row, x) = (shift(row) + side · x, ground − originY + lift, −(row − originRow) · rowSpacing)
 *
 * u runs from x0 to x1, v from rowStart to rowEnd. Rows split at every
 * integer so the grid bends where the road does.
 */
export function buildGroundPatch(input: GroundPatchInput): GroundPatch {
  const { side, rowStart, rowEnd, x0, x1, originRow, originY, rowSpacing, shift, ground } = input;
  const lift = input.lift ?? LIFT_M;
  const rows: number[] = [];
  const breaks = rowBreaks(rowStart, rowEnd);
  for (let i = 0; i + 1 < breaks.length; i++) {
    const a = breaks[i] ?? rowStart;
    const b = breaks[i + 1] ?? rowEnd;
    const n = Math.max(1, Math.ceil((b - a) / STEP_ROWS));
    for (let k = 0; k < n; k++) rows.push(a + ((b - a) * k) / n);
  }
  rows.push(rowEnd);
  const xs: number[] = [];
  const nx = Math.max(1, Math.ceil((x1 - x0) / STEP_M));
  for (let k = 0; k <= nx; k++) xs.push(x0 + ((x1 - x0) * k) / nx);

  const positions = new Float32Array(rows.length * xs.length * 3);
  const uvs = new Float32Array(rows.length * xs.length * 2);
  rows.forEach((row, r) => {
    const dx = shift(row);
    const z = -(row - originRow) * rowSpacing;
    xs.forEach((x, c) => {
      const localX = side * x;
      const k = r * xs.length + c;
      positions[k * 3] = dx + localX;
      positions[k * 3 + 1] = ground(row, localX) - originY + lift;
      positions[k * 3 + 2] = z;
      uvs[k * 2] = (x - x0) / (x1 - x0);
      uvs[k * 2 + 1] = (row - rowStart) / (rowEnd - rowStart);
    });
  });
  const indices = new Uint32Array((rows.length - 1) * (xs.length - 1) * 6);
  let n = 0;
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c + 1 < xs.length; c++) {
      const a = r * xs.length + c;
      const b = a + 1;
      const d = a + xs.length;
      const e = d + 1;
      indices.set([a, d, b, b, d, e], n);
      n += 6;
    }
  }
  return { positions, uvs, indices };
}

/** The lane's bounding box as a ground patch; see `buildGroundPatch`. */
export function buildPullOffGeometry(input: PullOffGeometryInput): GroundPatch {
  const { pullOff: p, ...rest } = input;
  return buildGroundPatch({ ...rest, side: p.side, rowStart: p.rowStart, rowEnd: p.rowEnd });
}

export function groundPatchGeometry(built: GroundPatch): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(built.indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Decal mesh for one pull-off, in the owning building's frame. */
export function makePullOffMesh(
  input: Omit<PullOffGeometryInput, 'x0' | 'x1'>,
  salt: number,
  over = false,
): THREE.Mesh {
  const painted = paintPullOff(input.pullOff, input.rowSpacing, salt);
  const geometry = groundPatchGeometry(
    buildPullOffGeometry({ ...input, x0: painted.x0, x1: painted.x1 }),
  );
  const tex = new THREE.DataTexture(painted.data, painted.width, painted.height);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  const material = new THREE.MeshLambertMaterial({
    map: tex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: over ? -8 : -4,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'pull-off';
  return mesh;
}
