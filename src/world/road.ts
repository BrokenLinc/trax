import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * Half the paved width, centreline to the painted edge line. Everything that
 * stands beside the road is placed from this edge, so changing the default
 * road width moves the shoulder, walls, pull-offs and grass with it.
 */
export const ROAD_HALF_M = MODE7_DEFAULTS.terrain.roadColSpacing;
