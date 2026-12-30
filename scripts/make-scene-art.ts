/**
 * Cuts the painted scenes down to size for public/sprites/scenes/. Whatever
 * was painted flat magenta is left clear, for the game's own sky to show.
 *
 *   pnpm scene-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { artSource } from './artSource.ts';

const OUT = resolve('public/sprites/scenes');

interface Cut {
  /** Finished width in pixels. */
  w: number;
  /** What to keep, as fractions of the original. Left out keeps it all. */
  keep?: { left?: number; top?: number; right?: number; bottom?: number };
  /** Trim to whatever is painted, for a figure on its own. */
  figure?: true;
  /** Painted louder than what goes round it. */
  quieter?: true;
  /** What to fill the clear parts with, where too much would show through them. */
  behind?: string;
}

/** Close in, with the door behind whoever answers it. */
const PORCH = { left: 0.045, top: 0.15, right: 0.92, bottom: 0.88 };

/**
 * Backdrops are kept larger than they are shown: the game draws them down to
 * the scene's own pixels, so those stay the same size in any window.
 */
const CUTS: Record<string, Cut> = {
  'garage-counter': { w: 960, keep: { top: 0.1 } },
  // Down to the lip of the island, so the pump stands on top of it.
  'garage-pump': { w: 960, keep: { top: 0.06, bottom: 0.925 } },
  'garage-front': { w: 288, quieter: true },
  'diner-counter': { w: 960, keep: { top: 0.1 } },
  'diner-front': { w: 288, quieter: true },
  'bait-counter': { w: 960, keep: { top: 0.1 } },
  'bait-front': { w: 288 },
  'produce-counter': { w: 960, keep: { top: 0.1 } },
  'produce-front': { w: 288 },
  'junk-counter': { w: 960, keep: { top: 0.1 } },
  'junk-front': { w: 288 },
  'taxidermy-counter': { w: 960, keep: { top: 0.1 } },
  'taxidermy-front': { w: 288 },
  'roadkill-search': { w: 960 },
  'shack-porch': { w: 960, keep: PORCH },
  'shack-porch-open': { w: 960, keep: PORCH },
  'shack-front': { w: 288, behind: '#1b1610' },
  'shack-lantern': { w: 72, figure: true },
};
/** People, all painted the same way: big enough for the largest window. */
const PEOPLE = [0, 1, 2, 3, 4].flatMap((n) => [
  ...['garage', 'diner', 'bait', 'produce', 'junk', 'taxidermy'].map((s) => `${s}-keeper-${n}`),
  ...['', '-blanket', '-pipe', '-blanket-pipe'].map((has) => `codger-${n}${has}`),
]);
for (const name of PEOPLE) CUTS[name] = { w: 224, figure: true };
// She came with a slab of counter under her elbows.
CUTS['junk-keeper-3'] = { w: 224, figure: true, keep: { bottom: 0.885 } };

/** Pixels in from a clear edge that the magenta can have tinted. */
const FRINGE = 5;

/** Clear whatever touches nobody: stray feathers would hang in the air beside a moving picture. */
function dropSpecks(rgba: Buffer, w: number, h: number): void {
  const seen = new Uint8Array(w * h);
  const bodies: number[][] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !rgba[start * 4 + 3]) continue;
    const body = [start];
    seen[start] = 1;
    for (const at of body) {
      const x = at % w;
      for (const next of [x > 0 ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) {
        if (next < 0 || next >= w * h || seen[next] || !rgba[next * 4 + 3]) continue;
        seen[next] = 1;
        body.push(next);
      }
    }
    bodies.push(body);
  }
  bodies.sort((a, b) => b.length - a.length);
  for (const at of bodies.slice(1).flat()) rgba.fill(0, at * 4, at * 4 + 4);
}

await mkdir(OUT, { recursive: true });

for (const [name, { w, keep, figure, quieter, behind }] of Object.entries(CUTS)) {
  const { data, info } = await sharp(artSource(`${name}-raw.png`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  const floor = (keep?.bottom ?? 1) * height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const [r, g, b] = [data[p] ?? 0, data[p + 1] ?? 0, data[p + 2] ?? 0];
      // Blended edges go too. Purple noses stay: they are a good deal redder than blue.
      if (r - g > 50 && b - g > 50 && Math.abs(r - b) < Math.max(r, b) * 0.35) {
        data.fill(0, p, p + 4);
        continue;
      }
      if (y >= floor) continue;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  if (figure) {
    const clear = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] === 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = (y * width + x) * 4;
        const [g, b] = [data[p + 1] ?? 0, data[p + 2] ?? 0];
        if (b <= g || clear(x, y)) continue;
        const near = [-FRINGE, -2, 2, FRINGE].some((d) => clear(x + d, y) || clear(x, y + d));
        if (near) data[p + 2] = g;
      }
    }
  } else {
    x0 = Math.round((keep?.left ?? 0) * width);
    y0 = Math.round((keep?.top ?? 0) * height);
    x1 = Math.round((keep?.right ?? 1) * width) - 1;
    y1 = Math.round((keep?.bottom ?? 1) * height) - 1;
  }
  const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  const h = Math.round((box.height * w) / box.width);
  const whole = sharp(data, { raw: { width, height, channels: 4 } });
  const small = await (behind ? whole.flatten({ background: behind }).ensureAlpha() : whole)
    .extract(box)
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .modulate(quieter ? { brightness: 0.85, saturation: 0.75 } : {})
    .raw()
    .toBuffer();
  // A figure is cut hard. The game softens a backdrop's edges as it draws it down.
  for (let p = 3; figure && p < small.length; p += 4) small[p] = (small[p] ?? 0) > 127 ? 255 : 0;
  if (PEOPLE.includes(name)) dropSpecks(small, w, h);
  const { size } = await sharp(small, { raw: { width: w, height: h, channels: 4 } })
    .png({ palette: true, colours: 200, dither: 0 })
    .toFile(resolve(OUT, `${name}.png`));
  console.info(`[art] sprites/scenes/${name}.png ${w}x${h}, ${Math.round(size / 1024)} KB`);
}
