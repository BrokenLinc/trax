import * as THREE from 'three';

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

  /** Move the hair and the wheel on. `speed` in rows/s. */
  animate(dt: number, speed: number, rowSpacing: number): void {
    if (this.motion.step(dt, speed, rowSpacing)) this.paint();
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
    this.ctx.putImageData(frame, 0, 0);
    this.texture.needsUpdate = true;
  }
}
