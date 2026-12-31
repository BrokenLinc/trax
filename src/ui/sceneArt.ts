import type { ShopKind } from '../inventory/trade.ts';
import { isWreck } from '../world/buildings.ts';
import type { PoiKind } from '../world/pointsOfInterest.ts';
import { CAST, KEEPERS } from './keepers.ts';
import type { SceneKind } from './scenes.ts';

/** CSS pixels to one of a stand-in's. */
export const SCENE_PX = 3;
/** A shopkeeper's size, in those. */
export const KEEPER = { w: 60, h: 74 };

const SHOPS = Object.keys(KEEPERS) as ShopKind[];
const CASTED = Array.from({ length: CAST }, (_, n) => n);

/**
 * Painted pictures to use in place of the stand-ins drawn below, by name in
 * `public/sprites/scenes/`. A backdrop is `garage-counter`, its counter edge
 * `garage-front` and whoever may stand behind that `garage-keeper-0` and up. Add
 * a name here once its picture is there.
 */
const PAINTED: ReadonlySet<string> = new Set([
  'garage-counter',
  'garage-pump',
  'produce-hose',
  'bait-hose',
  'garage-front',
  'diner-counter',
  'diner-front',
  'bait-counter',
  'bait-front',
  'produce-counter',
  'produce-front',
  'junk-counter',
  'junk-front',
  'taxidermy-counter',
  'taxidermy-front',
  'roadkill-search',
  'rustedCar-search',
  'burntCar-search',
  'ruin-search',
  'ruin-back',
  'shack-hose',
  'shack-porch',
  'shack-porch-open',
  'shack-front',
  'shack-lantern',
  ...SHOPS.flatMap((shop) => CASTED.map((n) => `${shop}-keeper-${n}`)),
  ...CASTED.flatMap((n) =>
    ['', '-blanket', '-pipe', '-blanket-pipe'].map((w) => `codger-${n}${w}`),
  ),
]);
/** CSS pixels to one of a painted backdrop's, finer than a stand-in's. */
export const PAINTED_PX = 2;

export function paintedUrl(name: string): string | null {
  return PAINTED.has(name) ? `/sprites/scenes/${name}.png` : null;
}

const loaded = new Map<string, Promise<HTMLImageElement>>();

/** Every painted picture is fetched once, and kept. */
export function loadPainted(url: string): Promise<HTMLImageElement> {
  const had = loaded.get(url);
  if (had) return had;
  const img = new Image();
  img.src = url;
  const ready = img.decode().then(() => img);
  loaded.set(url, ready);
  return ready;
}

/** Fetch them before the first stop, so no scene opens on bare boards. */
export function preloadPainted(): void {
  for (const name of PAINTED) {
    const url = paintedUrl(name);
    // One that will not load is tried again, and reported, by the scene that needs it.
    if (url) loadPainted(url).catch(() => loaded.delete(url));
  }
}

/** The light outside: the sky's colours, and how far the lamps are on. */
export interface SceneLight {
  skyTop: string;
  skyLow: string;
  /** 0 by day to 1 at night. */
  lamps: number;
}

/** A house somebody lives in, and who has come to the door, once they have. */
export interface Home {
  who: NeighbourLook | null;
  /** The rider has brought them something to see by. */
  lantern: boolean;
}

export interface NeighbourLook {
  /** One of a few. */
  look: number;
  pipe: boolean;
  blanket: boolean;
}

/** The picture of them with whatever they have been given, if it is painted. */
export function neighbourUrl({ look, pipe, blanket }: NeighbourLook): string | null {
  return paintedUrl(`codger-${look}${blanket ? '-blanket' : ''}${pipe ? '-pipe' : ''}`);
}

/**
 * Stand somebody up as large as the room they have, `w` by `h` CSS pixels,
 * in pixels the size of the scene's.
 */
export function standPainted(img: HTMLImageElement, w: number, h: number): HTMLCanvasElement {
  const scale = Math.min(w / img.width, h / img.height) / PAINTED_PX;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.style.width = `${canvas.width * PAINTED_PX}px`;
  canvas.style.height = `${canvas.height * PAINTED_PX}px`;
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The same for a stand-in, whose pixels grow by whole numbers. */
export function standUp(figure: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const px = Math.max(SCENE_PX, Math.floor(Math.min(w / KEEPER.w, h / KEEPER.h)));
  figure.style.width = `${KEEPER.w * px}px`;
  figure.style.height = `${KEEPER.h * px}px`;
  return figure;
}

interface Look {
  wall: string;
  trim: string;
  counter: string;
  goods: readonly string[];
}

const LOOKS: Readonly<Record<ShopKind, Look>> = {
  diner: {
    wall: '#7a4638',
    trim: '#d9b26a',
    counter: '#3f8f8a',
    goods: ['#efe2c0', '#c8402a', '#d9b26a'],
  },
  bait: {
    wall: '#3d585c',
    trim: '#b79a6a',
    counter: '#6d4c2c',
    goods: ['#d8663c', '#9fc4c0', '#e0c27a'],
  },
  produce: {
    wall: '#66733c',
    trim: '#d8bd78',
    counter: '#8a5f34',
    goods: ['#c8402a', '#e08a2e', '#7fae5a', '#d9c04a'],
  },
  garage: {
    wall: '#514d48',
    trim: '#a9824c',
    counter: '#6a3a2a',
    goods: ['#c9c4ba', '#c8662a', '#7d8a90'],
  },
  junk: {
    wall: '#57465a',
    trim: '#b79a6a',
    counter: '#5a4632',
    goods: ['#7aa0a0', '#c9a24a', '#a8584a', '#8d8a9c'],
  },
  taxidermy: {
    wall: '#3f5a48',
    trim: '#8a6238',
    counter: '#5b3d26',
    goods: ['#8a6a4a', '#d8ccae', '#5f5148'],
  },
};

type Ctx = CanvasRenderingContext2D;

function box(c: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** An ellipse of whole pixels. */
function blob(c: Ctx, color: string, x: number, y: number, rx: number, ry: number): void {
  c.fillStyle = color;
  for (let v = -Math.floor(ry); v <= ry; v++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (v * v) / (ry * ry))));
    c.fillRect(Math.round(x) - half, Math.round(y) + v, half * 2, 1);
  }
}

/** The same scatter every time for the same place in a picture. */
function chance(n: number): number {
  const v = Math.imul(n + 7, 374761393);
  return ((Math.imul(v ^ (v >>> 13), 1274126177) >>> 0) % 997) / 997;
}

function sky(c: Ctx, { skyTop, skyLow }: SceneLight, x: number, y: number, w: number, h: number) {
  const fade = c.createLinearGradient(0, y, 0, y + h);
  fade.addColorStop(0, skyTop);
  fade.addColorStop(1, skyLow);
  c.fillStyle = fade;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function trees(c: Ctx, w: number, ground: number, tall: number, color: string): void {
  for (let x = -4; x < w; x += 7) {
    const h = tall * (0.6 + chance(x) * 0.6);
    for (let v = 0; v < h; v++) {
      const half = 1 + ((v / h) * 8 + (v % 4) * 0.6);
      box(c, color, x - half, ground - h + v, half * 2, 1);
    }
  }
}

function planks(c: Ctx, w: number, h: number, wall: string): void {
  box(c, wall, 0, 0, w, h);
  for (let x = 0; x < w; x += 14) {
    box(c, '#00000038', x, 0, 1, h);
    if (chance(x) > 0.5) box(c, '#ffffff0a', x + 1, 0, 13, h);
  }
}

function paneOf(
  c: Ctx,
  light: SceneLight,
  trim: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  box(c, '#120d09', x - 4, y - 4, w + 8, h + 8);
  box(c, trim, x - 3, y - 3, w + 6, h + 6);
  sky(c, light, x, y, w, h);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, 0);
  trees(c, w, y + h, h * 0.55, '#1c2a26');
  c.restore();
  box(c, trim, x + w / 2 - 1, y, 2, h);
  box(c, trim, x - 5, y + h + 3, w + 10, 2);
}

function shopInside(c: Ctx, w: number, h: number, look: Look, light: SceneLight): void {
  planks(c, w, h, look.wall);
  box(c, '#0000002e', 0, 0, w, 10);
  box(c, look.trim, 0, 10, w, 2);
  const floor = h * 0.86;
  box(c, '#241a12', 0, floor, w, h - floor);
  for (let x = 0; x < w; x += 18) box(c, '#0000004d', x, floor, 1, h - floor);
  paneOf(c, light, look.trim, w * 0.035, 24, w * 0.17, h * 0.36);
  // Shelves run behind everything, to show in whatever gaps are left.
  for (let row = 0; row < 4; row++) {
    const y = 34 + row * 24;
    if (y > floor - 8) break;
    box(c, '#120d0988', w * 0.24, y + 2, w * 0.74, 2);
    box(c, look.trim, w * 0.24, y, w * 0.74, 2);
    for (let x = w * 0.25; x < w * 0.96; x += 9) {
      const pick = chance(x * 3 + row * 71);
      if (pick < 0.2) continue;
      const tall = 5 + pick * 10;
      box(c, look.goods[Math.floor(pick * 97) % look.goods.length] ?? '#fff', x, y - tall, 7, tall);
      box(c, '#0000003d', x + 5, y - tall, 2, tall);
    }
  }
  glow(c, w * 0.12, 8, h * 0.8, 0.12 + light.lamps * 0.2);
}

function glow(c: Ctx, x: number, y: number, r: number, strength: number): void {
  const light = c.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, `rgb(255 214 130 / ${strength})`);
  light.addColorStop(1, 'rgb(255 214 130 / 0)');
  c.fillStyle = light;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function outside(c: Ctx, w: number, h: number, light: SceneLight, ground: number, dirt: string) {
  sky(c, light, 0, 0, w, ground);
  trees(c, w, ground, h * 0.5, '#22332f');
  trees(c, w, ground + 4, h * 0.3, '#18241f');
  box(c, dirt, 0, ground, w, h - ground);
  for (let i = 0; i < w; i++) {
    const [x, y] = [chance(i) * w, ground + chance(i + 5000) * (h - ground)];
    box(c, i % 2 ? '#00000026' : '#ffffff14', x, y, 3, 1);
  }
}

function pumpYard(c: Ctx, w: number, h: number, light: SceneLight): void {
  const ground = h * 0.72;
  outside(c, w, h, light, ground, '#5d554b');
  // The garage's own side, with its door up.
  const wide = w * 0.42;
  box(c, LOOKS.garage.wall, 0, h * 0.16, wide, ground - h * 0.16);
  for (let y = h * 0.16; y < ground; y += 5) box(c, '#00000030', 0, y, wide, 1);
  box(c, '#7a3524', 0, h * 0.11, wide + 6, 8);
  box(c, '#120d09', w * 0.06, h * 0.32, wide * 0.62, ground - h * 0.32);
  box(c, LOOKS.garage.trim, w * 0.06, h * 0.32 - 3, wide * 0.62, 3);
  box(c, '#2c2824', w * 0.1, ground - 22, 44, 14);
  box(c, '#c8662a', w * 0.1, ground - 22, 44, 2);
  glow(c, w * 0.18, h * 0.42, h * 0.5, 0.15 + light.lamps * 0.3);
  // The raised island the pump stands on.
  box(c, '#8b8378', w * 0.62, h - 8, w * 0.38, 8);
  box(c, '#b3aa9c', w * 0.62, h - 8, w * 0.38, 2);
  glow(c, w * 0.72, h * 0.3, h * 0.6, light.lamps * 0.3);
}

function ruinInside(c: Ctx, w: number, h: number, light: SceneLight): void {
  sky(c, light, 0, 0, w, h);
  for (let x = 0; x < w; x += 11) {
    // Boards missing here and there, and none of them straight across the top.
    const gone = chance(x) > 0.86;
    const from = chance(x + 9) * h * 0.14;
    if (!gone) box(c, chance(x + 3) > 0.5 ? '#4a3d31' : '#41352a', x, from, 10, h);
    else box(c, '#41352a', x, h * 0.55, 10, h);
  }
  paneOf(c, light, '#2c231b', w * 0.05, h * 0.26, w * 0.13, h * 0.3);
  for (let i = 0; i < 26; i++) box(c, '#2c231b', w * 0.035 + i * 2.6, h * 0.3 + i * 1.2, 4, 5);
  box(c, '#241b14', 0, h * 0.85, w, h);
  for (let i = 0; i < 60; i++) {
    const x = chance(i + 40) * w;
    box(c, i % 3 ? '#54452f' : '#6d6152', x, h * 0.85 + chance(i) * h * 0.13, 3 + chance(i) * 9, 2);
  }
}

function wreckField(c: Ctx, w: number, h: number, light: SceneLight, burnt: boolean): void {
  const ground = h * 0.62;
  outside(c, w, h, light, ground, burnt ? '#3a342c' : '#565a35');
  const [body, shade] = burnt ? ['#2d2926', '#1a1715'] : ['#8a4a2c', '#5f301e'];
  const y = ground + h * 0.06;
  // Longer than the frame's middle, so both ends show past what lies on the ground.
  box(c, body, w * 0.06, y, w * 0.88, h * 0.18);
  box(c, shade, w * 0.06, y + h * 0.13, w * 0.88, h * 0.05);
  box(c, body, w * 0.24, y - h * 0.2, w * 0.46, h * 0.2);
  box(c, '#120d09', w * 0.27, y - h * 0.16, w * 0.4, h * 0.14);
  for (const x of [0.17, 0.82]) {
    blob(c, '#120d09', w * x, y + h * 0.19, 17, 15);
    if (x < 0.5) blob(c, '#4a443d', w * x, y + h * 0.19, 7, 6);
  }
  if (!burnt) box(c, '#e0c27a', w * 0.925, y + 5, 4, 6);
}

/** Crates and dust sheets, in what light gets round the boards. */
function backRoom(c: Ctx, w: number, h: number, light: SceneLight): void {
  planks(c, w, h, '#3b3027');
  const floor = h * 0.82;
  box(c, '#1d1510', 0, floor, w, h - floor);
  const crate = (x: number, y: number, s: number): void => {
    box(c, '#120d09', x - 1, y - 1, s + 2, s + 2);
    box(c, '#6d4c2c', x, y, s, s);
    for (let v = 0; v < s; v += 6) box(c, '#00000040', x, y + v, s, 1);
    box(c, '#8a6238', x, y, s, 2);
    box(c, '#8a6238', x, y, 2, s);
    box(c, '#4b321b', x + s - 2, y, 2, s);
  };
  crate(w * 0.04, floor - 22, 30);
  crate(w * 0.13, floor - 14, 22);
  crate(w * 0.055, floor - 45, 22);
  crate(w * 0.86, floor - 26, 34);
  // A sheet over something with shoulders.
  blob(c, '#a89d88', w * 0.78, floor - 20, 16, 22);
  box(c, '#a89d88', w * 0.78 - 16, floor - 20, 33, 26);
  for (const dx of [-9, 0, 8]) box(c, '#00000026', w * 0.78 + dx, floor - 24, 2, 30);
  const day = 0.2 * (1 - light.lamps);
  for (const [x, wide] of [
    [0.24, 5],
    [0.72, 8],
  ] as const) {
    c.fillStyle = `rgb(255 232 180 / ${day})`;
    c.beginPath();
    c.moveTo(w * x, 0);
    c.lineTo(w * x + wide, 0);
    c.lineTo(w * x + wide + h * 0.5, h);
    c.lineTo(w * x + h * 0.3, h);
    c.fill();
  }
}

function porch(c: Ctx, w: number, h: number, light: SceneLight, home?: Home): void {
  planks(c, w, h, '#5a4a38');
  box(c, '#2f3a34', 0, 0, w, 12);
  box(c, '#8a6a3f', 0, 12, w, 2);
  // On the left, where whoever opens it is stood.
  const door = { x: w * 0.045, w: w * 0.18 };
  box(c, '#120d09', door.x - 4, h * 0.2, door.w + 8, h);
  box(c, '#6b3b28', door.x, h * 0.23, door.w, h);
  for (const y of [0.29, 0.56]) box(c, '#4b2819', door.x + 6, h * y, door.w - 12, h * 0.21);
  box(c, '#d9b26a', door.x + door.w - 7, h * 0.52, 3, 4);
  if (home?.who) {
    // Swung inwards, on a room with one lamp in it.
    box(c, '#2a1c12', door.x, h * 0.23, door.w, h);
    glow(c, door.x + door.w * 0.5, h * 0.45, h * 0.6, 0.5);
    box(c, '#4b2819', door.x, h * 0.23, 7, h);
  }
  const pane = [w * 0.8, h * 0.27, w * 0.13, h * 0.3] as const;
  paneOf(c, light, '#8a6a3f', ...pane);
  // Nobody home, and the glass only shows the sky.
  if (home) {
    box(c, '#ffc66ad0', ...pane);
    box(c, '#8a6a3f', pane[0] + pane[2] / 2 - 1, pane[1], 2, pane[3]);
    glow(c, pane[0] + pane[2] / 2, pane[1] + pane[3] / 2, h * 0.5, 0.15 + light.lamps * 0.3);
  }
  if (home?.lantern) {
    const [x, y] = [w * 0.74, h * 0.3];
    box(c, '#120d09', x, y - 12, 1, 10);
    box(c, '#120d09', x - 5, y - 3, 11, 17);
    box(c, '#ffd98a', x - 4, y - 1, 9, 13);
    box(c, '#fff6d8', x - 1, y + 4, 3, 6);
    glow(c, x, y + 5, h * 0.45, 0.4 + light.lamps * 0.4);
  }
  box(c, '#7d6749', 0, h * 0.88, w, h);
  for (let x = 0; x < w; x += 16) box(c, '#0000004d', x, h * 0.88, 1, h);
}

/** Darker behind what is laid over the middle, to keep out of its way. */
function dimMiddle(c: Ctx, w: number, h: number): void {
  const dim = c.createLinearGradient(0, 0, w, 0);
  for (const [at, dark] of [
    [0, 0],
    [0.22, 0.1],
    [0.32, 0.45],
    [0.68, 0.45],
    [0.8, 0.1],
    [1, 0],
  ] as const) {
    dim.addColorStop(at, `rgb(12 9 7 / ${dark})`);
  }
  c.fillStyle = dim;
  c.fillRect(0, 0, w, h);
}

/** A stand-in for the painted picture of a place, `w` by `h` of its pixels. */
export function paintBackdrop(
  place: PoiKind,
  scene: SceneKind,
  light: SceneLight,
  w: number,
  h: number,
  home?: Home,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  if (scene === 'pump' || scene === 'hose') pumpYard(c, w, h, light);
  else if (scene === 'porch') porch(c, w, h, light, home);
  else if (scene === 'back') backRoom(c, w, h, light);
  else if (scene === 'counter') shopInside(c, w, h, LOOKS[place as ShopKind], light);
  else if (isWreck(place) || place === 'roadkill') wreckField(c, w, h, light, place === 'burntCar');
  else ruinInside(c, w, h, light);
  if (scene === 'pump' || scene === 'hose' || scene === 'porch') return canvas;
  dimMiddle(c, w, h);
  return canvas;
}

/** Where the lamps are in a painted picture, as fractions of it, and how far each reaches. */
interface Lamp {
  x: number;
  y: number;
  reach: number;
}
const HANGING: readonly Lamp[] = [{ x: 0.165, y: 0.07, reach: 1.1 }];
const LAMPS: Readonly<Record<string, readonly Lamp[]>> = {
  'garage-counter': HANGING,
  'diner-counter': HANGING,
  'bait-counter': HANGING,
  'produce-counter': HANGING,
  'junk-counter': HANGING,
  'taxidermy-counter': HANGING,
  // The workshop, and the globe on top of the pump.
  'garage-pump': [
    { x: 0.21, y: 0.52, reach: 0.62 },
    { x: 0.725, y: 0.4, reach: 0.5 },
  ],
};
/** What gives light at a shack with somebody in it. */
const HOME_LAMPS = {
  window: { x: 0.88, y: 0.39, reach: 0.6 },
  door: { x: 0.166, y: 0.5, reach: 0.8 },
  lantern: { x: 0.728, y: 0.29, reach: 0.75 },
} as const satisfies Record<string, Lamp>;
/** How tall the lantern hangs, as a fraction of the picture. */
const LANTERN_H = 0.24;

/** Every picture a scene is put together from, by what it is for. */
export interface PaintedParts {
  back: string;
  /** What a window looks out on. */
  yard?: string;
  lantern?: string;
}

export function paintedParts(place: PoiKind, scene: SceneKind, home?: Home): PaintedParts | null {
  const name = `${place}-${scene}`;
  const back = (home?.who && paintedUrl(`${name}-open`)) || paintedUrl(name);
  if (!back) return null;
  // The produce stand is open to its own view.
  const yard = scene === 'counter' && place !== 'produce' ? paintedUrl('garage-pump') : null;
  const lantern = home?.lantern ? paintedUrl(`${place}-lantern`) : null;
  return { back, ...(yard && { yard }), ...(lantern && { lantern }) };
}

type Loaded = { [part in keyof PaintedParts]: HTMLImageElement };

export async function loadParts({ back, yard, lantern }: PaintedParts): Promise<Loaded> {
  const [b, y, l] = await Promise.all([
    loadPainted(back),
    yard ? loadPainted(yard) : null,
    lantern ? loadPainted(lantern) : null,
  ]);
  return { back: b, ...(y && { yard: y }), ...(l && { lantern: l }) };
}

/** A lamplit room through its window, centred on `x`, `y`: a curtain each side, and things on the sill. */
function lampRoom(c: Ctx, x: number, y: number, size: number): void {
  const [half, tall] = [size * 0.2, size * 0.21];
  const light = c.createRadialGradient(x, y - tall * 0.2, 0, x, y, half * 1.3);
  light.addColorStop(0, '#ffe2a0');
  light.addColorStop(0.45, '#e9a64e');
  light.addColorStop(1, '#7a4420');
  c.fillStyle = light;
  c.fillRect(x - half * 2, y - tall * 2, half * 4, tall * 4);
  for (const side of [-1, 1]) {
    for (let v = -tall; v < tall; v++) {
      // Tied back low down.
      const wide = half * (0.5 - 0.22 * Math.sin(((v + tall) / (tall * 2)) * Math.PI));
      box(c, '#6b3a24b0', side < 0 ? x - half : x + half - wide, y + v, wide, 1);
    }
  }
  const sill = y + tall * 0.95;
  for (const [at, wide, high] of [
    [-0.42, 0.13, 0.42],
    [-0.2, 0.17, 0.26],
    [0.3, 0.12, 0.5],
  ] as const) {
    box(c, '#4a2716', x + at * half, sill - high * tall, wide * half, high * tall * 2);
  }
}

/**
 * A painted picture with the hour laid over it, `w` by `h` of its pixels. It is
 * clear where the sky is, or the glass of a house.
 */
export function lightPainted(
  place: PoiKind,
  scene: SceneKind,
  { back: img, yard, lantern }: Loaded,
  light: SceneLight,
  w: number,
  h: number,
  home?: Home,
): HTMLCanvasElement {
  const [canvas, lit] = [document.createElement('canvas'), document.createElement('canvas')];
  canvas.width = lit.width = w;
  canvas.height = lit.height = h;
  const [c, l] = [canvas.getContext('2d'), lit.getContext('2d')];
  if (!c || !l) return canvas;
  // Fill the frame from the ground up, and let the top go where it is too wide.
  const scale = Math.max(w / img.width, h / img.height);
  const [iw, ih] = [img.width * scale, img.height * scale];
  const [x, y] = [(w - iw) / 2, h - ih];
  /** Lay the dark over what is drawn so far, thinner round each lamp. */
  const night = (strength: number, lamps: readonly Lamp[]): void => {
    const dark = document.createElement('canvas');
    [dark.width, dark.height] = [w, h];
    const d = dark.getContext('2d');
    if (!d) return;
    d.fillStyle = `rgb(8 13 34 / ${light.lamps * strength})`;
    d.fillRect(0, 0, w, h);
    d.globalCompositeOperation = 'destination-out';
    for (const lamp of lamps) glow(d, x + lamp.x * iw, y + lamp.y * ih, lamp.reach * h, 0.95);
    l.globalCompositeOperation = 'source-atop';
    l.drawImage(dark, 0, 0);
    // Lamplight tints what it falls on, and cannot wash it out.
    l.globalCompositeOperation = 'soft-light';
    for (const lamp of lamps) {
      glow(l, x + lamp.x * iw, y + lamp.y * ih, lamp.reach * h, light.lamps * 0.5);
    }
  };
  const lamps = home
    ? [
        HOME_LAMPS.window,
        ...(home.who ? [HOME_LAMPS.door] : []),
        ...(home.lantern ? [HOME_LAMPS.lantern] : []),
      ]
    : (LAMPS[`${place}-${scene}`] ?? []);
  l.imageSmoothingQuality = c.imageSmoothingQuality = 'high';
  if (yard) {
    // The trees at the back of it, a good way off.
    l.drawImage(
      yard,
      yard.width * 0.5,
      0,
      yard.width * 0.5,
      yard.height * 0.8,
      0,
      0,
      iw * 0.3,
      h * 0.72,
    );
    night(0.85, []);
    c.drawImage(lit, 0, 0);
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, w, h);
  }
  l.drawImage(img, x, y, iw, ih);
  night(scene === 'counter' ? 0.6 : 0.8, lamps);
  // Tinting spills over the clear parts, so cut the picture back out.
  l.globalCompositeOperation = 'destination-in';
  l.drawImage(img, x, y, iw, ih);
  // A house has no yard behind its glass, so there is nothing yet to go under.
  c.globalCompositeOperation = home ? 'source-over' : 'destination-over';
  if (home) lampRoom(c, x + HOME_LAMPS.window.x * iw, y + HOME_LAMPS.window.y * ih, ih);
  else {
    // Nobody in, so the glass has only a dark room behind it and a little sky on it.
    if (scene === 'porch') box(c, '#14120fd0', 0, 0, w, h);
    sky(c, light, 0, 0, w, h);
  }
  c.globalCompositeOperation = 'source-over';
  c.drawImage(lit, 0, 0);
  if (lantern) {
    const { x: at, y: middle } = HOME_LAMPS.lantern;
    const tall = LANTERN_H * ih;
    const wide = (lantern.width / lantern.height) * tall;
    glow(c, x + at * iw, y + middle * ih, tall, 0.25 + light.lamps * 0.25);
    c.drawImage(lantern, x + at * iw - wide / 2, y + middle * ih - tall / 2, wide, tall);
  }
  if (scene === 'counter') dimMiddle(c, w, h);
  return canvas;
}

/** The near side of the counter, over the feet of whoever is behind it. */
export function paintFront(place: ShopKind, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  const { counter, trim } = LOOKS[place];
  box(c, '#120d09', 0, 0, w, 1);
  box(c, trim, 0, 1, w, 5);
  box(c, '#ffffff40', 0, 1, w, 1);
  box(c, counter, 0, 6, w, h);
  box(c, '#00000059', 0, 6, w, 3);
  for (let x = 4; x < w; x += 26) {
    box(c, '#0000002e', x, 13, 20, h - 18);
    box(c, '#ffffff14', x + 1, 14, 18, 1);
  }
  return canvas;
}

/** A porch rail, over the feet of whoever has come to the door. */
export function paintRail(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  box(c, '#33261b', 0, 0, w, h);
  for (let x = 3; x < w; x += 13) {
    box(c, '#6d583c', x, 5, 8, h);
    box(c, '#8a7350', x, 5, 1, h);
  }
  box(c, '#120d09', 0, 0, w, 1);
  box(c, '#9a8058', 0, 1, w, 5);
  box(c, '#ffffff33', 0, 1, w, 1);
  box(c, '#00000059', 0, 6, w, 2);
  return canvas;
}

interface Person {
  skin: string;
  hair: string;
  shirt: string;
  over: string;
  hat?: string;
  /** Cap, straw brim, or a knot of hair. */
  head: 'cap' | 'brim' | 'bun';
  beard?: boolean;
  glasses?: boolean;
  pipe?: boolean;
  blanket?: boolean;
}

const PEOPLE: Readonly<Record<ShopKind, Person>> = {
  diner: { skin: '#c98d66', hair: '#7a2f22', shirt: '#3f8f8a', over: '#efe2c0', head: 'bun' },
  bait: {
    skin: '#d8a27c',
    hair: '#c9c4ba',
    shirt: '#a33d2c',
    over: '#566246',
    hat: '#d9b23a',
    head: 'cap',
    beard: true,
  },
  produce: {
    skin: '#8a5a3c',
    hair: '#2a1d18',
    shirt: '#d9c9a0',
    over: '#3f5a7c',
    hat: '#dcbc6a',
    head: 'brim',
  },
  garage: {
    skin: '#b57a52',
    hair: '#2a211c',
    shirt: '#6e7f88',
    over: '#4a5a66',
    hat: '#c8402a',
    head: 'cap',
  },
  junk: {
    skin: '#dcae8a',
    hair: '#8d8a86',
    shirt: '#c9a24a',
    over: '#5a3a5e',
    hat: '#3a2f3e',
    head: 'brim',
    beard: true,
    glasses: true,
  },
  taxidermy: {
    skin: '#dcae8a',
    hair: '#8d8a86',
    shirt: '#d8ccae',
    over: '#2f2d2c',
    hat: '#2f2d2c',
    head: 'brim',
  },
};

/** A stand-in for whoever keeps a shop, from the waist up. */
export function paintKeeper(place: ShopKind): HTMLCanvasElement {
  return paintPerson(PEOPLE[place]);
}

const NEIGHBOURS: readonly Person[] = [
  {
    skin: '#d3a07c',
    hair: '#d8d3c8',
    shirt: '#9a3b2e',
    over: '#4a5566',
    hat: '#5d6b45',
    head: 'cap',
    beard: true,
  },
  {
    skin: '#7d5138',
    hair: '#b9b4aa',
    shirt: '#6f7f5a',
    over: '#7a5a38',
    head: 'bun',
    glasses: true,
  },
  {
    skin: '#c48f69',
    hair: '#8f8a82',
    shirt: '#c2a66a',
    over: '#3f4d3c',
    hat: '#6b4a30',
    head: 'brim',
    beard: true,
    glasses: true,
  },
];

/** Whoever has come to the door of a shack, with what the rider has brought them. */
export function paintNeighbour({ look, pipe, blanket }: NeighbourLook): HTMLCanvasElement {
  const person = NEIGHBOURS[look % NEIGHBOURS.length] ?? PEOPLE.junk;
  return paintPerson({ ...person, pipe, blanket });
}

function paintPerson(who: Person): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [KEEPER.w, KEEPER.h];
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  const { skin, hair, shirt, over, hat, head, beard, glasses, pipe, blanket } = who;
  const x = KEEPER.w / 2;
  const person = (): void => {
    blob(c, shirt, x, 58, 24, 18);
    box(c, shirt, x - 24, 58, 48, 20);
    box(c, over, x - 13, 48, 26, 30);
    box(c, over, x - 12, 42, 4, 8);
    box(c, over, x + 8, 42, 4, 8);
    box(c, '#00000033', x + 13, 48, 11, 30);
    box(c, skin, x - 5, 34, 10, 9);
    box(c, '#00000033', x - 5, 38, 10, 3);
    if (head === 'bun') blob(c, hair, x, 7, 6, 6);
    blob(c, hair, x, 21, 13, 14);
    blob(c, skin, x, 25, 10, 13);
    box(c, hair, x - 10, 12, 20, 5);
    box(c, '#00000022', x + 5, 18, 5, 14);
    if (beard) {
      blob(c, hair, x, 34, 9, 6);
      box(c, skin, x - 4, 28, 8, 3);
    }
    for (const eye of [-6, 3]) {
      box(c, '#1a1210', x + eye, 23, 2, 3);
      box(c, hair, x + eye - 1, 20, 4, 1);
    }
    box(c, '#00000033', x - 1, 25, 2, 4);
    box(c, '#6b2f22', x - 3, 32, 7, 1);
    if (glasses) {
      for (const eye of [-8, 2]) {
        box(c, '#d9b26a', x + eye, 22, 7, 1);
        box(c, '#d9b26a', x + eye, 27, 7, 1);
      }
    }
    if (blanket) {
      for (const side of [-1, 1]) {
        blob(c, '#a8432f', x + side * 17, 58, 10, 17);
        box(c, '#a8432f', x + side * 17 - 10, 58, 21, 20);
        for (const y of [56, 60, 68]) box(c, '#e2cfa4', x + side * 17 - 9, y, 19, 1);
      }
      box(c, '#8a3324', x - 8, 42, 16, 4);
    }
    if (pipe) {
      box(c, '#8a6238', x + 3, 32, 8, 2);
      box(c, '#d9b25a', x + 9, 27, 6, 7);
      box(c, '#7a5226', x + 9, 27, 6, 2);
      for (const [dx, y] of [
        [12, 22],
        [14, 17],
        [11, 12],
      ] as const) {
        box(c, '#d8d3c8', x + dx, y, 3, 2);
      }
    }
    if (hat && head === 'cap') {
      blob(c, hat, x, 12, 12, 8);
      box(c, hat, x - 15, 14, 26, 3);
      box(c, '#00000040', x - 15, 16, 26, 1);
    } else if (hat) {
      blob(c, hat, x, 9, 10, 8);
      blob(c, hat, x, 15, 20, 3);
      box(c, '#00000040', x - 10, 12, 20, 2);
    }
  };
  person();
  // A dark line round the lot, as the painted things have.
  const figure = document.createElement('canvas');
  [figure.width, figure.height] = [KEEPER.w, KEEPER.h];
  figure.getContext('2d')?.drawImage(canvas, 0, 0);
  c.globalCompositeOperation = 'source-in';
  box(c, '#120d09', 0, 0, KEEPER.w, KEEPER.h);
  c.globalCompositeOperation = 'source-over';
  const shape = document.createElement('canvas');
  [shape.width, shape.height] = [KEEPER.w, KEEPER.h];
  shape.getContext('2d')?.drawImage(canvas, 0, 0);
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
  ] as const) {
    c.drawImage(shape, dx, dy);
  }
  c.drawImage(figure, 0, 0);
  return canvas;
}

/** Worn leather to lay behind the bags, to repeat. */
export function paintLeather(): string {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [64, 64];
  const c = canvas.getContext('2d');
  if (!c) return 'none';
  box(c, '#3a2519', 0, 0, 64, 64);
  for (let i = 0; i < 420; i++) {
    const [x, y] = [chance(i) * 64, chance(i + 900) * 64];
    box(c, i % 3 ? '#0000001f' : '#ffcf9a12', x, y, 1 + chance(i + 77) * 3, 1);
  }
  return `url("${canvas.toDataURL()}")`;
}

/** A length of drive chain, to repeat along an edge. */
export function paintChain(): string {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [16, 6];
  const c = canvas.getContext('2d');
  if (!c) return 'none';
  for (const [x, y, w, h, color] of [
    [0, 1, 10, 4, '#120d09'],
    [1, 1, 8, 3, '#8f8676'],
    [1, 1, 8, 1, '#cfc5b0'],
    [9, 2, 7, 2, '#5b5346'],
    [2, 2, 2, 1, '#2c2620'],
    [6, 2, 2, 1, '#2c2620'],
  ] as const) {
    box(c, color, x, y, w, h);
  }
  return `url("${canvas.toDataURL()}")`;
}
