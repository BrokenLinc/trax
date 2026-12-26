import { MODE7_DEFAULTS } from '../mode7Defaults.ts';

/**
 * Hair in the wind and the rear wheel turning, painted straight into the
 * rider's sprite in whole pixels. Everything here is in sprite pixels: the
 * card is 120 of them for 1.82 m.
 */

export interface RiderMotionParams {
  hair: boolean;
  /** Multiplier on how far the hair is thrown about. */
  hairStrength: number;
  /** Multiplier on how fast it moves. */
  hairTempo: number;
  /** New hair drawings per second. Low, like hand-drawn animation. */
  hairFps: number;
  wheel: boolean;
  /** Multiplier on how much the tread stands out. */
  treadContrast: number;
}

/** @see MODE7_DEFAULTS.riderMotion in `src/mode7Defaults.ts` */
export const DEFAULT_RIDER_MOTION: Readonly<RiderMotionParams> = MODE7_DEFAULTS.riderMotion;

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const PX_PER_M = 120 / 1.82;

// --- Wheel -----------------------------------------------------------------

/** The part of the sprite that is tyre, under the number plate. */
export const TYRE = { x0: 27, x1: 39, y0: 84, y1: 119 };
/** Tyre radius, and the row its axle is level with. */
const RADIUS_PX = 21;
const AXLE_Y = TYRE.y1 - RADIUS_PX;
/** Tread blocks repeat this often along the tyre: twelve round the wheel. */
export const TREAD_PITCH_PX = 11;
/**
 * The most the tread may move in one drawn frame. Past half a pitch the eye
 * pairs each block with the wrong neighbour and the wheel seems to run
 * backwards, which true speed reaches at about 10 mph.
 */
const MAX_STEP_PX = TREAD_PITCH_PX * 0.36;
/** Speeds between which the blocks smear into bands, rows/s. About 9 to 25 mph. */
const SMEAR = { from: 1, to: 2.8 };

/** Tread travel for one frame: true at a crawl, easing into the cap. */
export function treadStep(metres: number): number {
  const px = Math.abs(metres) * PX_PER_M;
  return Math.sign(metres) * MAX_STEP_PX * Math.tanh(px / MAX_STEP_PX);
}

/** 0 separate blocks, 1 a blur. */
export function treadSmear(speed: number): number {
  return smoothstep(SMEAR.from, SMEAR.to, Math.abs(speed));
}

/** Height of the tread at a point, 0 groove to 1 block. `along` is distance round the tyre. */
function treadAt(across: number, along: number): number {
  if (across === 0) return 0;
  // Slanted blocks, staggered between the two sides.
  const v = along + Math.abs(across) * 0.6 + (across > 0 ? TREAD_PITCH_PX / 2 : 0);
  return mod(v, TREAD_PITCH_PX) < TREAD_PITCH_PX * 0.32 ? 0 : 1;
}

/** Paint the tread over the tyre. `rolled` is how far the wheel has turned. */
export function paintTread(
  out: Pixels,
  light: Float32Array,
  rolled: number,
  smear: number,
  contrast: number,
): void {
  const mid = (TYRE.x0 + TYRE.x1) / 2;
  const cols = TYRE.x1 - TYRE.x0 + 1;
  for (let y = TYRE.y0; y <= TYRE.y1; y++) {
    // Rows sit on a cylinder seen from behind, so blocks bunch up toward the ground.
    const rise = Math.min(1, Math.max(-1, (AXLE_Y - y - 0.5) / RADIUS_PX));
    const along = Math.asin(rise) * RADIUS_PX;
    for (let x = TYRE.x0; x <= TYRE.x1; x++) {
      const i = (y * out.width + x) * 4;
      if (!out.data[i + 3]) continue;
      const across = x - mid;
      // The back of a tyre rolling forward climbs.
      const sharp = treadAt(across, along - rolled);
      // What is left at speed: the centre groove, a pair of side bands, and a shimmer.
      const band = across === 0 ? 0.15 : Math.abs(across) === 4 ? 0.45 : 0.72;
      const shimmer = treadAt(across, along * 0.35 - rolled) * 0.16;
      const tread = sharp * (1 - smear) + (band + shimmer) * smear;
      const lit = light[(y - TYRE.y0) * cols + x - TYRE.x0] ?? 0;
      const level = lit + (tread - 0.45) * contrast * (16 + lit * 0.32);
      out.data[i] = level + 1;
      out.data[i + 1] = level - 1;
      out.data[i + 2] = level + 5;
    }
  }
}

/** The tyre's painted light with its painted-on texture averaged away. */
export function tyreLight(src: Pixels): Float32Array<ArrayBuffer> {
  const cols = TYRE.x1 - TYRE.x0 + 1;
  const rows = TYRE.y1 - TYRE.y0 + 1;
  const light = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0;
      let n = 0;
      for (let y = Math.max(0, r - 3); y <= Math.min(rows - 1, r + 3); y++) {
        for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) {
          const i = ((TYRE.y0 + y) * src.width + TYRE.x0 + x) * 4;
          if (!src.data[i + 3]) continue;
          sum += ((src.data[i] ?? 0) + (src.data[i + 1] ?? 0) + (src.data[i + 2] ?? 0)) / 3;
          n++;
        }
      }
      light[r * cols + c] = n ? sum / n : 0;
    }
  }
  return light;
}

// --- Hair ------------------------------------------------------------------

/** Hair is pinned at the head and free by the tips, this many columns out. */
const ROOT_X = 35;
const FREE_PX = 11;
/** Everywhere the hair can blow to. */
export const HAIR_REACH = { x0: 24, x1: 62, y0: 0, y1: 28 };
/** Speed of a full gale, rows/s. About 90 mph. */
const GALE_SPEED = 10;

/** What the wind is doing to the hair. Phases run on, so a change of speed never jumps. */
export interface HairWind {
  /** 0 still air, 1 a gale. */
  wind: number;
  gust: number;
  wave: number;
  flutter: number;
}

/** Where a point of the hair has blown to, in pixels from where it was painted. */
export function hairShift(
  x: number,
  y: number,
  w: HairWind,
  strength: number,
): { dx: number; dy: number } {
  const free = Math.min(1.35, Math.max(0, (x - ROOT_X) / FREE_PX)) ** 1.3;
  if (free === 0) return { dx: 0, dy: 0 };
  const out = x - ROOT_X;
  const push = Math.min(1.2, w.wind * w.gust);
  // Falls against the neck in still air, streams up and out in a gale.
  const stretch = mix(-2.6, 3.4, push);
  const hang = mix(3, -2.2, push);
  const swing = mix(0.6, 2.6, push) * Math.sin(w.wave - out * 0.26 + y * 0.12);
  const whip = 1.3 * push * Math.sin(w.flutter - out * 0.42 + y * 0.2);
  const pull = push * 1.2 * Math.sin(w.flutter * 0.62 + y * 0.3);
  return {
    dx: (stretch + pull) * free * strength,
    dy: (hang + swing + whip) * free * strength,
  };
}

const REACH_COLS = HAIR_REACH.x1 - HAIR_REACH.x0 + 1;
const REACH_ROWS = HAIR_REACH.y1 - HAIR_REACH.y0 + 1;
/** Source pixel for each spot in reach, −1 for none. Reused every frame. */
const bent = new Int32Array(REACH_COLS * REACH_ROWS);
const attached = new Uint8Array(REACH_COLS * REACH_ROWS);

/**
 * Lay the hair over `out`, bent by the wind. No wind lays it down as painted.
 * Bending whole pixels tears the thinnest strands, so anything no longer
 * joined to the head is left out rather than drawn as floating specks.
 */
export function paintHair(out: Pixels, hair: Pixels, w: HairWind | null, strength: number): void {
  const { x0, y0 } = HAIR_REACH;
  bent.fill(-1);
  attached.fill(0);
  const open: number[] = [];
  for (let r = 0; r < REACH_ROWS; r++) {
    for (let c = 0; c < REACH_COLS; c++) {
      const x = x0 + c;
      const y = y0 + r;
      if (x >= out.width) continue;
      const { dx, dy } = w ? hairShift(x, y, w, strength) : { dx: 0, dy: 0 };
      const sx = Math.round(x - dx);
      const sy = Math.round(y - dy);
      if (sx < 0 || sy < 0 || sx >= hair.width || sy >= hair.height) continue;
      const from = (sy * hair.width + sx) * 4;
      if (!hair.data[from + 3]) continue;
      const k = r * REACH_COLS + c;
      bent[k] = from;
      if (!w || x <= ROOT_X) {
        attached[k] = 1;
        open.push(k);
      }
    }
  }
  for (let k = open.pop(); k !== undefined; k = open.pop()) {
    const c = k % REACH_COLS;
    const r = (k - c) / REACH_COLS;
    const from = bent[k] ?? 0;
    const to = ((y0 + r) * out.width + x0 + c) * 4;
    for (let ch = 0; ch < 4; ch++) out.data[to + ch] = hair.data[from + ch] ?? 0;
    for (let nr = Math.max(0, r - 1); nr <= Math.min(REACH_ROWS - 1, r + 1); nr++) {
      for (let nc = Math.max(0, c - 1); nc <= Math.min(REACH_COLS - 1, c + 1); nc++) {
        const n = nr * REACH_COLS + nc;
        if (attached[n] || (bent[n] ?? -1) < 0) continue;
        attached[n] = 1;
        open.push(n);
      }
    }
  }
}

// --- Clock -----------------------------------------------------------------

/** Advances both, and says when the sprite needs drawing again. */
export class RiderMotion {
  readonly params: RiderMotionParams = { ...DEFAULT_RIDER_MOTION };
  readonly hair: HairWind = { wind: 0, gust: 1, wave: 0, flutter: 0 };
  rolled = 0;
  smear = 0;
  private time = 0;
  private sinceHair = Infinity;

  /** `speed` in rows/s. True when something moved enough to redraw. */
  step(dt: number, speed: number, rowSpacing: number): boolean {
    if (dt <= 0) return false;
    const { hair, hairTempo, hairFps, wheel } = this.params;
    let changed = false;
    if (wheel && speed !== 0) {
      this.rolled = mod(this.rolled + treadStep(speed * rowSpacing * dt), TREAD_PITCH_PX * 100);
      this.smear = treadSmear(speed);
      changed = true;
    }
    if (hair) {
      this.time += dt * hairTempo;
      const wind = Math.min(1, Math.abs(speed) / GALE_SPEED) ** 0.8;
      // Hair takes a moment to answer, so braking hard doesn't drop it at once.
      this.hair.wind += (wind - this.hair.wind) * (1 - Math.exp(-dt * 4));
      this.hair.gust = gustAt(this.time);
      const turns = (from: number, to: number): number =>
        2 * Math.PI * mix(from, to, this.hair.wind) * this.hair.gust * hairTempo * dt;
      this.hair.wave += turns(0.4, 2.2);
      this.hair.flutter += turns(0.7, 3.6);
      this.sinceHair += dt;
      // The small slack keeps 60 Hz steps from slipping a frame on rounding.
      if (this.sinceHair >= 1 / Math.max(1, hairFps) - 1e-6) {
        this.sinceHair = 0;
        changed = true;
      }
    }
    return changed;
  }
}

/** Wind strength wandering around 1, about 0.65 to 1.35. Never the same loop twice. */
export function gustAt(time: number): number {
  return (
    1 +
    0.17 * Math.sin(time * 1.31) +
    0.11 * Math.sin(time * 2.93 + 1.7) +
    0.07 * Math.sin(time * 5.17 + 0.6)
  );
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
