import { BUILDING_SHAPES, type BuildingInstance } from './buildings.ts';
import { createRng, deriveSeed } from './rng.ts';
import { ROAD_HALF_M } from './road.ts';

/**
 * The worn dirt lane beside a building: vehicles leave the road behind it,
 * curve in to a pad at its front, and swing back out to the road ahead.
 * All in road-local terms, like the building, so it follows the road skew.
 */
export interface PullOff {
  side: -1 | 1;
  /** Rows the lane covers, taper to taper. */
  rowStart: number;
  rowEnd: number;
  /** Rows where the lane runs flat along the building's front. */
  padRowStart: number;
  padRowEnd: number;
  /**
   * Lane centre at both ends, metres from the centreline. The whole lane lies
   * under the asphalt there, so it slides out from the road edge as a sliver
   * rather than starting full width.
   */
  roadM: number;
  /** Lane centre along the building, metres from the centreline. */
  padM: number;
  /** The building's road-facing wall, metres from the centreline. */
  frontM: number;
}

/** The asphalt ends here; the lane starts just past it. */
export const PULL_OFF_ROAD_EDGE_M = ROAD_HALF_M + 0.2;
/** Half the worn lane's width. */
export const PULL_OFF_LANE_HALF_M = 1.8;
/** Distance between the two tyre ruts. */
export const PULL_OFF_GAUGE_M = 1.6;
/** Long enough to roll in at road speed: 44 to 64 m each way. */
const TAPER_ROWS = { min: 11, max: 16 };

export function pullOffFor(b: BuildingInstance, rowSpacing: number): PullOff {
  const rng = createRng(deriveSeed(`${b.design}:${b.row}:${b.side}`, 'pull-off'));
  const shape = BUILDING_SHAPES[b.design];
  const entry = TAPER_ROWS.min + rng() * (TAPER_ROWS.max - TAPER_ROWS.min);
  const exit = TAPER_ROWS.min + rng() * (TAPER_ROWS.max - TAPER_ROWS.min);
  const margin = 1 / rowSpacing;
  const padRowStart = b.row - margin;
  const padRowEnd = b.row + shape.lengthM / rowSpacing + margin;
  return {
    side: b.side,
    rowStart: padRowStart - entry,
    rowEnd: padRowEnd + exit,
    padRowStart,
    padRowEnd,
    roadM: PULL_OFF_ROAD_EDGE_M - PULL_OFF_LANE_HALF_M,
    padM: b.frontM - shape.yardM - 2.4 - rng() * 0.8,
    frontM: b.frontM,
  };
}

/** How far off the road the lane is at a row: 0 at either end, 1 along the pad. */
function laneOut(p: PullOff, row: number): number {
  if (row <= p.rowStart || row >= p.rowEnd) return 0;
  if (row < p.padRowStart) return ease((row - p.rowStart) / (p.padRowStart - p.rowStart));
  if (row > p.padRowEnd) return ease((p.rowEnd - row) / (p.rowEnd - p.padRowEnd));
  return 1;
}

/** Lane centre at a row, metres from the centreline (unsigned). Smooth in and out. */
export function pullOffCentre(p: PullOff, row: number): number {
  return p.roadM + (p.padM - p.roadM) * laneOut(p, row);
}

/** A visitor parks this far short of the building, so its near side is in view. */
export const PARK_SHORT_M = 1.5;
/** And this much nearer to it than the middle of the lane. */
export const PARK_IN_M = 1;

/** How much nearer the building than the lane a visitor rides at a row, metres. */
export function parkingShift(p: PullOff, row: number): number {
  return PARK_IN_M * laneOut(p, row);
}

/**
 * Worn ground at (row, |x| from the centreline): the lane, plus the pad
 * that runs from the lane up to the building's front wall.
 */
export function insidePullOff(p: PullOff, row: number, absX: number, marginM = 0): boolean {
  if (row < p.rowStart || row > p.rowEnd) return false;
  if (absX < PULL_OFF_ROAD_EDGE_M) return false;
  if (Math.abs(absX - pullOffCentre(p, row)) <= PULL_OFF_LANE_HALF_M + marginM) return true;
  return row >= p.padRowStart && row <= p.padRowEnd && absX >= p.padM && absX <= p.frontM + marginM;
}

/** Mown grass runs this far around a building's walls. */
const YARD_M = 5;
/** Then grows back to full height over this distance. */
const YARD_FADE_M = 4;
/** Mown tufts keep this share of their height. */
export const MOWN_GRASS_SCALE = 0.35;

/**
 * Height multiplier for a grass tuft: 0 on the lane, the pad, and under the
 * roof; mown near the walls; full height out in the field.
 */
export function grassScaleNear(
  buildings: readonly BuildingInstance[],
  row: number,
  localX: number,
  rowSpacing: number,
): number {
  let scale = 1;
  for (const b of buildings) {
    if (Math.sign(localX) !== b.side) continue;
    if (row < b.row - PULL_OFF_REACH_ROWS) continue;
    if (row > b.row + BUILDING_SHAPES[b.design].lengthM / rowSpacing + PULL_OFF_REACH_ROWS)
      continue;
    const absX = Math.abs(localX);
    if (insidePullOff(pullOffFor(b, rowSpacing), row, absX, 0.4)) return 0;
    const shape = BUILDING_SHAPES[b.design];
    const alongM = Math.max(
      0,
      (b.row - row) * rowSpacing,
      (row - b.row) * rowSpacing - shape.lengthM,
    );
    const acrossM = Math.max(0, b.frontM - absX, absX - (b.frontM + shape.depthM));
    const d = Math.hypot(alongM, acrossM);
    // Under the roof: hidden by the walls anyway, and it would poke through the floorless shack.
    if (d === 0) return 0;
    let s = 1;
    if (d < YARD_M) s = MOWN_GRASS_SCALE;
    else if (d < YARD_M + YARD_FADE_M) {
      s = MOWN_GRASS_SCALE + (1 - MOWN_GRASS_SCALE) * ((d - YARD_M) / YARD_FADE_M);
    }
    scale = Math.min(scale, s);
  }
  return scale;
}

/** Rows a building's pull-off can reach past its footprint; pad range queries by this. */
export const PULL_OFF_REACH_ROWS = TAPER_ROWS.max + 1;

function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}
