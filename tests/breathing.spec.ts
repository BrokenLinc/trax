import { describe, expect, it } from 'vitest';

import { RISE, ROOM, SWELL } from '../src/ui/breathing.ts';
import { TEMPERS, breathAt, stanceAt, type Manner, type Stance } from '../src/ui/tempers.ts';

const FPS = 100;
/** Ten minutes of somebody waiting. */
const watch = (manner: Manner): Stance[] =>
  Array.from({ length: 600 * FPS }, (_, i) => stanceAt(i / FPS, manner));

describe('a breath', () => {
  const samples = Array.from({ length: 2000 }, (_, i) => breathAt(i / 100, 4.6));

  it('goes all the way in and all the way out', () => {
    expect(Math.min(...samples)).toBe(0);
    expect(Math.max(...samples)).toBe(1);
  });

  it('never jumps', () => {
    for (let i = 1; i < samples.length; i++) {
      expect(Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0))).toBeLessThan(0.02);
    }
  });
});

describe.each(Object.entries(TEMPERS))('somebody %s', (_, manner) => {
  const seen = watch(manner);

  it('stays within the room there is for them', () => {
    const { depth } = manner;
    expect(depth * RISE).toBeLessThanOrEqual(ROOM);
    for (const { chest, head, lift } of seen) {
      expect(Math.abs(chest) + (depth * SWELL) / 2).toBeLessThanOrEqual(ROOM);
      expect(Math.abs(head)).toBeLessThanOrEqual(ROOM);
      expect(lift).toBeLessThanOrEqual(0);
    }
  });

  it('never jumps from one place to another', () => {
    let furthest = 0;
    for (let i = 1; i < seen.length; i++) {
      for (const part of ['chest', 'head', 'lift'] as const) {
        furthest = Math.max(
          furthest,
          Math.abs((seen[i]?.[part] ?? 0) - (seen[i - 1]?.[part] ?? 0)),
        );
      }
    }
    expect(furthest).toBeLessThan(0.004);
  });

  it('goes from foot to foot, but not to a beat', () => {
    const turns = seen.flatMap(({ chest }, i) =>
      i > 0 && Math.sign(chest) !== Math.sign(seen[i - 1]?.chest ?? 0) ? [i / FPS] : [],
    );
    const waits = turns.slice(1).map((t, i) => t - (turns[i] ?? 0));
    expect(waits.length).toBeGreaterThan(20);
    expect(Math.max(...waits)).toBeGreaterThan(Math.min(...waits) * 1.2);
  });
});
