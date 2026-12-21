import * as THREE from 'three';

import { makeNoise2D } from '../world/noise.ts';

/** Texels per side of the rock tile. Small on purpose: the frame is pixel art. */
export const ROCK_TEXTURE_SIZE = 64;

/** World metres per repeat of the rock tile, along the road and up the face. */
export const ROCK_TILE_METRES = 18;

type Rgb = readonly [number, number, number];

/**
 * Warm sandstone to cool basalt, light to dark. Golden-hour key light
 * pushes these toward ochre, so the base stays a little desaturated.
 */
const STRATA: readonly Rgb[] = [
  [178, 156, 128],
  [156, 132, 106],
  [134, 116, 98],
  [118, 104, 92],
  [146, 128, 108],
  [102, 92, 84],
];
const CRACK: Rgb = [62, 56, 54];
const LICHEN: Rgb = [128, 132, 92];

/**
 * RGBA texels for a cliff face: horizontal strata bands whose edges wander,
 * a few vertical joints, and lichen on the upper lips of the ledges.
 * Tiles in both directions. V runs up the face.
 */
export function paintRockFace(size = ROCK_TEXTURE_SIZE, seed = 'rock-face'): Uint8Array {
  const noise = makeNoise2D(seed);
  const data = new Uint8Array(size * size * 4);
  const bands = 7;
  // Sampling noise on a circle makes the wander tile seamlessly in U.
  const wrapped = (u: number, v: number, freq: number, salt: number): number => {
    const a = (u / size) * Math.PI * 2;
    const r = (size / (Math.PI * 2)) * freq;
    return noise(Math.cos(a) * r + salt, Math.sin(a) * r + v * freq);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wobble = wrapped(x, 0, 0.12, 3.1) * 1.6 + wrapped(x, y, 0.4, 9.7) * 0.5;
      const bandPos = (((y + wobble) / size) * bands + bands) % bands;
      const band = Math.floor(bandPos);
      const inBand = bandPos - band;
      const base = STRATA[band % STRATA.length] ?? STRATA[0] ?? [128, 128, 128];
      const grain = wrapped(x, y, 0.9, 21.3) * 10;
      // Each band is lit on its top lip and shadowed under its overhang.
      const lip = inBand > 0.82 ? 14 : inBand < 0.12 ? -22 : 0;
      let rgb: [number, number, number] = [
        base[0] + grain + lip,
        base[1] + grain + lip,
        base[2] + grain + lip,
      ];
      const joint = Math.abs(wrapped(x, Math.floor(bandPos) * 7, 0.55, 40.2));
      if (joint < 0.05) rgb = [...CRACK];
      else if (inBand > 0.86 && wrapped(x, y, 0.3, 61.7) > 0.25) rgb = [...LICHEN];
      const i = ((size - 1 - y) * size + x) * 4;
      data[i] = clampByte(rgb[0]);
      data[i + 1] = clampByte(rgb[1]);
      data[i + 2] = clampByte(rgb[2]);
      data[i + 3] = 255;
    }
  }
  return data;
}

export function createRockTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(paintRockFace(), ROCK_TEXTURE_SIZE, ROCK_TEXTURE_SIZE);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * How much of a vertex is rock, from its unit normal's vertical part.
 * Flat ground and the gentle forest sidehill stay soil; the coast and
 * alpine faces go to bare rock.
 */
export function rockWeight(normalY: number): number {
  const up = Math.abs(normalY);
  const t = Math.min(1, Math.max(0, (ROCK_FLAT_COS - up) / (ROCK_FLAT_COS - ROCK_STEEP_COS)));
  return t * t * (3 - 2 * t);
}

/** cos 38°: shallower than this is all soil. */
const ROCK_FLAT_COS = 0.79;
/** cos 55°: steeper than this is all rock. */
const ROCK_STEEP_COS = 0.57;

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}
