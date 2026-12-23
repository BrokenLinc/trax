import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/** Where the water stands and what grows beside it. Heights share the terrain's Y. */
export interface WaterParams {
  /**
   * Water level, metres. The road's lowest dip is `amplitude * (1 - roadDatumPull)`
   * below zero, about −19.8 with the default depth map; higher than that floods it.
   */
  y: number;
  /** Trees need ground at least this far above the water. */
  treeClearM: number;
}

/** @see MODE7_DEFAULTS.water in `src/mode7Defaults.ts` */
export const DEFAULT_WATER_PARAMS: Readonly<WaterParams> = MODE7_DEFAULTS.water;

/** Reeds stand in shallows down to this depth, metres. */
export const REED_DEPTH_M = 0.7;

/** Reeds climb the bank to this height above the water, metres. */
export const REED_BANK_M = 1.4;

let water: WaterParams = { ...DEFAULT_WATER_PARAMS };

export function getWaterline(): WaterParams {
  return { ...water };
}

/** Planting reads this as chunks bake, so rebake the scenery after a change. */
export function setWaterline(params: Partial<WaterParams>): void {
  water = { ...water, ...params };
}

/** What the wetness of the ground lets grow there. */
export type Wetness = 'dry' | 'shore' | 'deep';

export function wetnessAt(groundY: number): Wetness {
  if (groundY < water.y - REED_DEPTH_M) return 'deep';
  return groundY < water.y + REED_BANK_M ? 'shore' : 'dry';
}

export function treesGrowAt(groundY: number): boolean {
  return groundY >= water.y + water.treeClearM;
}
