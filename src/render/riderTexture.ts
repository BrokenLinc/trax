import * as THREE from 'three';

import { loadColorTexture } from './loadTexture.ts';
import {
  GEAR_PIECES,
  GEAR_URLS,
  NO_GEAR,
  RIDER_BASE_URL,
  gearLayers,
  type GearPiece,
  type RiderGear,
} from './riderGear.ts';

/**
 * The rider and their gear, flattened into one texture. It is redrawn only
 * when the gear changes, so a loaded bike costs the same per frame as an
 * empty one, and the layers can't sort against each other.
 */
export class RiderTexture {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private readonly base: THREE.Texture;
  private readonly layers: Record<GearPiece, THREE.Texture>;
  private gear: RiderGear = { ...NO_GEAR };

  constructor() {
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    // Every piece loads up front, so picking one up never waits on the network.
    const load = (url: string): THREE.Texture =>
      loadColorTexture(url, (tex) => {
        if (tex.image) this.redraw();
      });
    this.base = load(RIDER_BASE_URL);
    this.layers = Object.fromEntries(
      GEAR_PIECES.map((piece) => [piece, load(GEAR_URLS[piece])]),
    ) as Record<GearPiece, THREE.Texture>;
  }

  getGear(): RiderGear {
    return { ...this.gear };
  }

  setGear(gear: Partial<RiderGear>): void {
    this.gear = { ...this.gear, ...gear };
    this.redraw();
  }

  /** Width over height, or null until the rider has loaded. */
  aspect(): number | null {
    const image = this.base.image as HTMLImageElement | undefined;
    return image?.width ? image.width / image.height : null;
  }

  dispose(): void {
    this.texture.dispose();
    this.base.dispose();
    for (const piece of GEAR_PIECES) this.layers[piece].dispose();
  }

  private redraw(): void {
    // The first loads can land while the constructor is still filling these in.
    const base = (this.base as THREE.Texture | undefined)?.image as HTMLImageElement | undefined;
    if (!base?.width) return;
    if (this.canvas.width !== base.width || this.canvas.height !== base.height) {
      this.canvas.width = base.width;
      this.canvas.height = base.height;
      // A texture's GPU storage is fixed at its first upload; drop it so the new size takes.
      this.texture.dispose();
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('rider: no 2d context');
    ctx.clearRect(0, 0, base.width, base.height);
    ctx.drawImage(base, 0, 0);
    for (const piece of gearLayers(this.gear)) {
      const image = this.layers[piece].image as HTMLImageElement | undefined;
      if (image?.width) ctx.drawImage(image, 0, 0);
    }
    this.texture.needsUpdate = true;
  }
}
