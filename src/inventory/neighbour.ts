import { createRng, deriveSeed } from '../world/rng.ts';
import { gridsOf } from './inventory.ts';
import type { ItemKind } from './items.ts';
import { parts, strength, type SubstanceId } from './substances.ts';
import type { Priced } from './trade.ts';

/** Something that ails somebody living out here. */
export type Trouble = 'cold' | 'pipe' | 'dark';

/** How well something helps: it will do, or it is just the thing. */
export type Help = 'some' | 'much';

export interface Answer {
  help: Help;
  /** What they keep: all of it, or only what is in it. */
  keeps: 'thing' | 'inside';
  thanks: string;
}

/** They grumble. What would help is for the rider to work out. */
export const GRUMBLES: Readonly<Record<Trouble, string>> = {
  cold: 'What? Shut that wind out. Stove’s dead, and I can’t get warm for love nor money.',
  pipe: 'Forty years I had that pipe. Then I sat on it. Now what am I meant to chew on?',
  dark: 'That you, Walt? Can’t see a thing past sundown. Walked into the goat again.',
};
export const CONTENT = 'Oh, it’s you. Set a while. I’ve nothing left to grumble about.';
export const NOBODY = 'Nobody answers.';
export const NO_USE = 'What would I do with that?';
export const NO_CHARITY = 'Put your money away. Nothing out here to spend it on.';
const DEAD_LIGHT = 'Click, click. Nothing. It wants batteries.';
const BARE_LANTERN = 'Pretty. Be prettier with a candle in it.';

type Plain = Readonly<Partial<Record<ItemKind, readonly [Help, string]>>>;

const PLAIN: Readonly<Record<Trouble, Plain>> = {
  cold: {
    blanket: ['much', 'Wool. Real wool! You’ll not get this back.'],
    lighter: ['much', 'Well, that’ll wake the stove up.'],
    candle: ['some', 'It’s a small sort of fire. It’ll do for my hands.'],
  },
  pipe: {
    cobPipe: ['much', 'Ha! Draws better than the old one. You carve this?'],
    cob: ['some', 'I can whittle that into something. Pass me my knife.'],
  },
  dark: {
    candle: ['some', 'One candle. I’ll see the goat coming, at least.'],
  },
};
const LIT = 'Would you look at that. I can see the whole yard.';
const TEA = 'Oh, that’s tea. That goes all the way down. Here, take your cup.';
const LEAVES = 'Tea! I’ll boil it up myself, once I find the kettle.';

/** What a cup can have in it and still be a cup of tea. */
const IN_TEA: ReadonlySet<SubstanceId> = new Set(['water', 'teaLeaves', 'spentLeaves', 'cream']);
/** Weaker than this is hot air. */
const WEAK = 0.5;

/** What putting something on the step does about a trouble. A string when it is only worth a remark. */
export function answerTo(trouble: Trouble, item: Priced): Answer | string {
  const plain = PLAIN[trouble][item.kind];
  if (plain) return { help: plain[0], keeps: 'thing', thanks: plain[1] };
  if (item.kind === 'cash') return NO_CHARITY;
  if (trouble === 'cold') {
    const within = parts(item.fill).map(([id]) => id);
    if (within.length > 0 && within.every((id) => IN_TEA.has(id))) {
      if (strength(item.fill) >= WEAK) return { help: 'much', keeps: 'inside', thanks: TEA };
      if (within.length === 1 && within[0] === 'teaLeaves') {
        return { help: 'some', keeps: 'inside', thanks: LEAVES };
      }
    }
  }
  if (trouble === 'dark') {
    const full = (item.holds?.length ?? 0) === gridsOf(item.kind).length;
    if (item.kind === 'flashlight') {
      return full ? { help: 'much', keeps: 'thing', thanks: LIT } : DEAD_LIGHT;
    }
    if (item.kind === 'jarLantern' || item.kind === 'jackOLantern') {
      return full ? { help: 'much', keeps: 'thing', thanks: LIT } : BARE_LANTERN;
    }
  }
  return NO_USE;
}

/** What can be had here and nowhere else. */
export const RECIPES = [
  'lureRecipe',
  'lanternRecipe',
  'butterRecipe',
] as const satisfies ItemKind[];

/** Somebody who lives by the road, and what has passed between them and the rider. */
export class Neighbour {
  /** What the rider has given them, which they can be seen with. */
  readonly given = new Set<ItemKind | 'tea'>();
  private readonly troubles: Trouble[] = ['cold', 'pipe', 'dark'];
  private eased = 0;
  /** One at a time: the next can wait until the rider comes back. */
  private helped = false;
  /** Which of a few looks they have. */
  readonly look: number;

  constructor(seed: string, place: string) {
    const rng = createRng(deriveSeed(seed, `neighbour:${place}`));
    this.look = Math.floor(rng() * 3);
    for (let i = this.troubles.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [this.troubles[i], this.troubles[j]] = [
        this.troubles[j] ?? 'cold',
        this.troubles[i] ?? 'cold',
      ];
    }
  }

  /** What is on their mind, if anything. */
  get trouble(): Trouble | null {
    return this.helped ? null : (this.troubles[this.eased] ?? null);
  }

  /** The rider is at the door again. Returns what they get told. */
  greet(): string {
    this.helped = false;
    return this.trouble ? GRUMBLES[this.trouble] : CONTENT;
  }

  /**
   * Take something that helps, and say what is given for it: a key first, then
   * a recipe, then a keepsake, and another recipe with any of them for just the
   * thing. `had` is what the rider needs no second one of, and without a
   * `house` for a key to fit there is a recipe in its place.
   */
  accept(
    { kind }: Pick<Priced, 'kind'>,
    { help, keeps }: Answer,
    had: (kind: ItemKind) => boolean,
    house: boolean,
  ): ItemKind[] {
    this.given.add(keeps === 'inside' ? 'tea' : kind);
    const recipes = RECIPES.filter((r) => !had(r));
    const gift = (['houseKey', 'recipe', 'tinStar'] as const)[this.eased] ?? 'recipe';
    this.eased++;
    this.helped = true;
    const gifts: ItemKind[] = [];
    if (gift === 'houseKey' && house) gifts.push('houseKey');
    else if (gift === 'tinStar') gifts.push('tinStar');
    else gifts.push(recipes.shift() ?? 'tinStar');
    const extra = help === 'much' ? recipes.shift() : undefined;
    if (extra) gifts.push(extra);
    return gifts;
  }
}
