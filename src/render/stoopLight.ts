import * as THREE from 'three';

import { FACADES, frontWallRow, type BuildingInstance } from '../world/buildings.ts';
import { buildGroundPatch, groundPatchGeometry, type GroundPatchInput } from './pullOffDecal.ts';

/**
 * The stoop lamp's night light, without a real light. A point light per
 * shack would recompile every lit material whenever a shack streams in, so
 * the lamp is faked: the bulb and windows glow through the wall's emissive
 * map, a soft halo sprite hangs on the bulb, and an additive decal lays a
 * pool of warm light on the ground in front of the door.
 */

/** Pool radius on the ground, metres. */
export const POOL_RADIUS_M = 3.2;
/** Pool centre: this far out from the wall toward the road. */
const POOL_OUT_M = 1.5;
/** Pool centre along the wall: this far from the lamp toward the door. */
const POOL_TOWARD_DOOR_M = 0.3;
/** The pool stops just past the wall line; the lamp can't light behind it. */
const POOL_PAST_WALL_M = 0.1;
/** Above the pull-off, which sits at 0.04. */
const POOL_LIFT_M = 0.07;
const POOL_PX_PER_M = 8;
const HALO_SIZE_M = 1.3;
/** The bulb stands this far proud of the wall. */
export const BULB_OUT_M = 0.12;

const LAMP_RGB = [255, 168, 84] as const;
/** Peak added light at the pool's centre, 0–1 of `LAMP_RGB`. */
const POOL_PEAK = 0.9;
/** Brightness bands, so the pool reads as pixel art rather than a smooth gradient. */
const POOL_BANDS = 4;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export interface LightPoolTexture {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Road-local box the pool covers for one building. `x0`/`x1` are distances from the centreline. */
export function lightPoolPatch(
  b: BuildingInstance,
  rowSpacing: number,
): { rowStart: number; rowEnd: number; x0: number; x1: number; centreRow: number } {
  const { lampAlongM, doorAlongM } = FACADES[b.design];
  const poolAlong = lampAlongM + Math.sign(doorAlongM - lampAlongM) * POOL_TOWARD_DOOR_M;
  const centreRow = frontWallRow(b, rowSpacing, poolAlong);
  const cx = b.frontM - POOL_OUT_M;
  const rows = POOL_RADIUS_M / rowSpacing;
  return {
    centreRow,
    rowStart: centreRow - rows,
    rowEnd: centreRow + rows,
    x0: cx - POOL_RADIUS_M,
    x1: b.frontM + POOL_PAST_WALL_M,
  };
}

/**
 * The pool, painted in metres: u from the inner edge out to the wall, v
 * along the road. Every building's patch has the same shape relative to its
 * centre, so one texture serves them all. Light falls off with distance in
 * dithered bands; alpha stays full and the material's opacity fades it.
 */
export function paintLightPool(): LightPoolTexture {
  const spanX = POOL_RADIUS_M + POOL_OUT_M + POOL_PAST_WALL_M;
  const width = Math.ceil(spanX * POOL_PX_PER_M);
  const height = Math.ceil(2 * POOL_RADIUS_M * POOL_PX_PER_M);
  const data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    const along = ((j + 0.5) / height) * 2 * POOL_RADIUS_M - POOL_RADIUS_M;
    for (let i = 0; i < width; i++) {
      const dx = ((i + 0.5) / width) * spanX - POOL_RADIUS_M;
      const d = Math.hypot(dx, along) / POOL_RADIUS_M;
      const fall = d >= 1 ? 0 : (1 - d) ** 1.6;
      const dither = ((BAYER[(j % 4) * 4 + (i % 4)] ?? 0) + 0.5) / 16;
      const band = Math.min(POOL_BANDS, Math.floor(fall * POOL_BANDS + dither)) / POOL_BANDS;
      const k = (j * width + i) * 4;
      const level = band * POOL_PEAK;
      data[k] = Math.round(LAMP_RGB[0] * level);
      data[k + 1] = Math.round(LAMP_RGB[1] * level);
      data[k + 2] = Math.round(LAMP_RGB[2] * level);
      data[k + 3] = 255;
    }
  }
  return { data, width, height };
}

/** A small round glow for the bulb: bright core, two dithered rings. */
function paintHalo(): LightPoolTexture {
  const n = 16;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2);
      const dither = ((BAYER[(j % 4) * 4 + (i % 4)] ?? 0) + 0.5) / 16;
      const fall = d >= 1 ? 0 : (1 - d) ** 2;
      const band = Math.min(3, Math.floor(fall * 3 + dither)) / 3;
      const k = (j * n + i) * 4;
      data[k] = Math.round(255 * band);
      data[k + 1] = Math.round(214 * band);
      data[k + 2] = Math.round(150 * band);
      data[k + 3] = 255;
    }
  }
  return { data, width: n, height: n };
}

function pixelTexture(t: LightPoolTexture): THREE.DataTexture {
  const tex = new THREE.DataTexture(t.data, t.width, t.height);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fog would add its own colour to an additive glow. Fade to black instead,
 * so a distant lamp sinks into the mist rather than brightening it.
 */
function fogToBlack(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      THREE.ShaderChunk.fog_fragment.replace('fogColor', 'vec3( 0.0 )'),
    );
  };
}

export type LampInput = Omit<GroundPatchInput, 'side' | 'rowStart' | 'rowEnd' | 'x0' | 'x1'> & {
  building: BuildingInstance;
  /** Mesh-local position of the bulb. */
  bulb: THREE.Vector3Like;
};

/**
 * Shared materials for every shack's stoop light. Per building only the
 * pool's ground-hugging geometry and the halo sprite's position differ.
 */
export class StoopLights {
  private readonly poolMaterial: THREE.MeshBasicMaterial;
  private readonly haloMaterial: THREE.SpriteMaterial;
  private level = 0;

  constructor() {
    this.poolMaterial = new THREE.MeshBasicMaterial({
      map: pixelTexture(paintLightPool()),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    fogToBlack(this.poolMaterial);
    this.haloMaterial = new THREE.SpriteMaterial({
      map: pixelTexture(paintHalo()),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    fogToBlack(this.haloMaterial);
    this.setLevel(0);
  }

  /** 0 by day, 1 at night: `DayNightSample.lamps`. */
  setLevel(level: number): void {
    this.level = Math.max(0, Math.min(1, level));
    this.poolMaterial.opacity = this.level;
    this.haloMaterial.opacity = this.level;
    // Skip the draw calls entirely while the sun is up.
    this.poolMaterial.visible = this.level > 0.001;
    this.haloMaterial.visible = this.level > 0.001;
  }

  getLevel(): number {
    return this.level;
  }

  /** Pool and halo for one building, in its mesh frame. Children share materials: dispose only geometry. */
  make(input: LampInput): THREE.Object3D[] {
    const { building, bulb, ...frame } = input;
    const patch = lightPoolPatch(building, frame.rowSpacing);
    const pool = new THREE.Mesh(
      groundPatchGeometry(
        buildGroundPatch({ ...frame, ...patch, side: building.side, lift: POOL_LIFT_M }),
      ),
      this.poolMaterial,
    );
    pool.name = 'stoop-pool';
    pool.renderOrder = 2;
    pool.userData['sharedMaterial'] = true;
    const halo = new THREE.Sprite(this.haloMaterial);
    halo.name = 'stoop-halo';
    halo.position.set(bulb.x, bulb.y, bulb.z);
    halo.scale.set(HALO_SIZE_M, HALO_SIZE_M, 1);
    halo.renderOrder = 3;
    halo.userData['sharedMaterial'] = true;
    return [pool, halo];
  }

  dispose(): void {
    this.poolMaterial.map?.dispose();
    this.poolMaterial.dispose();
    this.haloMaterial.map?.dispose();
    this.haloMaterial.dispose();
  }
}
