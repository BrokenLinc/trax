import { describe, expect, it } from 'vitest';

import { Inventory } from '../src/inventory/inventory.ts';
import { ITEMS } from '../src/inventory/items.ts';
import { findsAt } from '../src/inventory/scavenge.ts';
import { volume } from '../src/inventory/substances.ts';

const PLACES = Array.from({ length: 300 }, (_, i) => `ruin:${i * 97}:1`);

describe('finds', () => {
  it('are the same on every visit and differ between places', () => {
    for (const place of PLACES.slice(0, 20)) {
      expect(findsAt('mode7', place).loot).toEqual(findsAt('mode7', place).loot);
    }
    const hauls = PLACES.map((p) => JSON.stringify(findsAt('mode7', p).loot));
    expect(new Set(hauls).size).toBeGreaterThan(PLACES.length * 0.95);
  });

  it('are three to six different things that could be carried off, none overfull', () => {
    for (const place of PLACES) {
      const { loot } = findsAt('mode7', place);
      expect(loot.length).toBeGreaterThanOrEqual(3);
      expect(loot.length).toBeLessThanOrEqual(6);
      expect(new Set(loot.map((l) => l.kind)).size).toBe(loot.length);
      for (const { kind, fill } of loot) {
        const { fixed, capacityMl = 0 } = ITEMS[kind];
        expect(fixed).toBeFalsy();
        expect(volume(fill)).toBeLessThanOrEqual(capacityMl);
      }
    }
  });

  it('turn up gasoline often enough to keep going', () => {
    const cans = PLACES.filter((p) =>
      findsAt('mode7', p).loot.some((l) => l.kind === 'gasCan' && volume(l.fill) > 0),
    );
    expect(cans.length).toBeGreaterThan(PLACES.length * 0.25);
  });
});

describe('the floor of a place', () => {
  it('holds what is dug up until it is taken, and what is left there', () => {
    const inv = new Inventory();
    const { rng } = findsAt('mode7', 'here');
    const here = inv.arrive('floor');
    const mug = inv.unearth({ kind: 'mug', fill: null }, rng);
    const beans = inv.unearth({ kind: 'beans', fill: null }, rng);
    if (!mug || !beans) throw new Error('expected room on a bare floor');
    const pocket = inv.findRoom('beans');
    if (!pocket) throw new Error('expected room in a pocket');
    expect(pocket).not.toHaveProperty('bag', here);
    expect(inv.move(beans.id, pocket)).toBe(true);

    inv.leave('floor');
    expect(inv.list().map((i) => i.kind)).toEqual(['jacket', 'beans']);
    const there = inv.arrive('floor');
    expect(there).not.toBe(here);
    expect(inv.contents(there)).toHaveLength(0);

    inv.arrive('floor', here);
    expect(inv.contents(here).map((i) => i.kind)).toEqual(['mug']);
  });

  it('keeps back what there is no room for', () => {
    const inv = new Inventory();
    const { rng } = findsAt('mode7', 'here');
    inv.arrive('floor');
    let laid = 0;
    while (laid < 50 && inv.unearth({ kind: 'gasCan', fill: null }, rng)) laid++;
    expect(laid).toBeGreaterThanOrEqual(1);
    expect(laid).toBeLessThan(50);
  });

  it('counts for nothing in the room the rider has, and is never packed by itself', () => {
    const inv = new Inventory();
    const before = inv.squares();
    const floor = inv.arrive('floor');
    expect(inv.squares()).toEqual(before);
    // Too big for any pocket, so with only the floor free it goes nowhere.
    expect(inv.findRoom('gasCan')).toBeNull();
    expect(inv.stuck(floor)).toBe('fixed');
  });
});
