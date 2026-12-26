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
const ROWS = 2;
interface Sheet {
  src: string;
  cols: number;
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
];
/** The left bag is the right one seen in a mirror. */
const MIRRORED: Partial<Record<ItemKind, ItemKind>> = { saddlebagRight: 'saddlebagLeft' };

async function cut({ src, cols }: Sheet, index: number, kind: ItemKind): Promise<void> {
  const spec = ITEMS[kind];
  const margin = itemMargin(kind);
  const roomW = spec.w * ITEM_PX - margin * 2;
  const roomH = spec.h * ITEM_PX - margin * 2;
  const [col, row] = [index % cols, Math.floor(index / cols)];
  const cell = { x0: col / cols, y0: row / ROWS, x1: (col + 1) / cols, y1: (row + 1) / ROWS };
  const small = await cutPicture(src, cell, roomW, roomH);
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
  for (const sheet of SHEETS) {
    await Promise.all(sheet.items.map((kind, i) => cut(sheet, i, kind)));
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
