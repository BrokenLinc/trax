import { describe, expect, it } from 'vitest';

import { Inventory, gridsOf } from '../src/inventory/inventory.ts';
import { ITEMS, ITEM_KINDS, WRITTEN, type ItemKind } from '../src/inventory/items.ts';
import {
  CONTENT,
  GRUMBLES,
  NO_USE,
  Neighbour,
  RECIPES,
  TROUBLES_EACH,
  answerTo,
  type Trouble,
} from '../src/inventory/neighbour.ts';
import { findsAt } from '../src/inventory/scavenge.ts';
import { SUBSTANCES, type Fill, type SubstanceId } from '../src/inventory/substances.ts';
import { interestIn } from '../src/inventory/trade.ts';
import { nextBuilding, type BuildingDesign } from '../src/world/buildings.ts';
import { isLivedIn } from '../src/world/homes.ts';

const SUBSTANCE_IDS = Object.keys(SUBSTANCES) as SubstanceId[];
const FLAT = { at: () => 0 };
const TROUBLES = Object.keys(GRUMBLES) as Trouble[];
const thing = (kind: ItemKind, fill: Fill | null = null, holds: ItemKind[] = []) => ({
  kind,
  fill,
  holds: holds.map((k) => ({ kind: k })),
});
const helpOf = (trouble: Trouble, item: ReturnType<typeof thing>): string => {
  const answer = answerTo(trouble, item);
  return typeof answer === 'string' ? 'none' : `${answer.help} ${answer.keeps}`;
};

describe('homes', () => {
  it('has somebody in most shacks, and nobody anywhere else', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => i * 72);
    const lived = (design: BuildingDesign): number =>
      rows.filter((row) => isLivedIn('mode7', { design, row, side: 1 })).length;
    expect(lived('shack')).toBeGreaterThan(550);
    expect(lived('shack')).toBeLessThan(750);
    for (const design of ['ruin', 'diner', 'rustedCar'] as const) expect(lived(design)).toBe(0);
  });

  it('finds the next house of a kind down the road', () => {
    const first = nextBuilding('ruin', 'mode7', 0, 3000, FLAT, 4);
    const second = nextBuilding('ruin', 'mode7', first?.row ?? 0, 3000, FLAT, 4);
    expect(first?.design).toBe('ruin');
    expect(second?.row).toBeGreaterThan(first?.row ?? Infinity);
    expect(nextBuilding('ruin', 'mode7', 0, 0, FLAT, 4)).toBeNull();
  });
});

describe('what helps', () => {
  it('is up to what ails them', () => {
    expect(helpOf('cold', thing('blanket'))).toBe('much thing');
    expect(helpOf('cold', thing('candle'))).toBe('some thing');
    expect(helpOf('fidgety', thing('cobPipe'))).toBe('much thing');
    expect(helpOf('fidgety', thing('cob'))).toBe('some thing');
    expect(answerTo('fidgety', thing('blanket'))).toBe(NO_USE);
  });

  it('is a kind of thing, with plenty of answers', () => {
    const fills = SUBSTANCE_IDS.map((id) => thing('glassJar', { [id]: 100 }));
    const things = [...ITEM_KINDS.map((kind) => thing(kind)), ...fills];
    for (const trouble of TROUBLES) {
      const answers = things.filter((item) => helpOf(trouble, item) !== 'none');
      expect(answers.length, trouble).toBeGreaterThanOrEqual(6);
      expect(
        answers.some((item) => helpOf(trouble, item).startsWith('much')) || trouble === 'dark',
        trouble,
      ).toBe(true);
    }
    for (const kind of ['banjo', 'harmonica', 'windChime', 'rattle'] as const) {
      expect(helpOf('bored', thing(kind)), kind).not.toBe('none');
    }
    for (const id of ['hotBeans', 'burgoo', 'bread', 'coffee'] as const) {
      expect(helpOf('cold', thing('glassJar', { [id]: 100 })), id).toContain('inside');
    }
  });

  it('never makes a supper of what is not food', () => {
    expect(helpOf('hungry', thing('gasCan', { gasoline: 500 }))).toBe('none');
    expect(helpOf('cold', thing('gasCan', { gasoline: 500 }))).toBe('some inside');
    expect(helpOf('hungry', thing('mug', { water: 300 }))).toBe('none');
    expect(helpOf('hungry', thing('mug', { flour: 100, water: 100 }))).toBe('some inside');
  });

  it('takes tea and leaves the cup, if it is tea', () => {
    expect(helpOf('cold', thing('mug', { water: 300, brew: 300 }))).toBe('much inside');
    expect(helpOf('cold', thing('mug', { water: 300, brew: 30 }))).toBe('none');
    expect(helpOf('cold', thing('mug', { water: 300 }))).toBe('none');
    expect(helpOf('cold', thing('mug', { water: 300, brew: 300, gasoline: 5 }))).toBe('none');
    expect(helpOf('cold', thing('teaTin', { teaLeaves: 40 }))).toBe('some inside');
  });

  it('wants a light that lights', () => {
    expect(helpOf('dark', thing('flashlight'))).toBe('none');
    expect(answerTo('dark', thing('flashlight'))).not.toBe(NO_USE);
    expect(helpOf('dark', thing('flashlight', null, ['battery', 'battery']))).toBe('much thing');
    expect(helpOf('dark', thing('jarLantern'))).toBe('none');
    expect(helpOf('dark', thing('jarLantern', null, ['candle']))).toBe('much thing');
  });

  it('is food for the hungry, and something strong for the sleepy', () => {
    expect(helpOf('hungry', thing('foilSupper'))).toBe('much thing');
    expect(helpOf('hungry', thing('openBeans', { hotBeans: 400 }))).toBe('much inside');
    expect(helpOf('hungry', thing('openBeans', { hotBeans: 400, gasoline: 5 }))).toBe('none');
    expect(helpOf('tired', thing('mug', { coffee: 300, spentGrounds: 15 }))).toBe('much inside');
    expect(helpOf('bland', thing('jellyJar', { appleButter: 200 }))).toBe('much inside');
    expect(helpOf('bland', thing('glassJar', { pickles: 200, vinegar: 60 }))).toBe('much inside');
    expect(helpOf('bland', thing('glassJar', { water: 500, vinegar: 60 }))).toBe('none');
  });

  it('never takes the last thing a rider could want back', () => {
    for (const trouble of TROUBLES) {
      for (const kind of ['cash', 'wallet', 'bikeKey', 'keyring', 'letter', 'tinStar'] as const) {
        expect(helpOf(trouble, thing(kind))).toBe('none');
      }
    }
  });
});

describe('a neighbour', () => {
  const good = { help: 'much', keeps: 'thing', thanks: '' } as const;
  const fair = { ...good, help: 'some' } as const;
  const never = (): boolean => false;

  it('has a few troubles, in an order of their own, one to a visit', () => {
    const orders = new Set<string>();
    const all = new Set<Trouble | null>();
    for (let i = 0; i < 40; i++) {
      const who = new Neighbour('mode7', `shack:${i}:1`);
      const order: Array<Trouble | null> = [];
      for (let visit = 0; visit < TROUBLES_EACH; visit++) {
        expect(who.greet()).toBe(GRUMBLES[who.trouble ?? 'cold']);
        order.push(who.trouble);
        who.accept(thing('candle'), fair, never, true);
        expect(who.trouble).toBeNull();
      }
      expect(new Set(order).size).toBe(TROUBLES_EACH);
      order.forEach((t) => all.add(t));
      expect(who.greet()).toBe(CONTENT);
      orders.add(order.join());
    }
    expect(all).toEqual(new Set(TROUBLES));
    expect(orders.size).toBeGreaterThan(20);
  });

  it('gives a key, a recipe and a keepsake, and more for just the thing', () => {
    const who = new Neighbour('mode7', 'shack:1:1');
    const had = new Set<ItemKind>();
    const visit = (answer: typeof good | typeof fair): ItemKind[] => {
      who.greet();
      const gifts = who.accept(thing('candle'), answer, (k) => had.has(k), true);
      gifts.forEach((k) => had.add(k));
      return gifts;
    };
    expect(visit(good)).toEqual(['houseKey', 'lureRecipe']);
    expect(visit(fair)).toEqual(['lanternRecipe']);
    expect(visit(good)).toEqual(['tinStar', 'butterRecipe']);
  });

  it('gives a recipe where there is no house for a key', () => {
    expect(new Neighbour('a', 'b').accept(thing('cob'), fair, never, false)).toEqual([RECIPES[0]]);
  });
});

describe('gifts', () => {
  it('say what they are, and the best are not for sale', () => {
    for (const kind of [...RECIPES, 'tinStar'] as const) {
      expect(WRITTEN[kind]?.note).toBeTruthy();
      if (!ITEMS[kind].price) expect(interestIn('junk', thing(kind))).toBeNull();
    }
  });

  it('are set down on the step, and what is given stays given', () => {
    const inv = new Inventory();
    inv.add('backpack');
    const step = inv.arrive('floor');
    const mug = inv.setDown({ kind: 'mug', fill: { water: 200, brew: 200 } });
    const light = inv.setDown({ kind: 'flashlight', fill: null });
    inv.giveAway(mug?.id ?? -1, true);
    expect(inv.get(mug?.id ?? -1)?.fill).toBeNull();
    inv.giveAway(light?.id ?? -1, false);
    expect(inv.contents(step).map((i) => i.kind)).toEqual(['mug']);
    expect(inv.canUndo()).toBe(false);
  });

  it('have the key fit one house, wherever it is carried', () => {
    const inv = new Inventory();
    inv.add('jacket');
    inv.add('keyring');
    inv.arrive('floor');
    const key = inv.setDown({ kind: 'houseKey', fill: null, fits: 'mode7|ruin:9:1' });
    expect(inv.hasKeyTo('mode7|ruin:9:1')).toBe(true);
    expect(inv.hasKeyTo('mode7|ruin:8:1')).toBe(false);
    inv.leave('floor');
    expect(inv.hasKeyTo('mode7|ruin:9:1')).toBe(false);
    expect(inv.get(key?.id ?? -1)?.fits).toBe('mode7|ruin:9:1');
  });

  it('have the key gone from the ring once it has turned, and others left on it', () => {
    const inv = new Inventory();
    inv.add('jacket');
    const ring = inv.add('keyring')?.id ?? -1;
    inv.add('bikeKey');
    inv.arrive('floor');
    for (const fits of ['mode7|ruin:9:1', 'mode7|ruin:9:1', 'mode7|ruin:8:1']) {
      const key = inv.setDown({ kind: 'houseKey', fill: null, fits })?.id ?? -1;
      inv.move(key, inv.roomIn(ring, 'houseKey') as never);
    }
    expect(inv.contents(ring)).toHaveLength(4);
    inv.spendKeysTo('mode7|ruin:9:1');
    expect(inv.contents(ring).map((i) => i.fits)).toEqual([undefined, 'mode7|ruin:8:1']);
    expect(inv.canUndo()).toBe(false);
  });

  it('make a locked room worth the ride', () => {
    for (let i = 0; i < 100; i++) {
      const { loot, dark } = findsAt('mode7', `ruin:${i}:1:back`, 'backRoom');
      expect(loot.length).toBeGreaterThanOrEqual(3);
      expect(dark.length).toBeGreaterThanOrEqual(1);
      for (const { kind } of loot) expect(ITEM_KINDS).toContain(kind);
    }
    expect(gridsOf('floor')).toHaveLength(1);
  });
});
