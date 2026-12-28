import type { GridSpec, SlotId } from './storage.ts';
import type { Fill, SubstanceId } from './substances.ts';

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
  bike: { name: 'Part of the bike', many: 'parts' },
  produce: { name: 'Produce', many: 'produce' },
  tackle: { name: 'Tackle', many: 'tackle' },
  spare: { name: 'Spare part', many: 'spare parts' },
  place: { name: 'Place', many: 'places' },
  paper: { name: 'Paper', many: 'papers' },
  tool: { name: 'Tool', many: 'tools' },
} as const;

export type ItemType = keyof typeof ITEM_TYPES;

/**
 * `strain` takes what is coarse out of a liquid, `open` opens a can, and
 * `scoop` picks up a little of what it is dropped on.
 */
export type ToolUse = 'strain' | 'open' | 'scoop';

export interface ItemSpec {
  name: string;
  type: ItemType;
  /** Size in squares, about inches, the way it is drawn. A bag's is its size folded, empty. */
  w: number;
  h: number;
  /**
   * The squares it really covers, a row to a string, `#` for each. Others can
   * tuck into the rest. Left out when it covers them all.
   */
  shape?: readonly string[];
  /** The one slot it can be worn or strapped in. */
  slot?: SlotId;
  /** The room inside. A bag's is usable only while it is in its slot. */
  grids?: readonly GridSpec[];
  /**
   * Makes it a holder: it takes only this type, one to a grid, and works
   * wherever it is carried.
   */
  accepts?: ItemType;
  /** How much it holds of anything that pours, in millilitres. */
  capacityMl?: number;
  /** Sprite pixels from the top to where its insides start, under the neck or lid. */
  insideTop?: number;
  /** The only thing a container takes. Anything goes in one without it. */
  only?: SubstanceId;
  /** Shows its hollow insides when empty too, so a dry one can't pass for a full one. */
  gauge?: boolean;
  /** What a container has in it when found. */
  found?: Fill;
  /** Sprite pixels of it left showing round its insides, where the usual is too much. */
  rim?: number;
  /** What it does when dropped on the right thing. */
  use?: ToolUse;
  /** What it is worth, empty: dollars, with the cents after the point. Nobody trades in things without one. */
  price?: number;
  /** There is only ever one, and the rider never parts with it. */
  unique?: boolean;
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
    price: 12.5,
    type: 'holder',
    w: 4,
    h: 3,
    accepts: 'card',
    grids: places(16, 4, 3, 2),
  },
  idCard: { name: 'ID card', type: 'card', w: 3, h: 2 },
  cash: { name: 'Money clip', type: 'card', w: 3, h: 2, unique: true },
  letter: { name: 'Folded letter', type: 'card', w: 3, h: 2 },
  pocketKnife: { name: 'Pocket knife', price: 14.75, type: 'tool', w: 1, h: 4 },
  lighter: { name: 'Lighter', price: 2.25, type: 'tool', w: 1, h: 2 },
  keyring: {
    name: 'Key ring',
    unique: true,
    type: 'holder',
    w: 2,
    h: 2,
    accepts: 'key',
    grids: places(16, 8, 1, 2),
  },
  bikeKey: { name: 'Motorcycle key', type: 'key', w: 1, h: 2, unique: true },
  houseKey: { name: 'House key', type: 'key', w: 1, h: 2 },
  harmonica: { name: 'Harmonica', price: 17.95, type: 'instrument', w: 3, h: 1 },
  beans: { name: 'Can of beans', price: 1.65, type: 'food', w: 3, h: 4 },
  openBeans: {
    name: 'Open can',
    type: 'container',
    w: 3,
    h: 4,
    capacityMl: 425,
    insideTop: 20,
    found: { beans: 400 },
  },
  canOpener: { name: 'Can opener', price: 4.5, type: 'tool', w: 2, h: 5, use: 'open' },
  teaspoon: {
    name: 'Teaspoon',
    price: 0.75,
    type: 'tool',
    w: 1,
    h: 5,
    capacityMl: 5,
    rim: 2,
    use: 'scoop',
  },
  teacup: {
    name: 'Teacup',
    price: 3.5,
    type: 'container',
    w: 3,
    h: 3,
    capacityMl: 180,
    insideTop: 16,
  },
  flashlight: {
    name: 'Flashlight',
    price: 13.95,
    type: 'tool',
    w: 2,
    h: 6,
    accepts: 'battery',
    grids: places(2, 2, 1, 2),
  },
  battery: { name: 'Battery', price: 1.25, type: 'battery', w: 1, h: 2 },
  roadMap: { name: 'Road map', price: 4.95, type: 'paper', w: 4, h: 8 },
  wrench: { name: 'Wrench', price: 11.5, type: 'tool', w: 2, h: 9 },
  canteen: {
    name: 'Canteen',
    price: 13.75,
    type: 'container',
    w: 6,
    h: 8,
    // Its shoulders slope away from the neck.
    shape: ['..##..', '.####.', '######', '######', '######', '######', '######', '######'],
    capacityMl: 1000,
    insideTop: 34,
    // Not quite full, so there is room to stir something in.
    found: { water: 750 },
  },
  waterBottle: {
    name: 'Water bottle',
    price: 7.95,
    type: 'container',
    w: 3,
    h: 6,
    capacityMl: 500,
    insideTop: 22,
  },
  glassJar: {
    name: 'Glass jar',
    price: 2.4,
    type: 'container',
    w: 4,
    h: 6,
    capacityMl: 500,
    insideTop: 23,
  },
  mug: {
    name: 'Tin mug',
    price: 3.85,
    type: 'container',
    w: 4,
    h: 4,
    capacityMl: 350,
    insideTop: 19,
  },
  gasCan: {
    name: 'Gas can',
    price: 12.25,
    type: 'container',
    w: 9,
    h: 10,
    capacityMl: 3800,
    insideTop: 40,
    found: { gasoline: 3800 },
  },
  teaTin: {
    name: 'Tea tin',
    price: 2.75,
    type: 'container',
    w: 3,
    h: 4,
    capacityMl: 120,
    insideTop: 15,
    found: { teaLeaves: 60 },
  },
  saltBox: {
    name: 'Salt',
    price: 0.6,
    type: 'container',
    w: 3,
    h: 5,
    capacityMl: 400,
    insideTop: 16,
    found: { salt: 300 },
  },
  flourSack: {
    name: 'Flour sack',
    price: 0.9,
    type: 'container',
    w: 5,
    h: 7,
    capacityMl: 1500,
    insideTop: 27,
    found: { flour: 1200 },
  },
  sandbag: {
    name: 'Sandbag',
    price: 1.5,
    type: 'container',
    w: 5,
    h: 5,
    capacityMl: 1000,
    insideTop: 24,
    found: { sand: 800 },
  },
  glueBottle: {
    name: 'Glue',
    price: 0.85,
    type: 'container',
    w: 2,
    h: 5,
    capacityMl: 120,
    insideTop: 30,
    found: { glue: 100 },
  },
  cheesecloth: { name: 'Cheesecloth', price: 2.35, type: 'tool', w: 4, h: 4, use: 'strain' },
  toolRoll: { name: 'Tool roll', price: 44.5, type: 'tool', w: 11, h: 5 },
  blanket: { name: 'Wool blanket', price: 19.95, type: 'bedding', w: 12, h: 8 },
  jacket: {
    name: 'Denim jacket',
    type: 'clothing',
    w: 9,
    h: 11,
    slot: 'jacket',
    fixed: true,
    grids: [
      { label: 'Pocket', x: 1, y: 0, w: 3, h: 4 },
      { label: 'Pocket', x: 5, y: 0, w: 3, h: 4 },
      { label: 'Pocket', x: 1, y: 5, w: 3, h: 6 },
      { label: 'Pocket', x: 5, y: 5, w: 3, h: 6 },
    ],
  },
  backpack: {
    name: 'Backpack',
    price: 54.95,
    type: 'bag',
    w: 10,
    h: 12,
    slot: 'backpack',
    // As tall as the saddlebags beside it when open.
    grids: [{ x: 0, y: 0, w: 13, h: 12 }],
  },
  saddlebagLeft: {
    name: 'Left saddlebag',
    price: 69.5,
    type: 'bag',
    w: 14,
    h: 9,
    slot: 'saddlebagLeft',
    grids: [{ x: 0, y: 0, w: 20, h: 12 }],
  },
  saddlebagRight: {
    name: 'Right saddlebag',
    price: 69.5,
    type: 'bag',
    w: 14,
    h: 9,
    slot: 'saddlebagRight',
    grids: [{ x: 0, y: 0, w: 20, h: 12 }],
  },
  gasTank: {
    name: 'Gas tank',
    type: 'bike',
    w: 10,
    h: 5,
    slot: 'tank',
    fixed: true,
    // Two gas cans and a bit.
    capacityMl: 8000,
    insideTop: 20,
    only: 'gasoline',
    gauge: true,
    found: { gasoline: 8000 },
  },
  // What is lying about in a place being searched, or left there.
  floor: {
    name: 'Floor',
    type: 'place',
    w: 32,
    // Tall enough for a backpack to stand on.
    h: 12,
    slot: 'floor',
    fixed: true,
    grids: [{ x: 0, y: 0, w: 32, h: 12 }],
  },
  // A shop's goods, and the counter where they and the rider's things meet.
  shelf: {
    name: 'Shelf',
    type: 'place',
    w: 32,
    // Tall enough for the biggest things on their sides.
    h: 10,
    slot: 'shelf',
    fixed: true,
    grids: [{ x: 0, y: 0, w: 32, h: 10 }],
  },
  counter: {
    name: 'Counter',
    type: 'place',
    w: 32,
    h: 10,
    slot: 'counter',
    fixed: true,
    grids: [{ x: 0, y: 0, w: 32, h: 10 }],
  },
  apple: { name: 'Apple', type: 'produce', w: 3, h: 3, price: 0.35 },
  corn: { name: 'Ear of corn', type: 'produce', w: 3, h: 5, price: 0.25 },
  pumpkin: { name: 'Pumpkin', type: 'produce', w: 9, h: 8, price: 4.75 },
  trout: { name: 'Trout', type: 'food', w: 13, h: 5, price: 7.8 },
  lure: { name: 'Fishing lure', type: 'tackle', w: 4, h: 3, price: 5.6 },
  sparkPlug: { name: 'Spark plug', type: 'spare', w: 2, h: 4, price: 6.45 },
  // Too long for a backpack: the seat is the place for it.
  bedroll: { name: 'Bedroll', price: 35, type: 'bedding', w: 16, h: 10, slot: 'seat' },
} as const satisfies Record<string, ItemSpec>;

export type ItemKind = keyof typeof ITEM_SPECS;

export const ITEMS: Readonly<Record<ItemKind, ItemSpec>> = ITEM_SPECS;

export const ITEM_KINDS = Object.keys(ITEM_SPECS) as ItemKind[];

/**
 * What a sealed thing turns into when opened. Two kinds, not one with a flag:
 * all there is to know about an item hangs on its kind, and an open can has
 * another picture, type and use. The item itself stays the same one.
 */
export const OPENED: Readonly<Partial<Record<ItemKind, ItemKind>>> = { beans: 'openBeans' };

/** From `pnpm item-art`. `bare` is the money clip with nothing in it. */
export function itemUrl(kind: ItemKind, bare = false): string {
  return `/sprites/items/${kind}${bare ? 'Bare' : ''}.png`;
}

/** Clear pixels kept between an item and the edge of its squares. Slim ones can spare less. */
export function itemMargin(kind: ItemKind): number {
  return Math.min(ITEMS[kind].w, ITEMS[kind].h) === 1 ? 2 : 3;
}

/** What the rider has at the start: a full tank, and what is in the pockets. Holders come before what goes in them. */
export const STARTING_ITEMS: readonly ItemKind[] = [
  'gasTank',
  'wallet',
  'pocketKnife',
  'lighter',
  'keyring',
  'teaspoon',
  'waterBottle',
  'idCard',
  'cash',
  'letter',
  'bikeKey',
  'houseKey',
];

/** Ground, shelves and counters: they hold things, but nobody carries them. */
export function isPlace(kind: ItemKind): boolean {
  return ITEMS[kind].type === 'place';
}
