import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

export interface FuelParams {
  /** Off, the tank never empties. */
  burns: boolean;
  /** How far a full tank goes, kilometres. */
  rangeKm: number;
  /**
   * Top speed once the tank is dry, rows/s. Slow enough to hurt, but never
   * zero: the next can of gas may be a long way off.
   */
  limpSpeed: number;
}

/** @see MODE7_DEFAULTS.fuel in `src/mode7Defaults.ts` */
export const DEFAULT_FUEL: Readonly<FuelParams> = MODE7_DEFAULTS.fuel;

/** Below this share of a tank the gauge shows while riding. */
export const LOW_FUEL = 0.25;

/** How fast a roadside pump fills the tank, millilitres a second: about four seconds from dry. */
export const PUMP_ML_PER_SEC = 2000;

/** Turns distance into whole millilitres, keeping the change for next time. */
export class FuelMeter {
  private owed = 0;

  /** Millilitres to take from the tank for this much riding. */
  burn(metres: number, tankMl: number, params: FuelParams): number {
    if (!params.burns || metres <= 0) return 0;
    this.owed += (metres / (Math.max(0.1, params.rangeKm) * 1000)) * tankMl;
    const ml = Math.floor(this.owed);
    this.owed -= ml;
    return ml;
  }
}
