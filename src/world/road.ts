import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * Half the paved width, centreline to the painted edge line. Everything that
 * stands beside the road is placed from this edge, so changing the default
 * road width moves the shoulder, walls, pull-offs and grass with it.
 */
export const ROAD_HALF_M = MODE7_DEFAULTS.terrain.roadColSpacing;

/** The tyre goes from all asphalt to all dirt over this much past the edge line, metres. */
const EDGE_BLEND_M = 0.4;

/** What a tyre at `localX` is on: 0 asphalt, 1 dirt. The bike never gets past the dirt. */
export function dirtUnder(localX: number): number {
  return Math.min(1, Math.max(0, (Math.abs(localX) - ROAD_HALF_M) / EDGE_BLEND_M));
}

/** What riding on dirt does besides moving the bike. */
export interface DirtParams {
  sound: boolean;
  /** 1 is the mix's own level. */
  volume: number;
  dust: boolean;
  /** Multiplier on how much dust the tyre lifts. */
  dustAmount: number;
}

/** @see MODE7_DEFAULTS.dirt in `src/mode7Defaults.ts` */
export const DEFAULT_DIRT: Readonly<DirtParams> = MODE7_DEFAULTS.dirt;
