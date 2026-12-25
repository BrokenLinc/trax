import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * Automatic four-speed gearbox for the V-twin. The player has no clutch or
 * shifter, so this turns road speed and a held throttle into everything the
 * synth needs: RPM, throttle opening, load, ignition cut and shift events.
 *
 * On the ground RPM follows road speed through the current gear. With the
 * throttle open it never drops below a launch RPM, which stands in for a
 * slipping clutch pulling away from a stop. In the air the rear wheel is
 * free, so the throttle revs the engine toward the limiter.
 */

export const ENGINE_IDLE_RPM = 850;
/** Limiter: ignition cuts here and returns once RPM falls by the hysteresis. */
export const ENGINE_REDLINE_RPM = 5800;
export const ENGINE_LIMITER_HYSTERESIS_RPM = 150;
/** Clutch slip holds at least this RPM while pulling away under throttle. */
export const ENGINE_LAUNCH_RPM = 2600;
/** Upshift once the engine reaches this RPM. */
export const ENGINE_UPSHIFT_RPM = 5200;
/**
 * Downshift when the current gear's coupled RPM falls to this. Kept below
 * the RPM every upshift lands on, so the box does not hunt.
 */
export const ENGINE_DOWNSHIFT_COUPLED_RPM = 2400;
/** Refuse an upshift whose next gear would bog the engine. */
export const ENGINE_NEXT_GEAR_MIN_RPM = 3000;
export const ENGINE_REV_UP_PER_SEC = 5200;
export const ENGINE_REV_DOWN_PER_SEC = 3400;
/** Quickshifter: ignition cut on an upshift under throttle. */
export const ENGINE_QUICKSHIFT_CUT_SEC = 0.06;
export const ENGINE_THROTTLE_OPEN_PER_SEC = 8;
export const ENGINE_THROTTLE_CLOSE_PER_SEC = 10;
export const ENGINE_LOAD_PER_SEC = 6;

/**
 * RPM above idle for each row/sec of road speed, 1st through 4th. Geared to
 * the default top speed, where 4th cruises at about 4000 RPM. The lower gears
 * would be far past the redline there; they run out at about 30%, 50% and 90%.
 */
export const ENGINE_GEAR_RATIOS: readonly number[] = [15000, 8400, 4950, 3150].map(
  (rpmAtTopSpeed) => rpmAtTopSpeed / MODE7_DEFAULTS.player.maxSpeed,
);

export interface EngineInput {
  /** Rows/sec. Sign is ignored; reverse uses the same gears. */
  speed: number;
  /** True while forward or boost is held, including in the air. */
  throttle: boolean;
  /** Rear wheel off the ground: RPM decouples from speed and the box holds its gear. */
  airborne: boolean;
}

export interface EngineState {
  rpm: number;
  /** 0 is 1st gear. */
  gear: number;
  /** Throttle opening 0..1, ramped from the held key. */
  throttle: number;
  /** How hard the engine is working, 0..1. Drives exhaust weight and overrun pops. */
  load: number;
  /** Ignition cut this step, from the limiter or the quickshifter. */
  cut: boolean;
  /** Counts every gear change; the audio layer plays a clunk when it moves. */
  shifts: number;
  limiter: boolean;
  quickshiftLeft: number;
}

export function createEngineState(): EngineState {
  return {
    rpm: ENGINE_IDLE_RPM,
    gear: 0,
    throttle: 0,
    load: 0,
    cut: false,
    shifts: 0,
    limiter: false,
    quickshiftLeft: 0,
  };
}

export function coupledRpm(speed: number, gear: number): number {
  const ratio = ratioAt(gear);
  const raw = ENGINE_IDLE_RPM + Math.abs(speed) * ratio;
  return clamp(raw, ENGINE_IDLE_RPM, ENGINE_REDLINE_RPM);
}

export function stepEngine(state: EngineState, input: EngineInput, dt: number): void {
  if (dt <= 0) return;
  state.gear = clampGear(state.gear);
  state.quickshiftLeft = Math.max(0, state.quickshiftLeft - dt);

  const coupled = coupledRpm(input.speed, state.gear);
  let demand: number;
  if (state.limiter) demand = input.airborne ? ENGINE_IDLE_RPM : coupled;
  else if (!input.throttle) demand = coupled;
  else if (input.airborne) demand = ENGINE_REDLINE_RPM;
  else demand = Math.max(coupled, ENGINE_LAUNCH_RPM);
  const rate = state.rpm < demand ? ENGINE_REV_UP_PER_SEC : ENGINE_REV_DOWN_PER_SEC;
  state.rpm = moveToward(state.rpm, demand, rate * dt);

  if (!input.airborne) {
    const next = state.gear + 1;
    const prev = state.gear - 1;
    if (
      next < ENGINE_GEAR_RATIOS.length &&
      state.rpm >= ENGINE_UPSHIFT_RPM &&
      coupledRpm(input.speed, next) >= ENGINE_NEXT_GEAR_MIN_RPM
    ) {
      shift(state, next);
      if (input.throttle) state.quickshiftLeft = ENGINE_QUICKSHIFT_CUT_SEC;
    } else if (prev >= 0 && coupled <= ENGINE_DOWNSHIFT_COUPLED_RPM) {
      shift(state, prev);
    }
  }
  state.rpm = clamp(state.rpm, ENGINE_IDLE_RPM, ENGINE_REDLINE_RPM);

  if (state.rpm >= ENGINE_REDLINE_RPM) state.limiter = true;
  else if (state.rpm <= ENGINE_REDLINE_RPM - ENGINE_LIMITER_HYSTERESIS_RPM) state.limiter = false;
  state.cut = state.limiter || state.quickshiftLeft > 0;

  const throttleTarget = input.throttle ? 1 : 0;
  const throttleRate =
    throttleTarget > state.throttle ? ENGINE_THROTTLE_OPEN_PER_SEC : ENGINE_THROTTLE_CLOSE_PER_SEC;
  state.throttle = moveToward(state.throttle, throttleTarget, throttleRate * dt);
  state.load = moveToward(state.load, loadTarget(state, input), ENGINE_LOAD_PER_SEC * dt);
}

/** Pulling hard on the road is heavy; revving a free wheel is light; overrun is near zero. */
function loadTarget(state: EngineState, input: EngineInput): number {
  if (state.cut) return 0;
  if (input.throttle) return input.airborne ? 0.35 : 0.9;
  return state.rpm > ENGINE_IDLE_RPM + 400 ? 0.02 : 0.15;
}

function shift(state: EngineState, toGear: number): void {
  const from = ratioAt(state.gear);
  const to = ratioAt(toGear);
  state.rpm *= to / from;
  state.gear = toGear;
  state.shifts++;
}

function ratioAt(gear: number): number {
  return ENGINE_GEAR_RATIOS[clampGear(gear)] ?? ENGINE_GEAR_RATIOS[0] ?? 1;
}

function clampGear(gear: number): number {
  return clamp(gear, 0, ENGINE_GEAR_RATIOS.length - 1);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}
