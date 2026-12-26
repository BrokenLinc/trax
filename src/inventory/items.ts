import type { GridSpec, SlotId } from './storage.ts';

/** What sort of thing an item is, with the word for several of them. */
export const ITEM_TYPES = {
  bag: { name: 'Bag', many: 'bags' },
  battery: { name: 'Battery', many: 'batteries' },
  bedding: { name: 'Bedding', many: 'bedding' },
  card: { name: 'Card', many: 'cards' },
  clothing: { name: 'Clothing', many: 'clothing' },
  container: { name: 'Container', many: 'containers' },
  food: { name: 'Food', many: 'food' },
  holder: { name: 'Holder', many: 'holders' },
  instrument: { name: 'Instrument', many: 'instruments' },
  key: { name: 'Key', many: 'keys' },
  paper: { name: 'Paper', many: 'papers' },
  tool: { name: 'Tool', many: 'tools' },
} as const;

export type ItemType = keyof typeof ITEM_TYPES;

export const LIQUIDS = {
  water: { name: 'water' },
  gasoline: { name: 'gasoline' },
} as const;

export type Liquid = keyof typeof LIQUIDS;

/** Some of one liquid, in millilitres. Never zero: an empty container has no fill at all. */
export interface Fill {
  liquid: Liquid;
  ml: number;
}

export interface ItemSpec {
  name: string;
  type: ItemType;
  /** Size in squares, about inches, the way it is drawn. A bag's is its size folded, empty. */
  w: number;
  h: number;
  /** The one slot it can be worn or strapped in. */
  slot?: SlotId;
  /** The room inside. A bag's is usable only while it is in its slot. */
  grids?: readonly GridSpec[];
  /**
   * Makes it a holder: it takes only this type, one to a grid, and works
   * wherever it is carried.
   */
  accepts?: ItemType;
  /** How much liquid it holds at most, in millilitres. */
  capacityMl?: number;
  /** What a container has in it when found. */
  found?: Fill;
  /** It can never leave its slot. */
  fixed?: boolean;
}

/** Sprite pixels to a square. */
export const ITEM_PX = 16;

/** Equal places for one item each, in rows. */
function places(count: number, across: number, w: number, h: number): GridSpec[] {
  return Array.from({ length: count }, (_, i) => ({
    x: (i % across) * w,
    y: Math.floor(i / across) * h,
    w,
    h,
  }));
}

const ITEM_SPECS = {
  wallet: {
    name: 'Wallet',
    type: 'holder',
    w: 4,
    h: 3,
    accepts: 'card',
    grids: places(16, 4, 3, 2),
  },
  idCard: { name: 'ID card', type: 'card', w: 3, h: 2 },
  cash: { name: 'Cash', type: 'card', w: 3, h: 2 },
  letter: { name: 'Folded letter', type: 'card', w: 3, h: 2 },
  pocketKnife: { name: 'Pocket knife', type: 'tool', w: 1, h: 4 },
  lighter: { name: 'Lighter', type: 'tool', w: 1, h: 2 },
  keyring: {
    name: 'Key ring',
    type: 'holder',
    w: 2,
    h: 2,
    accepts: 'key',
    grids: places(16, 8, 1, 2),
  },
  bikeKey: { name: 'Motorcycle key', type: 'key', w: 1, h: 2 },
  houseKey: { name: 'House key', type: 'key', w: 1, h: 2 },
  harmonica: { name: 'Harmonica', type: 'instrument', w: 3, h: 1 },
  beans: { name: 'Can of beans', type: 'food', w: 3, h: 4 },
  flashlight: {
    name: 'Flashlight',
    type: 'tool',
    w: 2,
    h: 6,
    accepts: 'battery',
    grids: places(2, 2, 1, 2),
  },
  battery: { name: 'Battery', type: 'battery', w: 1, h: 2 },
  roadMap: { name: 'Road map', type: 'paper', w: 4, h: 8 },
  wrench: { name: 'Wrench', type: 'tool', w: 2, h: 9 },
  canteen: {
    name: 'Canteen',
    type: 'container',
    w: 6,
    h: 8,
    capacityMl: 1000,
    found: { liquid: 'water', ml: 1000 },
  },
  waterBottle: { name: 'Water bottle', type: 'container', w: 3, h: 8, capacityMl: 750 },
  gasCan: {
    name: 'Gas can',
    type: 'container',
    w: 9,
    h: 10,
    capacityMl: 3800,
    found: { liquid: 'gasoline', ml: 3800 },
  },
  toolRoll: { name: 'Tool roll', type: 'tool', w: 11, h: 5 },
  blanket: { name: 'Wool blanket', type: 'bedding', w: 12, h: 8 },
  jacket: {
    name: 'Denim jacket',
    type: 'clothing',
    w: 9,
    h: 11,
    slot: 'jacket',
    fixed: true,
    grids: [
      { label: 'Pocket', x: 0, y: 0, w: 4, h: 5 },
      { label: 'Pocket', x: 5, y: 0, w: 4, h: 5 },
      { label: 'Pocket', x: 0, y: 6, w: 4, h: 5 },
      { label: 'Pocket', x: 5, y: 6, w: 4, h: 5 },
    ],
  },
  backpack: {
    name: 'Backpack',
    type: 'bag',
    w: 10,
    h: 12,
    slot: 'backpack',
    grids: [{ x: 0, y: 0, w: 10, h: 16 }],
  },
  saddlebagLeft: {
    name: 'Left saddlebag',
    type: 'bag',
    w: 14,
    h: 9,
    slot: 'saddlebagLeft',
    grids: [{ x: 0, y: 0, w: 20, h: 12 }],
  },
  saddlebagRight: {
    name: 'Right saddlebag',
    type: 'bag',
    w: 14,
    h: 9,
    slot: 'saddlebagRight',
    grids: [{ x: 0, y: 0, w: 20, h: 12 }],
  },
  // Turned, it fills the whole backpack: the seat is the place for it.
  bedroll: { name: 'Bedroll', type: 'bedding', w: 16, h: 10, slot: 'seat' },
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

/** What is in the rider's pockets at the start. Holders come before what goes in them. */
export const STARTING_ITEMS: readonly ItemKind[] = [
  'wallet',
  'pocketKnife',
  'harmonica',
  'lighter',
  'keyring',
  'idCard',
  'cash',
  'letter',
  'bikeKey',
  'houseKey',
];
