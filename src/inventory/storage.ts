import type { GearPiece, RiderGear } from '../render/riderGear.ts';

/**
 * Everywhere the rider can keep things. One square is about one inch.
 *
 * `x` and `y` place each grid on the sheet the inventory screen shows. The
 * sizes tile it exactly: the backpack over the four pockets makes one column,
 * the two saddlebags the other. That is why the pockets, four by five, lie on
 * their side here. Items turn, so it changes nothing about what fits.
 */
export interface StorageSpec {
  id: StorageId;
  label: string;
  w: number;
  h: number;
  x: number;
  y: number;
  /** The gear that brings this storage, or null for what the rider always has. */
  gear: GearPiece | null;
}

export type StorageId =
  | 'pocket1'
  | 'pocket2'
  | 'pocket3'
  | 'pocket4'
  | 'backpack'
  | 'saddlebagLeft'
  | 'saddlebagRight';

/** In filling order: a found item goes in the first of these with room. */
export const STORAGE: readonly StorageSpec[] = [
  { id: 'pocket1', label: 'Pocket', w: 5, h: 4, x: 0, y: 16, gear: null },
  { id: 'pocket2', label: 'Pocket', w: 5, h: 4, x: 5, y: 16, gear: null },
  { id: 'pocket3', label: 'Pocket', w: 5, h: 4, x: 0, y: 20, gear: null },
  { id: 'pocket4', label: 'Pocket', w: 5, h: 4, x: 5, y: 20, gear: null },
  { id: 'backpack', label: 'Backpack', w: 10, h: 16, x: 0, y: 0, gear: 'backpack' },
  {
    id: 'saddlebagLeft',
    label: 'Left saddlebag',
    w: 20,
    h: 12,
    x: 10,
    y: 0,
    gear: 'saddlebagLeft',
  },
  {
    id: 'saddlebagRight',
    label: 'Right saddlebag',
    w: 20,
    h: 12,
    x: 10,
    y: 12,
    gear: 'saddlebagRight',
  },
];

/** The sheet all storage packs into, in squares. */
export const SHEET = { w: 30, h: 24 } as const;

/** The storage that comes with this gear, pockets included. */
export function carriedStorage(gear: Readonly<RiderGear>): StorageSpec[] {
  return STORAGE.filter((s) => s.gear === null || gear[s.gear]);
}
