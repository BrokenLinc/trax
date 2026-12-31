import type { BuildingDesign } from '../world/buildings.ts';
import type { PoiKind } from '../world/pointsOfInterest.ts';
import { createRng, deriveSeed } from '../world/rng.ts';
import type { InventoryItem, Loot } from './inventory.ts';
import { ITEMS, ITEM_KINDS, type ItemKind, type ItemType } from './items.ts';
import { nameOf } from './mixtureNames.ts';
import { cents } from './money.ts';
import {
  BREW_PER_ML,
  SUBSTANCES,
  parts,
  strength,
  volume,
  type Fill,
  type SubstanceId,
} from './substances.ts';

export type ShopKind = Extract<
  BuildingDesign,
  'diner' | 'bait' | 'produce' | 'garage' | 'junk' | 'taxidermy'
>;

/** Things a shop has a use for. `food` stands for everything fit to eat or drink. */
interface Taste {
  types?: readonly ItemType[];
  kinds?: readonly ItemKind[];
  contents?: ReadonlyArray<SubstanceId | 'food'>;
}

interface ShopSpec {
  /** What may be on the shelf: how likely next to the others, and the most of it at once. */
  sells: ReadonlyArray<readonly [kind: ItemKind, weight: number, most: number, fill?: Fill]>;
  /** What it takes at the plain price, besides the things it sells. */
  buys: Taste;
  /** What it is short of and can't get out here, and pays more to have brought. */
  needs: Taste;
  /** Least and most dollars in the till at first. */
  till: readonly [number, number];
}

/** Recipes people have copied out and lost, sold or left in a drawer. */
export const SCRAPS = ITEM_KINDS.filter((k) => ITEMS[k].type === 'recipe' && ITEMS[k].price);

/** A jar with room left in it to slosh. */
const CREAM: Fill = { cream: 350 };

/** Carries further, and puts off more, than anything in the back. */
const REEK_MARKUP = 0.25;

const SHOPS: Readonly<Record<ShopKind, ShopSpec>> = {
  diner: {
    sells: [
      ['beans', 9, 4],
      ['glassJar', 7, 2, CREAM],
      ['vinegarBottle', 6, 1],
      ['sugarBag', 5, 1],
      ['coffeeCan', 7, 2],
      ['foil', 6, 3],
      ['saltBox', 4, 2],
      ['teaTin', 4, 2],
      ['mug', 4, 2],
      ['teacup', 3, 2],
      ['shotGlass', 5, 2],
      ['teaspoon', 3, 2],
      ['canOpener', 3, 1],
      ['waterBottle', 3, 1],
    ],
    buys: { types: ['food'], kinds: ['flourSack', 'openBeans'], contents: ['food'] },
    needs: {
      types: ['produce', 'candle'],
      contents: [
        'tomato',
        'kernels',
        'apple',
        'fish',
        'butter',
        'pickles',
        'chowChow',
        'bread',
        'biscuits',
        'shortcake',
      ],
    },
    till: [30, 90],
  },
  bait: {
    sells: [
      ['lure', 9, 4],
      ['trout', 5, 2],
      ['pocketKnife', 4, 1],
      ['canteen', 3, 1],
      ['flashlight', 3, 1],
      ['battery', 5, 3],
      ['lighter', 3, 1],
      ['twine', 5, 2],
    ],
    buys: { types: ['tackle'], kinds: ['beans', 'waterBottle'] },
    needs: {
      types: ['tool'],
      kinds: ['gasCan', 'handLure'],
      contents: ['gasoline', 'pickledEggs', 'saltFish', 'coffee', 'jerky', 'musk'],
    },
    till: [25, 80],
  },
  produce: {
    sells: [
      ['apple', 8, 5],
      ['corn', 8, 4],
      ['tomato', 7, 4],
      ['pumpkin', 4, 1],
      ['cucumber', 7, 4],
      ['egg', 7, 6],
      ['jellyJar', 5, 2],
      ['sugarBag', 3, 1],
      ['glassJar', 4, 2],
      ['glassJar', 5, 1, CREAM],
      ['flourSack', 3, 1],
      ['cheesecloth', 3, 1],
    ],
    buys: {
      types: ['produce'],
      kinds: ['waterBottle', 'canteen', 'saltBox', 'openPumpkin'],
      contents: ['salt', 'pumpkinSeeds', 'butter', 'buttermilk', 'cider', 'vinegar'],
    },
    needs: {
      types: ['handmade', 'bedding'],
      contents: ['appleSeeds', 'appleButter', 'pumpkinButter'],
    },
    till: [20, 70],
  },
  garage: {
    sells: [
      ['sparkPlug', 7, 3],
      ['wrench', 6, 1],
      ['pliers', 6, 1],
      ['toolRoll', 4, 1],
      ['gasCan', 4, 1],
      ['saddlebag', 5, 2],
      ['battery', 4, 2],
      ['flashlight', 3, 1],
      ['glueBottle', 3, 1],
      ['roadMap', 3, 1],
      ['twine', 4, 2],
    ],
    buys: {
      types: ['spare', 'battery', 'scrap'],
      kinds: ['pocketKnife', 'sandbag'],
      contents: ['sand'],
    },
    needs: { types: ['food', 'produce'], kinds: ['mug', 'openBeans'], contents: ['food'] },
    till: [60, 180],
  },
  junk: {
    sells: [
      ['lighter', 7, 2],
      ['candle', 5, 2],
      ['backpack', 6, 1],
      ['bedroll', 2, 1],
      ['blanket', 3, 1],
      ['harmonica', 4, 1],
      ['pocketKnife', 4, 1],
      ['mug', 3, 1],
      ['teacup', 3, 2],
      ['shotGlass', 5, 2],
      ['glassJar', 3, 1],
      ['canOpener', 3, 1],
      ['pliers', 4, 1],
      ['wire', 4, 2],
      ['canteen', 3, 1],
      ['roadMap', 3, 1],
      ['wallet', 2, 1],
      ['gallonJug', 3, 1],
      ['broomHandle', 4, 1],
      ['rustyHubcap', 3, 2],
      ...SCRAPS.map((kind) => [kind, 0.12, 1] as const),
    ],
    // Anything with a price that won't go off.
    buys: {
      types: [
        'bag',
        'battery',
        'bedding',
        'container',
        'holder',
        'paper',
        'scrap',
        'spare',
        'tackle',
        'tool',
      ],
      contents: ['gasoline', 'glue', 'sand'],
    },
    needs: { types: ['handmade', 'instrument'], kinds: ['hatband', 'coonskinCap'] },
    till: [40, 130],
  },
  taxidermy: {
    sells: [
      ['glassEye', 9, 6],
      ['needle', 6, 2],
      ['twine', 6, 2],
      ['saltBox', 5, 1],
      ['antler', 4, 1],
      ['boneHandle', 3, 1],
      ['glueBottle', 4, 1],
      ['teaTin', 4, 1],
      ['squirrelTail', 3, 2],
    ],
    buys: {
      types: ['hide'],
      kinds: ['trout', 'bones', 'smallBones', 'bigBones', 'sandbag'],
      contents: ['salt', 'glue', 'sand', 'fat', 'tallow'],
    },
    needs: { types: ['roadkill'], kinds: ['tannedPelt', 'hatband', 'coonskinCap'] },
    till: [40, 120],
  },
};

/** Squares of shelf to fill at the most, so a few big things don't crowd out the rest. */
const SHELF_ROOM = 256;
const FEWEST = 5;
const MOST = 9;

/** What the rider sets out with, in cents. */
export const STARTING_MONEY = cents(40);

/** What a shop adds to the price of its goods. */
const MARKUP = 0.15;

/** The one place to bend the markup, for the shop, the day or the rider. */
export function markupAt(shop: ShopKind, reeks = false): number {
  // The one keeper who has smelt worse, and today.
  return MARKUP + (reeks && shop !== 'taxidermy' ? REEK_MARKUP : 0);
}

export function isShop(kind: PoiKind): kind is ShopKind {
  return kind in SHOPS;
}

/** How much a shop wants something. */
export type Demand = 'needed' | 'plain' | 'resale';

/** What each is paid, against what the thing is worth. */
export const PAYS: Readonly<Record<Demand, number>> = {
  // Worth the trouble of carrying it here, after another shop's markup.
  needed: 1.4,
  plain: 1,
  // It has to be sold on, so there has to be something in it for them.
  resale: 0.6,
};

/** Empty, or by itself. What is in it is another matter. */
export function demandFor(shop: ShopKind, kind: ItemKind): Demand | null {
  const { price, type, fixed, unique } = ITEMS[kind];
  if (!price || fixed || unique) return null;
  const { sells, buys, needs } = SHOPS[shop];
  const has = ({ types, kinds }: Taste): boolean =>
    (types?.includes(type) ?? false) || (kinds?.includes(kind) ?? false);
  if (sells.some(([k]) => k === kind)) return 'resale';
  if (has(needs)) return 'needed';
  return has(buys) ? 'plain' : null;
}

/** As much as it wants the part of a mixture that it wants least. */
function demandForFill(shop: ShopKind, fill: Fill): Demand | null {
  const { sells, buys, needs } = SHOPS[shop];
  const has = ({ contents = [] }: Taste, id: SubstanceId): boolean =>
    contents.includes(id) || (contents.includes('food') && SUBSTANCES[id].food === true);
  const sold = parts(fill).length === 1 && !fill.brew;
  const each = parts(fill).map(([id]): Demand | null => {
    // Only as it comes: nobody has a batter on the shelf.
    if (sold && sells.some(([kind, , , fill = ITEMS[kind].found]) => fill?.[id])) return 'resale';
    if (has(needs, id)) return 'needed';
    // Water comes along with anything.
    return has(buys, id) || id === 'water' ? 'plain' : null;
  });
  if (each.includes(null)) return null;
  // With water in it, it is what else there is that they are after.
  const real = parts(fill).flatMap(([id], i) =>
    id === 'water' && !fill.brew ? [] : (each[i] ?? []),
  );
  return (['resale', 'plain', 'needed'] as const).find((d) => real.includes(d)) ?? null;
}

/** Whether a shop deals in a kind of thing at all. */
export function shopBuys(shop: ShopKind, kind: ItemKind): boolean {
  return demandFor(shop, kind) !== null;
}

/** What a shop has on its shelf and in its till when the rider first walks in. */
export function openingStock(
  seed: string,
  place: string,
  shop: ShopKind,
): { goods: Loot[]; till: number } {
  const rng = createRng(deriveSeed(seed, `shop:${place}`));
  const { sells, till } = SHOPS[shop];
  const left = new Map(
    sells.map((entry) => {
      const [kind, weight, most, fill = ITEMS[kind].found ?? null] = entry;
      return [entry, { kind, weight, most, fill }];
    }),
  );
  const goods: Loot[] = [];
  let room = SHELF_ROOM;
  const count = FEWEST + Math.floor(rng() * (MOST - FEWEST + 1));
  while (goods.length < count && left.size > 0) {
    let pick = rng() * [...left.values()].reduce((sum, { weight }) => sum + weight, 0);
    const [key, entry] =
      [...left].find(([, { weight }]) => (pick -= weight) < 0) ?? [...left][0] ?? [];
    if (!key || !entry) break;
    const { w, h } = ITEMS[entry.kind];
    if (w * h > room) {
      left.delete(key);
      continue;
    }
    room -= w * h;
    goods.push({ kind: entry.kind, fill: entry.fill });
    if (--entry.most === 0) left.delete(key);
  }
  const [least, most] = till;
  return { goods, till: cents(least + rng() * (most - least)) };
}

/** What each thing that went into a mixture adds to the worth of the whole, for the work. */
const STEP = 0.25;
const MOST_STEPS = 4;
/** Less of something than this is seasoning, and adds no work. */
const COUNTS = 0.05;
const BREW_PRICE = (SUBSTANCES.teaLeaves.pricePerL ?? 0) / 1000 / BREW_PER_ML;

/**
 * How many steps it took to make a mixture. Leaves still in the tea mean the
 * job isn't done: it is straining them out that makes it worth more.
 */
function stepsIn(fill: Fill): number {
  if (fill.spentLeaves) return 0;
  const counted = parts(fill).filter(([, ml]) => ml / volume(fill) >= COUNTS).length;
  return Math.min(MOST_STEPS, counted - 1 + (strength(fill) >= COUNTS ? 1 : 0));
}

/** What is in something is worth, in cents. Food with something in it that isn't, is worth nothing. */
export function fillWorth(fill: Fill | null): number {
  const all = parts(fill);
  if (!fill || (all.length > 1 && all.some(([id]) => !SUBSTANCES[id].food))) return 0;
  const raw = all.reduce((sum, [id, ml]) => sum + (ml / 1000) * (SUBSTANCES[id].pricePerL ?? 0), 0);
  return cents((raw + (fill.brew ?? 0) * BREW_PRICE) * (1 + STEP * Math.max(0, stepsIn(fill))));
}

/** What a thing is worth in cents with nothing in it, by how much use is left in it. */
export function bareWorth({ kind, left }: Pick<InventoryItem, 'kind' | 'left'>): number {
  const { price = 0, uses } = ITEMS[kind];
  return cents(uses && left !== undefined ? (price * left) / uses : price);
}

/** What something is worth in cents before anyone adds or takes off a share, with what is in it. */
export function worth(item: Priced): number {
  const { fill, holds = [] } = item;
  return holds.reduce((sum, i) => sum + bareWorth(i), bareWorth(item) + fillWorth(fill));
}

/** Something to put a price on, with whatever is in the places of a holder. */
export interface Priced extends Pick<InventoryItem, 'kind' | 'fill' | 'left'> {
  holds?: ReadonlyArray<Pick<InventoryItem, 'kind' | 'left'>>;
}

/** What a shop would pay for one part of a thing. */
export interface Offer {
  demand: Demand;
  cents: number;
}

/**
 * What a shop would pay for each part of something: the thing, what fills it,
 * and what it holds. A part is null when the shop has no use for it, and the
 * rider gets it back. What is worth nothing is nobody's loss, so only
 * something of value left unpaid makes the interest `part`.
 */
export interface Interest {
  thing: Offer | null;
  inside: Offer | null;
  /** In the same order as what it holds. */
  held: ReadonlyArray<Offer | null>;
  cents: number;
  how: 'all' | 'part';
  /** How the money compares with the worth of what they take. */
  rate: 'low' | 'fair' | 'high';
}

/** Null when a shop wants no part of it. */
export function interestIn(shop: ShopKind, item: Priced): Interest | null {
  const { kind, fill, holds = [] } = item;
  const offer = (demand: Demand | null, of: number): Offer | null =>
    demand && of > 0 ? { demand, cents: Math.max(1, Math.round(of * PAYS[demand])) } : null;
  const { fixed, unique } = ITEMS[kind];
  if (fixed || unique) return null;
  const thing = offer(demandFor(shop, kind), bareWorth(item));
  const inside = fill && offer(demandForFill(shop, fill), fillWorth(fill));
  const held = holds.map((i) => offer(demandFor(shop, i.kind), bareWorth(i)));
  const each = [
    { offer: thing, worth: bareWorth(item) },
    { offer: inside, worth: fillWorth(fill) },
    ...held.map((of, i) => ({ offer: of, worth: bareWorth(holds[i] ?? item) })),
  ];
  const taken = each.filter((part) => part.offer);
  if (taken.length === 0) return null;
  const paid = taken.reduce((sum, part) => sum + (part.offer?.cents ?? 0), 0);
  const share = paid / taken.reduce((sum, part) => sum + part.worth, 0);
  return {
    thing,
    inside,
    held,
    cents: paid,
    how: each.some((part) => !part.offer && part.worth > 0) ? 'part' : 'all',
    rate: share > 1.1 ? 'high' : share < 0.9 ? 'low' : 'fair',
  };
}

export interface BillLine {
  name: string;
  /** What was in the things above it, rather than a thing. */
  inside: boolean;
  count: number;
  /** For all of them together. */
  cents: number;
  /** Not wanted, and handed back to the rider. */
  kept: boolean;
}

export interface Bill {
  bought: BillLine[];
  sold: BillLine[];
  /** The rate, and what it comes to on all that is bought. */
  markup: { rate: number; cents: number };
  /** Cents the rider pays, or gets when it is below zero. */
  total: number;
}

/** What each part of something comes to. Null for what stays with the rider. */
interface PartPrices {
  thing: number | null;
  inside: number;
  held: ReadonlyArray<number | null>;
}

/** Things of a kind on one line, and under it what was in them. */
function lines(items: readonly Priced[], price: (item: Priced) => PartPrices): BillLine[] {
  return ITEM_KINDS.flatMap((kind) => {
    const found: BillLine[] = [];
    const add = (name: string, inside: boolean, amount: number | null): void => {
      const kept = amount === null;
      const same = found.find((l) => l.name === name && l.inside === inside && l.kept === kept);
      if (!same) found.push({ name, inside, count: 1, cents: amount ?? 0, kept });
      else {
        same.count++;
        same.cents += amount ?? 0;
      }
    };
    const alike = items.filter((i) => i.kind === kind).map((item) => ({ item, is: price(item) }));
    for (const { is } of alike) add(ITEMS[kind].name, false, is.thing);
    for (const { item, is } of alike) {
      if (fillWorth(item.fill) > 0) add(nameOf(item.fill), true, is.inside);
      item.holds?.forEach((i, n) => add(ITEMS[i.kind].name, true, is.held[n] ?? null));
    }
    return found;
  });
}

const sum = (of: readonly BillLine[]): number => of.reduce((n, l) => n + l.cents, 0);

/** The rider pays worth and markup, and is paid whatever the shop makes of each thing. */
export function billOf(
  bought: readonly Priced[],
  sold: readonly Priced[],
  rate: number,
  shop: ShopKind | null,
): Bill {
  const buying = lines(bought, (item) => ({
    thing: bareWorth(item),
    inside: fillWorth(item.fill),
    held: (item.holds ?? []).map((i) => bareWorth(i)),
  }));
  const selling = lines(sold, (item) => {
    const interest = shop && interestIn(shop, item);
    return {
      thing: interest?.thing?.cents ?? null,
      inside: interest?.inside?.cents ?? 0,
      held: interest?.held.map((offer) => offer?.cents ?? null) ?? [],
    };
  });
  const markup = Math.round(sum(buying) * rate);
  return {
    bought: buying,
    sold: selling,
    markup: { rate, cents: markup },
    total: sum(buying) + markup - sum(selling),
  };
}
