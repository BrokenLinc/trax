/**
 * What the rider carries. Each piece is its own sprite layer, the same size
 * as the rider's, so any combination can be stacked and pieces can be earned
 * one at a time. Layers come from `pnpm rider-art`.
 */

/** In drawing order: what is on the seat, one of the last three, goes in front of a backpack's hem. */
export const GEAR_PIECES = [
  'backpack',
  'saddlebagLeft',
  'saddlebagRight',
  'bedroll',
  'blanket',
  'toolRoll',
] as const;

export type GearPiece = (typeof GEAR_PIECES)[number];

export type RiderGear = Record<GearPiece, boolean>;

/** The rider sets out with nothing. */
export const NO_GEAR: Readonly<RiderGear> = {
  backpack: false,
  saddlebagLeft: false,
  saddlebagRight: false,
  bedroll: false,
  blanket: false,
  toolRoll: false,
};

/** Without the loose hair, which is a layer of its own so the wind can move it. */
export const RIDER_BASE_URL = '/sprites/rider/base.png';
export const RIDER_HAIR_URL = '/sprites/rider/hair.png';

export const GEAR_URLS: Readonly<Record<GearPiece, string>> = {
  backpack: '/sprites/rider/backpack.png',
  saddlebagLeft: '/sprites/rider/saddlebag-left.png',
  saddlebagRight: '/sprites/rider/saddlebag-right.png',
  bedroll: '/sprites/rider/bedroll.png',
  blanket: '/sprites/rider/blanket.png',
  toolRoll: '/sprites/rider/tool-roll.png',
};

/** The pieces being carried, back to front. */
export function gearLayers(gear: Readonly<RiderGear>): GearPiece[] {
  return GEAR_PIECES.filter((piece) => gear[piece]);
}
