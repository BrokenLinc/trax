import { gridsOf, isBag, type Inventory, type InventoryItem } from '../inventory/inventory.ts';
import { ITEMS, ITEM_TYPES, LIQUIDS } from '../inventory/items.ts';

export const millilitres = (ml: number): string => `${ml.toLocaleString('en-US')} ml`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What there is to know about an item, as labels and values for its tooltip. */
export function itemDetails(
  inventory: Inventory,
  item: InventoryItem,
): Array<readonly [label: string, value: string]> {
  const { type, accepts, capacityMl } = ITEMS[item.kind];
  const about: Array<readonly [string, string]> = [['Type', ITEM_TYPES[type].name]];
  if (accepts) {
    const { many } = ITEM_TYPES[accepts];
    const [used, room] = [inventory.contents(item.id).length, gridsOf(item.kind).length];
    about.push(['Storage', `${capital(many)} only`]);
    about.push(['Holds', `${used} of ${room} ${many}${state(used, room)}`]);
  } else if (isBag(item.kind)) {
    const { used, total } = inventory.squares(item.id);
    about.push(['Storage', 'Any items']);
    about.push(['Holds', `${used} of ${total} squares${state(used, total)}`]);
  } else if (capacityMl !== undefined) {
    const ml = item.fill?.ml ?? 0;
    about.push(['Storage', 'Liquid']);
    about.push(['Contents', item.fill ? capital(LIQUIDS[item.fill.liquid].name) : 'None']);
    const share = state(ml, capacityMl) || ` (${Math.round((ml / capacityMl) * 100)}%)`;
    about.push(['Volume', `${ml.toLocaleString('en-US')} of ${millilitres(capacityMl)}${share}`]);
  }
  return about;
}

function state(used: number, total: number): string {
  if (used === 0) return ' (empty)';
  return used === total ? ' (full)' : '';
}
