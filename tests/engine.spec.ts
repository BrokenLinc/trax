import { describe, expect, it } from 'vitest';
import { MODE7_DEFAULTS } from '../src/mode7Defaults.ts';

import {
  ENGINE_DOWNSHIFT_COUPLED_RPM,
  ENGINE_GEAR_RATIOS,
  ENGINE_IDLE_RPM,
  ENGINE_LAUNCH_RPM,
  ENGINE_LIMITER_HYSTERESIS_RPM,
  ENGINE_NEXT_GEAR_MIN_RPM,
  ENGINE_QUICKSHIFT_CUT_SEC,
  ENGINE_REDLINE_RPM,
  ENGINE_UPSHIFT_RPM,
  coupledRpm,
  createEngineState,
  stepEngine,
  type EngineInput,
} from '../src/audio/engine.ts';

/** Top speed, and how much a 60 Hz frame adds at full boost. */
const TOP = MODE7_DEFAULTS.player.maxSpeed;
const STEP = (MODE7_DEFAULTS.player.accel * MODE7_DEFAULTS.player.boostFactor) / 60;

const ground = (speed: number, throttle: boolean): EngineInput => ({
  speed,
  throttle,
  airborne: false,
});

describe('stepEngine', () => {
  it('idles in 1st with no speed and no throttle', () => {
    const engine = createEngineState();
    stepEngine(engine, ground(0, false), 1);
    expect(engine.rpm).toBe(ENGINE_IDLE_RPM);
    expect(engine.gear).toBe(0);
    expect(engine.cut).toBe(false);
  });

  it('holds launch RPM on a stopped bike instead of revving to the limiter', () => {
    const engine = createEngineState();
    for (let i = 0; i < 80; i++) stepEngine(engine, ground(0, true), 0.05);
    expect(engine.rpm).toBe(ENGINE_LAUNCH_RPM);
    expect(engine.gear).toBe(0);
    expect(engine.cut).toBe(false);
    expect(engine.throttle).toBe(1);
    expect(engine.load).toBeCloseTo(0.9, 5);
  });

  it('tracks road speed through the gear under throttle once past launch', () => {
    const engine = createEngineState();
    const speed = TOP * 0.2;
    expect(coupledRpm(speed, 0)).toBeGreaterThan(ENGINE_LAUNCH_RPM);
    expect(coupledRpm(speed, 0)).toBeLessThan(ENGINE_UPSHIFT_RPM);
    for (let i = 0; i < 40; i++) stepEngine(engine, ground(speed, true), 0.05);
    expect(engine.rpm).toBeCloseTo(coupledRpm(speed, 0), 4);
    expect(engine.gear).toBe(0);
  });

  it('settles onto the gear ratio with light load when the throttle is closed', () => {
    const engine = createEngineState();
    const speed = TOP * 0.13;
    const coupled = coupledRpm(speed, 0);
    expect(coupled).toBeGreaterThan(ENGINE_IDLE_RPM + 400);
    for (let i = 0; i < 40; i++) stepEngine(engine, ground(speed, false), 0.1);
    expect(engine.rpm).toBeCloseTo(coupled, 4);
    expect(engine.gear).toBe(0);
    expect(engine.throttle).toBe(0);
    expect(engine.load).toBeLessThan(0.05);
  });

  it('drops RPM by the gear ratio on an upshift and cuts ignition briefly', () => {
    const first = ENGINE_GEAR_RATIOS[0] ?? 1;
    const second = ENGINE_GEAR_RATIOS[1] ?? 1;
    const speed = (ENGINE_UPSHIFT_RPM + 50 - ENGINE_IDLE_RPM) / first;
    expect(coupledRpm(speed, 1)).toBeGreaterThanOrEqual(ENGINE_NEXT_GEAR_MIN_RPM);
    const engine = createEngineState();
    engine.rpm = coupledRpm(speed, 0);
    stepEngine(engine, ground(speed, true), 0.01);
    expect(engine.gear).toBe(1);
    expect(engine.shifts).toBe(1);
    expect(engine.rpm).toBeCloseTo(coupledRpm(speed, 0) * (second / first), 4);
    expect(engine.cut).toBe(true);

    for (let t = 0; t < ENGINE_QUICKSHIFT_CUT_SEC + 0.02; t += 0.01) {
      stepEngine(engine, ground(speed, true), 0.01);
    }
    expect(engine.cut).toBe(false);
    expect(engine.gear).toBe(1);
  });

  it('raises RPM by the gear ratio on a downshift', () => {
    const second = ENGINE_GEAR_RATIOS[1] ?? 1;
    const speed = (ENGINE_DOWNSHIFT_COUPLED_RPM - 100 - ENGINE_IDLE_RPM) / second;
    expect(coupledRpm(speed, 1)).toBeLessThanOrEqual(ENGINE_DOWNSHIFT_COUPLED_RPM);
    const engine = createEngineState();
    engine.gear = 1;
    engine.rpm = coupledRpm(speed, 1);
    stepEngine(engine, ground(speed, false), 0.05);
    const first = ENGINE_GEAR_RATIOS[0] ?? 1;
    expect(engine.gear).toBe(0);
    expect(engine.shifts).toBe(1);
    expect(engine.rpm).toBeCloseTo(coupledRpm(speed, 1) * (first / second), 4);
    expect(engine.cut).toBe(false);
  });

  it('climbs through every gear to top speed without hitting the limiter', () => {
    const engine = createEngineState();
    const gears: number[] = [];
    let peak = 0;
    for (let speed = 0; speed <= TOP; speed += STEP) {
      stepEngine(engine, ground(speed, true), 1 / 60);
      gears.push(engine.gear);
      peak = Math.max(peak, engine.rpm);
      expect(engine.limiter).toBe(false);
    }
    for (let i = 1; i < gears.length; i++) {
      expect(gears[i]).toBeGreaterThanOrEqual(gears[i - 1] ?? 0);
    }
    expect(engine.gear).toBe(ENGINE_GEAR_RATIOS.length - 1);
    expect(engine.shifts).toBe(ENGINE_GEAR_RATIOS.length - 1);
    expect(peak).toBeLessThan(ENGINE_REDLINE_RPM);
    expect(engine.rpm).toBeLessThan(ENGINE_UPSHIFT_RPM);
  });

  it('steps down through the gears while coasting, never hunting', () => {
    const engine = createEngineState();
    for (let speed = 0; speed <= TOP; speed += STEP)
      stepEngine(engine, ground(speed, true), 1 / 60);
    const topShifts = engine.shifts;
    const gears: number[] = [];
    for (let speed = TOP; speed >= 0; speed -= STEP) {
      stepEngine(engine, ground(speed, false), 1 / 60);
      gears.push(engine.gear);
    }
    for (let i = 1; i < gears.length; i++) {
      expect(gears[i]).toBeLessThanOrEqual(gears[i - 1] ?? 0);
    }
    expect(engine.gear).toBe(0);
    expect(engine.shifts - topShifts).toBe(ENGINE_GEAR_RATIOS.length - 1);
  });

  it('bounces off the limiter when revved in the air and holds its gear', () => {
    const engine = createEngineState();
    engine.gear = 1;
    const air: EngineInput = { speed: TOP * 0.4, throttle: true, airborne: true };
    let cuts = 0;
    let wasCut = false;
    let low = Infinity;
    for (let i = 0; i < 240; i++) {
      stepEngine(engine, air, 1 / 120);
      if (engine.cut && !wasCut) cuts++;
      wasCut = engine.cut;
      if (i > 120) low = Math.min(low, engine.rpm);
    }
    expect(engine.gear).toBe(1);
    expect(cuts).toBeGreaterThan(3);
    expect(low).toBeGreaterThanOrEqual(ENGINE_REDLINE_RPM - ENGINE_LIMITER_HYSTERESIS_RPM - 50);
    expect(engine.load).toBeLessThan(0.5);
  });

  it('uses the same gears in reverse', () => {
    const forward = createEngineState();
    const reverse = createEngineState();
    for (let i = 0; i < 30; i++) {
      stepEngine(forward, ground(6, false), 0.1);
      stepEngine(reverse, ground(-6, false), 0.1);
    }
    expect(reverse.rpm).toBeCloseTo(forward.rpm, 4);
    expect(reverse.gear).toBe(forward.gear);
  });
});
