import { describe, expect, it } from 'vitest';

import { needleDeg } from '../src/ui/dial.ts';
import { DIAL_MPH, mph } from '../src/ui/speedDial.ts';
import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import { surfaceDepth } from '../src/ui/tankGlass.ts';

describe('the needle of a gauge', () => {
  it('leans left when empty, right when full, and stands up in between', () => {
    expect(needleDeg(0.5, 58)).toBe(0);
    expect(needleDeg(0, 58)).toBe(-58);
    expect(needleDeg(1, 58)).toBe(58);
  });

  it('stays on the dial', () => {
    expect(needleDeg(-1, 58)).toBe(-58);
    expect(needleDeg(2, 58)).toBe(58);
  });

  it('has room on the speedometer for flat out, and not much to spare', () => {
    const { maxSpeed, boostFactor } = MODE7_DEFAULTS.player;
    const fastest = mph(maxSpeed * boostFactor);
    expect(fastest).toBeLessThan(DIAL_MPH);
    expect(fastest).toBeGreaterThan(DIAL_MPH * 0.6);
    expect(mph(-3)).toBe(mph(3));
  });
});

describe('the glass of the tank', () => {
  it('is wet over the same share as the tank is full', () => {
    expect(surfaceDepth(0)).toBeCloseTo(1, 4);
    expect(surfaceDepth(0.5)).toBeCloseTo(0.5, 4);
    expect(surfaceDepth(1)).toBeCloseTo(0, 4);
    // Round, so the first quarter stands higher than a quarter of the way up.
    expect(1 - surfaceDepth(0.25)).toBeCloseTo(0.298, 2);
  });
});
