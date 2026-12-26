import * as THREE from 'three';
import { tangentSlopeAtRow } from '../world/bendField.ts';
import type { World } from '../world/world.ts';
import { cumulativeOffsetAt } from './bendMath.ts';
import { bakeChunk, type BakedChunk } from './chunkBaker.ts';
import {
  bakeGrassGeometries,
  createGrassMaterial,
  createGrassTuftTexture,
  createReedTexture,
} from './grassField.ts';
import {
  FOREST_KINDS,
  bakeForestForChunk,
  forestTreesForChunk,
  createForestMaterials,
  type ForestKind,
  type ForestTree,
} from './forestField.ts';
import { bakeEdgeGeometries, createEdgeMaterials } from './edgeRibbon.ts';
import { EDGE_KINDS, EDGE_LOT_REACH_ROWS, edgeRows, type EdgeKind } from '../world/edges.ts';
import { BUILDING_SHAPES, buildingsInRange } from '../world/buildings.ts';
import { castsIntoMask, type ShadowCaster, type ShadowMask } from './shadowMask.ts';
import { depthHeight } from './spriteLayer.ts';

export interface StreamerParams {
  rowsPerChunk: number;
  cols: number;
  rowSpacing: number;
  roadColSpacing: number;
  landscapeColSpacing: number;
  /** How many rows ahead of the player to keep loaded. */
  rowsAhead: number;
  /** How many rows behind the player to keep loaded. */
  rowsBehind: number;
}

/**
 * Hook that returns a freshly baked chunk for a given index. Defaults to
 * the procedural baker; future authored chunks (boss runs, biomes, set
 * pieces) plug in here by returning a hand-modeled `BakedChunk` for their
 * chunk indices and delegating to the procedural baker for the rest.
 */
export type ChunkBakeSource = (chunkIndex: number) => BakedChunk;

interface LoadedChunk {
  readonly baked: BakedChunk;
  readonly mesh: THREE.Mesh;
  phiAtStart: number;
  grass: THREE.Group | null;
  grassGeometries: THREE.BufferGeometry[];
  forest: THREE.Group | null;
  forestGeometries: THREE.BufferGeometry[];
  edgeGeometries: THREE.BufferGeometry[];
}

export interface StreamerMaterials {
  main: THREE.Material;
  wireframe: THREE.Material;
}

/**
 * Owns the set of `BakedChunk` meshes parented under a `Group`. Each frame
 * the `update(playerRow)` call ensures chunks in `[playerRow − rowsBehind,
 * playerRow + rowsAhead]` are loaded and chunks outside that range are
 * evicted. Newly loaded chunks inherit `phiAtStart` from an existing
 * adjacent neighbour so the seam stays geometrically continuous. On a
 * "jump" (no overlap with existing chunks, e.g. after `setDistance` or
 * `reseed`) every chunk is evicted and the new first-loaded chunk
 * re-anchors at `phiAtStart = 0`.
 */
export class ChunkStreamer {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<number, LoadedChunk>();
  private bakeSource: ChunkBakeSource;
  private wireframe = false;
  private readonly grassMaterial: THREE.MeshLambertMaterial;
  private readonly reedMaterial: THREE.MeshLambertMaterial;
  private readonly forestMaterials: Record<ForestKind, THREE.MeshLambertMaterial>;
  private readonly edgeMaterials: Record<EdgeKind, THREE.MeshLambertMaterial>;
  private shadows: ShadowMask | null = null;

  constructor(
    private world: World,
    private params: StreamerParams,
    private materials: StreamerMaterials,
    bakeSource?: ChunkBakeSource,
  ) {
    this.bakeSource = bakeSource ?? this.defaultBakeSource();
    this.grassMaterial = createGrassMaterial(createGrassTuftTexture());
    this.reedMaterial = createGrassMaterial(createReedTexture());
    this.forestMaterials = createForestMaterials();
    this.edgeMaterials = createEdgeMaterials();
  }

  /** Where loaded chunks register their shadow casters. Rebakes so existing chunks register too. */
  setShadowMask(mask: ShadowMask | null): void {
    this.shadows = mask;
    this.invalidate();
  }

  /** Replace the procedural baker with a custom source (for authored chunks). */
  setBakeSource(source: ChunkBakeSource | null): void {
    this.bakeSource = source ?? this.defaultBakeSource();
    this.invalidate();
  }

  /** Hot-swap the underlying world (e.g. on reseed). Forces a full rebake. */
  setWorld(world: World): void {
    this.world = world;
    this.bakeSource = this.defaultBakeSource();
    this.invalidate();
  }

  /** Update streamer params (e.g. mesh spacing). Forces a full rebake. */
  setParams(params: StreamerParams): void {
    this.params = params;
    this.bakeSource = this.defaultBakeSource();
    this.invalidate();
  }

  /** Drop all loaded chunks. Next `update()` will rebake from scratch. */
  invalidate(): void {
    for (const idx of [...this.chunks.keys()]) this.disposeChunk(idx);
  }

  setWireframe(on: boolean): void {
    if (on === this.wireframe) return;
    this.wireframe = on;
    const mat = on ? this.materials.wireframe : this.materials.main;
    for (const chunk of this.chunks.values()) {
      chunk.mesh.material = mat;
      if (chunk.grass) chunk.grass.visible = !on;
      if (chunk.forest) chunk.forest.visible = !on;
    }
  }

  isWireframe(): boolean {
    return this.wireframe;
  }

  getParams(): StreamerParams {
    return this.params;
  }

  /**
   * Drive the streamer for one frame. After this call:
   *  - chunks in the desired row range are loaded;
   *  - `phiAtStart` values form a consistent chain across loaded chunks;
   *  - the player's containing chunk is guaranteed to be present.
   */
  update(playerRow: number): void {
    const { rowsPerChunk, rowsAhead, rowsBehind } = this.params;
    const minRow = playerRow - rowsBehind;
    const maxRow = playerRow + rowsAhead;
    const minChunk = Math.floor(minRow / rowsPerChunk);
    const maxChunk = Math.floor(maxRow / rowsPerChunk);

    // Detect a "jump": no overlap between currently loaded chunks and the
    // desired range. In that case wipe and start over so the new range
    // re-anchors cleanly at phiAtStart = 0.
    let overlap = false;
    for (const idx of this.chunks.keys()) {
      if (idx >= minChunk && idx <= maxChunk) {
        overlap = true;
        break;
      }
    }
    if (!overlap && this.chunks.size > 0) this.invalidate();

    // Evict anything outside the range. (No-op after a jump-wipe.)
    for (const idx of [...this.chunks.keys()]) {
      if (idx < minChunk || idx > maxChunk) this.disposeChunk(idx);
    }

    // If nothing is loaded, anchor on the chunk containing the player so the
    // matrix translation tracks the player's chunk directly.
    if (this.chunks.size === 0) {
      const anchor = clamp(Math.floor(playerRow / rowsPerChunk), minChunk, maxChunk);
      this.loadChunkAt(anchor, 0);
    }

    // Extend leftward from the current leftmost loaded chunk down to minChunk.
    let leftmost = Infinity;
    for (const idx of this.chunks.keys()) if (idx < leftmost) leftmost = idx;
    while (leftmost > minChunk) {
      const right = this.chunks.get(leftmost);
      if (!right) break;
      const idx = leftmost - 1;
      const baked = this.bakeSource(idx);
      const phiAtStart = right.phiAtStart - baked.phiLocalSpan;
      this.addLoaded(baked, phiAtStart);
      leftmost = idx;
    }

    // Extend rightward.
    let rightmost = -Infinity;
    for (const idx of this.chunks.keys()) if (idx > rightmost) rightmost = idx;
    while (rightmost < maxChunk) {
      const left = this.chunks.get(rightmost);
      if (!left) break;
      const idx = rightmost + 1;
      const baked = this.bakeSource(idx);
      const phiAtStart = left.phiAtStart + left.baked.phiLocalSpan;
      this.addLoaded(baked, phiAtStart);
      rightmost = idx;
    }
  }

  /**
   * World-space X of the player's row, in the same anchor frame as the
   * currently loaded chunks. Returns 0 if the player's chunk isn't loaded
   * yet (caller should always `update()` first).
   */
  getPlayerWorldX(playerRow: number): number {
    return this.worldXAtRow(playerRow) ?? 0;
  }

  /**
   * Centreline X at an absolute row, in the loaded chunks' anchor frame.
   * Null when the chunk for that row is not loaded.
   */
  worldXAtRow(row: number): number | null {
    const chunk = this.getChunkContaining(row);
    if (!chunk) return null;
    const phiLocal = cumulativeOffsetAt(
      row,
      chunk.baked.rowStart,
      chunk.baked.bends,
      chunk.baked.prefix,
    );
    return chunk.phiAtStart + phiLocal;
  }

  /**
   * Lerp-smoothed local tangent slope at the player's fractional row. Pulls
   * the two relevant bend samples directly from the world so the result is
   * correct even when the player straddles a chunk seam (where one of the
   * samples may live in the neighbouring chunk's bend window).
   */
  getPlayerTangentSlope(playerRow: number): number {
    return tangentSlopeAtRow(playerRow, this.world.bend);
  }

  /** The chunk that contains `playerRow`, or `undefined` if none. */
  getChunkContaining(playerRow: number): LoadedChunk | undefined {
    const idx = Math.floor(playerRow / this.params.rowsPerChunk);
    return this.chunks.get(idx);
  }

  /**
   * Inspector-friendly snapshot of the loaded chunks. Geometry intentionally
   * omitted; pull it from `group.children` if you need it.
   */
  getLoadedChunks(): ReadonlyArray<{
    chunkIndex: number;
    rowStart: number;
    rowEnd: number;
    phiAtStart: number;
  }> {
    return [...this.chunks.values()]
      .map((c) => ({
        chunkIndex: c.baked.chunkIndex,
        rowStart: c.baked.rowStart,
        rowEnd: c.baked.rowEnd,
        phiAtStart: c.phiAtStart,
      }))
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  }

  dispose(): void {
    this.invalidate();
    for (const mat of [
      this.grassMaterial,
      this.reedMaterial,
      ...Object.values(this.forestMaterials),
      ...Object.values(this.edgeMaterials),
    ]) {
      mat.map?.dispose();
      mat.dispose();
    }
  }

  // ---- internals ---------------------------------------------------------

  private defaultBakeSource(): ChunkBakeSource {
    const chunkParams = {
      rowsPerChunk: this.params.rowsPerChunk,
      cols: this.params.cols,
      rowSpacing: this.params.rowSpacing,
      roadColSpacing: this.params.roadColSpacing,
      landscapeColSpacing: this.params.landscapeColSpacing,
    };
    return (idx) => bakeChunk(this.world, idx, chunkParams);
  }

  private loadChunkAt(chunkIndex: number, phiAtStart: number): void {
    const baked = this.bakeSource(chunkIndex);
    this.addLoaded(baked, phiAtStart);
  }

  private addLoaded(baked: BakedChunk, phiAtStart: number): void {
    const material = this.wireframe ? this.materials.wireframe : this.materials.main;
    const mesh = new THREE.Mesh(baked.geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.position.set(phiAtStart, 0, -baked.rowStart * this.params.rowSpacing);
    const grass = this.bakeGrass(baked);
    if (grass) mesh.add(grass.group);
    const forest = this.bakeForest(baked);
    if (forest) mesh.add(forest.group);
    const edges = this.bakeEdges(baked);
    if (edges) mesh.add(edges.group);
    this.group.add(mesh);
    this.chunks.set(baked.chunkIndex, {
      baked,
      mesh,
      phiAtStart,
      grass: grass?.group ?? null,
      grassGeometries: grass?.geometries ?? [],
      forest: forest?.group ?? null,
      forestGeometries: forest?.geometries ?? [],
      edgeGeometries: edges?.geometries ?? [],
    });
  }

  private bakeGrass(
    baked: BakedChunk,
  ): { group: THREE.Group; geometries: THREE.BufferGeometry[] } | null {
    const { grass, reeds } = bakeGrassGeometries(this.world, baked, {
      cols: this.params.cols,
      rowSpacing: this.params.rowSpacing,
      roadColSpacing: this.params.roadColSpacing,
      landscapeColSpacing: this.params.landscapeColSpacing,
    });
    const group = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    const add = (
      name: string,
      geometry: THREE.BufferGeometry | null,
      mat: THREE.Material,
    ): void => {
      if (!geometry) return;
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.name = name;
      mesh.frustumCulled = false;
      group.add(mesh);
      geometries.push(geometry);
    };
    add('grass', grass, this.grassMaterial);
    add('reeds', reeds, this.reedMaterial);
    if (geometries.length === 0) return null;
    group.visible = !this.wireframe;
    return { group, geometries };
  }

  private bakeForest(
    baked: BakedChunk,
  ): { group: THREE.Group; geometries: THREE.BufferGeometry[] } | null {
    const params = {
      cols: this.params.cols,
      rowSpacing: this.params.rowSpacing,
      roadColSpacing: this.params.roadColSpacing,
      landscapeColSpacing: this.params.landscapeColSpacing,
    };
    const trees = forestTreesForChunk(this.world, baked, params);
    this.registerShadows(baked, trees);
    const byKind = bakeForestForChunk(this.world, baked, params, trees);
    const group = new THREE.Group();
    group.name = 'forest';
    const geometries: THREE.BufferGeometry[] = [];
    for (const kind of FOREST_KINDS) {
      const geometry = byKind[kind];
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, this.forestMaterials[kind]);
      mesh.name = `forest-${kind}`;
      mesh.frustumCulled = false;
      group.add(mesh);
      geometries.push(geometry);
    }
    if (geometries.length === 0) return null;
    group.visible = !this.wireframe;
    return { group, geometries };
  }

  private registerShadows(baked: BakedChunk, trees: readonly ForestTree[]): void {
    if (!this.shadows) return;
    const p = this.params;
    const casters: ShadowCaster[] = [];
    for (const t of trees) {
      const caster: ShadowCaster = {
        kind: 'tree',
        row: t.row,
        localX: t.localX,
        height: t.height,
        width: t.width,
      };
      if (castsIntoMask(caster)) casters.push(caster);
    }
    const ground = depthHeight(this.world, p.roadColSpacing, p.landscapeColSpacing);
    // A building belongs to the chunk its first row falls in, so none is registered twice.
    for (const b of buildingsInRange(
      this.world.getSeed(),
      baked.rowStart,
      baked.rowEnd - 1e-6,
      ground,
      p.rowSpacing,
    )) {
      if (b.row < baked.rowStart || b.row >= baked.rowEnd) continue;
      const shape = BUILDING_SHAPES[b.design];
      const near = b.frontM;
      const far = b.frontM + shape.depthM;
      casters.push({
        kind: 'box',
        rowStart: b.row,
        rowEnd: b.row + shape.lengthM / p.rowSpacing,
        xMin: b.side < 0 ? -far : near,
        xMax: b.side < 0 ? -near : far,
        height: shape.wallM + shape.ridgeM * 0.5,
      });
    }
    this.shadows.setChunk(baked.chunkIndex, baked.rowStart, baked.rowEnd, casters);
  }

  private bakeEdges(
    baked: BakedChunk,
  ): { group: THREE.Group; geometries: THREE.BufferGeometry[] } | null {
    const p = this.params;
    const ground = depthHeight(this.world, p.roadColSpacing, p.landscapeColSpacing);
    const edges = edgeRows({
      region: this.world.region,
      height: ground,
      buildings: buildingsInRange(
        this.world.getSeed(),
        baked.rowStart - EDGE_LOT_REACH_ROWS,
        baked.rowEnd + EDGE_LOT_REACH_ROWS,
        ground,
        p.rowSpacing,
      ),
      rowStart: baked.rowStart,
      rowEnd: baked.rowEnd,
      rowSpacing: p.rowSpacing,
    });
    const byKind = bakeEdgeGeometries(edges, ground, {
      rowStart: baked.rowStart,
      bends: baked.bends,
      prefix: baked.prefix,
      rowSpacing: p.rowSpacing,
    });
    const group = new THREE.Group();
    group.name = 'edges';
    const geometries: THREE.BufferGeometry[] = [];
    for (const kind of EDGE_KINDS) {
      const geometry = byKind[kind];
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, this.edgeMaterials[kind]);
      mesh.name = `edge-${kind}`;
      mesh.frustumCulled = false;
      group.add(mesh);
      geometries.push(geometry);
    }
    if (geometries.length === 0) return null;
    return { group, geometries };
  }

  private disposeChunk(idx: number): void {
    const chunk = this.chunks.get(idx);
    if (!chunk) return;
    this.group.remove(chunk.mesh);
    chunk.baked.geometry.dispose();
    for (const geometry of chunk.grassGeometries) geometry.dispose();
    for (const geometry of chunk.forestGeometries) geometry.dispose();
    for (const geometry of chunk.edgeGeometries) geometry.dispose();
    this.shadows?.removeChunk(idx);
    this.chunks.delete(idx);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}
