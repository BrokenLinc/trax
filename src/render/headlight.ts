import * as THREE from 'three';

import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * How the beam follows the road's rise and fall. The bike itself never
 * pitches, so a level beam ploughs into every uphill.
 *
 * - `level`: aimed relative to the bike's height, ignoring the road.
 * - `pitch`: the lamp tilts with the road slope under the bike, as a real
 *   bike would. Mount and aim both rotate about the contact patch.
 * - `track`: like the chase camera's `aim` mode, the beam points at the
 *   road's own height `aimAhead` metres down the track.
 */
export type HeadlightAimMode = 'level' | 'pitch' | 'track';
export const HEADLIGHT_AIM_MODES: readonly HeadlightAimMode[] = ['level', 'pitch', 'track'];

/**
 * The bike's headlight and tail light. Positions are relative to the rider
 * (who sits at the origin, forward −Z) and lifted with the bike's Y.
 */
export interface HeadlightParams {
  color: number;
  intensity: number;
  /** Metres before the beam is cut off. */
  range: number;
  /** Cone half-angle, degrees. */
  coneDeg: number;
  /** 0 is a hard-edged cone, 1 fades all the way from the axis. */
  penumbra: number;
  /** Physical falloff exponent; low keeps the far road lit. */
  decay: number;
  /** Lamp height above the bike, and how far ahead of the rider it sits. */
  mountHeight: number;
  mountAhead: number;
  /** Where the beam points: metres ahead, and height above the bike (or the road, in `track`). */
  aimAhead: number;
  aimHeight: number;
  aimMode: HeadlightAimMode;
  /** `pitch` reads the slope this far behind and ahead of the bike, so a single lattice row doesn't jerk the beam. */
  pitchSpanM: number;
  tailColor: number;
  tailIntensity: number;
  tailRange: number;
}

/** @see MODE7_DEFAULTS.headlight in `src/mode7Defaults.ts` */
export const DEFAULT_HEADLIGHT: Readonly<HeadlightParams> = MODE7_DEFAULTS.headlight;

/** Road centreline height `aheadM` metres down the track from the bike (negative is behind). */
export type RoadHeightAhead = (aheadM: number) => number;

export interface HeadlightPose {
  /** Lamp and target, relative to the rider: y up, z forward-negative. */
  mount: { y: number; z: number };
  target: { y: number; z: number };
}

/**
 * Where the lamp sits and where it points, for a bike resting at height `y`.
 * Pure, so the aim modes can be tested without a renderer.
 */
export function headlightPose(
  params: HeadlightParams,
  y: number,
  road: RoadHeightAhead,
): HeadlightPose {
  const { mountAhead, mountHeight, aimAhead, aimHeight } = params;
  if (params.aimMode === 'track') {
    return {
      mount: { y: y + mountHeight, z: -mountAhead },
      target: { y: road(aimAhead) + aimHeight, z: -aimAhead },
    };
  }
  if (params.aimMode === 'pitch') {
    const span = Math.max(0.5, params.pitchSpanM);
    const theta = Math.atan((road(span) - road(-span)) / (2 * span));
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    // Rotate (forward, up) offsets about the contact patch; nose-up for a positive slope.
    const rot = (forward: number, up: number): { y: number; z: number } => ({
      y: y + forward * sn + up * c,
      z: -(forward * c - up * sn),
    });
    return { mount: rot(mountAhead, mountHeight), target: rot(aimAhead, aimHeight) };
  }
  return {
    mount: { y: y + mountHeight, z: -mountAhead },
    target: { y: y + aimHeight, z: -aimAhead },
  };
}

/**
 * Push `params` onto the two spot lights for a bike at height `y`. Off means
 * zero intensity, never `visible = false`: the number of visible lights is
 * compiled into every lit shader, so hiding one stalls the game for a second
 * the first time it comes back.
 */
export function applyHeadlight(
  head: THREE.SpotLight,
  tail: THREE.SpotLight,
  params: HeadlightParams,
  on: boolean,
  y: number,
  road: RoadHeightAhead,
): void {
  head.color.setHex(params.color);
  head.intensity = on ? params.intensity : 0;
  head.distance = params.range;
  head.angle = THREE.MathUtils.degToRad(params.coneDeg);
  head.penumbra = params.penumbra;
  head.decay = params.decay;
  const pose = headlightPose(params, y, road);
  head.position.set(0, pose.mount.y, pose.mount.z);
  head.target.position.set(0, pose.target.y, pose.target.z);

  tail.color.setHex(params.tailColor);
  tail.intensity = on ? params.tailIntensity : 0;
  tail.distance = params.tailRange;
  // Mostly down, biased behind the tire. A level beam faces the camera and
  // misses the frame; this still points backward and lays a wide pool on
  // the lane around the rear wheel.
  tail.position.set(0, y + 0.8, 0.08);
  tail.target.position.set(0, y - 2.8, 0.55);
}
