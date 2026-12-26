import type { OpenMemory } from './inventory.ts';
import { ITEM_KINDS, type ItemKind } from './items.ts';

const KEY = 'trax.closedBags';

/**
 * Keeps which bags are closed in the browser, so they stay so after a reload.
 * Without storage, as in a private window, it lasts for the visit.
 */
export function browserOpenMemory(): OpenMemory {
  const closed = new Set<ItemKind>();
  try {
    const saved = (localStorage.getItem(KEY) ?? '').split(',');
    for (const kind of ITEM_KINDS) if (saved.includes(kind)) closed.add(kind);
  } catch {
    // Storage is blocked.
  }
  return {
    get: (kind) => !closed.has(kind),
    set: (kind, open) => {
      if (open) closed.delete(kind);
      else closed.add(kind);
      try {
        localStorage.setItem(KEY, [...closed].join(','));
      } catch {
        // Storage is blocked or full.
      }
    },
  };
}
