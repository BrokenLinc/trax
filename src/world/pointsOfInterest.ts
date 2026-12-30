import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import type { BuildingDesign } from './buildings.ts';

/** Decides what happens on arrival, not how the place is marked. */
export type PoiKind = BuildingDesign | 'roadkill';

/** Where the bike pulls in, in road-local terms. */
export interface PoiStop {
  /** The row to stop at. */
  row: number;
  /** Still counts as stopping there up to this row, for a rider who asks late. */
  lastRow: number;
  /** Middle of the way in at a row, metres from the centreline, right positive. */
  laneX: (row: number) => number;
  /** Which side of the road it is on: -1 left, 1 right. */
  side: -1 | 1;
  /** Metres past the usual riding limit that the way in may go at a row. */
  extraRoomM: (row: number) => number;
}

/**
 * Somewhere worth marking on screen. Road-local like everything else beside
 * the road, so anything that can name a spot can be marked.
 */
export interface PointOfInterest {
  /** Stable while the place exists; the overlay keys its marker on this. */
  id: string;
  kind: PoiKind;
  /** What the sign says, in capitals. */
  name: string;
  /** Absolute row, may be fractional. */
  row: number;
  /** Metres from the centreline, right positive. */
  localX: number;
  /** World Y the marker sits at. */
  y: number;
  /** Left out for a place that can be seen but not visited. */
  stop?: PoiStop;
}

export interface PoiParams {
  enabled: boolean;
  /** A dot marks the place from this far away, metres. */
  dotRangeM: number;
  /** The distance joins the dot from this far away, metres. Never without the dot. */
  distanceRangeM: number;
  /** The action button joins them from this far away, metres. Never without the distance. */
  actionRangeM: number;
}

/** @see MODE7_DEFAULTS.poi in `src/mode7Defaults.ts` */
export const DEFAULT_POI: Readonly<PoiParams> = MODE7_DEFAULTS.poi;

export type PoiStage = 'hidden' | 'dot' | 'distance' | 'action';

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

/**
 * `canStop`: the rider could pull in there from where they are now. The button
 * for that has only its own range: the switch and the others are about the
 * dot and the distance.
 */
export function poiStage(distanceM: number, params: PoiParams, canStop = false): PoiStage {
  if (canStop && distanceM <= params.actionRangeM) return 'action';
  if (!params.enabled || distanceM > params.dotRangeM) return 'hidden';
  if (distanceM > params.distanceRangeM) return 'dot';
  return 'distance';
}
