import { existsSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { Inventory } from '../src/inventory/inventory.ts';
import { ITEMS, type ItemKind } from '../src/inventory/items.ts';
import { strength, volume, type Fill } from '../src/inventory/substances.ts';
import { WaterTap } from '../src/inventory/waterTap.ts';
import { scenesAt } from '../src/ui/scenes.ts';

function holding(kind: ItemKind, fill: Fill | null) {
  const inv = new Inventory();
  inv.add('backpack');
  inv.arrive('floor');
  const id = inv.setDown({ kind, fill })?.id ?? -1;
  return { inv, id };
}
const run = (tap: WaterTap, inv: Inventory, id: number, seconds = 10): number => {
  let frames = 0;
  while (frames < seconds * 60 && tap.run(inv, id, 1 / 60)) frames++;
  return frames / 60;
};

describe('a hose', () => {
  it.each(['glassJar', 'mug', 'canteen', 'gallonJug', 'coffeeCan'] as const)(
    'fills a %s for nothing, in time to stop part way',
    (kind) => {
      const { inv, id } = holding(kind, null);
      inv.setMoney(500);
      const took = run(new WaterTap(false), inv, id);
      expect(took).toBeGreaterThan(2);
      expect(took).toBeLessThan(3);
      expect(inv.get(id)?.fill).toEqual({ water: ITEMS[kind].capacityMl });
      expect(inv.money).toBe(500);
    },
  );

  it('gives nothing while it is locked', () => {
    const { inv, id } = holding('glassJar', null);
    expect(new WaterTap(true).run(inv, id, 1)).toBe(false);
    expect(inv.get(id)?.fill).toBeNull();
  });

  it('runs in on top of what is there, which does what it does in water', () => {
    const dough = holding('glassJar', { flour: 200 });
    run(new WaterTap(false), dough.inv, dough.id);
    expect(dough.inv.get(dough.id)?.fill).toEqual({ flour: 200, water: 300 });

    const tea = holding('glassJar', { teaLeaves: 20 });
    run(new WaterTap(false), tea.inv, tea.id);
    const fill = tea.inv.get(tea.id)?.fill ?? null;
    expect(volume(fill)).toBe(ITEMS.glassJar.capacityMl);
    expect(strength(fill)).toBeCloseTo(400 / 480, 2);
  });

  it('keeps out of the tank, and out of what holds nothing', () => {
    const { inv, id } = holding('cheesecloth', null);
    const tank = inv.add('gasTank')?.id ?? -1;
    inv.setFuel(0.5);
    const { ml } = inv.fuel();
    expect(inv.pumpRefusal(tank, 'water')).toBe('fuelOnly');
    expect(new WaterTap(false).run(inv, tank, 1)).toBe(false);
    expect(inv.fuel().ml).toBe(ml);
    expect(inv.pumpRefusal(id, 'water')).toBe('notContainer');
  });

  it('is round the side of the stands and bait shops, each with a picture', () => {
    for (const place of ['produce', 'bait'] as const) {
      expect(scenesAt(place)).toEqual(['counter', 'hose']);
      expect(existsSync(`public/sprites/scenes/${place}-hose.png`)).toBe(true);
    }
    for (const place of ['garage', 'diner', 'junk'] as const) {
      expect(scenesAt(place)).not.toContain('hose');
    }
  });

  it('is out back of a shack too, and never locked there', () => {
    expect(scenesAt('shack')).toEqual(['porch', 'hose']);
    expect(existsSync('public/sprites/scenes/shack-hose.png')).toBe(true);
    expect(existsSync('public/sprites/scenes/way-porch.png')).toBe(true);
  });
});
