/**
 * Cuts the inventory items out of their raw sheets and shrinks each to its
 * grid size under public/sprites/items/, with a clear margin all round.
 *
 *   pnpm item-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp, { type Sharp } from 'sharp';

import { ITEMS, ITEM_PX, itemMargin, type ItemKind } from '../src/inventory/items.ts';
import { cutPicture } from './cutSheet.ts';

const OUT = resolve('public/sprites/items');
interface Sheet {
  src: string;
  cols: number;
  /** Two when left out. */
  rows?: number;
  /** Row by row. */
  items: readonly ItemKind[];
}
const SHEETS: readonly Sheet[] = [
  {
    src: 'items-pocket-raw.png',
    cols: 3,
    items: ['wallet', 'pocketKnife', 'lighter', 'keyring', 'harmonica', 'beans'],
  },
  {
    src: 'items-gear-raw.png',
    cols: 3,
    items: ['flashlight', 'roadMap', 'wrench', 'canteen', 'toolRoll', 'blanket'],
  },
  {
    src: 'items-bags-raw.png',
    cols: 2,
    items: ['jacket', 'backpack', 'saddlebagRight', 'bedroll'],
  },
  {
    src: 'items-small-raw.png',
    cols: 4,
    items: ['idCard', 'cash', 'letter', 'battery', 'bikeKey', 'houseKey', 'gasCan', 'waterBottle'],
  },
  {
    src: 'items-pantry-raw.png',
    cols: 4,
    items: [
      'teaTin',
      'saltBox',
      'flourSack',
      'sandbag',
      'glueBottle',
      'glassJar',
      'mug',
      'cheesecloth',
    ],
  },
  {
    src: 'items-kitchen-raw.png',
    cols: 2,
    items: ['openBeans', 'teacup', 'teaspoon', 'canOpener'],
  },
  { src: 'items-tank-raw.png', cols: 1, rows: 1, items: ['gasTank'] },
  {
    src: 'items-goods-raw.png',
    cols: 3,
    items: ['apple', 'corn', 'pumpkin', 'trout', 'lure', 'sparkPlug'],
  },
];
/** The bent steel strip of the money clip, end to end, in sprite pixels. */
const CLIP_LINE = [
  [43, 9],
  [12, 9],
  [7, 11],
  [5, 16],
  [7, 21],
  [12, 23],
  [32, 23],
  [38, 20],
  [41, 21],
] as const;

/** The money clip with no money in it, from the side, so that the gap shows. */
async function paintBareClip(): Promise<void> {
  const [w, h] = [ITEMS.cash.w * ITEM_PX, ITEMS.cash.h * ITEM_PX];
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let [away, side] = [Infinity, 0];
      CLIP_LINE.slice(1).forEach(([bx, by], i) => {
        const [ax, ay] = CLIP_LINE[i] ?? [bx, by];
        const along =
          ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
        const t = Math.max(0, Math.min(1, along));
        const off = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
        if (off < away) [away, side] = [off, y - ay - t * (by - ay)];
      });
      if (away > 3.4) continue;
      // Lit from above, with a dark line round it like every other item.
      const tone = away > 2.5 ? 6 : side < -1 ? 28 : side < 1 ? 22 : 15;
      const steel = [tone, tone, Math.min(31, tone + 1)].map((v) => Math.round((v * 255) / 31));
      data.set([...steel, 255], (y * w + x) * 4);
    }
  }
  await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toFile(resolve(OUT, 'cashBare.png'));
}

/** Drawn at the size they are shown, each in a file of its own. */
const SINGLES: readonly ItemKind[] = [
  'tomato',
  'candle',
  'cob',
  'cobPipe',
  'pliers',
  'core',
  'bones',
  'boneHook',
  'tin',
  'wire',
];

/** Where the lid comes off a pumpkin, in sprite pixels down, and how deep the cut looks. */
const LID = { y: 45, deep: 9 } as const;
/** Eyes, nose and mouth, as corners in sprite pixels. */
const FACE: ReadonlyArray<ReadonlyArray<readonly [x: number, y: number]>> = [
  [
    [49, 49],
    [62, 69],
    [35, 69],
  ],
  [
    [95, 49],
    [109, 69],
    [82, 69],
  ],
  [
    [72, 70],
    [79, 81],
    [65, 81],
  ],
  [
    [26, 82],
    [42, 90],
    [47, 85],
    [54, 93],
    [72, 95],
    [90, 93],
    [97, 85],
    [102, 90],
    [118, 82],
    [106, 102],
    [94, 109],
    [89, 101],
    [81, 112],
    [63, 112],
    [55, 101],
    [50, 109],
    [38, 102],
  ],
];

function withinCorners(x: number, y: number, corners: (typeof FACE)[number]): boolean {
  let inside = false;
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners.at(i - 1) ?? [ax, ay];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** The hollow pumpkin and the jack-o'-lantern, dark and lit, carved out of the whole one. */
async function carvePumpkin(): Promise<void> {
  const whole = await sharp(resolve(OUT, 'pumpkin.png')).ensureAlpha().raw().toBuffer();
  const [w, h] = [ITEMS.pumpkin.w * ITEM_PX, ITEMS.pumpkin.h * ITEM_PX];
  const save = (data: Buffer, name: string) =>
    sharp(data, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toFile(resolve(OUT, `${name}.png`));

  const open = Buffer.from(whole);
  const row = Array.from({ length: w }, (_, x) => x).filter(
    (x) => (whole[(LID.y * w + x) * 4 + 3] ?? 0) > 0,
  );
  const [from = 0, to = w] = [row[0], row.at(-1)];
  const [mid, half] = [(from + to) / 2, (to - from) / 2];
  for (let y = 0; y <= LID.y + LID.deep; y++) {
    for (let x = 0; x < w; x++) {
      const out = Math.hypot((x - mid) / half, (y - LID.y) / LID.deep);
      const at = (y * w + x) * 4;
      if (out > 1) {
        if (y < LID.y) open[at + 3] = 0;
        continue;
      }
      const down = (y - LID.y + LID.deep) / (LID.deep * 2);
      const color =
        out > 0.96
          ? [123, 58, 16]
          : out > 0.84
            ? [239, 181, 90]
            : [70 + down * 74, 30 + down * 36, 12 + down * 8];
      open.set([...color.map(Math.round), 255], at);
    }
  }
  await save(open, 'openPumpkin');

  const cut = (x: number, y: number): boolean => FACE.some((c) => withinCorners(x, y, c));
  for (const lit of [false, true]) {
    const jack = Buffer.from(whole);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = (y * w + x) * 4;
        if (!jack[at + 3]) continue;
        if (cut(x, y)) {
          // The thickness of the flesh shows along the top and the left of each hole.
          const flesh = !cut(x - 3, y) || !cut(x, y - 3);
          const low = Math.min(1, Math.max(0, (y - 49) / 63));
          const deep = lit ? [255, 236 - 60 * (1 - low), 120 - 70 * (1 - low)] : [44, 20, 10];
          jack.set((flesh ? (lit ? [255, 178, 66] : [186, 104, 34]) : deep).map(Math.round), at);
        } else if (lit) {
          let near = 9;
          for (let v = -8; v <= 8; v += 2) {
            for (let u = -8; u <= 8; u += 2) {
              if (cut(x + u, y + v)) near = Math.min(near, Math.hypot(u, v));
            }
          }
          const glow = Math.max(0, 1 - near / 9) * 0.5;
          jack.set(
            [255, 170, 50].map((c, i) => Math.round((jack[at + i] ?? 0) * (1 - glow) + c * glow)),
            at,
          );
        }
      }
    }
    await save(jack, lit ? 'jackOLantern' : 'jackOLanternBare');
  }
}

const sprite = (kind: ItemKind): string => resolve(OUT, `${kind}.png`);

function blank(kind: ItemKind): Sharp {
  const [width, height] = [ITEMS[kind].w * ITEM_PX, ITEMS[kind].h * ITEM_PX];
  const background = { r: 0, g: 0, b: 0, alpha: 0 };
  return sharp({ create: { width, height, channels: 4, background } });
}

/** A glass jar hung from a loop of wire, dark and with a candle burning in it. */
async function wireJar(): Promise<void> {
  const { w, h } = ITEMS.jarLantern;
  const drop = (h - ITEMS.glassJar.h) * ITEM_PX;
  const loop = (color: string, width: number): string =>
    `<path d="M9 34V28C9 0 55 0 55 28V34M8 33H56" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const wire = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * ITEM_PX}" height="${h * ITEM_PX}" shape-rendering="crispEdges">${loop('#4a2412', 5)}${loop('#c8763a', 2.5)}</svg>`,
  );
  const glow = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * ITEM_PX}" height="${h * ITEM_PX}"><radialGradient id="g"><stop offset="0" stop-color="#ffd060" stop-opacity=".85"/><stop offset=".55" stop-color="#ff9c30" stop-opacity=".4"/><stop offset="1" stop-color="#ff8a20" stop-opacity="0"/></radialGradient><circle cx="32" cy="68" r="40" fill="url(#g)"/></svg>`,
  );
  const jar = { input: sprite('glassJar'), left: 0, top: drop };
  await blank('jarLantern')
    .composite([jar, { input: wire }])
    .png()
    .toFile(resolve(OUT, 'jarLanternBare.png'));
  await blank('jarLantern')
    .composite([
      jar,
      { input: glow, blend: 'atop' },
      { input: sprite('candle'), left: 16, top: h * ITEM_PX - 58 },
      { input: wire },
    ])
    .png()
    .toFile(sprite('jarLantern'));
}

/** A blade of tin with a bone hook hung under it. */
async function tieLure(): Promise<void> {
  const tin = sharp(sprite('tin')).rotate(90).resize(26, 34, { fit: 'fill', kernel: 'nearest' });
  const ring = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="80" shape-rendering="crispEdges"><circle cx="16" cy="8" r="3" fill="none" stroke="#33261b" stroke-width="2"/><path d="M14 37h4v5h-4z" fill="#7a3f22"/></svg>',
  );
  await blank('handLure')
    .composite([
      { input: await sharp(sprite('boneHook')).toBuffer(), left: 0, top: 32 },
      { input: await tin.png().toBuffer(), left: 3, top: 6 },
      { input: ring },
    ])
    .png()
    .toFile(sprite('handLure'));
}

/** The left bag is the right one seen in a mirror. */
const MIRRORED: Partial<Record<ItemKind, ItemKind>> = { saddlebagRight: 'saddlebagLeft' };

/** Hooks and wires that would be lost at the usual cut. */
const WIRY: ReadonlySet<ItemKind> = new Set<ItemKind>(['lure', 'sparkPlug', 'bones', 'boneHook']);

async function cut({ src, cols, rows = 2 }: Sheet, index: number, kind: ItemKind): Promise<void> {
  const spec = ITEMS[kind];
  const margin = itemMargin(kind);
  const roomW = spec.w * ITEM_PX - margin * 2;
  const roomH = spec.h * ITEM_PX - margin * 2;
  const [col, row] = [index % cols, Math.floor(index / cols)];
  const cell = { x0: col / cols, y0: row / rows, x1: (col + 1) / cols, y1: (row + 1) / rows };
  const small = await cutPicture(src, cell, roomW, roomH, WIRY.has(kind));
  const picture = await sharp({
    create: {
      width: spec.w * ITEM_PX,
      height: spec.h * ITEM_PX,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: small.data,
        raw: { width: small.width, height: small.height, channels: 4 },
        left: margin + Math.floor((roomW - small.width) / 2),
        top: margin + Math.floor((roomH - small.height) / 2),
      },
    ])
    .png()
    .toBuffer();
  await sharp(picture).toFile(resolve(OUT, `${kind}.png`));
  const twin = MIRRORED[kind];
  if (twin)
    await sharp(picture)
      .flop()
      .toFile(resolve(OUT, `${twin}.png`));
  console.info(`[art] sprites/items/${kind}.png ${spec.w * ITEM_PX}x${spec.h * ITEM_PX}`);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  await paintBareClip();
  const singles = SINGLES.map((kind) => ({
    src: `item-${kind}-raw.png`,
    cols: 1,
    rows: 1,
    items: [kind],
  }));
  // With names, only those: `pnpm item-art tomato cob`.
  const wanted = process.argv.slice(2);
  for (const sheet of [...SHEETS, ...singles]) {
    const kinds = [...sheet.items.entries()].filter(
      ([, kind]) => wanted.length === 0 || wanted.includes(kind),
    );
    await Promise.all(kinds.map(([i, kind]) => cut(sheet, i, kind)));
  }
  await carvePumpkin();
  await wireJar();
  await tieLure();
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
