import { describe, expect, it } from 'vitest';

import { searchCatalog, CATALOG } from '../src/debug/itemCatalog.ts';
import { Inventory, type SavedInventory } from '../src/inventory/inventory.ts';
import { STARTING_ITEMS, type ItemKind } from '../src/inventory/items.ts';
import { Neighbour } from '../src/inventory/neighbour.ts';

function packed(): Inventory {
  const inv = new Inventory();
  for (const kind of STARTING_ITEMS) inv.add(kind);
  for (const kind of ['backpack', 'trout', 'glassJar'] as const) inv.add(kind);
  inv.give('mug', { coffee: 200 });
  inv.setMoney(1234);
  return inv;
}
/** Through the same text it is stored as. */
const reload = (save: SavedInventory): Inventory => {
  const inv = new Inventory();
  inv.restore(JSON.parse(JSON.stringify(save)) as SavedInventory);
  return inv;
};
const things = (inv: Inventory): unknown[] => inv.list().sort((a, b) => a.id - b.id);

describe('a saved inventory', () => {
  it('keeps both saddlebags, and what is in them, from when each had a side', () => {
    const inv = new Inventory();
    const left = inv.add('saddlebag')?.id ?? -1;
    const right = inv.add('saddlebag')?.id ?? -1;
    inv.add('trout', { bag: right, grid: 0, x: 0, y: 0, turn: 0, flipped: false });
    const old = JSON.parse(JSON.stringify(inv.save())) as { items: { id: number; kind: string }[] };
    for (const item of old.items) {
      if (item.id === left) item.kind = 'saddlebagLeft';
      if (item.id === right) item.kind = 'saddlebagRight';
    }
    expect(things(reload(old as unknown as SavedInventory))).toEqual(things(inv));
  });

  it('comes back as it was', () => {
    const inv = packed();
    const back = reload(inv.save());
    expect(things(back)).toEqual(things(inv));
    expect(back.money).toBe(1234);
    expect(back.hasHad('trout')).toBe(true);
    // What is new does not take the place of what is old.
    const next = back.add('candle');
    expect(inv.list().some((i) => i.id === next?.id)).toBe(false);
  });

  it('keeps what was cooking where it had got to', () => {
    const inv = packed();
    const trout = inv.give('foilTrout');
    const engine = inv.inSlot('engine')?.id ?? -1;
    inv.move(trout?.id ?? -1, { bag: engine, grid: 0, x: 1, y: 0, turn: 0, flipped: false });
    inv.cook(10);
    const back = reload(inv.save());
    expect(back.cookingOf(trout?.id ?? -1)).toEqual(inv.cookingOf(trout?.id ?? -1));
  });

  it('leaves a place behind, with what lay there still in it', () => {
    const inv = packed();
    const floor = inv.arrive('floor');
    const candle = inv.setDown({ kind: 'candle', fill: null });
    const back = reload(inv.save());
    expect(back.inSlot('floor')).toBeUndefined();
    expect(back.list().some((i) => i.id === candle?.id)).toBe(false);
    back.arrive('floor', floor);
    expect(back.contents(floor).map((i) => i.id)).toEqual([candle?.id]);
  });

  it('takes what was on the counter back into the bags', () => {
    const inv = packed();
    inv.arrive('shelf');
    const counter = inv.arrive('counter');
    const trout = inv.list().find((i) => i.kind === 'trout')?.id ?? -1;
    inv.dealWith(() => ({
      cents: 1,
      thing: null,
      inside: null,
      held: [],
      how: 'all',
      rate: 'fair',
    }));
    expect(inv.move(trout, inv.roomIn(counter, 'trout') ?? { slot: 'seat' })).toBe(true);
    expect(
      reload(inv.save())
        .list()
        .some((i) => i.id === trout),
    ).toBe(true);
  });

  it('lives through the game changing under it', () => {
    const inv = packed();
    const save = inv.save();
    const items = save.items.map((i) => {
      if (i.kind === 'glassJar') return { ...i, kind: 'philtre' as ItemKind };
      // As if the bag had shrunk.
      if (i.kind === 'trout' && i.at && 'x' in i.at) return { ...i, at: { ...i.at, x: 90 } };
      return i;
    });
    const back = reload({ ...save, items });
    expect(back.list().map((i) => i.kind)).not.toContain('philtre');
    expect(back.list().filter((i) => i.kind === 'trout')).toHaveLength(1);
  });
});

describe('a saved neighbour', () => {
  it('remembers who helped, and what is still wrong', () => {
    const who = new Neighbour('mode7', 'shack:1:1');
    who.greet();
    who.accept({ kind: 'candle' }, { help: 'some', keeps: 'thing', thanks: '' }, () => false, true);
    const back = new Neighbour('mode7', 'shack:1:1', who.past());
    expect(back.greet()).toBe(who.greet());
    expect(back.trouble).toBe(who.trouble);
    expect([...back.given]).toEqual(['candle']);
  });
});

describe('the item catalog', () => {
  const first = (query: string): string | undefined => searchCatalog(query)[0]?.name;

  it('shows everything by name', () => {
    expect(searchCatalog('  ')).toBe(CATALOG);
    const names = CATALOG.filter((e) => !e.fill).map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('finds things by part of a name, badly spelt, or by what is in them', () => {
    expect(first('trout')).toBe('Trout');
    expect(first('lantrn')).toMatch(/lantern/i);
    expect(first('cider')).toMatch(/cider/i);
    expect(searchCatalog('grounds').map((e) => e.name)).toContain('Coffee can');
    expect(searchCatalog('xqzzv')).toHaveLength(0);
  });
});
