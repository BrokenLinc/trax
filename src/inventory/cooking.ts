import { ITEMS, type ItemKind } from './items.ts';
import { SUBSTANCES, parts, split, volume, type Fill, type SubstanceId } from './substances.ts';

/** On the engine, or left in a jar while the days go by. */
export type Way = 'heat' | 'keep';

type Amounts = Readonly<Partial<Record<SubstanceId, number>>>;

interface Dish {
  way: Way;
  /** Parts of each that go into a batch. What there is too much of is left over. */
  from: Amounts;
  /** A little is needed, however big the batch, and it is lost in it. */
  pinch?: SubstanceId;
  makes: Amounts;
  /** Seconds on the hottest part of the engine, or days in a jar. */
  takes: number;
  /** Water left over boils away. */
  dry?: true;
  /** Water or anything else with it spoils it. */
  alone?: true;
}

/**
 * Everything that heat or time makes. The first that fits is what happens, so
 * the choosier come before the plainer.
 */
export const DISHES = {
  hotBeans: { way: 'heat', from: { beans: 1 }, makes: { hotBeans: 1 }, takes: 20 },
  coffee: {
    way: 'heat',
    from: { coffeeGrounds: 1, water: 20 },
    makes: { coffee: 20, spentGrounds: 1 },
    takes: 25,
  },
  boiledEggs: {
    way: 'heat',
    from: { eggs: 1, water: 1 },
    makes: { boiledEggs: 1, water: 1 },
    takes: 25,
  },
  appleButter: {
    way: 'heat',
    from: { apple: 4, sugar: 1 },
    makes: { appleButter: 4 },
    takes: 40,
    dry: true,
  },
  pumpkinButter: {
    way: 'heat',
    from: { pumpkinGoo: 5, sugar: 1 },
    makes: { pumpkinButter: 5 },
    takes: 40,
    dry: true,
  },
  roastedSeeds: {
    way: 'heat',
    from: { pumpkinSeeds: 1 },
    pinch: 'salt',
    makes: { roastedSeeds: 1 },
    takes: 20,
    dry: true,
  },
  popcorn: {
    way: 'heat',
    from: { driedKernels: 6, butter: 1 },
    makes: { popcorn: 60 },
    takes: 20,
    dry: true,
  },
  burgoo: {
    way: 'heat',
    from: { meat: 1, tomato: 1, kernels: 1, water: 1 },
    makes: { burgoo: 4 },
    takes: 45,
  },
  jerky: { way: 'heat', from: { meat: 5, salt: 1 }, makes: { jerky: 4 }, takes: 35, dry: true },
  tallow: { way: 'heat', from: { fat: 1 }, makes: { tallow: 1 }, takes: 30 },
  biscuits: {
    way: 'heat',
    from: { flour: 3, buttermilk: 2, butter: 1 },
    makes: { biscuits: 6 },
    takes: 40,
    dry: true,
  },
  bread: {
    way: 'heat',
    from: { flour: 3, starter: 1 },
    makes: { bread: 5 },
    takes: 45,
    dry: true,
  },
  flatbread: {
    way: 'heat',
    from: { flour: 3, water: 2 },
    makes: { flatbread: 4 },
    takes: 30,
    dry: true,
  },
  pickles: {
    way: 'keep',
    from: { cucumberSlices: 3, vinegar: 1 },
    pinch: 'salt',
    makes: { pickles: 4 },
    takes: 1,
  },
  pickledEggs: {
    way: 'keep',
    from: { boiledEggs: 3, vinegar: 1 },
    pinch: 'salt',
    makes: { pickledEggs: 4 },
    takes: 1,
  },
  chowChow: {
    way: 'keep',
    from: { tomato: 1, kernels: 1, vinegar: 1 },
    pinch: 'salt',
    makes: { chowChow: 3 },
    takes: 1,
  },
  saltFish: { way: 'keep', from: { fish: 5, salt: 1 }, makes: { saltFish: 5 }, takes: 1 },
  cider: { way: 'keep', from: { apple: 1, water: 1 }, makes: { cider: 2 }, takes: 1 },
  vinegar: { way: 'keep', from: { cider: 1 }, makes: { vinegar: 1 }, takes: 2, alone: true },
  starter: { way: 'keep', from: { flour: 1, water: 1 }, makes: { starter: 2 }, takes: 1 },
  driedKernels: {
    way: 'keep',
    from: { kernels: 3 },
    makes: { driedKernels: 2 },
    takes: 1,
    alone: true,
  },
} as const satisfies Partial<Record<SubstanceId, Dish>>;

export type DishId = keyof typeof DISHES;

const ALL = Object.entries(DISHES) as Array<[DishId, Dish]>;

/** What heat, or time, does to a thing with nothing to pour in or out of it. */
const WHOLE: Readonly<Partial<Record<ItemKind, { way: Way; into: ItemKind; takes: number }>>> = {
  // Nowhere for the steam to go.
  beans: { way: 'heat', into: 'tornCan', takes: 25 },
  foilTrout: { way: 'heat', into: 'foilSupper', takes: 35 },
  foilSupper: { way: 'heat', into: 'burntLump', takes: 15 },
  wetPelt: { way: 'keep', into: 'tannedPelt', takes: 1 },
};

/** Seconds past done, or with nothing to become, before food is charcoal. */
const BURN = 15;
/** Half of it has to be the sort of thing that burns: a pot of water never does. */
const DRY = 0.5;
/** What is left of what has burnt. */
const ASHES = 0.4;
/** Less than this of a pinch can't be tasted. */
const PINCH = 0.005;
/**
 * Too much of anything is only left over: one egg boils in a full pot. Less of
 * a dish than this, though, and it is a few crumbs floating about.
 */
const ENOUGH = 0.05;

/** How far along something is: what it is turning into, and for how long, in seconds or days. */
export interface Progress {
  what: DishId | ItemKind | 'char';
  for: number;
}

const has = (fill: Fill, id: SubstanceId): number => fill[id] ?? 0;
const amounts = (of: Amounts): Array<[SubstanceId, number]> =>
  Object.entries(of) as Array<[SubstanceId, number]>;

/** How many batches of a dish are in a mixture. None when it isn't one. */
function batches(fill: Fill, { from, pinch, alone, dry }: Dish): number {
  const total = volume(fill);
  const needs = amounts(from);
  const most = Math.min(...needs.map(([id, n]) => has(fill, id) / n));
  if (most <= 0) return 0;
  if (pinch && has(fill, pinch) / total < PINCH) return 0;
  if (parts(fill).some(([id]) => !SUBSTANCES[id].food && !SUBSTANCES[id].grit)) return 0;
  const used = most * needs.reduce((n, [, each]) => n + each, 0);
  // What boils away is no reason for it not to work.
  const spare = dry ? Math.max(0, has(fill, 'water') - most * (from.water ?? 0)) : 0;
  return used / (total - spare) >= (alone ? 0.95 : ENOUGH) ? most : 0;
}

/** What a mixture is on its way to being. Null when it will stay as it is. */
export function dishIn(fill: Fill | null, way: Way): DishId | null {
  if (!fill) return null;
  return ALL.find(([, dish]) => dish.way === way && batches(fill, dish) > 0)?.[0] ?? null;
}

/** The dish, once it is done, in something with room for so much. */
export function made(fill: Fill, id: DishId, capacityMl: number): Fill | null {
  const dish: Dish = DISHES[id];
  const many = batches(fill, dish);
  const left = new Map(parts(fill));
  const add = (what: SubstanceId, ml: number): void => {
    left.set(what, Math.max(0, (left.get(what) ?? 0) + Math.round(ml)));
  };
  for (const [what, each] of amounts(dish.from)) add(what, -each * many);
  const makes = amounts(dish.makes);
  for (const [what, each] of makes) add(what, each * many);
  if (dish.pinch) {
    const lost = makes.reduce((n, [, each]) => n + each * many, 0) * 0.05;
    add(dish.pinch, -Math.min(left.get(dish.pinch) ?? 0, Math.ceil(lost)));
  }
  if (dish.dry) left.delete('water');
  const now: Fill = Object.fromEntries([...left].filter(([, ml]) => ml > 0));
  const steeped = has(now, 'water') > 0 && fill.brew ? { ...now, brew: fill.brew } : now;
  // Popcorn has never cared how big the pot was.
  return volume(steeped) > capacityMl ? split(steeped, capacityMl).taken : steeped;
}

const scorches = (fill: Fill): boolean =>
  parts(fill).reduce((n, [id, ml]) => n + (SUBSTANCES[id].burns ? ml : 0), 0) >= volume(fill) * DRY;

/** What leaving something where it is will do to it next, and how long that takes in all. */
export function nextFor(
  kind: ItemKind,
  fill: Fill | null,
  way: Way,
): { what: Progress['what']; takes: number } | null {
  const whole = WHOLE[kind];
  if (whole?.way === way) return { what: whole.into, takes: whole.takes };
  const dish = dishIn(fill, way);
  if (dish) return { what: dish, takes: DISHES[dish].takes };
  return way === 'heat' && fill && scorches(fill) ? { what: 'char', takes: BURN } : null;
}

/** Something with its time up. */
export function finished<T extends { kind: ItemKind; fill: Fill | null }>(
  item: T,
  what: Progress['what'],
): T {
  if (what === 'char') {
    const char = Math.max(1, Math.round(volume(item.fill) * ASHES));
    return { ...item, fill: { char } };
  }
  const { capacityMl = 0 } = ITEMS[item.kind];
  if (what in DISHES && item.fill) {
    return { ...item, fill: made(item.fill, what as DishId, capacityMl) };
  }
  const kind = what as ItemKind;
  return { ...item, kind, fill: ITEMS[kind].found ?? null };
}

/** Columns of the engine's squares over the cylinders. Past them it only keeps things warm. */
const HOT = { from: 2, to: 10 } as const;

/** How much of its width something has over the heat, 0 to 1. */
export function overHeat(x: number, w: number): number {
  return Math.max(0, Math.min(x + w, HOT.to) - Math.max(x, HOT.from)) / w;
}

/** How something on the engine is getting on. `browning` is raw, with only charcoal ahead of it. */
export type Doneness = 'cooking' | 'done' | 'browning' | 'burning';

export interface Cooking {
  look: Doneness;
  /** How far it is to whatever comes next, 0 to 1. */
  share: number;
}

/** Smoke shows well before it is too late. */
const SMOKE = 0.45;

const COOKED: ReadonlySet<string> = new Set([
  ...ALL.flatMap(([, { way, makes }]) => (way === 'heat' ? Object.keys(makes) : [])),
  ...Object.values(WHOLE).flatMap(({ way, into }) => (way === 'heat' ? [into] : [])),
]);

/** How much of the way to what comes next something has got, 0 to 1. */
function shareOf(
  next: { what: Progress['what']; takes: number },
  progress: Progress | undefined,
): number {
  return progress?.what === next.what ? Math.min(1, progress.for / next.takes) : 0;
}

/** The same for what time does, 0 to 1. Null when it does nothing. */
export function keepingOf(
  kind: ItemKind,
  fill: Fill | null,
  progress: Progress | undefined,
): number | null {
  const next = nextFor(kind, fill, 'keep');
  return next && shareOf(next, progress);
}

/** Null when heat does nothing to it. */
export function cookingOf(
  kind: ItemKind,
  fill: Fill | null,
  progress: Progress | undefined,
): Cooking | null {
  const next = nextFor(kind, fill, 'heat');
  if (!next) return null;
  const share = shareOf(next, progress);
  if (next.what !== 'char' && next.what !== 'burntLump') return { look: 'cooking', share };
  if (share > SMOKE) return { look: 'burning', share };
  const cooked = COOKED.has(kind) || parts(fill).some(([id]) => id !== 'water' && COOKED.has(id));
  return { look: cooked ? 'done' : 'browning', share };
}
