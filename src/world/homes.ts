import type { BuildingInstance } from './buildings.ts';
import { createRng, deriveSeed } from './rng.ts';

/** How many shacks have somebody in them. The rest stand dark, with a cold chimney. */
const LIVED_IN = 0.65;

/** What a building is known by for as long as its world lasts. */
export function placeId(b: Pick<BuildingInstance, 'design' | 'row' | 'side'>): string {
  return `${b.design}:${b.row}:${b.side}`;
}

/** Whether there is somebody home in a shack. Everywhere else is a business or a ruin. */
export function isLivedIn(
  seed: string,
  building: Pick<BuildingInstance, 'design' | 'row' | 'side'>,
): boolean {
  if (building.design !== 'shack') return false;
  return createRng(deriveSeed(seed, `home:${placeId(building)}`))() < LIVED_IN;
}
