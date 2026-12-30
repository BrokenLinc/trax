import type { BuildingDesign } from '../world/buildings.ts';
import { createRng, deriveSeed, type Rng } from '../world/rng.ts';
import type { Loot } from './inventory.ts';
import { ITEMS, type ItemKind } from './items.ts';
import { split, volume } from './substances.ts';
import { SCRAPS } from './trade.ts';

type Finds = ReadonlyArray<readonly [kind: ItemKind, weight: number]>;

/** How likely each thing is to be lying in an abandoned house, next to the others. */
const HOUSE: Finds = [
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
  ['candle', 5],
  ['pliers', 4],
  ['wire', 4],
  ['coffeeCan', 4],
  ['foil', 4],
  ['jellyJar', 4],
  ['twine', 4],
  ['broomHandle', 4],
  ...SCRAPS.map((kind) => [kind, 0.22] as const),
];

/** What people keep in a glovebox, a door pocket and a trunk. */
const CAR: Finds = [
  ['backpack', 2],
  ['roadMap', 8],
  ['gasCan', 7],
  ['sparkPlug', 7],
  ['wrench', 6],
  ['flashlight', 5],
  ['battery', 5],
  ['waterBottle', 5],
  ['blanket', 4],
  ['lighter', 4],
  ['toolRoll', 2],
  ['pliers', 5],
  ['wire', 3],
  ['pocketKnife', 2],
  ['letter', 3],
  ['houseKey', 3],
  ['mug', 2],
  ['sandbag', 2],
  ['lure', 1],
];

/** Metal and china: all that comes through a fire. */
const BURNT: Finds = [
  ['wrench', 6],
  ['sparkPlug', 6],
  ['canOpener', 3],
  ['pliers', 3],
  ['tin', 3],
  ['mug', 4],
  ['teaspoon', 3],
  ['teacup', 2],
  ['houseKey', 4],
  ['pocketKnife', 2],
  ['canteen', 2],
];

/** What somebody thought worth locking up. */
const LOCKED: Finds = [
  ['toolRoll', 6],
  ['tinStar', 4],
  ['harmonica', 5],
  ['blanket', 5],
  ['flashlight', 4],
  ['gasCan', 6],
  ['canteen', 4],
  ['lure', 4],
  ['pocketKnife', 3],
  ['backpack', 2],
  ['cheesecloth', 3],
  ['jarLantern', 3],
  ['teaTin', 4],
  ['candle', 5],
  ['gallonJug', 4],
  ['antler', 3],
];

/**
 * A boost for new riders, on purpose: with only pockets to put things in, a
 * backpack is what opens the game up. Until they have had one, this share of
 * rusted sedans has one to find; after that it is an ordinary, rare find.
 */
const STARTER_BACKPACK_CHANCE = 0.6;

interface Haul {
  finds: Finds;
  fewest: number;
  most: number;
  /** Least and most that lies where it is too dark to see. */
  dark: readonly [number, number];
}

const HAULS: Readonly<Partial<Record<BuildingDesign | 'backRoom', Haul>>> = {
  backRoom: { finds: LOCKED, fewest: 3, most: 5, dark: [1, 2] },
  rustedCar: { finds: CAR, fewest: 2, most: 5, dark: [0, 2] },
  // Nothing left of it to throw a shadow.
  burntCar: { finds: BURNT, fewest: 1, most: 3, dark: [0, 0] },
};
const HOUSE_HAUL: Haul = { finds: HOUSE, fewest: 3, most: 6, dark: [1, 3] };

/**
 * What is lying around in a place, the same on every visit. No two alike, and
 * containers are mostly part used. `dark` is what only a flashlight finds.
 */
export function findsAt(
  seed: string,
  place: string,
  design: BuildingDesign | 'backRoom' = 'ruin',
  hadBackpack = true,
): { loot: Loot[]; dark: Loot[]; rng: Rng } {
  const { finds, fewest, most, dark: unlit } = HAULS[design] ?? HOUSE_HAUL;
  const rng = createRng(deriveSeed(seed, `finds:${place}`));
  const left = [...finds];
  const loot: Loot[] = [];
  if (design === 'rustedCar' && !hadBackpack) {
    // Rolled apart from the rest, so the boost never changes what else is here.
    const luck = createRng(deriveSeed(seed, `starter:${place}`));
    if (luck() < STARTER_BACKPACK_CHANCE) {
      loot.push({ kind: 'backpack', fill: null });
      left.splice(
        left.findIndex(([kind]) => kind === 'backpack'),
        1,
      );
    }
  }
  // Still on the car, so it is the first thing anybody sees.
  if (design === 'rustedCar') loot.unshift({ kind: 'carWheel', fill: null });
  const count = fewest + (design === 'rustedCar' ? 1 : 0) + Math.floor(rng() * (most - fewest + 1));
  while (loot.length < count && left.length > 0) loot.push(...pickOne(left, rng));

  // Others have been through here, and missed what they couldn't see: the rarer, the likelier.
  const missed = left.map(([kind, weight]) => [kind, 1 / weight] as const);
  const gloom = createRng(deriveSeed(seed, `dark:${place}`));
  const [least, greatest] = unlit;
  const dark: Loot[] = [];
  const hidden = least + Math.floor(gloom() * (greatest - least + 1));
  while (dark.length < hidden && missed.length > 0) dark.push(...pickOne(missed, gloom));
  return { loot, dark, rng };
}

/** Take one out of what is left, the heavier the likelier, with some of what it came with. */
function pickOne(left: Array<Finds[number]>, rng: Rng): Loot[] {
  let pick = rng() * left.reduce((sum, [, weight]) => sum + weight, 0);
  const at = left.findIndex(([, weight]) => (pick -= weight) < 0);
  const [found] = left.splice(Math.max(0, at), 1);
  if (!found) return [];
  const [kind] = found;
  const full = ITEMS[kind].found ?? null;
  const share = 0.25 + rng() * 0.75;
  return [{ kind, fill: full && split(full, Math.round(volume(full) * share)).taken }];
}
