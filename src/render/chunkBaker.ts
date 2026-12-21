import * as THREE from 'three';
import type { World } from '../world/world.ts';
import { cumulativeOffsetAt, prefixSum } from './bendMath.ts';
import { latticeVertexY, worldXForSignedCol } from './meshLattice.ts';
import { rockWeight } from './rockTexture.ts';
import { chunkCrossSectionU, chunkLatticeV, hillTint } from './terrainSurface.ts';

export interface ChunkParams {
  /** Number of row-intervals per chunk (each chunk owns `rowsPerChunk + 1` rows of vertices). */
  rowsPerChunk: number;
  /** Number of columns across the road. Always odd so there's a centre column. */
  cols: number;
  /** World units between adjacent rows on the Z axis. */
  rowSpacing: number;
  /** Column spacing on X for the road band (signedCol −1, 0, +1). */
  roadColSpacing: number;
  /** Column spacing on X from signedCol ±1 outward. */
  landscapeColSpacing: number;
}

/**
 * A static, world-space mesh segment baked from procedural samples. The
 * geometry is expressed in the chunk's local frame:
 *
 *   X_local = worldXForSignedCol(signedCol, roadColSpacing, landscapeColSpacing)
 *             + (Φ(absRow) − Φ(rowStart))
 *   Y_local = latticeVertexY(world.depth, absRow, signedCol) — asphalt cols share col-0 height
 *   Z_local = −(absRow − rowStart) · rowSpacing
 *
 * Chunks neighbour seamlessly: chunk N's last vertex row (row `rowEnd`) is
 * positionally identical to chunk N+1's first vertex row, so a streamer can
 * slot them edge-to-edge without a visible seam.
 */
export interface BakedChunk {
  chunkIndex: number;
  /** Inclusive absolute row of the chunk's first vertex row. */
  rowStart: number;
  /** Inclusive absolute row of the chunk's last vertex row (= rowStart + rowsPerChunk). */
  rowEnd: number;
  /** Cumulative bend offset Φ(rowEnd) − Φ(rowStart) accumulated within this chunk. */
  phiLocalSpan: number;
  /**
   * Bends sampled across the chunk's row range. `bends[i]` is the slope on
   * `[rowStart + i − 1, rowStart + i]`, in the bend-math convention. Used by
   * the streamer to compute the player's world-space X and tangent slope
   * without re-sampling the world each frame.
   */
  bends: Float32Array;
  /** Exclusive prefix sum of `bends`. */
  prefix: Float32Array;
  geometry: THREE.BufferGeometry;
}

/**
 * Bake one chunk's geometry from the procedural world. Pure: same
 * `(world.seed, world.params, chunkIndex, params)` always produces the
 * same vertex positions and normals. The streamer composes chunks by
 * placing each one at its computed `phiAtStart` along X and at
 * `−rowStart · rowSpacing` along Z; the per-frame skew matrix on the
 * world root finishes the job.
 */
/** Vertex tint on bare rock: near white, a touch warm. */
const ROCK_TINT: readonly [number, number, number] = [1, 0.97, 0.93];

export function bakeChunk(world: World, chunkIndex: number, params: ChunkParams): BakedChunk {
  const { rowsPerChunk, cols: rawCols, rowSpacing, roadColSpacing, landscapeColSpacing } = params;
  if (rowsPerChunk <= 0) {
    throw new RangeError(`bakeChunk: rowsPerChunk must be > 0, got ${rowsPerChunk}`);
  }
  if (rawCols <= 0) {
    throw new RangeError(`bakeChunk: cols must be > 0, got ${rawCols}`);
  }
  const cols = rawCols % 2 === 0 ? rawCols + 1 : rawCols;
  const centreCol = Math.floor(cols / 2);
  const rowStart = chunkIndex * rowsPerChunk;
  const rowEnd = rowStart + rowsPerChunk;
  const vertRows = rowsPerChunk + 1;

  const bends = new Float32Array(vertRows);
  for (let i = 0; i < vertRows; i++) {
    bends[i] = world.bend.sample(rowStart + i);
  }
  const prefix = prefixSum(bends);

  const phiLocalSpan = cumulativeOffsetAt(rowEnd, rowStart, bends, prefix);

  // One vertex per lattice point, shared by every quad that meets there.
  // Independent corners per quad left each row segment with a flat normal,
  // and the headlight drew that as a hard ridge at every row.
  // Grid row 0 and the last row are ghost samples from the neighbouring
  // chunks so the seam vertex averages the same faces on both sides.
  const gridRows = vertRows + 2;
  const gridPositions = new Float32Array(gridRows * cols * 3);
  const positions = new Float32Array(vertRows * cols * 3);
  const uvs = new Float32Array(vertRows * cols * 2);
  const groundUvs = new Float32Array(vertRows * cols * 2);
  const colors = new Float32Array(vertRows * cols * 3);

  for (let g = 0; g < gridRows; g++) {
    const absRow = rowStart + (g - 1);
    const phi = phiFromChunkStart(world, absRow, rowStart, rowEnd, bends, prefix, phiLocalSpan);
    const z = -(absRow - rowStart) * rowSpacing;
    for (let c = 0; c < cols; c++) {
      const signedCol = c - centreCol;
      const localX = worldXForSignedCol(signedCol, roadColSpacing, landscapeColSpacing);
      const y = latticeVertexY(world.depth, absRow, signedCol);
      const gp = (g * cols + c) * 3;
      gridPositions[gp] = localX + phi;
      gridPositions[gp + 1] = y;
      gridPositions[gp + 2] = z;
      if (g === 0 || g === gridRows - 1) continue;
      const r = g - 1;
      const p = (r * cols + c) * 3;
      positions[p] = localX + phi;
      positions[p + 1] = y;
      positions[p + 2] = z;
      const uv = (r * cols + c) * 2;
      uvs[uv] = chunkCrossSectionU(localX, roadColSpacing, landscapeColSpacing);
      uvs[uv + 1] = chunkLatticeV(r, 0, rowsPerChunk);
      groundUvs[uv] = localX;
      groundUvs[uv + 1] = -absRow * rowSpacing;
      const tint = hillTint(y, localX, roadColSpacing);
      colors[p] = tint[0];
      colors[p + 1] = tint[1];
      colors[p + 2] = tint[2];
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < vertRows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const ccIdx = (r + 1) * cols + c;
      const d = ccIdx + 1;
      indices.push(a, ccIdx, b, b, ccIdx, d);
    }
  }

  const normals = smoothGridNormals(gridPositions, gridRows, cols);
  const rock = steepestQuadRock(gridPositions, gridRows, cols);
  for (let v = 0; v < rock.length; v++) {
    const w = rock[v] ?? 0;
    // Bare rock carries its own colour; the hill tint would stain it green in the valleys.
    for (let k = 0; k < 3; k++) {
      const p = v * 3 + k;
      const c = colors[p] ?? 1;
      colors[p] = c + ((ROCK_TINT[k] ?? 1) - c) * w;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('groundUv', new THREE.Float32BufferAttribute(groundUvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('rock', new THREE.Float32BufferAttribute(rock, 1));
  geometry.setIndex(indices);

  return { chunkIndex, rowStart, rowEnd, phiLocalSpan, bends, prefix, geometry };
}

/** Bend offset of `absRow` relative to `rowStart`, including one row outside the chunk. */
function phiFromChunkStart(
  world: World,
  absRow: number,
  rowStart: number,
  rowEnd: number,
  bends: Float32Array,
  prefix: Float32Array,
  phiLocalSpan: number,
): number {
  if (absRow >= rowStart && absRow <= rowEnd) {
    return cumulativeOffsetAt(absRow, rowStart, bends, prefix);
  }
  if (absRow < rowStart) return -world.bend.sample(rowStart);
  return phiLocalSpan + world.bend.sample(rowEnd + 1);
}

/**
 * Rock weight per real lattice vertex: the steepest quad that touches it.
 * Smoothed normals would average a cliff quad with the flat quads beside
 * it and leave the face half soil; taking the maximum keeps the face bare
 * and lets the rock fade out across the neighbouring quads like scree.
 */
function steepestQuadRock(positions: Float32Array, gridRows: number, cols: number): Float32Array {
  const realRows = gridRows - 2;
  const out = new Float32Array(realRows * cols);
  for (let r = 0; r < gridRows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = readGrid(positions, cols, r, c);
      const b = readGrid(positions, cols, r, c + 1);
      const cc = readGrid(positions, cols, r + 1, c);
      const d = readGrid(positions, cols, r + 1, c + 1);
      // Diagonals of the quad: their cross product is its mean normal.
      const n = unitCross(
        d[0] - a[0],
        d[1] - a[1],
        d[2] - a[2],
        b[0] - cc[0],
        b[1] - cc[1],
        b[2] - cc[2],
      );
      if (!n) continue;
      const w = rockWeight(n[1]);
      if (w <= 0) continue;
      for (const [gr, gc] of [
        [r, c],
        [r, c + 1],
        [r + 1, c],
        [r + 1, c + 1],
      ] as const) {
        const real = gr - 1;
        if (real < 0 || real >= realRows) continue;
        const i = real * cols + gc;
        if (w > (out[i] ?? 0)) out[i] = w;
      }
    }
  }
  return out;
}

/**
 * Unit normal per real lattice vertex. Each quad contributes once, so a
 * long landscape face does not outweigh the road, and the diagonal split
 * inside a quad does not bias the corners. `positions` includes a ghost
 * row on either side; those rows are only sampled, not written.
 */
function smoothGridNormals(positions: Float32Array, gridRows: number, cols: number): Float32Array {
  const realRows = gridRows - 2;
  const acc = new Float32Array(realRows * cols * 3);
  for (let r = 0; r < gridRows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = readGrid(positions, cols, r, c);
      const b = readGrid(positions, cols, r, c + 1);
      const cc = readGrid(positions, cols, r + 1, c);
      const d = readGrid(positions, cols, r + 1, c + 1);
      const n1 = unitCross(
        cc[0] - a[0],
        cc[1] - a[1],
        cc[2] - a[2],
        b[0] - a[0],
        b[1] - a[1],
        b[2] - a[2],
      );
      const n2 = unitCross(
        cc[0] - b[0],
        cc[1] - b[1],
        cc[2] - b[2],
        d[0] - b[0],
        d[1] - b[1],
        d[2] - b[2],
      );
      const nx = (n1?.[0] ?? 0) + (n2?.[0] ?? 0);
      const ny = (n1?.[1] ?? 0) + (n2?.[1] ?? 0);
      const nz = (n1?.[2] ?? 0) + (n2?.[2] ?? 0);
      const quad = unitOf(nx, ny, nz);
      if (!quad) continue;
      addQuadNormal(acc, cols, realRows, r, c, quad);
      addQuadNormal(acc, cols, realRows, r, c + 1, quad);
      addQuadNormal(acc, cols, realRows, r + 1, c, quad);
      addQuadNormal(acc, cols, realRows, r + 1, c + 1, quad);
    }
  }
  for (let i = 0; i < acc.length; i += 3) {
    const u = unitOf(acc[i] ?? 0, acc[i + 1] ?? 0, acc[i + 2] ?? 0);
    // Flat-ground winding points down. DoubleSide flips it toward the camera.
    acc[i] = u?.[0] ?? 0;
    acc[i + 1] = u?.[1] ?? -1;
    acc[i + 2] = u?.[2] ?? 0;
  }
  return acc;
}

function addQuadNormal(
  acc: Float32Array,
  cols: number,
  realRows: number,
  gridRow: number,
  col: number,
  n: readonly [number, number, number],
): void {
  const real = gridRow - 1;
  if (real < 0 || real >= realRows || col < 0 || col >= cols) return;
  const i = (real * cols + col) * 3;
  acc[i] = (acc[i] ?? 0) + n[0];
  acc[i + 1] = (acc[i + 1] ?? 0) + n[1];
  acc[i + 2] = (acc[i + 2] ?? 0) + n[2];
}

function readGrid(
  positions: Float32Array,
  cols: number,
  row: number,
  col: number,
): readonly [number, number, number] {
  const i = (row * cols + col) * 3;
  return [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0];
}

function unitCross(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): readonly [number, number, number] | null {
  return unitOf(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
}

function unitOf(x: number, y: number, z: number): readonly [number, number, number] | null {
  const len = Math.hypot(x, y, z);
  if (len < 1e-8) return null;
  return [x / len, y / len, z / len];
}
