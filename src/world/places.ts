import {
  BUILDING_SHAPES,
  FACADES,
  isWreck,
  type BuildingDesign,
  type BuildingInstance,
} from './buildings.ts';
import { DECOR, type DecorKind } from './decor.ts';
import { createRng, deriveSeed, type Rng } from './rng.ts';

/**
 * What makes one building differ from the next of its kind: its name,
 * materials, colours, wear and the things standing around it. All of it
 * follows from where the building stands, so it is the same on every visit.
 */

export type Rgb = readonly [number, number, number];

/** What a wall is built of. */
export type WallKind = 'boards' | 'clapboard' | 'tin' | 'block' | 'shingle';
export type RoofKind = 'tin' | 'shingle' | 'tar';

export interface DecorPlacement {
  kind: DecorKind;
  /** Metres along the road from the near gable; negative is on the rider's side of it. */
  alongM: number;
  /** Metres from the centreline to the middle of the piece, unsigned. */
  outM: number;
  mirrored: boolean;
}

export interface PlaceStyle {
  /** Painted on the gable, and the title of the window on arrival. */
  name: string;
  /** Big letters on the roof, or null for none. */
  roofSign: string | null;
  wall: WallKind;
  wallColor: Rgb;
  trimColor: Rgb;
  doorColor: Rgb;
  signColor: Rgb;
  letterColor: Rgb;
  roof: RoofKind;
  roofColor: Rgb;
  /** 0 freshly painted, 1 mostly bare. */
  wear: number;
  /** Mismatched repairs nailed over each wall. */
  patches: number;
  /** Front windows covered with planks, by index into the facade's openings. */
  boarded: readonly number[];
  /** How far a front awning reaches toward the road, metres; 0 for none. */
  awningM: number;
  decor: readonly DecorPlacement[];
  /** Salt for the painters' noise. */
  salt: number;
}

interface Palette {
  wall: Rgb;
  trim: Rgb;
  door: Rgb;
}

interface PlaceKit {
  walls: readonly WallKind[];
  palettes: readonly Palette[];
  roofs: readonly RoofKind[];
  names: readonly [first: readonly string[], second: readonly string[]];
  roofSigns: readonly string[];
  roofSignChance: number;
  wear: readonly [number, number];
  patches: number;
  boardedChance: number;
  awningChance: number;
  /** Stands by the gable, which faces the rider: the best seat in the house. */
  gable: readonly DecorKind[];
  /** Stands along the front wall, clear of the door. */
  front: readonly DecorKind[];
}

const CREAM: Rgb = [214, 202, 170];
const WHITE: Rgb = [206, 204, 192];
const RED: Rgb = [156, 58, 44];
const BARN: Rgb = [128, 50, 40];
const TEAL: Rgb = [78, 134, 128];
const SEA: Rgb = [92, 128, 146];
const NAVY: Rgb = [54, 74, 100];
const MUSTARD: Rgb = [190, 148, 68];
const SAGE: Rgb = [128, 144, 104];
const GREEN: Rgb = [68, 98, 70];
const PINK: Rgb = [194, 134, 118];
const BROWN: Rgb = [104, 76, 54];
const DARK: Rgb = [62, 50, 42];
const WOOD: Rgb = [128, 112, 92];
const GREY: Rgb = [132, 132, 126];
const OCHRE: Rgb = [172, 124, 74];

/** What wrecks share. Their paint is `wall`; the rest of a house's kit goes unused. */
const WRECK = {
  walls: ['tin'],
  roofs: ['tin'],
  roofSigns: [],
  roofSignChance: 0,
  patches: 0,
  boardedChance: 0,
  awningChance: 0,
  front: [],
} as const;

const KITS: Record<BuildingDesign, PlaceKit> = {
  shack: {
    walls: ['boards', 'boards', 'shingle'],
    palettes: [
      { wall: WOOD, trim: DARK, door: BROWN },
      { wall: GREY, trim: DARK, door: GREEN },
      { wall: BROWN, trim: DARK, door: SEA },
    ],
    roofs: ['tin', 'tar'],
    names: [
      ['OLD', 'LOST', 'QUIET'],
      ['CABIN', 'SHACK', 'HOLLOW'],
    ],
    roofSigns: [],
    roofSignChance: 0,
    wear: [0.55, 0.9],
    patches: 2,
    boardedChance: 0.4,
    awningChance: 0,
    gable: ['firewood', 'doghouse', 'wagonWheel', 'tools', 'washer', 'bicycle'],
    front: ['trashCan', 'tires'],
  },
  diner: {
    walls: ['clapboard', 'clapboard', 'block', 'tin'],
    palettes: [
      { wall: CREAM, trim: RED, door: RED },
      { wall: TEAL, trim: CREAM, door: MUSTARD },
      { wall: PINK, trim: WHITE, door: TEAL },
      { wall: BARN, trim: CREAM, door: DARK },
      { wall: NAVY, trim: MUSTARD, door: RED },
    ],
    roofs: ['tar', 'shingle', 'tin'],
    names: [
      ["ROSIE'S", "DOT'S", "EARL'S", 'BLUE OWL', 'RED DOG', 'HI-WAY', "MAY'S", 'LAST CALL'],
      ['DINER', 'BAR', 'GRILL', 'CAFE', 'TAVERN'],
    ],
    roofSigns: ['EATS', 'DINER', 'BAR', 'CAFE'],
    roofSignChance: 0.8,
    wear: [0.2, 0.6],
    patches: 1,
    boardedChance: 0.1,
    awningChance: 0.45,
    gable: ['milkCrates', 'trashCan', 'vending', 'bench', 'bicycle', 'drums', 'freezer'],
    front: ['bench', 'vending', 'trashCan', 'pottedPlants', 'milkCrates'],
  },
  bait: {
    walls: ['shingle', 'clapboard', 'boards'],
    palettes: [
      { wall: SEA, trim: WHITE, door: RED },
      { wall: WHITE, trim: NAVY, door: NAVY },
      { wall: SAGE, trim: CREAM, door: MUSTARD },
      { wall: GREY, trim: WHITE, door: TEAL },
    ],
    roofs: ['shingle', 'tin'],
    names: [
      ["CAP'S", "GUS'", 'BIG FISH', "HANK'S", 'LUCKY', 'TIDE', 'HOOKED'],
      ['BAIT', 'TACKLE', 'BAIT & ICE', 'LURES'],
    ],
    roofSigns: ['BAIT', 'FISH', 'ICE'],
    roofSignChance: 0.55,
    wear: [0.35, 0.75],
    patches: 1,
    boardedChance: 0.1,
    awningChance: 0.35,
    gable: ['rowboat', 'crabTraps', 'fishingRods', 'freezer', 'doghouse', 'milkCrates'],
    front: ['fishingRods', 'crabTraps', 'freezer', 'trashCan'],
  },
  produce: {
    walls: ['boards', 'clapboard', 'boards'],
    palettes: [
      { wall: SAGE, trim: CREAM, door: GREEN },
      { wall: BARN, trim: WHITE, door: WHITE },
      { wall: MUSTARD, trim: GREEN, door: GREEN },
      { wall: WHITE, trim: GREEN, door: RED },
    ],
    roofs: ['tin', 'shingle'],
    names: [
      ["NAN'S", 'GREEN', 'VALLEY', "FERN'S", 'SUNNY', "OTTO'S", 'WILD'],
      ['PRODUCE', 'PLANTS', 'GARDEN', 'FARMS', 'FRUIT'],
    ],
    roofSigns: ['FRUIT', 'PLANTS', 'CORN'],
    roofSignChance: 0.4,
    wear: [0.25, 0.65],
    patches: 1,
    boardedChance: 0,
    awningChance: 1,
    gable: ['plantRack', 'pottedPlants', 'pumpkins', 'produceStand', 'wagonWheel', 'tools'],
    front: ['pottedPlants', 'pumpkins', 'plantRack', 'milkCrates'],
  },
  garage: {
    walls: ['block', 'tin', 'clapboard'],
    palettes: [
      { wall: WHITE, trim: RED, door: RED },
      { wall: CREAM, trim: GREEN, door: GREEN },
      { wall: SEA, trim: WHITE, door: NAVY },
      { wall: MUSTARD, trim: DARK, door: DARK },
    ],
    roofs: ['tar', 'tin'],
    names: [
      ["RAY'S", "BUD'S", 'CROSSROAD', 'RIDGE', "SMITTY'S", "WANDA'S", 'PINE'],
      ['GARAGE', 'SERVICE', 'AUTO', 'GAS', 'REPAIR'],
    ],
    roofSigns: ['GAS', 'GARAGE', 'REPAIR'],
    roofSignChance: 0.85,
    wear: [0.3, 0.7],
    patches: 1,
    boardedChance: 0,
    awningChance: 0,
    gable: ['tires', 'engineHoist', 'toolChest', 'drums', 'tools', 'scrap', 'vending', 'bicycle'],
    front: ['tires', 'drums', 'toolChest', 'trashCan'],
  },
  junk: {
    walls: ['tin', 'boards', 'shingle', 'clapboard'],
    palettes: [
      { wall: OCHRE, trim: DARK, door: TEAL },
      { wall: GREY, trim: BROWN, door: RED },
      { wall: TEAL, trim: DARK, door: MUSTARD },
      { wall: WOOD, trim: RED, door: SEA },
    ],
    roofs: ['tin', 'tin', 'tar'],
    names: [
      ["PETE'S", 'ODD', "MOE'S", 'RUSTY', 'SECOND', 'MAGPIE', 'LUCKY'],
      ['JUNK', 'TRADER', 'SALVAGE', 'TRADES', 'FINDS'],
    ],
    roofSigns: ['JUNK', 'TRADE', 'BUY SELL'],
    roofSignChance: 0.6,
    wear: [0.55, 0.95],
    patches: 4,
    boardedChance: 0.5,
    awningChance: 0.4,
    gable: ['scrap', 'washer', 'bicycle', 'tires', 'wagonWheel', 'rowboat', 'drums', 'freezer'],
    front: ['washer', 'tires', 'milkCrates', 'wagonWheel', 'drums'],
  },
  taxidermy: {
    walls: ['boards', 'shingle', 'clapboard'],
    palettes: [
      { wall: GREEN, trim: CREAM, door: BARN },
      { wall: BROWN, trim: MUSTARD, door: GREEN },
      { wall: DARK, trim: CREAM, door: RED },
      { wall: SAGE, trim: DARK, door: BROWN },
    ],
    roofs: ['shingle', 'tin'],
    names: [
      ["AMOS'", 'STILL', 'LIFELIKE', "VERN'S", 'FOREVER', 'GLASS EYE', 'OLD BUCK'],
      ['TAXIDERMY', 'MOUNTS', 'STUFFERS', 'TROPHIES'],
    ],
    roofSigns: ['MOUNTS', 'STUFFED', 'TROPHIES'],
    roofSignChance: 0.6,
    wear: [0.4, 0.8],
    patches: 2,
    boardedChance: 0.1,
    awningChance: 0.2,
    gable: ['firewood', 'freezer', 'wagonWheel', 'tools', 'doghouse', 'drums'],
    front: ['bench', 'freezer', 'milkCrates', 'trashCan'],
  },
  ruin: {
    walls: ['boards', 'boards', 'clapboard'],
    palettes: [
      { wall: GREY, trim: DARK, door: DARK },
      { wall: WOOD, trim: BROWN, door: BROWN },
      { wall: SAGE, trim: DARK, door: GREY },
      { wall: BARN, trim: DARK, door: DARK },
    ],
    roofs: ['tin', 'shingle', 'tar'],
    // Nowhere on the building: only the window on arrival says it.
    names: [
      ['ABANDONED', 'DERELICT', 'FORGOTTEN', 'BOARDED UP'],
      ['SHACK', 'CABIN', 'HOUSE'],
    ],
    roofSigns: [],
    roofSignChance: 0,
    wear: [0.9, 1],
    patches: 2,
    boardedChance: 0.75,
    awningChance: 0,
    gable: ['scrap', 'tires', 'wagonWheel', 'washer', 'drums', 'doghouse'],
    front: ['tires', 'trashCan'],
  },
  rustedCar: {
    ...WRECK,
    palettes: [TEAL, CREAM, SEA, SAGE, MUSTARD, RED].map((wall) => ({
      wall,
      trim: DARK,
      door: wall,
    })),
    names: [
      ['RUSTED', 'ABANDONED', 'STRIPPED', 'BROKEN DOWN'],
      ['SEDAN', 'CAR'],
    ],
    wear: [0.7, 1],
    gable: ['tires', 'scrap', 'drums'],
  },
  burntCar: {
    ...WRECK,
    palettes: [{ wall: DARK, trim: DARK, door: DARK }],
    names: [
      ['BURNT OUT', 'CHARRED', 'GUTTED', 'SCORCHED'],
      ['SEDAN', 'CAR'],
    ],
    wear: [1, 1],
    gable: ['scrap', 'tires'],
  },
};

const ROOF_COLORS: Record<RoofKind, readonly Rgb[]> = {
  tin: [
    [128, 132, 136],
    [116, 128, 120],
    [142, 92, 70],
  ],
  shingle: [
    [92, 84, 78],
    [104, 72, 58],
    [74, 90, 78],
  ],
  tar: [
    [70, 68, 68],
    [84, 76, 70],
  ],
};
const SIGN_COLORS: readonly { board: Rgb; letters: Rgb }[] = [
  { board: CREAM, letters: BARN },
  { board: BARN, letters: CREAM },
  { board: NAVY, letters: CREAM },
  { board: GREEN, letters: CREAM },
  { board: MUSTARD, letters: DARK },
];

/** Awnings stop short of the lane by this much. */
const AWNING_PAST_YARD_M = 0.5;
/** Clear wall kept either side of the door. */
const DOOR_CLEAR_M = 0.35;
/** Anything taller than this in front of the gable would cover the name on it. */
const UNDER_SIGN_M = 1.5;
/** Pumps stand this far out from the wall. */
const PUMP_OUT_M = 2.3;

function pick<T>(rng: Rng, from: readonly [T, ...T[]] | readonly T[]): T {
  const v = from[Math.floor(rng() * from.length)];
  if (v === undefined) throw new Error('nothing to pick from');
  return v;
}

/** `count` different entries, in random order. */
function draw<T>(rng: Rng, from: readonly T[], count: number): T[] {
  const left = [...from];
  const out: T[] = [];
  while (out.length < count && left.length) {
    out.push(...left.splice(Math.floor(rng() * left.length), 1));
  }
  return out;
}

function nudge([r, g, b]: Rgb, rng: Rng): Rgb {
  const k = 0.92 + rng() * 0.16;
  const c = (v: number): number =>
    Math.max(0, Math.min(255, Math.round(v * k + (rng() - 0.5) * 8)));
  return [c(r), c(g), c(b)];
}

/** A row of things across the gable, front corner to back, with uneven gaps. */
function gableDecor(b: BuildingInstance, kit: PlaceKit, rng: Rng): DecorPlacement[] {
  const depth = BUILDING_SHAPES[b.design].depthM;
  const out: DecorPlacement[] = [];
  const room = depth;
  let x = 0.1 + rng() * 0.4;
  let corner = false;
  for (const kind of draw(rng, kit.gable, 3 + Math.floor(rng() * 2))) {
    const { w, h } = DECOR[kind];
    if (h > UNDER_SIGN_M) {
      // Tall things would cover the name, so one stands past the back corner instead.
      if (corner) continue;
      corner = true;
      out.push({ kind, alongM: -0.3, outM: b.frontM + depth + w / 2, mirrored: rng() < 0.5 });
      continue;
    }
    if (x + w > room) continue;
    out.push({
      kind,
      alongM: -(0.35 + rng() * 0.55),
      outM: b.frontM + x + w / 2,
      mirrored: rng() < 0.5,
    });
    x += w + 0.1 + rng() * 0.7;
  }
  return out;
}

/** One thing dumped by a wreck, on the side away from the road, or nothing. */
function wreckDecor(b: BuildingInstance, kit: PlaceKit, rng: Rng): DecorPlacement[] {
  if (rng() < 0.4) return [];
  const kind = pick(rng, kit.gable);
  const { depthM, lengthM } = BUILDING_SHAPES[b.design];
  const outM = b.frontM + depthM + 0.5 + rng() * 0.8 + DECOR[kind].w / 2;
  return [{ kind, alongM: rng() * lengthM, outM, mirrored: rng() < 0.5 }];
}

/** Things against the front wall, one per stretch, leaving the door and bays clear. */
function frontDecor(b: BuildingInstance, kit: PlaceKit, rng: Rng): DecorPlacement[] {
  const shape = BUILDING_SHAPES[b.design];
  const f = FACADES[b.design];
  const blocked = [
    [f.doorAlongM - DOOR_CLEAR_M, f.doorAlongM + f.doorWidthM + DOOR_CLEAR_M],
    ...f.openings
      .filter((o) => o.kind !== 'window')
      .map((o) => [o.alongM - 0.1, o.alongM + o.widthM + 0.1]),
  ] as [number, number][];
  const out: DecorPlacement[] = [];
  const fits = kit.front.filter((k) => DECOR[k].w <= shape.yardM + 0.6);
  for (const kind of draw(rng, fits, 1 + Math.floor(rng() * 3))) {
    const spot = 0.3 + rng() * (shape.lengthM - 0.6);
    if (blocked.some(([a, z]) => spot > a && spot < z)) continue;
    // Read left to right from the road, like the facade; right-side buildings run the other way.
    const alongM = b.side > 0 ? shape.lengthM - spot : spot;
    if (out.some((d) => Math.abs(d.alongM - alongM) < 0.7)) continue;
    out.push({
      kind,
      alongM,
      outM: b.frontM - 0.1 - DECOR[kind].w / 2,
      mirrored: rng() < 0.5,
    });
  }
  if (b.design === 'garage') {
    const mid = shape.lengthM * (0.35 + rng() * 0.2);
    for (const d of rng() < 0.6 ? [-0.8, 0.8] : [0]) {
      out.push({ kind: 'gasPump', alongM: mid + d, outM: b.frontM - PUMP_OUT_M, mirrored: false });
    }
  }
  if (b.design === 'produce') {
    // The counter's overflow: a stand out in the yard, where the rider can see it.
    out.push({
      kind: 'produceStand',
      // On the right of the road the door is at the near end, so the stand moves past it.
      alongM: (b.side > 0 ? 1.8 : 0.4) + rng() * 0.8,
      outM: b.frontM - 0.15 - DECOR.produceStand.w / 2,
      mirrored: rng() < 0.5,
    });
  }
  return out;
}

export function placeStyle(b: BuildingInstance): PlaceStyle {
  const key = `${b.design}:${b.row}:${b.side}:${b.frontM.toFixed(3)}`;
  const rng = createRng(deriveSeed(key, 'style'));
  const kit = KITS[b.design];
  const shape = BUILDING_SHAPES[b.design];
  const palette = pick(rng, kit.palettes);
  const sign = pick(rng, SIGN_COLORS);
  const roof = pick(rng, kit.roofs);
  const wear = kit.wear[0] + rng() * (kit.wear[1] - kit.wear[0]);
  const name = `${pick(rng, kit.names[0])} ${pick(rng, kit.names[1])}`;
  const roofSign = rng() < kit.roofSignChance ? pick(rng, kit.roofSigns) : null;
  const boarded = FACADES[b.design].openings.flatMap((o, i) =>
    o.kind === 'window' && rng() < kit.boardedChance ? [i] : [],
  );
  const awningM = rng() < kit.awningChance ? shape.yardM + AWNING_PAST_YARD_M : 0;
  const decorRng = createRng(deriveSeed(key, 'decor'));
  return {
    name,
    roofSign,
    wall: pick(rng, kit.walls),
    wallColor: nudge(palette.wall, rng),
    trimColor: nudge(palette.trim, rng),
    doorColor: nudge(palette.door, rng),
    signColor: sign.board,
    letterColor: sign.letters,
    roof,
    roofColor: nudge(pick(rng, ROOF_COLORS[roof]), rng),
    wear,
    patches: Math.floor(rng() * (kit.patches + 1)),
    boarded,
    awningM,
    decor: isWreck(b.design)
      ? wreckDecor(b, kit, decorRng)
      : [...gableDecor(b, kit, decorRng), ...frontDecor(b, kit, decorRng)],
    salt: Math.floor(rng() * 0x7fffffff),
  };
}
