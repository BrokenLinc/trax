import * as THREE from 'three';

import { createRng } from '../world/rng.ts';
import {
  EDGE_HEIGHT_M,
  EDGE_KINDS,
  EDGE_X_M,
  type EdgeKind,
  type EdgeRows,
} from '../world/edges.ts';
import type { SceneryHeight } from '../world/scenery.ts';
import { cumulativeOffsetAt } from './bendMath.ts';

/** Texels per metre, matching the sprites' scale near the camera. */
const PX_PER_M = 16;

/** Metres of road per texture repeat. */
export const EDGE_TILE_M = 4;

/** Depth of the wall's cap stones, away from the road. */
const WALL_CAP_M = 0.5;

const TEX_W = EDGE_TILE_M * PX_PER_M;

/** Texture rows of the wall's road face, then of its top. */
const WALL_FACE_ROWS = Math.round(EDGE_HEIGHT_M.wall * PX_PER_M);
const WALL_TOP_ROWS = Math.round(WALL_CAP_M * PX_PER_M);
/** V where the face ends and the top begins. */
const WALL_TOP_V = WALL_FACE_ROWS / (WALL_FACE_ROWS + WALL_TOP_ROWS);

type Rgb = readonly [number, number, number];

function put(data: Uint8Array, w: number, x: number, y: number, rgb: Rgb, a = 255): void {
  const i = (y * w + x) * 4;
  data[i] = rgb[0];
  data[i + 1] = rgb[1];
  data[i + 2] = rgb[2];
  data[i + 3] = a;
}

/**
 * A W-beam guardrail: a galvanised band at waist height on posts every
 * two metres. Everything else is cut out so the view shows through.
 * Row 0 is the top of the texture.
 */
export function paintGuardrail(): { data: Uint8Array; width: number; height: number } {
  const w = TEX_W;
  const h = Math.round(EDGE_HEIGHT_M.rail * PX_PER_M);
  const data = new Uint8Array(w * h * 4);
  const beamTop = 1;
  const beamBottom = 6;
  const steel: Rgb[] = [
    [212, 214, 206],
    [182, 186, 182],
    [142, 146, 146],
    [168, 172, 170],
    [196, 198, 192],
    [120, 124, 126],
  ];
  for (let y = beamTop; y <= beamBottom; y++) {
    const rgb = steel[y - beamTop] ?? [160, 160, 160];
    for (let x = 0; x < w; x++) put(data, w, x, y, rgb);
  }
  // Bolts on the beam where it meets each post.
  const postEvery = 2 * PX_PER_M;
  for (let px = 0; px < w; px += postEvery) {
    for (let y = beamBottom + 1; y < h; y++) {
      const shade: Rgb = y > h - 3 ? [70, 62, 54] : [104, 92, 78];
      put(data, w, px + 1, y, shade);
      put(data, w, px + 2, y, [86, 76, 64]);
    }
    put(data, w, px + 1, 3, [90, 92, 92]);
    put(data, w, px + 2, 3, [90, 92, 92]);
  }
  return { data, width: w, height: h };
}

/**
 * Dry-stone wall: irregular courses of warm grey stone with dark joints
 * and a cap course of upright stones. Fully opaque. The rows past
 * `WALL_FACE_ROWS` are the wall's top seen from above: long slabs with faint
 * seams, since the chase view squeezes the length and dark joints would strobe.
 */
export function paintStoneWall(): { data: Uint8Array; width: number; height: number } {
  const w = TEX_W;
  const h = WALL_FACE_ROWS;
  const data = new Uint8Array(w * (h + WALL_TOP_ROWS) * 4);
  const rng = createRng('edge-wall');
  const stones: Rgb[] = [
    [150, 140, 124],
    [132, 124, 112],
    [166, 154, 134],
    [118, 112, 104],
    [142, 136, 126],
  ];
  const joint: Rgb = [58, 52, 48];
  const capH = 4;
  // Cap: upright stones, narrow and a touch lighter.
  for (let x = 0; x < w; ) {
    const sw = 2 + Math.floor(rng() * 3);
    const base = stones[Math.floor(rng() * stones.length)] ?? [140, 130, 120];
    for (let dx = 0; dx < sw && x + dx < w; dx++) {
      for (let y = 0; y < capH; y++) {
        const edge = dx === sw - 1 || y === capH - 1;
        const lit = y === 0 ? 16 : 0;
        put(data, w, x + dx, y, edge ? joint : [base[0] + lit, base[1] + lit, base[2] + lit]);
      }
    }
    x += sw;
  }
  // Body: courses 3–4 px tall, stones 4–9 px long, offset course to course.
  for (let y = capH; y < h; ) {
    const ch = 3 + Math.floor(rng() * 2);
    let x = -Math.floor(rng() * 6);
    while (x < w) {
      const sw = 4 + Math.floor(rng() * 6);
      const base = stones[Math.floor(rng() * stones.length)] ?? [140, 130, 120];
      for (let dx = 0; dx < sw; dx++) {
        const px = x + dx;
        if (px < 0 || px >= w) continue;
        for (let dy = 0; dy < ch && y + dy < h; dy++) {
          const edge = dx === sw - 1 || dy === ch - 1;
          const shade = dy === 0 ? 10 : dy === ch - 2 ? -12 : 0;
          put(
            data,
            w,
            px,
            y + dy,
            edge ? joint : [base[0] + shade, base[1] + shade, base[2] + shade],
          );
        }
      }
      x += sw;
    }
    y += ch;
  }
  for (let x = 0; x < w; ) {
    const sw = Math.min(w - x, 9 + Math.floor(rng() * 8));
    const tone = Math.round((rng() - 0.5) * 14);
    for (let dx = 0; dx < sw; dx++) {
      for (let y = 0; y < WALL_TOP_ROWS; y++) {
        const seam = dx === sw - 1 ? -26 : 0;
        const worn = y === 0 ? 10 : y === WALL_TOP_ROWS - 1 ? -22 : 0;
        const v = tone + seam + worn;
        put(data, w, x + dx, h + y, [156 + v, 146 + v, 129 + v]);
      }
    }
    x += sw;
  }
  return { data, width: w, height: h + WALL_TOP_ROWS };
}

function texture(
  painted: { data: Uint8Array; width: number; height: number },
  mipmaps = false,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(painted.data, painted.width, painted.height);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = mipmaps;
  if (mipmaps) tex.anisotropy = 8;
  // Painted top-down and not flipped: row 0 is v = 0, which the quads put at the top edge.
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

export function createEdgeMaterials(): Record<EdgeKind, THREE.MeshLambertMaterial> {
  return {
    rail: new THREE.MeshLambertMaterial({
      map: texture(paintGuardrail()),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    wall: new THREE.MeshLambertMaterial({
      // Opaque, so it can mip. A mipped rail would lose its posts to the alpha test.
      map: texture(paintStoneWall(), true),
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  };
}

interface Builder {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function quad(
  b: Builder,
  corners: readonly [number, number, number][],
  normal: readonly [number, number, number],
  uv: readonly [number, number][],
): void {
  const base = b.positions.length / 3;
  for (let i = 0; i < 4; i++) {
    const c = corners[i] ?? [0, 0, 0];
    const t = uv[i] ?? [0, 0];
    b.positions.push(c[0], c[1], c[2]);
    b.normals.push(normal[0], normal[1], normal[2]);
    b.uvs.push(t[0], t[1]);
  }
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Edge structures for one chunk, in the chunk's local frame: the same
 * placement the forest uses, so they shear with the road. One geometry per
 * kind; kinds with no rows are omitted.
 */
export function bakeEdgeGeometries(
  edges: EdgeRows,
  ground: SceneryHeight,
  bend: { rowStart: number; bends: ArrayLike<number>; prefix: Float32Array; rowSpacing: number },
): Partial<Record<EdgeKind, THREE.BufferGeometry>> {
  const builders = new Map<EdgeKind, Builder>();
  const builder = (kind: EdgeKind): Builder => {
    let b = builders.get(kind);
    if (!b) {
      b = { positions: [], normals: [], uvs: [], indices: [] };
      builders.set(kind, b);
    }
    return b;
  };
  const at = (row: number, side: -1 | 1): { x: number; y: number; z: number } => {
    const localX = side * EDGE_X_M;
    return {
      x: localX + cumulativeOffsetAt(row, bend.rowStart, bend.bends, bend.prefix),
      y: ground.at(row, localX),
      z: -(row - bend.rowStart) * bend.rowSpacing,
    };
  };
  for (const side of [-1, 1] as const) {
    const list = side < 0 ? edges.left : edges.right;
    for (let i = 0; i + 1 < list.length; i++) {
      const kind = list[i];
      if (!kind || list[i + 1] !== kind) continue;
      const r0 = edges.rowStart + i;
      const r1 = r0 + 1;
      const p0 = at(r0, side);
      const p1 = at(r1, side);
      const h = EDGE_HEIGHT_M[kind];
      const u0 = (r0 * bend.rowSpacing) / EDGE_TILE_M;
      const u1 = (r1 * bend.rowSpacing) / EDGE_TILE_M;
      const b = builder(kind);
      const foot = kind === 'wall' ? WALL_TOP_V : 1;
      // The road face, lit from the road side.
      quad(
        b,
        [
          [p0.x, p0.y, p0.z],
          [p1.x, p1.y, p1.z],
          [p1.x, p1.y + h, p1.z],
          [p0.x, p0.y + h, p0.z],
        ],
        [-side, 0, 0],
        [
          [u0, foot],
          [u1, foot],
          [u1, 0],
          [u0, 0],
        ],
      );
      if (kind === 'wall') {
        const d = side * WALL_CAP_M;
        quad(
          b,
          [
            [p0.x, p0.y + h, p0.z],
            [p1.x, p1.y + h, p1.z],
            [p1.x + d, p1.y + h, p1.z],
            [p0.x + d, p0.y + h, p0.z],
          ],
          [0, 1, 0],
          [
            [u0, WALL_TOP_V],
            [u1, WALL_TOP_V],
            [u1, 1],
            [u0, 1],
          ],
        );
      }
    }
  }
  const out: Partial<Record<EdgeKind, THREE.BufferGeometry>> = {};
  for (const kind of EDGE_KINDS) {
    const b = builders.get(kind);
    if (!b) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
    g.setIndex(b.indices);
    out[kind] = g;
  }
  return out;
}
