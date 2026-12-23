import * as THREE from 'three';

/**
 * Baked shadows on the ground, top-down in road-local X × absolute row.
 *
 * The world root only shears X with Z, so a direction in the road-local
 * frame is the same direction in the world: the sun's shadow vector holds
 * everywhere along the road and one mask serves every chunk. Rows wrap
 * around a ring of `SHADOW_PERIOD_ROWS`, longer than the streamed window,
 * so a chunk's rows always land in slots no loaded chunk is using.
 */

/** Metres either side of the centreline the mask covers. Past this the fog hides shadows. */
export const SHADOW_HALF_WIDTH_M = 64;
/** Mask texels per metre across the road. */
const TEXELS_PER_M = 2;
/** Mask texels per row along the road. */
const TEXELS_PER_ROW = 2;
/** Rows in the ring. The streamer keeps far fewer than this loaded. */
export const SHADOW_PERIOD_ROWS = 512;

const MASK_W = SHADOW_HALF_WIDTH_M * 2 * TEXELS_PER_M;
const MASK_H = SHADOW_PERIOD_ROWS * TEXELS_PER_ROW;

/** No shadow is longer than this, however low the sun. */
const MAX_SHADOW_M = 42;

/** Something standing on the ground that casts a shadow. */
export type ShadowCaster =
  | {
      kind: 'tree';
      row: number;
      localX: number;
      height: number;
      /** Crown width, metres. */
      width: number;
    }
  | {
      kind: 'box';
      rowStart: number;
      rowEnd: number;
      xMin: number;
      xMax: number;
      height: number;
    };

/** The sun as the mask needs it: where shadows point and how long they are per metre of height. */
export interface ShadowSun {
  /** Unit horizontal direction shadows fall, in road-local X and world Z. */
  dirX: number;
  dirZ: number;
  /** Shadow length per metre of caster height: 1 / tan(elevation). */
  lengthPerM: number;
  /** 0 with the sun down, 1 in full sun. */
  strength: number;
}

/**
 * Shadow direction and length from the sun light's position (it shines
 * from there toward the origin) and the sun's true elevation, which is
 * lower than the light: the rig props the light up so hills stay lit.
 */
export function shadowSunFrom(
  light: { x: number; z: number },
  sunElevation: number,
  intensity: number,
): ShadowSun {
  const hx = -light.x;
  const hz = -light.z;
  const len = Math.hypot(hx, hz) || 1;
  const elev = Math.max(0.05, Math.asin(Math.max(-1, Math.min(1, sunElevation))));
  const up = smoothstep(0, 0.12, sunElevation);
  return {
    dirX: hx / len,
    dirZ: hz / len,
    lengthPerM: 1 / Math.tan(elev),
    strength: up * Math.min(1, intensity / 0.42),
  };
}

/** True when two suns differ enough that the baked shadows would visibly lag. */
export function sunMoved(a: ShadowSun, b: ShadowSun): boolean {
  const turn = Math.abs(a.dirX * b.dirZ - a.dirZ * b.dirX);
  const stretch = Math.abs(a.lengthPerM - b.lengthPerM) / Math.max(1, a.lengthPerM);
  return turn > 0.05 || stretch > 0.08;
}

interface ChunkCasters {
  rowStart: number;
  rowEnd: number;
  casters: readonly ShadowCaster[];
}

export class ShadowMask {
  readonly texture: THREE.DataTexture;
  private readonly data: Uint8Array;
  private readonly chunks = new Map<number, ChunkCasters>();
  /** Chunks added since the last flush, drawn without touching the rest of the mask. */
  private readonly pending = new Set<number>();
  private sun: ShadowSun | null = null;
  /** The whole mask needs redrawing: the sun or the row spacing changed. */
  private stale = false;

  constructor(private rowSpacing: number) {
    // One byte a texel: the shader only reads red.
    this.data = new Uint8Array(MASK_W * MASK_H);
    this.texture = new THREE.DataTexture(this.data, MASK_W, MASK_H, THREE.RedFormat);
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.RepeatWrapping;
    // Linear softens the half-metre texels into a penumbra; the dapple keeps it from looking smooth.
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  setRowSpacing(rowSpacing: number): void {
    if (rowSpacing === this.rowSpacing) return;
    this.rowSpacing = rowSpacing;
    this.stale = true;
  }

  setChunk(
    chunkIndex: number,
    rowStart: number,
    rowEnd: number,
    casters: readonly ShadowCaster[],
  ): void {
    this.chunks.set(chunkIndex, { rowStart, rowEnd, casters });
    this.pending.add(chunkIndex);
  }

  /**
   * Forget a chunk. Its rows are left as they are: nothing draws them once
   * the chunk is gone, and the next chunk to use those ring rows clears them.
   */
  removeChunk(chunkIndex: number): void {
    this.chunks.delete(chunkIndex);
    this.pending.delete(chunkIndex);
  }

  clear(): void {
    this.chunks.clear();
    this.pending.clear();
    this.stale = true;
  }

  /** Re-bakes only when the sun has moved past `sunMoved`'s threshold. */
  setSun(sun: ShadowSun): void {
    if (!this.sun || sunMoved(this.sun, sun)) {
      this.sun = sun;
      this.stale = true;
    }
  }

  getSun(): ShadowSun | null {
    return this.sun;
  }

  /**
   * Bring the mask up to date. A sun change redraws everything; a newly
   * loaded chunk clears only its own rows and redraws the chunks whose
   * shadows can reach them. Returns whether anything changed.
   */
  flush(): boolean {
    const sun = this.sun;
    if (this.stale) {
      this.stale = false;
      this.pending.clear();
      this.data.fill(0);
      if (sun) {
        for (const chunk of this.chunks.values()) this.draw(chunk, sun);
      }
      this.texture.needsUpdate = true;
      return true;
    }
    if (this.pending.size === 0) return false;
    const reach = Math.ceil(MAX_SHADOW_M / this.rowSpacing) + 2;
    const redraw = new Set<ChunkCasters>();
    for (const index of this.pending) {
      const chunk = this.chunks.get(index);
      if (!chunk) continue;
      this.clearRows(chunk.rowStart, chunk.rowEnd);
      for (const other of this.chunks.values()) {
        if (other.rowEnd + reach > chunk.rowStart && other.rowStart - reach < chunk.rowEnd) {
          redraw.add(other);
        }
      }
    }
    this.pending.clear();
    if (sun) for (const chunk of redraw) this.draw(chunk, sun);
    this.texture.needsUpdate = true;
    return true;
  }

  /** Mask value 0–1 at a road-local X and absolute row. For tests. */
  sample(localX: number, row: number): number {
    const i = Math.floor((localX + SHADOW_HALF_WIDTH_M) * TEXELS_PER_M);
    if (i < 0 || i >= MASK_W) return 0;
    const j = ringRow(Math.floor(row * TEXELS_PER_ROW));
    return (this.data[j * MASK_W + i] ?? 0) / 255;
  }

  private draw(chunk: ChunkCasters, sun: ShadowSun): void {
    for (const caster of chunk.casters) this.rasterise(caster, sun);
  }

  private clearRows(rowStart: number, rowEnd: number): void {
    const k0 = Math.floor(rowStart * TEXELS_PER_ROW);
    const k1 = Math.ceil(rowEnd * TEXELS_PER_ROW);
    for (let k = k0; k < k1; k++) {
      const j = ringRow(k);
      this.data.fill(0, j * MASK_W, (j + 1) * MASK_W);
    }
  }

  private rasterise(caster: ShadowCaster, sun: ShadowSun): void {
    if (!castsIntoMask(caster)) return;
    const length = Math.min(MAX_SHADOW_M, caster.height * sun.lengthPerM);
    if (caster.kind === 'tree') {
      // The trunk's shadow is thin; the crown's starts partway out. Cards are drawn
      // wider than the crown's solid core, so the shadow uses a narrower radius.
      const r = caster.width * 0.24;
      const bx = caster.localX;
      const bz = -caster.row * this.rowSpacing;
      const a = length * 0.35;
      const b = length;
      const cx = bx + sun.dirX * (a + b) * 0.5;
      const cz = bz + sun.dirZ * (a + b) * 0.5;
      this.ellipse(cx, cz, (b - a) * 0.5 + r, r, sun.dirX, sun.dirZ);
      this.ellipse(
        bx + sun.dirX * a * 0.5,
        bz + sun.dirZ * a * 0.5,
        a * 0.5,
        0.35,
        sun.dirX,
        sun.dirZ,
      );
      return;
    }
    // A box sweeps its footprint along the shadow direction.
    const z0 = -caster.rowEnd * this.rowSpacing;
    const z1 = -caster.rowStart * this.rowSpacing;
    const step = 1 / TEXELS_PER_M;
    for (let t = 0; t <= length; t += step) {
      this.rect(
        caster.xMin + sun.dirX * t,
        caster.xMax + sun.dirX * t,
        z0 + sun.dirZ * t,
        z1 + sun.dirZ * t,
      );
    }
  }

  /** Soft-edged ellipse, metres, major axis along (ux, uz). */
  private ellipse(
    cx: number,
    cz: number,
    major: number,
    minor: number,
    ux: number,
    uz: number,
  ): void {
    const reach = major + 1;
    const x0 = cx - reach;
    const x1 = cx + reach;
    const z0 = cz - reach;
    const z1 = cz + reach;
    this.forTexels(x0, x1, z0, z1, (x, z) => {
      const dx = x - cx;
      const dz = z - cz;
      const along = (dx * ux + dz * uz) / major;
      const across = (-dx * uz + dz * ux) / minor;
      const d = along * along + across * across;
      return d >= 1 ? 0 : 1 - smoothstep(0.55, 1, d);
    });
  }

  private rect(x0: number, x1: number, z0: number, z1: number): void {
    this.forTexels(x0, x1, z0, z1, () => 1);
  }

  /** Visit texels whose centres lie in an X × Z box (metres) and keep the darkest value. */
  private forTexels(
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    value: (x: number, z: number) => number,
  ): void {
    const i0 = Math.max(0, Math.ceil((x0 + SHADOW_HALF_WIDTH_M) * TEXELS_PER_M - 0.5));
    const i1 = Math.min(MASK_W - 1, Math.floor((x1 + SHADOW_HALF_WIDTH_M) * TEXELS_PER_M - 0.5));
    if (i0 > i1) return;
    // Z runs toward −rows; texel rows count rows × TEXELS_PER_ROW.
    const k0 = Math.ceil((-z1 / this.rowSpacing) * TEXELS_PER_ROW - 0.5);
    const k1 = Math.floor((-z0 / this.rowSpacing) * TEXELS_PER_ROW - 0.5);
    for (let k = k0; k <= k1; k++) {
      const z = -((k + 0.5) / TEXELS_PER_ROW) * this.rowSpacing;
      const j = ringRow(k);
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) / TEXELS_PER_M - SHADOW_HALF_WIDTH_M;
        const v = Math.round(value(x, z) * 255);
        const p = j * MASK_W + i;
        if (v > (this.data[p] ?? 0)) this.data[p] = v;
      }
    }
  }
}

/**
 * Whether any shadow from this caster could land inside the mask, whatever
 * the sun. Most of the forest stands far past it.
 */
export function castsIntoMask(caster: ShadowCaster): boolean {
  const reach = SHADOW_HALF_WIDTH_M + MAX_SHADOW_M;
  if (caster.kind === 'tree') return Math.abs(caster.localX) - caster.width < reach;
  return caster.xMin < reach && caster.xMax > -reach;
}

function ringRow(k: number): number {
  return ((k % MASK_H) + MASK_H) % MASK_H;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Shader constants matching the mask layout. */
export const SHADOW_MASK_LAYOUT = {
  halfWidthM: SHADOW_HALF_WIDTH_M,
  periodRows: SHADOW_PERIOD_ROWS,
} as const;
