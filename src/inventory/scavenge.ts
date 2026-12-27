import { createRng, deriveSeed, type Rng } from '../world/rng.ts';
import type { Loot } from './inventory.ts';
import { ITEMS, type ItemKind } from './items.ts';
import { split, volume } from './substances.ts';

/** How likely each thing is to be lying in an abandoned place, next to the others. */
const FINDS: ReadonlyArray<readonly [kind: ItemKind, weight: number]> = [
  ['gasCan', 9],
  ['beans', 8],
  ['battery', 7],
  ['glassJar', 5],
  ['waterBottle', 4],
  ['mug', 4],
  ['teacup', 3],
  ['teaspoon', 3],
  ['canOpener', 5],
  ['cheesecloth', 3],
  ['lighter', 3],
  ['flashlight', 4],
  ['wrench', 4],
  ['roadMap', 4],
  ['teaTin', 4],
  ['saltBox', 4],
  ['flourSack', 3],
  ['sandbag', 3],
  ['glueBottle', 4],
  ['harmonica', 2],
  ['pocketKnife', 2],
  ['letter', 4],
  ['sparkPlug', 4],
  ['lure', 3],
  ['houseKey', 3],
  ['blanket', 2],
];

const FEWEST = 3;
const MOST = 6;

/**
 * What is lying around in a place, the same on every visit. No two alike, and
 * containers are mostly part used.
 */
export function findsAt(seed: string, place: string): { loot: Loot[]; rng: Rng } {
  const rng = createRng(deriveSeed(seed, `finds:${place}`));
  const left = [...FINDS];
  const loot: Loot[] = [];
  const count = FEWEST + Math.floor(rng() * (MOST - FEWEST + 1));
  while (loot.length < count && left.length > 0) {
    let pick = rng() * left.reduce((sum, [, weight]) => sum + weight, 0);
    const at = left.findIndex(([, weight]) => (pick -= weight) < 0);
    const [found] = left.splice(Math.max(0, at), 1);
    if (!found) break;
    const [kind] = found;
    const full = ITEMS[kind].found ?? null;
    const share = 0.25 + rng() * 0.75;
    loot.push({ kind, fill: full && split(full, Math.round(volume(full) * share)).taken });
  }
  return { loot, rng };
}
