import sharp, { type Region } from 'sharp';

import { artSource } from './artSource.ts';

/** How far a picture may be stretched one way to fill its box better. */
const MAX_STRETCH = 1.3;
/**
 * `shave`: raw pixels taken off the outline, where the backdrop's magenta
 * bleeds in. `cover`: how much of a pixel a picture must fill to keep it.
 */
const SOLID = { shave: 2, cover: 120 };
/** Rods and wires would vanish under the usual rules. */
const THIN = { shave: 1, cover: 60 };

function clearBackdrop(data: Uint8Array, width: number, height: number, shave: number): void {
  const bare = new Uint8Array(width * height);
  for (let p = 0; p < bare.length; p++) {
    const [r, g, b] = [data[p * 4] ?? 0, data[p * 4 + 1] ?? 0, data[p * 4 + 2] ?? 0];
    if (Math.min(r, b) - g > 60 && Math.abs(r - b) < 90) bare[p] = 1;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!bare[y * width + x]) continue;
      for (let v = Math.max(0, y - shave); v <= Math.min(height - 1, y + shave); v++) {
        for (let u = Math.max(0, x - shave); u <= Math.min(width - 1, x + shave); u++) {
          data[(v * width + u) * 4 + 3] = 0;
        }
      }
    }
  }
}

function bounds(data: Uint8Array, width: number, height: number): Region {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let p = 0; p < width * height; p++) {
    if (!data[p * 4 + 3]) continue;
    const x = p % width;
    const y = Math.floor(p / width);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) throw new Error('nothing found in its part of the sheet');
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

export interface CutPicture {
  /** RGBA with hard edges and 5-bit colour, like every other sprite. */
  data: Buffer;
  width: number;
  height: number;
}

/**
 * Cut one picture off a raw sheet's flat magenta backdrop and shrink it to
 * fit a box. `cell` is its part of the sheet as fractions, 0 to 1, and `tilt`
 * the degrees clockwise that would set it straight.
 */
export async function cutPicture(
  src: string,
  cell: { x0: number; y0: number; x1: number; y1: number },
  roomW: number,
  roomH: number,
  { thin = false, tilt = 0 }: { thin?: boolean; tilt?: number } = {},
): Promise<CutPicture> {
  const { shave, cover } = thin ? THIN : SOLID;
  const meta = await sharp(artSource(src)).metadata();
  const [W, H] = [meta.width ?? 0, meta.height ?? 0];
  const left = Math.floor(cell.x0 * W);
  const top = Math.floor(cell.y0 * H);
  const w = Math.floor(cell.x1 * W) - left;
  const h = Math.floor(cell.y1 * H) - top;
  const { data } = await sharp(artSource(src))
    .extract({ left, top, width: w, height: h })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  clearBackdrop(data, w, h, shave);
  const straight = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .rotate(tilt, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [across, down] = [straight.info.width, straight.info.height];
  const box = bounds(straight.data, across, down);
  const scale = Math.min(roomW / box.width, roomH / box.height);
  const width = Math.round(Math.min(roomW, box.width * scale * MAX_STRETCH));
  const height = Math.round(Math.min(roomH, box.height * scale * MAX_STRETCH));
  const small = await sharp(straight.data, { raw: { width: across, height: down, channels: 4 } })
    .extract(box)
    .resize(width, height, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer();
  const step = 255 / 31;
  for (let i = 0; i < small.length; i += 4) {
    small[i + 3] = (small[i + 3] ?? 0) > cover ? 255 : 0;
    for (let c = 0; c < 3; c++)
      small[i + c] = Math.round(Math.round((small[i + c] ?? 0) / step) * step);
  }
  return { data: small, width, height };
}
