import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import type { MeshLateralBounds } from '../render/meshLattice.ts';
import type { PoiStop } from '../world/pointsOfInterest.ts';
import type { PlayerState } from './state.ts';

/**
 * The bike parking itself. Once the rider asks to stop somewhere this owns
 * speed and steering until the bike stands still: it follows the stop's own
 * lane in, on a braking curve that ends exactly at the stopping row.
 */

/**
 * Hardest the bike may brake to make a stop, rows/s². A little under the
 * rider's own brake, so a stop is still on offer late at high speed. Past
 * this the place is not offered at all, rather than slid past.
 */
export const PULL_IN_MAX_DECEL = 8;
/** How it brakes with room to spare, rows/s²: an easy roll in, far softer than the rider's brake. */
const PULL_IN_DECEL = 2.4;
/** From a slow start, ride up at no more than this, rows/s. About 27 mph. */
const APPROACH_SPEED = 3;

/** What tells the rider that the bike has taken over, and how to get it back. */
export interface PullInCueParams {
  /** The action button dips and flashes when pressed. */
  buttonPress: boolean;
  /** The marker says "Stopping" on the way in. */
  stoppingLabel: boolean;
  /** Blips for taking over and handing back. */
  sound: boolean;
  /** Black bars while the bike is not the rider's. */
  letterbox: boolean;
  /** The view turns a little toward the place. */
  cameraTurn: boolean;
  /** Dotted line along the way in. */
  paintedPath: boolean;
  /** The "Keep riding" button. */
  cancelPrompt: boolean;
  /** A ring on that button fills as the stop gets closer. */
  progressRing: boolean;
  /** The action button also cancels. */
  cancelWithAction: boolean;
  /** Pressing throttle or steering also cancels. The brake always does. */
  cancelWithRiding: boolean;
}

/** @see MODE7_DEFAULTS.pullInCues in `src/mode7Defaults.ts` */
export const DEFAULT_PULL_IN_CUES: Readonly<PullInCueParams> = MODE7_DEFAULTS.pullInCues;

export interface PullIn {
  stop: PoiStop;
  startRow: number;
  targetRow: number;
  decel: number;
  /** How far off the lane the bike was when it began, metres. Eased away. */
  startOffsetM: number;
  /** Never faster than it was already going, unless that was slower than the approach. */
  maxSpeed: number;
}

/** A way to stop from here, or null when the place is behind or too close to brake for. */
export function planPullIn(
  player: Pick<PlayerState, 'distance' | 'speed' | 'lateralX' | 'airborne'>,
  stop: PoiStop,
  /** The most the engine can manage, rows/s. */
  topSpeed = Infinity,
): PullIn | null {
  const { distance: row, speed } = player;
  if (player.airborne || speed < 0) return null;
  const targetRow = Math.max(stop.row, row + (speed * speed) / (2 * PULL_IN_MAX_DECEL));
  if (targetRow > stop.lastRow) return null;
  const rows = targetRow - row;
  return {
    stop,
    startRow: row,
    targetRow,
    decel: rows > 0 ? Math.max(PULL_IN_DECEL, (speed * speed) / (2 * rows)) : PULL_IN_DECEL,
    startOffsetM: player.lateralX - stop.laneX(row),
    maxSpeed: Math.max(speed, Math.min(APPROACH_SPEED, topSpeed)),
  };
}

/** The route at a row, metres from the centreline, before any wall narrows it. */
export function pullInX(plan: PullIn, row: number): number {
  const span = plan.targetRow - plan.startRow;
  const t = span > 0 ? Math.min(1, Math.max(0, (row - plan.startRow) / span)) : 0;
  return plan.stop.laneX(row) + plan.startOffsetM * (1 - t * t * (3 - 2 * t));
}

/**
 * Seconds until the bike stands still: the ride up to the braking point, then
 * the braking. Ignores the time to get up to speed from a slow start.
 */
export function pullInSecondsLeft(plan: PullIn, row: number): number {
  const left = Math.max(0, plan.targetRow - row);
  const brakeRows = (plan.maxSpeed * plan.maxSpeed) / (2 * plan.decel);
  const cruise = Math.max(0, left - brakeRows) / plan.maxSpeed;
  return cruise + Math.sqrt((2 * Math.min(left, brakeRows)) / plan.decel);
}

/** Advance one step. True once the bike stands at the stop. */
export function stepPullIn(
  plan: PullIn,
  player: PlayerState,
  dt: number,
  accel: number,
  bounds: MeshLateralBounds,
): boolean {
  if (dt <= 0) return false;
  const left = plan.targetRow - player.distance;
  player.speed = Math.min(
    player.speed + accel * dt,
    plan.maxSpeed,
    Math.sqrt(2 * plan.decel * Math.max(0, left)),
  );
  const step = player.speed * dt;
  const arrived = step >= left - 1e-4;
  player.distance = arrived ? plan.targetRow : player.distance + step;

  const x = pullInX(plan, player.distance);
  const nextX = Math.min(bounds.maxX, Math.max(bounds.minX, x));
  player.lateralSpeed = arrived ? 0 : (nextX - player.lateralX) / dt;
  player.lateralX = nextX;
  if (arrived) player.speed = 0;
  return arrived;
}
