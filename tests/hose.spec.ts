import { describe, expect, it } from 'vitest';

import { Hose, type HoseEnd } from '../src/ui/hose.ts';

const end = (x: number, y: number, dx: number, dy: number): HoseEnd => ({
  x,
  y,
  toward: { x: dx, y: dy },
});
const long = (hose: Hose): number =>
  hose.points
    .slice(1)
    .reduce(
      (n, p, i) => n + Math.hypot(p.x - (hose.points[i]?.x ?? 0), p.y - (hose.points[i]?.y ?? 0)),
      0,
    );

describe('hose', () => {
  const from = end(0, 0, 1, 0);

  it('hangs below both ends, as long as it should be', () => {
    const hose = new Hose();
    hose.reset(from, end(20, -30, 0, 1), 260);
    const lowest = Math.max(...hose.points.map((p) => p.y));
    expect(lowest).toBeGreaterThan(70);
    expect(long(hose) / 260).toBeGreaterThan(0.95);
    expect(long(hose) / 260).toBeLessThan(1.08);
  });

  it('stays on both ends, and in one piece, however it is thrown about', () => {
    const hose = new Hose();
    hose.reset(from, end(20, -30, 0, 1), 260);
    for (let i = 0; i < 400; i++) {
      const to = end(700 * Math.sin(i * 0.2), 400 * Math.cos(i * 0.3), 0, 1);
      const length = Math.hypot(to.x, to.y) * 1.12 + 260;
      hose.step(i % 9 === 0 ? 0.05 : 1 / 60, from, to, length);
      expect(hose.points[0]).toMatchObject({ x: 0, y: 0 });
      expect(hose.points.at(-1)).toMatchObject({ x: to.x, y: to.y });
      expect(long(hose)).toBeLessThan(length * 2);
    }
  });

  it('comes to rest', () => {
    const hose = new Hose();
    hose.reset(from, end(400, -200, 0, 1), 700);
    const to = end(60, 20, 0, 1);
    for (let i = 0; i < 600; i++) hose.step(1 / 60, from, to, 300);
    const was = hose.points.map((p) => ({ x: p.x, y: p.y }));
    for (let i = 0; i < 30; i++) hose.step(1 / 60, from, to, 300);
    hose.points.forEach((p, i) => {
      expect(Math.hypot(p.x - (was[i]?.x ?? 0), p.y - (was[i]?.y ?? 0))).toBeLessThan(1);
    });
  });
});
