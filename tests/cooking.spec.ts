import { describe, expect, it } from 'vitest';

import {
  DISHES,
  dishIn,
  cookingOf,
  finished,
  made,
  overHeat,
  type DishId,
} from '../src/inventory/cooking.ts';
import { Inventory } from '../src/inventory/inventory.ts';
import {
  DICED,
  ITEMS,
  ITEM_KINDS,
  JOINED,
  MADE,
  TEACHES,
  WRITTEN,
  type ItemKind,
} from '../src/inventory/items.ts';
import { GRUMBLES, NO_USE, answerTo, type Trouble } from '../src/inventory/neighbour.ts';
import {
  SUBSTANCES,
  mix,
  volume,
  type Fill,
  type SubstanceId,
} from '../src/inventory/substances.ts';
import { SCRAPS, fillWorth } from '../src/inventory/trade.ts';

const DISH_IDS = Object.keys(DISHES) as DishId[];
/** What the recipe for something else tells of. */
const ON_THE_WAY: DishId[] = ['vinegar', 'driedKernels', 'boiledEggs', 'tallow'];
/** A good batch of a dish, with a pinch of whatever it needs one of. */
const batch = (id: DishId): Fill => {
  const dish = DISHES[id];
  const fill: Fill = Object.fromEntries(
    Object.entries(dish.from).map(([what, each]) => [what, each * 20]),
  );
  return 'pinch' in dish ? { ...fill, [dish.pinch]: 4 } : fill;
};

function rider(): Inventory {
  const inv = new Inventory();
  for (const kind of ['engine', 'backpack', 'recipeBook'] as const) inv.add(kind);
  return inv;
}
/** Put something on the engine, over the heat unless told otherwise. */
function cooking(inv: Inventory, kind: ItemKind, x = 4): number {
  const id = inv.add(kind)?.id ?? -1;
  const bag = inv.inSlot('engine')?.id ?? -1;
  expect(inv.move(id, { bag, grid: 0, x, y: 0, turn: 0, flipped: false })).toBe(true);
  return id;
}

describe('dishes', () => {
  it.each(DISH_IDS)('%s comes of what goes in it, and of nothing before it', (id) => {
    const fill = batch(id);
    expect(dishIn(fill, DISHES[id].way)).toBe(id);
    const done = made(fill, id, 1e6);
    for (const what of Object.keys(DISHES[id].makes) as SubstanceId[]) {
      expect(done?.[what], what).toBeGreaterThan(0);
    }
    for (const what of Object.keys(DISHES[id].from) as SubstanceId[]) {
      if (!(what in DISHES[id].makes)) expect(done?.[what] ?? 0, what).toBe(0);
    }
  });

  it('are worth more than what went in, but for what is only on the way to something', () => {
    const steps: DishId[] = ['starter', 'driedKernels', 'vinegar'];
    for (const id of DISH_IDS.filter((d) => !steps.includes(d))) {
      const fill = batch(id);
      expect(fillWorth(made(fill, id, 1e6)), id).toBeGreaterThan(fillWorth(fill));
    }
  });

  it('leave over what there was too much of', () => {
    const done = made({ apple: 100, sugar: 100 }, 'appleButter', 1000);
    expect(done).toEqual({ appleButter: 100, sugar: 75 });
  });

  it('want salt where they want salt, and nothing nasty', () => {
    expect(dishIn({ cucumberSlices: 150, vinegar: 50 }, 'keep')).toBeNull();
    expect(dishIn({ cucumberSlices: 150, vinegar: 50, salt: 2, glue: 5 }, 'keep')).toBeNull();
  });

  it('never mind how much there is to swim in', () => {
    expect(dishIn({ water: 900, eggs: 50 }, 'heat')).toBe('boiledEggs');
    expect(dishIn({ cucumberSlices: 150, vinegar: 450, salt: 50 }, 'keep')).toBe('pickles');
    const jar = { pickles: 200, vinegar: 400, salt: 40 };
    expect(answerTo('bland', { kind: 'glassJar', fill: jar, holds: [] })).toMatchObject({
      help: 'much',
    });
  });

  it('never overflow the pot', () => {
    const done = made({ driedKernels: 120, butter: 20 }, 'popcorn', 330);
    expect(volume(done)).toBe(330);
  });

  it('put shortcake together as it is spooned in', () => {
    expect(mix({ biscuits: 90, whipped: 30 }, { apple: 30 })).toEqual({ shortcake: 150 });
    expect(mix({ biscuits: 100, whipped: 30 }, { apple: 40 })).toEqual({
      shortcake: 150,
      biscuits: 10,
      apple: 10,
    });
  });
});

describe('the engine', () => {
  it('is hot in the middle, and only warm at the ends', () => {
    expect(overHeat(4, 4)).toBe(1);
    expect(overHeat(0, 2)).toBe(0);
    expect(overHeat(0, 4)).toBe(0.5);
    expect(overHeat(10, 2)).toBe(0);
  });

  it('takes metal and nothing else', () => {
    const inv = rider();
    const bag = inv.inSlot('engine')?.id ?? -1;
    const on = { bag, grid: 0, x: 0, y: 0, turn: 0, flipped: false } as const;
    expect(inv.refusal('mug', on)).toBeNull();
    for (const kind of ['glassJar', 'teacup', 'letter', 'trout'] as const) {
      expect(inv.refusal(kind, on), kind).toBe('tooHot');
    }
  });

  it('never has things put on it that the rider did not put there', () => {
    const inv = new Inventory();
    inv.add('engine');
    expect(inv.add('mug')).toBeNull();
  });

  it('cooks by the clock, then burns', () => {
    const inv = rider();
    const id = cooking(inv, 'foilTrout', 1);
    expect(inv.cookingOf(id)?.look).toBe('cooking');
    expect(inv.cook(20).came).toEqual([]);
    expect(inv.cook(30).came).toEqual([{ id, what: 'foilSupper' }]);
    expect(inv.cookingOf(id)?.look).toBe('done');
    // Not long after: supper has to be watched.
    expect(inv.cook(10).changed).toBe(true);
    expect(inv.cookingOf(id)?.look).toBe('burning');
    inv.cook(12);
    expect(inv.get(id)?.kind).toBe('burntLump');
    expect(inv.cookingOf(id)).toBeNull();
  });

  it('keeps things warm at the ends for as long as anybody likes', () => {
    const inv = rider();
    const id = cooking(inv, 'mug', 0);
    inv.cook(1000);
    expect(inv.get(id)?.kind).toBe('mug');
  });

  it('bursts a shut can, and heats an open one', () => {
    const inv = rider();
    const shut = cooking(inv, 'beans');
    inv.cook(30);
    expect(inv.get(shut)?.kind).toBe('tornCan');
    const open = finished({ kind: 'openBeans', fill: { beans: 400 } }, 'hotBeans');
    expect(open.fill).toEqual({ hotBeans: 400 });
  });

  it('tells how far along things are, and raw from done', () => {
    const inv = rider();
    const id = cooking(inv, 'foilTrout', 1);
    let last = -1;
    for (let i = 0; i < 5; i++) {
      const { look, share } = inv.cookingOf(id) ?? {};
      expect(look).toBe('cooking');
      expect(share).toBeGreaterThan(last);
      last = share ?? 1;
      inv.cook(5);
    }
    expect(inv.isBurning()).toBe(false);
    inv.cook(30);
    inv.cook(12);
    expect(inv.isBurning()).toBe(true);
    expect(cookingOf('mug', { apple: 100 }, undefined)).toEqual({ look: 'browning', share: 0 });
  });

  it('never burns water', () => {
    expect(cookingOf('mug', { water: 300 }, undefined)).toBeNull();
    expect(cookingOf('mug', { coffee: 300, spentGrounds: 15 }, undefined)).toBeNull();
    expect(cookingOf('mug', { bread: 300 }, undefined)?.look).toBe('done');
  });
});

describe('keeping', () => {
  it('goes by the day, in any bag, and can not be undone', () => {
    const inv = rider();
    const jar = inv.arrive('floor');
    const kept = inv.setDown({
      kind: 'glassJar',
      fill: { cucumberSlices: 150, vinegar: 60, salt: 5 },
    });
    const id = kept?.id ?? -1;
    expect(inv.contents(jar)).toHaveLength(1);
    expect(inv.age(0.6)).toEqual([]);
    expect(inv.age(0.6)).toEqual([{ id, what: 'pickles' }]);
    expect(inv.get(id)?.fill?.pickles).toBe(200);
    expect(inv.canUndo()).toBe(false);
  });

  it('has the rider write it down, once, in words of their own', () => {
    const inv = rider();
    inv.arrive('floor');
    const fill = { flour: 100, water: 100 };
    inv.setDown({ kind: 'glassJar', fill });
    inv.setDown({ kind: 'glassJar', fill });
    inv.age(1.1);
    const pages = inv.list().filter((i) => i.kind === 'starterRecipe');
    expect(pages).toHaveLength(1);
    expect(pages[0]?.own).toBe(true);
    expect(WRITTEN.starterRecipe?.plain).toBeTruthy();
  });
});

describe('recipes', () => {
  it('are each for something that can be made', () => {
    const taught = new Set(Object.values(TEACHES));
    for (const kind of ITEM_KINDS.filter((k) => ITEMS[k].type === 'recipe')) {
      expect(taught.has(kind), kind).toBe(true);
      expect(WRITTEN[kind]?.note, kind).toBeTruthy();
      expect(WRITTEN[kind]?.plain, kind).toBeTruthy();
    }
    for (const dish of DISH_IDS.filter((d) => !ON_THE_WAY.includes(d))) {
      expect(TEACHES[dish], dish).toBeDefined();
    }
  });

  it('all fit in the notebook', () => {
    const inv = rider();
    const book = inv.list().find((i) => i.kind === 'recipeBook');
    for (const kind of [...SCRAPS, 'lureRecipe', 'lanternRecipe', 'butterRecipe'] as const) {
      const id = inv.add(kind)?.id ?? -1;
      const at = inv.roomIn(book?.id ?? -1, kind);
      expect(at && inv.move(id, at), kind).toBe(true);
    }
  });
});

describe('dead ends', () => {
  /** What goes into something else, or that somebody can use. */
  const wantedBy = (item: { kind: ItemKind; fill: Fill | null }): boolean =>
    (Object.keys(GRUMBLES) as Trouble[]).some(
      (t) => answerTo(t, { ...item, holds: [] }) !== NO_USE,
    );

  it('has a use for every food', () => {
    const goesIn = new Set(Object.values(DISHES).flatMap((d) => Object.keys(d.from)));
    const other = new Set<SubstanceId>([
      // Pinches, what cream goes through, and tea.
      ...(['salt', 'cream', 'whipped', 'water', 'teaLeaves'] as const),
      // Grown or swept up from what is left: these wait on the next things to be built.
      // Goes on twine, not in a dish.
      'tallow',
      ...(['spentLeaves', 'spentGrounds', 'char', 'appleSeeds'] as const),
    ]);
    for (const id of Object.keys(SUBSTANCES) as SubstanceId[]) {
      if (!SUBSTANCES[id].food || other.has(id)) continue;
      const used = goesIn.has(id) || wantedBy({ kind: 'mug', fill: { [id]: 200 } });
      expect(used, id).toBe(true);
    }
  });

  it('has a use for everything new to eat', () => {
    const parts = new Set<string>([
      ...JOINED.flatMap(({ of }) => of),
      ...Object.keys(DICED),
      ...Object.keys(MADE),
    ]);
    for (const kind of [
      'cucumber',
      'egg',
      'foil',
      'foilTrout',
      'foilSupper',
      'burntLump',
      'tornCan',
    ] as const) {
      expect(parts.has(kind) || wantedBy({ kind, fill: null }), kind).toBe(true);
    }
  });
});

describe('telling how far along something is', () => {
  const holding = (kind: ItemKind, fill: Fill | null) => {
    const inv = new Inventory();
    inv.add('backpack');
    inv.arrive('floor');
    return { inv, id: inv.setDown({ kind, fill })?.id ?? -1 };
  };

  it('starts at nothing, fills as the day goes by, and is gone once it is done', () => {
    const { inv, id } = holding('glassJar', { kernels: 120 });
    expect(inv.keepingOf(id)).toBe(0);
    inv.age(0.25);
    expect(inv.keepingOf(id)).toBeCloseTo(0.25);
    inv.age(0.8);
    expect(inv.get(id)?.fill).toEqual({ driedKernels: 80 });
    expect(inv.keepingOf(id)).toBeNull();
  });

  it('starts over for what comes after, as cider does on its way to vinegar', () => {
    const { inv, id } = holding('glassJar', { apple: 100, water: 100 });
    inv.age(1.01);
    expect(inv.get(id)?.fill).toEqual({ cider: 200 });
    expect(inv.keepingOf(id)).toBe(0);
    inv.age(1);
    expect(inv.keepingOf(id)).toBeCloseTo(0.5);
  });

  it('says nothing of what time leaves alone', () => {
    const { inv, id } = holding('glassJar', { water: 100 });
    expect(inv.keepingOf(id)).toBeNull();
  });
});

describe('a shot glass', () => {
  it('dips 60 ml out of something bigger, and gives it all up again', () => {
    const inv = new Inventory();
    inv.add('backpack');
    inv.arrive('floor');
    const sack = inv.setDown({ kind: 'flourSack', fill: { flour: 500 } })?.id ?? -1;
    const glass = inv.add('shotGlass')?.id ?? -1;
    const jar = inv.add('glassJar')?.id ?? -1;
    inv.use(glass, sack);
    expect(inv.get(glass)?.fill).toEqual({ flour: 60 });
    expect(inv.get(sack)?.fill).toEqual({ flour: 440 });
    inv.use(glass, jar);
    expect(inv.get(glass)?.fill).toBeNull();
    expect(inv.get(jar)?.fill).toEqual({ flour: 60 });
  });
});
