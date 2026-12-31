/**
 * Cuts the rider and each piece of gear out of their raw renders into
 * same-size layers under public/sprites/rider/, ready to stack.
 *
 * Every gear render is an edit of the plain one, so what differs between the
 * two is the gear. Each layer keeps the pixels of its own render, shading and
 * contact edges included: plain + layer looks like the render it came from.
 *
 *   pnpm rider-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { artSource } from './artSource.ts';

const OUT = resolve('public/sprites/rider');
/** Sprite height in pixels. The licence plate is about 16 wide at this size. */
const HEIGHT = 120;

/** Summed RGB distance that still counts as the flat backdrop. */
const BACKDROP_TOLERANCE = 34;
/** Summed RGB change that counts as gear rather than generation noise. */
const GEAR_CHANGE = 40;
/** Backdrop showing through gaps the outside can't reach, as [y0, y1] fractions of the height. */
const GAP_BANDS: ReadonlyArray<readonly [number, number]> = [
  [0.35, 0.44], // under the arms, behind the handlebar
  [0.55, 0.72], // between the legs and the shocks
  [0.76, 0.83], // around the foot pegs
];
const MIN_GAP_PX = 60;
/** The pale denim is close to the backdrop, so nothing this near the middle is a gap. */
const BODY_HALF_WIDTH = 0.125;

interface Raw {
  data: Uint8Array;
  width: number;
  height: number;
}

async function load(name: string): Promise<Raw> {
  const { data, info } = await sharp(artSource(name))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

function channelDistance(a: Uint8Array, i: number, b: Uint8Array, j: number): number {
  let d = 0;
  for (let c = 0; c < 3; c++) d += Math.abs((a[i + c] ?? 0) - (b[j + c] ?? 0));
  return d;
}

/** 4-connected region of `inside` pixels around `start`, marked in `seen`. */
function flood(
  start: number,
  width: number,
  seen: Uint8Array,
  inside: (p: number) => boolean,
): number[] {
  const region = [start];
  seen[start] = 1;
  for (let k = 0; k < region.length; k++) {
    const p = region[k] ?? 0;
    const x = p % width;
    for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
      if (q < 0 || q >= seen.length || seen[q] || !inside(q)) continue;
      seen[q] = 1;
      region.push(q);
    }
  }
  return region;
}

/** Clear the backdrop, including the gaps the outline closes off. */
function keyBackdrop({ data, width, height }: Raw): void {
  const seen = new Uint8Array(width * height);
  // The backdrop is a slow vertical gradient: compare with the left edge of the same row.
  const isBackdrop = (p: number): boolean =>
    channelDistance(data, p * 4, data, (Math.floor(p / width) * width + 6) * 4) <=
    BACKDROP_TOLERANCE;
  const cleared: number[] = [];
  for (let p = 0; p < seen.length; p++) {
    if (seen[p] || !isBackdrop(p)) continue;
    const region = flood(p, width, seen, isBackdrop);
    const outside = region.some((q) => q % width === 0 || q % width === width - 1);
    const midY = region.reduce((sum, q) => sum + Math.floor(q / width), 0) / region.length / height;
    const midX = region.reduce((sum, q) => sum + (q % width), 0) / region.length / width;
    const gap =
      region.length >= MIN_GAP_PX &&
      Math.abs(midX - 0.5) > BODY_HALF_WIDTH &&
      GAP_BANDS.some(([a, b]) => midY >= a && midY <= b);
    if (outside || gap) for (const q of region) cleared.push(q);
  }
  for (const p of cleared) data[p * 4 + 3] = 0;
}

/** Widest opaque run through the middle of a row. */
function middleSpan({ data, width }: Raw, y: number): [number, number] {
  let left = Math.floor(width / 2);
  let right = left;
  const solid = (x: number): boolean => (data[(y * width + x) * 4 + 3] ?? 0) > 0;
  while (left > 0 && solid(left - 1)) left -= 1;
  while (right < width - 1 && solid(right + 1)) right += 1;
  return [left, right];
}

/** Below the pipes only the tyre stays: the painted ground shadow would stand upright. */
function dropGroundShadow(raw: Raw): [number, number] {
  const { data, width, height } = raw;
  let tyre: [number, number] = [0, width];
  let top = 0;
  for (let y = Math.round(height * 0.8); y < height * 0.92; y++) {
    const span = middleSpan(raw, y);
    if (span[1] - span[0] < tyre[1] - tyre[0]) {
      tyre = span;
      top = y;
    }
  }
  for (let y = top; y < height; y++) {
    const round = Math.min(1, Math.max(0, (y / height - 0.915) / 0.04)) ** 2 * 8;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = (data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0);
      if (x < tyre[0] + round || x > tyre[1] - round || lum > 165) data[i + 3] = 0;
    }
  }
  return tyre;
}

/** Where `gear` really differs from `plain`: the large changed regions, with their holes filled. */
function gearMask(gear: Raw, plain: Raw): Uint8Array {
  const { width, height } = plain;
  const n = width * height;
  const changed = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    changed[p] = channelDistance(gear.data, p * 4, plain.data, p * 4) > GEAR_CHANGE ? 1 : 0;
  }
  const mask = new Uint8Array(n);
  const seen = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (seen[p] || !changed[p]) continue;
    const region = flood(p, width, seen, (q) => changed[q] === 1);
    if (region.length >= 150) for (const q of region) mask[q] = 1;
  }
  const outside = new Uint8Array(n);
  flood(0, width, outside, (q) => mask[q] === 0);
  for (let p = 0; p < n; p++) if (!outside[p]) mask[p] = 1;
  return mask;
}

interface Crop {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Bounds of every render together, kept symmetric about the tyre so the card centres on it. */
function sharedCrop(raws: Raw[], axis: number): Crop {
  let reach = 0;
  let top = Infinity;
  let bottom = 0;
  for (const { data, width, height } of raws) {
    for (let p = 0; p < width * height; p++) {
      if (!data[p * 4 + 3]) continue;
      const y = Math.floor(p / width);
      reach = Math.max(reach, Math.abs((p % width) - axis));
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const half = Math.ceil(reach);
  return {
    left: Math.round(axis) - half,
    top,
    width: 2 * half + 1,
    height: bottom - top + 1,
  };
}

async function shrink(raw: Raw, crop: Crop): Promise<{ data: Buffer; width: number }> {
  const { data, info } = await sharp(raw.data, {
    raw: { width: raw.width, height: raw.height, channels: 4 },
  })
    .extract(crop)
    .resize({ height: HEIGHT, kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const step = 255 / 31;
  for (let i = 0; i < data.length; i += 4) {
    // Hard edges and 5-bit colour, like every other sprite.
    data[i + 3] = (data[i + 3] ?? 0) > 120 ? 255 : 0;
    for (let c = 0; c < 3; c++)
      data[i + c] = Math.round(Math.round((data[i + c] ?? 0) / step) * step);
  }
  return { data, width: info.width };
}

async function save(name: string, data: Buffer, width: number): Promise<void> {
  await sharp(data, { raw: { width, height: HEIGHT, channels: 4 } })
    .png()
    .toFile(resolve(OUT, name));
  console.info(`[art] sprites/rider/${name} ${width}x${HEIGHT}`);
}

/**
 * The hair in the shrunk sprite: [row, first, last] pixel columns, traced by
 * eye because it shares its colours with the hood below it.
 */
const HAIR_SPANS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 31, 33],
  [1, 27, 36],
  [2, 26, 38],
  [3, 26, 38],
  [4, 26, 39],
  [5, 25, 42],
  [6, 25, 40],
  [7, 26, 45],
  [8, 28, 44],
  [9, 28, 44],
  [10, 28, 47],
  [11, 28, 48],
  [12, 29, 49],
  [13, 35, 45],
  [14, 36, 45],
  [15, 41, 45],
  [16, 42, 47],
];
/** Hair up to this column lies on the head. It stays on the rider too, so moving hair never bares it. */
const SCALP_X = 37;
/** Last column of the hood behind the hair, by row. */
const HOOD_BEHIND = new Map([
  [13, 38],
  [14, 40],
  [15, 41],
  [16, 43],
]);
const HOOD_SHADE = [156, 132, 115] as const;

/** Lift the hair off the rider into its own layer, and paint in what was behind it. */
function splitHair(rider: { data: Buffer; width: number }): Buffer {
  const hair = Buffer.alloc(rider.data.length);
  for (const [y, first, last] of HAIR_SPANS) {
    for (let x = first; x <= last; x++) {
      const i = (y * rider.width + x) * 4;
      rider.data.copy(hair, i, i, i + 4);
      const hood = HOOD_BEHIND.get(y);
      if (hood === undefined && x <= SCALP_X) continue;
      rider.data.fill(0, i, i + 4);
      if (hood !== undefined && x <= hood) rider.data.set([...HOOD_SHADE, 255], i);
    }
  }
  return hair;
}

type Side = 'left' | 'right';

const GEAR: ReadonlyArray<{ src: string; dest: string; side?: Side }> = [
  { src: 'rider-backpack-raw.png', dest: 'backpack.png' },
  { src: 'rider-bedroll-raw.png', dest: 'bedroll.png' },
  { src: 'rider-saddlebags-raw.png', dest: 'saddlebag-left.png', side: 'left' },
  { src: 'rider-saddlebags-raw.png', dest: 'saddlebag-right.png', side: 'right' },
];

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const plain = await load('rider-plain-raw.png');
  const gear = await Promise.all(GEAR.map(({ src }) => load(src)));
  const masks = gear.map((g) => gearMask(g, plain));
  let tyre: [number, number] = [0, plain.width];
  for (const raw of [...gear, plain]) {
    keyBackdrop(raw);
    tyre = dropGroundShadow(raw);
  }
  const axis = (tyre[0] + tyre[1]) / 2;
  const crop = sharedCrop([plain, ...gear], axis);

  const base = await shrink(plain, crop);
  const hair = splitHair(base);
  await save('base.png', base.data, base.width);
  await save('hair.png', hair, base.width);

  for (const [k, { dest, side }] of GEAR.entries()) {
    const raw = gear[k];
    const mask = masks[k];
    if (!raw || !mask) continue;
    const layer = await shrink(raw, crop);
    // The mask goes through the same resize, so coverage lands on the same pixels.
    const cover = new Uint8Array(raw.data.length);
    for (let p = 0; p < mask.length; p++) {
      const x = p % raw.width;
      const mine = side === undefined || (side === 'left' ? x < axis : x > axis);
      if (mask[p] && mine) cover.fill(255, p * 4, p * 4 + 4);
    }
    const small = await shrink({ ...raw, data: cover }, crop);
    for (let i = 0; i < layer.data.length; i += 4) {
      if (!small.data[i + 3]) layer.data[i + 3] = 0;
    }
    await save(dest, layer.data, layer.width);
  }
  await dyeBedroll();
}

/** The bedroll with its cup left off, dyed to be the other things that go on the seat. */
async function dyeBedroll(): Promise<void> {
  const { data, info } = await sharp(resolve(OUT, 'bedroll.png'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const dest of ['blanket', 'tool-roll'] as const) {
    const dyed = Buffer.from(data);
    for (let p = 0; p < data.length / 4; p++) {
      const [x, y] = [p % info.width, Math.floor(p / info.width)];
      const at = p * 4;
      if (x >= CUP.x && y >= CUP.y) dyed[at + 3] = 0;
      const [r, g, b] = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
      if (dest === 'tool-roll') {
        dyed.set([r * 0.78, g * 0.55, b * 0.42].map(Math.round), at);
        continue;
      }
      // Only the cloth, which is far lighter than the straps round it.
      const light = (r + g + b) / 3 / 170;
      if (light < 0.62) continue;
      const stripe = y === 53 ? CREAM : x % 6 === 1 ? NAVY : y === 55 ? NAVY : RED;
      dyed.set(
        stripe.map((c) => Math.min(255, Math.round(c * light))),
        at,
      );
    }
    await save(`${dest}.png`, dyed, info.width);
  }
}
/** Its top left corner, in the layer's own pixels. */
const CUP = { x: 45, y: 63 };
const RED = [186, 48, 38] as const;
const CREAM = [226, 204, 164] as const;
const NAVY = [58, 54, 84] as const;

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
