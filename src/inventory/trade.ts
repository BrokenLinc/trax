import type { BuildingDesign } from '../world/buildings.ts';
import { createRng, deriveSeed } from '../world/rng.ts';
import type { InventoryItem, Loot } from './inventory.ts';
import { ITEMS, ITEM_KINDS, type ItemKind, type ItemType } from './items.ts';
import { cents } from './money.ts';
import { SUBSTANCES, parts } from './substances.ts';

export type ShopKind = Extract<BuildingDesign, 'diner' | 'bait' | 'produce' | 'garage' | 'junk'>;

interface ShopSpec {
  /** What may be on the shelf: how likely next to the others, and the most of it at once. */
  sells: ReadonlyArray<readonly [kind: ItemKind, weight: number, most: number]>;
  /** What it takes besides the things it sells. */
  buys: { types?: readonly ItemType[]; kinds?: readonly ItemKind[] };
  /** Least and most dollars in the till at first. */
  till: readonly [number, number];
}

const SHOPS: Readonly<Record<ShopKind, ShopSpec>> = {
  diner: {
    sells: [
      ['beans', 9, 4],
      ['saltBox', 4, 2],
      ['teaTin', 4, 2],
      ['mug', 4, 2],
      ['teacup', 3, 2],
      ['teaspoon', 3, 2],
      ['canOpener', 3, 1],
      ['waterBottle', 3, 1],
    ],
    buys: { types: ['produce', 'food'], kinds: ['flourSack'] },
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
    ],
    buys: { types: ['tackle'], kinds: ['beans', 'waterBottle'] },
    till: [25, 80],
  },
  produce: {
    sells: [
      ['apple', 8, 5],
      ['corn', 8, 4],
      ['pumpkin', 4, 1],
      ['glassJar', 4, 2],
      ['flourSack', 3, 1],
      ['cheesecloth', 3, 1],
    ],
    buys: { types: ['produce'], kinds: ['waterBottle', 'canteen', 'saltBox'] },
    till: [20, 70],
  },
  garage: {
    sells: [
      ['sparkPlug', 7, 3],
      ['wrench', 6, 1],
      ['toolRoll', 4, 1],
      ['gasCan', 4, 1],
      ['saddlebagLeft', 3, 1],
      ['saddlebagRight', 3, 1],
      ['battery', 4, 2],
      ['flashlight', 3, 1],
      ['glueBottle', 3, 1],
      ['roadMap', 3, 1],
    ],
    buys: { types: ['spare', 'battery'], kinds: ['pocketKnife', 'sandbag'] },
    till: [60, 180],
  },
  junk: {
    sells: [
      ['lighter', 7, 2],
      ['backpack', 6, 1],
      ['bedroll', 2, 1],
      ['blanket', 3, 1],
      ['harmonica', 4, 1],
      ['pocketKnife', 4, 1],
      ['mug', 3, 1],
      ['teacup', 3, 2],
      ['glassJar', 3, 1],
      ['canOpener', 3, 1],
      ['canteen', 3, 1],
      ['roadMap', 3, 1],
      ['wallet', 2, 1],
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
        'spare',
        'tackle',
        'tool',
      ],
    },
    till: [40, 130],
  },
};

const FEWEST = 5;
const MOST = 9;

/** What the rider sets out with, in cents. */
export const STARTING_MONEY = cents(40);

/** What a shop adds to the price of its goods. */
const MARKUP = 0.15;

/** The one place to bend the markup, for the shop, the day or the rider. */
export function markupAt(_shop: ShopKind): number {
  return MARKUP;
}

export function isShop(kind: BuildingDesign): kind is ShopKind {
  return kind in SHOPS;
}

/** Whether a shop deals in something: all it sells, and some more besides. */
export function shopBuys(shop: ShopKind, kind: ItemKind): boolean {
  const { price, type, fixed, unique } = ITEMS[kind];
  if (!price || fixed || unique) return false;
  const { sells, buys } = SHOPS[shop];
  return (
    sells.some(([k]) => k === kind) ||
    (buys.types?.includes(type) ?? false) ||
    (buys.kinds?.includes(kind) ?? false)
  );
}

/** What a shop has on its shelf and in its till when the rider first walks in. */
export function openingStock(
  seed: string,
  place: string,
  shop: ShopKind,
): { goods: Loot[]; till: number } {
  const rng = createRng(deriveSeed(seed, `shop:${place}`));
  const { sells, till } = SHOPS[shop];
  const left = new Map(sells.map(([kind, weight, most]) => [kind, { weight, most }]));
  const goods: Loot[] = [];
  const count = FEWEST + Math.floor(rng() * (MOST - FEWEST + 1));
  while (goods.length < count && left.size > 0) {
    let pick = rng() * [...left.values()].reduce((sum, { weight }) => sum + weight, 0);
    const [kind, entry] =
      [...left].find(([, { weight }]) => (pick -= weight) < 0) ?? [...left][0] ?? [];
    if (!kind || !entry) break;
    goods.push({ kind, fill: ITEMS[kind].found ?? null });
    if (--entry.most === 0) left.delete(kind);
  }
  const [least, most] = till;
  return { goods, till: cents(least + rng() * (most - least)) };
}

/** What something is worth in cents before any markup, with what is in it. A mixture is worth nothing. */
export function worth({ kind, fill }: Pick<InventoryItem, 'kind' | 'fill'>): number {
  const [only, ...more] = parts(fill);
  const inside =
    only && more.length === 0 ? (only[1] / 1000) * (SUBSTANCES[only[0]].pricePerL ?? 0) : 0;
  return cents((ITEMS[kind].price ?? 0) + inside);
}

export interface BillLine {
  kind: ItemKind;
  count: number;
  /** For all of them together. */
  cents: number;
}

export interface Bill {
  bought: BillLine[];
  sold: BillLine[];
  /** The rate, and what it comes to on all that is bought. */
  markup: { rate: number; cents: number };
  /** Cents the rider pays, or gets when it is below zero. */
  total: number;
}

type Priced = Pick<InventoryItem, 'kind' | 'fill'>;

function lines(items: readonly Priced[]): BillLine[] {
  return ITEM_KINDS.flatMap((kind) => {
    const alike = items.filter((i) => i.kind === kind);
    if (alike.length === 0) return [];
    return [{ kind, count: alike.length, cents: alike.reduce((n, i) => n + worth(i), 0) }];
  });
}

const sum = (of: readonly BillLine[]): number => of.reduce((n, l) => n + l.cents, 0);

/** The rider pays worth and markup, and is paid worth. */
export function billOf(bought: readonly Priced[], sold: readonly Priced[], rate: number): Bill {
  const [buying, selling] = [lines(bought), lines(sold)];
  const markup = Math.round(sum(buying) * rate);
  return {
    bought: buying,
    sold: selling,
    markup: { rate, cents: markup },
    total: sum(buying) + markup - sum(selling),
  };
}
