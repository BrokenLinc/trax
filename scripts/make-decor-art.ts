/**
 * Cuts the roadside decor out of its raw sheets and packs it into one sprite
 * sheet, public/sprites/buildings/decor.png, laid out by `DECOR_SHEET`.
 *
 *   pnpm decor-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { DECOR_SHEET, type DecorKind } from '../src/world/decor.ts';
import { cutPicture } from './cutSheet.ts';

const OUT = resolve('public/sprites/buildings');
const COLS = 4;
/** Where the sheets' rows divide, as fractions: the art is not quite evenly spread. */
const ROW_CUTS = [0, 0.345, 0.66, 1] as const;
/** Each sheet's pieces, row by row. */
const SHEETS: ReadonlyArray<{ src: string; kinds: readonly DecorKind[] }> = [
  {
    src: 'decor-garage-raw.png',
    kinds: [
      ...(['tires', 'bicycle', 'milkCrates', 'gasPump'] as const),
      ...(['tools', 'doghouse', 'drums', 'trashCan'] as const),
      ...(['freezer', 'bench', 'vending', 'toolChest'] as const),
    ],
  },
  {
    src: 'decor-produce-raw.png',
    kinds: [
      ...(['firewood', 'crabTraps', 'fishingRods', 'rowboat'] as const),
      ...(['produceStand', 'pottedPlants', 'pumpkins', 'plantRack'] as const),
      ...(['scrap', 'washer', 'engineHoist', 'wagonWheel'] as const),
    ],
  },
];

const THIN: ReadonlySet<DecorKind> = new Set(['fishingRods', 'crabTraps', 'tools', 'engineHoist']);

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const pieces = await Promise.all(
    SHEETS.flatMap(({ src, kinds }) =>
      kinds.map(async (kind, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const rect = DECOR_SHEET.rects[kind];
        const cell = {
          x0: col / COLS,
          x1: (col + 1) / COLS,
          y0: ROW_CUTS[row] ?? 0,
          y1: ROW_CUTS[row + 1] ?? 1,
        };
        const pic = await cutPicture(src, cell, rect.w, rect.h, { thin: THIN.has(kind) });
        return {
          input: pic.data,
          raw: { width: pic.width, height: pic.height, channels: 4 as const },
          left: rect.x + Math.floor((rect.w - pic.width) / 2),
          // Standing on the bottom of its box, which is the ground.
          top: rect.y + rect.h - pic.height,
        };
      }),
    ),
  );
  await sharp({
    create: {
      width: DECOR_SHEET.width,
      height: DECOR_SHEET.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(pieces)
    .png()
    .toFile(resolve(OUT, 'decor.png'));
  console.info(`[art] sprites/buildings/decor.png ${DECOR_SHEET.width}x${DECOR_SHEET.height}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
