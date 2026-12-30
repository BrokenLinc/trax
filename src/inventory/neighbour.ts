import { createRng, deriveSeed } from '../world/rng.ts';
import { gridsOf } from './inventory.ts';
import type { ItemKind } from './items.ts';
import { SUBSTANCES, parts, strength, type SubstanceId } from './substances.ts';
import type { Priced } from './trade.ts';

/** What somebody living out here is short of. It is a kind of thing, never one thing. */
export type Trouble =
  | 'cold'
  | 'dark'
  | 'hungry'
  | 'tired'
  | 'bored'
  | 'bland'
  | 'fidgety'
  | 'shabby';
/** How many of those anybody has. */
export const TROUBLES_EACH = 3;
/** How many faces there are to answer a door. */
export const LOOKS = 5;

/** How well something helps: it will do, or it is just the thing. */
export type Help = 'some' | 'much';

export interface Answer {
  help: Help;
  /** What they keep: all of it, or only what is in it. */
  keeps: 'thing' | 'inside';
  thanks: string;
}

/** They grumble. What would help is for the rider to work out, and there is more than one answer. */
export const GRUMBLES: Readonly<Record<Trouble, string>> = {
  cold: 'What? Shut that wind out. I can’t get warm for love nor money. Inside or out, I’m not fussy.',
  dark: 'That you, Walt? Can’t see a thing past sundown. Walked into the goat again.',
  hungry:
    'You smell that? No? That’s ’cause there’s nothing cooking. My belly thinks my throat’s been cut.',
  tired: 'Hm? I’m up. I’m up. Fell asleep in the wash bucket. Need something to jolt me.',
  bored:
    'Know what I did today? Watched a post. Yesterday, too. Haven’t you got anything to liven this place up?',
  bland:
    'Everything tastes like porridge out here. Even the porridge. I want something that tastes of something.',
  fidgety:
    'Forty years I had a pipe. Then I sat on it. Now these hands don’t know what to do with themselves.',
  shabby: 'My sister’s coming Sunday. Look at this place. Look at ME. She’ll be unbearable.',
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
    bedroll: ['much', 'I’m getting in it. I’m getting in it right now. Turn round.'],
    lighter: ['much', 'Well, that’ll wake the stove up.'],
    tannedPelt: ['much', 'Soft as a lie. That’s going right down the front of my shirt.'],
    coonskinCap: ['much', 'It’s looking the other way. Ha! I’ll be buried in this.'],
    foilSupper: ['much', 'Hot! I’ll hold it till it’s not, and then I’ll eat it.'],
    candle: ['some', 'It’s a small sort of fire. It’ll do for my hands.'],
    rawPelt: ['some', 'It’s wet. It’s wet and it’s looking at me. Well, it’s fur.'],
    raccoonTail: ['some', 'That’s one side of my neck seen to.'],
    broomHandle: ['some', 'Dry as a sermon. That’ll burn a good while.'],
    cob: ['some', 'Stove eats these. One’s a start.'],
  },
  dark: {
    lighter: ['much', 'Fffp! There’s the goat. Hello, goat.'],
    candle: ['some', 'One candle. I’ll see the goat coming, at least.'],
    battery: ['some', 'Got a torch somewhere wants one of these. I’ll find it. Once I can see.'],
    shinyHubcap: ['some', 'Set that by the window and I’ll have two moons.'],
  },
  hungry: {
    foilSupper: [
      'much',
      'You cooked that on a motorcycle? Get in here. No. Leave it, then get out.',
    ],
    foilTrout: ['some', 'It’s raw. I’ve had worse. I’ve had worse today.'],
    trout: ['some', 'Look at the face on it. We’ll get along. Then we won’t.'],
    beans: ['some', 'I’ve a hammer. I’ll get in there.'],
    corn: ['some', 'I’ve got the one tooth for it.'],
    apple: ['some', 'I’ll gum it. Come back Thursday.'],
    tomato: ['some', 'Over the sink with that one.'],
    cucumber: ['some', 'It’s crunchy water. I’ll take it.'],
    pumpkin: ['some', 'That’s a week of suppers and a hat.'],
    egg: ['some', 'Down in one. Don’t watch.'],
    squirrel: ['some', 'Tree chicken! Flat one. Saves me the hammer.'],
    raccoon: ['some', 'That’s a big one. Mind the step, it’s dripping.'],
    rattlesnake: ['some', 'Tastes like chicken that hated you.'],
    burntLump: ['some', 'Mm. Crunchy.'],
  },
  tired: {
    skunk: ['much', 'HOO! I’m up! I’m UP! I may never sleep again!'],
    harmonica: ['some', 'I’ll blow it at myself whenever I nod off.'],
    rattle: ['some', 'Shook it once and jumped clean out of my chair. That’ll do.'],
    quills: ['some', 'One on the seat of every chair. Ha!'],
  },
  bored: {
    banjo: ['much', 'Is that a Buick? Give it here. One, two, a-one two three—'],
    harmonica: ['much', 'I know one on that. I know THE one on that. Sit down.'],
    rustCritter: ['much', 'It’s got my brother’s eyes! I’ll call it Dennis.'],
    jackOLantern: ['much', 'Ha! Somebody to talk to.'],
    windChime: ['some', 'Bones and a spoon. That’s most of a band.'],
    rattle: ['some', 'Ha! Took ten years off me. I’ll keep time with it.'],
    glassEye: ['some', 'It rolls! Look at it look at me!'],
    handLure: ['some', 'There’s a pond out back. There was. I’ll go and see.'],
    lure: ['some', 'There’s a pond out back. There was. I’ll go and see.'],
    roadMap: ['some', 'So that’s where I am. Huh. Smaller than I thought.'],
    squirrelTail: ['some', 'The cat’ll lose its mind. So will I.'],
  },
  bland: {
    apple: ['some', 'That’ll do. It’s no pie.'],
    tomato: ['some', 'Got any salt? No? It’ll do. It’s got a bit of a kick.'],
    foilSupper: ['some', 'Tastes of road. That’s a taste.'],
  },
  fidgety: {
    cobPipe: ['much', 'Ha! Draws better than the old one. You carve this?'],
    banjo: ['much', 'Five strings, five fingers. Well. Four. Four’ll do.'],
    pocketKnife: ['much', 'Now I’ll whittle. I’ll whittle the whole porch.'],
    boneKnife: ['much', 'Now I’ll whittle. I’ll whittle the whole porch.'],
    threadedNeedle: ['much', 'I’ve forty years of socks saved up for this.'],
    cob: ['some', 'I can whittle that into something. Pass me my knife.'],
    antler: ['some', 'There’s a duck in there. I’ll get it out.'],
    bigBones: ['some', 'There’s a duck in there. I’ll get it out.'],
    boneHandle: ['some', 'Fits just right. I’ll hold it till I find what goes on the end.'],
    twine: ['some', 'Cat’s cradle! I haven’t got a cat. I’ll do it anyway.'],
    harmonica: ['some', 'It’s for the mouth, but it’ll keep the hands quiet.'],
    rattle: ['some', 'Chk-chk-chk. Oh, I like that. Chk-chk-chk.'],
    wire: ['some', 'I’ll bend it. Then I’ll bend it back.'],
    sparkPlug: ['some', 'I’ll take it apart. Can you take them apart? I’ll find out.'],
  },
  shabby: {
    coonskinCap: ['much', 'She’ll scream. Oh, she’ll SCREAM. It’s perfect.'],
    hatband: ['much', 'Now that’s a snake with prospects. Where’s my good hat?'],
    shinyHubcap: ['much', 'Is that me? Good grief. Well, it’s going over the mantel.'],
    windChime: ['much', 'Very tasteful. She’ll want to know where I got it. I’ll not say.'],
    tannedPelt: ['much', 'Over the chair with it. Hides the other thing on the chair.'],
    blanket: ['much', 'That’ll cover the couch, and whatever’s in the couch.'],
    jarLantern: ['some', 'Ooh, that’s fancy. That’s store-window fancy.'],
    jackOLantern: ['some', 'It’s better looking than her husband.'],
    raccoonTail: ['some', 'I’ll pin it on something. Me, probably.'],
    squirrelTail: ['some', 'I’ll pin it on something. Me, probably.'],
    snakeskin: ['some', 'Bit of that round the collar. Like a film star.'],
    rustCritter: ['some', 'It’s hideous. She’ll have to say something nice about it.'],
    antler: ['some', 'Over the door. I’ll tell her I wrestled it.'],
  },
};

type Served = Readonly<Partial<Record<SubstanceId, readonly [Help, string]>>>;

/** What they make of food and drink, when that is most of what is in something. */
const SERVED: Readonly<Partial<Record<Trouble, Served>>> = {
  // Anything off the engine is as good as a stove.
  cold: {
    hotBeans: ['much', 'Oh, that’s hot. That’s HOT. Don’t you take it away.'],
    coffee: ['much', 'I’ll just hold it a while. Then I’ll drink it.'],
    burgoo: ['much', 'I can feel that in my knees. Both of them!'],
    boiledEggs: ['some', 'One in each pocket. Then breakfast.'],
    popcorn: ['some', 'Warm! I’ll put my feet in it.'],
    roastedSeeds: ['some', 'Warm all the way down, a seed at a time.'],
    flatbread: ['some', 'Down the shirt with it. Then supper.'],
    bread: ['some', 'Still warm. I may just hug it.'],
    biscuits: ['some', 'Hot biscuits. One for each hand.'],
    gasoline: ['some', 'That’ll start the stove. And the curtains.'],
  },
  dark: {
    tallow: ['some', 'Bit of string in that and it’ll burn till Sunday.'],
    gasoline: ['some', 'Oh, I’ll see with THAT. Everybody will.'],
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
    vinegar: ['some', 'Neat, then. Down the hatch. Hoooo. I’m awake. I’m sorry I’m awake.'],
    pickles: ['some', 'Woo! Right in the hinges! I’m up!'],
    pickledEggs: ['some', 'Oh, those are awful. I’m wide awake.'],
    chowChow: ['some', 'Chow-chow! That’s a slap with a spoon!'],
    sugar: ['some', 'Straight out of the bag. Stand back.'],
  },
  bland: {
    pickles: ['much', 'Woo! That’s got teeth! More than I’ve got!'],
    pickledEggs: ['much', 'Oh, those are awful. Those are perfect.'],
    chowChow: ['much', 'Chow-chow! My mouth’s awake and it’s mad at me!'],
    shortcake: ['much', 'Well, now. If I go tonight, I go happy.'],
    appleButter: ['much', 'No bread. Just the jar. And a spoon. And you, gone.'],
    pumpkinButter: ['much', 'Tastes like somebody’s birthday.'],
    burgoo: ['much', 'I can taste six things, and I only know the names of two.'],
    jerky: ['much', 'Salt! Smoke! Regret! That’s the stuff!'],
    saltFish: ['some', 'That’s the sea, that is. That’s the whole sea.'],
    coffee: ['some', 'Bitter as my sister. Lovely.'],
    vinegar: ['some', 'Neat, then. Down the hatch. Hoooo.'],
    buttermilk: ['some', 'Thick as a lie, and just as sour.'],
    cider: ['some', 'That’s an apple with opinions.'],
    whipped: ['some', 'Like eating a cloud that owes you money.'],
    sugar: ['some', 'Straight out of the bag. Don’t look at me.'],
    salt: ['some', 'On porridge. On everything. On my hand, right now.'],
  },
  fidgety: {
    jerky: ['much', 'That’ll keep my jaw busy till Tuesday.'],
    pumpkinSeeds: ['some', 'Crack, spit. Crack, spit. That’s an afternoon.'],
    roastedSeeds: ['some', 'Crack, spit. Crack, spit. That’s an afternoon.'],
    popcorn: ['some', 'One at a time. I’ll count them.'],
    coffeeGrounds: ['some', 'I’ll chew it. It’s not tobacco, but it’s brown.'],
  },
  shabby: {
    glue: ['some', 'That’ll put the good vase back. And the bad one.'],
  },
};
/** The share of a thing that has to be what they are after. A pickle comes with a lot of brine. */
const PLENTY = 0.2;
const ANY_FOOD = 'I’ve eaten worse. I’ve eaten worse off the same spoon.';
const LIT = 'Would you look at that. I can see the whole yard.';
const TEA = 'Oh, that’s tea. That goes all the way down. Here, take your cup.';
const LEAVES = 'Tea! I’ll boil it up myself, once I find the kettle.';

/** What a cup can have in it and still be a cup of tea. */
const IN_TEA: ReadonlySet<SubstanceId> = new Set(['water', 'teaLeaves', 'spentLeaves', 'cream']);
/** Fit to swallow, but no supper. */
const THIN: ReadonlySet<SubstanceId> = new Set([
  'water',
  'salt',
  'teaLeaves',
  'spentLeaves',
  'coffeeGrounds',
  'spentGrounds',
  'coffee',
  'vinegar',
  'char',
]);
/** Weaker than this is hot air. */
const WEAK = 0.5;

/** What putting something on the step does about a trouble. A string when it is only worth a remark. */
export function answerTo(trouble: Trouble, item: Priced): Answer | string {
  const plain = PLAIN[trouble][item.kind];
  if (plain) return { help: plain[0], keeps: 'thing', thanks: plain[1] };
  if (item.kind === 'cash') return NO_CHARITY;
  const all = parts(item.fill);
  const whole = all.reduce((n, [, ml]) => n + ml, 0);
  const edible = all.every(([id]) => SUBSTANCES[id].food);
  // There are uses for a can of gasoline, as long as nobody's supper is in it.
  if (edible || all.length === 1) {
    const likes = all.flatMap(([id, ml]) => {
      const like = ml >= whole * PLENTY ? SERVED[trouble]?.[id] : undefined;
      return like ? [like] : [];
    });
    const served = likes.find(([help]) => help === 'much') ?? likes[0];
    if (served) return { help: served[0], keeps: 'inside', thanks: served[1] };
    const filling = all.reduce((n, [id, ml]) => n + (THIN.has(id) ? 0 : ml), 0);
    if (trouble === 'hungry' && edible && filling > 0 && filling >= whole / 2) {
      return { help: 'some', keeps: 'inside', thanks: ANY_FOOD };
    }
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
    this.look = Math.floor(rng() * LOOKS);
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
