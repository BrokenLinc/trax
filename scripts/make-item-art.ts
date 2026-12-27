/**
 * Cuts the inventory items out of their raw sheets and shrinks each to its
 * grid size under public/sprites/items/, with a clear margin all round.
 *
 *   pnpm item-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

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

/** The left bag is the right one seen in a mirror. */
const MIRRORED: Partial<Record<ItemKind, ItemKind>> = { saddlebagRight: 'saddlebagLeft' };

/** Hooks and wires that would be lost at the usual cut. */
const WIRY: ReadonlySet<ItemKind> = new Set<ItemKind>(['lure', 'sparkPlug']);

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
  for (const sheet of SHEETS) {
    await Promise.all(sheet.items.map((kind, i) => cut(sheet, i, kind)));
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
