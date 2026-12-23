import { describe, expect, it } from 'vitest';

import {
  HUE_STOPS,
  SCENERY_CLEARANCE_M,
  flatHeight,
  sceneryForRow,
  sceneryInRange,
} from '../src/world/scenery.ts';

const flat = flatHeight(0);

describe('sceneryForRow', () => {
  it('stays off the asphalt and is stable', () => {
    const first = sceneryForRow('mode7', 40, flat);
    expect(sceneryForRow('mode7', 40, flat)).toEqual(first);
    for (let row = -30; row < 250; row++) {
      for (const inst of sceneryForRow('mode7', row, flat)) {
        expect(Math.abs(inst.localX)).toBeGreaterThanOrEqual(SCENERY_CLEARANCE_M);
        expect(inst.row).toBe(row);
        expect(inst.height).toBeGreaterThan(0.4);
        expect(Object.keys(HUE_STOPS)).toContain(inst.kind);
      }
    }
  });

  it('changes with the seed', () => {
    const a = sceneryInRange('mode7', 0, 40, flat);
    const b = sceneryInRange('other-day', 0, 40, flat);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(a).not.toEqual(b);
  });

  it('grows each region its own shoulder species', () => {
    const only = (kind: 'forest' | 'coast' | 'alpine') => ({
      sample: () => ({ forest: 0, coast: 0, alpine: 0, [kind]: 1 }),
    });
    const kindsIn = (kind: 'forest' | 'coast' | 'alpine') =>
      new Set(sceneryInRange('mode7', 0, 600, flat, only(kind)).map((i) => i.kind));
    const forest = kindsIn('forest');
    const coast = kindsIn('coast');
    const alpine = kindsIn('alpine');
    expect(forest.has('fern')).toBe(true);
    expect(forest.has('nurseLog')).toBe(true);
    expect(forest.has('beachGrass')).toBe(false);
    expect(coast.has('beachGrass')).toBe(true);
    expect(coast.has('fern')).toBe(false);
    expect(alpine.has('huckleberry')).toBe(true);
    expect(alpine.has('boulder')).toBe(true);
    expect(alpine.has('salal')).toBe(false);
  });
});
