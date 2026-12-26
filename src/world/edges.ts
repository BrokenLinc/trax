import { PULL_OFF_REACH_ROWS, pullOffFor } from './pullOff.ts';
import type { BuildingInstance } from './buildings.ts';
import type { RegionField, RegionKind } from './region.ts';
import type { SceneryHeight } from './scenery.ts';
import { ROAD_HALF_M } from './road.ts';

/**
 * A continuous structure along the road edge on the side that falls away:
 * a galvanised guardrail in the mountains, a dry-stone wall on the coast.
 */
export type EdgeKind = 'rail' | 'wall';

export const EDGE_KINDS: readonly EdgeKind[] = ['rail', 'wall'];

/** Road-local distance of the structure's road face, metres. */
export const EDGE_X_M = ROAD_HALF_M + 2;

/** The rider stops this far short of the structure. */
export const EDGE_RIDE_GAP_M = 0.9;

/** Height of the visible face, metres. */
export const EDGE_HEIGHT_M: Record<EdgeKind, number> = { rail: 0.8, wall: 0.95 };

/** The structure only goes up where the ground at `FAR` sits this far below the ground at `NEAR`. */
const DROP_TRIGGER_M = 6;
const DROP_NEAR_M = ROAD_HALF_M + 6;
const DROP_FAR_M = ROAD_HALF_M + 26;

/** Rows either side that vote on whether a row has a structure. Smooths out one-row flickers. */
const VOTE_ROWS = 4;

/** `edgeRows` needs every building this many rows past its own range: their lanes open gaps in it. */
export const EDGE_LOT_REACH_ROWS = PULL_OFF_REACH_ROWS + 1;

/** Which structure a region builds. Forest has nurse logs instead (scenery cards). */
const EDGE_FOR_REGION: Record<RegionKind, EdgeKind | null> = {
  forest: null,
  coast: 'wall',
  alpine: 'rail',
};

export interface EdgeRows {
  /** First row covered; index i is row `rowStart + i`. */
  rowStart: number;
  /** Structure on the left (−X) side per row, or null. */
  left: (EdgeKind | null)[];
  /** Same for the right (+X) side. */
  right: (EdgeKind | null)[];
}

/**
 * Structures for every whole row in `[rowStart, rowEnd]`. A pure function
 * of the inputs per row: chunks that overlap agree on their shared rows.
 */
export function edgeRows(opts: {
  region: RegionField;
  height: SceneryHeight;
  buildings: readonly BuildingInstance[];
  rowStart: number;
  rowEnd: number;
  rowSpacing: number;
}): EdgeRows {
  const a = Math.floor(opts.rowStart);
  const b = Math.floor(opts.rowEnd);
  const out: EdgeRows = { rowStart: a, left: [], right: [] };
  for (const side of [-1, 1] as const) {
    const drops: boolean[] = [];
    for (let r = a - VOTE_ROWS; r <= b + VOTE_ROWS; r++) {
      const near = opts.height.at(r, side * DROP_NEAR_M);
      const far = opts.height.at(r, side * DROP_FAR_M);
      drops.push(near - far > DROP_TRIGGER_M);
    }
    const gaps = opts.buildings
      .filter((bd) => bd.side === side)
      .map((bd) => pullOffFor(bd, opts.rowSpacing));
    const list = side < 0 ? out.left : out.right;
    for (let r = a; r <= b; r++) {
      let votes = 0;
      for (let k = -VOTE_ROWS; k <= VOTE_ROWS; k++) {
        if (drops[r - a + VOTE_ROWS + k]) votes++;
      }
      const kind = EDGE_FOR_REGION[opts.region.dominant(r)];
      const blocked = gaps.some((p) => r >= p.rowStart - 1 && r <= p.rowEnd + 1);
      list.push(votes > VOTE_ROWS && kind && !blocked ? kind : null);
    }
  }
  return out;
}

/**
 * Rows over which the riding limit closes in ahead of a structure, and opens
 * again behind it. Shorter than a pull-off's exit lane, which brings the bike
 * most of the way back by itself.
 */
export const EDGE_GUIDE_ROWS = 9;

/**
 * Riding limits at a fractional `row`. Beside a structure the bike stops short
 * of it; coming up to one, the limit eases in from `open`, so riding out of a
 * pull-off steers the bike back onto the road before the wall resumes.
 * `edges` should cover `EDGE_GUIDE_ROWS` + 1 rows either side of `row`.
 */
export function edgeRideLimits(
  edges: EdgeRows,
  row: number,
  open: { minX: number; maxX: number },
): { minX: number; maxX: number } {
  const limit = EDGE_X_M - EDGE_RIDE_GAP_M;
  const reach = (list: (EdgeKind | null)[], openM: number): number => {
    let nearest = EDGE_GUIDE_ROWS;
    for (let i = 0; i < list.length; i++) {
      // A structure row also closes the row step on each side of it.
      if (list[i]) nearest = Math.min(nearest, Math.abs(row - (edges.rowStart + i)) - 1);
    }
    const t = Math.max(0, nearest) / EDGE_GUIDE_ROWS;
    return limit + Math.max(0, openM - limit) * t * t * (3 - 2 * t);
  };
  return { minX: -reach(edges.left, -open.minX), maxX: reach(edges.right, open.maxX) };
}
