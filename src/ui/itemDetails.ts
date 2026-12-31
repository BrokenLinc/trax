import {
  gridsOf,
  isBag,
  isStrainer,
  usesLeft,
  type InventoryItem,
} from '../inventory/inventory.ts';
import { ITEMS, ITEM_TYPES } from '../inventory/items.ts';
import { nameOf } from '../inventory/mixtureNames.ts';
import { dollars } from '../inventory/money.ts';
import type { GridSpec } from '../inventory/storage.ts';
import {
  PAYS,
  bareWorth,
  fillWorth,
  interestIn,
  worth,
  type Offer,
  type Priced,
  type ShopKind,
} from '../inventory/trade.ts';
import { SUBSTANCES, parts, strength, volume, type Fill } from '../inventory/substances.ts';

export const millilitres = (ml: number): string => `${ml.toLocaleString('en-US')} ml`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What an item's worth depends on besides itself. */
export interface Dealings {
  money: number;
  /** The shop the rider is dealing with. */
  shop: ShopKind | null;
  /** Where a key's lock is from here, in words. */
  whereIs: (place: string) => string;
}

/** What there is to know about an item, as labels and values for its tooltip. */
export function itemDetails(
  item: InventoryItem & Pick<Priced, 'holds'>,
  { money, shop, whereIs }: Dealings,
): Array<readonly [label: string, value: string]> {
  const { type, accepts, loose, capacityMl, only, price, name, uses } = ITEMS[item.kind];
  if (item.kind === 'cash') return [['Money', dollars(money)]];
  const about: Array<readonly [string, string]> = [['Type', ITEM_TYPES[type].name]];
  if (item.kind === 'houseKey') {
    about.push(['Fits', item.fits ? whereIs(item.fits) : 'Your own front door, a long way back']);
  }
  if (uses) about.push(['Uses left', `${usesLeft(item)} of ${uses}`]);
  if (accepts) {
    const { many } = ITEM_TYPES[accepts];
    about.push(['Storage', `${capital(many)} only`]);
    const grids = gridsOf(item.kind);
    about.push(['Size', loose ? sizeOf(grids) : `${grids.length} ${many}`]);
    if (item.kind === 'flashlight') {
      const short = gridsOf(item.kind).length - (item.holds?.length ?? 0);
      about.push([
        'Light',
        short > 0 ? `Needs ${short} more ${short > 1 ? many : 'battery'}` : 'Works',
      ]);
    }
  } else if (isBag(item.kind)) {
    about.push(['Storage', 'Any items']);
    about.push(['Size', sizeOf(gridsOf(item.kind))]);
  } else if (capacityMl !== undefined) {
    const ml = volume(item.fill);
    const anything = isStrainer(item.kind) ? 'What it strains out' : 'Liquids and powders';
    about.push(['Storage', only ? `${capital(SUBSTANCES[only].name)} only` : anything]);
    about.push(['Contents', capital(nameOf(item.fill))]);
    if (parts(item.fill).length > 1) about.push(['Made of', recipe(item.fill)]);
    if (item.fill?.brew) about.push(['Tea strength', percent(strength(item.fill))]);
    const share = state(ml, capacityMl) || ` (${Math.round((ml / capacityMl) * 100)}%)`;
    about.push(['Volume', `${ml.toLocaleString('en-US')} of ${millilitres(capacityMl)}${share}`]);
  }
  const holds = item.holds ?? [];
  const full = fillWorth(item.fill) > 0;
  const within = capital(nameOf(item.fill));
  if (item.forSale) {
    about.push(['Price', dollars(worth(item))]);
    if (full || holds.length > 0) about.push([name, dollars(bareWorth(item))]);
    if (full) about.push([within, dollars(fillWorth(item.fill))]);
    for (const held of holds) about.push([ITEMS[held.kind].name, dollars(bareWorth(held))]);
    return about;
  }
  if (!shop) return about;
  const interest = interestIn(shop, item);
  if (!interest) {
    if (price || full) about.push(['They pay', 'Not wanted here']);
  } else if (!full && holds.length === 0) {
    about.push(['They pay', offered(interest.thing, KEEP)]);
  } else {
    about.push(['They pay', dollars(interest.cents)]);
    about.push([name, offered(interest.thing, KEEP)]);
    if (full) about.push([within, offered(interest.inside, 'Not wanted here')]);
    holds.forEach(({ kind }, i) => {
      about.push([ITEMS[kind].name, offered(interest.held[i] ?? null, KEEP)]);
    });
  }
  return about;
}

const KEEP = 'You keep it';
const WHY = { needed: 'they need it', plain: '', resale: 'to sell on' } as const;

function offered(offer: Offer | null, otherwise: string): string {
  if (!offer) return otherwise;
  const why = WHY[offer.demand];
  const off = Math.round((PAYS[offer.demand] - 1) * 100);
  return dollars(offer.cents) + (why && ` (${off > 0 ? '+' : '−'}${Math.abs(off)}%, ${why})`);
}

/** The room inside, in squares. Pockets of a size are counted together. */
function sizeOf(grids: readonly GridSpec[]): string {
  const sizes = grids.map(({ w, h }) => `${w}×${h}`);
  if (sizes.length === 1) return sizes[0] ?? '';
  return [...new Set(sizes)]
    .map((size) => `${sizes.filter((s) => s === size).length} pockets ${size}`)
    .join(', ');
}

function state(used: number, total: number): string {
  if (used === 0) return ' (empty)';
  return used === total ? ' (full)' : '';
}

const percent = (share: number): string => `${Math.max(1, Math.round(share * 100))}%`;

/** How much of each thing is in a mixture, most first. */
function recipe(fill: Fill | null): string {
  return parts(fill)
    .sort(([, a], [, b]) => b - a)
    .map(([id, ml]) => `${millilitres(ml)} ${SUBSTANCES[id].name}`)
    .join(', ');
}
