import { describe, expect, it } from 'vitest';
import {
  depthColForLatticeCol,
  latticeColForDepthCol,
  meshLateralBounds,
  SHOULDER_FRACTIONS,
  signedColFromWorldX,
  worldXForSignedCol,
} from '../src/render/meshLattice.ts';

describe('worldXForSignedCol', () => {
  const road = 2;
  const landscape = 5;

  it('places centre column at X = 0', () => {
    expect(worldXForSignedCol(0, road, landscape)).toBe(0);
  });

  it('uses road spacing at |col| = 1', () => {
    expect(worldXForSignedCol(-1, road, landscape)).toBe(-2);
    expect(worldXForSignedCol(1, road, landscape)).toBe(2);
  });

  it('puts the shoulder columns at their fractions of the first landscape gap', () => {
    SHOULDER_FRACTIONS.forEach((f, i) => {
      expect(worldXForSignedCol(2 + i, road, landscape)).toBeCloseTo(road + f * landscape, 12);
      expect(worldXForSignedCol(-(2 + i), road, landscape)).toBeCloseTo(
        -(road + f * landscape),
        12,
      );
    });
  });

  it('accumulates landscape spacing past the shoulder columns', () => {
    const first = 2 + SHOULDER_FRACTIONS.length;
    expect(worldXForSignedCol(-first, road, landscape)).toBe(-(road + landscape));
    expect(worldXForSignedCol(first + 1, road, landscape)).toBe(road + 2 * landscape);
  });

  it('starts the shoulder columns at 15 m and spaces them finely enough to round a cliff', () => {
    expect(worldXForSignedCol(2, 6, 50)).toBeCloseTo(15, 9);
    for (let col = 2; worldXForSignedCol(col, 6, 50) < 30; col++) {
      const gap = worldXForSignedCol(col + 1, 6, 50) - worldXForSignedCol(col, 6, 50);
      expect(gap).toBeLessThanOrEqual(4 + 1e-9);
    }
    expect(worldXForSignedCol(2 + SHOULDER_FRACTIONS.length, 6, 50)).toBe(56);
  });
});

describe('signedColFromWorldX', () => {
  const road = 2;
  const landscape = 5;

  it('inverts worldXForSignedCol at integer columns', () => {
    for (const col of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) {
      const x = worldXForSignedCol(col, road, landscape);
      expect(signedColFromWorldX(x, road, landscape)).toBeCloseTo(col, 8);
    }
  });

  it('inverts fractional positions in the road band', () => {
    expect(signedColFromWorldX(1, road, landscape)).toBeCloseTo(0.5, 8);
    expect(signedColFromWorldX(-1, road, landscape)).toBeCloseTo(-0.5, 8);
  });
});

describe('meshLateralBounds', () => {
  it('matches outermost columns for odd cols', () => {
    const road = 0.6;
    const landscape = 0.6;
    const cols = 7;
    const half = Math.floor(cols / 2);
    const b = meshLateralBounds(cols, road, landscape);
    expect(b.minX).toBe(worldXForSignedCol(-half, road, landscape));
    expect(b.maxX).toBe(worldXForSignedCol(half, road, landscape));
  });

  it('treats even cols as odd+1', () => {
    const b9 = meshLateralBounds(9, 2, 5);
    const b8 = meshLateralBounds(8, 2, 5);
    expect(b8).toEqual(b9);
  });
});

describe('depthColForLatticeCol', () => {
  it('is the identity on the road and shifts by the shoulder count beyond it', () => {
    for (const c of [-1, -0.5, 0, 0.25, 1]) expect(depthColForLatticeCol(c)).toBe(c);
    const n = SHOULDER_FRACTIONS.length;
    expect(depthColForLatticeCol(2 + n)).toBe(2);
    expect(depthColForLatticeCol(-(9 + n))).toBe(-9);
  });

  it('is increasing, continuous, and round-trips', () => {
    let prev = depthColForLatticeCol(-12);
    for (let c = -12 + 0.05; c <= 12; c += 0.05) {
      const d = depthColForLatticeCol(c);
      expect(d).toBeGreaterThan(prev);
      expect(d - prev).toBeLessThan(0.05 + 1e-9);
      expect(latticeColForDepthCol(d)).toBeCloseTo(c, 9);
      prev = d;
    }
  });
});
