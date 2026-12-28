/**
 * Cuts the gas pump and its nozzle out of their raw sheet, leaving behind
 * the hoses painted on them: the game hangs its own.
 *
 *   pnpm pump-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { artSource } from './artSource.ts';

const OUT = resolve('public/sprites/pump');

type Spot = readonly [x: number, y: number];

/** The nozzle is drawn big for its detail, and shown the size of the things it fills. */
const WIDTHS: Readonly<Record<string, number>> = { nozzle: 64 };

/** What to keep of the sheet, as an outline in its own pixels. */
const PIECES: Readonly<Record<string, readonly Spot[]>> = {
  pump: [
    [40, 20],
    [154, 20],
    [154, 335],
    [158, 335],
    [158, 360],
    [40, 360],
  ],
  nozzle: [
    [214, 138],
    [320, 138],
    [342, 214],
    [324, 224],
    [311, 224],
    [308, 240],
    [284, 240],
    [262, 190],
    [214, 165],
  ],
};

function within(x: number, y: number, outline: readonly Spot[]): boolean {
  let inside = false;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length] ?? [ax, ay];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

await mkdir(OUT, { recursive: true });
const { data, info } = await sharp(artSource('pump-raw.png'))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const { width, height } = info;

for (const [name, outline] of Object.entries(PIECES)) {
  const cut = Buffer.from(data);
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const [r, g, b] = [cut[p] ?? 0, cut[p + 1] ?? 0, cut[p + 2] ?? 0];
      // A deep magenta that varies a little. The pump's reds have far less blue in them.
      const backdrop = b - g > 24 && r - g > 50;
      if (backdrop || !within(x + 0.5, y + 0.5, outline)) {
        cut[p + 3] = 0;
        continue;
      }
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  const w = WIDTHS[name] ?? box.width;
  const h = Math.round((box.height * w) / box.width);
  const small = await sharp(cut, { raw: { width, height, channels: 4 } })
    .extract(box)
    .resize(w, h, { fit: 'fill', kernel: w < box.width ? 'lanczos3' : 'nearest' })
    .raw()
    .toBuffer();
  for (let p = 3; p < small.length; p += 4) small[p] = (small[p] ?? 0) > 120 ? 255 : 0;
  await sharp(small, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toFile(resolve(OUT, `${name}.png`));
  console.log(name, w, h);
}
