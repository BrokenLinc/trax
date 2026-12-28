import {
  DOUGH,
  SUBSTANCES,
  parts,
  strength,
  thickness,
  volume,
  type Fill,
  type SubstanceId,
} from './substances.ts';

/**
 * What people would call a mixture. A name answers three questions in turn:
 * what it is (how thick), what it tastes of (how strong), and what is in it.
 * Every number here is a matter of taste, to be tuned by looking at the thing.
 */

/** Tea weaker than the first is water, and it is ordinary from the second to the third. */
const TEA = { faint: 0.05, plain: 0.5, strong: 1.5 } as const;

/** What flour and water make, up to each share of flour. */
const PASTES = [
  [0.2, 'cloudy'],
  [0.4, 'thin', 'batter'],
  [DOUGH, '', 'batter'],
  [0.8, '', 'dough'],
  [0.95, 'crumbly', 'dough'],
  [1, 'damp', 'flour'],
] as const;

/** The share of a mixture at which something in it gets noticed, and the word for it then. */
const HINTS: Readonly<Partial<Record<SubstanceId, { from: number; word: string }>>> = {
  salt: { from: 0.005, word: 'salty' },
  sand: { from: 0.01, word: 'gritty' },
};
const LEAFY = 0.01;
/** Anything without a word of its own. */
const NOTICED = 0.02;
/** With more than this to say about it, a list is clearer. */
const MOST_HINTS = 2;

function flavour(fill: Fill): string {
  const s = strength(fill);
  if (s < TEA.faint) return '';
  if (s < TEA.plain) return 'weak tea';
  return s > TEA.strong ? 'strong tea' : 'tea';
}

const phrase = (...words: readonly string[]): string => words.filter(Boolean).join(' ');

const list = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const MILKY: readonly SubstanceId[] = ['cream', 'whipped', 'buttermilk'];

/** Cream at every stage on its way to butter. */
function dairy({ cream = 0, whipped = 0, buttermilk = 0 }: Fill): string {
  if (buttermilk > whipped + cream) return SUBSTANCES.buttermilk.name;
  const stiff = whipped / (cream + whipped);
  if (stiff < 0.2) return SUBSTANCES.cream.name;
  return stiff < 0.75 ? 'thick cream' : SUBSTANCES.whipped.name;
}

export function nameOf(fill: Fill | null): string {
  const all = parts(fill).sort(([, a], [, b]) => b - a);
  const [most] = all;
  if (!fill || !most) return 'nothing';
  const total = volume(fill);
  const share = (id: SubstanceId): number => (fill[id] ?? 0) / total;
  const liquids = all.filter(([id]) => !SUBSTANCES[id].loose);
  const thick = thickness(fill);
  const pieces = all.filter(([id]) => !SUBSTANCES[id].thickens && SUBSTANCES[id].loose);
  const heaped = pieces.reduce((n, [, ml]) => n + ml, 0) > total / 2;

  const extras = (than: readonly SubstanceId[]): SubstanceId[] =>
    all.map(([id]) => id).filter((id) => !than.includes(id) && share(id) >= NOTICED);
  const withExtras = (body: string, than: readonly SubstanceId[]): string => {
    const others = extras(than).map((id) => SUBSTANCES[id].name);
    return others.length > 0 ? `${body} with ${list(others)}` : body;
  };

  const [wettest] = liquids;
  if (!wettest || heaped) {
    const [main] = heaped ? (pieces[0] ?? most) : most;
    const wet = wettest !== undefined && share(wettest[0]) >= NOTICED;
    const { name } = SUBSTANCES[main];
    // A drop of water is no thing in itself when it is lost among the grains.
    return wet && wettest[0] === 'water'
      ? withExtras(`wet ${name}`, [main, 'water'])
      : withExtras(name, [main]);
  }
  if (MILKY.includes(wettest[0])) return withExtras(dairy(fill), MILKY);
  if (wettest[0] !== 'water') return withExtras(SUBSTANCES[wettest[0]].name, [wettest[0]]);

  const leaves = share('teaLeaves') + share('spentLeaves') >= LEAFY;
  const hints = [
    ...(Object.entries(HINTS) as Array<[SubstanceId, { from: number; word: string }]>).flatMap(
      ([id, { from, word }]) => (share(id) >= from ? [word] : []),
    ),
    ...(leaves ? ['leafy'] : []),
  ];
  const told: SubstanceId[] = ['water', 'flour', 'salt', 'sand', 'teaLeaves', 'spentLeaves'];
  if (hints.length + extras(told).length > MOST_HINTS) {
    return list(extras([]).map((id) => (id === 'water' && flavour(fill)) || SUBSTANCES[id].name));
  }
  const [, how = '', body] =
    share('flour') < NOTICED ? [] : (PASTES.find(([upTo]) => thick < upTo) ?? PASTES[5]);
  // How strong the tea was is lost on anyone eating the dough.
  const base = body
    ? phrase(how, flavour(fill) && 'tea', body)
    : phrase(how, flavour(fill) || 'water');
  return withExtras(phrase(...hints, base), told);
}
