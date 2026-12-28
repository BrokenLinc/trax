import { describe, expect, it } from 'vitest';

import { airPitchHz } from '../src/audio/pumpSound.ts';

const TANK = 7200;
const BOTTLE = 500;

describe('the note of a container as it fills', () => {
  it('climbs all the way, and fastest at the end', () => {
    const notes = [0, 0.25, 0.5, 0.75, 1].map((share) => airPitchHz(TANK, share));
    const steps = notes.slice(1).map((hz, i) => hz - (notes[i] ?? 0));
    steps.forEach((step, i) => expect(step).toBeGreaterThan(steps[i - 1] ?? 0));
  });

  it('is higher in something small', () => {
    for (const share of [0, 0.5, 1]) {
      expect(airPitchHz(BOTTLE, share)).toBeGreaterThan(airPitchHz(TANK, share) * 1.5);
    }
  });

  it('stays where small speakers and ears can hear it', () => {
    for (const ml of [100, BOTTLE, TANK, 20_000]) {
      expect(airPitchHz(ml, 0)).toBeGreaterThan(120);
      expect(airPitchHz(ml, 1)).toBeLessThan(6500);
    }
  });
});
