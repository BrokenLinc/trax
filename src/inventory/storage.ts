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

export type SlotId =
  | 'jacket'
  | 'backpack'
  | 'saddlebagLeft'
  | 'saddlebagRight'
  | 'seat'
  | 'tank'
  | 'floor'
  | 'shelf'
  | 'counter';

/** Slots for what belongs to a place, not to the rider. */
export type PlaceSlot = 'floor' | 'shelf' | 'counter';

/** A place on the rider, the bike or the ground that holds one item. */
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
  { id: 'tank', label: 'Gas tank', w: 16, h: 5 },
  { id: 'floor', label: 'Floor', w: 16, h: 10 },
  { id: 'shelf', label: 'Shelf', w: 20, h: 14 },
  { id: 'counter', label: 'Counter', w: 16, h: 14 },
];

/** What puts each piece of gear on the rider: this item, in its slot. */
export const GEAR_ITEMS: Readonly<Record<GearPiece, ItemKind>> = {
  backpack: 'backpack',
  saddlebagLeft: 'saddlebagLeft',
  saddlebagRight: 'saddlebagRight',
  bedroll: 'bedroll',
};
