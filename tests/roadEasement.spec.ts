import { describe, expect, it } from 'vitest';

import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import { DEFAULT_CONTROLLER, PlayerController } from '../src/player/controller.ts';
import { createPlayerState } from '../src/player/state.ts';
import { GRASS_CLEARANCE_M } from '../src/render/grassField.ts';
import { meshLateralBounds } from '../src/render/meshLattice.ts';
import { ROAD_EASEMENT_M, easementBounds } from '../src/render/roadEasement.ts';
import { SCENERY_CLEARANCE_M } from '../src/world/scenery.ts';

describe('road easement', () => {
  it('reaches past the asphalt into dirt and stops short of the grass', () => {
    expect(ROAD_EASEMENT_M).toBeGreaterThan(MODE7_DEFAULTS.terrain.roadColSpacing);
    expect(ROAD_EASEMENT_M).toBeGreaterThan(SCENERY_CLEARANCE_M);
    // The rider is about a metre wide: the wheels stop short of the first tufts.
    expect(ROAD_EASEMENT_M + 0.5).toBeLessThan(GRASS_CLEARANCE_M);
  });

  it('narrows the mesh limits symmetrically and never widens them', () => {
    const t = MODE7_DEFAULTS.terrain;
    const mesh = meshLateralBounds(9, t.roadColSpacing, t.landscapeColSpacing);
    expect(easementBounds(mesh)).toEqual({ minX: -ROAD_EASEMENT_M, maxX: ROAD_EASEMENT_M });
    expect(easementBounds({ minX: -4, maxX: 5 })).toEqual({ minX: -4, maxX: 5 });
  });

  it('holds a bike steering hard for the grass, through drift, on the dirt', () => {
    const bounds = easementBounds({ minX: -500, maxX: 500 });
    for (const dir of [-1, 1] as const) {
      const c = new PlayerController(DEFAULT_CONTROLLER);
      c.forward = true;
      c.strafeRight = dir > 0;
      c.strafeLeft = dir < 0;
      const player = createPlayerState({ speed: 30, lateralX: 0 });
      for (let i = 0; i < 600; i++) {
        // A bend tightening against the steer, so drift pushes the same way.
        c.update(player, 1 / 60, bounds, MODE7_DEFAULTS.terrain.rowSpacing, -dir * 0.05);
        expect(Math.abs(player.lateralX)).toBeLessThanOrEqual(ROAD_EASEMENT_M);
      }
      expect(player.lateralX).toBeCloseTo(dir * ROAD_EASEMENT_M, 6);
    }
  });
});
