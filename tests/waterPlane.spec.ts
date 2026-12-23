import { describe, expect, it } from 'vitest';

import { sampleDayNight } from '../src/render/dayNight.ts';
import { waterGlitter } from '../src/render/waterPlane.ts';

const at = (time: number, swing = 0) => waterGlitter(sampleDayNight(time), swing);

describe('waterGlitter', () => {
  it('runs toward the sun: right in the morning, left in the evening', () => {
    expect(at(0.28).bearing).toBeGreaterThan(0.2);
    expect(at(0.72).bearing).toBeLessThan(-0.2);
    expect(Math.abs(at(0.5).bearing)).toBeLessThan(0.05);
  });

  it('is dense and narrow at low sun, sparse and wide at noon', () => {
    expect(at(0.72).strength).toBeGreaterThan(at(0.5).strength * 3);
    expect(at(0.72).width).toBeLessThan(at(0.5).width);
  });

  it('turns with the backdrop', () => {
    expect(at(0.5, 100).bearing).toBeGreaterThan(at(0.5, 0).bearing);
  });

  it('has no jump in brightness when the moon takes over', () => {
    let last = at(0).strength;
    for (let t = 0; t <= 1; t += 0.001) {
      const now = at(t).strength;
      expect(Math.abs(now - last)).toBeLessThan(0.04);
      last = now;
    }
  });
});
