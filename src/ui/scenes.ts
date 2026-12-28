import { isShop } from '../inventory/trade.ts';
import { hasPumps, isAbandoned, type BuildingDesign } from '../world/buildings.ts';

/** A part of a place to stand in. */
export type SceneKind = 'counter' | 'pump' | 'search' | 'porch';

/** Every scene of a place, left to right. The first is where the rider walks in. */
export function scenesAt(place: BuildingDesign): readonly SceneKind[] {
  if (isAbandoned(place)) return ['search'];
  if (!isShop(place)) return ['porch'];
  return hasPumps(place) ? ['counter', 'pump'] : ['counter'];
}

export const SCENE_NAMES: Readonly<Record<SceneKind, string>> = {
  counter: 'The shop',
  pump: 'The pump',
  search: 'Look around',
  porch: 'The porch',
};

/** What whoever minds the place says, or what there is to see where nobody does. */
export const GREETINGS: Readonly<Record<BuildingDesign, string>> = {
  shack: 'The door is shut and nobody answers.',
  ruin: 'Boarded up and long empty. Whoever left did not take everything.',
  rustedCar: 'It has not moved in years. The windows are out and a wheel is gone.',
  burntCar: 'Burned down to bare metal. Not much comes through a fire like that.',
  diner: 'Coffee’s on. I’ll take produce or canned food, if you’re selling.',
  bait: 'Live worms, block ice. I trade in fish and tackle.',
  produce: 'Picked this week. If you grew it, I’ll buy it.',
  garage: 'Pump out front still runs. Spare parts, I’ll take.',
  junk: 'Everything’s for sale. Whatever you’ve got, I’ll look at it.',
};
export const THANKS = 'Pleasure doing business.';
/** Said over the pump, where the rider is on their own. */
export const PUMP_NOTE = 'Pay as you pump.';
