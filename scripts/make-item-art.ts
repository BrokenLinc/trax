/**
 * Cuts the inventory items out of their two raw sheets and shrinks each to its
 * grid size under public/sprites/items/, with a clear margin all round.
 *
 *   pnpm item-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp, { type Region } from 'sharp';

import { ITEMS, ITEM_PX, itemMargin, type ItemKind } from '../src/inventory/items.ts';
import { artSource } from './artSource.ts';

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
/** How far a picture may be stretched one way to fill its squares better. */
const MAX_STRETCH = 1.3;
/** Raw pixels shaved off the outline, where the backdrop's magenta bleeds in. */
const SHAVE = 2;

function clearBackdrop(data: Uint8Array, width: number, height: number): void {
  const bare = new Uint8Array(width * height);
  for (let p = 0; p < bare.length; p++) {
    const [r, g, b] = [data[p * 4] ?? 0, data[p * 4 + 1] ?? 0, data[p * 4 + 2] ?? 0];
    if (Math.min(r, b) - g > 60 && Math.abs(r - b) < 90) bare[p] = 1;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!bare[y * width + x]) continue;
      for (let v = Math.max(0, y - SHAVE); v <= Math.min(height - 1, y + SHAVE); v++) {
        for (let u = Math.max(0, x - SHAVE); u <= Math.min(width - 1, x + SHAVE); u++) {
          data[(v * width + u) * 4 + 3] = 0;
        }
      }
    }
  }
}

function bounds(data: Uint8Array, width: number, height: number): Region {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let p = 0; p < width * height; p++) {
    if (!data[p * 4 + 3]) continue;
    const x = p % width;
    const y = Math.floor(p / width);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) throw new Error('item art: nothing found in its part of the sheet');
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

async function cut(src: string, index: number, kind: ItemKind): Promise<void> {
  const meta = await sharp(artSource(src)).metadata();
  const w = Math.floor((meta.width ?? 0) / COLS);
  const h = Math.floor((meta.height ?? 0) / ROWS);
  const { data } = await sharp(artSource(src))
    .extract({ left: (index % COLS) * w, top: Math.floor(index / COLS) * h, width: w, height: h })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  clearBackdrop(data, w, h);
  const box = bounds(data, w, h);

  const spec = ITEMS[kind];
  const margin = itemMargin(kind);
  const roomW = spec.w * ITEM_PX - margin * 2;
  const roomH = spec.h * ITEM_PX - margin * 2;
  const scale = Math.min(roomW / box.width, roomH / box.height);
  const outW = Math.round(Math.min(roomW, box.width * scale * MAX_STRETCH));
  const outH = Math.round(Math.min(roomH, box.height * scale * MAX_STRETCH));
  const small = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract(box)
    .resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer();
  const step = 255 / 31;
  for (let i = 0; i < small.length; i += 4) {
    // Hard edges and 5-bit colour, like every other sprite.
    small[i + 3] = (small[i + 3] ?? 0) > 120 ? 255 : 0;
    for (let c = 0; c < 3; c++)
      small[i + c] = Math.round(Math.round((small[i + c] ?? 0) / step) * step);
  }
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
        input: small,
        raw: { width: outW, height: outH, channels: 4 },
        left: margin + Math.floor((roomW - outW) / 2),
        top: margin + Math.floor((roomH - outH) / 2),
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
