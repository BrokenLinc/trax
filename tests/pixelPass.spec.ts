import { describe, expect, it } from 'vitest';

import { pixelGrid } from '../src/render/pixelPass.ts';

describe('pixelGrid', () => {
  it('uses whole-pixel cells that cover the buffer', () => {
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2880, 1800],
      [1367, 771],
      [200, 90],
    ] as const) {
      const g = pixelGrid(w, h, 360);
      expect(Number.isInteger(g.scale)).toBe(true);
      expect(g.cols * g.scale).toBeGreaterThanOrEqual(w);
      expect(g.rows * g.scale).toBeGreaterThanOrEqual(h);
      expect(g.cols * g.scale - w).toBeLessThan(g.scale);
    }
  });

  it('lands on the target row count when the buffer is a multiple of it', () => {
    expect(pixelGrid(1280, 720, 360)).toEqual({ scale: 2, cols: 640, rows: 360 });
    expect(pixelGrid(2560, 1440, 360)).toEqual({ scale: 4, cols: 640, rows: 360 });
  });

  it('never goes below one pixel per cell', () => {
    expect(pixelGrid(320, 100, 360).scale).toBe(1);
  });
});
