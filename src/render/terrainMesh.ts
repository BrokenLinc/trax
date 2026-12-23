import * as THREE from 'three';
import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import { DEFAULT_WATER_PARAMS } from '../world/waterline.ts';
import type { World } from '../world/world.ts';
import { prefixSum, rebuildOffsetsTangentAligned } from './bendMath.ts';
import { ChunkStreamer } from './chunkStreamer.ts';
import { createRockTexture } from './rockTexture.ts';
import { ShadowMask, type ShadowSun } from './shadowMask.ts';
import {
  createGroundTexture,
  createTerrainMaterial,
  type TerrainShadowUniforms,
  type TerrainWaterUniforms,
} from './terrainMaterial.ts';
import { createChunkSurfaceTexture } from './terrainSurface.ts';
import { WorldFrame } from './worldFrame.ts';

export interface TerrainParams {
  /** How many integer rows visible ahead of the player. */
  rowsAhead: number;
  /** How many integer rows visible behind the player. */
  rowsBehind: number;
  /**
   * Number of columns across the road. Always odd so the road has a true
   * centre column at index `floor(cols/2)`.
   */
  cols: number;
  /** World units between adjacent rows (Z axis). */
  rowSpacing: number;
  /** Column spacing on X for the road band (signedCol −1, 0, +1). */
  roadColSpacing: number;
  /** Column spacing on X from signedCol ±1 outward. */
  landscapeColSpacing: number;
  /**
   * Number of row-intervals per static chunk. A chunk holds
   * `rowsPerChunk + 1` rows of vertices and is baked once when it enters
   * the streamer's range. Smaller → more chunks loaded, less work per
   * chunk bake. Larger → fewer chunks, bigger one-time bakes on crossings.
   */
  rowsPerChunk: number;
}

/** Row count ahead of the player that covers `MODE7_DEFAULTS.camera.far` metres. */
function streamRowsAhead(rowSpacing: number): number {
  return Math.ceil(MODE7_DEFAULTS.camera.far / rowSpacing);
}

/** How far toward the tint full shade goes: 1 is the tint itself. */
const SHADOW_DEPTH = 0.92;

export const DEFAULT_TERRAIN: TerrainParams = {
  rowsAhead: streamRowsAhead(MODE7_DEFAULTS.terrain.rowSpacing),
  rowsBehind: 14,
  // 31 landscape columns a side plus the road and nine shoulder columns: reaches ±1556 m.
  cols: 82,
  ...MODE7_DEFAULTS.terrain,
  rowsPerChunk: 64,
};

export interface TerrainSnapshot {
  rowCount: number;
  cols: number;
  bends: number[];
  prefix: number[];
  offsets: number[];
}

/**
 * The renderer-side facade over the static-chunk pipeline. It owns
 *
 *  · a `ChunkStreamer` that bakes/evicts static `BakedChunk` meshes,
 *  · a `WorldFrame` that rewrites the worldRoot matrix each frame, and
 *  · a small rolling bend window for the inspector / `debugDraw` centre
 *    line — the same surface the legacy CPU-rebuild renderer exposed.
 *
 * Per-frame cost: ~150 bend samples (for the debug window) + one
 * `Matrix4.multiplyMatrices`. The heavy depth-FBM sampling is amortised
 * across chunk bakes; rows that the player will revisit produce zero
 * extra work because the chunk's vertex buffer is already populated.
 */
export class TerrainMesh {
  /** Scene-graph attachment point. Added to the scene by `app.ts`. */
  readonly mesh: THREE.Group;
  private readonly worldFrame: WorldFrame;
  private readonly streamer: ChunkStreamer;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly surfaceTexture: THREE.Texture;
  private readonly groundTexture: THREE.Texture;
  private readonly rockTexture: THREE.Texture;
  private readonly shadowMask: ShadowMask;
  private readonly shadowUniforms: TerrainShadowUniforms;
  private readonly waterUniforms: TerrainWaterUniforms = {
    level: { value: DEFAULT_WATER_PARAMS.y },
    time: { value: 0 },
  };
  private readonly wireMaterial: THREE.MeshBasicMaterial;
  private bends: Float32Array;
  private prefix: Float32Array;
  private offsets: Float32Array;
  private params: TerrainParams;
  private rowCount: number;
  private rowCountSink: ((rowCount: number) => void) | undefined;
  private windowRowStart = 0;
  private wireframe = false;
  private world: World;
  private readonly savedMatrix = new THREE.Matrix4();

  constructor(world: World, params: TerrainParams = DEFAULT_TERRAIN) {
    this.world = world;
    this.params = sanitiseParams(params);
    this.rowCount = this.params.rowsAhead + this.params.rowsBehind + 1;

    this.surfaceTexture = createChunkSurfaceTexture();
    this.groundTexture = createGroundTexture();
    this.rockTexture = createRockTexture();
    this.shadowMask = new ShadowMask(this.params.rowSpacing);
    this.shadowUniforms = {
      map: { value: this.shadowMask.texture },
      strength: { value: 0 },
      tint: { value: new THREE.Color(0.52, 0.55, 0.72) },
      rowSpacing: { value: this.params.rowSpacing },
    };
    this.material = createTerrainMaterial(
      this.surfaceTexture,
      this.groundTexture,
      this.rockTexture,
      this.shadowUniforms,
      this.waterUniforms,
    );
    this.wireMaterial = new THREE.MeshBasicMaterial({
      color: 0x9fc7ff,
      wireframe: true,
      transparent: true,
      opacity: 0.6,
    });

    this.streamer = new ChunkStreamer(
      world,
      {
        rowsPerChunk: this.params.rowsPerChunk,
        cols: this.params.cols,
        rowSpacing: this.params.rowSpacing,
        roadColSpacing: this.params.roadColSpacing,
        landscapeColSpacing: this.params.landscapeColSpacing,
        rowsAhead: this.params.rowsAhead,
        rowsBehind: this.params.rowsBehind,
      },
      { main: this.material, wireframe: this.wireMaterial },
    );
    this.streamer.setShadowMask(this.shadowMask);
    this.worldFrame = new WorldFrame(this.streamer, {
      rowSpacing: this.params.rowSpacing,
    });
    this.mesh = this.worldFrame.worldRoot;

    this.bends = new Float32Array(this.rowCount);
    this.prefix = new Float32Array(this.rowCount + 1);
    this.offsets = new Float32Array(this.rowCount);
  }

  getParams(): TerrainParams {
    return this.params;
  }

  /** Called when `rowsAhead` / `rowsBehind` resize the inspector bend window. */
  setRowCountSink(sink: ((rowCount: number) => void) | null): void {
    this.rowCountSink = sink ?? undefined;
  }

  setParams(partial: Partial<TerrainParams>): void {
    this.params = sanitiseParams({ ...this.params, ...partial });
    const newRowCount = this.params.rowsAhead + this.params.rowsBehind + 1;
    if (newRowCount !== this.rowCount) {
      this.rowCount = newRowCount;
      this.bends = new Float32Array(this.rowCount);
      this.prefix = new Float32Array(this.rowCount + 1);
      this.offsets = new Float32Array(this.rowCount);
      this.rowCountSink?.(this.rowCount);
    }
    this.streamer.setParams({
      rowsPerChunk: this.params.rowsPerChunk,
      cols: this.params.cols,
      rowSpacing: this.params.rowSpacing,
      roadColSpacing: this.params.roadColSpacing,
      landscapeColSpacing: this.params.landscapeColSpacing,
      rowsAhead: this.params.rowsAhead,
      rowsBehind: this.params.rowsBehind,
    });
    this.worldFrame.setParams({ rowSpacing: this.params.rowSpacing });
    this.shadowMask.setRowSpacing(this.params.rowSpacing);
    this.shadowUniforms.rowSpacing.value = this.params.rowSpacing;
  }

  /**
   * Point the baked ground shadows at the sun. Cheap to call every frame:
   * the mask only re-bakes once the sun has moved far enough to notice.
   * `tint` is the colour shadowed ground is multiplied toward.
   */
  setSun(sun: ShadowSun, tint: { r: number; g: number; b: number }): void {
    this.shadowMask.setSun(sun);
    this.shadowMask.flush();
    this.lastShadowStrength = sun.strength * SHADOW_DEPTH;
    this.shadowUniforms.strength.value = this.shadowsEnabled ? this.lastShadowStrength : 0;
    this.shadowUniforms.tint.value.setRGB(tint.r, tint.g, tint.b);
  }

  /** Where the shore foam sits, and the water's clock that moves it. */
  setWater(level: number, time: number): void {
    this.waterUniforms.level.value = level;
    this.waterUniforms.time.value = time;
  }

  setShadowsEnabled(on: boolean): void {
    this.shadowsEnabled = on;
    this.shadowUniforms.strength.value = on ? this.lastShadowStrength : 0;
  }

  private shadowsEnabled = true;
  private lastShadowStrength = 0;

  getShadowStrength(): number {
    return this.shadowUniforms.strength.value;
  }

  /** The mask as the shadows are baked now, for the inspector and tests. */
  getShadowMask(): ShadowMask {
    return this.shadowMask;
  }

  getRowCount(): number {
    return this.rowCount;
  }

  setWireframe(on: boolean): void {
    if (on === this.wireframe) return;
    this.wireframe = on;
    this.streamer.setWireframe(on);
  }

  isWireframe(): boolean {
    return this.wireframe;
  }

  setWorld(world: World): void {
    this.world = world;
    this.streamer.setWorld(world);
  }

  /** Debug toggle: when on, the worldRoot matrix omits the X-from-Z shear. */
  setUnskewed(on: boolean): void {
    this.worldFrame.setUnskewed(on);
  }

  isUnskewed(): boolean {
    return this.worldFrame.isUnskewed();
  }

  /**
   * Temporarily switch the worldRoot matrix to its translate-only (unskewed)
   * form. Pair with `popUnskewedView()` after rendering. Used by the
   * top-down debug view so it can show the road's true world-space
   * curvature without disturbing the main render.
   */
  pushUnskewedView(playerRow: number, lateralX = 0): void {
    this.savedMatrix.copy(this.mesh.matrix);
    this.worldFrame.setUnskewed(true);
    this.worldFrame.refreshMatrix(playerRow, lateralX);
  }

  popUnskewedView(): void {
    this.worldFrame.setUnskewed(false);
    this.mesh.matrix.copy(this.savedMatrix);
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  /**
   * Drive one frame: streamer + matrix update, plus refresh the small bend
   * window that feeds `snapshot()` and the debug centre line. The bend
   * window is independent of the chunk geometry and is much cheaper to
   * rebuild than the legacy per-vertex pass.
   */
  update(playerRow: number, lateralX = 0): void {
    this.worldFrame.update(playerRow, lateralX);
    this.shadowMask.flush();
    this.windowRowStart = Math.floor(playerRow) - this.params.rowsBehind;
    for (let i = 0; i < this.rowCount; i++) {
      this.bends[i] = this.world.bend.sample(this.windowRowStart + i);
    }
    prefixSum(this.bends, this.prefix);
    rebuildOffsetsTangentAligned(
      this.windowRowStart,
      this.rowCount,
      playerRow,
      this.bends,
      this.prefix,
      this.offsets,
    );
  }

  /**
   * Centreline X at `row`, in the same anchor frame as the loaded chunks.
   * Null when that row's chunk is not loaded yet.
   */
  worldXAtRow(row: number): number | null {
    return this.streamer.worldXAtRow(row);
  }

  getWindowRowStart(playerRow: number): number {
    return Math.floor(playerRow) - this.params.rowsBehind;
  }

  snapshot(): TerrainSnapshot {
    return {
      rowCount: this.rowCount,
      cols: this.params.cols,
      bends: Array.from(this.bends),
      prefix: Array.from(this.prefix),
      offsets: Array.from(this.offsets),
    };
  }

  dispose(): void {
    this.streamer.dispose();
    this.material.dispose();
    this.surfaceTexture.dispose();
    this.groundTexture.dispose();
    this.rockTexture.dispose();
    this.shadowMask.texture.dispose();
    this.wireMaterial.dispose();
  }
}

function sanitiseParams(p: TerrainParams): TerrainParams {
  const cols = p.cols % 2 === 0 ? p.cols + 1 : p.cols;
  const rowsPerChunk = Math.max(1, Math.floor(p.rowsPerChunk));
  return {
    ...p,
    cols,
    rowsPerChunk,
  };
}
