import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * Somewhere worth marking on screen. Road-local like everything else beside
 * the road, and deliberately free of what the place is, so anything that can
 * name a spot can be marked.
 */
export interface PointOfInterest {
  /** Stable while the place exists; the overlay keys its marker on this. */
  id: string;
  /** Absolute row, may be fractional. */
  row: number;
  /** Metres from the centreline, right positive. */
  localX: number;
  /** World Y the marker sits at. */
  y: number;
}

export interface PoiParams {
  enabled: boolean;
  /** A dot marks the place from this far away, metres. */
  dotRangeM: number;
  /** The distance joins the dot from this far away, metres. Never without the dot. */
  distanceRangeM: number;
}

/** @see MODE7_DEFAULTS.poi in `src/mode7Defaults.ts` */
export const DEFAULT_POI: Readonly<PoiParams> = MODE7_DEFAULTS.poi;

export type PoiStage = 'hidden' | 'dot' | 'distance';

/**
 * Metres from the rider to the place, measured in road space: along the road
 * and across it. World-space X is sheared by the bends, so a straight line
 * there would change with the curve rather than with how far there is to ride.
 */
export function poiDistanceM(
  poi: Pick<PointOfInterest, 'row' | 'localX'>,
  playerRow: number,
  playerX: number,
  rowSpacing: number,
): number {
  return Math.hypot((poi.row - playerRow) * rowSpacing, poi.localX - playerX);
}

export function poiStage(distanceM: number, params: PoiParams): PoiStage {
  if (!params.enabled || distanceM > params.dotRangeM) return 'hidden';
  return distanceM <= params.distanceRangeM ? 'distance' : 'dot';
}
