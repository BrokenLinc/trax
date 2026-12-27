export interface Substance {
  name: string;
  /** Dollars a litre, unmixed. */
  pricePerL?: number;
  color: readonly [r: number, g: number, b: number];
  /** Grains, flakes or powder rather than something that runs. */
  loose?: boolean;
  /** Loose, but it vanishes into any liquid it is with. */
  dissolves?: boolean;
  /** Coarse enough for a cheesecloth to catch. */
  strains?: boolean;
  /** Pixels across one piece of it, when it comes in lumps. */
  lump?: number;
  /** Shines in all colours where it meets the air. */
  sheen?: boolean;
}

const SUBSTANCE_SPECS = {
  water: { name: 'water', color: [84, 156, 196] },
  gasoline: { name: 'gasoline', pricePerL: 1, color: [222, 152, 44], sheen: true },
  tea: { name: 'tea', pricePerL: 2, color: [158, 76, 28] },
  teaLeaves: { name: 'tea leaves', pricePerL: 40, color: [66, 74, 34], loose: true, strains: true },
  salt: { name: 'salt', pricePerL: 4, color: [232, 236, 238], loose: true, dissolves: true },
  flour: { name: 'flour', pricePerL: 2, color: [238, 222, 188], loose: true, dissolves: true },
  sand: { name: 'sand', pricePerL: 1, color: [200, 158, 98], loose: true, strains: true },
  glue: { name: 'glue', pricePerL: 30, color: [240, 238, 222] },
  beans: { name: 'beans', pricePerL: 2, color: [164, 82, 40], loose: true, strains: true, lump: 5 },
} as const satisfies Record<string, Substance>;

export type SubstanceId = keyof typeof SUBSTANCE_SPECS;

export const SUBSTANCES: Readonly<Record<SubstanceId, Substance>> = SUBSTANCE_SPECS;

export const SUBSTANCE_IDS = Object.keys(SUBSTANCE_SPECS) as SubstanceId[];

/**
 * What a container has in it: whole millilitres of each substance, always
 * evenly mixed. Never zero of anything; an empty container has no fill at all.
 */
export type Fill = Readonly<Partial<Record<SubstanceId, number>>>;

/**
 * Changes that happen by themselves when things meet. `with` turns `from`
 * into `to`, each millilitre of it up to `reach` of them, and is not used up.
 */
const CHANGES: ReadonlyArray<{
  with: SubstanceId;
  from: SubstanceId;
  to: SubstanceId;
  reach: number;
}> = [{ with: 'teaLeaves', from: 'water', to: 'tea', reach: 20 }];

export function parts(fill: Fill | null): Array<[SubstanceId, number]> {
  return SUBSTANCE_IDS.flatMap((id): Array<[SubstanceId, number]> => {
    const ml = fill?.[id] ?? 0;
    return ml > 0 ? [[id, ml]] : [];
  });
}

export function volume(fill: Fill | null): number {
  return parts(fill).reduce((sum, [, ml]) => sum + ml, 0);
}

function gather(amounts: ReadonlyArray<readonly [SubstanceId, number]>): Fill | null {
  const fill: Partial<Record<SubstanceId, number>> = {};
  for (const [id, ml] of amounts) if (ml > 0) fill[id] = (fill[id] ?? 0) + ml;
  return volume(fill) > 0 ? fill : null;
}

/** Everything in both, after whatever they do to each other. */
export function mix(a: Fill | null, b: Fill | null): Fill | null {
  const both: Partial<Record<SubstanceId, number>> = { ...gather([...parts(a), ...parts(b)]) };
  for (const { with: agent, from, to, reach } of CHANGES) {
    // What is already changed counts, so leaves only go so far.
    const left = (both[agent] ?? 0) * reach - (both[to] ?? 0);
    const ml = Math.min(both[from] ?? 0, Math.max(0, left));
    both[from] = (both[from] ?? 0) - ml;
    both[to] = (both[to] ?? 0) + ml;
  }
  return gather(parts(both));
}

/** Split off some of a mixture, with every substance in proportion and none lost to rounding. */
export function split(fill: Fill, ml: number): { taken: Fill | null; left: Fill | null } {
  const total = volume(fill);
  const wanted = Math.min(ml, total);
  const shares = parts(fill).map(([id, has]) => {
    const exact = (has * wanted) / total;
    return { id, has, take: Math.floor(exact), over: exact - Math.floor(exact) };
  });
  let short = wanted - shares.reduce((sum, s) => sum + s.take, 0);
  for (const share of [...shares].sort((a, b) => b.over - a.over)) {
    if (short <= 0) break;
    share.take++;
    short--;
  }
  return {
    taken: gather(shares.map((s) => [s.id, s.take])),
    left: gather(shares.map((s) => [s.id, s.has - s.take])),
  };
}

/** Whether any of it runs. Powder and grains alone don't. */
export function runny(fill: Fill | null): boolean {
  return parts(fill).some(([id]) => !SUBSTANCES[id].loose);
}

/** What runs through a cheesecloth. */
export function strained(fill: Fill | null): Fill | null {
  return gather(parts(fill).filter(([id]) => !SUBSTANCES[id].strains));
}
