import { createRng, deriveSeed } from './rng.ts';
import type { SceneryHeight } from './scenery.ts';
import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * Roadside buildings. Every building is described in road-local terms
 * (row along the road, metres out from the centreline) so the renderer can
 * map it through the bend field like any other roadside object.
 *
 * The shape is deliberately three flat parts: a front wall facing the road,
 * a gable side wall facing the player, and a two-slope roof. That keeps it
 * honest under the road skew: lines of constant row stay world-X-parallel,
 * so the side wall is a camera-facing card, and the front wall and roof
 * shear with the road the same way the asphalt does.
 */

export type BuildingDesign = 'shack';

export interface BuildingShape {
  /** Along the road, metres. */
  lengthM: number;
  /** Away from the road, metres. */
  depthM: number;
  /** Eave height above the floor. */
  wallM: number;
  /** Ridge rise above the eave. */
  ridgeM: number;
  /** Roof overhang past every wall. */
  overhangM: number;
}

export const BUILDING_SHAPES: Record<BuildingDesign, BuildingShape> = {
  shack: { lengthM: 6, depthM: 5, wallM: 2.8, ridgeM: 1.5, overhangM: 0.4 },
};

/**
 * Where things sit on the shack's road-facing wall, in metres. `along` reads
 * left to right as seen from the road, `up` from the foot of the wall sprite.
 * The art script draws the door and lamp here; the renderer hangs the lamp's
 * glow and light pool from the same numbers.
 */
export const SHACK_FACADE = {
  doorAlongM: 3.625,
  doorWidthM: 0.9375,
  doorHeightM: 2.125,
  lampAlongM: 4.875,
  lampUpM: 2.25,
} as const;

export interface BuildingInstance {
  design: BuildingDesign;
  /** Absolute row of the side wall nearest the player. The building runs forward from here. */
  row: number;
  /** −1 left of the road, +1 right. */
  side: -1 | 1;
  /** Metres from the centreline to the road-facing wall. */
  frontM: number;
}

export interface BuildingSpawnParams {
  /** One lot every this many rows; each lot holds at most one building. */
  lotRows: number;
  /**
   * Clear road between one building and the next, on either side of it, wall
   * to wall in metres. Every lot keeps this much of its far end empty, so the
   * gap holds without any lot knowing what its neighbour built. Lots grow to
   * fit it.
   */
  minGapM: number;
  /** Chance a lot holds a building, before the slope check. */
  chance: number;
  /**
   * The front wall sits in [frontMinM, frontMaxM]: past the bike's riding
   * limit (13.5 m) plus the rider's half-width and the roof overhang, so the
   * bike can't reach it. That puts the back of the shack among the trees;
   * the forest clears its lot.
   */
  frontMinM: number;
  frontMaxM: number;
  /** Skip a lot whose footprint drops more than this. */
  maxGroundSpanM: number;
  /**
   * Chance a building prefers the left of the road. A lot still takes the
   * other side when that side is clearly flatter.
   */
  leftChance: number;
  /** Positions tried per side of the road in each lot; the flattest wins. */
  candidates: number;
}

/** @see MODE7_DEFAULTS.buildings in `src/mode7Defaults.ts` */
export const DEFAULT_BUILDING_SPAWN: Readonly<BuildingSpawnParams> = MODE7_DEFAULTS.buildings;

/** One lot every this many rows by default. */
export const BUILDING_LOT_ROWS = DEFAULT_BUILDING_SPAWN.lotRows;

/**
 * Live spawn settings, shared by every consumer (building layer, forest,
 * grass, shrubs) so they always agree on where buildings stand. Changing
 * them means rebaking all of those; see `App.rebakeScenery`.
 */
let spawn: BuildingSpawnParams = { ...DEFAULT_BUILDING_SPAWN };

export function getBuildingSpawn(): BuildingSpawnParams {
  return { ...spawn };
}

export function setBuildingSpawn(params: Partial<BuildingSpawnParams>): void {
  const next = { ...spawn, ...params };
  next.minGapM = Math.max(0, next.minGapM);
  const longest = Math.max(...Object.values(BUILDING_SHAPES).map((s) => s.lengthM));
  const needed = Math.ceil((longest + next.minGapM) / MODE7_DEFAULTS.terrain.rowSpacing);
  next.lotRows = Math.max(4, needed, Math.round(next.lotRows));
  next.candidates = Math.max(1, Math.round(next.candidates));
  next.frontMaxM = Math.max(next.frontMinM, next.frontMaxM);
  spawn = next;
}

/**
 * The uphill side of a shack may sink this far into the slope, so the floor
 * can follow the door down a hill instead of hanging at the highest ground.
 * Below the front window's sill, so the window stays clear of the ground.
 */
export const BURY_MAX_M = 0.9;
/** The other side of the road has to save this much stoop to win a lot. */
const SIDE_SWITCH_PENALTY_M = 0.3;
/** How much a lot's overall slope counts against it next to the stoop height. */
const SPAN_WEIGHT = 0.25;

/** Shacks sit on low footings: the floor clears the ground at the door by this much, one step. */
export const FLOOR_LIFT_M = 0.24;

/**
 * World Y of the shack's floor: a footing above the door's ground, unless
 * the uphill side would then bury deeper than `BURY_MAX_M`, in which case
 * the floor rises and the stoop grows to meet it.
 */
export function shackFloor(g: Pick<FootprintGround, 'max' | 'door'>): number {
  return Math.max(g.door + FLOOR_LIFT_M, g.max - BURY_MAX_M);
}

/** How far the door sill stands above the ground in front of it: what the stoop has to climb. */
export function stoopRise(g: Pick<FootprintGround, 'max' | 'door'>): number {
  return shackFloor(g) - g.door;
}

/**
 * Building for one lot, or null. The lot tries `candidates` positions on
 * each side of the road and keeps the one that needs the shortest stoop,
 * preferring its rolled side unless the other is clearly flatter.
 */
export function buildingForLot(
  seed: string,
  lot: number,
  height: SceneryHeight,
  rowSpacing: number,
): BuildingInstance | null {
  const rng = createRng(deriveSeed(seed, `building:${lot}`));
  if (rng() >= spawn.chance) return null;
  const design: BuildingDesign = 'shack';
  const shape = BUILDING_SHAPES[design];
  const lengthRows = shape.lengthM / rowSpacing;
  const emptyRows = Math.max(2, spawn.minGapM / rowSpacing);
  const room = Math.max(0, spawn.lotRows - lengthRows - emptyRows);
  const preferred: -1 | 1 = rng() < spawn.leftChance ? -1 : 1;
  const frontM = spawn.frontMinM + rng() * (spawn.frontMaxM - spawn.frontMinM);
  const offset = rng();
  const n = spawn.candidates;
  let best: BuildingInstance | null = null;
  let bestScore = Infinity;
  for (const side of [preferred, -preferred as -1 | 1]) {
    for (let k = 0; k < n; k++) {
      const row = lot * spawn.lotRows + 1 + Math.floor(((k + offset) / n) * room);
      const building: BuildingInstance = { design, row, side, frontM };
      const ground = footprintGround(building, height, rowSpacing);
      const span = ground.max - ground.min;
      if (span > spawn.maxGroundSpanM) continue;
      const penalty = side === preferred ? 0 : SIDE_SWITCH_PENALTY_M;
      const score = stoopRise(ground) + SPAN_WEIGHT * span + penalty;
      if (score < bestScore) {
        best = building;
        bestScore = score;
      }
    }
  }
  return best;
}

/** Buildings whose footprint touches [rowStart, rowEnd]. */
export function buildingsInRange(
  seed: string,
  rowStart: number,
  rowEnd: number,
  height: SceneryHeight,
  rowSpacing: number,
): BuildingInstance[] {
  const lo = Math.min(rowStart, rowEnd);
  const hi = Math.max(rowStart, rowEnd);
  const out: BuildingInstance[] = [];
  const firstLot = Math.floor(lo / spawn.lotRows) - 1;
  const lastLot = Math.floor(hi / spawn.lotRows);
  for (let lot = firstLot; lot <= lastLot; lot++) {
    const b = buildingForLot(seed, lot, height, rowSpacing);
    if (!b) continue;
    const end = b.row + BUILDING_SHAPES[b.design].lengthM / rowSpacing;
    if (end >= lo && b.row <= hi) out.push(b);
  }
  return out;
}

export interface FootprintGround {
  /** Lowest and highest ground under the footprint's corners and centre. */
  min: number;
  max: number;
  /** Ground just outside the door, where the stoop's bottom step lands. */
  door: number;
  /** Lowest ground under the stoop's reach toward the road. */
  stoop: number;
}

/** The door's centre, and how far toward the road a stoop can reach. */
const DOOR_OUTSIDE_M = 0.3;
const STOOP_REACH_M = 2;

export function footprintGround(
  b: BuildingInstance,
  height: SceneryHeight,
  rowSpacing: number,
): FootprintGround {
  const shape = BUILDING_SHAPES[b.design];
  const rows = [b.row, b.row + shape.lengthM / rowSpacing];
  const xs = [b.side * b.frontM, b.side * (b.frontM + shape.depthM)];
  let min = Infinity;
  let max = -Infinity;
  const take = (row: number, x: number): void => {
    const y = height.at(row, x);
    min = Math.min(min, y);
    max = Math.max(max, y);
  };
  for (const row of rows) for (const x of xs) take(row, x);
  take(b.row + shape.lengthM / rowSpacing / 2, b.side * (b.frontM + shape.depthM / 2));
  const doorRow = frontWallRow(
    b,
    rowSpacing,
    SHACK_FACADE.doorAlongM + SHACK_FACADE.doorWidthM / 2,
  );
  const door = height.at(doorRow, b.side * (b.frontM - DOOR_OUTSIDE_M));
  const stoop = Math.min(door, height.at(doorRow, b.side * (b.frontM - STOOP_REACH_M)));
  return { min, max, door, stoop };
}

/** Forest trees keep this far from a building, so a crown doesn't swallow the gable. */
export const BUILDING_TREE_MARGIN_M = 4;

/** True when a shoulder prop or tree at (row, localX) would stand inside a building's lot. */
export function insideBuildingLot(
  buildings: readonly BuildingInstance[],
  row: number,
  localX: number,
  rowSpacing: number,
  marginM = 1.5,
): boolean {
  for (const b of buildings) {
    const shape = BUILDING_SHAPES[b.design];
    const pad = (marginM + shape.overhangM) / rowSpacing;
    const end = b.row + shape.lengthM / rowSpacing;
    if (row < b.row - pad || row > end + pad) continue;
    const out = localX * b.side;
    const near = b.frontM - shape.overhangM - marginM;
    const far = b.frontM + shape.depthM + shape.overhangM + marginM;
    if (out >= near && out <= far) return true;
  }
  return false;
}

/** The default front-wall band, exported so tests can pin it past the bike's riding limit. */
export const BUILDING_FRONT_BAND = {
  min: DEFAULT_BUILDING_SPAWN.frontMinM,
  max: DEFAULT_BUILDING_SPAWN.frontMaxM,
} as const;

/**
 * Row at a point `alongM` metres along the front wall, read left to right
 * from the road. Right-side buildings read from the far end, so they mirror.
 */
export function frontWallRow(b: BuildingInstance, rowSpacing: number, alongM: number): number {
  const length = BUILDING_SHAPES[b.design].lengthM;
  const t = b.side > 0 ? 1 - alongM / length : alongM / length;
  return b.row + (t * length) / rowSpacing;
}
