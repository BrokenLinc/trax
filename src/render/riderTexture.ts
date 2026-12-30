import * as THREE from 'three';

import { ITEMS, itemUrl, type ItemKind } from '../inventory/items.ts';
import { PLATE_TEXT, paintPlate } from './licensePlate.ts';
import { loadColorTexture } from './loadTexture.ts';
import {
  GEAR_PIECES,
  GEAR_URLS,
  NO_GEAR,
  RIDER_BASE_URL,
  RIDER_HAIR_URL,
  gearLayers,
  type GearPiece,
  type RiderGear,
} from './riderGear.ts';
import { RiderMotion, paintHair, paintTread, tyreLight, type Pixels } from './riderMotion.ts';

/** Where things hang on the picture: off each end of the bars, and under the plate. In pixels. */
const HOOKS = [
  { x: 8, y: 49 },
  { x: 33, y: 83 },
  { x: 58, y: 49 },
] as const;
/** Pixels to one of an item's squares. */
const HUNG_PX = 4;
/** How far the foot of a hanging thing goes, in pixels: on a rough road, and in a turn. */
const SWING = { shake: 1.6, lean: 14 } as const;
const SWING_RATE = 9;

/**
 * The rider and their gear, flattened into one texture, so the layers can't
 * sort against each other. The still parts are stacked once, when the gear
 * changes; the moving hair and tyre are painted over a copy of that.
 */
export class RiderTexture {
  readonly texture: THREE.CanvasTexture;
  readonly motion = new RiderMotion();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base: THREE.Texture;
  private readonly layers: Record<GearPiece, THREE.Texture>;
  private readonly hair: THREE.Texture;
  private hairPixels: Pixels | null = null;
  private still: ImageData | null = null;
  private frame: ImageData | null = null;
  private light = new Float32Array(0);
  private gear: RiderGear = { ...NO_GEAR };

  /** What is on each hook, drawn small, or null. */
  private hung: Array<ImageData | null> = [];
  private hungKey = '';
  private swing = 0;
  private swung = 0;

  constructor() {
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('rider: no 2d context');
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    // Every piece loads up front, so picking one up never waits on the network.
    const load = (url: string): THREE.Texture =>
      loadColorTexture(url, (tex) => {
        if (tex.image) this.stack();
      });
    this.base = load(RIDER_BASE_URL);
    this.hair = load(RIDER_HAIR_URL);
    this.layers = Object.fromEntries(
      GEAR_PIECES.map((piece) => [piece, load(GEAR_URLS[piece])]),
    ) as Record<GearPiece, THREE.Texture>;
  }

  getGear(): RiderGear {
    return { ...this.gear };
  }

  setGear(gear: Partial<RiderGear>): void {
    this.gear = { ...this.gear, ...gear };
    this.stack();
  }

  /** Hang things off the bike: left, behind and right. */
  setHung(kinds: ReadonlyArray<ItemKind | null>): void {
    const key = kinds.join();
    if (key === this.hungKey) return;
    this.hungKey = key;
    this.hung = kinds.map(() => null);
    kinds.forEach((kind, i) => {
      if (!kind) return;
      const image = new Image();
      image.onload = () => {
        if (this.hungKey !== key) return;
        this.hung[i] = shrink(image, ITEMS[kind].w * HUNG_PX, ITEMS[kind].h * HUNG_PX);
        this.paint();
      };
      image.onerror = () =>
        console.warn(`[rider] ${image.src} would not load, so nothing hangs there`);
      image.src = itemUrl(kind);
    });
    this.paint();
  }

  /** Move the hair, the wheel and whatever is hung on. `speed` in rows/s, `lean` in radians. */
  animate(dt: number, speed: number, rowSpacing: number, lean = 0): void {
    this.swing += dt * SWING_RATE * Math.min(1, Math.abs(speed) / 4);
    const rough = Math.min(1, Math.abs(speed) / 8);
    const swung = Math.round(Math.sin(this.swing) * SWING.shake * rough - lean * SWING.lean);
    const moved = swung !== this.swung && this.hung.some((h) => h !== null);
    this.swung = swung;
    if (this.motion.step(dt, speed, rowSpacing) || moved) this.paint();
  }

  /** Width over height, or null until the rider has loaded. */
  aspect(): number | null {
    const image = this.base.image as HTMLImageElement | undefined;
    return image?.width ? image.width / image.height : null;
  }

  dispose(): void {
    this.texture.dispose();
    this.base.dispose();
    this.hair.dispose();
    for (const piece of GEAR_PIECES) this.layers[piece].dispose();
  }

  /** Flatten everything that doesn't move, and read back what the moving parts need. */
  private stack(): void {
    // The first loads can land while the constructor is still filling these in.
    const base = (this.base as THREE.Texture | undefined)?.image as HTMLImageElement | undefined;
    if (!base?.width) return;
    if (this.canvas.width !== base.width || this.canvas.height !== base.height) {
      this.canvas.width = base.width;
      this.canvas.height = base.height;
      // A texture's GPU storage is fixed at its first upload; drop it so the new size takes.
      this.texture.dispose();
    }
    const { width, height } = base;
    const ctx = this.ctx;
    const read = (image: HTMLImageElement): ImageData => {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, width, height);
    };
    const hair = (this.hair as THREE.Texture | undefined)?.image as HTMLImageElement | undefined;
    if (!this.hairPixels && hair?.width) this.hairPixels = read(hair);
    const bike = read(base);
    this.light = tyreLight(bike);
    paintPlate(bike, PLATE_TEXT);
    ctx.putImageData(bike, 0, 0);
    for (const piece of gearLayers(this.gear)) {
      const image = this.layers[piece].image as HTMLImageElement | undefined;
      if (image?.width) ctx.drawImage(image, 0, 0);
    }
    this.still = ctx.getImageData(0, 0, width, height);
    this.frame = ctx.createImageData(width, height);
    this.paint();
  }

  private paint(): void {
    const { still, frame, motion } = this;
    if (!still || !frame) return;
    const { hair, hairStrength, wheel, treadContrast } = motion.params;
    frame.data.set(still.data);
    if (wheel) paintTread(frame, this.light, motion.rolled, motion.smear, treadContrast);
    if (this.hairPixels) {
      paintHair(frame, this.hairPixels, hair ? motion.hair : null, hairStrength);
    }
    this.hung.forEach((thing, i) => {
      const hook = HOOKS[i];
      if (thing && hook) hang(frame, thing, hook, this.swung);
    });
    this.ctx.putImageData(frame, 0, 0);
    this.texture.needsUpdate = true;
  }
}

/** A picture drawn down to so many pixels, with hard edges. */
function shrink(image: HTMLImageElement, w: number, h: number): ImageData | null {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, 0, 0, w, h);
  const small = c.getImageData(0, 0, w, h);
  for (let p = 3; p < small.data.length; p += 4)
    small.data[p] = (small.data[p] ?? 0) > 100 ? 255 : 0;
  return small;
}

/** Lay a thing over the frame from a hook down, its foot `swung` pixels to one side. */
export function hang(
  frame: Pixels,
  thing: Pixels,
  at: { x: number; y: number },
  swung: number,
): void {
  for (let y = 0; y < thing.height; y++) {
    const shift = Math.round((swung * y) / thing.height);
    for (let x = 0; x < thing.width; x++) {
      const from = (y * thing.width + x) * 4;
      const [tx, ty] = [at.x - (thing.width >> 1) + x + shift, at.y + y];
      if (!thing.data[from + 3] || tx < 0 || tx >= frame.width || ty >= frame.height) continue;
      const to = (ty * frame.width + tx) * 4;
      for (let i = 0; i < 4; i++) frame.data[to + i] = thing.data[from + i] ?? 0;
    }
  }
}
