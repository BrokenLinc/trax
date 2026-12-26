/**
 * Loose things that stand around a building. Each is a flat upright card, as
 * wide and tall as listed, cut from one shared sheet (`pnpm decor-art`).
 */
export interface DecorSpec {
  /** Metres. */
  w: number;
  h: number;
}

/** Sprite pixels to a metre, for decor and for painted walls. */
export const PLACE_PX_PER_M = 32;

const DECOR_SPECS = {
  tires: { w: 0.8, h: 1 },
  bicycle: { w: 1.75, h: 1.1 },
  milkCrates: { w: 0.9, h: 1.15 },
  gasPump: { w: 0.8, h: 2 },
  tools: { w: 1.1, h: 1.65 },
  doghouse: { w: 1.25, h: 1.15 },
  drums: { w: 1.3, h: 1 },
  trashCan: { w: 0.7, h: 0.95 },
  freezer: { w: 1.6, h: 1 },
  bench: { w: 1.7, h: 0.95 },
  vending: { w: 0.95, h: 1.85 },
  toolChest: { w: 1.3, h: 1.1 },
  firewood: { w: 1.6, h: 1.05 },
  crabTraps: { w: 1.2, h: 1.25 },
  fishingRods: { w: 0.95, h: 1.9 },
  rowboat: { w: 1.25, h: 2.7 },
  produceStand: { w: 1.9, h: 1.4 },
  pottedPlants: { w: 1.45, h: 1.1 },
  pumpkins: { w: 1.5, h: 0.9 },
  plantRack: { w: 1.5, h: 1.45 },
  scrap: { w: 2, h: 1.3 },
  washer: { w: 0.8, h: 1.2 },
  engineHoist: { w: 1.4, h: 2 },
  wagonWheel: { w: 1.25, h: 1.05 },
} as const satisfies Record<string, DecorSpec>;

export type DecorKind = keyof typeof DECOR_SPECS;

export const DECOR: Readonly<Record<DecorKind, DecorSpec>> = DECOR_SPECS;

export const DECOR_KINDS = Object.keys(DECOR_SPECS) as DecorKind[];

export interface DecorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Clear pixels between neighbours on the sheet. */
const GAP = 2;

/**
 * Where each piece sits on the shared sheet, in pixels from the top left. The
 * art script and the renderer both work it out from here, so they can't disagree.
 */
export const DECOR_SHEET: {
  readonly width: number;
  readonly height: number;
  readonly rects: Readonly<Record<DecorKind, DecorRect>>;
} = (() => {
  const width = 256;
  const rects = {} as Record<DecorKind, DecorRect>;
  let x = GAP;
  let y = GAP;
  let shelf = 0;
  for (const kind of [...DECOR_KINDS].sort((a, b) => DECOR[b].h - DECOR[a].h)) {
    const w = Math.round(DECOR[kind].w * PLACE_PX_PER_M);
    const h = Math.round(DECOR[kind].h * PLACE_PX_PER_M);
    if (x + w + GAP > width) {
      x = GAP;
      y += shelf + GAP;
      shelf = 0;
    }
    rects[kind] = { x, y, w, h };
    x += w + GAP;
    shelf = Math.max(shelf, h);
  }
  return { width, height: y + shelf + GAP, rects };
})();
