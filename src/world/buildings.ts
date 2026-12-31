import { createRng, deriveSeed } from './rng.ts';
import type { SceneryHeight } from './scenery.ts';
import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import type { PoiKind } from './pointsOfInterest.ts';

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

export const BUILDING_DESIGNS = [
  'shack',
  'diner',
  'bait',
  'produce',
  'garage',
  'junk',
  'taxidermy',
  'ruin',
  'rustedCar',
  'burntCar',
] as const;
export type BuildingDesign = (typeof BUILDING_DESIGNS)[number];

export type WreckDesign = Extract<BuildingDesign, 'rustedCar' | 'burntCar'>;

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
  /** Extra room between the lane and the front wall, for pumps, stands and awnings. */
  yardM: number;
}

export const BUILDING_SHAPES: Record<BuildingDesign, BuildingShape> = {
  shack: { lengthM: 6, depthM: 5, wallM: 2.8, ridgeM: 1.5, overhangM: 0.4, yardM: 0 },
  diner: { lengthM: 10, depthM: 5.5, wallM: 3.1, ridgeM: 1.1, overhangM: 0.4, yardM: 0.9 },
  bait: { lengthM: 6.5, depthM: 5, wallM: 2.8, ridgeM: 1.9, overhangM: 0.4, yardM: 0.9 },
  produce: { lengthM: 7, depthM: 4.5, wallM: 2.7, ridgeM: 1.3, overhangM: 0.4, yardM: 1.4 },
  garage: { lengthM: 9, depthM: 6.5, wallM: 3.5, ridgeM: 1.3, overhangM: 0.3, yardM: 3 },
  junk: { lengthM: 8, depthM: 5.5, wallM: 3, ridgeM: 1.5, overhangM: 0.4, yardM: 1.4 },
  taxidermy: { lengthM: 7.5, depthM: 5, wallM: 2.9, ridgeM: 1.8, overhangM: 0.4, yardM: 0.9 },
  // Fallen in on itself: low walls and a sagging roof.
  ruin: { lengthM: 6.5, depthM: 5, wallM: 2.6, ridgeM: 1.3, overhangM: 0.4, yardM: 0 },
  // Sedans: the flank stands in for the wall and the cabin for the roof.
  rustedCar: { lengthM: 4.6, depthM: 1.8, wallM: 0.92, ridgeM: 0.52, overhangM: 0, yardM: 0 },
  burntCar: { lengthM: 4.6, depthM: 1.8, wallM: 0.92, ridgeM: 0.52, overhangM: 0, yardM: 0 },
};

/** `bay` is a roll-up door, `counter` an open serving hatch. */
export type OpeningKind = 'window' | 'bay' | 'counter';

export interface Opening {
  kind: OpeningKind;
  alongM: number;
  upM: number;
  widthM: number;
  heightM: number;
}

/**
 * Where things sit on a road-facing wall, in metres. `along` reads left to
 * right as seen from the road, `up` from the foot of the wall. The painter
 * draws the door and lamp here; the renderer hangs the stoop, the lamp's glow
 * and the light pool from the same numbers.
 */
export interface Facade {
  doorAlongM: number;
  doorWidthM: number;
  doorHeightM: number;
  lampAlongM: number;
  lampUpM: number;
  openings: readonly Opening[];
}

const opening = (
  kind: OpeningKind,
  alongM: number,
  upM: number,
  widthM: number,
  heightM: number,
): Opening => ({ kind, alongM, upM, widthM, heightM });

/** A car has a door to walk up to and nothing else a house front has. */
const CAR_DOOR: Facade = {
  doorAlongM: 1.8,
  doorWidthM: 1,
  doorHeightM: 0.9,
  lampAlongM: 2.3,
  lampUpM: 0.9,
  openings: [],
};

export const FACADES: Record<BuildingDesign, Facade> = {
  shack: {
    doorAlongM: 3.625,
    doorWidthM: 0.9375,
    doorHeightM: 2.125,
    lampAlongM: 4.875,
    lampUpM: 2.25,
    openings: [opening('window', 1, 1.2, 1, 0.8)],
  },
  diner: {
    doorAlongM: 4.5,
    doorWidthM: 1.0625,
    doorHeightM: 2.15,
    lampAlongM: 5.95,
    lampUpM: 2.4,
    openings: [
      opening('window', 0.6, 1, 1.5, 1.1),
      opening('window', 2.5, 1, 1.5, 1.1),
      opening('window', 6.4, 1, 1.4, 1.1),
      opening('window', 8.2, 1, 1.4, 1.1),
    ],
  },
  bait: {
    doorAlongM: 4,
    doorWidthM: 0.9375,
    doorHeightM: 2.1,
    lampAlongM: 5.3,
    lampUpM: 2.25,
    openings: [opening('window', 0.9, 1.05, 1.7, 0.95)],
  },
  produce: {
    doorAlongM: 5.75,
    doorWidthM: 0.9375,
    doorHeightM: 2.05,
    lampAlongM: 5.3,
    lampUpM: 2.15,
    openings: [opening('counter', 0.7, 0.95, 4.2, 1.15)],
  },
  garage: {
    doorAlongM: 7.2,
    doorWidthM: 0.9375,
    doorHeightM: 2.1,
    lampAlongM: 8.5,
    lampUpM: 2.4,
    openings: [opening('bay', 0.5, 0, 2.8, 2.7), opening('bay', 3.8, 0, 2.8, 2.7)],
  },
  junk: {
    doorAlongM: 3.1,
    doorWidthM: 0.9375,
    doorHeightM: 2.1,
    lampAlongM: 4.5,
    lampUpM: 2.35,
    openings: [opening('window', 0.8, 1.1, 1.4, 0.9), opening('bay', 5, 0, 2.4, 2.4)],
  },
  taxidermy: {
    doorAlongM: 3.3,
    doorWidthM: 0.9375,
    doorHeightM: 2.1,
    lampAlongM: 4.7,
    lampUpM: 2.3,
    openings: [opening('window', 0.8, 1.05, 1.6, 1), opening('window', 5.2, 1.05, 1.6, 1)],
  },
  ruin: {
    doorAlongM: 2.75,
    doorWidthM: 0.9375,
    doorHeightM: 2.05,
    // Nothing hangs there any more; see `isAbandoned`.
    lampAlongM: 4,
    lampUpM: 2.2,
    openings: [opening('window', 0.8, 1.05, 1.1, 0.8), opening('window', 4.5, 1.05, 1.2, 0.8)],
  },
  rustedCar: CAR_DOOR,
  burntCar: CAR_DOOR,
};

/** Places with a pump out front that works. */
export function hasPumps(design: PoiKind): boolean {
  return design === 'garage';
}

/** Places with a hose round the side, for whoever has bought something. */
export function hasHose(design: PoiKind): boolean {
  return design === 'produce' || design === 'bait';
}

/** Places with nobody left in them: no light, no sign, and things to be found. */
export function isAbandoned(design: PoiKind): boolean {
  return design === 'ruin' || isWreck(design);
}

/** Broken down cars, which are not built like the rest. */
export function isWreck(design: PoiKind): design is WreckDesign {
  return design === 'rustedCar' || design === 'burntCar';
}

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
  /** Build only this kind of place, or `mix` for a turn of each. */
  design: BuildingDesign | 'mix';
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
 * The uphill side of a building may sink this far into the slope, so the floor
 * can follow the door down a hill instead of hanging at the highest ground.
 * Below the front window's sill, so the window stays clear of the ground.
 */
export const BURY_MAX_M = 0.9;
/** The other side of the road has to save this much stoop to win a lot. */
const SIDE_SWITCH_PENALTY_M = 0.3;
/** How much a lot's overall slope counts against it next to the stoop height. */
const SPAN_WEIGHT = 0.25;
/** A car has no floor to level it: it tips with the slope, so the slope counts in full. */
const WRECK_SPAN_WEIGHT = 1;

/** Buildings sit on low footings: the floor clears the ground at the door by this much, one step. */
export const FLOOR_LIFT_M = 0.24;

/**
 * World Y of a building's floor: a footing above the door's ground, unless
 * the uphill side would then bury deeper than `BURY_MAX_M`, in which case
 * the floor rises and the stoop grows to meet it.
 */
export function buildingFloor(g: Pick<FootprintGround, 'max' | 'door'>): number {
  return Math.max(g.door + FLOOR_LIFT_M, g.max - BURY_MAX_M);
}

/** How far the door sill stands above the ground in front of it: what the stoop has to climb. */
export function stoopRise(g: Pick<FootprintGround, 'max' | 'door'>): number {
  return buildingFloor(g) - g.door;
}

/** Every kind of place once, in an order of its own for each run of lots. */
function shuffledDesigns(seed: string, block: number): BuildingDesign[] {
  const rng = createRng(deriveSeed(seed, `designs:${block}`));
  const out: BuildingDesign[] = [...BUILDING_DESIGNS];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const [a, b] = [out[i], out[j]];
    if (a && b) [out[i], out[j]] = [b, a];
  }
  return out;
}

/**
 * The kind of place a lot asks for. Kinds take turns, so each comes up once
 * in every run of lots and never twice in a row.
 */
export function designForLot(seed: string, lot: number): BuildingDesign {
  if (spawn.design !== 'mix') return spawn.design;
  const n = BUILDING_DESIGNS.length;
  const block = Math.floor(lot / n);
  const order = shuffledDesigns(seed, block);
  // Only the first two swap, so the previous run's last kind is always its shuffled one.
  const clash = order[0] === shuffledDesigns(seed, block - 1)[n - 1];
  const i = lot - block * n;
  return order[clash && i < 2 ? 1 - i : i] ?? 'shack';
}

/**
 * Building for one lot, or null. A place too big for the ground gives way to
 * a shack, which fits almost anywhere.
 */
export function buildingForLot(
  seed: string,
  lot: number,
  height: SceneryHeight,
  rowSpacing: number,
): BuildingInstance | null {
  const design = designForLot(seed, lot);
  const wanted = siteForLot(seed, lot, design, height, rowSpacing);
  if (wanted || design === 'shack' || spawn.design !== 'mix') return wanted;
  return siteForLot(seed, lot, 'shack', height, rowSpacing);
}

/**
 * The lot tries `candidates` positions on each side of the road and keeps
 * the one that needs the shortest stoop, preferring its rolled side unless
 * the other is clearly flatter.
 */
function siteForLot(
  seed: string,
  lot: number,
  design: BuildingDesign,
  height: SceneryHeight,
  rowSpacing: number,
): BuildingInstance | null {
  const rng = createRng(deriveSeed(seed, `building:${lot}`));
  if (rng() >= spawn.chance) return null;
  const shape = BUILDING_SHAPES[design];
  const lengthRows = shape.lengthM / rowSpacing;
  const emptyRows = Math.max(2, spawn.minGapM / rowSpacing);
  const room = Math.max(0, spawn.lotRows - lengthRows - emptyRows);
  const preferred: -1 | 1 = rng() < spawn.leftChance ? -1 : 1;
  const frontM = spawn.frontMinM + rng() * (spawn.frontMaxM - spawn.frontMinM) + shape.yardM;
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
      const score =
        stoopRise(ground) + (isWreck(design) ? WRECK_SPAN_WEIGHT : SPAN_WEIGHT) * span + penalty;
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

/** The nearest of a kind past a row, or null when there is none within `rows` of it. */
export function nextBuilding(
  design: BuildingDesign,
  seed: string,
  past: number,
  rows: number,
  height: SceneryHeight,
  rowSpacing: number,
): BuildingInstance | null {
  for (let from = past; from < past + rows; from += spawn.lotRows) {
    const found = buildingsInRange(seed, from, from + spawn.lotRows, height, rowSpacing).find(
      (b) => b.design === design && b.row > past,
    );
    if (found) return found;
  }
  return null;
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
  const facade = FACADES[b.design];
  const doorRow = frontWallRow(b, rowSpacing, facade.doorAlongM + facade.doorWidthM / 2);
  const door = height.at(doorRow, b.side * (b.frontM - DOOR_OUTSIDE_M));
  const stoop = Math.min(door, height.at(doorRow, b.side * (b.frontM - STOOP_REACH_M)));
  return { min, max, door, stoop };
}

/** Forest trees keep this far from a building, so a crown doesn't swallow the gable. */
export const BUILDING_TREE_MARGIN_M = 4;
/** On the rider's side they keep further back, or one crown hides the sign and the whole gable. */
export const BUILDING_TREE_APPROACH_M = 18;
/** Shrubs and rocks keep clear of the decor around a building. */
export const BUILDING_SHRUB_MARGIN_M = 4;

/**
 * True when a shoulder prop or tree at (row, localX) would stand inside a
 * building's lot. `approachM` is the margin on the side the rider comes from.
 */
export function insideBuildingLot(
  buildings: readonly BuildingInstance[],
  row: number,
  localX: number,
  rowSpacing: number,
  marginM = 1.5,
  approachM = marginM,
): boolean {
  for (const b of buildings) {
    const shape = BUILDING_SHAPES[b.design];
    const pad = (marginM + shape.overhangM) / rowSpacing;
    const end = b.row + shape.lengthM / rowSpacing;
    const before = (approachM + shape.overhangM) / rowSpacing;
    if (row < b.row - before || row > end + pad) continue;
    const out = localX * b.side;
    const near = b.frontM - shape.overhangM - marginM;
    const far = b.frontM + shape.depthM + shape.overhangM + marginM;
    if (out >= near && out <= far) return true;
  }
  return false;
}

/** The default front-wall band for a place with no yard, exported so tests can pin it past the bike's riding limit. */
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
