import type { SavedInventory, Loot } from './inventory/inventory.ts';
import type { NeighbourPast } from './inventory/neighbour.ts';
import type { ShopKind } from './inventory/trade.ts';

const KEY = 'trax.game';
/** A save that could not be read, kept to one side rather than written over. */
const BROKEN_KEY = 'trax.game.broken';
/** Raise it when an old save can no longer be made sense of. */
const VERSION = 1;

type ByPlace<T> = Array<[place: string, T]>;

/** One ride, as it is kept between sessions. Places are keyed by seed and place. */
export interface SavedGame {
  version: number;
  seed: string;
  distance: number;
  lateralX: number;
  timeOfDay: number;
  headlight: boolean;
  inventory: SavedInventory;
  shops: ByPlace<{
    kind: ShopKind;
    shelf: number;
    counter: number;
    till: number;
    customer?: boolean;
  }>;
  searches: ByPlace<{ floor: number; hidden: Loot[]; dark: Loot[] }>;
  doorsteps: ByPlace<{ step: number; seen: string[]; owed: Loot[]; past: NeighbourPast }>;
  locks: ByPlace<{ row: number; side: -1 | 1 }>;
}

/** The last ride, or null for a new one. */
export function loadGame(): SavedGame | null {
  try {
    const game = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SavedGame | null;
    return game?.version === VERSION ? game : null;
  } catch {
    return null;
  }
}

export function storeGame(game: Omit<SavedGame, 'version'>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ...game }));
  } catch {
    // Storage is blocked or full: the ride lasts as long as the page.
  }
}

export function forgetGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked, so there is nothing to forget.
  }
}

export function setAsideBrokenGame(): void {
  try {
    localStorage.setItem(BROKEN_KEY, localStorage.getItem(KEY) ?? '');
  } catch {
    // Nowhere to keep it.
  }
}
