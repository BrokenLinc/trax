/**
 * Cuts the inventory items out of their two raw sheets and shrinks each to its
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
const COLS = 3;
const ROWS = 2;
/** Each sheet's items, row by row. */
const SHEETS: ReadonlyArray<{ src: string; items: readonly ItemKind[] }> = [
  {
    src: 'items-pocket-raw.png',
    items: ['wallet', 'pocketKnife', 'lighter', 'keys', 'harmonica', 'beans'],
  },
  {
    src: 'items-gear-raw.png',
    items: ['flashlight', 'roadMap', 'wrench', 'canteen', 'toolRoll', 'blanket'],
  },
];
async function cut(src: string, index: number, kind: ItemKind): Promise<void> {
  const spec = ITEMS[kind];
  const margin = itemMargin(kind);
  const roomW = spec.w * ITEM_PX - margin * 2;
  const roomH = spec.h * ITEM_PX - margin * 2;
  const [col, row] = [index % COLS, Math.floor(index / COLS)];
  const cell = { x0: col / COLS, y0: row / ROWS, x1: (col + 1) / COLS, y1: (row + 1) / ROWS };
  const small = await cutPicture(src, cell, roomW, roomH);
  await sharp({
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
    .toFile(resolve(OUT, `${kind}.png`));
  console.info(`[art] sprites/items/${kind}.png ${spec.w * ITEM_PX}x${spec.h * ITEM_PX}`);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  for (const { src, items } of SHEETS) {
    await Promise.all(items.map((kind, i) => cut(src, i, kind)));
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
