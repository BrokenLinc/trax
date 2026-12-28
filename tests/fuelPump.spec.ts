import { describe, expect, it } from 'vitest';

import { FuelPump, pumpPricePerL } from '../src/inventory/fuelPump.ts';
import { Inventory } from '../src/inventory/inventory.ts';
import { ITEMS } from '../src/inventory/items.ts';
import { volume } from '../src/inventory/substances.ts';

const PRICE = pumpPricePerL(0.15);

function rider(fuelShare: number) {
  const inv = new Inventory();
  const tank = inv.add('gasTank')?.id ?? -1;
  inv.setFuel(fuelShare);
  return { inv, tank };
}

const runDry = (pump: FuelPump, inv: Inventory, id: number): number => {
  let frames = 0;
  while (pump.run(inv, id, 1 / 60)) if (++frames > 6000) throw new Error('never stops');
  return frames / 60;
};

describe('pump', () => {
  it('takes no money until it runs, and none once the tank is full', () => {
    const { inv, tank } = rider(1);
    inv.setMoney(1000);
    const pump = new FuelPump(PRICE);
    expect(pump.run(inv, tank, 1)).toBe(false);
    expect(inv.money).toBe(1000);
  });

  it('charges for what it pumps, never a whole cent too much', () => {
    for (const share of [0, 0.1, 0.333, 0.5, 0.77, 0.999]) {
      const { inv, tank } = rider(share);
      inv.setMoney(4000);
      const pump = new FuelPump(PRICE);
      const { ml, capacityMl } = inv.fuel();
      expect(runDry(pump, inv, tank)).toBeLessThan(8);
      expect(inv.fuel().ml).toBe(capacityMl);
      expect(pump.pumpedMl).toBe(capacityMl - ml);
      expect(pump.paid).toBe(Math.ceil(((capacityMl - ml) * PRICE) / 1000));
      expect(inv.money).toBe(4000 - pump.paid);
    }
  });

  it('takes the money as it runs, a few cents at a time', () => {
    const { inv, tank } = rider(0);
    inv.setMoney(4000);
    const pump = new FuelPump(PRICE);
    let last = 4000;
    while (pump.run(inv, tank, 1 / 60)) {
      expect(last - inv.money).toBeLessThanOrEqual(3);
      expect(Number.isInteger(inv.money)).toBe(true);
      expect(pump.paid - (pump.pumpedMl * PRICE) / 1000).toBeGreaterThanOrEqual(0);
      expect(pump.paid - (pump.pumpedMl * PRICE) / 1000).toBeLessThan(1);
      last = inv.money;
    }
  });

  it('stops when the money runs out, having given all that it bought', () => {
    const { inv, tank } = rider(0);
    inv.setMoney(300);
    const pump = new FuelPump(PRICE);
    runDry(pump, inv, tank);
    expect(inv.money).toBe(0);
    expect(pump.canRun(0)).toBe(false);
    expect(inv.fuel().ml).toBe(Math.floor(300_000 / PRICE));
  });

  it('charges one thing after another on the same visit', () => {
    const { inv } = rider(1);
    inv.setMoney(1000);
    const pump = new FuelPump(PRICE);
    const bottle = inv.add('waterBottle')?.id ?? -1;
    inv.add('backpack');
    const mug = inv.add('mug')?.id ?? -1;
    expect(inv.pumpRefusal(inv.add('houseKey')?.id ?? -1)).toBe('notContainer');
    if (inv.get(bottle)?.fill) {
      expect(inv.pumpRefusal(bottle)).toBe('mixed');
      expect(pump.run(inv, bottle, 1)).toBe(false);
      inv.empty(bottle);
    }
    for (const id of [bottle, mug]) runDry(pump, inv, id);
    const { capacityMl: inBottle = 0 } = ITEMS.waterBottle;
    const { capacityMl: inMug = 0 } = ITEMS.mug;
    expect(volume(inv.get(bottle)?.fill ?? null)).toBe(inBottle);
    expect(volume(inv.get(mug)?.fill ?? null)).toBe(inMug);
    expect(inv.money).toBe(1000 - Math.ceil(((inBottle + inMug) * PRICE) / 1000));
  });
});
