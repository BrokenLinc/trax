const ease = (t: number): number => t * t * (3 - 2 * t);

/** How somebody holds themself while they wait. Distances are shares of their picture. */
export interface Manner {
  /** Seconds for a breath. */
  breath: number;
  /** How deep it is. 1 is ordinary. */
  depth: number;
  /** How far the chest goes when they put their weight on the other foot. */
  sway: number;
  /** Seconds from one shift of weight to the next, more or less, and for the shift itself. */
  every: number;
  takes: number;
  /** How far the head jerks to one side, now and then. */
  start?: number;
  /** How far the head and shoulders bob in a fit of laughing. */
  shake?: number;
  /** How far the head sinks before they catch it. */
  nod?: number;
}

export type Temper =
  | 'calm'
  | 'still'
  | 'wary'
  | 'jumpy'
  | 'bouncy'
  | 'dreamy'
  | 'heavy'
  | 'drowsy'
  | 'laughing';

export const TEMPERS: Readonly<Record<Temper, Manner>> = {
  calm: { breath: 4.6, depth: 1, sway: 0.013, every: 5, takes: 1.5 },
  still: { breath: 6, depth: 0.6, sway: 0.004, every: 9, takes: 2.5 },
  wary: { breath: 4, depth: 0.7, sway: 0.008, every: 6, takes: 1, start: 0.008 },
  jumpy: { breath: 2, depth: 0.7, sway: 0.008, every: 2.4, takes: 0.5, start: 0.014 },
  bouncy: { breath: 2.8, depth: 1, sway: 0.015, every: 2.2, takes: 0.7 },
  dreamy: { breath: 5.6, depth: 1, sway: 0.015, every: 3.6, takes: 3 },
  heavy: { breath: 6, depth: 1.25, sway: 0.007, every: 8, takes: 2.5 },
  drowsy: { breath: 6.6, depth: 1.2, sway: 0.009, every: 7, takes: 4, nod: 0.035 },
  laughing: { breath: 3, depth: 0.9, sway: 0.012, every: 3.5, takes: 1, shake: 0.018 },
};

/** The same from one time to the next, 0 to 1. */
function chance(n: number, salt: number): number {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** The last thing to happen of those that come `every` so often, never on the beat. */
function lately(
  seconds: number,
  every: number,
  takes: number,
  salt: number,
): { n: number; done: number } {
  const n = Math.floor(seconds / every);
  const from = n * every + chance(n, salt) * Math.max(0, every - takes);
  return { n, done: Math.min(1, Math.max(0, (seconds - from) / takes)) };
}

/** Which foot they are on, -1 to 1. They go from side to side, but not as far every time. */
const footing = (n: number): number => (n % 2 === 0 ? 1 : -1) * (0.45 + 0.55 * chance(n, 1));
/** Where the head was jerked to, -1 to 1. */
const jerked = (n: number): number => chance(n, 2) * 2 - 1;

const START_EVERY = 1.9;
const START_SEC = 0.14;
const FIT_EVERY = 4.2;
const FIT_SEC = 2.4;
const HAS_PER_SEC = 4.5;
const NOD_EVERY = 8;
const NOD_SEC = 6;
/** The share of a nod that is spent going down. */
const SINKING = 0.9;
/** How far the head goes the other way, to stay over the feet. */
const COUNTER = 0.45;

/** Where the weight shift and all the rest have somebody. Right and up are positive. */
export interface Stance {
  chest: number;
  head: number;
  /** Never up, where a breath already fills the room there is. */
  lift: number;
}

export function stanceAt(seconds: number, manner: Manner): Stance {
  const { sway, every, takes, start = 0, shake = 0, nod = 0 } = manner;
  const step = lately(seconds, every, takes, 1);
  const was = footing(step.n - 1);
  const chest = sway * (was + (footing(step.n) - was) * ease(step.done));

  const jolt = lately(seconds, START_EVERY, START_SEC, 2);
  const before = jerked(jolt.n - 1);
  const head = start * (before + (jerked(jolt.n) - before) * ease(jolt.done)) - chest * COUNTER;

  const fit = lately(seconds, FIT_EVERY, FIT_SEC, 3).done;
  const has = Math.sin(Math.PI * fit) * Math.sin(Math.PI * HAS_PER_SEC * seconds) ** 2;
  const sleep = lately(seconds, NOD_EVERY, NOD_SEC, 4).done;
  const sunk =
    sleep < SINKING ? ease(sleep / SINKING) : 1 - ease((sleep - SINKING) / (1 - SINKING));
  return { chest, head, lift: 0 - shake * has - nod * sunk };
}

/** The shares of a breath spent going in, held, and going out. */
const IN = 0.36;
const HELD = 0.08;
const OUT = 0.44;

/** How full their lungs are, 0 to 1. In is quicker than out, and then nothing for a moment. */
export function breathAt(seconds: number, breath: number): number {
  const at = (((seconds / breath) % 1) + 1) % 1;
  if (at < IN) return ease(at / IN);
  if (at < IN + HELD) return 1;
  return at < IN + HELD + OUT ? 1 - ease((at - IN - HELD) / OUT) : 0;
}
