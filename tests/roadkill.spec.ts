import { describe, expect, it } from 'vitest';

import { DISHES } from '../src/inventory/cooking.ts';
import { Inventory, usesLeft } from '../src/inventory/inventory.ts';
import { DICED, DIPPED, ITEMS, JOINED, MADE, type ItemKind } from '../src/inventory/items.ts';
import { answerTo } from '../src/inventory/neighbour.ts';
import type { Fill } from '../src/inventory/substances.ts';
import { demandFor, markupAt, worth } from '../src/inventory/trade.ts';
import { roadkillPoi } from '../src/render/roadkillLayer.ts';
import { BUILDING_SHAPES, buildingsInRange } from '../src/world/buildings.ts';
import { EDGE_X_M } from '../src/world/edges.ts';
import { pullOffFor } from '../src/world/pullOff.ts';
import { ROAD_HALF_M } from '../src/world/road.ts';
import { ROADKILL_X_M, roadkillInRange } from '../src/world/roadkill.ts';

const ROW_M = 4;
const FLAT = { at: () => 0 };
const CARCASSES = ['squirrel', 'raccoon', 'skunk', 'rattlesnake', 'porcupine'] as const;

/** A rider with both saddlebags and the hooks, and whatever else is asked for. */
function rider(...kinds: ItemKind[]): Inventory {
  const inv = new Inventory();
  for (const kind of ['saddlebag', 'saddlebag', 'hooks', ...kinds] as const) {
    expect(inv.add(kind), kind).not.toBeNull();
  }
  return inv;
}
const idOf = (inv: Inventory, kind: ItemKind): number =>
  inv.list().find((i) => i.kind === kind)?.id ?? -1;
const has = (inv: Inventory, kind: ItemKind): boolean => idOf(inv, kind) !== -1;
const use = (inv: Inventory, a: ItemKind, b: ItemKind): string | null | undefined => {
  const refusal = inv.using(idOf(inv, a), idOf(inv, b))?.refusal;
  if (refusal === null) inv.use(idOf(inv, a), idOf(inv, b));
  return refusal;
};
function jarOf(inv: Inventory, fill: Fill, kind: ItemKind = 'glassJar'): void {
  expect(inv.give(kind, fill)).toBeTruthy();
}

describe('roadkill', () => {
  const found = roadkillInRange('mode7', 0, 40000, ROW_M);

  it('is the same every time, and turns up often enough to look for', () => {
    expect(roadkillInRange('mode7', 0, 40000, ROW_M)).toEqual(found);
    expect(found.length).toBeGreaterThan(100);
    expect(new Set(found.map((f) => f.kind)).size).toBe(6);
  });

  it('is found whatever stretch is asked about', () => {
    const [some] = found;
    if (!some) throw new Error('none');
    expect(roadkillInRange('mode7', some.row, some.row, ROW_M)).toEqual([some]);
  });

  it('lies clear of anywhere else to stop, and of walls', () => {
    expect(ROADKILL_X_M).toBeGreaterThan(ROAD_HALF_M);
    expect(ROADKILL_X_M).toBeLessThan(EDGE_X_M);
    for (const b of buildingsInRange('mode7', 0, 40000, FLAT, ROW_M)) {
      const lane = pullOffFor(b, ROW_M);
      const end = b.row + BUILDING_SHAPES[b.design].lengthM / ROW_M;
      expect(end).toBeGreaterThan(b.row);
      expect(found.some((f) => f.row > lane.rowStart - 2 && f.row < lane.rowEnd + 2)).toBe(false);
    }
  });

  it('is stopped for on the pavement, just short of it', () => {
    for (const r of found.slice(0, 20)) {
      const { stop } = roadkillPoi(r, 0, ROW_M);
      expect(stop?.row).toBeLessThan(r.row);
      expect(Math.abs(stop?.laneX(r.row) ?? Infinity)).toBeLessThan(ROAD_HALF_M);
      expect(Math.sign(stop?.laneX(r.row) ?? 0)).toBe(r.side);
    }
  });
});

describe('butchering', () => {
  it.each(CARCASSES)('gives the same parts of a %s with a jar as without, and more in it', (k) => {
    const [cut, made] = [DICED[k], MADE[k]];
    const parts = [made?.into, ...(made?.leaves ?? [])].sort();
    expect([...(cut?.leaves ?? [])].sort()).toEqual(parts);

    const inv = rider('pocketKnife', k, 'glassJar');
    expect(use(inv, k, 'glassJar')).toBeNull();
    expect(has(inv, k)).toBe(false);
    for (const part of parts) expect(part && has(inv, part), part).toBe(true);
    expect(inv.get(idOf(inv, 'glassJar'))?.fill).toEqual(cut?.fill);
  });

  it('takes a knife, of either kind', () => {
    const inv = rider('squirrel', 'glassJar');
    expect(use(inv, 'squirrel', 'glassJar')).toBe('noKnife');
    inv.add('boneKnife');
    expect(use(inv, 'squirrel', 'glassJar')).toBeNull();
  });
});

describe('tanning', () => {
  const black: Fill = { water: 500, salt: 10, brew: 30000 };

  it('wants strong tea, enough of it, and salt', () => {
    for (const [fill, why] of [
      [{ water: 500 }, 'tooWeak'],
      [{ water: 100, salt: 10, brew: 9000 }, 'tooLittle'],
      [{ water: 500, brew: 30000 }, 'wouldRot'],
    ] as const) {
      const inv = rider('rawPelt');
      jarOf(inv, fill);
      expect(use(inv, 'rawPelt', 'glassJar')).toBe(why);
    }
  });

  it('takes a day, and uses up what it soaks in', () => {
    const inv = rider('rawPelt');
    jarOf(inv, black);
    expect(use(inv, 'rawPelt', 'glassJar')).toBeNull();
    expect(inv.get(idOf(inv, 'glassJar'))?.fill?.water).toBeLessThan(250);
    inv.age(0.6);
    expect(has(inv, 'tannedPelt')).toBe(false);
    inv.age(0.6);
    expect(has(inv, 'tannedPelt')).toBe(true);
    expect(has(inv, 'wetPelt')).toBe(false);
  });
});

describe('putting things together', () => {
  it('needs what holds them, and uses some of it', () => {
    const inv = rider('tannedPelt', 'raccoonTail');
    expect(use(inv, 'raccoonTail', 'tannedPelt')).toBe('noThread');
    inv.add('threadedNeedle');
    expect(use(inv, 'raccoonTail', 'tannedPelt')).toBeNull();
    expect(has(inv, 'coonskinCap')).toBe(true);
    for (const gone of ['tannedPelt', 'raccoonTail'] as const) {
      expect(has(inv, gone), gone).toBe(false);
    }
    expect(inv.get(idOf(inv, 'threadedNeedle'))?.left).toBe(4);
  });

  it('runs out of thread, and leaves the needle', () => {
    const inv = rider('threadedNeedle');
    for (let i = 0; i < 5; i++) {
      inv.add('snakeskin');
      expect(use(inv, 'snakeskin', 'threadedNeedle')).toBeNull();
    }
    expect(has(inv, 'threadedNeedle')).toBe(false);
    expect(has(inv, 'needle')).toBe(true);
    expect(inv.get(idOf(inv, 'needle'))?.left).toBeUndefined();
  });

  it('takes one length off a ball of twine, whatever is made with it', () => {
    const inv = rider('twine', 'needle', 'smallBones', 'teaspoon');
    const left = (): number => usesLeft(inv.get(idOf(inv, 'twine')) ?? { kind: 'apple' });
    expect(left()).toBe(20);
    expect(use(inv, 'twine', 'needle')).toBeNull();
    expect(left()).toBe(19);
    expect(use(inv, 'smallBones', 'teaspoon')).toBeNull();
    expect(has(inv, 'windChime')).toBe(true);
    expect(left()).toBe(18);
    inv.undo();
    expect(left()).toBe(19);
    expect(worth({ kind: 'twine', fill: null, left: 10 })).toBe(60);
  });

  it('takes only a dab of glue', () => {
    const inv = rider('boneHandle', 'pocketKnife');
    expect(use(inv, 'boneHandle', 'pocketKnife')).toBe('noGlue');
    jarOf(inv, { glue: 100 }, 'mug');
    expect(use(inv, 'boneHandle', 'pocketKnife')).toBeNull();
    expect(has(inv, 'boneKnife')).toBe(true);
    expect(inv.get(idOf(inv, 'mug'))?.fill).toEqual({ glue: 90 });
  });

  it('goes from a wreck to a banjo', () => {
    const inv = rider('wrench', 'broomHandle', 'wire');
    inv.arrive('floor');
    expect(inv.unearth({ kind: 'carWheel', fill: null }, () => 0)).not.toBeNull();
    expect(inv.stuck(idOf(inv, 'carWheel'))).toBe('heavy');
    expect(use(inv, 'wrench', 'carWheel')).toBeNull();
    expect(has(inv, 'bareWheel')).toBe(true);
    jarOf(inv, { sand: 300 });
    expect(use(inv, 'rustyHubcap', 'glassJar')).toBeNull();
    expect(inv.get(idOf(inv, 'glassJar'))?.fill).toEqual({ sand: 200 });
    expect(use(inv, 'broomHandle', 'shinyHubcap')).toBeNull();
    expect(use(inv, 'wire', 'hubcapStick')).toBeNull();
    expect(has(inv, 'banjo')).toBe(true);
  });

  it('dips twine in tallow for a candle', () => {
    const inv = rider('twine');
    jarOf(inv, { tallow: 100 });
    expect(use(inv, 'twine', 'glassJar')).toBeNull();
    expect(has(inv, 'candle')).toBe(true);
    expect(inv.get(idOf(inv, 'twine'))?.left).toBe(19);
    expect(inv.get(idOf(inv, 'candle'))?.left).toBeUndefined();
  });

  it('dips the last of the twine too', () => {
    const inv = rider('twine');
    jarOf(inv, { tallow: 2100 }, 'gallonJug');
    for (let i = 0; i < 20; i++) expect(use(inv, 'twine', 'gallonJug')).toBeNull();
    expect(has(inv, 'twine')).toBe(false);
    expect(inv.list().filter((i) => i.kind === 'candle')).toHaveLength(20);
    expect(inv.get(idOf(inv, 'gallonJug'))?.fill).toEqual({ tallow: 100 });
  });

  it('can all be put in a bag', () => {
    for (const { into } of JOINED) expect(rider().add(into), into).not.toBeNull();
    for (const dip of Object.values(DIPPED)) expect(rider().add(dip.into)).not.toBeNull();
  });
});

describe('the hooks', () => {
  it('take one thing each, of the kind that hangs', () => {
    const inv = rider('raccoonTail', 'rattle', 'lighter');
    const hooks = idOf(inv, 'hooks');
    const at = (grid: number, y = 0) => ({ bag: hooks, grid, x: 0, y, turn: 0, flipped: false });
    expect(inv.refusal('lighter', at(0) as never, idOf(inv, 'lighter'))).toBe('noLoop');
    expect(inv.move(idOf(inv, 'raccoonTail'), at(1) as never)).toBe(true);
    expect(inv.hung()).toEqual([null, 'raccoonTail', null]);
    const beside = { ...at(1), x: 3 };
    expect(inv.refusal('rattle', beside as never, idOf(inv, 'rattle'))).toBe('taken');
  });

  it('are pointed out to whatever could go on them', () => {
    const inv = rider('raccoonTail', 'rattle', 'lighter');
    const [tail, rattle] = [idOf(inv, 'raccoonTail'), idOf(inv, 'rattle')];
    const at = { bag: idOf(inv, 'hooks'), grid: 1, x: 0, y: 0, turn: 0, flipped: false } as const;
    inv.move(tail, at);
    expect(inv.hooksFor(rattle)).toEqual([true, false, true]);
    // It can go back where it came from.
    expect(inv.hooksFor(tail)).toEqual([true, true, true]);
    expect(inv.hooksFor(idOf(inv, 'lighter'))).toEqual([false, false, false]);
  });

  it('are never filled by themselves', () => {
    const inv = new Inventory();
    inv.add('hooks');
    while (inv.add('rattle')) void 0;
    expect(inv.hung()).toEqual([null, null, null]);
  });

  it('have room for everything that hangs', () => {
    for (const [kind, { hangs, w, h }] of Object.entries(ITEMS)) {
      if (hangs) expect(w <= 5 && h <= 4, kind).toBe(true);
    }
  });
});

describe('a skunk', () => {
  it('puts prices up everywhere but the taxidermist, until it is gone', () => {
    const inv = rider('skunk');
    expect(inv.reeks()).toBe(true);
    expect(markupAt('diner', true)).toBeGreaterThan(markupAt('diner'));
    expect(markupAt('taxidermy', true)).toBe(markupAt('taxidermy'));
    inv.discard(idOf(inv, 'skunk'));
    expect(inv.reeks()).toBe(false);
  });
});

describe('what comes of the road', () => {
  it('has a use or a taker, besides being sold', () => {
    const made = new Set<string>([
      ...JOINED.flatMap(({ of, with: by }) => (by ? [...of, by] : of)),
      ...Object.keys(DIPPED),
      ...Object.keys(DICED),
      ...Object.keys(MADE),
    ]);
    const wanted = (kind: ItemKind): boolean =>
      (['cold', 'bored', 'hungry'] as const).some((t) => {
        const answer = answerTo(t, { kind, fill: null, holds: [] });
        return typeof answer === 'object' && answer !== null;
      });
    for (const kind of [
      ...CARCASSES,
      'antler',
      'rawPelt',
      'tannedPelt',
      'squirrelTail',
      'raccoonTail',
      'rattle',
      'snakeskin',
      'quills',
      'smallBones',
      'bigBones',
      'boneHandle',
      'needle',
      'threadedNeedle',
      'twine',
      'glassEye',
      'broomHandle',
      'rustyHubcap',
      'shinyHubcap',
      'hubcapStick',
      'banjo',
      'rustCritter',
      'windChime',
      'coonskinCap',
    ] as const) {
      const used = made.has(kind) || ITEMS[kind].hangs === true || wanted(kind);
      expect(used, kind).toBe(true);
    }
    expect(demandFor('taxidermy', 'hatband')).toBe('needed');
    expect(DISHES.jerky.from).toHaveProperty('meat');
  });
});
