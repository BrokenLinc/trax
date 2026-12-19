/**
 * Draws the placeholder shack sprites into public/sprites/buildings/. They
 * stand in until painted art goes through `process-art`; swap the PNGs and
 * keep the sizes (16 px per metre) and the transparent gable cutout.
 *
 * Each wall also gets a `-glow` twin: black except where light comes from at
 * night (window panes, the stoop lamp). The renderer uses it as an emissive
 * map and fades it in with the day cycle.
 *
 *   pnpm building-art
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { SHACK_FACADE } from '../src/world/buildings.ts';

const OUT = resolve('public/sprites/buildings');
const PX_PER_M = 16;

type Rgb = readonly [number, number, number];

class Canvas {
  readonly data: Uint8Array;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8Array(width * height * 4);
  }

  set(x: number, y: number, [r, g, b]: Rgb, a = 255): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 4;
    this.data[i] = r;
    this.data[i + 1] = g;
    this.data[i + 2] = b;
    this.data[i + 3] = a;
  }

  rect(x0: number, y0: number, w: number, h: number, color: (x: number, y: number) => Rgb): void {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, color(x, y));
  }

  async save(name: string): Promise<void> {
    posterize(this.data);
    await sharp(Buffer.from(this.data), {
      raw: { width: this.width, height: this.height, channels: 4 },
    })
      .png()
      .toFile(resolve(OUT, name));
    console.info(`wrote sprites/buildings/${name} (${this.width}×${this.height})`);
  }
}

/** Same 5-bit step `process-art` applies, so these sit with the painted sprites. */
function posterize(buf: Uint8Array): void {
  const step = 255 / 31;
  for (let i = 0; i < buf.length; i += 4) {
    if ((buf[i + 3] ?? 0) < 8) continue;
    for (let c = 0; c < 3; c++)
      buf[i + c] = Math.round(Math.round((buf[i + c] ?? 0) / step) * step);
  }
}

function hash(a: number, b: number, salt: number): number {
  let h = (a * 374761393 + b * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function shade([r, g, b]: Rgb, k: number): Rgb {
  const c = (v: number): number => Math.max(0, Math.min(255, Math.round(v * k)));
  return [c(r), c(g), c(b)];
}

const WOOD: Rgb = [118, 104, 86];
const WOOD_GAP: Rgb = [46, 38, 32];
const DOOR: Rgb = [92, 64, 44];
const TRIM: Rgb = [70, 56, 44];
const GLASS: Rgb = [52, 66, 78];
const FOUNDATION: Rgb = [58, 54, 50];
const PLANK_PX = 5;

/** Weathered vertical boards: per-plank tone, grain streaks, dark seams and the odd nail. */
function boards(x: number, y: number): Rgb {
  const plank = Math.floor(x / PLANK_PX);
  if (x % PLANK_PX === 0) return WOOD_GAP;
  const tone = 0.82 + hash(plank, 0, 1) * 0.3;
  const grain = hash(x, Math.floor(y / 3), 2) < 0.18 ? 0.88 : 1;
  const nail = y % 14 === 3 && x % PLANK_PX === 2 ? 0.55 : 1;
  return shade(WOOD, tone * grain * nail);
}

const BLACK: Rgb = [0, 0, 0];
/** Lamplight through old glass: warm, brightest low in the pane. */
const WINDOW_GLOW: Rgb = [255, 178, 96];
const CURTAIN_GLOW: Rgb = [170, 92, 52];
const BULB: Rgb = [214, 204, 160];
const BULB_GLOW: Rgb = [255, 236, 180];

/** A canvas the size of `c`, all black: the glow map's "no light here". */
function glowFor(c: Canvas): Canvas {
  const g = new Canvas(c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const a = c.data[(y * c.width + x) * 4 + 3] ?? 0;
      g.set(x, y, BLACK, a);
    }
  }
  return g;
}

function windowAt(
  c: Canvas,
  glow: Canvas,
  x0: number,
  y0: number,
  w: number,
  h: number,
  salt: number,
): void {
  c.rect(x0 - 1, y0 - 1, w + 2, h + 2, () => TRIM);
  c.rect(x0, y0, w, h, (x, y) =>
    shade(GLASS, 0.85 + 0.3 * ((x - x0 + (y - y0)) % 7 === 0 ? 1 : 0)),
  );
  // A curtain hangs over one side; light leaks dimmer through it.
  const curtainW = Math.floor(w * (0.25 + hash(salt, 0, 12) * 0.15));
  const curtainLeft = hash(salt, 1, 12) < 0.5;
  glow.rect(x0, y0, w, h, (x, y) => {
    const inCurtain = curtainLeft ? x - x0 < curtainW : x0 + w - 1 - x < curtainW;
    const low = 0.78 + 0.22 * ((y - y0) / Math.max(1, h - 1));
    const flicker = 0.92 + hash(x >> 1, y >> 1, salt) * 0.08;
    return shade(inCurtain ? CURTAIN_GLOW : WINDOW_GLOW, low * flicker);
  });
  const mx = x0 + Math.floor(w / 2);
  const my = y0 + Math.floor(h / 2);
  c.rect(mx, y0, 1, h, () => TRIM);
  c.rect(x0, my, w, 1, () => TRIM);
  glow.rect(mx, y0, 1, h, () => BLACK);
  glow.rect(x0, my, w, 1, () => BLACK);
}

/** Bare bulb on a bent bracket, centred on (cx, cy). */
function stoopLamp(c: Canvas, glow: Canvas, cx: number, cy: number): void {
  c.rect(cx - 1, cy - 4, 3, 1, () => TRIM);
  c.rect(cx, cy - 3, 1, 2, () => TRIM);
  c.rect(cx - 1, cy - 1, 3, 3, () => BULB);
  c.set(cx - 1, cy + 1, shade(BULB, 0.8));
  c.set(cx + 1, cy + 1, shade(BULB, 0.8));
  glow.rect(cx - 1, cy - 1, 3, 3, () => BULB_GLOW);
  glow.set(cx, cy, [255, 255, 236]);
}

/** Road-facing wall: 6 m × 2.8 m. The bottom row is foundation; the renderer clamps it down to the ground. */
async function front(): Promise<void> {
  const w = 6 * PX_PER_M;
  const h = Math.round(2.8 * PX_PER_M);
  const c = new Canvas(w, h);
  c.rect(0, 0, w, h, boards);
  c.rect(0, 0, w, 2, () => TRIM);
  const glow = glowFor(c);
  windowAt(c, glow, 16, 12, 14, 11, 21);
  const doorX = Math.round(SHACK_FACADE.doorAlongM * PX_PER_M);
  const doorW = Math.round(SHACK_FACADE.doorWidthM * PX_PER_M);
  const doorH = Math.round(SHACK_FACADE.doorHeightM * PX_PER_M);
  const doorTop = h - doorH;
  c.rect(doorX - 1, doorTop - 1, doorW + 2, doorH + 1, () => TRIM);
  c.rect(doorX, doorTop, doorW, doorH, (x, y) =>
    (x - doorX) % 5 === 0 ? shade(DOOR, 0.6) : shade(DOOR, 0.9 + hash(x, y >> 2, 5) * 0.15),
  );
  c.set(doorX + doorW - 3, doorTop + 18, [180, 160, 110]);
  c.rect(0, h - 2, w, 2, (x) => shade(FOUNDATION, 0.9 + hash(x, 0, 7) * 0.2));
  stoopLamp(
    c,
    glow,
    Math.round(SHACK_FACADE.lampAlongM * PX_PER_M),
    h - Math.round(SHACK_FACADE.lampUpM * PX_PER_M),
  );
  await c.save('shack-front.png');
  await glow.save('shack-front-glow.png');
}

/** Gable end: 5 m wide, 2.8 m to the eave plus a 1.5 m rise. Transparent outside the pentagon. */
async function side(): Promise<void> {
  const w = 5 * PX_PER_M;
  const eave = Math.round(2.8 * PX_PER_M);
  const rise = Math.round(1.5 * PX_PER_M);
  const h = eave + rise;
  const c = new Canvas(w, h);
  const mid = (w - 1) / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fromTop = y;
      if (fromTop < rise) {
        const half = (fromTop / rise) * mid;
        if (Math.abs(x - mid) > half + 0.5) continue;
      }
      c.set(x, y, boards(x, y));
    }
  }
  const glow = glowFor(c);
  windowAt(c, glow, Math.round(mid) - 6, rise + 10, 12, 10, 34);
  c.rect(0, h - 2, w, 2, (x) => shade(FOUNDATION, 0.9 + hash(x, 1, 7) * 0.2));
  await c.save('shack-side.png');
  await glow.save('shack-side-glow.png');
}

/** Corrugated tin, 2 m square, tiling. Ribs run down the slope; rust blooms in patches. */
async function roof(): Promise<void> {
  const n = 2 * PX_PER_M;
  const c = new Canvas(n, n);
  const tin: Rgb = [128, 132, 136];
  const rust: Rgb = [132, 78, 46];
  c.rect(0, 0, n, n, (x, y) => {
    const rib = [1.12, 1.0, 0.86, 0.94][x % 4] ?? 1;
    const blotch = hash(Math.floor(x / 6), Math.floor(y / 5), 9) * 0.6 + hash(x, y, 10) * 0.4;
    const base = blotch > 0.7 ? rust : tin;
    const seam = y % 16 === 0 ? 0.78 : 1;
    return shade(base, rib * seam * (0.92 + hash(x >> 1, y, 11) * 0.12));
  });
  await c.save('shack-roof.png');
}

/** Stoop planks, 1 m square, tiling. Boards run along the road, worn paler where feet land. */
async function steps(): Promise<void> {
  const n = PX_PER_M;
  const c = new Canvas(n, n);
  c.rect(0, 0, n, n, (x, y) => {
    const board = Math.floor(y / 4);
    if (y % 4 === 3) return WOOD_GAP;
    const tone = 0.88 + hash(board, 3, 13) * 0.22;
    const worn = Math.abs(x - n / 2) < n / 4 ? 1.08 : 1;
    const grain = hash(x >> 1, y, 14) < 0.15 ? 0.9 : 1;
    return shade(WOOD, tone * worn * grain);
  });
  await c.save('shack-steps.png');
}

await mkdir(OUT, { recursive: true });
await front();
await side();
await roof();
await steps();
