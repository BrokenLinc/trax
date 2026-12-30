import type { GridSpec, SlotId } from './storage.ts';
import type { Fill, SubstanceId } from './substances.ts';

/** What sort of thing an item is, with the word for several of them. */
export const ITEM_TYPES = {
  bag: { name: 'Bag', many: 'bags' },
  battery: { name: 'Battery', many: 'batteries' },
  bedding: { name: 'Bedding', many: 'bedding' },
  candle: { name: 'Candle', many: 'candles' },
  card: { name: 'Card', many: 'cards' },
  clothing: { name: 'Clothing', many: 'clothing' },
  container: { name: 'Container', many: 'containers' },
  food: { name: 'Food', many: 'food' },
  handmade: { name: 'Handmade', many: 'handmade things' },
  holder: { name: 'Holder', many: 'holders' },
  instrument: { name: 'Instrument', many: 'instruments' },
  keepsake: { name: 'Keepsake', many: 'keepsakes' },
  key: { name: 'Key', many: 'keys' },
  bike: { name: 'Part of the bike', many: 'parts' },
  produce: { name: 'Produce', many: 'produce' },
  tackle: { name: 'Tackle', many: 'tackle' },
  scrap: { name: 'Scrap', many: 'scraps' },
  recipe: { name: 'Recipe', many: 'recipes' },
  spare: { name: 'Spare part', many: 'spare parts' },
  place: { name: 'Place', many: 'places' },
  paper: { name: 'Paper', many: 'papers' },
  tool: { name: 'Tool', many: 'tools' },
} as const;

export type ItemType = keyof typeof ITEM_TYPES;

/**
 * `cut` carves what it is dropped on, and dices what goes in a container,
 * `strain` takes what is coarse out of a mixture and keeps it, `open` opens a can,
 * `pry` takes things apart, and
 * `scoop` picks up a little of what it is dropped on.
 */
export type ToolUse = 'cut' | 'strain' | 'open' | 'pry' | 'scoop';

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
  /** Can take the heat of the engine. */
  metal?: boolean;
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
  pocketKnife: { name: 'Pocket knife', price: 14.75, type: 'tool', w: 1, h: 4, use: 'cut' },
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
  beans: { name: 'Can of beans', price: 1.65, type: 'food', w: 3, h: 4, metal: true },
  openBeans: {
    name: 'Open can',
    price: 0.05,
    type: 'container',
    w: 3,
    h: 4,
    capacityMl: 425,
    insideTop: 20,
    found: { beans: 400 },
    metal: true,
  },
  canOpener: { name: 'Can opener', price: 4.5, type: 'tool', w: 2, h: 5, use: 'open' },
  pliers: { name: 'Pliers', price: 8.5, type: 'tool', w: 3, h: 6, use: 'pry' },
  teaspoon: {
    name: 'Teaspoon',
    price: 0.75,
    type: 'tool',
    w: 1,
    h: 5,
    capacityMl: 5,
    rim: 2,
    use: 'scoop',
    metal: true,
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
    metal: true,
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
    metal: true,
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
    metal: true,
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
  cheesecloth: {
    name: 'Cheesecloth',
    price: 2.35,
    type: 'tool',
    w: 4,
    h: 4,
    capacityMl: 200,
    use: 'strain',
  },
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
  // Two cylinders with a road's worth of heat in them: as good as any stove.
  engine: {
    name: 'Engine',
    type: 'bike',
    w: 12,
    h: 5,
    slot: 'engine',
    fixed: true,
    grids: [{ x: 0, y: 0, w: 12, h: 5 }],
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
  tomato: { name: 'Tomato', type: 'produce', w: 3, h: 3, price: 0.35 },
  pumpkin: { name: 'Pumpkin', type: 'produce', w: 9, h: 8, price: 4.75 },
  openPumpkin: {
    name: 'Hollow pumpkin',
    price: 3.25,
    type: 'container',
    w: 9,
    h: 8,
    capacityMl: 2500,
    insideTop: 57,
    // Just as many seeds as a cheesecloth holds.
    found: { pumpkinGoo: 2300, pumpkinSeeds: 200 },
  },
  jackOLantern: {
    name: 'Jack-o’-lantern',
    price: 9.5,
    type: 'handmade',
    w: 9,
    h: 8,
    accepts: 'candle',
    grids: places(1, 1, 2, 3),
  },
  candle: { name: 'Candle', type: 'candle', w: 2, h: 3, price: 0.85 },
  cob: { name: 'Corn cob', type: 'produce', w: 2, h: 5, price: 0.05 },
  cobPipe: { name: 'Corncob pipe', type: 'handmade', w: 4, h: 3, price: 3.25 },
  trout: { name: 'Trout', type: 'food', w: 13, h: 5, price: 7.8 },
  core: { name: 'Apple core', type: 'produce', w: 2, h: 3, price: 0.05 },
  bones: { name: 'Fish bones', type: 'scrap', w: 9, h: 4, price: 0.1 },
  boneHook: { name: 'Bone hook', type: 'tackle', w: 2, h: 3, price: 1.25 },
  tin: { name: 'Scrap of tin', type: 'scrap', w: 3, h: 3, price: 0.4 },
  wire: { name: 'Copper wire', type: 'scrap', w: 3, h: 3, price: 0.6 },
  handLure: { name: 'Handmade lure', type: 'handmade', w: 2, h: 5, price: 4.5 },
  jarLantern: {
    name: 'Jar lantern',
    price: 5.5,
    type: 'handmade',
    w: 4,
    h: 7,
    accepts: 'candle',
    grids: places(1, 1, 2, 3),
  },
  lureRecipe: { name: 'Recipe: a lure', type: 'recipe', w: 3, h: 2 },
  lanternRecipe: { name: 'Recipe: a lantern', type: 'recipe', w: 3, h: 2 },
  butterRecipe: { name: 'Recipe: butter', type: 'recipe', w: 3, h: 2 },
  tinStar: { name: 'Tin star', type: 'keepsake', w: 3, h: 3 },
  lure: { name: 'Fishing lure', type: 'tackle', w: 4, h: 3, price: 5.6 },
  sparkPlug: { name: 'Spark plug', type: 'spare', w: 2, h: 4, price: 6.45 },
  recipeBook: {
    name: 'Notebook',
    unique: true,
    type: 'holder',
    w: 2,
    h: 4,
    accepts: 'recipe',
    grids: places(24, 6, 3, 2),
  },
  pickleRecipe: { name: 'Recipe: pickles', type: 'recipe', w: 3, h: 2, price: 1.5 },
  pickledEggRecipe: { name: 'Recipe: pickled eggs', type: 'recipe', w: 3, h: 2, price: 1.5 },
  chowRecipe: { name: 'Recipe: chow-chow', type: 'recipe', w: 3, h: 2, price: 1.5 },
  ciderRecipe: { name: 'Recipe: cider', type: 'recipe', w: 3, h: 2, price: 1.5 },
  starterRecipe: { name: 'Recipe: sourdough', type: 'recipe', w: 3, h: 2, price: 1.5 },
  breadRecipe: { name: 'Recipe: light bread', type: 'recipe', w: 3, h: 2, price: 1.5 },
  hoecakeRecipe: { name: 'Recipe: hoecakes', type: 'recipe', w: 3, h: 2, price: 1.5 },
  biscuitRecipe: { name: 'Recipe: cathead biscuits', type: 'recipe', w: 3, h: 2, price: 1.5 },
  shortcakeRecipe: { name: 'Recipe: shortcake', type: 'recipe', w: 3, h: 2, price: 1.5 },
  appleButterRecipe: { name: 'Recipe: apple butter', type: 'recipe', w: 3, h: 2, price: 1.5 },
  pumpkinButterRecipe: { name: 'Recipe: pumpkin butter', type: 'recipe', w: 3, h: 2, price: 1.5 },
  seedsRecipe: { name: 'Recipe: parched seeds', type: 'recipe', w: 3, h: 2, price: 1.5 },
  popcornRecipe: { name: 'Recipe: popcorn', type: 'recipe', w: 3, h: 2, price: 1.5 },
  coffeeRecipe: { name: 'Recipe: motor mud', type: 'recipe', w: 3, h: 2, price: 1.5 },
  saltFishRecipe: { name: 'Recipe: salt fish', type: 'recipe', w: 3, h: 2, price: 1.5 },
  foilRecipe: { name: 'Recipe: tin-blanket trout', type: 'recipe', w: 3, h: 2, price: 1.5 },
  beansRecipe: { name: 'Recipe: hot beans', type: 'recipe', w: 3, h: 2, price: 1.5 },
  foil: { name: 'Sheet of foil', type: 'scrap', w: 4, h: 4, price: 0.35, metal: true },
  foilTrout: { name: 'Trout in foil', type: 'food', w: 11, h: 4, price: 8.5, metal: true },
  foilSupper: { name: 'Foil supper', type: 'food', w: 11, h: 4, price: 13.5, metal: true },
  burntLump: { name: 'Burnt lump', type: 'scrap', w: 4, h: 3, metal: true },
  tornCan: { name: 'Burst can', type: 'scrap', w: 5, h: 5, price: 0.1, metal: true },
  cucumber: { name: 'Cucumber', type: 'produce', w: 2, h: 6, price: 0.4 },
  egg: { name: 'Egg', type: 'produce', w: 2, h: 2, price: 0.25 },
  coffeeCan: {
    name: 'Coffee can',
    price: 1.5,
    type: 'container',
    w: 4,
    h: 5,
    capacityMl: 1000,
    insideTop: 24,
    found: { coffeeGrounds: 400 },
    metal: true,
  },
  vinegarBottle: {
    name: 'Vinegar bottle',
    price: 0.9,
    type: 'container',
    w: 3,
    h: 7,
    capacityMl: 500,
    insideTop: 46,
    found: { vinegar: 450 },
  },
  sugarBag: {
    name: 'Sugar bag',
    price: 0.4,
    type: 'container',
    w: 4,
    h: 5,
    capacityMl: 800,
    insideTop: 20,
    found: { sugar: 600 },
  },
  jellyJar: {
    name: 'Jelly jar',
    price: 1.6,
    type: 'container',
    w: 3,
    h: 4,
    capacityMl: 250,
    insideTop: 30,
  },
  gallonJug: {
    name: 'Gallon jug',
    price: 6.25,
    type: 'container',
    w: 7,
    h: 9,
    capacityMl: 3800,
    insideTop: 48,
  },
  bedroll: { name: 'Bedroll', price: 35, type: 'bedding', w: 12, h: 5, slot: 'seat' },
} as const satisfies Record<string, ItemSpec>;

export type ItemKind = keyof typeof ITEM_SPECS;

export const ITEMS: Readonly<Record<ItemKind, ItemSpec>> = ITEM_SPECS;

export const ITEM_KINDS = Object.keys(ITEM_SPECS) as ItemKind[];

export interface Making {
  by: ToolUse;
  into: ItemKind;
  /** What else comes of it. */
  leaves?: readonly ItemKind[];
}

/**
 * What a tool makes of something. Two kinds, not one with a flag: all there is
 * to know about an item hangs on its kind, and an open can has another
 * picture, type and use. The item itself stays the same one.
 */
export const MADE: Readonly<Partial<Record<ItemKind, Making>>> = {
  beans: { by: 'open', into: 'openBeans' },
  pumpkin: { by: 'cut', into: 'openPumpkin' },
  openPumpkin: { by: 'cut', into: 'jackOLantern' },
  cob: { by: 'cut', into: 'cobPipe' },
  bones: { by: 'cut', into: 'boneHook' },
  openBeans: { by: 'pry', into: 'tin' },
  tornCan: { by: 'pry', into: 'tin' },
  flashlight: { by: 'pry', into: 'wire', leaves: ['tin'] },
  // Whatever was put together comes apart again.
  handLure: { by: 'pry', into: 'boneHook', leaves: ['tin'] },
  jarLantern: { by: 'pry', into: 'glassJar', leaves: ['wire'] },
};

/** Two things that go together to make a third, whichever is put on the other. */
export const JOINED: ReadonlyArray<{ of: readonly [ItemKind, ItemKind]; into: ItemKind }> = [
  { of: ['boneHook', 'tin'], into: 'handLure' },
  { of: ['glassJar', 'wire'], into: 'jarLantern' },
  { of: ['trout', 'foil'], into: 'foilTrout' },
];

interface Written {
  /** The way whoever wrote it talks. */
  note: string;
  /** The way the rider would put it. */
  plain?: string;
  from: readonly ItemKind[];
  into?: ItemKind;
}

/**
 * What is on a recipe card, in somebody's own hand, and pictures of what it
 * takes. Cards unlock nothing: they tell of what could be done all along.
 */
export const WRITTEN: Readonly<Partial<Record<ItemKind, Written>>> = {
  lureRecipe: {
    note: 'Whittle a hook from fish bones. Hang a scrap of tin on it. Trout can’t help themselves.',
    from: ['boneHook', 'tin'],
    plain: 'A bone hook and a scrap of tin.',
    into: 'handLure',
  },
  lanternRecipe: {
    note: 'Copper wire round an empty jar. Candle inside. Mind your eyebrows.',
    from: ['glassJar', 'wire', 'candle'],
    plain: 'A glass jar and copper wire, with a candle in it.',
    into: 'jarLantern',
  },
  butterRecipe: {
    note: 'Cream in a jar, room left to slosh. Then the worst road you can find. Don’t stop when it’s whipped.',
    plain: 'Cream in a jar with room to slosh, in a bag on a rough road.',
    from: ['glassJar', 'saddlebagRight'],
  },
  pickleRecipe: {
    note: 'Cukes, cut up. Spoon of salt. THEN drown ’em in sour. Shut the jar and leave it be till tomorrow.',
    plain: 'Sliced cucumber, a teaspoon of salt, and vinegar to fill the jar. A day.',
    from: ['cucumber', 'vinegarBottle', 'saltBox'],
  },
  pickledEggRecipe: {
    note: 'Boil your cackleberries hard. Then a spoon of salt and drown ’em in sour, same as you would a cuke.',
    plain: 'Boiled eggs, a teaspoon of salt, and vinegar to fill the jar. A day.',
    from: ['egg', 'vinegarBottle', 'saltBox'],
  },
  chowRecipe: {
    note: 'Mess of maters, same of roastin’ ears off the cob, spoon of salt, and sour to the top. It ain’t chow-chow till tomorrow.',
    plain: 'Diced tomato, corn, a teaspoon of salt, and vinegar to fill the jar. A day.',
    from: ['tomato', 'corn', 'vinegarBottle', 'saltBox'],
  },
  ciderRecipe: {
    note: 'Chop some windfalls into branch water. Forget about it. Forget too long and it’ll turn on you.',
    plain: 'Diced apple and water, the same of each. A day in a jar. Two more and it is vinegar.',
    from: ['apple', 'waterBottle'],
  },
  starterRecipe: {
    note: 'Flour and branch water, even up. By tomorrow it’ll be breathin’. Don’t be scared. Feed it.',
    plain: 'Flour and water, the same of each. A day in a jar.',
    from: ['flourSack', 'waterBottle'],
  },
  breadRecipe: {
    note: 'Light bread: one glug of the live stuff to three of flour. On the motor till it smells like Sunday.',
    plain: 'One part sourdough starter to three of flour. On the engine.',
    from: ['flourSack', 'engine'],
  },
  hoecakeRecipe: {
    note: 'Flour, not quite so much water, somethin’ hot. Used to be a hoe. Motor’ll do.',
    plain: 'Three parts flour to two of water. On the engine.',
    from: ['flourSack', 'waterBottle', 'engine'],
  },
  biscuitRecipe: {
    note: 'Catheads: three of flour, two of what’s left when the butter comes, one of the butter. Hot motor. No cats.',
    plain: 'Three parts flour, two of buttermilk, one of butter. On the engine.',
    from: ['flourSack', 'glassJar', 'engine'],
  },
  shortcakeRecipe: {
    note: 'Catheads, whipped cream, chopped apple. No cookin’. Just don’t let anybody see you do it.',
    plain: 'Three parts biscuit, one of whipped cream, one of diced apple.',
    from: ['apple', 'glassJar'],
  },
  appleButterRecipe: {
    note: 'Apples cut small, sweetenin’, and the motor. Ain’t a lick of butter in it. Don’t ask me.',
    plain: 'Four parts diced apple to one of sugar. On the engine.',
    from: ['apple', 'sugarBag', 'engine'],
  },
  pumpkinButterRecipe: {
    note: 'Don’t you throw out them punkin guts. Sweetenin’, and the motor.',
    plain: 'Five parts pumpkin goo to one of sugar. On the engine.',
    from: ['pumpkin', 'sugarBag', 'engine'],
  },
  seedsRecipe: {
    note: 'Fish your seeds out of the guts with a rag. Salt ’em. Parch ’em. Spit the shells at somebody.',
    plain: 'Pumpkin seeds and a teaspoon of salt. On the engine.',
    from: ['pumpkin', 'saltBox', 'engine'],
  },
  popcornRecipe: {
    note: 'Let your corn go hard as gravel, a day’ll do it. Dab of butter, tin can, hot motor. Stand back.',
    plain: 'Corn kernels kept dry for a day, and a little butter. On the engine.',
    from: ['corn', 'coffeeCan', 'engine'],
  },
  coffeeRecipe: {
    note: 'Motor mud. Water right in the can on top of the grounds, and heat it. Strain it through a rag or your teeth.',
    plain: 'Coffee grounds and plenty of water. On the engine.',
    from: ['coffeeCan', 'waterBottle', 'engine'],
  },
  saltFishRecipe: {
    note: 'Put your fish up in salt, one to five. It’ll outlast you. It’ll outlast the jar.',
    plain: 'Five parts trout fillets to one of salt. A day in a jar.',
    from: ['trout', 'saltBox'],
  },
  foilRecipe: {
    note: 'Tuck a trout in a tin blanket and lay it ’tween the jugs. Don’t dawdle, or you’ll be eatin’ coal.',
    plain: 'Trout, wrapped in foil. On the engine, but not for long.',
    from: ['trout', 'foil', 'engine'],
  },
  beansRecipe: {
    note: 'Open the airtight FIRST. FIRST. Then set it on the motor. Ask me how I know.',
    plain: 'Beans, in an open can. On the engine.',
    from: ['canOpener', 'beans', 'engine'],
  },
  tinStar: { note: '“Deputy.” The pin is bent and the name has worn off.', from: [] },
};

/** What goes into a container in pieces, for a rider with a knife, and what is left over. */
export const DICED: Readonly<
  Partial<Record<ItemKind, { fill: Fill; leaves?: ItemKind; whole?: true }>>
> = {
  tomato: { fill: { tomato: 150 } },
  apple: { fill: { apple: 160 }, leaves: 'core' },
  core: { fill: { appleSeeds: 5 } },
  trout: { fill: { fish: 400 }, leaves: 'bones' },
  corn: { fill: { kernels: 120 }, leaves: 'cob' },
  cucumber: { fill: { cucumberSlices: 150 } },
  // Goes in as it is.
  egg: { fill: { eggs: 50 }, whole: true },
};

/** What the rider writes down the first time something comes out right, by what it was. */
export const TEACHES: Readonly<Partial<Record<ItemKind | SubstanceId, ItemKind>>> = {
  handLure: 'lureRecipe',
  jarLantern: 'lanternRecipe',
  butter: 'butterRecipe',
  pickles: 'pickleRecipe',
  pickledEggs: 'pickledEggRecipe',
  chowChow: 'chowRecipe',
  cider: 'ciderRecipe',
  starter: 'starterRecipe',
  bread: 'breadRecipe',
  flatbread: 'hoecakeRecipe',
  biscuits: 'biscuitRecipe',
  shortcake: 'shortcakeRecipe',
  appleButter: 'appleButterRecipe',
  pumpkinButter: 'pumpkinButterRecipe',
  roastedSeeds: 'seedsRecipe',
  popcorn: 'popcornRecipe',
  coffee: 'coffeeRecipe',
  saltFish: 'saltFishRecipe',
  foilSupper: 'foilRecipe',
  hotBeans: 'beansRecipe',
};

/** From `pnpm item-art`. `bare` is the money clip with nothing in it, or a lantern with no candle. */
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
  'engine',
  'wallet',
  'pocketKnife',
  'lighter',
  'keyring',
  'teaspoon',
  'recipeBook',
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
