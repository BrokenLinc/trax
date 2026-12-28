import { posed, type Pose } from '../inventory/inventory.ts';
import { ITEMS, ITEM_PX, itemUrl, type ItemKind } from '../inventory/items.ts';
import {
  DOUGH,
  SUBSTANCES,
  fluff,
  parts,
  strength,
  thickness,
  volume,
  type Fill,
} from '../inventory/substances.ts';

/** Sprite pixels of a container left showing all round its insides, and of a slim one. */
const RIM = 5;
const SLIM_RIM = 4;
/** How much higher powder heaps in the middle than at the sides, sprite pixels. */
const HEAP = 5;
/** A dough stands taller than powder does, by this much. */
const LUMP = 2.4;
/** Shares of flour between which a mixture goes from lying flat to standing in a lump. */
const [SAGS, STANDS] = [0.35, 0.75];
/** The least that shows, so a spoonful in a gas can still can be seen. */
const LEAST = 0.05;
/** How dark the hollow above the contents is, 0 to 255. */
const HOLLOW = [16, 12, 9, 150] as const;
/** A gauge's is darker still, to be read at a glance. */
const GAUGE_HOLLOW = [16, 12, 9, 215] as const;

/** A steady random number, 0 to 1, for a place. */
function chance(x: number, y: number, salt: number): number {
  const n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt, 2147483647);
  return ((Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) % 10007) / 10007;
}

type Color = [number, number, number];

/**
 * Where a pixel falls on a lump, 0 in the middle to 1 at its edge and more
 * beyond, and which lump. They lie in rows, each nudged out of line.
 */
function lumpAt(x: number, y: number, size: number): { out: number; lit: number; pick: number } {
  const [wide, tall] = [size + 2, size];
  const row = Math.floor(y / tall);
  const over = x + (row % 2) * (wide >> 1);
  const col = Math.floor(over / wide);
  const nudge = (salt: number): number => Math.round((chance(col, row, salt) - 0.5) * 2);
  const u = (over - col * wide - (wide - 1) / 2 - nudge(11)) / (wide / 2);
  const v = (y - row * tall - (tall - 1) / 2 - nudge(13)) / (tall / 2);
  return { out: Math.hypot(u, v), lit: -(u + v), pick: chance(col, row, 7) };
}

/** Water by how strong the tea in it is, from none to as dark as it gets. */
const TEA_COLORS: ReadonlyArray<readonly [strength: number, color: Color]> = [
  [0, [...SUBSTANCES.water.color]],
  [0.12, [178, 170, 118]],
  [0.35, [206, 150, 66]],
  [1, [158, 76, 28]],
  [3, [66, 28, 16]],
];

export function teaColor(strong: number): Color {
  const next = TEA_COLORS.findIndex(([at]) => at >= strong);
  const [to, high] = TEA_COLORS[next] ?? TEA_COLORS[TEA_COLORS.length - 1] ?? [0, [0, 0, 0]];
  const [from, low] = TEA_COLORS[next - 1] ?? [to, high];
  const t = to > from ? (strong - from) / (to - from) : 1;
  return [0, 1, 2].map((c) => (low[c] ?? 0) + ((high[c] ?? 0) - (low[c] ?? 0)) * t) as Color;
}

/** What can be seen of a mixture. What has dissolved can't be. */
function visible(fill: Fill) {
  return parts(fill).map(([id, ml]) => {
    const { color, loose, thickens, lump, tint, dissolves } = { ...PLAIN, ...SUBSTANCES[id] };
    return {
      color: id === 'water' ? teaColor(strength(fill)) : color,
      ml: Math.max(0, ml - dissolves * (fill.water ?? 0)),
      loose,
      thickens,
      lump,
      tint,
    };
  });
}

const PLAIN = { loose: false, thickens: false, lump: 0, tint: 1, dissolves: 0 };

/** The colour of a mixture at each pixel: liquids blend, and what stays loose shows as flecks. */
export function textureOf(fill: Fill): (x: number, y: number) => Color {
  const all = visible(fill);
  const runs = all.some((s) => !s.loose);
  const lumps = all.filter((s) => s.lump > 0);
  const flecks = all.filter((s) => s.loose && !s.lump && !(runs && s.thickens));
  const blend = all.filter((s) => !flecks.includes(s) && !lumps.includes(s));
  const total = all.reduce((sum, s) => sum + s.ml, 0);
  const rest = total - lumps.reduce((sum, s) => sum + s.ml, 0);
  const smooth = blend.reduce((sum, s) => sum + s.ml * s.tint, 0);
  const base = [0, 1, 2].map((c) =>
    smooth > 0 ? blend.reduce((sum, s) => sum + (s.color[c] ?? 0) * s.ml * s.tint, 0) / smooth : 0,
  );
  const thick = thickness(fill);
  const airy = fluff(fill);
  const [biggest] = [...lumps].sort((a, b) => b.ml - a.ml);
  const shaded = ([r, g, b]: readonly [number, number, number], by: number): Color => [
    r + by,
    g + by,
    b + by,
  ];
  return (x, y) => {
    if (biggest) {
      // Pieces of every sort lie in the same rows, so none hides another.
      const { out, lit, pick } = lumpAt(x, y, biggest.lump);
      let from = 0;
      for (const { color, ml } of lumps) {
        const within = (pick * total - from) / ml;
        from += ml;
        if (within < 0 || within >= 1) continue;
        if (out <= 1) return shaded(color, within * 30 + lit * 26 - (out > 0.8 ? 34 : 0));
        // Nothing between them but shadow.
        if (rest === 0) return shaded([color[0] * 0.5, color[1] * 0.45, color[2] * 0.45], 0);
      }
    }
    // Flecks are two pixels across in a liquid, and fine when packed dry.
    const size = runs ? 2 : 1;
    let pick = chance(Math.floor(x / size), Math.floor(y / size), 7) * rest;
    for (const { color, ml } of flecks) {
      pick -= ml;
      if (pick < 0) return shaded(color, (chance(x, y, 3) - 0.5) * 44);
    }
    // Folds in a dough, then crumbs as it dries out.
    const folds =
      thick < DOUGH && airy < 0.4 ? 0 : Math.sin(x * 0.21 + Math.sin(y * 0.3) * 1.6) * 9;
    const crumb = chance(x >> 1, y >> 1, 5) < (thick - DOUGH) * 1.4 ? -26 : 0;
    const wave = Math.sin(y * 0.12) * 4;
    return shaded([base[0] ?? 0, base[1] ?? 0, base[2] ?? 0], wave + folds + crumb);
  };
}

/** Where a container is hollow: its largest solid part under the neck, less a rim. */
export function insides(
  alpha: (x: number, y: number) => boolean,
  w: number,
  h: number,
  top: number,
  rim: number,
) {
  const deep = new Uint8Array(w * h);
  for (let y = top; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let solid = true;
      for (let v = y - rim; solid && v <= y + rim; v++) {
        for (let u = x - rim; solid && u <= x + rim; u++) {
          solid = u >= 0 && v >= 0 && u < w && v < h && alpha(u, v);
        }
      }
      if (solid) deep[y * w + x] = 1;
    }
  }
  let best: number[] = [];
  for (let start = 0; start < deep.length; start++) {
    if (!deep[start]) continue;
    const found = [start];
    deep[start] = 0;
    for (let i = 0; i < found.length; i++) {
      const p = found[i] ?? 0;
      const x = p % w;
      for (const next of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (next < 0 || next >= deep.length || !deep[next]) continue;
        deep[next] = 0;
        found.push(next);
      }
    }
    if (found.length > best.length) best = found;
  }
  return best;
}

export interface Contents {
  fill: Fill | null;
  /** What it is about to hold. Left out when nothing is about to happen. */
  after?: Fill | null;
}

/**
 * A see-through view of what is in a container, to lay over its sprite. The
 * level stays flat however the container is turned. What is about to come or
 * go is a checkered band between the two levels. Nothing at all when empty,
 * unless it is a gauge.
 */
export function paintContents(
  sprite: Uint8ClampedArray,
  kind: ItemKind,
  pose: Pose,
  { fill, after = fill }: Contents,
): Uint8ClampedArray {
  const { w: across, h: down, capacityMl = 0, insideTop = 0 } = ITEMS[kind];
  const { gauge = false, rim = Math.min(across, down) > 2 ? RIM : SLIM_RIM } = ITEMS[kind];
  const [w, h] = [across * ITEM_PX, down * ITEM_PX];
  const out = new Uint8ClampedArray(w * h * 4);
  const [now, next] = [volume(fill), volume(after)];
  if (capacityMl === 0 || (now + next === 0 && !gauge)) return out;

  const hollow = insides((x, y) => (sprite[(y * w + x) * 4 + 3] ?? 0) > 0, w, h, insideTop, rim);
  /** Where each pixel ends up on screen. */
  const seen = (p: number) => posed(p % w, Math.floor(p / w), w, h, pose);
  const along = (p: number): number => seen(p).x;
  const span = hollow.map(along);
  const [from, to] = [Math.min(...span), Math.max(...span)];
  const stuff = after && next > 0 ? after : fill;
  const loose = stuff !== null && parts(stuff).every(([id]) => SUBSTANCES[id].loose);
  const thick = thickness(stuff);
  const flour = Math.min(1, Math.max(0, (thick - SAGS) / (STANDS - SAGS)));
  // Whipped cream stands up too.
  const stands = Math.max(flour, fluff(stuff));
  /** Liquid lies flat; powder settles in one low, rounded heap, and dough in a taller one. */
  const heap = Math.min(HEAP, (to - from) / 6) * (loose ? 1 : stands * LUMP);
  const swell = (p: number): number => {
    if (heap === 0) return 0;
    const across = (along(p) - from) / Math.max(1, to - from);
    return Math.round(heap * Math.sin(Math.PI * across) ** 2);
  };
  const height = new Map(hollow.map((p) => [p, seen(p).y + swell(p)]));
  const lowest = [...hollow].sort((a, b) => (height.get(b) ?? 0) - (height.get(a) ?? 0));
  const reach = (ml: number): number =>
    ml === 0 ? 0 : Math.round(lowest.length * Math.min(1, Math.max(LEAST, ml / capacityMl)));
  // A level sits at one height all the way across, at whichever row comes closest.
  const heights = lowest.map((p) => height.get(p) ?? 0);
  const level = (ml: number): number => {
    const count = reach(ml);
    const at = heights[count - 1];
    if (at === undefined) return Infinity;
    const [below, above] = [heights.indexOf(at), heights.lastIndexOf(at) + 1];
    return below > 0 && count - below < above - count ? at + 1 : at;
  };
  const [sure, likely] = [level(Math.min(now, next)), level(Math.max(now, next))];

  const light = (p: number): number =>
    ((sprite[p * 4] ?? 0) + (sprite[p * 4 + 1] ?? 0) + (sprite[p * 4 + 2] ?? 0)) / 3;
  const usual = hollow.reduce((sum, p) => sum + light(p), 0) / Math.max(1, hollow.length);
  const inside = stuff ? textureOf(stuff) : null;
  const passing = (next > now ? after : fill) ?? stuff;
  const band = passing ? textureOf(passing) : null;
  const shiny = parts(stuff).some(([id, ml]) => SUBSTANCES[id].sheen && ml > volume(stuff) * 0.15);

  for (const p of hollow) {
    const [x, y] = [p % w, Math.floor(p / w)];
    const at = height.get(p) ?? 0;
    const solid = at >= sure;
    const ghost = !solid && at >= likely && ((x >> 1) + (y >> 1)) % 2 === 0;
    const texture = solid ? inside : ghost ? band : null;
    if (!texture) {
      out.set(gauge ? GAUGE_HOLLOW : HOLLOW, p * 4);
      continue;
    }
    let [r, g, b] = texture(x, y);
    // The container's own light and shade carry through, so it still looks round.
    // Only a little, or a label's stripes would show in the contents.
    const shade = Math.min(1.12, Math.max(0.85, 0.75 + (0.25 * light(p)) / Math.max(1, usual)));
    [r, g, b] = [r * shade, g * shade, b * shade];
    if (solid && at - sure < 2 && !loose && stands < 0.6) {
      if (shiny) {
        const hue = along(p) * 0.35;
        r += 70 * Math.sin(hue) + 30;
        g += 70 * Math.sin(hue + 2.1) + 30;
        b += 70 * Math.sin(hue + 4.2) + 30;
      } else [r, g, b] = [r + 55, g + 55, b + 55];
    }
    out.set([r, g, b, 255], p * 4);
  }
  return out;
}

const sprites = new Map<ItemKind, Promise<Uint8ClampedArray>>();
const ready = new Map<ItemKind, Uint8ClampedArray>();

function spritePixels(kind: ItemKind): Promise<Uint8ClampedArray> {
  let pixels = sprites.get(kind);
  if (!pixels) {
    const img = new Image();
    img.src = itemUrl(kind);
    pixels = img.decode().then(() => {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d canvas');
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      ready.set(kind, data);
      return data;
    });
    sprites.set(kind, pixels);
  }
  return pixels;
}

/** Load what is needed, so contents show with the first frame of the screen. */
export function loadContentsArt(kinds: readonly ItemKind[]): void {
  for (const kind of kinds) if (ITEMS[kind].capacityMl) spritePixels(kind).catch(() => undefined);
}

/** Finished views, oldest first. The screen redraws everything on each press, mostly unchanged. */
const painted = new Map<string, ImageData>();
const PAINTED_MOST = 64;

function view(
  sprite: Uint8ClampedArray,
  kind: ItemKind,
  pose: Pose,
  contents: Contents,
): ImageData {
  const key = JSON.stringify([kind, pose.turn, pose.flipped, contents]);
  const known = painted.get(key);
  if (known) return known;
  const picture = new ImageData(ITEMS[kind].w * ITEM_PX, ITEMS[kind].h * ITEM_PX);
  picture.data.set(paintContents(sprite, kind, pose, contents));
  const [oldest] = painted.keys();
  if (painted.size >= PAINTED_MOST && oldest !== undefined) painted.delete(oldest);
  painted.set(key, picture);
  return picture;
}

/** The see-through view as a canvas the size of the sprite. */
export function contentsPicture(kind: ItemKind, pose: Pose, contents: Contents): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ITEMS[kind].w * ITEM_PX;
  canvas.height = ITEMS[kind].h * ITEM_PX;
  const paint = (sprite: Uint8ClampedArray): void => {
    canvas.getContext('2d')?.putImageData(view(sprite, kind, pose, contents), 0, 0);
  };
  const sprite = ready.get(kind);
  if (sprite) paint(sprite);
  else spritePixels(kind).then(paint, () => undefined);
  return canvas;
}
