import type { ShopKind } from '../inventory/trade.ts';
import { createRng, deriveSeed } from '../world/rng.ts';
import type { Temper } from './tempers.ts';

/** How many people there are to mind each kind of shop. */
export const CAST = 5;

export interface Keeper {
  /** How they breathe while they wait. */
  temper: Temper;
  /** Said on the way in. Whatever their mood, it tells what the shop pays extra for. */
  greeting: string;
  /** Said once a deal is done. */
  thanks: string;
}

/**
 * Who minds the shops, in the order of their pictures: `garage-keeper-0` is the
 * first of the garage's. Each has one temper, seen in the picture and heard in
 * what they say.
 */
export const KEEPERS: Readonly<Record<ShopKind, readonly Keeper[]>> = {
  garage: [
    {
      temper: 'still',
      greeting: 'What. Pump’s out front. I’ll pay extra for food, if you’re stopping anyway.',
      thanks: 'Fine. Go away.',
    },
    {
      temper: 'wary',
      greeting: 'I know what I’ve got, and I know where it all is. Extra for food. I’ll count it.',
      thanks: 'I’ll be checking that when you’ve gone.',
    },
    {
      temper: 'drowsy',
      greeting: 'Mm? Oh. Pump... pump works. Pay extra for... food. Zzz... Food.',
      thanks: 'Mm. Night.',
    },
    {
      temper: 'laughing',
      greeting: 'Ha! Mind the drum, it’s only smoking a little! I pay extra for food!',
      thanks: 'Ha! Come back before it blows!',
    },
    {
      temper: 'wary',
      greeting: 'You didn’t see me with this. Extra for food, no questions, both ways.',
      thanks: 'We never met.',
    },
  ],
  diner: [
    {
      temper: 'bouncy',
      greeting: 'Hi! Hi. Hi! Coffee? I pay extra for produce, fish, butter! Do you want coffee?',
      thanks: 'Come back! When? When are you coming back?',
    },
    {
      temper: 'heavy',
      greeting: 'Sit anywhere, hon. Extra for produce, fish or butter. I’ve been on since Tuesday.',
      thanks: 'Lucky you, hon. You get to leave.',
    },
    {
      temper: 'still',
      greeting: 'I tried the pie. I tried all the pie. Extra for produce, fish or butter.',
      thanks: 'I’ll think about you.',
    },
    {
      temper: 'heavy',
      greeting:
        'There’s pie. There’s a fly on it. I pay extra for produce, fish or butter, for all the good it does.',
      thanks: 'And there you go. They all go.',
    },
    {
      temper: 'still',
      greeting: 'You going to order, or drip? I pay extra for produce, fish or butter. Fresh.',
      thanks: 'Hm. I’ve seen worse. This morning.',
    },
  ],
  bait: [
    {
      temper: 'dreamy',
      greeting:
        'Hm? The lake was up there, once. I pay extra for tools, gas, a lure made by hand...',
      thanks: 'Mind the... no. It’s gone.',
    },
    {
      temper: 'still',
      greeting: 'Wipe your feet. Extra for tools, gas and handmade lures. Nothing for stories.',
      thanks: 'That’ll do.',
    },
    {
      temper: 'bouncy',
      greeting:
        'THIS big! I swear! Pay extra for tools, gas, handmade lures. Not that I need lures.',
      thanks: 'Tell them who sold it you. Tell them how big.',
    },
    {
      temper: 'dreamy',
      greeting:
        'Isn’t she lovely? She’s not for sale. The rest are. Extra for tools, gas, handmade lures.',
      thanks: 'Say goodbye, Linda.',
    },
    {
      temper: 'heavy',
      greeting:
        'I’ve a cold. Nobody’s asked. I pay extra for tools, gas or a handmade lure. *Sniff.*',
      thanks: 'Everybody leaves. *Sniff.*',
    },
  ],
  produce: [
    {
      temper: 'jumpy',
      greeting:
        'It was fine when I picked it! Extra for anything handmade, or a warm blanket. Is that all right?',
      thanks: 'Was that right? Did I do that right?',
    },
    {
      temper: 'wary',
      greeting: 'Not this one. The others, maybe. Extra for handmade things, or a warm blanket.',
      thanks: 'Take it, then. But not this one.',
    },
    {
      temper: 'dreamy',
      greeting:
        '♪ Coooorn, corn corn corn! ♪ Extra for handmade things, and blankets, oh, blaaankets! ♪',
      thanks: '♪ Goodbyyyye! ♪',
    },
    {
      temper: 'still',
      greeting:
        'They pull back, you know. The carrots. I pay extra for handmade things. And blankets.',
      thanks: 'They heard that.',
    },
    {
      temper: 'heavy',
      greeting:
        'It’s just so small. Look at it. I... sorry. Extra for handmade things, or a blanket.',
      thanks: 'You’ll be good to it, won’t you?',
    },
  ],
  junk: [
    {
      temper: 'wary',
      greeting:
        'What’s in the pockets? Turn them out. I pay extra for handmade things. Not much extra.',
      thanks: 'Heh. Heh heh. Pleasure.',
    },
    {
      temper: 'still',
      greeting: 'You may approach. We pay extra for handmade pieces. We do not discuss the smell.',
      thanks: 'You may go.',
    },
    {
      temper: 'jumpy',
      greeting: 'Who sent you? The toaster’s not for sale. Everything else is. Extra for handmade.',
      thanks: 'Go out the way you came. Don’t run.',
    },
    {
      temper: 'heavy',
      greeting: 'It’s junk. You buy it, or you don’t. Extra for handmade, I think. Whatever.',
      thanks: 'Wow. Thrilling.',
    },
    {
      temper: 'bouncy',
      greeting:
        'My friend! My FRIEND! Everything’s for sale! Extra for handmade! Closer, come closer!',
      thanks: 'You’re robbing me! Come again!',
    },
  ],
  taxidermy: [
    {
      temper: 'bouncy',
      greeting:
        'Oh, good, a face! Mind the bobcat. I’ll pay extra for anything the road has finished with.',
      thanks: 'Lovely bones. You, I mean. Safe ride!',
    },
    {
      temper: 'still',
      greeting:
        'My condolences. I pay extra for anything the road has finished with. Speak softly.',
      thanks: 'It is at peace. More or less.',
    },
    {
      temper: 'dreamy',
      greeting:
        'This is Peanut. I did him myself. Extra for anything the road has finished with, poor loves.',
      thanks: 'I’ll do it justice. Peanut’s proud of you.',
    },
    {
      temper: 'jumpy',
      greeting:
        'Did that move? Did that one MOVE? I pay extra for roadkill. The dead sort. Definitely dead.',
      thanks: 'Shut the door! Shut it! Before they, never mind.',
    },
    {
      temper: 'laughing',
      greeting: 'Road pizza! Ha! Bring it in, I pay extra! Flatter the better! Easier to post! HA!',
      thanks: 'Don’t be a stranger! I’ve stuffed stranger! HA!',
    },
  ],
};

/** Whoever may answer a door, in the order of their pictures, and what they say first. */
export const CODGERS: ReadonlyArray<{ temper: Temper; hello: string }> = [
  { temper: 'heavy', hello: 'WHAT.' },
  { temper: 'bouncy', hello: 'SPEAK UP!' },
  { temper: 'calm', hello: 'Well, well. Thought it’d be you.' },
  { temper: 'jumpy', hello: 'Lord! Don’t DO that!' },
  { temper: 'laughing', hello: 'You knocked! Somebody knocked!' },
];

/** Which of its people minds a shop. It is always the same one. */
export function keeperAt(seed: string, place: string): number {
  return Math.floor(createRng(deriveSeed(seed, `keeper:${place}`))() * CAST);
}
