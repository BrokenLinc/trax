import type { Inventory } from './inventory.ts';
import { ITEMS } from './items.ts';
import { cents } from './money.ts';
import { SUBSTANCES } from './substances.ts';

/** Gasoline at the pump, cents a litre: its worth, and what any shop adds. */
export function pumpPricePerL(markup: number): number {
  return Math.round(cents(SUBSTANCES.gasoline.pricePerL ?? 0) * (1 + markup));
}

/** Seconds to fill something from dry: slow enough to stop where you like. */
const FILL_SEC = { tank: 7, other: 2.5 };
/** Sums of litres are not exact. */
const CRUMB = 1e-6;

/** A pump that takes the rider's money as it runs, into the tank or anything else that holds liquid. */
export class FuelPump {
  /** Cents taken so far. */
  paid = 0;
  /** Millilitres pumped so far. */
  pumpedMl = 0;
  /** Part of a millilitre still to run, from one step to the next. */
  private owed = 0;

  constructor(readonly pricePerL: number) {}

  /** Whether anything would come out, with this much money at hand. */
  canRun(money: number): boolean {
    return this.affordable(money) > 0;
  }

  /** Run for a moment into something. False once it is full or the money has run out. */
  run(inventory: Inventory, id: number, dt: number): boolean {
    const item = inventory.get(id);
    if (!item || inventory.pumpRefusal(id)) return false;
    const { capacityMl = 0 } = ITEMS[item.kind];
    this.owed += (capacityMl / (item.kind === 'gasTank' ? FILL_SEC.tank : FILL_SEC.other)) * dt;
    const due = Math.floor(this.owed);
    this.owed -= due;
    this.pumpedMl += inventory.pumpInto(id, Math.min(due, this.affordable(inventory.money)));
    // A cent is owed as soon as any of its gasoline has run.
    const price = Math.ceil((this.pumpedMl * this.pricePerL) / 1000 - CRUMB);
    inventory.setMoney(inventory.money - (price - this.paid));
    this.paid = price;
    return !inventory.pumpRefusal(id) && this.canRun(inventory.money);
  }

  /** Millilitres more that the money would buy. */
  private affordable(money: number): number {
    return Math.floor(((this.paid + money) * 1000) / this.pricePerL + CRUMB) - this.pumpedMl;
  }
}
