export interface Substance {
  name: string;
  /** Dollars a litre, unmixed. */
  pricePerL?: number;
  color: readonly [r: number, g: number, b: number];
  /** Grains, flakes or powder rather than something that runs. */
  loose?: boolean;
  /** Fit to eat or drink, so it can go with others that are and still be worth something. */
  food?: boolean;
  /** Vanishes into water, up to this much for each millilitre of it. */
  dissolves?: number;
  /** Makes whatever is wet thicker, from cloudy to a dough. */
  thickens?: boolean;
  /** How far a little of it colours a mixture, against water. 1 when left out. */
  tint?: number;
  /** Coarse enough for a cheesecloth to catch. */
  strains?: boolean;
  /** Pixels across one piece of it, when it comes in lumps. */
  lump?: number;
  /** Turns to charcoal if it is left on the heat. */
  burns?: boolean;
  /** Not food, but no more than a nuisance in it. */
  grit?: boolean;
  /** Shines in all colours where it meets the air. */
  sheen?: boolean;
}

const SUBSTANCE_SPECS = {
  water: { name: 'water', color: [84, 156, 196], food: true },
  gasoline: { name: 'gasoline', pricePerL: 1, color: [222, 152, 44], sheen: true },
  teaLeaves: {
    name: 'tea leaves',
    pricePerL: 40,
    color: [66, 74, 34],
    food: true,
    loose: true,
    strains: true,
    burns: true,
  },
  spentLeaves: {
    name: 'spent tea leaves',
    color: [84, 66, 44],
    food: true,
    loose: true,
    strains: true,
    burns: true,
  },
  salt: {
    name: 'salt',
    pricePerL: 4,
    color: [232, 236, 238],
    food: true,
    loose: true,
    dissolves: 0.3,
  },
  flour: {
    name: 'flour',
    pricePerL: 2,
    color: [238, 222, 188],
    food: true,
    loose: true,
    thickens: true,
    tint: 4,
    burns: true,
  },
  sand: {
    name: 'sand',
    pricePerL: 1,
    color: [200, 158, 98],
    loose: true,
    strains: true,
    grit: true,
  },
  glue: { name: 'glue', pricePerL: 30, color: [240, 238, 222] },
  beans: {
    name: 'beans',
    pricePerL: 4.25,
    color: [164, 82, 40],
    food: true,
    loose: true,
    strains: true,
    lump: 5,
    burns: true,
  },
  pumpkinGoo: {
    name: 'pumpkin goo',
    pricePerL: 0.6,
    color: [214, 116, 34],
    food: true,
    burns: true,
  },
  pumpkinSeeds: {
    name: 'pumpkin seeds',
    pricePerL: 5,
    color: [240, 222, 172],
    food: true,
    loose: true,
    strains: true,
    burns: true,
  },
  tomato: {
    name: 'diced tomato',
    pricePerL: 2.75,
    color: [196, 52, 36],
    food: true,
    loose: true,
    strains: true,
    lump: 6,
    burns: true,
  },
  kernels: {
    name: 'corn kernels',
    pricePerL: 2.5,
    color: [236, 188, 58],
    food: true,
    loose: true,
    strains: true,
    lump: 4,
    burns: true,
  },
  apple: {
    name: 'diced apple',
    pricePerL: 2.5,
    color: [226, 206, 142],
    food: true,
    loose: true,
    strains: true,
    lump: 6,
    burns: true,
  },
  // Not for eating: they are for whoever has ground to put them in.
  appleSeeds: {
    name: 'apple seeds',
    pricePerL: 60,
    color: [92, 50, 28],
    loose: true,
    strains: true,
    lump: 3,
  },
  fish: {
    name: 'trout fillets',
    pricePerL: 21,
    color: [228, 142, 112],
    food: true,
    loose: true,
    strains: true,
    lump: 8,
    burns: true,
  },
  cream: { name: 'cream', pricePerL: 7, color: [244, 234, 206], food: true, tint: 3, burns: true },
  whipped: {
    name: 'whipped cream',
    pricePerL: 9,
    color: [252, 247, 234],
    food: true,
    tint: 3,
    burns: true,
  },
  buttermilk: {
    name: 'buttermilk',
    pricePerL: 3,
    color: [226, 226, 204],
    food: true,
    tint: 2,
    burns: true,
  },
  butter: {
    name: 'butter',
    pricePerL: 22,
    color: [246, 206, 82],
    food: true,
    loose: true,
    strains: true,
    lump: 6,
    burns: true,
  },
  vinegar: { name: 'vinegar', pricePerL: 3, color: [226, 206, 150], food: true },
  sugar: {
    name: 'sugar',
    pricePerL: 2.5,
    color: [246, 240, 228],
    food: true,
    loose: true,
    dissolves: 0.8,
    burns: true,
  },
  coffeeGrounds: {
    name: 'coffee grounds',
    pricePerL: 12,
    color: [66, 40, 24],
    food: true,
    loose: true,
    strains: true,
  },
  spentGrounds: {
    name: 'spent grounds',
    color: [48, 32, 24],
    food: true,
    loose: true,
    strains: true,
  },
  coffee: { name: 'coffee', pricePerL: 5, color: [74, 42, 22], food: true, tint: 5 },
  cucumberSlices: {
    name: 'sliced cucumber',
    pricePerL: 3.2,
    color: [150, 188, 92],
    food: true,
    loose: true,
    strains: true,
    lump: 6,
    burns: true,
  },
  eggs: {
    name: 'eggs',
    pricePerL: 5.5,
    color: [196, 150, 108],
    food: true,
    loose: true,
    strains: true,
    lump: 10,
  },
  boiledEggs: {
    name: 'boiled eggs',
    pricePerL: 8,
    color: [238, 226, 204],
    food: true,
    loose: true,
    strains: true,
    lump: 10,
  },
  hotBeans: {
    name: 'hot beans',
    pricePerL: 6,
    color: [186, 78, 30],
    food: true,
    loose: true,
    strains: true,
    lump: 5,
    burns: true,
  },
  pickles: {
    name: 'pickles',
    pricePerL: 9,
    color: [122, 142, 52],
    food: true,
    loose: true,
    strains: true,
    lump: 6,
    burns: true,
  },
  pickledEggs: {
    name: 'pickled eggs',
    pricePerL: 14,
    color: [222, 178, 158],
    food: true,
    loose: true,
    strains: true,
    lump: 10,
    burns: true,
  },
  chowChow: {
    name: 'chow-chow',
    pricePerL: 9,
    color: [214, 134, 48],
    food: true,
    loose: true,
    strains: true,
    lump: 5,
    burns: true,
  },
  roastedSeeds: {
    name: 'roasted seeds',
    pricePerL: 14,
    color: [204, 158, 92],
    food: true,
    loose: true,
    strains: true,
    lump: 4,
    burns: true,
  },
  driedKernels: {
    name: 'dried corn',
    pricePerL: 5,
    color: [214, 150, 40],
    food: true,
    loose: true,
    strains: true,
    lump: 3,
    burns: true,
  },
  popcorn: {
    name: 'popcorn',
    pricePerL: 3,
    color: [250, 240, 208],
    food: true,
    loose: true,
    strains: true,
    lump: 8,
    burns: true,
  },
  flatbread: {
    name: 'hoecakes',
    pricePerL: 5,
    color: [222, 184, 116],
    food: true,
    loose: true,
    strains: true,
    lump: 10,
    burns: true,
  },
  bread: {
    name: 'bread',
    pricePerL: 9,
    color: [198, 140, 72],
    food: true,
    loose: true,
    strains: true,
    lump: 12,
    burns: true,
  },
  biscuits: {
    name: 'biscuits',
    pricePerL: 12,
    color: [232, 194, 122],
    food: true,
    loose: true,
    strains: true,
    lump: 10,
    burns: true,
  },
  shortcake: {
    name: 'shortcake',
    pricePerL: 18,
    color: [246, 220, 178],
    food: true,
    loose: true,
    strains: true,
    lump: 9,
    burns: true,
  },
  saltFish: {
    name: 'salt fish',
    pricePerL: 32,
    color: [226, 206, 178],
    food: true,
    loose: true,
    strains: true,
    lump: 8,
    burns: true,
  },
  appleButter: {
    name: 'apple butter',
    pricePerL: 14,
    color: [142, 74, 34],
    food: true,
    tint: 3,
    burns: true,
  },
  pumpkinButter: {
    name: 'pumpkin butter',
    pricePerL: 11,
    color: [184, 94, 28],
    food: true,
    tint: 3,
    burns: true,
  },
  starter: {
    name: 'sourdough starter',
    pricePerL: 3,
    color: [232, 220, 192],
    food: true,
    tint: 3,
    burns: true,
  },
  cider: { name: 'cider', pricePerL: 6, color: [206, 142, 50], food: true, tint: 2 },
  meat: {
    name: 'mystery meat',
    pricePerL: 6,
    color: [150, 62, 54],
    food: true,
    loose: true,
    strains: true,
    lump: 8,
    burns: true,
  },
  fat: {
    name: 'fat',
    pricePerL: 2,
    color: [238, 222, 200],
    food: true,
    loose: true,
    strains: true,
    lump: 7,
    burns: true,
  },
  tallow: {
    name: 'tallow',
    pricePerL: 9,
    color: [236, 220, 164],
    food: true,
    tint: 3,
    burns: true,
  },
  jerky: {
    name: 'jerky',
    pricePerL: 30,
    color: [104, 44, 32],
    food: true,
    loose: true,
    strains: true,
    lump: 8,
    burns: true,
  },
  burgoo: {
    name: 'burgoo',
    pricePerL: 10,
    color: [158, 82, 42],
    food: true,
    tint: 4,
    lump: 5,
    burns: true,
  },
  // A drop of it and nothing is food any more.
  musk: {
    name: 'skunk musk',
    pricePerL: 180,
    color: [170, 186, 40],
    tint: 6,
  },
  // An old cure for a bad stomach.
  char: { name: 'charcoal', color: [34, 30, 28], food: true, loose: true, strains: true, lump: 5 },
} as const satisfies Record<string, Substance>;

export type SubstanceId = keyof typeof SUBSTANCE_SPECS;

export const SUBSTANCES: Readonly<Record<SubstanceId, Substance>> = SUBSTANCE_SPECS;

export const SUBSTANCE_IDS = Object.keys(SUBSTANCE_SPECS) as SubstanceId[];

/**
 * What a container has in it: whole millilitres of each substance, always
 * evenly mixed. Never zero of anything; an empty container has no fill at all.
 *
 * `brew` is what leaves have given the water. It takes up no room, and goes
 * wherever the water goes. One of it makes one millilitre into ordinary tea.
 *
 * These amounts are all there is. Strength, thickness, names and looks are
 * worked out from them each time and never kept.
 */
export type Fill = Readonly<Partial<Record<SubstanceId | 'brew', number>>>;

/** What a millilitre of fresh leaves has to give. */
export const BREW_PER_ML = 20;
/** Water takes up no more than this, however many leaves are in it. */
export const STRONGEST = 3;
/** Flour's share of a wet mixture at which it stops running and holds together. */
export const DOUGH = 0.6;

/** Everything that takes up room. */
export function parts(fill: Fill | null): Array<[SubstanceId, number]> {
  return SUBSTANCE_IDS.flatMap((id): Array<[SubstanceId, number]> => {
    const ml = fill?.[id] ?? 0;
    return ml > 0 ? [[id, ml]] : [];
  });
}

export function volume(fill: Fill | null): number {
  return parts(fill).reduce((sum, [, ml]) => sum + ml, 0);
}

function gather(
  amounts: ReadonlyArray<readonly [SubstanceId, number]>,
  brew: number = 0,
): Fill | null {
  const fill: Partial<Record<SubstanceId | 'brew', number>> = {};
  for (const [id, ml] of amounts) if (ml > 0) fill[id] = (fill[id] ?? 0) + ml;
  if (volume(fill) === 0) return null;
  if (brew > 0 && fill.water) fill.brew = brew;
  return fill;
}

/** How strong the tea in it is: 0 is plain water, 1 is ordinary tea. */
export function strength(fill: Fill | null): number {
  return fill?.water ? (fill.brew ?? 0) / fill.water : 0;
}

/** Flour's share of what is wet, 0 to 1. Nothing dry has a thickness. */
export function thickness(fill: Fill | null): number {
  const all = parts(fill);
  const sum = (of: (id: SubstanceId) => boolean | undefined): number =>
    all.reduce((n, [id, ml]) => n + (of(id) ? ml : 0), 0);
  const wet = sum((id) => !SUBSTANCES[id].loose);
  const flour = sum((id) => SUBSTANCES[id].thickens);
  return wet > 0 ? flour / (flour + wet) : 0;
}

/**
 * Leaves give what they have to water, wherever each of them is: loose in it,
 * or in a cloth dipped into it. Those that have given it are spent.
 */
export function steep(
  bath: Fill | null,
  leaves: Fill | null,
): { bath: Fill | null; leaves: Fill | null; used: number } {
  const [water, brew] = [bath?.water ?? 0, bath?.brew ?? 0];
  const takes = Math.max(0, Math.floor((water * STRONGEST - brew) / BREW_PER_ML));
  const used = Math.min(leaves?.teaLeaves ?? 0, takes);
  if (used === 0) return { bath, leaves, used };
  return {
    bath: gather(parts(bath), brew + used * BREW_PER_ML),
    leaves: gather(
      [...parts({ ...leaves, teaLeaves: (leaves?.teaLeaves ?? 0) - used }), ['spentLeaves', used]],
      leaves?.brew,
    ),
    used,
  };
}

/** Everything in both, after whatever they do to each other. */
export function mix(a: Fill | null, b: Fill | null): Fill | null {
  const both = gather([...parts(a), ...parts(b)], (a?.brew ?? 0) + (b?.brew ?? 0));
  const { leaves, used } = steep(both, both);
  const all = gather(parts(leaves), (both?.brew ?? 0) + used * BREW_PER_ML);
  return all && layered(all);
}

/** Biscuits, cream and fruit are shortcake as soon as they meet. */
function layered(fill: Fill): Fill {
  const { biscuits = 0, whipped = 0, apple = 0 } = fill;
  // Three parts of biscuit to one of each of the others.
  const each = Math.min(Math.floor(biscuits / 3), whipped, apple);
  if (each === 0) return fill;
  const rest = without(
    without(without(fill, 'biscuits', biscuits - each * 3), 'whipped', whipped - each),
    'apple',
    apple - each,
  );
  return { ...rest, shortcake: (fill.shortcake ?? 0) + each * 5 };
}

/** Split off some of a mixture, with every substance in proportion and none lost to rounding. */
export function split(fill: Fill, ml: number): { taken: Fill | null; left: Fill | null } {
  const total = volume(fill);
  const wanted = Math.min(ml, total);
  const shares = parts(fill).map(([id, has]) => {
    const exact = (has * wanted) / total;
    return { id, has, take: Math.floor(exact), over: exact - Math.floor(exact) };
  });
  let short = wanted - shares.reduce((sum, s) => sum + s.take, 0);
  for (const share of [...shares].sort((a, b) => b.over - a.over)) {
    if (short <= 0) break;
    share.take++;
    short--;
  }
  const { water = 0, brew = 0 } = fill;
  const wet = shares.find((s) => s.id === 'water')?.take ?? 0;
  const along = water > 0 ? Math.round((brew * wet) / water) : 0;
  return {
    taken: gather(
      shares.map((s) => [s.id, s.take]),
      along,
    ),
    left: gather(
      shares.map((s) => [s.id, s.has - s.take]),
      brew - along,
    ),
  };
}

/** Cream gives two parts butter to three of buttermilk, in batches this size so none is lost. */
const [BUTTER, BATCH] = [2, 5];
/** Less cream than this in a mixture is too thin to churn. */
const CREAMY = 0.5;

/** How much of a mixture is whipped, 0 to 1. */
export function fluff(fill: Fill | null): number {
  return fill?.whipped ? fill.whipped / volume(fill) : 0;
}

/**
 * Shake a mixture. One jolt whips all the cream in it and another breaks that
 * into butter and buttermilk, however much there is. The same one back when
 * nothing comes of it.
 */
export function churn(fill: Fill, jolts: number): Fill {
  const { cream = 0, whipped = 0, butter = 0, buttermilk = 0 } = fill;
  const dairy = cream + whipped + butter + buttermilk;
  if (cream + whipped === 0 || dairy < volume(fill) * CREAMY) return fill;
  const amount = Math.max(BATCH, Math.round((dairy * jolts) / BATCH) * BATCH);
  if (cream > 0) {
    const whips = Math.min(cream, amount);
    return { ...without(fill, 'cream', cream - whips), whipped: whipped + whips };
  }
  const breaks = Math.min(whipped, amount);
  const lumps = Math.round((breaks * BUTTER) / BATCH);
  return (
    gather(
      [
        ...parts(without(fill, 'whipped', whipped - breaks)),
        ['butter', lumps],
        ['buttermilk', breaks - lumps],
      ],
      fill.brew,
    ) ?? fill
  );
}

/** With only so much left of one thing in it. */
function without(fill: Fill, id: SubstanceId, left: number): Fill {
  const { [id]: _, ...rest } = fill;
  return left > 0 ? { ...rest, [id]: left } : rest;
}

/** Whether any of it runs. Powder and grains alone don't, and nor does a dough. */
export function runny(fill: Fill | null): boolean {
  return parts(fill).some(([id]) => !SUBSTANCES[id].loose) && thickness(fill) < DOUGH;
}

/** What a cheesecloth catches, up to `most`, and all that is left behind. */
export function sift(fill: Fill, most: number): { caught: Fill | null; rest: Fill | null } {
  const coarse = gather(parts(fill).filter(([id]) => SUBSTANCES[id].strains));
  if (!coarse) return { caught: null, rest: fill };
  const { taken, left } = split(coarse, most);
  const fine = parts(fill).filter(([id]) => !SUBSTANCES[id].strains);
  return { caught: taken, rest: gather([...fine, ...parts(left)], fill.brew) };
}
