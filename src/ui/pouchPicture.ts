import { ITEMS, ITEM_PX, type ItemKind } from '../inventory/items.ts';
import { volume, type Fill } from '../inventory/substances.ts';
import { textureOf } from './contentsPicture.ts';

/** Sprite pixels across a pouch with next to nothing in it, and across a full one. */
const [SLACK, FULL] = [20, 50];
const CLOTH = [206, 194, 170] as const;
const LINE = [78, 60, 40] as const;
const STRING = [142, 78, 44] as const;
/** How much of what is inside shows through the weave, at the most. */
const SHOWS = 0.72;

/** How far across the pouch is, in sprite pixels. It swells the way a ball does. */
export function pouchWidth(share: number): number {
  return Math.round(SLACK + (FULL - SLACK) * Math.cbrt(Math.min(1, Math.max(0, share))));
}

/**
 * A cloth gathered up and tied round what it has caught, bigger the more
 * there is, with the colour of it showing through where it is pulled tight.
 */
export function paintPouch(kind: ItemKind, fill: Fill): Uint8ClampedArray {
  const { w: across, h: down, capacityMl = 1 } = ITEMS[kind];
  const [w, h] = [across * ITEM_PX, down * ITEM_PX];
  const out = new Uint8ClampedArray(w * h * 4);
  const wide = pouchWidth(volume(fill) / capacityMl) / 2;
  const tall = wide * 0.86;
  const [cx, cy] = [(w - 1) / 2, h - 3 - tall];
  const neck = Math.round(cy - tall * 0.92);
  const ears = Math.max(8, Math.min(13, neck - 1));
  const inside = textureOf(fill);

  /** How far in from the edge a spot is, 0 to 1, or less than 0 when outside. */
  const depth = (x: number, y: number): number => {
    const ball = 1 - Math.hypot((x - cx) / wide, (y - cy) / tall);
    const up = neck - y;
    if (up < -4 || up > ears) return ball;
    // Pinched at the string, then flaring out in points.
    const point = Math.abs(((x - cx + 40) % 8) - 4) * 0.9;
    const half = 4 + Math.abs(up) * 0.75;
    const top = up <= ears - point ? 1 - Math.abs(x - cx) / half : -1;
    return Math.max(ball, top);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const deep = depth(x, y);
      if (deep < 0) continue;
      const edge = [depth(x - 1, y), depth(x + 1, y), depth(x, y - 1), depth(x, y + 1)].some(
        (d) => d < 0,
      );
      const tied = Math.abs(y - neck) <= 1;
      const lit = Math.min(16, -((x - cx) / wide) * 14 - ((y - cy) / tall) * 20);
      const pleat = y < neck + tall * 0.7 ? Math.sin((x - cx) * 1.1) * 13 : 0;
      const weave = (x + y) % 2 === 0 ? 5 : -5;
      const tight = y > neck + 3 ? Math.min(SHOWS, deep * 1.9) : 0;
      const stuff = inside(x, y);
      const flat = tied ? STRING : CLOTH;
      const color = edge
        ? LINE
        : flat.map((c, i) => c * (1 - tight) + (stuff[i] ?? 0) * tight + lit + pleat + weave);
      out.set([color[0] ?? 0, color[1] ?? 0, color[2] ?? 0, 255], (y * w + x) * 4);
    }
  }
  return out;
}

export function pouchPicture(kind: ItemKind, fill: Fill): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ITEMS[kind].w * ITEM_PX;
  canvas.height = ITEMS[kind].h * ITEM_PX;
  const picture = new ImageData(canvas.width, canvas.height);
  picture.data.set(paintPouch(kind, fill));
  canvas.getContext('2d')?.putImageData(picture, 0, 0);
  return canvas;
}
