import { describe, expect, it } from 'vitest';

import { Inventory } from '../src/inventory/inventory.ts';
import type { ItemKind } from '../src/inventory/items.ts';
import { PlayerController } from '../src/player/controller.ts';
import { DEFAULT_FUEL, FuelMeter } from '../src/player/fuel.ts';
import { createPlayerState } from '../src/player/state.ts';

const TANK_ML = 8000;
const BOUNDS = { minX: -10, maxX: 10 };

function rider(): Inventory {
  const inv = new Inventory();
  for (const kind of ['gasTank', 'backpack'] as const) inv.add(kind);
  return inv;
}
const idOf = (inv: Inventory, kind: ItemKind): number =>
  inv.list().find((i) => i.kind === kind)?.id ?? -1;

describe('the gas tank', () => {
  it('starts full and never leaves the bike', () => {
    const inv = rider();
    const tank = idOf(inv, 'gasTank');
    expect(inv.fuel()).toEqual({ ml: TANK_ML, capacityMl: TANK_ML });
    expect(inv.stuck(tank)).toBe('fixed');
    expect(inv.discard(tank)).toBe(false);
    expect(inv.add('gasTank')).toBeNull();
  });

  it('is filled from a can like any container, and drained into one', () => {
    const inv = rider();
    inv.add('gasCan');
    inv.burnFuel(5000);
    expect(inv.use(idOf(inv, 'gasCan'), idOf(inv, 'gasTank'))).toBe(true);
    expect(inv.fuel().ml).toBe(3000 + 3800);
    expect(inv.undo()).toBe(true);
    expect(inv.fuel().ml).toBe(3000);
    inv.empty(idOf(inv, 'gasCan'));
    expect(inv.using(idOf(inv, 'gasCan'), idOf(inv, 'gasTank'))?.refusal).toBe('nothingToPour');
  });

  it('takes nothing but gasoline', () => {
    const inv = rider();
    inv.add('canteen');
    inv.burnFuel(5000);
    expect(inv.using(idOf(inv, 'canteen'), idOf(inv, 'gasTank'))?.refusal).toBe('notFuel');
    expect(inv.use(idOf(inv, 'canteen'), idOf(inv, 'gasTank'))).toBe(false);
  });

  it('runs dry and no further', () => {
    const inv = rider();
    inv.burnFuel(TANK_ML + 500);
    expect(inv.fuel().ml).toBe(0);
    inv.setFuel(0.5);
    expect(inv.fuel().ml).toBe(TANK_ML / 2);
  });
});

describe('burning fuel', () => {
  it('empties a tank over its range, however short the steps', () => {
    for (const step of [0.01, 0.37, 50]) {
      const meter = new FuelMeter();
      let burnt = 0;
      const steps = Math.round(1000 / step);
      for (let i = 0; i < steps; i++) burnt += meter.burn(step, TANK_ML, DEFAULT_FUEL);
      const expected = TANK_ML / DEFAULT_FUEL.rangeKm;
      expect(Math.abs(burnt - expected)).toBeLessThanOrEqual(1);
    }
  });

  it('can be switched off, and costs nothing standing still', () => {
    const meter = new FuelMeter();
    expect(meter.burn(5000, TANK_ML, { ...DEFAULT_FUEL, burns: false })).toBe(0);
    expect(meter.burn(0, TANK_ML, DEFAULT_FUEL)).toBe(0);
  });
});

describe('riding on empty', () => {
  const ride = (speed: number, topSpeed: number): number => {
    const controller = new PlayerController();
    const player = createPlayerState({ distance: 0 });
    player.speed = speed;
    controller.forward = true;
    for (let i = 0; i < 1200; i++) controller.update(player, 1 / 60, BOUNDS, 4, 0, false, topSpeed);
    return player.speed;
  };

  it('still limps along from a standstill', () => {
    expect(ride(0, DEFAULT_FUEL.limpSpeed)).toBeCloseTo(DEFAULT_FUEL.limpSpeed, 1);
  });

  it('coasts down from speed instead of stopping dead', () => {
    expect(ride(10, DEFAULT_FUEL.limpSpeed)).toBeCloseTo(DEFAULT_FUEL.limpSpeed, 1);
    const controller = new PlayerController();
    const player = createPlayerState({ distance: 0 });
    player.speed = 10;
    controller.forward = true;
    controller.update(player, 1 / 60, BOUNDS, 4, 0, false, DEFAULT_FUEL.limpSpeed);
    expect(player.speed).toBeGreaterThan(9.9);
  });
});
