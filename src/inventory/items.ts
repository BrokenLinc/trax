import { SHAPES } from './shapes.ts';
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
  roadkill: { name: 'Roadkill', many: 'roadkill' },
  hide: { name: 'Hides and horn', many: 'hides' },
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
 * `pry` takes things apart, `turn` undoes what is bolted on, and
 * `scoop` picks up a little of what it is dropped on.
 */
export type ToolUse = 'cut' | 'strain' | 'open' | 'pry' | 'turn' | 'scoop';

/** What a thing sounds like when it is played, or shaken. */
export type Tune = 'harmonica' | 'banjo' | 'rattle' | 'chime';

export interface ItemSpec {
  name: string;
  type: ItemType;
  /** Size in squares, about inches, the way it is drawn. A bag's is its size folded, empty. */
  w: number;
  h: number;
  /**
   * The squares it really covers, a row to a string, `#` for each. Others can
   * tuck into the rest. Left out when it covers them all. Measured off its
   * picture by `pnpm item-art`, never written by hand.
   */
  shape?: readonly string[];
  /** Where it can be worn or strapped on, the first choice first. */
  slots?: readonly SlotId[];
  /** The room inside. A bag's is usable only while it is in its slot. */
  grids?: readonly GridSpec[];
  /**
   * Makes it a holder: it takes only this type, one to a grid, and works
   * wherever it is carried.
   */
  accepts?: ItemType;
  /** Things lie any way they fit in its room, not one to a grid. */
  loose?: boolean;
  /** Its size rolled up in its slot, where it has a picture of its own. */
  rolled?: { w: number; h: number };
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
  /** How many times it can be used before it is gone. Once, or forever, without it. */
  uses?: number;
  /** It gets smaller as it is used. */
  dwindles?: boolean;
  /** What it is worth, empty: dollars, with the cents after the point. Nobody trades in things without one. */
  price?: number;
  /** Can go on one of the bike's hooks. */
  hangs?: boolean;
  sounds?: Tune;
  /** Nobody can be near it for long. */
  reeks?: boolean;
  /** Too big to pick up, but it can be worked on where it lies. */
  heavy?: boolean;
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
  harmonica: {
    name: 'Harmonica',
    price: 17.95,
    type: 'instrument',
    w: 3,
    h: 1,
    sounds: 'harmonica',
  },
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
  shotGlass: {
    name: 'Shot glass',
    price: 1.25,
    type: 'container',
    w: 2,
    h: 2,
    capacityMl: 60,
    insideTop: 7,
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
  wrench: { name: 'Wrench', price: 11.5, type: 'tool', w: 2, h: 9, use: 'turn' },
  canteen: {
    name: 'Canteen',
    price: 13.75,
    type: 'container',
    w: 6,
    h: 8,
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
  toolRoll: {
    name: 'Tool roll',
    price: 44.5,
    type: 'holder',
    w: 11,
    h: 5,
    slots: ['seat'],
    accepts: 'tool',
    loose: true,
    // All of the seat, unrolled.
    grids: [{ x: 0, y: 0, w: 12, h: 5 }],
  },
  blanket: {
    name: 'Wool blanket',
    price: 19.95,
    type: 'bedding',
    w: 12,
    h: 8,
    slots: ['seat'],
    rolled: { w: 12, h: 5 },
  },
  jacket: {
    name: 'Denim jacket',
    type: 'clothing',
    w: 9,
    h: 11,
    slots: ['jacket'],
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
    slots: ['backpack'],
    // As tall as the saddlebags beside it when open.
    grids: [{ x: 0, y: 0, w: 13, h: 12 }],
  },
  saddlebag: {
    name: 'Saddlebag',
    price: 69.5,
    type: 'bag',
    w: 14,
    h: 9,
    slots: ['saddlebagLeft', 'saddlebagRight'],
    grids: [{ x: 0, y: 0, w: 20, h: 12 }],
  },
  gasTank: {
    name: 'Gas tank',
    type: 'bike',
    w: 10,
    h: 5,
    slots: ['tank'],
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
    slots: ['engine'],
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
    slots: ['floor'],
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
    slots: ['shelf'],
    fixed: true,
    grids: [{ x: 0, y: 0, w: 32, h: 10 }],
  },
  counter: {
    name: 'Counter',
    type: 'place',
    w: 32,
    h: 10,
    slots: ['counter'],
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
    grids: places(36, 6, 3, 2),
  },
  pickleRecipe: { name: 'Recipe: pickles', type: 'recipe', w: 3, h: 2, price: 1.5 },
  pickledEggRecipe: { name: 'Recipe: pickled eggs', type: 'recipe', w: 3, h: 2, price: 1.5 },
  chowRecipe: { name: 'Recipe: chow-chow', type: 'recipe', w: 3, h: 2, price: 1.5 },
  ciderRecipe: { name: 'Recipe: cider', type: 'recipe', w: 3, h: 2, price: 1.5 },
  starterRecipe: { name: 'Recipe: sourdough', type: 'recipe', w: 3, h: 2, price: 1.5 },
  breadRecipe: { name: 'Recipe: bread', type: 'recipe', w: 3, h: 2, price: 1.5 },
  hoecakeRecipe: { name: 'Recipe: hoecakes', type: 'recipe', w: 3, h: 2, price: 1.5 },
  biscuitRecipe: { name: 'Recipe: biscuits', type: 'recipe', w: 3, h: 2, price: 1.5 },
  shortcakeRecipe: { name: 'Recipe: shortcake', type: 'recipe', w: 3, h: 2, price: 1.5 },
  appleButterRecipe: { name: 'Recipe: apple butter', type: 'recipe', w: 3, h: 2, price: 1.5 },
  pumpkinButterRecipe: { name: 'Recipe: pumpkin butter', type: 'recipe', w: 3, h: 2, price: 1.5 },
  seedsRecipe: { name: 'Recipe: roasted seeds', type: 'recipe', w: 3, h: 2, price: 1.5 },
  popcornRecipe: { name: 'Recipe: popcorn', type: 'recipe', w: 3, h: 2, price: 1.5 },
  coffeeRecipe: { name: 'Recipe: coffee', type: 'recipe', w: 3, h: 2, price: 1.5 },
  saltFishRecipe: { name: 'Recipe: salt fish', type: 'recipe', w: 3, h: 2, price: 1.5 },
  foilRecipe: { name: 'Recipe: trout in foil', type: 'recipe', w: 3, h: 2, price: 1.5 },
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
    w: 3,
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
  bedroll: { name: 'Bedroll', price: 35, type: 'bedding', w: 12, h: 5, slots: ['seat'] },
  squirrel: { name: 'Dead squirrel', type: 'roadkill', w: 5, h: 3, price: 0.75 },
  raccoon: { name: 'Dead raccoon', type: 'roadkill', w: 7, h: 4, price: 3 },
  skunk: { name: 'Dead skunk', type: 'roadkill', w: 6, h: 3, price: 1, reeks: true },
  rattlesnake: { name: 'Dead rattlesnake', type: 'roadkill', w: 5, h: 4, price: 4 },
  porcupine: { name: 'Dead porcupine', type: 'roadkill', w: 6, h: 4, price: 0.6 },
  antler: { name: 'Shed antler', type: 'hide', w: 5, h: 4, price: 3.8, hangs: true },
  rawPelt: { name: 'Raw pelt', type: 'hide', w: 4, h: 5, price: 4 },
  wetPelt: { name: 'Pelt, tanning', type: 'hide', w: 4, h: 5, price: 4 },
  tannedPelt: { name: 'Tanned pelt', type: 'hide', w: 4, h: 5, price: 14 },
  squirrelTail: { name: 'Squirrel tail', type: 'hide', w: 2, h: 4, price: 2, hangs: true },
  raccoonTail: { name: 'Raccoon tail', type: 'hide', w: 2, h: 4, price: 3.5, hangs: true },
  rattle: { name: 'Rattle', type: 'hide', w: 1, h: 3, price: 4.5, hangs: true, sounds: 'rattle' },
  snakeskin: { name: 'Snakeskin', type: 'hide', w: 1, h: 4, price: 5 },
  quills: { name: 'Quills', type: 'hide', w: 2, h: 4, price: 0.7 },
  smallBones: { name: 'Small bones', type: 'scrap', w: 3, h: 3, price: 0.3 },
  bigBones: { name: 'Big bones', type: 'scrap', w: 3, h: 3, price: 0.6 },
  boneHandle: { name: 'Bone handle', type: 'spare', w: 1, h: 3, price: 4 },
  needle: { name: 'Needle', type: 'tool', w: 1, h: 3, price: 0.8 },
  threadedNeedle: { name: 'Threaded needle', type: 'tool', w: 1, h: 3, price: 1.3, uses: 5 },
  twine: { name: 'Ball of twine', type: 'spare', w: 2, h: 2, price: 1.2, uses: 20, dwindles: true },
  glassEye: { name: 'Glass eye', type: 'spare', w: 1, h: 1, price: 3.25 },
  boneKnife: { name: 'Bone-handled knife', type: 'tool', w: 1, h: 5, price: 24, use: 'cut' },
  broomHandle: { name: 'Broom handle', type: 'scrap', w: 1, h: 11, price: 0.9 },
  rustyHubcap: { name: 'Rusty hubcap', type: 'scrap', w: 4, h: 4, price: 2 },
  shinyHubcap: { name: 'Shiny hubcap', type: 'handmade', w: 4, h: 4, price: 9.5, hangs: true },
  hubcapStick: {
    name: 'Hubcap on a stick',
    type: 'handmade',
    w: 4,
    h: 11,
    price: 11,
  },
  banjo: {
    name: 'Hubcap banjo',
    type: 'instrument',
    w: 4,
    h: 11,
    price: 38,
    sounds: 'banjo',
  },
  rustCritter: { name: 'Rust critter', type: 'handmade', w: 3, h: 4, price: 14, hangs: true },
  windChime: {
    name: 'Bone wind chime',
    type: 'handmade',
    w: 3,
    h: 4,
    price: 8.5,
    hangs: true,
    sounds: 'chime',
  },
  coonskinCap: { name: 'Coonskin cap', type: 'clothing', w: 4, h: 4, price: 32 },
  hatband: { name: 'Snakeskin hatband', type: 'clothing', w: 4, h: 1, price: 16 },
  // One with a hubcap on, and what is left of it. Nobody is carrying that anywhere.
  carWheel: { name: 'Flat tire', type: 'scrap', w: 6, h: 6, heavy: true },
  bareWheel: { name: 'Flat tire, bare', type: 'scrap', w: 6, h: 6, heavy: true },
  // Off the handlebars, and one behind.
  hooks: {
    name: 'Hooks',
    type: 'bike',
    w: 5,
    h: 12,
    slots: ['hooks'],
    fixed: true,
    grids: places(3, 1, 5, 4),
  },
  tanRecipe: { name: 'Recipe: a tanned pelt', type: 'recipe', w: 3, h: 2, price: 1.5 },
  capRecipe: { name: 'Recipe: a coonskin cap', type: 'recipe', w: 3, h: 2, price: 1.5 },
  hatbandRecipe: { name: 'Recipe: a hatband', type: 'recipe', w: 3, h: 2, price: 1.5 },
  knifeRecipe: { name: 'Recipe: a bone knife', type: 'recipe', w: 3, h: 2, price: 1.5 },
  shineRecipe: { name: 'Recipe: a shiny hubcap', type: 'recipe', w: 3, h: 2, price: 1.5 },
  banjoRecipe: { name: 'Recipe: a hubcap banjo', type: 'recipe', w: 3, h: 2, price: 1.5 },
  critterRecipe: { name: 'Recipe: a rust critter', type: 'recipe', w: 3, h: 2, price: 1.5 },
  chimeRecipe: { name: 'Recipe: a wind chime', type: 'recipe', w: 3, h: 2, price: 1.5 },
  candleRecipe: { name: 'Recipe: a candle', type: 'recipe', w: 3, h: 2, price: 1.5 },
  needleRecipe: { name: 'Recipe: a needle', type: 'recipe', w: 3, h: 2, price: 1.5 },
  jerkyRecipe: { name: 'Recipe: jerky', type: 'recipe', w: 3, h: 2, price: 1.5 },
  burgooRecipe: { name: 'Recipe: burgoo', type: 'recipe', w: 3, h: 2, price: 1.5 },
} as const satisfies Record<string, ItemSpec>;

export type ItemKind = keyof typeof ITEM_SPECS;

export const ITEM_KINDS = Object.keys(ITEM_SPECS) as ItemKind[];

export const ITEMS = Object.fromEntries(
  ITEM_KINDS.map((kind) => {
    const shape = SHAPES[kind];
    return [kind, { ...ITEM_SPECS[kind], ...(shape && { shape }) }];
  }),
) as unknown as Readonly<Record<ItemKind, ItemSpec>>;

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
  hubcapStick: { by: 'pry', into: 'shinyHubcap', leaves: ['broomHandle'] },
  banjo: { by: 'pry', into: 'hubcapStick', leaves: ['wire'] },
  rustCritter: { by: 'pry', into: 'sparkPlug', leaves: ['tin'] },
  windChime: { by: 'pry', into: 'smallBones', leaves: ['teaspoon'] },
  // Out in the open the meat is left for the buzzards. See `DICED` for keeping it.
  squirrel: { by: 'cut', into: 'squirrelTail', leaves: ['smallBones'] },
  raccoon: { by: 'cut', into: 'rawPelt', leaves: ['raccoonTail', 'bigBones'] },
  skunk: { by: 'cut', into: 'rawPelt' },
  rattlesnake: { by: 'cut', into: 'snakeskin', leaves: ['rattle'] },
  porcupine: { by: 'cut', into: 'quills' },
  smallBones: { by: 'cut', into: 'needle' },
  quills: { by: 'cut', into: 'needle' },
  bigBones: { by: 'cut', into: 'boneHandle' },
  antler: { by: 'cut', into: 'boneHandle' },
  carWheel: { by: 'turn', into: 'bareWheel', leaves: ['rustyHubcap'] },
  rustyHubcap: { by: 'pry', into: 'tin' },
};

/** What is left of a thing when its last use is gone, if anything. */
export const SPENT: Readonly<Partial<Record<ItemKind, ItemKind>>> = {
  threadedNeedle: 'needle',
};

export interface Joining {
  of: readonly [ItemKind, ItemKind];
  into: ItemKind;
  /** What holds them together, which the rider has to have on them. Some of it is used. */
  with?: 'threadedNeedle' | 'twine' | 'glue';
}

/** Glue it takes to hold something together, millilitres. */
export const DAB_ML = 10;

/** Two things that go together to make a third, whichever is put on the other. */
export const JOINED: readonly Joining[] = [
  { of: ['boneHook', 'tin'], into: 'handLure' },
  { of: ['glassJar', 'wire'], into: 'jarLantern' },
  { of: ['trout', 'foil'], into: 'foilTrout' },
  { of: ['needle', 'twine'], into: 'threadedNeedle' },
  { of: ['snakeskin', 'threadedNeedle'], into: 'hatband' },
  { of: ['tannedPelt', 'raccoonTail'], into: 'coonskinCap', with: 'threadedNeedle' },
  { of: ['boneHandle', 'pocketKnife'], into: 'boneKnife', with: 'glue' },
  { of: ['shinyHubcap', 'broomHandle'], into: 'hubcapStick' },
  { of: ['hubcapStick', 'wire'], into: 'banjo' },
  { of: ['sparkPlug', 'tin'], into: 'rustCritter', with: 'glue' },
  { of: ['sparkPlug', 'glassEye'], into: 'rustCritter', with: 'glue' },
  { of: ['smallBones', 'teaspoon'], into: 'windChime', with: 'twine' },
];

/** What becomes of a thing put in enough of something, which it uses up. */
export interface Dipping {
  in: SubstanceId;
  ml: number;
  into: ItemKind;
  /** It takes tea this strong. */
  strength?: number;
  /** It spoils without a pinch of this. */
  pinch?: SubstanceId;
}
export const DIPPED: Readonly<Partial<Record<ItemKind, Dipping>>> = {
  rawPelt: { in: 'water', ml: 300, into: 'wetPelt', strength: 1.5, pinch: 'salt' },
  rustyHubcap: { in: 'sand', ml: 100, into: 'shinyHubcap' },
  twine: { in: 'tallow', ml: 100, into: 'candle' },
};

interface Written {
  /** What to do, in order, in words anybody knows. A joke may follow it, never stand in for it. */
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
    note: 'Carve a hook from fish bones with your knife. Hang a scrap of tin on it. Trout can’t help themselves.',
    from: ['boneHook', 'tin'],
    plain: 'A bone hook and a scrap of tin.',
    into: 'handLure',
  },
  lanternRecipe: {
    note: 'Wrap copper wire round an empty glass jar. Put a candle in it. Mind your eyebrows.',
    from: ['glassJar', 'wire', 'candle'],
    plain: 'A glass jar and copper wire, with a candle in it.',
    into: 'jarLantern',
  },
  butterRecipe: {
    note: 'Half fill a jar with cream and pack it in your bags. Ride a bumpy dirt road. First you get whipped cream. Keep riding and you get butter, with buttermilk round it.',
    plain: 'Cream in a jar with room to slosh, in a bag on a rough road.',
    from: ['glassJar', 'saddlebag'],
  },
  pickleRecipe: {
    note: 'Slice a cucumber into a jar. Add a teaspoon of salt, then cover it with vinegar. Leave it a day. Yes, a whole day.',
    plain: 'Sliced cucumber, a teaspoon of salt, and vinegar to fill the jar. Leave it a day.',
    from: ['cucumber', 'vinegarBottle', 'saltBox'],
  },
  pickledEggRecipe: {
    note: 'Boil eggs in water on the engine. Move them to a jar, add a teaspoon of salt, and cover with vinegar. Leave it a day. Eat one on a dare.',
    plain: 'Boiled eggs, a teaspoon of salt, and vinegar to fill the jar. Leave it a day.',
    from: ['egg', 'vinegarBottle', 'saltBox'],
  },
  chowRecipe: {
    note: 'A sour relish. Dice a tomato into a jar, with as much corn cut off the cob. Add a teaspoon of salt and cover with vinegar. Leave it a day. It bites back.',
    plain: 'Diced tomato, corn, a teaspoon of salt, and vinegar to fill the jar. Leave it a day.',
    from: ['tomato', 'corn', 'vinegarBottle', 'saltBox'],
  },
  ciderRecipe: {
    note: 'Dice apples into a jar and add the same amount of water. Leave it a day. Two days more and it’s vinegar, which is handy if you meant to.',
    plain:
      'Diced apple and water, the same of each. Leave it a day in a jar. Two days more and it is vinegar.',
    from: ['apple', 'waterBottle'],
  },
  starterRecipe: {
    note: 'This is what makes bread rise. Mix the same amount of flour and water in a jar and leave it a day. It’ll bubble. Don’t be scared.',
    plain: 'Flour and water, the same of each. Leave it a day in a jar.',
    from: ['flourSack', 'waterBottle'],
  },
  breadRecipe: {
    note: 'Mix three parts flour with one part sourdough starter in a metal can. Cook it on the engine till it smells like Sunday.',
    plain: 'One part sourdough starter to three of flour. On the engine.',
    from: ['flourSack', 'engine'],
  },
  hoecakeRecipe: {
    note: 'Flat little breads. Mix three parts flour with two parts water in a metal can and cook it on the engine. They used to use a garden hoe.',
    plain: 'Three parts flour to two of water. On the engine.',
    from: ['flourSack', 'waterBottle', 'engine'],
  },
  biscuitRecipe: {
    note: 'Three parts flour, two parts buttermilk, one part butter. Cook in a metal can on the engine. Big as a cat’s head, if you do it right.',
    plain: 'Three parts flour, two of buttermilk, one of butter. On the engine.',
    from: ['flourSack', 'glassJar', 'engine'],
  },
  shortcakeRecipe: {
    note: 'Three parts biscuits, one part whipped cream, one part diced apple, all in one jar. No cooking. Don’t let anybody see you do it.',
    plain: 'Three parts biscuit, one of whipped cream, one of diced apple.',
    from: ['apple', 'glassJar'],
  },
  appleButterRecipe: {
    note: 'Dice apples into a metal can. Add one part sugar for every four of apple. Cook it on the engine till it’s thick. There’s no butter in it. Don’t ask me.',
    plain: 'Four parts diced apple to one of sugar. On the engine.',
    from: ['apple', 'sugarBag', 'engine'],
  },
  pumpkinButterRecipe: {
    note: 'Cut a pumpkin open and scoop the goo into a metal can. Add one part sugar for every five of goo. Cook it on the engine. Better than it sounds.',
    plain: 'Five parts pumpkin goo to one of sugar. On the engine.',
    from: ['pumpkin', 'sugarBag', 'engine'],
  },
  seedsRecipe: {
    note: 'Cut a pumpkin open and strain out the seeds with cheesecloth. Put them in a metal can with a teaspoon of salt and roast them on the engine. Spit the shells at somebody.',
    plain: 'Pumpkin seeds and a teaspoon of salt. On the engine.',
    from: ['pumpkin', 'saltBox', 'engine'],
  },
  popcornRecipe: {
    note: 'Cut corn off the cob into a jar and leave it a day to dry. Put it in a metal can with a little butter. Heat it on the engine. Stand back.',
    plain: 'Corn kernels kept dry for a day, and a little butter. On the engine.',
    from: ['corn', 'coffeeCan', 'engine'],
  },
  coffeeRecipe: {
    note: 'Put three or four teaspoons of coffee grounds in a metal mug, fill it with water, and heat it on the engine. Strain it through cheesecloth, or your teeth.',
    plain: 'Coffee grounds and plenty of water. On the engine.',
    from: ['coffeeCan', 'waterBottle', 'engine'],
  },
  saltFishRecipe: {
    note: 'Cut a trout up into a jar. Add one part salt for every five of fish. Leave it a day. It’ll outlast you.',
    plain: 'Five parts trout fillets to one of salt. Leave it a day in a jar.',
    from: ['trout', 'saltBox'],
  },
  foilRecipe: {
    note: 'Wrap a trout in foil and cook it on the middle of the engine. Take it off when it’s done, or you’ll be eating charcoal.',
    plain: 'Trout, wrapped in foil. On the engine, but not for long.',
    from: ['trout', 'foil', 'engine'],
  },
  beansRecipe: {
    note: 'Open the can FIRST. FIRST. Then heat it on the engine. Ask me how I know.',
    plain: 'Beans, in an open can. On the engine.',
    from: ['canOpener', 'beans', 'engine'],
  },
  tanRecipe: {
    note: 'Turns a raw pelt to leather. Stir eight teaspoons of tea leaves into a jar of water. Add a teaspoon of salt and put the pelt in. Leave it a day.',
    plain: 'A raw pelt in 300 ml of strong tea, with a teaspoon of salt. Leave it a day.',
    from: ['rawPelt', 'teaTin', 'saltBox'],
    into: 'tannedPelt',
  },
  capRecipe: {
    note: 'Sew a raccoon tail to a tanned pelt. You’ll need a threaded needle on you. Tail goes at the BACK, Earl.',
    plain: 'A tanned pelt and a raccoon tail, with a threaded needle on you.',
    from: ['tannedPelt', 'raccoonTail', 'threadedNeedle'],
    into: 'coonskinCap',
  },
  hatbandRecipe: {
    note: 'Sew a snakeskin with a threaded needle and it’ll go round any hat. The snake’s done with it.',
    plain: 'A snakeskin and a threaded needle.',
    from: ['snakeskin', 'threadedNeedle'],
    into: 'hatband',
  },
  knifeRecipe: {
    note: 'Carve a handle from big bones or an antler. Glue it to a pocket knife. Your granddad would’ve stolen it.',
    plain: 'A bone handle and a pocket knife, with a little glue on you.',
    from: ['boneHandle', 'pocketKnife', 'glueBottle'],
    into: 'boneKnife',
  },
  shineRecipe: {
    note: 'Rub a rusty hubcap in sand till you can see your face. Whether you want to is your business.',
    plain: 'A rusty hubcap, rubbed with 100 ml of sand.',
    from: ['rustyHubcap', 'sandbag'],
    into: 'shinyHubcap',
  },
  banjoRecipe: {
    note: 'Fix a shiny hubcap to a broom handle, then string it with copper wire. Tune it till the dog leaves.',
    plain: 'A shiny hubcap and a broom handle, then copper wire.',
    from: ['shinyHubcap', 'broomHandle', 'wire'],
    into: 'banjo',
  },
  critterRecipe: {
    note: 'A little junk animal. Glue a scrap of tin to an old spark plug for legs, or a glass eye to look at you with. Give it a name.',
    plain: 'A spark plug with a scrap of tin or a glass eye, and a little glue on you.',
    from: ['sparkPlug', 'tin', 'glueBottle'],
    into: 'rustCritter',
  },
  chimeRecipe: {
    note: 'Tie small bones and a teaspoon together with twine. Hang it on your bike and it’ll play as you ride. Keeps salesmen off.',
    plain: 'Small bones and a teaspoon, with a ball of twine on you.',
    from: ['smallBones', 'teaspoon', 'twine'],
    into: 'windChime',
  },
  candleRecipe: {
    note: 'Cut up a raccoon into a metal can and heat it on the engine till the fat melts to tallow, which is candle wax. Dip twine in it.',
    plain: 'Fat, melted down on the engine. Twine, dipped in 100 ml of it.',
    from: ['twine', 'engine'],
    into: 'candle',
  },
  needleRecipe: {
    note: 'Carve a needle from a porcupine quill or a small bone with your knife. Then thread it with twine. Don’t lick the end.',
    plain: 'Quills or small bones, whittled to a needle, and a ball of twine.',
    from: ['quills', 'twine'],
    into: 'threadedNeedle',
  },
  jerkyRecipe: {
    note: 'Dried, salted meat. Cut any animal up into a metal can, with one part salt for every five of meat. Cook it on the engine. Don’t say which animal.',
    plain: 'Five parts meat to one of salt. On the engine.',
    from: ['squirrel', 'saltBox', 'engine'],
  },
  burgooRecipe: {
    note: 'A stew of whatever you’ve got. Same amount each of meat, diced tomato, corn and water, in a metal can. Cook it on the engine. Don’t tell the guests.',
    plain: 'Meat, diced tomato, corn and water, the same of each. On the engine.',
    from: ['raccoon', 'tomato', 'corn', 'engine'],
  },
  tinStar: { note: '“Deputy.” The pin is bent and the name has worn off.', from: [] },
};

/** What goes into a container in pieces, for a rider with a knife, and what is left over. */
export const DICED: Readonly<
  Partial<Record<ItemKind, { fill: Fill; leaves?: readonly ItemKind[]; whole?: true }>>
> = {
  tomato: { fill: { tomato: 150 } },
  apple: { fill: { apple: 160 }, leaves: ['core'] },
  core: { fill: { appleSeeds: 5 } },
  trout: { fill: { fish: 400 }, leaves: ['bones'] },
  corn: { fill: { kernels: 120 }, leaves: ['cob'] },
  cucumber: { fill: { cucumberSlices: 150 } },
  squirrel: { fill: { meat: 120 }, leaves: ['squirrelTail', 'smallBones'] },
  raccoon: { fill: { meat: 300, fat: 100 }, leaves: ['rawPelt', 'raccoonTail', 'bigBones'] },
  rattlesnake: { fill: { meat: 150 }, leaves: ['snakeskin', 'rattle'] },
  porcupine: { fill: { meat: 250 }, leaves: ['quills'] },
  // Nobody has ever wanted the rest of it.
  skunk: { fill: { musk: 30 }, leaves: ['rawPelt'] },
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
  tannedPelt: 'tanRecipe',
  coonskinCap: 'capRecipe',
  hatband: 'hatbandRecipe',
  boneKnife: 'knifeRecipe',
  shinyHubcap: 'shineRecipe',
  banjo: 'banjoRecipe',
  rustCritter: 'critterRecipe',
  windChime: 'chimeRecipe',
  candle: 'candleRecipe',
  threadedNeedle: 'needleRecipe',
  jerky: 'jerkyRecipe',
  burgoo: 'burgooRecipe',
};

/** What things used to be called, for rides saved back then. */
export const RENAMED: Readonly<Record<string, ItemKind>> = {
  saddlebagLeft: 'saddlebag',
  saddlebagRight: 'saddlebag',
};

/** From `pnpm item-art`. `bare` is the money clip with nothing in it, or a lantern with no candle. */
export function itemUrl(kind: ItemKind, bare = false): string {
  return `/sprites/items/${kind}${bare ? 'Bare' : ''}.png`;
}

/** How it looks strapped on, for what has a `rolled` size. */
export function rolledUrl(kind: ItemKind): string {
  return `/sprites/items/${kind}Rolled.png`;
}

/** Clear pixels kept between an item and the edge of its squares. Slim ones can spare less. */
export function itemMargin(kind: ItemKind): number {
  return Math.min(ITEMS[kind].w, ITEMS[kind].h) === 1 ? 2 : 3;
}

/** What the rider has at the start: a full tank, and what is in the pockets. Holders come before what goes in them. */
export const STARTING_ITEMS: readonly ItemKind[] = [
  'gasTank',
  'engine',
  'hooks',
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
/** Part of the bike that things are put on for a reason: always in reach, and never filled by itself. */
export function isRack(kind: ItemKind): boolean {
  return kind === 'engine' || kind === 'hooks';
}

export function isPlace(kind: ItemKind): boolean {
  return ITEMS[kind].type === 'place';
}
