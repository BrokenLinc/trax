import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import type { MeshLateralBounds } from '../render/meshLattice.ts';
import type { PlayerState } from './state.ts';

export interface ControllerParams {
  /** Acceleration when forward is held (rows/sec²). */
  accel: number;
  /** Braking while rolling forward with reverse held (rows/sec²), positive value. */
  decel: number;
  /** Pushing back with reverse held, once stopped (rows/sec²), positive value. */
  reverseAccel: number;
  /** Passive friction toward zero speed (rows/sec², applied as drag). */
  friction: number;
  /** Forward speed cap (rows/sec). */
  maxSpeed: number;
  /** Speed cap going backwards (rows/sec), positive value. */
  maxReverseSpeed: number;
  /** Multiplier on forward accel while Shift is held. */
  boostFactor: number;
  /**
   * Max strafe speed as a fraction of forward world speed (|speed| × rowSpacing).
   * No strafe when |speed| is zero.
   */
  strafeSpeedFactor: number;
  /** Symmetric lateral acceleration toward target or zero (m/s²). */
  strafeAccel: number;
  /**
   * Bend drift strength: lateral metres per (row travelled × bend slope change).
   * Positive slope change (tightening right) pushes the player left.
   */
  driftFactor: number;
}

export const DEFAULT_CONTROLLER: ControllerParams = { ...MODE7_DEFAULTS.player };

/**
 * Listens to keyboard input and advances `player.distance` over time.
 *
 * Intentionally pure on `update()` — input state is captured in flags so
 * headless mode can drive the player by writing to those flags directly
 * (or skip the controller entirely and just set `player.distance`).
 */
export class PlayerController {
  forward = false;
  reverse = false;
  strafeLeft = false;
  strafeRight = false;
  boost = false;
  /** When true, ignore browser key events (used by headless tests). */
  headless = false;

  constructor(private params: ControllerParams = DEFAULT_CONTROLLER) {}

  attach(target: Window = window): () => void {
    const onDown = (e: KeyboardEvent): void => {
      if (this.headless) return;
      this.applyKey(e.code, true);
    };
    const onUp = (e: KeyboardEvent): void => {
      if (this.headless) return;
      this.applyKey(e.code, false);
    };
    target.addEventListener('keydown', onDown);
    target.addEventListener('keyup', onUp);
    return () => {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
    };
  }

  getParams(): ControllerParams {
    return this.params;
  }

  setParams(params: ControllerParams): void {
    this.params = params;
  }

  /**
   * Step the player by `dt` seconds. `locked` while the bike is off the road:
   * throttle, brake, and boost do nothing, and the speed already on the bike
   * keeps coasting. Bend drift still applies at full strength. Left and right
   * still steer, at half strength.
   */
  update(
    player: PlayerState,
    dt: number,
    lateralBounds: MeshLateralBounds,
    rowSpacing: number,
    bendSlopeChange: number,
    locked = false,
    /** What the engine can manage, rows/s. Faster than this the throttle does nothing. */
    topSpeed = Infinity,
  ): void {
    const p = this.params;
    if (!locked) {
      const pulls = this.forward && player.speed < topSpeed;
      if (!pulls && !this.reverse) {
        const drag = Math.min(Math.abs(player.speed), p.friction * dt);
        player.speed -= Math.sign(player.speed) * drag;
      } else {
        if (pulls) {
          const faster = player.speed + p.accel * (this.boost ? p.boostFactor : 1) * dt;
          player.speed = Math.min(faster, topSpeed);
        }
        if (this.reverse) {
          // The brake only ever stops the bike; backing up starts from rest, and gently.
          if (player.speed > 0) player.speed = Math.max(0, player.speed - p.decel * dt);
          else if (!this.forward) player.speed -= p.reverseAccel * dt;
        }
      }
      if (player.speed > p.maxSpeed) player.speed = p.maxSpeed;
      if (player.speed < -p.maxReverseSpeed) player.speed = -p.maxReverseSpeed;
    }
    const dRows = player.speed * dt;
    player.distance += dRows;

    if (p.driftFactor !== 0 && dRows !== 0) {
      player.lateralX += -dRows * bendSlopeChange * p.driftFactor;
    }

    const strafeScale = locked ? 0.5 : 1;
    const strafeDir = (this.strafeRight ? 1 : 0) + (this.strafeLeft ? -1 : 0);
    const maxStrafe =
      (player.speed !== 0 ? p.strafeSpeedFactor * Math.abs(player.speed) * rowSpacing : 0) *
      strafeScale;
    const targetLateralSpeed = strafeDir !== 0 && maxStrafe > 0 ? strafeDir * maxStrafe : 0;
    player.lateralSpeed = moveToward(
      player.lateralSpeed,
      targetLateralSpeed,
      p.strafeAccel * strafeScale * dt,
    );
    if (maxStrafe > 0) {
      player.lateralSpeed = clamp(player.lateralSpeed, -maxStrafe, maxStrafe);
    } else {
      player.lateralSpeed = 0;
    }
    const nextLateralX = player.lateralX + player.lateralSpeed * dt;
    const clampedLateralX = clamp(nextLateralX, lateralBounds.minX, lateralBounds.maxX);
    if (clampedLateralX !== nextLateralX) {
      player.lateralSpeed = 0;
    }
    player.lateralX = clampedLateralX;
  }

  private applyKey(code: string, down: boolean): void {
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.forward = down;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.reverse = down;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.strafeLeft = down;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.strafeRight = down;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.boost = down;
        break;
    }
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}
