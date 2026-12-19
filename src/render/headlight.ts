import * as THREE from 'three';

import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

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
  /** Where the beam points: metres ahead, and height above the bike. */
  aimAhead: number;
  aimHeight: number;
  tailColor: number;
  tailIntensity: number;
  tailRange: number;
}

/** @see MODE7_DEFAULTS.headlight in `src/mode7Defaults.ts` */
export const DEFAULT_HEADLIGHT: Readonly<HeadlightParams> = MODE7_DEFAULTS.headlight;

/** Push `params` onto the two spot lights for a bike at height `y`. */
export function applyHeadlight(
  head: THREE.SpotLight,
  tail: THREE.SpotLight,
  params: HeadlightParams,
  on: boolean,
  y: number,
): void {
  head.color.setHex(params.color);
  head.intensity = on ? params.intensity : 0;
  head.visible = on;
  head.distance = params.range;
  head.angle = THREE.MathUtils.degToRad(params.coneDeg);
  head.penumbra = params.penumbra;
  head.decay = params.decay;
  // Ahead of the rider, aimed down the lane, so the cone is a corridor not a puddle.
  head.position.set(0, y + params.mountHeight, -params.mountAhead);
  head.target.position.set(0, y + params.aimHeight, -params.aimAhead);

  tail.color.setHex(params.tailColor);
  tail.intensity = on ? params.tailIntensity : 0;
  tail.visible = on;
  tail.distance = params.tailRange;
  // Mostly down, biased behind the tire. A level beam faces the camera and
  // misses the frame; this still points backward and lays a wide pool on
  // the lane around the rear wheel.
  tail.position.set(0, y + 0.8, 0.08);
  tail.target.position.set(0, y - 2.8, 0.55);
}
