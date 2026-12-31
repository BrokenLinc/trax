/**
 * Cuts the gas pump, the water tap and their nozzles out of their raw sheets,
 * leaving behind the hoses painted on them: the game hangs its own.
 *
 *   pnpm pump-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { artSource } from './artSource.ts';

const OUT = resolve('public/sprites/pump');

type Spot = readonly [x: number, y: number];

/** Nozzles are drawn big for their detail, and shown the size of the things they fill. */
const WIDTHS: Readonly<Record<string, number>> = { nozzle: 64, tap: 160, sprayer: 52, padlock: 46 };

const box = (x0: number, y0: number, x1: number, y1: number): readonly Spot[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** What to keep of each sheet, as outlines in its own pixels. */
const PUMP: Readonly<Record<string, readonly Spot[]>> = {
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
const TAP: Readonly<Record<string, readonly Spot[]>> = {
  tap: box(0, 0, 600, 864),
  sprayer: box(600, 60, 1152, 450),
  padlock: box(600, 460, 1152, 864),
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
for (const [sheet, pieces] of [
  ['pump-raw.png', PUMP],
  ['tap-raw.png', TAP],
] as const) {
  const { data, info } = await sharp(artSource(sheet))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;

  for (const [name, outline] of Object.entries(pieces)) {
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
    const area = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
    const w = WIDTHS[name] ?? area.width;
    const h = Math.round((area.height * w) / area.width);
    const small = await sharp(cut, { raw: { width, height, channels: 4 } })
      .extract(area)
      .resize(w, h, { fit: 'fill', kernel: w < area.width ? 'lanczos3' : 'nearest' })
      .raw()
      .toBuffer();
    for (let p = 3; p < small.length; p += 4) small[p] = (small[p] ?? 0) > 120 ? 255 : 0;
    await sharp(small, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toFile(resolve(OUT, `${name}.png`));
    console.log(name, w, h);
  }
}
