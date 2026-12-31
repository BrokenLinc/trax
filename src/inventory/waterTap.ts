import type { Inventory } from './inventory.ts';
import { ITEMS } from './items.ts';

/** Seconds to fill anything from empty: slow enough to stop where you like. */
const FILL_SEC = 2.5;

/** A hose out by a shop, for whoever has bought something there, or behind a house, for anybody. It costs nothing. */
export class WaterTap {
  /** Part of a millilitre still to run, from one step to the next. */
  private owed = 0;

  constructor(
    readonly locked: boolean,
    /** What is painted on the board under WATER. */
    readonly sign = 'customers only',
  ) {}

  /** Run for a moment into something. False once it is full, or if nothing will come out. */
  run(inventory: Inventory, id: number, dt: number): boolean {
    const item = inventory.get(id);
    if (this.locked || !item || inventory.pumpRefusal(id, 'water')) return false;
    this.owed += ((ITEMS[item.kind].capacityMl ?? 0) / FILL_SEC) * dt;
    const due = Math.floor(this.owed);
    this.owed -= due;
    inventory.pumpInto(id, due, 'water');
    return inventory.pumpRefusal(id, 'water') === null;
  }
}
