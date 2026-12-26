export interface ItemSpec {
  name: string;
  /** Size in squares, about inches, the way it is drawn. */
  w: number;
  h: number;
}

/** Sprite pixels to a square. */
export const ITEM_PX = 16;

const ITEM_SPECS = {
  wallet: { name: 'Wallet', w: 4, h: 3 },
  pocketKnife: { name: 'Pocket knife', w: 1, h: 4 },
  lighter: { name: 'Lighter', w: 1, h: 2 },
  keys: { name: 'Keys', w: 2, h: 2 },
  harmonica: { name: 'Harmonica', w: 3, h: 1 },
  beans: { name: 'Can of beans', w: 3, h: 4 },
  flashlight: { name: 'Flashlight', w: 2, h: 6 },
  roadMap: { name: 'Road map', w: 4, h: 8 },
  wrench: { name: 'Wrench', w: 2, h: 9 },
  canteen: { name: 'Canteen', w: 6, h: 8 },
  toolRoll: { name: 'Tool roll', w: 11, h: 5 },
  blanket: { name: 'Wool blanket', w: 12, h: 8 },
} as const satisfies Record<string, ItemSpec>;

export type ItemKind = keyof typeof ITEM_SPECS;

export const ITEMS: Readonly<Record<ItemKind, ItemSpec>> = ITEM_SPECS;

export const ITEM_KINDS = Object.keys(ITEM_SPECS) as ItemKind[];

/** From `pnpm item-art`. */
export function itemUrl(kind: ItemKind): string {
  return `/sprites/items/${kind}.png`;
}

/** Clear pixels kept between an item and the edge of its squares. Slim ones can spare less. */
export function itemMargin(kind: ItemKind): number {
  return Math.min(ITEMS[kind].w, ITEMS[kind].h) === 1 ? 2 : 3;
}

/** What is in the rider's pockets at the start. */
export const STARTING_ITEMS: readonly ItemKind[] = [
  'wallet',
  'pocketKnife',
  'harmonica',
  'lighter',
  'keys',
];
