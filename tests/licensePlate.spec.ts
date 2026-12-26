import { describe, expect, it } from 'vitest';

import { PLATE_TEXT, paintPlate, plateCells, plateInk } from '../src/render/licensePlate.ts';
import type { Pixels } from '../src/render/riderMotion.ts';

const draw = (text: string): string[] =>
  plateInk(text).map((row) => row.map((on) => (on ? '#' : '.')).join(''));

describe('license plate', () => {
  it('spells the plate in 3 by 5 letters', () => {
    expect(PLATE_TEXT).toBe('TRAX');
    expect(draw('TRAX')).toEqual([
      '###.##...#..#.#',
      '.#..#.#.#.#.#.#',
      '.#..##..###..#.',
      '.#..#.#.#.#.#.#',
      '.#..#.#.#.#.#.#',
    ]);
  });

  it('has a full-size and different glyph for every letter and digit', () => {
    const seen = new Set<string>();
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      const rows = draw(ch.repeat(3)).map((row) => row.slice(0, 3));
      expect(rows.join('')).toHaveLength(15);
      seen.add(rows.join(' '));
    }
    expect(seen.size).toBe(36);
  });

  it('takes three to five letters or digits', () => {
    for (const bad of ['AB', 'TOOBIG', 'trax', 'A B']) expect(() => plateInk(bad)).toThrow();
  });

  it('keeps a margin round the letters and stays on the plate', () => {
    for (const text of ['ABC', 'TRAX', 'HHHHH']) {
      const out: Pixels = { data: new Uint8ClampedArray(66 * 120 * 4), width: 66, height: 120 };
      paintPlate(out, text);
      const cols: number[] = [];
      for (let p = 0; p < 66 * 120; p++) {
        if (!out.data[p * 4 + 3]) continue;
        const y = Math.floor(p / 66);
        expect(y).toBeGreaterThanOrEqual(75);
        expect(y).toBeLessThanOrEqual(82);
        cols.push(p % 66);
      }
      const [lo, hi] = [Math.min(...cols), Math.max(...cols)];
      expect(lo + hi).toBe(66);
      expect(hi - lo + 1).toBe(text.length === 5 ? 21 : 17);
      for (let y = 77; y < 82; y++) {
        for (const x of [lo, hi]) expect(out.data[(y * 66 + x) * 4]).toBe(255);
      }
    }
  });

  it('lands on whole cells, covers the painted plate and centres the letters', () => {
    for (const chars of [3, 4, 5]) {
      for (let size = 0.6; size < 2.6; size += 0.07) {
        const [w, h] = [Math.max(17, chars * 4 + 1) * size, 8 * size];
        const p = plateCells(100.3 + size, 40.7, w, h, chars);
        for (const v of Object.values(p)) expect(Number.isInteger(v)).toBe(true);
        expect(p.w).toBeGreaterThanOrEqual(w);
        const textW = (chars * 4 - 1) * p.zoom;
        const left = p.textX - p.x;
        expect(left).toBeGreaterThanOrEqual(1);
        expect(p.w - textW - left).toBe(left);
        expect(p.textY).toBeGreaterThan(p.y);
        expect(p.textY + 5 * p.zoom).toBeLessThan(p.y + p.h);
        expect(Math.abs(p.x + p.w / 2 - (100.3 + size))).toBeLessThanOrEqual(0.5);
      }
    }
  });
});
