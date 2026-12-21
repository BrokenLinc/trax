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
/** Reach under the front wall so the pad has no seam against it. */
const UNDER_WALL_M = 0.5;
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
const DIRT: Rgb = [166, 144, 110];
const RUT: Rgb = [108, 88, 66];
const PEBBLE: Rgb = [196, 182, 156];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function hash(a: number, b: number, salt: number): number {
  let x = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ salt;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * Paint the lane, its pad and the tyre ruts. Texel rows run along the road
 * (v = 0 at `rowStart`), columns outward from the road edge. Edges are
 * ordered-dithered so the alpha test leaves pixel-art fringes, not a blur.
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
    const centre = pullOffCentre(p, row);
    const padRowDist = Math.max(p.padRowStart - row, row - p.padRowEnd) * rowSpacing;
    for (let i = 0; i < width; i++) {
      const x = x0 + (i + 0.5) / PX_PER_M;
      const dx = x - centre;
      const lane = Math.abs(dx) - PULL_OFF_LANE_HALF_M;
      const pad = Math.max(p.padM - x, x - x1, padRowDist);
      // Coarse wobble so the worn edge is ragged, not ruled.
      const wobble = (hash(i >> 2, j >> 2, salt + 1) - 0.5) * 0.7;
      const edge = Math.min(lane, pad) + wobble;
      const coverage = 1 - (edge + 0.35) / 0.9;
      const threshold = ((BAYER[(j % 4) * 4 + (i % 4)] ?? 0) + 0.5) / 16;
      if (coverage <= threshold) continue;

      const rut = Math.min(
        Math.abs(dx - PULL_OFF_GAUGE_M / 2),
        Math.abs(dx + PULL_OFF_GAUGE_M / 2),
      );
      const onRut = lane < 0 && rut < 0.17 && hash(i, j >> 1, salt + 2) > 0.12;
      const grain = 0.88 + hash(i, j, salt + 3) * 0.2;
      let rgb: Rgb = onRut ? RUT : DIRT;
      if (!onRut && hash(i, j, salt + 4) > 0.965) rgb = PEBBLE;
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
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'pull-off';
  return mesh;
}
