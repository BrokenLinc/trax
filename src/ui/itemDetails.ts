import { gridsOf, isBag, type InventoryItem } from '../inventory/inventory.ts';
import { ITEMS, ITEM_TYPES } from '../inventory/items.ts';
import { dollars } from '../inventory/money.ts';
import type { GridSpec } from '../inventory/storage.ts';
import { shopBuys, worth, type ShopKind } from '../inventory/trade.ts';
import { SUBSTANCES, parts, volume, type Fill } from '../inventory/substances.ts';

export const millilitres = (ml: number): string => `${ml.toLocaleString('en-US')} ml`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What an item's worth depends on besides itself. */
export interface Dealings {
  money: number;
  /** The shop the rider is dealing with. */
  shop: ShopKind | null;
}

/** What there is to know about an item, as labels and values for its tooltip. */
export function itemDetails(
  item: InventoryItem,
  { money, shop }: Dealings,
): Array<readonly [label: string, value: string]> {
  const { type, accepts, capacityMl, only, price } = ITEMS[item.kind];
  if (item.kind === 'cash') return [['Money', dollars(money)]];
  const about: Array<readonly [string, string]> = [['Type', ITEM_TYPES[type].name]];
  if (accepts) {
    const { many } = ITEM_TYPES[accepts];
    about.push(['Storage', `${capital(many)} only`]);
    about.push(['Size', `${gridsOf(item.kind).length} ${many}`]);
  } else if (isBag(item.kind)) {
    about.push(['Storage', 'Any items']);
    about.push(['Size', sizeOf(gridsOf(item.kind))]);
  } else if (capacityMl !== undefined) {
    const ml = volume(item.fill);
    about.push([
      'Storage',
      only ? `${capital(SUBSTANCES[only].name)} only` : 'Liquids and powders',
    ]);
    about.push(['Contents', capital(recipe(item.fill))]);
    const share = state(ml, capacityMl) || ` (${Math.round((ml / capacityMl) * 100)}%)`;
    about.push(['Volume', `${ml.toLocaleString('en-US')} of ${millilitres(capacityMl)}${share}`]);
  }
  if (item.forSale) about.push(['Price', dollars(worth(item))]);
  else if (shop && shopBuys(shop, item.kind)) about.push(['They pay', dollars(worth(item))]);
  else if (shop && price) about.push(['They pay', 'Not wanted here']);
  return about;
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

/** What is in a mixture, most first, with each one's share. */
export function recipe(fill: Fill | null): string {
  const total = volume(fill);
  const all = parts(fill).sort(([, a], [, b]) => b - a);
  const [only] = all;
  if (!only) return 'nothing';
  if (all.length === 1) return SUBSTANCES[only[0]].name;
  return all
    .map(([id, ml]) => {
      const percent = Math.round((ml / total) * 100);
      return `${SUBSTANCES[id].name} ${percent < 1 ? '<1' : percent}%`;
    })
    .join(', ');
}
