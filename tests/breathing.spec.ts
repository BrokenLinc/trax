import { describe, expect, it } from 'vitest';

import { RISE, ROOM, SWELL } from '../src/ui/breathing.ts';
import { TEMPERS, breathAt } from '../src/ui/tempers.ts';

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

describe.each(Object.entries(TEMPERS))('somebody %s', (_, { depth }) => {
  it('stays within the room there is for them', () => {
    expect(depth * RISE).toBeLessThanOrEqual(ROOM);
    expect((depth * SWELL) / 2).toBeLessThanOrEqual(ROOM);
  });
});
