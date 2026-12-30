import { createRng, deriveSeed } from '../world/rng.ts';
import { gridsOf } from './inventory.ts';
import type { ItemKind } from './items.ts';
import { SUBSTANCES, parts, strength, type SubstanceId } from './substances.ts';
import type { Priced } from './trade.ts';

/** Something that ails somebody living out here. */
export type Trouble = 'cold' | 'pipe' | 'dark' | 'hungry' | 'tired' | 'sweet' | 'sour' | 'quiet';
/** How many of those anybody has. */
export const TROUBLES_EACH = 3;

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
  hungry:
    'You smell that? No? That’s ’cause there’s nothing cooking. My belly thinks my throat’s been cut.',
  tired: 'Hm? I’m up. I’m up. Fell asleep in the wash bucket. Need something with a kick to it.',
  sweet: 'Doc took my sugar away. Doc’s dead now. Got anything sweet?',
  sour: 'Everything tastes like porridge since the jars ran out. I want something that bites back.',
  quiet: 'Shh. Hear that? Nothing. It’s been nothing for years. Used to be music on this porch.',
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
    tannedPelt: ['much', 'Soft as a lie. That’s going right down the front of my shirt.'],
    coonskinCap: ['much', 'It’s looking the other way. Ha! I’ll be buried in this.'],
  },
  pipe: {
    cobPipe: ['much', 'Ha! Draws better than the old one. You carve this?'],
    cob: ['some', 'I can whittle that into something. Pass me my knife.'],
  },
  dark: {
    candle: ['some', 'One candle. I’ll see the goat coming, at least.'],
  },
  hungry: {
    foilSupper: [
      'much',
      'You cooked that on a motorcycle? Get in here. No. Leave it, then get out.',
    ],
    foilTrout: ['some', 'It’s raw. I’ve had worse. I’ve had worse today.'],
    corn: ['some', 'I’ve got the one tooth for it.'],
    squirrel: ['some', 'Tree chicken! Flat one. Saves me the hammer.'],
    burntLump: ['some', 'Mm. Crunchy.'],
  },
  tired: {},
  sweet: {
    apple: ['some', 'That’ll do. It’s no pie.'],
  },
  sour: {},
  quiet: {
    banjo: ['much', 'Is that a Buick? Give it here. One, two, a-one two three—'],
    harmonica: ['much', 'I know one on that. I know THE one on that. Sit down.'],
    windChime: ['some', 'Bones and a spoon. That’s most of a band.'],
    rattle: ['some', 'Ha! Took ten years off me. I’ll keep time with it.'],
  },
};

type Served = Readonly<Partial<Record<SubstanceId, readonly [Help, string]>>>;

/** What they make of food and drink, when that is most of what is in something. */
const SERVED: Readonly<Partial<Record<Trouble, Served>>> = {
  cold: {
    hotBeans: ['much', 'Oh, that’s hot. That’s HOT. Don’t you take it away.'],
    coffee: ['much', 'I’ll just hold it a while. Then I’ll drink it.'],
  },
  hungry: {
    hotBeans: ['much', 'Beans! Hot ones! You’d best ride on before they get to work.'],
    bread: ['much', 'That’s bread. That’s real bread. I’m not crying. It’s the crust.'],
    biscuits: ['much', 'Big as a cat’s head. That’s how you tell.'],
    shortcake: ['much', 'For me? All of it? You must want something.'],
    saltFish: ['much', 'Ha! That’ll see me to spring, if I don’t get to it by supper.'],
    burgoo: ['much', 'Don’t tell me what’s in it. I mean it. Is there more?'],
    jerky: ['much', 'It’s fighting back. I like that in a supper.'],
    flatbread: ['some', 'Hoecakes. Ma made those. Hers were flatter.'],
    boiledEggs: ['some', 'Whose hen? Never mind. Best I don’t know.'],
    popcorn: ['some', 'It’s mostly air. So am I.'],
    roastedSeeds: ['some', 'Keeps the jaw busy.'],
    beans: ['some', 'Cold. Well. They were hot once, somewhere.'],
    meat: ['some', 'What was it? No. Don’t. I’ll find the pan.'],
    fish: ['some', 'Needs a pan. I’ll find the pan.'],
  },
  tired: {
    coffee: ['much', 'Hoo! I can hear my own hair! What day is it? I’m going to paint the goat!'],
    coffeeGrounds: ['some', 'I’ll chew it. Saves washing up.'],
  },
  sweet: {
    shortcake: ['much', 'Well, now. If I go tonight, I go happy.'],
    appleButter: ['much', 'No bread. Just the jar. And a spoon. And you, gone.'],
    pumpkinButter: ['much', 'Tastes like somebody’s birthday.'],
    whipped: ['some', 'Like eating a cloud that owes you money.'],
    sugar: ['some', 'Straight out of the bag. Don’t look at me.'],
  },
  sour: {
    pickles: ['much', 'Woo! That’s got teeth! More than I’ve got!'],
    pickledEggs: ['much', 'Oh, those are awful. Those are perfect.'],
    chowChow: ['much', 'Chow-chow! My mouth’s awake and it’s mad at me!'],
    vinegar: ['some', 'Neat, then. Down the hatch. Hoooo.'],
    buttermilk: ['some', 'Thick as a lie, and just as sour.'],
  },
};
/** The share of a thing that has to be what they are after. A pickle comes with a lot of brine. */
const PLENTY = 0.2;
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
  const all = parts(item.fill);
  const whole = all.reduce((n, [, ml]) => n + ml, 0);
  if (all.every(([id]) => SUBSTANCES[id].food)) {
    const likes = all.flatMap(([id, ml]) => {
      const like = ml >= whole * PLENTY ? SERVED[trouble]?.[id] : undefined;
      return like ? [like] : [];
    });
    const served = likes.find(([help]) => help === 'much') ?? likes[0];
    if (served) return { help: served[0], keeps: 'inside', thanks: served[1] };
  }
  if (trouble === 'cold' || trouble === 'tired') {
    const within = parts(item.fill).map(([id]) => id);
    if (within.length > 0 && within.every((id) => IN_TEA.has(id))) {
      if (strength(item.fill) >= WEAK) {
        const help = trouble === 'cold' ? 'much' : 'some';
        return { help, keeps: 'inside', thanks: TEA };
      }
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
  'pickleRecipe',
  'coffeeRecipe',
  'biscuitRecipe',
  'appleButterRecipe',
  'breadRecipe',
  'shortcakeRecipe',
  'chowRecipe',
] as const satisfies ItemKind[];

/** What a neighbour remembers. The rest comes from the seed. */
export interface NeighbourPast {
  given: Array<ItemKind | 'tea'>;
  eased: number;
}

/** Somebody who lives by the road, and what has passed between them and the rider. */
export class Neighbour {
  /** What the rider has given them, which they can be seen with. */
  readonly given: Set<ItemKind | 'tea'>;
  private readonly troubles: Trouble[] = Object.keys(GRUMBLES) as Trouble[];
  private eased: number;
  /** One at a time: the next can wait until the rider comes back. */
  private helped = false;
  /** Which of a few looks they have. */
  readonly look: number;

  constructor(
    seed: string,
    place: string,
    { given, eased }: NeighbourPast = { given: [], eased: 0 },
  ) {
    this.given = new Set(given);
    this.eased = eased;
    const rng = createRng(deriveSeed(seed, `neighbour:${place}`));
    this.look = Math.floor(rng() * 3);
    for (let i = this.troubles.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [this.troubles[i], this.troubles[j]] = [
        this.troubles[j] ?? 'cold',
        this.troubles[i] ?? 'cold',
      ];
    }
    this.troubles.length = TROUBLES_EACH;
  }

  past(): NeighbourPast {
    return { given: [...this.given], eased: this.eased };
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
