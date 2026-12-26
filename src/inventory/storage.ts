import type { GearPiece } from '../render/riderGear.ts';
import type { ItemKind } from './items.ts';

/** One block of squares inside an item. `x` and `y` place it within the room shown for it. */
export interface GridSpec {
  label?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SlotId = 'jacket' | 'backpack' | 'saddlebagLeft' | 'saddlebagRight' | 'seat';

/** A place on the rider or the bike that holds one item. */
export interface SlotSpec {
  id: SlotId;
  label: string;
  /** Room to show what it holds, open or closed, in squares. */
  w: number;
  h: number;
}

/** In the order they are shown, and filled: a found item goes in the first with room. */
export const SLOTS: readonly SlotSpec[] = [
  { id: 'jacket', label: 'Jacket', w: 9, h: 11 },
  { id: 'backpack', label: 'Backpack', w: 10, h: 16 },
  { id: 'saddlebagLeft', label: 'Left saddlebag', w: 20, h: 12 },
  { id: 'saddlebagRight', label: 'Right saddlebag', w: 20, h: 12 },
  { id: 'seat', label: 'Seat', w: 16, h: 10 },
];

/** What puts each piece of gear on the rider: this item, in its slot. */
export const GEAR_ITEMS: Readonly<Record<GearPiece, ItemKind>> = {
  backpack: 'backpack',
  saddlebagLeft: 'saddlebagLeft',
  saddlebagRight: 'saddlebagRight',
  bedroll: 'bedroll',
};
