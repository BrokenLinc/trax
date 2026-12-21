import { describe, expect, it } from 'vitest';

import { headingSwing } from '../src/render/skyRig.ts';
import { tangentSlopeAtRow } from '../src/world/bendField.ts';
import { World } from '../src/world/world.ts';

const ROW_SPACING = 4;

describe('headingSwing', () => {
  it('is zero facing straight down the track', () => {
    expect(headingSwing(0, ROW_SPACING, 600)).toBe(-0);
  });

  it('slides the backdrop by the turn angle, opposite the turn', () => {
    // 4 m sideways per 4 m row is 45 degrees to the right.
    expect(headingSwing(ROW_SPACING, ROW_SPACING, 600)).toBeCloseTo(-600 * (Math.PI / 4), 9);
    expect(headingSwing(-1, ROW_SPACING, 600)).toBeCloseTo(-headingSwing(1, ROW_SPACING, 600), 9);
  });

  it('keeps moving for as long as the road keeps turning', () => {
    // A steady right-hand curve: the slope grows by the same amount every row.
    const swings = [0, 1, 2, 3, 4].map((row) => headingSwing(0.1 * row, ROW_SPACING, 600));
    for (let i = 1; i < swings.length; i++) {
      expect(swings[i] ?? 0).toBeLessThan((swings[i - 1] ?? 0) - 10);
    }
  });

  it('has no jumps as the player crosses row boundaries', () => {
    const world = new World('mode7');
    let prev = headingSwing(tangentSlopeAtRow(100, world.bend), ROW_SPACING, 600);
    for (let row = 100.05; row < 400; row += 0.05) {
      const swing = headingSwing(tangentSlopeAtRow(row, world.bend), ROW_SPACING, 600);
      expect(Math.abs(swing - prev)).toBeLessThan(2);
      prev = swing;
    }
  });
});
