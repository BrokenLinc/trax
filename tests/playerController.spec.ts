import { describe, expect, it } from 'vitest';
import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';
import { PlayerController } from '../src/player/controller.ts';
import { createPlayerState } from '../src/player/state.ts';

const baseParams = {
  accel: 1,
  decel: 1,
  reverseAccel: 1,
  friction: 0,
  maxSpeed: 10,
  maxReverseSpeed: 10,
  boostFactor: 1,
  strafeSpeedFactor: 1,
  strafeAccel: 1e6,
  driftFactor: 0,
};

const noSlopeChange = 0;

describe('PlayerController strafe', () => {
  const bounds = { minX: -10, maxX: 10 };

  it('does not move lateralX when speed is zero', () => {
    const c = new PlayerController(baseParams);
    c.strafeRight = true;
    const player = createPlayerState({ speed: 0, lateralX: 0 });
    c.update(player, 1, bounds, 4, noSlopeChange);
    expect(player.lateralX).toBe(0);
    expect(player.lateralSpeed).toBe(0);
  });

  it('clamps lateralX to mesh bounds', () => {
    const c = new PlayerController(baseParams);
    c.strafeRight = true;
    const player = createPlayerState({ speed: 5, lateralX: 9 });
    c.update(player, 1, bounds, 4, noSlopeChange);
    expect(player.lateralX).toBe(10);
  });

  it('ramps lateralSpeed below max on the first frame', () => {
    const c = new PlayerController({
      ...baseParams,
      strafeAccel: 10,
    });
    c.strafeRight = true;
    const player = createPlayerState({ speed: 5, lateralX: 0 });
    const rowSpacing = 4;
    const dt = 0.1;
    const maxStrafe = baseParams.strafeSpeedFactor * Math.abs(player.speed) * rowSpacing;

    c.update(player, dt, bounds, rowSpacing, noSlopeChange);

    expect(player.lateralSpeed).toBeCloseTo(1, 5);
    expect(player.lateralSpeed).toBeLessThan(maxStrafe);
    expect(player.lateralX).toBeCloseTo(0.1, 5);
    expect(player.lateralX).toBeLessThan(maxStrafe * dt);
  });

  it('decelerates lateralSpeed toward zero when strafe keys are released', () => {
    const c = new PlayerController({
      ...baseParams,
      strafeAccel: 10,
    });
    c.strafeRight = true;
    const player = createPlayerState({ speed: 5, lateralX: 0 });
    c.update(player, 0.5, bounds, 4, noSlopeChange);
    expect(player.lateralSpeed).toBeGreaterThan(0);

    c.strafeRight = false;
    c.update(player, 0.2, bounds, 4, noSlopeChange);
    expect(player.lateralSpeed).toBeGreaterThan(0);
    expect(player.lateralSpeed).toBeLessThan(20);

    c.update(player, 2, bounds, 4, noSlopeChange);
    expect(player.lateralSpeed).toBe(0);
  });
});

describe('PlayerController bend drift', () => {
  const bounds = { minX: -10, maxX: 10 };
  const rowSpacing = 4;
  const slopeChangeRight = 2;

  it('does not drift when driftFactor is zero', () => {
    const c = new PlayerController({ ...baseParams, driftFactor: 0 });
    c.forward = true;
    const player = createPlayerState({ speed: 5, lateralX: 0 });
    c.update(player, 0.2, bounds, rowSpacing, slopeChangeRight);
    expect(player.lateralX).toBe(0);
  });

  it('does not drift when slope change is zero (constant ramp)', () => {
    const c = new PlayerController({ ...baseParams, driftFactor: 1 });
    c.forward = true;
    const player = createPlayerState({ speed: 5, lateralX: 0 });
    c.update(player, 0.2, bounds, rowSpacing, 0);
    expect(player.lateralX).toBe(0);
  });

  it('drifts left when moving forward through tightening right-hand bend', () => {
    const c = new PlayerController({ ...baseParams, driftFactor: 1 });
    const player = createPlayerState({ speed: 5, lateralX: 0 });
    c.update(player, 0.2, bounds, rowSpacing, slopeChangeRight);
    expect(player.lateralX).toBeCloseTo(-2, 5);
  });

  it('drifts right when reversing through tightening right-hand bend', () => {
    const c = new PlayerController({ ...baseParams, driftFactor: 1 });
    const player = createPlayerState({ speed: -5, lateralX: 0 });
    c.update(player, 0.2, bounds, rowSpacing, slopeChangeRight);
    expect(player.lateralX).toBeCloseTo(2, 5);
  });

  it('clamps drifted lateralX and zeroes lateralSpeed on wall hit', () => {
    const c = new PlayerController({ ...baseParams, driftFactor: 1 });
    const player = createPlayerState({ speed: -5, lateralX: 9.5 });
    c.update(player, 0.2, bounds, rowSpacing, slopeChangeRight);
    expect(player.lateralX).toBe(10);
    expect(player.lateralSpeed).toBe(0);
  });
});

describe('braking and backing up', () => {
  const bounds = { minX: -10, maxX: 10 };
  const params = { ...baseParams, decel: 5, reverseAccel: 0.5, maxReverseSpeed: 0.6 };
  const step = (c: PlayerController, speed: number, seconds: number): number => {
    const player = createPlayerState({ speed });
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      c.update(player, 1 / 60, bounds, 4, noSlopeChange);
    }
    return player.speed;
  };

  it('brakes hard to a stop, then creeps back slowly up to its own limit', () => {
    const c = new PlayerController(params);
    c.reverse = true;
    expect(step(c, 5, 0.5)).toBeCloseTo(2.5, 5);
    expect(step(c, 0, 0.5)).toBeCloseTo(-0.25, 5);
    expect(step(c, 5, 10)).toBeCloseTo(-0.6, 5);
    // One long frame never carries the brake through zero into reverse.
    const player = createPlayerState({ speed: 1 });
    c.update(player, 1, bounds, 4, noSlopeChange);
    expect(player.speed).toBe(0);
  });

  it('stands still with brake and throttle both held, and pulls away from a roll back', () => {
    const c = new PlayerController(params);
    c.forward = true;
    expect(step(c, -0.6, 2)).toBeGreaterThan(1);
    c.reverse = true;
    expect(step(c, 5, 5)).toBe(0);
  });
});

describe('default tuning', () => {
  it('rides like a quick motorcycle: 0-60 mph in 2-3.5 s, 110-130 mph flat out', () => {
    const mph = MODE7_DEFAULTS.terrain.rowSpacing * 2.237;
    const c = new PlayerController();
    c.forward = true;
    const player = createPlayerState();
    let to60 = 0;
    for (let i = 0; i < 60 * 30; i++) {
      c.update(player, 1 / 60, { minX: -5, maxX: 5 }, MODE7_DEFAULTS.terrain.rowSpacing, 0);
      if (to60 === 0 && player.speed * mph >= 60) to60 = (i + 1) / 60;
    }
    expect(to60).toBeGreaterThan(2);
    expect(to60).toBeLessThan(3.5);
    expect(player.speed * mph).toBeGreaterThan(110);
    expect(player.speed * mph).toBeLessThan(130);
  });

  it('backs up at walking pace: 4-6 mph', () => {
    const mph = MODE7_DEFAULTS.terrain.rowSpacing * 2.237;
    const c = new PlayerController();
    c.reverse = true;
    const player = createPlayerState();
    for (let i = 0; i < 60 * 5; i++) {
      c.update(player, 1 / 60, { minX: -5, maxX: 5 }, MODE7_DEFAULTS.terrain.rowSpacing, 0);
    }
    expect(-player.speed * mph).toBeGreaterThan(4);
    expect(-player.speed * mph).toBeLessThan(6);
  });
});
