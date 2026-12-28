import { BUILDING_SHAPES, type BuildingInstance } from '../world/buildings.ts';
import { PLACE_PX_PER_M as PX } from '../world/decor.ts';
import type { PlaceStyle, Rgb } from '../world/places.ts';
import { hash, noise } from './pixelNoise.ts';
import { PixelSheet, mix } from './placePaint.ts';

/**
 * A dead sedan: flat panels cut from one painted sheet. Everything here is
 * in the car's own terms, in metres: `c` from the nose back to the tail, `w`
 * across it with the road side positive, `y` up from the ground.
 */

const { lengthM: LENGTH, depthM: WIDTH } = BUILDING_SHAPES.rustedCar;
const HALF = WIDTH / 2;

/** The line along the top of the flanks, nose to tail. */
const HOOD = { c: 1.35, nose: 0.74, cowl: 0.92 };
const TRUNK = { c: 3.6, lid: 0.92, tail: 0.84 };
const FLANK_TOP = 0.92;
const SILL = 0.27;
const BUMPER = { low: 0.34, high: 0.52 };
const CABIN = { front: 1.3, back: 3.7, half: HALF - 0.05 };
const ROOF = { front: 2, back: 3.1, half: HALF - 0.22, y: 1.44 };
const WHEEL = { front: 0.88, back: 3.72, y: 0.32, tyre: 0.32, arch: 0.4, rim: 0.2, drum: 0.13 };
const SEATS = { front: 2.45, back: 3.3, low: 0.8, high: 1.2 };
/** How much of an end card each tyre shows below the bumper. */
const TREAD_M = 0.2;

/** A burnt car has no rubber left, so it sits this much lower, on its rims. */
const ON_RIMS_M = 0.12;
/** The corner with no wheel drops, the one across from it lifts. */
const LEAN = { tip: 0.17, sink: 0.05 };
const MOST_YAW_RAD = 0.11;

const TYRE: Rgb = [38, 36, 36];
const STEEL: Rgb = [136, 132, 126];
const RUST: Rgb = [134, 74, 42];
const DEEP_RUST: Rgb = [88, 46, 32];
const SOOT: Rgb = [40, 36, 36];
const ASH: Rgb = [148, 142, 136];
const DARK: Rgb = [24, 21, 21];
const CRAZED: Rgb = [150, 172, 172];
const SEAT: Rgb = [112, 82, 62];

type Texel = readonly [color: Rgb, light: number] | null;

interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

const cells = (m: number): number => Math.round(m * PX);
const slant = (run: number, rise: number): number => Math.hypot(run, rise);

/** Width and height of each panel's drawing, metres. */
const PANELS = {
  roadFlank: [LENGTH, FLANK_TOP],
  farFlank: [LENGTH, FLANK_TOP],
  cabin: [CABIN.back - CABIN.front, ROOF.y - FLANK_TOP],
  windscreen: [WIDTH, slant(ROOF.front - CABIN.front, ROOF.y - FLANK_TOP)],
  backlight: [WIDTH, slant(CABIN.back - ROOF.back, ROOF.y - FLANK_TOP)],
  hood: [WIDTH, HOOD.c],
  roof: [WIDTH, ROOF.back - ROOF.front],
  trunk: [WIDTH, LENGTH - TRUNK.c],
  nose: [WIDTH, HOOD.nose],
  tail: [WIDTH, TRUNK.tail],
  seats: [CABIN.half * 2, SEATS.high - SEATS.low],
  floor: [0.5, 0.5],
} as const;
type Panel = keyof typeof PANELS;

/** Clear pixels round each panel, for its edge colours to run into. */
const GAP = 2;

/** The panels stacked down one sheet. */
const { regions: REGIONS, height: SHEET_H } = (() => {
  let y = GAP;
  const regions = {} as Record<Panel, Region>;
  for (const [name, [w, h]] of Object.entries(PANELS) as [Panel, readonly [number, number]][]) {
    regions[name] = { x: GAP, y, w: cells(w), h: cells(h) };
    y += cells(h) + GAP * 2;
  }
  return { regions, height: y };
})();
const SHEET_W = cells(LENGTH) + GAP * 2;

export function isBurnt(design: BuildingInstance['design']): boolean {
  return design === 'burntCar';
}

/** Which way it faces, how askew it stands, and which of its wheels is gone. */
export function wreckStance(
  building: Pick<BuildingInstance, 'design'>,
  { salt }: Pick<PlaceStyle, 'salt'>,
): { away: boolean; yaw: number; missing: 'front' | 'back' | null } {
  const away = hash(salt, 0, 401) < 0.5;
  const yaw = (hash(salt, 1, 401) * 2 - 1) * MOST_YAW_RAD;
  // Always the wheel nearest the rider, on the road side, where it can be seen to be gone.
  return { away, yaw, missing: isBurnt(building.design) ? null : away ? 'back' : 'front' };
}

/** Old paint giving way to rust, worst low down; or what a fire leaves. */
function skin(burnt: boolean, style: PlaceStyle, x: number, y: number, damp: number): Texel {
  const { salt } = style;
  const speck = 0.95 + hash(x, y, salt + 1) * 0.1;
  const broad = noise(x / 13, y / 8, salt + 2);
  const fine = noise(x / 3, y / 3, salt + 3);
  if (burnt) {
    const heat = broad * 0.65 + fine * 0.35;
    if (heat > 0.66) return [ASH, speck * 0.9];
    if (heat < 0.4) return [SOOT, speck];
    return [mix(DEEP_RUST, RUST, (heat - 0.4) / 0.26), speck * 0.95];
  }
  const eaten = broad * 0.55 + fine * 0.45 + damp - (0.76 - style.wear * 0.2);
  if (eaten > 0) return [mix(RUST, DEEP_RUST, Math.min(1, eaten * 6) * fine), speck];
  // Paint bubbles and stains just before it goes.
  if (eaten > -0.05) return [mix(style.wallColor, RUST, 0.45), speck * 0.9];
  return [mix(style.wallColor, [190, 184, 172], fine * 0.25), speck];
}

const lit = (texel: Texel, k: number): Texel => texel && [texel[0], texel[1] * k];

function wheel(
  dc: number,
  y: number,
  state: 'tyre' | 'gone' | 'rim',
  salt: number,
): Texel | undefined {
  const r = Math.hypot(dc, y - WHEEL.y);
  if (state === 'gone') {
    if (r < WHEEL.drum) return [RUST, r < 0.05 ? 0.6 : 1];
  } else {
    if (r < 0.05) return [DARK, 1];
    if (r < WHEEL.rim) {
      const slot = Math.abs(Math.sin(Math.atan2(y - WHEEL.y, dc) * 2.5)) < 0.3 && r > 0.1;
      const metal = state === 'rim' ? RUST : mix(STEEL, RUST, hash(Math.round(r * 40), 0, salt));
      return [metal, slot ? 0.5 : r > WHEEL.rim - 0.035 ? 1.15 : 0.9];
    }
    if (state === 'tyre' && r < WHEEL.tyre) return [TYRE, r > WHEEL.tyre - 0.04 ? 1.25 : 1];
  }
  return r < WHEEL.arch && y > 0.2 ? [DARK, 0.8] : undefined;
}

/** Height of the flank's top edge. */
function flankTop(c: number): number {
  if (c < HOOD.c) return HOOD.nose + ((HOOD.cowl - HOOD.nose) * c) / HOOD.c;
  if (c < TRUNK.c) return FLANK_TOP;
  return TRUNK.lid + ((TRUNK.tail - TRUNK.lid) * (c - TRUNK.c)) / (LENGTH - TRUNK.c);
}

/** Broken glass: shards standing in the frame, or nothing at all after a fire. */
function pane(burnt: boolean, inFromEdge: number, x: number, y: number, salt: number): Texel {
  if (burnt) return null;
  const jag = hash((x + y) >> 2, (x - y) >> 3, salt) * 0.13 - 0.03;
  return inFromEdge < jag ? [CRAZED, 0.8 + hash(x, y, salt) * 0.3] : null;
}

export function paintWreck(design: BuildingInstance['design'], style: PlaceStyle): PixelSheet {
  const sheet = new PixelSheet(SHEET_W, SHEET_H);
  const burnt = isBurnt(design);
  const { missing } = wreckStance({ design }, style);
  const { salt } = style;

  /** `at` gets metres from the panel's top left, and whole sheet pixels for the noise. */
  const fill = (
    panel: Panel,
    at: (across: number, down: number, x: number, y: number) => Texel,
  ): void => {
    const r = REGIONS[panel];
    for (let j = -1; j <= r.h; j++) {
      for (let i = -1; i <= r.w; i++) {
        const x = Math.max(0, Math.min(r.w - 1, i));
        const y = Math.max(0, Math.min(r.h - 1, j));
        const texel = at((x + 0.5) / PX, (y + 0.5) / PX, x, y + r.y);
        if (texel) sheet.set(r.x + i, r.y + j, ...texel);
      }
    }
  };

  const flank =
    (gone: 'front' | 'back' | null) =>
    (c: number, down: number, x: number, py: number): Texel => {
      const y = FLANK_TOP - down;
      for (const end of ['front', 'back'] as const) {
        const state = burnt ? 'rim' : gone === end ? 'gone' : 'tyre';
        const seen = wheel(c - WHEEL[end], y, state, salt);
        if (seen) return seen;
      }
      const top = flankTop(c);
      const overhang = c < 0.5 || c > LENGTH - 0.5;
      if (y > top || y < (overhang ? BUMPER.low : SILL)) return null;
      const inBumper = (c < 0.22 || c > LENGTH - 0.22) && y < BUMPER.high;
      if (inBumper) return [burnt ? DEEP_RUST : mix(STEEL, RUST, 0.25), y > 0.47 ? 1.2 : 0.85];
      const body = skin(burnt, style, x, py, Math.max(0, 0.55 - y) * 0.45);
      const seam =
        y > 0.33 && [CABIN.front + 0.12, 2.52, 3.42].some((s) => Math.abs(c - s) < 0.017);
      if (seam) return lit(body, 0.45);
      const handle =
        y > 0.76 && y < 0.8 && (Math.abs(c - 2.36) < 0.08 || Math.abs(c - 3.28) < 0.08);
      if (handle) return [burnt ? SOOT : STEEL, 1.1];
      if (Math.abs(y - 0.66) < 0.02) return lit(body, 1.25);
      return lit(body, y > top - 0.04 ? 1.2 : y > 0.66 ? 1.02 : y > 0.36 ? 0.86 : 0.62);
    };
  fill('roadFlank', flank(missing));
  fill('farFlank', flank(null));

  fill('cabin', (across, down, x, y) => {
    const c = across + CABIN.front;
    const t = 1 - down / (ROOF.y - FLANK_TOP);
    const front = CABIN.front + (ROOF.front - CABIN.front) * t;
    const back = CABIN.back + (ROOF.back - CABIN.back) * t;
    const inFrom = Math.min(
      (c - front) * 0.62 - 0.05,
      (back - c) * 0.66 - 0.05,
      down - 0.06,
      ROOF.y - FLANK_TOP - down - 0.02,
      Math.abs(c - 2.52) - 0.045,
    );
    return inFrom > 0
      ? pane(burnt, inFrom, x, y, salt + 5)
      : lit(skin(burnt, style, x, y, 0.02), 0.95);
  });

  for (const panel of ['windscreen', 'backlight'] as const) {
    const [, tall] = PANELS[panel];
    fill(panel, (across, down, x, y) => {
      const inFrom = Math.min(
        across - 0.09,
        WIDTH - across - 0.09,
        down - 0.05,
        tall - down - 0.05,
      );
      if (inFrom <= 0) return lit(skin(burnt, style, x, y, 0.02), 1);
      if (burnt || panel === 'backlight') return pane(burnt, inFrom, x, y, salt + 6);
      // The windscreen holds together, crazed all over, round the hole something made.
      const from = Math.hypot(across - WIDTH * 0.62, down - tall * 0.5);
      const edge = 0.24 + hash(x >> 1, y >> 1, salt + 7) * 0.09;
      if (from < edge) return null;
      const crack =
        Math.abs(Math.sin(Math.atan2(down - tall * 0.5, across - WIDTH * 0.62) * 6)) < 0.13 ||
        Math.abs((from % 0.16) - 0.08) < 0.012;
      return [CRAZED, crack ? 1.35 : 0.62 + noise(x / 5, y / 5, salt + 8) * 0.2];
    });
  }

  fill('hood', (across, down, x, y) => {
    const edge = Math.min(across, WIDTH - across, down, HOOD.c - down);
    if (burnt && edge > 0.13) {
      // The lid is gone. What was the engine sits in the dark.
      const block = Math.abs(across - HALF) < 0.3 && Math.abs(down - 0.68) < 0.38;
      const rib = Math.floor(down * 14) % 2 === 0;
      if (block) return lit(skin(true, style, x, y, 0), rib ? 0.9 : 0.6);
      return [DARK, 0.8 + hash(x >> 1, y >> 1, salt) * 0.5];
    }
    const crease = Math.abs(Math.abs(across - HALF) - 0.45) < 0.02;
    return lit(skin(burnt, style, x, y, 0.04), edge < 0.04 ? 0.6 : crease ? 1.2 : 1.05);
  });
  fill('roof', (across, down, x, y) => {
    const edge = Math.min(across, WIDTH - across, down, ROOF.back - ROOF.front - down);
    return lit(skin(burnt, style, x, y, 0.06), edge < 0.05 ? 0.8 : 1.08);
  });
  fill('trunk', (across, down, x, y) => {
    const edge = Math.min(across - 0.12, WIDTH - across - 0.12, down - 0.1);
    return lit(skin(burnt, style, x, y, 0.02), Math.abs(edge) < 0.02 ? 0.5 : 1.05);
  });

  const end =
    (top: number, bare: boolean, face: (across: number, y: number) => Texel | undefined) =>
    (across: number, down: number, x: number, py: number): Texel => {
      const y = top - down;
      const side = Math.min(across, WIDTH - across);
      if (y < BUMPER.low) {
        // The road side of the panel is its far edge.
        const gone = bare && across > HALF;
        if (side < TREAD_M && !burnt && !gone)
          return [TYRE, Math.floor(y * PX) % 3 === 0 ? 0.7 : 1.1];
        if (burnt && side < TREAD_M && y > ON_RIMS_M) {
          // A bare rim from behind: two lips with the well between them.
          const lip = side < 0.04 || side > TREAD_M - 0.05;
          return [DEEP_RUST, lip ? 1.1 : 0.6];
        }
        return y > 0.26 && side > TREAD_M ? [DARK, 1] : null;
      }
      if (y < BUMPER.high) {
        return [
          burnt ? DEEP_RUST : mix(STEEL, RUST, noise(x / 4, 0, salt + 9)),
          y > 0.48 ? 1.25 : y > 0.4 ? 0.95 : 0.65,
        ];
      }
      return face(across, y) ?? lit(skin(burnt, style, x, py, 0.03), y > top - 0.04 ? 1.15 : 0.9);
    };
  fill(
    'nose',
    end(HOOD.nose, missing === 'front', (across, y) => {
      if (y < 0.55 || y > HOOD.nose - 0.03) return undefined;
      const side = Math.min(across, WIDTH - across);
      if (Math.hypot(side - 0.24, y - 0.63) < 0.085) {
        // One lamp still has its glass.
        const whole = !burnt && across < HALF;
        return whole ? [CRAZED, 1.2] : [DARK, 0.9];
      }
      if (side > 0.42) return [DARK, Math.floor(across * PX) % 3 === 0 ? 2.6 : 1];
      return undefined;
    }),
  );
  fill(
    'tail',
    end(TRUNK.tail, missing === 'back', (across, y) => {
      const side = Math.min(across, WIDTH - across);
      if (side > 0.08 && side < 0.4 && y > 0.6 && y < 0.74) {
        if (burnt || across > HALF) return [DARK, 1];
        return [[150, 38, 30], Math.floor(y * PX) % 2 === 0 ? 1.1 : 0.85];
      }
      const plate = Math.abs(across - HALF) < 0.17 && y > 0.57 && y < 0.69;
      return plate && !burnt ? [[186, 180, 150], 0.85] : undefined;
    }),
  );

  fill('seats', (across, down, x, y) => {
    // Two seat backs with a gap between, rounded at the top.
    const half = PANELS.seats[0] / 2;
    const off = Math.abs(Math.abs(across - half) - half / 2);
    if (off > 0.32 || down < Math.max(0, off - 0.22) * 1.4) return null;
    if (!burnt) return [SEAT, hash(x >> 1, y >> 1, salt + 11) < 0.12 ? 1.5 : 0.8];
    // Only the springs are left.
    return x % 4 === 0 || y % 4 === 0 ? [DEEP_RUST, 0.9] : null;
  });
  fill('floor', (_a, _d, x, y) => [burnt ? SOOT : DARK, 0.7 + hash(x, y, salt) * 0.3]);
  return sheet;
}

export interface WreckGeometryInput {
  building: BuildingInstance;
  style: PlaceStyle;
  rowSpacing: number;
  /** Centreline shift from `building.row` to a row; see `centrelineShift`. */
  shift: (row: number) => number;
  /** World Y of the mesh origin. */
  baseY: number;
  /** Terrain height, world Y. */
  ground: (row: number, localX: number) => number;
}

/**
 * Triangles in the same mesh-local frame as a building's, all on the one
 * sheet. The car stands on the ground under its own four wheels, so it lies
 * along a slope instead of being levelled like a house.
 */
export function buildWreckGeometry(input: WreckGeometryInput): {
  positions: Float32Array;
  uvs: Float32Array;
} {
  const { building: b, style, rowSpacing, shift, baseY, ground } = input;
  const { away, yaw, missing } = wreckStance(b, style);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const wheelbase = (WHEEL.back - WHEEL.front) / 2;

  /** Metres along the road from the car's middle, and out from it. */
  const plan = (c: number, w: number): { row: number; x: number } => {
    const along = (away ? -1 : 1) * (c - LENGTH / 2);
    return {
      row: b.row + (LENGTH / 2 + along * cos + w * sin) / rowSpacing,
      x: b.side * (b.frontM + HALF + along * sin - w * cos),
    };
  };
  const under = (c: number, w: number): number => {
    const { row, x } = plan(c, w);
    return ground(row, x);
  };
  const feet = [
    under(WHEEL.front, HALF),
    under(WHEEL.back, HALF),
    under(WHEEL.front, -HALF),
    under(WHEEL.back, -HALF),
  ] as const;
  const level = (feet[0] + feet[1] + feet[2] + feet[3]) / 4;
  let pitch = (feet[1] + feet[3] - feet[0] - feet[2]) / 4;
  let roll = (feet[0] + feet[1] - feet[2] - feet[3]) / 4;
  let rest = level - baseY;
  if (isBurnt(b.design)) rest -= ON_RIMS_M;
  if (missing) {
    rest -= LEAN.sink;
    roll -= LEAN.tip / 2;
    pitch += ((missing === 'back' ? -1 : 1) * LEAN.tip) / 2;
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const middle = (WHEEL.front + WHEEL.back) / 2;
  type Corner = readonly [c: number, w: number, y: number, across: number, down: number];
  const quad = (panel: Panel, corners: readonly [Corner, Corner, Corner, Corner]): void => {
    const r = REGIONS[panel];
    for (const i of [0, 1, 2, 0, 2, 3] as const) {
      const [c, w, y, across, down] = corners[i];
      const { row, x } = plan(c, w);
      const lie = rest + (pitch * (c - middle)) / wheelbase + (roll * w) / HALF;
      positions.push(shift(row) + x, y + lie, -(row - b.row) * rowSpacing);
      uvs.push((r.x + across * PX) / SHEET_W, 1 - (r.y + down * PX) / SHEET_H);
    }
  };
  /** A panel running across the car, from one line to another further back or up. */
  const across = (
    panel: Panel,
    a: { c: number; y: number; half: number },
    z: { c: number; y: number; half: number },
  ): void => {
    const [wide, tall] = PANELS[panel];
    quad(panel, [
      [a.c, -a.half, a.y, 0, 0],
      [a.c, a.half, a.y, wide, 0],
      [z.c, z.half, z.y, wide, tall],
      [z.c, -z.half, z.y, 0, tall],
    ]);
  };

  for (const s of [1, -1] as const) {
    quad(s > 0 ? 'roadFlank' : 'farFlank', [
      [0, s * HALF, 0, 0, FLANK_TOP],
      [LENGTH, s * HALF, 0, LENGTH, FLANK_TOP],
      [LENGTH, s * HALF, FLANK_TOP, LENGTH, 0],
      [0, s * HALF, FLANK_TOP, 0, 0],
    ]);
    const tall = ROOF.y - FLANK_TOP;
    quad('cabin', [
      [CABIN.front, s * CABIN.half, FLANK_TOP, 0, tall],
      [CABIN.back, s * CABIN.half, FLANK_TOP, CABIN.back - CABIN.front, tall],
      [ROOF.back, s * ROOF.half, ROOF.y, ROOF.back - CABIN.front, 0],
      [ROOF.front, s * ROOF.half, ROOF.y, ROOF.front - CABIN.front, 0],
    ]);
  }
  const roofFront = { c: ROOF.front, y: ROOF.y, half: ROOF.half };
  const roofBack = { c: ROOF.back, y: ROOF.y, half: ROOF.half };
  across('nose', { c: 0, y: HOOD.nose, half: HALF }, { c: 0, y: 0, half: HALF });
  across('hood', { c: 0, y: HOOD.nose, half: HALF }, { c: HOOD.c, y: HOOD.cowl, half: HALF });
  across('windscreen', roofFront, { c: CABIN.front, y: FLANK_TOP, half: CABIN.half });
  across('roof', roofFront, roofBack);
  across('backlight', roofBack, { c: CABIN.back, y: FLANK_TOP, half: CABIN.half });
  across(
    'trunk',
    { c: TRUNK.c, y: TRUNK.lid, half: HALF },
    { c: LENGTH, y: TRUNK.tail, half: HALF },
  );
  across('tail', { c: LENGTH, y: TRUNK.tail, half: HALF }, { c: LENGTH, y: 0, half: HALF });
  // Inside, where the glass used to be in the way.
  across(
    'floor',
    { c: HOOD.c, y: SEATS.low, half: HALF - 0.02 },
    { c: TRUNK.c, y: SEATS.low, half: HALF - 0.02 },
  );
  for (const c of [SEATS.front, SEATS.back]) {
    across(
      'seats',
      { c: c + 0.08, y: SEATS.high, half: CABIN.half - 0.08 },
      { c, y: SEATS.low, half: CABIN.half - 0.08 },
    );
  }
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs) };
}
