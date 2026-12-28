import {
  BUILDING_SHAPES,
  FACADES,
  isAbandoned,
  type BuildingDesign,
  type Opening,
} from '../world/buildings.ts';
import { PLACE_PX_PER_M as PX } from '../world/decor.ts';
import type { PlaceStyle, Rgb, RoofKind } from '../world/places.ts';
import { GLYPH_H, drawText, textWidth } from './pixelFont.ts';
import { hash, noise } from './pixelNoise.ts';

/**
 * Paints a building's walls, roof and signs. Pure pixels, no Three.js, so
 * every place can mix its own material, colours and wear without a sprite
 * for each combination.
 *
 * Walls come with a glow twin: black except where light comes from at night.
 * The renderer uses it as an emissive map and fades it in with the day cycle.
 */

const px = (m: number): number => Math.round(m * PX);

const BARE_WOOD: Rgb = [122, 108, 90];
const GLASS: Rgb = [50, 64, 76];
const DARKNESS: Rgb = [30, 25, 24];
const RUST: Rgb = [126, 70, 40];
const CONCRETE: Rgb = [112, 110, 104];
const FOUNDATION: Rgb = [62, 58, 54];
const PLYWOOD: Rgb = [156, 126, 86];
const VINES: readonly Rgb[] = [
  [58, 78, 42],
  [80, 98, 50],
  [104, 104, 56],
];
const BLACK: Rgb = [0, 0, 0];
const BULB: Rgb = [214, 204, 160];
/** Lamplight through old glass: warm, brightest low in the pane. */
const WINDOW_GLOW: Rgb = [255, 178, 96];
const CURTAIN_GLOW: Rgb = [170, 92, 52];
const BULB_GLOW: Rgb = [255, 236, 180];
const NEON: readonly Rgb[] = [
  [255, 84, 60],
  [90, 220, 200],
  [255, 170, 60],
];

export class PixelSheet {
  readonly data: Uint8Array;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8Array(width * height * 4);
  }

  /** Top-left origin. Colours land on the same 5-bit steps as the painted sprites. */
  set(x: number, y: number, rgb: Rgb, k = 1): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    // Rows are stored bottom up, the way the renderer reads raw textures.
    const i = ((this.height - 1 - y) * this.width + x) * 4;
    this.data[i] = step5(rgb[0] * k);
    this.data[i + 1] = step5(rgb[1] * k);
    this.data[i + 2] = step5(rgb[2] * k);
    this.data[i + 3] = 255;
  }

  alpha(x: number, y: number): number {
    return this.data[((this.height - 1 - y) * this.width + x) * 4 + 3] ?? 0;
  }

  rect(x0: number, y0: number, w: number, h: number, rgb: Rgb, k = 1): void {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, rgb, k);
  }
}

function step5(v: number): number {
  const c = Math.min(255, Math.max(0, v));
  return Math.round((Math.round((c / 255) * 31) * 255) / 31);
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

interface WallTexel {
  /** Light and shade of the material's own relief. */
  relief: number;
  /** What shows where the paint has gone. */
  bare: Rgb;
  /** How readily paint leaves this spot; 0 is average. */
  loose: number;
}

/** The material alone, before paint. `x`, `y` in pixels from the wall's top left. */
function material(kind: PlaceStyle['wall'], x: number, y: number, salt: number): WallTexel {
  if (kind === 'boards') {
    const board = Math.floor(x / 9);
    const edge = x % 9;
    const tone = 0.88 + hash(board, 0, salt) * 0.2;
    const grain = hash(x, y >> 3, salt + 1) < 0.16 ? 0.88 : 1;
    const bare = mix(BARE_WOOD, [96, 90, 84], hash(board, 1, salt));
    if (edge === 0) return { relief: 0.42, bare, loose: 0.2 };
    return { relief: tone * grain * (edge === 1 ? 1.08 : 1), bare, loose: edge === 8 ? 0.12 : 0 };
  }
  if (kind === 'clapboard') {
    const lap = Math.floor(y / 6);
    const edge = y % 6;
    const joint = (x + Math.floor(hash(lap, 2, salt) * 90)) % 90 === 0;
    const tone = 0.95 + hash(lap, 3, salt) * 0.08;
    const relief = joint ? 0.6 : edge === 5 ? 0.58 : edge === 0 ? 1.12 : tone;
    return { relief, bare: BARE_WOOD, loose: edge >= 4 ? 0.14 : 0 };
  }
  if (kind === 'tin') {
    const rib = [1.1, 1.04, 0.94, 0.84, 0.92, 1.02][x % 6] ?? 1;
    const seam = y % 45 === 0 || x % 60 === 0;
    const nail = y % 45 === 3 && x % 12 === 2;
    return { relief: seam || nail ? 0.62 : rib, bare: RUST, loose: y % 45 < 7 ? 0.14 : -0.04 };
  }
  if (kind === 'block') {
    const course = Math.floor(y / 7);
    const along = x + (course % 2) * 7;
    const mortar = y % 7 === 6 || along % 14 === 13;
    const tone = 0.93 + hash(Math.floor(along / 14), course, salt) * 0.12;
    return { relief: mortar ? 0.76 : tone, bare: CONCRETE, loose: -0.08 };
  }
  const row = Math.floor(y / 7);
  const along = x + (row % 2) * 4;
  const slip = hash(Math.floor(along / 8), row, salt + 4);
  const relief =
    y % 7 === 6 || along % 8 === 0 ? 0.6 : 0.86 + slip * 0.24 + (y % 7 === 0 ? 0.06 : 0);
  return { relief, bare: mix(BARE_WOOD, [98, 92, 88], slip), loose: (slip - 0.5) * 0.3 };
}

/**
 * Paint over the material, then age it. Paint lifts in patches, most near
 * the wet ground and just under the eaves, and leaves a shadow at its lip.
 */
function paintWall(
  sheet: PixelSheet,
  style: PlaceStyle,
  wallTop: number,
  inside: (x: number, y: number) => boolean,
  salt: number,
): void {
  const { width, height } = sheet;
  // Wear is worked out on 2×2 blocks: chunkier to look at, and a quarter of the work.
  const cols = Math.ceil(width / 2) + 1;
  const rows = Math.ceil(height / 2) + 1;
  const lost = new Float32Array(cols * rows);
  const grime = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    const up = (height - j * 2) / PX;
    const down = (j * 2 - wallTop) / PX;
    const damp = Math.max(0, 1 - up / 0.9) * 0.3 + Math.max(0, 1 - Math.abs(down) / 0.4) * 0.12;
    for (let i = 0; i < cols; i++) {
      const patch =
        noise(i / 9, j / 6, salt) * 0.55 +
        noise(i / 2.6, j / 2.2, salt + 1) * 0.3 +
        hash(i, j, salt + 2) * 0.15;
      lost[j * cols + i] = patch + damp;
      grime[j * cols + i] = noise(i / 1.6, j / 16, salt + 3) * 0.7 + damp;
    }
  }
  // Tuned so 0.5 bares about a quarter of the wall.
  const holds = 0.92 - style.wear * 0.5;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!inside(x, y)) continue;
      const m = material(style.wall, x, y, salt);
      const at = (y >> 1) * cols + (x >> 1);
      const gone = (lost[at] ?? 0) + m.loose - holds;
      const above = (lost[Math.max(0, at - cols)] ?? 0) + m.loose - holds;
      const stain = 1 - Math.max(0, (grime[at] ?? 0) - 0.42) * 0.55 * (0.4 + style.wear);
      const speck = 0.97 + hash(x, y, salt + 5) * 0.06;
      if (gone > 0) {
        const lip = above <= 0 && y % 2 === 0 ? 0.72 : 1;
        sheet.set(x, y, m.bare, m.relief * stain * speck * lip);
      } else {
        // Old paint chalks: it pales toward where it is about to go.
        const chalk = Math.max(0, 1 + gone / 0.12) * 0.22;
        sheet.set(x, y, mix(style.wallColor, [206, 200, 186], chalk), m.relief * stain * speck);
      }
    }
  }
}

/** A sheet of something else nailed over a hole. */
function patch(sheet: PixelSheet, x0: number, y0: number, w: number, h: number, salt: number) {
  const tin = hash(salt, 0, 71) < 0.5;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || y < 0 || x >= sheet.width || y >= sheet.height || !sheet.alpha(x, y)) continue;
      const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
      const nail = (x - x0 === 2 || x0 + w - 3 === x) && (y - y0) % 8 === 2;
      const base = tin && hash(x >> 2, y >> 2, salt) > 0.7 ? RUST : tin ? CONCRETE : PLYWOOD;
      const rib = tin ? [1.1, 1, 0.88, 0.98][x % 4] : 0.94 + hash(x >> 3, y, salt) * 0.1;
      sheet.set(x, y, base, nail || edge ? 0.6 : rib);
    }
  }
}

/** Old boards nailed across an opening, each a little askew. */
function planksOver(
  c: PixelSheet,
  glow: PixelSheet,
  x0: number,
  y0: number,
  w: number,
  h: number,
  salt: number,
  count = 3,
  lean = 6,
): void {
  for (let i = 0; i < count; i++) {
    const py = y0 + Math.round(((i + 0.3) * h) / count) - 2;
    const tilt = (hash(salt, i, 21) - 0.5) * lean;
    for (let x = x0 - 3; x < x0 + w + 3; x++) {
      const y = py + Math.round(((x - x0) / w) * tilt);
      for (let t = 0; t < 6; t++) {
        const nail = t === 2 && (x === x0 - 1 || x === x0 + w);
        c.set(x, y + t, BARE_WOOD, nail ? 0.4 : t === 5 ? 0.6 : 0.9 + hash(x >> 3, i, salt) * 0.2);
        glow.set(x, y + t, BLACK);
      }
    }
  }
}

/** A frame with the glass gone but for a few shards at its edges. */
function brokenWindow(
  c: PixelSheet,
  x0: number,
  y0: number,
  w: number,
  h: number,
  style: PlaceStyle,
  salt: number,
): void {
  c.rect(x0 - 2, y0 - 2, w + 4, h + 4, style.trimColor, 0.8);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const left = Math.min(x - x0, x0 + w - 1 - x);
      const up = Math.min(y - y0, y0 + h - 1 - y);
      const jag = 1 + hash((x + y) >> 2, 0, salt) * 7;
      if (Math.min(left, up) < jag - 3) c.set(x, y, GLASS, 1.15);
      else c.set(x, y, DARKNESS, 0.7);
    }
  }
}

/** Boards that have dropped off, with only dark behind them. */
function missingBoards(c: PixelSheet, wallTop: number, salt: number): void {
  const wall = c.height - wallTop;
  for (let i = 0; i < 5; i++) {
    const x0 = Math.floor(hash(i, 0, salt + 60) * (c.width / 9 - 1)) * 9 + 1;
    const long = Math.round(wall * (0.15 + hash(i, 1, salt + 60) * 0.4));
    const y0 = wallTop + Math.round(hash(i, 2, salt + 60) * (wall - long));
    for (let x = x0; x < x0 + 8; x++) {
      const ragged = Math.round(hash(x >> 1, i, salt + 61) * 5);
      for (let y = y0 + ragged; y < y0 + long - ragged; y++) {
        if (c.alpha(x, y)) c.set(x, y, DARKNESS, x === x0 ? 0.45 : 0.75);
      }
    }
  }
}

/** Green coming up the walls from the ground, highest in a few places. */
function overgrow(c: PixelSheet, wallM: number, salt: number): void {
  for (let x = 0; x < c.width; x++) {
    const swell = Math.max(0, noise(x / 22, 0, salt + 70) - 0.4) / 0.6;
    const top = px(0.12 + swell * wallM * 0.85) + hash(x >> 1, 0, salt + 71) * 7;
    for (let up = 0; up < top; up++) {
      const y = c.height - 1 - up;
      const thin = 0.25 + (up / top) * 0.6;
      if (!c.alpha(x, y) || hash(x >> 1, y >> 1, salt + 72) < thin) continue;
      const leaf = VINES[Math.floor(hash(x >> 1, y >> 1, salt + 73) * VINES.length)];
      if (leaf) c.set(x, y, leaf, 0.75 + hash(x, y, salt + 74) * 0.35);
    }
  }
}

function windowAt(
  c: PixelSheet,
  glow: PixelSheet,
  x0: number,
  y0: number,
  w: number,
  h: number,
  style: PlaceStyle,
  salt: number,
  boarded: boolean,
): void {
  c.rect(x0 - 2, y0 - 2, w + 4, h + 4, style.trimColor);
  c.rect(x0 - 3, y0 + h + 2, w + 6, 2, style.trimColor, 0.78);
  // A curtain hangs over one side; light leaks dimmer through it.
  const curtainW = Math.floor(w * (0.2 + hash(salt, 0, 12) * 0.2));
  const curtainLeft = hash(salt, 1, 12) < 0.5;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const inCurtain = curtainLeft ? x - x0 < curtainW : x0 + w - 1 - x < curtainW;
      const shine = (x - x0 + (y - y0)) % 15 < 2 ? 1.35 : 1;
      if (inCurtain) c.set(x, y, [122, 84, 70], x % 3 ? 0.8 : 0.62);
      else c.set(x, y, GLASS, shine * (0.85 + ((y - y0) / h) * 0.25));
      const low = 0.78 + 0.22 * ((y - y0) / Math.max(1, h - 1));
      glow.set(x, y, inCurtain ? CURTAIN_GLOW : WINDOW_GLOW, low);
    }
  }
  const panes = Math.max(2, Math.round(w / 18));
  for (let i = 1; i < panes; i++) {
    const mx = x0 + Math.round((w * i) / panes) - 1;
    c.rect(mx, y0, 2, h, style.trimColor);
    glow.rect(mx, y0, 2, h, BLACK);
  }
  const my = y0 + Math.floor(h * 0.45);
  c.rect(x0, my, w, 2, style.trimColor);
  glow.rect(x0, my, w, 2, BLACK);
  if (!boarded) return;
  planksOver(c, glow, x0, y0, w, h, salt);
}

/** A lit word in the glass, only for windows wide enough to take it. */
function neon(c: PixelSheet, glow: PixelSheet, x0: number, y0: number, w: number, salt: number) {
  const text = 'OPEN';
  const color = NEON[Math.floor(hash(salt, 3, 31) * NEON.length)] ?? NEON[0];
  if (!color || textWidth(text) + 6 > w) return;
  const left = x0 + Math.floor((w - textWidth(text)) / 2);
  c.rect(left - 3, y0 - 2, textWidth(text) + 6, GLYPH_H + 4, DARKNESS);
  glow.rect(left - 3, y0 - 2, textWidth(text) + 6, GLYPH_H + 4, BLACK);
  drawText(text, left, y0, 1, (x, y) => {
    c.set(x, y, color, 0.8);
    glow.set(x, y, color);
  });
}

/** Roll-up door: ribbed panels, stained, some left part open on a dark workshop. */
function bayAt(
  c: PixelSheet,
  glow: PixelSheet,
  x0: number,
  y0: number,
  w: number,
  h: number,
  style: PlaceStyle,
  salt: number,
): void {
  c.rect(x0 - 3, y0 - 3, w + 6, h + 3, style.trimColor, 0.9);
  const open = hash(salt, 4, 41) < 0.55 ? 0.35 + hash(salt, 5, 41) * 0.45 : 0;
  const doorH = Math.round(h * (1 - open));
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const v = y - y0;
      if (v < doorH) {
        const lip = v % 11;
        const relief = lip === 10 ? 0.6 : lip === 0 ? 1.1 : 1;
        const worn = noise(x / 11, y / 7, salt) * 0.7 + hash(x >> 1, y >> 1, salt) * 0.3;
        const base = worn > 0.94 - style.wear * 0.42 ? RUST : mix(style.doorColor, CONCRETE, 0.25);
        c.set(x, y, base, relief * (v > doorH - 3 ? 0.65 : 1));
      } else {
        // Shelves and shapes at the back, just lighter than the dark.
        const shelf = (y - y0) % 17 === 3;
        const thing = hash((x - x0) >> 3, Math.floor((y - y0) / 17), salt) > 0.45;
        const lit = shelf ? 1.7 : thing && (y - y0) % 17 > 9 ? 1.5 : 1;
        c.set(x, y, DARKNESS, lit);
        glow.set(x, y, WINDOW_GLOW, (0.32 + 0.2 * ((y - y0) / h)) * (lit > 1 ? 0.55 : 1));
      }
    }
  }
}

const PRODUCE: readonly Rgb[] = [
  [178, 50, 40],
  [214, 140, 48],
  [214, 190, 74],
  [98, 142, 62],
  [128, 66, 92],
];

/** Open hatch with a counter heaped with bins, each its own colour. */
function counterAt(
  c: PixelSheet,
  glow: PixelSheet,
  x0: number,
  y0: number,
  w: number,
  h: number,
  style: PlaceStyle,
  salt: number,
): void {
  c.rect(x0 - 3, y0 - 3, w + 6, h + 6, style.trimColor);
  const bin = 17;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const v = y - y0;
      const shelf = v > h * 0.5 ? 1 : 0;
      const top = shelf ? h * 0.66 : h * 0.2;
      const i = Math.floor((x - x0) / bin);
      const u = (x - x0) % bin;
      const heap = top + Math.abs(u - bin / 2) * 0.35 + hash(x >> 1, shelf, salt) * 2;
      const crop = PRODUCE[Math.floor(hash(i, shelf, salt + 7) * PRODUCE.length)] ?? DARKNESS;
      const base = shelf ? h - 5 : h * 0.5 - 4;
      let rgb = DARKNESS;
      let k = 1;
      if (u === 0 && v > top) [rgb, k] = [BARE_WOOD, 0.6];
      else if (v > base) [rgb, k] = [BARE_WOOD, v - base < 1 ? 1.15 : 0.85];
      else if (v > heap) [rgb, k] = [crop, 0.72 + hash(x >> 1, y >> 1, salt) * 0.45];
      c.set(x, y, rgb, k);
      // Lamplight shows the fruit in its own colours, against a dim warm back wall.
      if (v > heap || u === 0) glow.set(x, y, mix(rgb, WINDOW_GLOW, 0.12), k * 0.95);
      else glow.set(x, y, WINDOW_GLOW, 0.3);
    }
  }
  c.rect(x0 - 5, y0 + h, w + 10, 4, BARE_WOOD, 1.1);
}

/** Bare bulb on a bent bracket, centred on (cx, cy). */
function stoopLamp(c: PixelSheet, glow: PixelSheet, cx: number, cy: number, trim: Rgb): void {
  c.rect(cx - 3, cy - 7, 6, 2, trim, 0.7);
  c.rect(cx - 1, cy - 5, 2, 3, trim, 0.7);
  c.rect(cx - 2, cy - 2, 5, 5, BULB);
  glow.rect(cx - 2, cy - 2, 5, 5, BULB_GLOW);
}

/** A painted board. `text` lines are centred; letters flake like the walls do. */
function signBoard(
  c: PixelSheet,
  glow: PixelSheet,
  cx: number,
  top: number,
  lines: readonly { text: string; scale: number }[],
  style: PlaceStyle,
  salt: number,
  lit: number,
): void {
  const pad = 5;
  const gap = 4;
  const w = Math.max(...lines.map((l) => textWidth(l.text, l.scale))) + pad * 2 + 4;
  const h = lines.reduce((sum, l) => sum + GLYPH_H * l.scale + gap, -gap) + pad * 2 + 2;
  const x0 = Math.round(cx - w / 2);
  const flaked = (x: number, y: number): boolean =>
    noise(x / 5, y / 4, salt) * 0.6 + hash(x >> 1, y >> 1, salt) * 0.4 > 1.02 - style.wear * 0.34;
  for (let y = top; y < top + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const edge = x < x0 + 2 || y < top + 2 || x >= x0 + w - 2 || y >= top + h - 2;
      const plank = (y - top) % 12 === 11 ? 0.8 : 1;
      if (flaked(x, y)) c.set(x, y, BARE_WOOD, plank);
      else if (edge) c.set(x, y, style.letterColor, 0.85);
      else c.set(x, y, style.signColor, plank);
      // A lamp above the board: brightest along its top.
      const fall = lit * (1 - ((y - top) / h) * 0.6);
      glow.set(x, y, mix(style.signColor, WINDOW_GLOW, 0.35), edge ? 0 : fall * 0.6);
    }
  }
  let y = top + pad + 1;
  for (const l of lines) {
    drawText(l.text, Math.round(cx - textWidth(l.text, l.scale) / 2), y, l.scale, (tx, ty) => {
      const gone = hash(tx, ty, salt + 9) < style.wear * 0.12;
      c.set(tx, ty, style.letterColor, gone ? 0.8 : 1);
      glow.set(tx, ty, mix(style.letterColor, WINDOW_GLOW, 0.25), lit * 0.85);
    });
    y += GLYPH_H * l.scale + gap;
  }
}

function blackCopy(c: PixelSheet): PixelSheet {
  const g = new PixelSheet(c.width, c.height);
  for (let i = 3; i < c.data.length; i += 4) g.data[i] = c.data[i] ?? 0;
  return g;
}

function foundation(c: PixelSheet, salt: number): void {
  for (let x = 0; x < c.width; x++) {
    for (let t = 1; t <= 4; t++) {
      c.set(x, c.height - t, FOUNDATION, 0.9 + hash(x >> 1, 0, salt) * 0.2);
    }
  }
}

export interface PaintedWall {
  color: PixelSheet;
  glow: PixelSheet;
}

/** Road-facing wall. Its bottom row is foundation; the renderer clamps it down to the ground. */
export function paintFront(design: BuildingDesign, style: PlaceStyle): PaintedWall {
  const shape = BUILDING_SHAPES[design];
  const f = FACADES[design];
  const [w, h] = [px(shape.lengthM), px(shape.wallM)];
  const c = new PixelSheet(w, h);
  const salt = style.salt;
  paintWall(c, style, 0, () => true, salt);
  for (let i = 0; i < style.patches; i++) {
    const pw = 14 + Math.floor(hash(i, 0, salt + 20) * 22);
    const ph = 10 + Math.floor(hash(i, 1, salt + 20) * 20);
    const x = Math.floor(hash(i, 2, salt + 20) * (w - pw));
    patch(c, x, Math.floor(hash(i, 3, salt + 20) * (h - ph)), pw, ph, salt + i);
  }
  const abandoned = isAbandoned(design);
  if (abandoned) missingBoards(c, 0, salt);
  // Corner boards and a fascia under the eave.
  c.rect(0, 0, w, 4, style.trimColor);
  c.rect(0, 0, 4, h, style.trimColor, 0.95);
  c.rect(w - 4, 0, 4, h, style.trimColor, 0.9);
  const glow = blackCopy(c);
  foundation(c, salt);
  f.openings.forEach((o: Opening, i) => {
    const [ow, oh] = [px(o.widthM), px(o.heightM)];
    const x = px(o.alongM);
    const y = h - px(o.upM) - oh;
    if (o.kind === 'bay') bayAt(c, glow, x, y, ow, oh, style, salt + i * 13);
    else if (o.kind === 'counter') counterAt(c, glow, x, y, ow, oh, style, salt + i * 13);
    else if (abandoned) {
      brokenWindow(c, x, y, ow, oh, style, salt + i * 13);
      if (style.boarded.includes(i)) planksOver(c, glow, x, y, ow, oh, salt + i * 13);
    } else {
      const boarded = style.boarded.includes(i);
      windowAt(c, glow, x, y, ow, oh, style, salt + i * 13, boarded);
      if (!boarded && i === 0 && design !== 'shack') neon(c, glow, x, y + 4, ow, salt);
    }
  });
  const [dx, dw, dh] = [px(f.doorAlongM), px(f.doorWidthM), px(f.doorHeightM)];
  const top = h - dh;
  c.rect(dx - 3, top - 3, dw + 6, dh + 3, style.trimColor);
  for (let y = top; y < h; y++) {
    for (let x = dx; x < dx + dw; x++) {
      const [u, v] = [x - dx, y - top];
      const panel = u > 4 && u < dw - 5 && ((v > 34 && v < 60) || v > 40);
      const rim = panel && (u === 5 || v === 35);
      const worn = noise(x / 5, y / 6, salt + 30) + hash(x >> 1, y >> 1, salt) * 0.3;
      const bare = worn > 1.25 - style.wear * 0.45;
      c.set(x, y, bare ? BARE_WOOD : style.doorColor, rim ? 0.65 : panel ? 0.9 : 1);
    }
  }
  if (abandoned) {
    planksOver(c, glow, dx, top + 6, dw, dh - 14, salt + 90, 4, 16);
    overgrow(c, shape.wallM, salt);
    return { color: c, glow };
  }
  // A pane in the upper half, lit like the windows.
  c.rect(dx + 6, top + 7, dw - 12, 22, GLASS);
  glow.rect(dx + 6, top + 7, dw - 12, 22, CURTAIN_GLOW);
  c.rect(dx + dw - 7, top + 37, 3, 3, [190, 168, 112]);
  stoopLamp(c, glow, px(f.lampAlongM), h - px(f.lampUpM), style.trimColor);
  return { color: c, glow };
}

/** Gable end, the wall that faces the rider. Transparent outside the pentagon. */
export function paintSide(design: BuildingDesign, style: PlaceStyle): PaintedWall {
  const shape = BUILDING_SHAPES[design];
  const [w, wall, rise] = [px(shape.depthM), px(shape.wallM), px(shape.ridgeM)];
  const h = wall + rise;
  const c = new PixelSheet(w, h);
  const salt = style.salt + 101;
  const mid = (w - 1) / 2;
  const half = (y: number): number => (y < rise ? (y / rise) * mid + 0.5 : mid + 1);
  paintWall(c, style, rise, (x, y) => Math.abs(x - mid) <= half(y), salt);
  for (let i = 0; i < style.patches; i++) {
    const pw = 14 + Math.floor(hash(i, 0, salt + 20) * 26);
    const ph = 10 + Math.floor(hash(i, 1, salt + 20) * 22);
    const x = Math.floor(hash(i, 2, salt + 20) * (w - pw));
    patch(c, x, rise + Math.floor(hash(i, 3, salt + 20) * (wall - ph)), pw, ph, salt + i);
  }
  if (isAbandoned(design)) missingBoards(c, rise, salt);
  // Rake boards up both slopes, corner boards below them.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (c.alpha(x, y) && Math.abs(x - mid) > half(y) - (y < rise ? 6 : 5)) {
        c.set(x, y, style.trimColor, y < rise ? 1 : 0.92);
      }
    }
  }
  const glow = blackCopy(c);
  foundation(c, salt);
  if (isAbandoned(design)) {
    const [x, y] = [Math.round(mid) - 15, rise + 18];
    brokenWindow(c, x, y, 30, 24, style, salt);
    planksOver(c, glow, x, y, 30, 24, salt);
    overgrow(c, shape.wallM, salt);
    return { color: c, glow };
  }
  if (design === 'shack') {
    windowAt(c, glow, Math.round(mid) - 13, rise + 20, 26, 22, style, salt, hash(salt, 8, 1) < 0.3);
    return { color: c, glow };
  }
  // Louvred vent under the peak.
  const vent = Math.round(rise * 0.42);
  for (let y = 0; y < 11; y++)
    c.rect(Math.round(mid) - 6, vent + y, 13, 1, DARKNESS, y % 3 ? 1.2 : 2.6);
  const fit = (text: string): number => (textWidth(text, 2) + 14 <= w - 14 ? 2 : 1);
  const [first, ...rest] = style.name.split(/ (?=[^ ]+$|BAIT & ICE$)/);
  const lines = [first ?? '', rest.join(' ')]
    .filter(Boolean)
    .map((text) => ({ text, scale: fit(text) }));
  signBoard(c, glow, mid + 0.5, rise + 6, lines, style, salt, 0.75);
  return { color: c, glow };
}

/** Roof covering, 2 m square, tiling. */
export function paintRoof(kind: RoofKind, style: PlaceStyle): PixelSheet {
  const n = 2 * PX;
  const c = new PixelSheet(n, n);
  const salt = style.salt + 211;
  // Noise that repeats at the tile's edge, so no seam shows.
  const tiled = (x: number, y: number, size: number, s: number): number => {
    const cells = n / size;
    const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
    const [u, v] = [x / size - i, y / size - j];
    const at = (a: number, b: number): number => hash(a % cells, b % cells, s);
    const near = at(i, j) * (1 - u) + at(i + 1, j) * u;
    return near * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const blotch = tiled(x, y, 16, salt) * 0.55 + tiled(x, y, 4, salt + 1) * 0.45;
      const speck = 0.94 + hash(x, y, salt + 2) * 0.1;
      if (kind === 'tin') {
        const rib = [1.14, 1.08, 1, 0.9, 0.84, 0.88, 0.96, 1.04][x % 8] ?? 1;
        const seam = y % 32 === 0 ? 0.7 : 1;
        const rusty = blotch > 0.82 - style.wear * 0.36;
        c.set(x, y, rusty ? RUST : style.roofColor, rib * seam * speck);
      } else if (kind === 'shingle') {
        const row = y >> 3;
        const along = (x + (row % 2) * 4) % n;
        const tone = 0.84 + hash(along >> 3, row, salt) * 0.3;
        const gap = y % 8 === 7 || along % 8 === 0;
        const moss = blotch > 0.9 - style.wear * 0.25;
        c.set(x, y, moss ? [86, 98, 58] : style.roofColor, (gap ? 0.62 : tone) * speck);
      } else {
        const seam = y % 32 === 31 || (x + (y >> 5) * 32) % 64 === 0;
        const worn = blotch > 0.8 - style.wear * 0.2;
        c.set(x, y, worn ? CONCRETE : style.roofColor, (seam ? 0.65 : worn ? 0.85 : 1) * speck);
      }
    }
  }
  return c;
}

/** How many roof tiles a fallen-in roof is painted across and up, so its holes don't repeat. */
export const HOLED_ROOF_TILES = { across: 4, up: 2 } as const;

/** The same covering, a whole slope of it, rotted through to the rafters in places. */
export function paintHoledRoof(kind: RoofKind, style: PlaceStyle): PixelSheet {
  const tile = paintRoof(kind, style);
  const c = new PixelSheet(tile.width * HOLED_ROOF_TILES.across, tile.height * HOLED_ROOF_TILES.up);
  const salt = style.salt + 401;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const t = ((y % tile.height) * tile.width + (x % tile.width)) * 4;
      const rot = noise(x / 34, y / 24, salt) * 0.8 + noise(x / 7, y / 6, salt + 1) * 0.2;
      const edge = rot - 0.6;
      // Stored bottom up, like every sheet; which way is up makes no odds to a hole.
      const [r = 0, g = 0, b = 0] = tile.data.subarray(t, t + 3);
      const down = c.height - 1 - y;
      if (edge < 0) c.set(x, down, [r, g, b], edge > -0.02 ? 0.6 : 1);
      else if (x % 22 < 4) c.set(x, down, BARE_WOOD, x % 22 === 3 ? 0.4 : 0.62);
      else c.set(x, down, DARKNESS, 0.6);
    }
  }
  return c;
}

/** Stoop and post planks, 1 m square, tiling, worn paler where feet land. */
export function paintSteps(): PixelSheet {
  const c = new PixelSheet(PX, PX);
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const board = y >> 3;
      const tone = 0.88 + hash(board, 3, 13) * 0.22;
      const worn = Math.abs(x - PX / 2) < PX / 4 ? 1.08 : 1;
      const grain = hash(x >> 2, y, 14) < 0.15 ? 0.9 : 1;
      c.set(x, y, BARE_WOOD, y % 8 === 7 ? 0.42 : tone * worn * grain);
    }
  }
  return c;
}

/** Struts under the roof sign, pixels. */
const STRUT_PX = 10;
const SIGN_SCALE = 3;
const SIGN_BOARD_PX = GLYPH_H * SIGN_SCALE + 18;
/** Every roof sign stands this tall. */
export const ROOF_SIGN_H_M = (SIGN_BOARD_PX + STRUT_PX) / PX;

/** Big letters standing on the ridge, ringed with bulbs. Null when the place has none. */
export function paintRoofSign(style: PlaceStyle): PaintedWall | null {
  if (!style.roofSign) return null;
  const [w, h] = [textWidth(style.roofSign, SIGN_SCALE) + 22, SIGN_BOARD_PX];
  const c = new PixelSheet(w, h + STRUT_PX);
  for (const x of [Math.round(w * 0.2), Math.round(w * 0.8)])
    c.rect(x - 2, h, 4, STRUT_PX, RUST, 0.7);
  const salt = style.salt + 307;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const rim = x < 5 || y < 5 || x >= w - 5 || y >= h - 5;
      const worn = noise(x / 6, y / 5, salt) * 0.6 + hash(x >> 1, y >> 1, salt) * 0.4;
      const rusty = worn > 0.98 - style.wear * 0.36;
      c.set(x, y, rusty ? RUST : rim ? style.trimColor : style.signColor, rim ? 0.9 : 1);
    }
  }
  const glow = blackCopy(c);
  drawText(style.roofSign, 11, 9, SIGN_SCALE, (x, y) => {
    c.set(x, y, style.letterColor);
    glow.set(x, y, mix(style.letterColor, [255, 160, 80], 0.45));
  });
  // Bulbs round the rim; the odd one has died.
  const bulb = (x: number, y: number, i: number): void => {
    const dead = hash(i, 0, salt) < 0.1 + style.wear * 0.15;
    c.rect(x, y, 2, 2, BULB, dead ? 0.5 : 1);
    if (!dead) glow.rect(x, y, 2, 2, BULB_GLOW);
  };
  const across = Math.round((w - 6) / 8);
  for (let i = 0; i <= across; i++) {
    const x = 2 + Math.round((i * (w - 6)) / across);
    bulb(x, 2, i);
    bulb(x, h - 4, i + 100);
  }
  for (const [i, y] of [10, 18, 26].entries()) {
    bulb(2, y, i + 200);
    bulb(w - 4, y, i + 300);
  }
  return { color: c, glow };
}
