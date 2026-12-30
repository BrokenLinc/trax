import { describe, expect, it } from 'vitest';

import { Inventory, type Loot } from '../src/inventory/inventory.ts';
import { ITEMS } from '../src/inventory/items.ts';
import { findsAt } from '../src/inventory/scavenge.ts';
import { volume } from '../src/inventory/substances.ts';
import type { BuildingDesign } from '../src/world/buildings.ts';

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

describe('finds in wrecks', () => {
  const kinds = (design: 'rustedCar' | 'burntCar') =>
    PLACES.map((p) => findsAt('mode7', p, design).loot.map((l) => l.kind));

  it('are fewer the worse the car, but never none', () => {
    const [rusted, burnt] = [kinds('rustedCar'), kinds('burntCar')];
    for (const found of rusted) expect(found.length).toBeGreaterThanOrEqual(2);
    for (const found of burnt) expect(found.length).toBeGreaterThanOrEqual(1);
    expect(rusted.flat().length).toBeGreaterThan(burnt.flat().length * 1.4);
  });

  it('are nothing that would have burned, after a fire', () => {
    const found = new Set(kinds('burntCar').flat());
    for (const kind of ['roadMap', 'blanket', 'letter', 'gasCan'] as const) {
      expect(found.has(kind)).toBe(false);
    }
  });
});

describe('a backpack', () => {
  const packs = (loot: readonly Loot[]) => loot.filter((l) => l.kind === 'backpack').length;
  const DESIGNS = ['ruin', 'rustedCar', 'burntCar'] as const;

  it.each(DESIGNS)('is always there, once, in a %s for a rider without one', (design) => {
    for (const place of PLACES) {
      const { loot, dark } = findsAt('mode7', place, design, false);
      expect(packs(loot)).toBe(1);
      expect(packs(dark)).toBe(0);
      // One of the first things to turn up, and in place of nothing.
      expect(packs(loot.slice(0, 2))).toBe(1);
      const rest = findsAt('mode7', place, design, true).loot.filter((l) => l.kind !== 'backpack');
      expect(loot.filter((l) => l.kind !== 'backpack')).toEqual(rest);
    }
  });

  it('is only a rare find in a sedan for a rider who has one', () => {
    const share = (design: BuildingDesign) =>
      PLACES.filter((p) => packs(findsAt('mode7', p, design, true).loot)).length / PLACES.length;
    expect(share('rustedCar')).toBeLessThan(0.2);
    expect(share('rustedCar')).toBeGreaterThan(0);
    expect(share('ruin')).toBe(0);
  });

  it.each(DESIGNS)(
    'has room to stand up in a %s, and room for the rest once it is worn',
    (design) => {
      for (const place of PLACES) {
        const inv = new Inventory();
        inv.arrive('floor');
        const { loot, rng } = findsAt('mode7', place, design, false);
        for (const l of loot) {
          const at = inv.unearth(l, rng)?.at;
          expect(at, `${place} ${l.kind}`).toBeTruthy();
          if (l.kind !== 'backpack') continue;
          expect(at).toMatchObject({ turn: 0 });
          const pack = inv.list().find((i) => i.kind === 'backpack')?.id ?? -1;
          expect(inv.move(pack, { slot: 'backpack' })).toBe(true);
        }
      }
    },
  );

  it('is had only while it is with the rider', () => {
    const inv = new Inventory();
    expect(inv.has('backpack')).toBe(false);
    const pack = inv.add('backpack');
    expect(inv.has('backpack')).toBe(true);
    expect(inv.discard(pack?.id ?? -1)).toBe(true);
    expect(inv.has('backpack')).toBe(false);
  });
});

describe('a flashlight', () => {
  it('shines with both batteries in, and only for whoever owns it', () => {
    const inv = new Inventory();
    inv.add('backpack');
    const light = inv.add('flashlight')?.id ?? -1;
    expect(inv.hasLight()).toBe(false);
    inv.add('battery');
    expect(inv.hasLight()).toBe(false);
    const second = inv.add('battery')?.id ?? -1;
    expect(inv.get(second)?.at).toMatchObject({ bag: light });
    expect(inv.hasLight()).toBe(true);
    inv.discard(second);
    expect(inv.hasLight()).toBe(false);

    inv.arrive('shelf');
    inv.stock([{ kind: 'flashlight', fill: null }]);
    expect(inv.hasLight()).toBe(false);
  });

  it('finds more in a house, sometimes in a car, and nothing in a burnt one', () => {
    const hidden = (design: BuildingDesign): number[] =>
      PLACES.map((p) => findsAt('mode7', p, design).dark.length);
    expect(Math.min(...hidden('ruin'))).toBe(1);
    expect(Math.max(...hidden('ruin'))).toBe(3);
    expect(new Set(hidden('rustedCar'))).toEqual(new Set([0, 1, 2]));
    expect(Math.max(...hidden('burntCar'))).toBe(0);
    for (const place of PLACES) {
      const { loot, dark } = findsAt('mode7', place);
      const kinds = [...loot, ...dark].map((l) => l.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
    }
  });
});

describe('the floor of a place', () => {
  it('has everything lying on it the right way up while there is room', () => {
    for (const place of PLACES.slice(0, 60)) {
      const inv = new Inventory();
      const { loot, rng } = findsAt('mode7', place);
      inv.arrive('floor');
      loot.forEach((l, i) => {
        const at = inv.unearth(l, rng)?.at;
        // Squeezed in late, something long may lie on its side, but never on its head.
        if (at && 'turn' in at) expect(at.turn).toBeLessThanOrEqual(i === 0 ? 0 : 1);
      });
    }
  });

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

  it('has things pushed together when something big turns up', () => {
    for (const place of PLACES.slice(0, 60)) {
      const inv = new Inventory();
      const { rng } = findsAt('mode7', place);
      const floor = inv.arrive('floor');
      const kinds = ['letter', 'battery', 'teaTin', 'blanket', 'gasCan', 'backpack'] as const;
      for (const kind of kinds) inv.unearth({ kind, fill: null }, rng);
      expect(inv.contents(floor), place).toHaveLength(kinds.length);
    }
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
