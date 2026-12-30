const ease = (t: number): number => t * t * (3 - 2 * t);

/** How somebody breathes while they wait. */
export interface Manner {
  /** Seconds for a breath. */
  breath: number;
  /** How deep it is. 1 is ordinary. */
  depth: number;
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
  calm: { breath: 4.6, depth: 1 },
  still: { breath: 6, depth: 0.6 },
  wary: { breath: 4, depth: 0.7 },
  jumpy: { breath: 2, depth: 0.7 },
  bouncy: { breath: 2.8, depth: 1 },
  dreamy: { breath: 5.6, depth: 1 },
  heavy: { breath: 6, depth: 1.25 },
  drowsy: { breath: 6.6, depth: 1.2 },
  laughing: { breath: 3, depth: 0.9 },
};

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
