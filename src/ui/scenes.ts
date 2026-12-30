import type { ShopKind } from '../inventory/trade.ts';
import { isShop } from '../inventory/trade.ts';
import { hasPumps, isAbandoned } from '../world/buildings.ts';
import type { PoiKind } from '../world/pointsOfInterest.ts';

/** A part of a place to stand in. */
export type SceneKind = 'counter' | 'pump' | 'search' | 'back' | 'porch';

/** Every scene of a place, left to right. The first is where the rider walks in. */
export function scenesAt(place: PoiKind): readonly SceneKind[] {
  if (place === 'roadkill') return ['search'];
  if (place === 'ruin') return ['search', 'back'];
  if (isAbandoned(place)) return ['search'];
  if (!isShop(place)) return ['porch'];
  return hasPumps(place) ? ['counter', 'pump'] : ['counter'];
}

export const SCENE_NAMES: Readonly<Record<SceneKind, string>> = {
  counter: 'The shop',
  pump: 'The pump',
  search: 'Look around',
  back: 'The back room',
  porch: 'The porch',
};

/** What there is to see where nobody minds the place. What is said where somebody does is in `KEEPERS`. */
export const GREETINGS: Readonly<Record<Exclude<PoiKind, ShopKind>, string>> = {
  shack: 'The door is shut.',
  ruin: 'Boarded up and long empty. Whoever left did not take everything.',
  rustedCar: 'It has not moved in years. The windows are out and a wheel is gone.',
  burntCar: 'Burned down to bare metal. Not much comes through a fire like that.',
  roadkill: 'Whatever hit it did not stop. Nobody is coming back for it.',
};
/** Said by a shopkeeper downwind of a skunk. */
export const REEKS = 'Lord, what is that SMELL? Prices just went up. Leave it outside.';
/** And by the one who would like it stuffed. */
export const SMELLS_GOOD = 'Is that skunk? Fresh, too. Well, don’t be shy, put it on the counter.';
/** Added to a keeper's thanks when some of it was not wanted. */
export const HANDED_BACK = 'Keep the rest, I’ve no use for it.';
export const LOCKED = 'Locked. Somebody must have the key.';
/** Seen in the back room of an abandoned house. */
export const BACK_NOTE = 'The lock gave, and kept the key. Nobody else has been in here.';
/** Said over the pump, where the rider is on their own. */
export const PUMP_NOTE = 'Pay as you pump.';
