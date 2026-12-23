import * as THREE from 'three';

import { loadColorTexture } from './loadTexture.ts';

/** World metres per repeat of the rock tile, along the road and up the face. */
export const ROCK_TILE_METRES = 22;

const ROCK_URL = '/textures/rock-face.png';

export function createRockTexture(): THREE.Texture {
  return loadColorTexture(ROCK_URL, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    if (tex.image) tex.needsUpdate = true;
  });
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
