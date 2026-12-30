import { getBuildingSpawn } from './buildings.ts';
import { ROAD_HALF_M } from './road.ts';
import { createRng, deriveSeed } from './rng.ts';

/** What may be lying there, and how likely next to the others. An antler was only shed. */
const LYING = [
  ['squirrel', 6],
  ['raccoon', 5],
  ['rattlesnake', 3],
  ['skunk', 3],
  ['porcupine', 3],
  ['antler', 2],
] as const;
export type RoadkillKind = (typeof LYING)[number][0];

export interface RoadkillInstance {
  id: string;
  kind: RoadkillKind;
  row: number;
  side: -1 | 1;
}

/** Share of the stretches between buildings with something on them. */
const CHANCE = 0.45;
/** How far it may lie from the middle of the stretch, as a share of it. */
const SPREAD = 0.1;
/** Shorter than this, and a building's lane could run over the spot. */
const LEAST_ROWS = 40;
/** On the gravel, short of any wall or rail. */
export const ROADKILL_X_M = ROAD_HALF_M + 0.95;

/**
 * What lies by the road after one lot's building, or null. Every lot keeps its
 * far end empty, so the middle of that is well away from anywhere else to stop.
 */
export function roadkillForLot(
  seed: string,
  lot: number,
  rowSpacing: number,
): RoadkillInstance | null {
  const { lotRows, minGapM } = getBuildingSpawn();
  const empty = minGapM / rowSpacing;
  const rng = createRng(deriveSeed(seed, `roadkill:${lot}`));
  if (empty < LEAST_ROWS || rng() >= CHANCE) return null;
  const side = rng() < 0.5 ? -1 : 1;
  const row = Math.round((lot + 1) * lotRows - empty * (0.5 + (rng() * 2 - 1) * SPREAD));
  let pick = rng() * LYING.reduce((sum, [, weight]) => sum + weight, 0);
  const [kind] = LYING.find(([, weight]) => (pick -= weight) < 0) ?? LYING[0];
  return { id: `roadkill:${row}`, kind, row, side };
}

export function roadkillInRange(
  seed: string,
  rowStart: number,
  rowEnd: number,
  rowSpacing: number,
): RoadkillInstance[] {
  const { lotRows } = getBuildingSpawn();
  const out: RoadkillInstance[] = [];
  for (let lot = Math.floor(rowStart / lotRows); lot <= Math.floor(rowEnd / lotRows); lot++) {
    const found = roadkillForLot(seed, lot, rowSpacing);
    if (found && found.row >= rowStart && found.row <= rowEnd) out.push(found);
  }
  return out;
}
