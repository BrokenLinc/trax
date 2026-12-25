import type { DepthMap } from '../world/depthMap.ts';

/**
 * Extra lattice columns between the road edge and the first landscape
 * column, as fractions of that gap: 13.5 m to 46.5 m at the default spacing,
 * closest together where cliff faces stand. Two columns could only draw a
 * face as one flat plank between two ruled edges; this many can round the
 * foot and the crest. They are columns of the mesh, not of the depth map: the depth
 * map is sampled between its own columns there, so the far hills sit
 * exactly where they did.
 */
export const SHOULDER_FRACTIONS: readonly number[] = [
  0.18, 0.23, 0.28, 0.335, 0.4, 0.48, 0.58, 0.7, 0.84,
];

/** Lattice column of depth column ±2, the first one past the shoulder. */
const FIRST_LANDSCAPE_LATTICE_COL = 2 + SHOULDER_FRACTIONS.length;

/** Depth-map knots for lattice columns 1 … FIRST_LANDSCAPE_LATTICE_COL. */
const SHOULDER_KNOTS: readonly number[] = [1, ...SHOULDER_FRACTIONS.map((f) => 1 + f), 2];

/**
 * Depth-map column under a lattice column. Linear inside each lattice
 * segment, so a fractional lattice column lands on the same straight edge
 * the GPU draws.
 */
export function depthColForLatticeCol(latticeCol: number): number {
  const abs = Math.abs(latticeCol);
  if (abs <= 1) return latticeCol;
  const sign = Math.sign(latticeCol);
  if (abs >= FIRST_LANDSCAPE_LATTICE_COL) return sign * (abs - SHOULDER_FRACTIONS.length);
  const i = Math.floor(abs) - 1;
  const t = abs - Math.floor(abs);
  const a = SHOULDER_KNOTS[i] ?? 1;
  const b = SHOULDER_KNOTS[i + 1] ?? 2;
  return sign * (a + (b - a) * t);
}

/** Inverse of {@link depthColForLatticeCol}. */
export function latticeColForDepthCol(depthCol: number): number {
  const abs = Math.abs(depthCol);
  if (abs <= 1) return depthCol;
  const sign = Math.sign(depthCol);
  if (abs >= 2) return sign * (abs + SHOULDER_FRACTIONS.length);
  for (let i = 0; i < SHOULDER_KNOTS.length - 1; i++) {
    const a = SHOULDER_KNOTS[i] ?? 1;
    const b = SHOULDER_KNOTS[i + 1] ?? 2;
    if (abs <= b) return sign * (1 + i + (abs - a) / (b - a));
  }
  return sign * FIRST_LANDSCAPE_LATTICE_COL;
}

/** Road-local X of a depth-map column: road spacing to ±1, landscape spacing beyond. */
function xForDepthCol(
  depthCol: number,
  roadColSpacing: number,
  landscapeColSpacing: number,
): number {
  if (depthCol === 0) return 0;
  const sign = Math.sign(depthCol);
  const abs = Math.abs(depthCol);
  if (abs <= 1) return sign * abs * roadColSpacing;
  return sign * (roadColSpacing + (abs - 1) * landscapeColSpacing);
}

function depthColForX(x: number, roadColSpacing: number, landscapeColSpacing: number): number {
  if (x === 0) return 0;
  const sign = Math.sign(x);
  const abs = Math.abs(x);
  if (abs <= roadColSpacing) return (sign * abs) / roadColSpacing;
  return sign * (1 + (abs - roadColSpacing) / landscapeColSpacing);
}

/**
 * Road-local X of a lattice column, measured from the road centre
 * (signedCol 0). Road spacing applies on −1↔0↔+1, then the shoulder
 * columns, then landscape spacing.
 */
export function worldXForSignedCol(
  signedCol: number,
  roadColSpacing: number,
  landscapeColSpacing: number,
): number {
  return xForDepthCol(depthColForLatticeCol(signedCol), roadColSpacing, landscapeColSpacing);
}

/** Inverse of `worldXForSignedCol`: the fractional lattice column at a road-local X. */
export function signedColFromWorldX(
  worldX: number,
  roadColSpacing: number,
  landscapeColSpacing: number,
): number {
  return latticeColForDepthCol(depthColForX(worldX, roadColSpacing, landscapeColSpacing));
}

/** Height of the lattice vertex at a whole `row` and whole lattice column. */
export function latticeVertexY(
  depth: Pick<DepthMap, 'sample'>,
  row: number,
  latticeCol: number,
): number {
  return depth.sample(row, depthColForLatticeCol(latticeCol));
}

/**
 * Ground height at a fractional row and lattice column, bilinear between
 * the four lattice vertices around it. Matches the mesh to within the
 * quad's diagonal split.
 */
export function latticeBilinearY(
  depth: Pick<DepthMap, 'sample'>,
  row: number,
  latticeCol: number,
): number {
  const r0 = Math.floor(row);
  const c0 = Math.floor(latticeCol);
  const fr = row - r0;
  const fc = latticeCol - c0;
  const y00 = latticeVertexY(depth, r0, c0);
  const y01 = latticeVertexY(depth, r0, c0 + 1);
  const y10 = latticeVertexY(depth, r0 + 1, c0);
  const y11 = latticeVertexY(depth, r0 + 1, c0 + 1);
  const a = y00 + (y01 - y00) * fc;
  const b = y10 + (y11 - y10) * fc;
  return a + (b - a) * fr;
}

export interface MeshLateralBounds {
  minX: number;
  maxX: number;
}

/** World-space X limits of the outermost baked mesh columns. */
export function meshLateralBounds(
  cols: number,
  roadColSpacing: number,
  landscapeColSpacing: number,
): MeshLateralBounds {
  const oddCols = cols % 2 === 0 ? cols + 1 : cols;
  const half = Math.floor(oddCols / 2);
  return {
    minX: worldXForSignedCol(-half, roadColSpacing, landscapeColSpacing),
    maxX: worldXForSignedCol(half, roadColSpacing, landscapeColSpacing),
  };
}

/** `a`, every whole row strictly between, then `b`. Straight edges between these follow the road exactly. */
export function rowBreaks(a: number, b: number): number[] {
  const out = [a];
  for (let r = Math.floor(a) + 1; r < b; r++) out.push(r);
  out.push(b);
  return out;
}
