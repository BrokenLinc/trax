import * as THREE from 'three';

import type { World } from '../world/world.ts';
import type { BendField } from '../world/bendField.ts';
import type { SceneryHeight } from '../world/scenery.ts';
import {
  BUILDING_SHAPES,
  SHACK_FACADE,
  buildingsInRange,
  footprintGround,
  shackFloor,
  type FootprintGround,
  frontWallRow,
  getBuildingSpawn,
  type BuildingDesign,
  type BuildingInstance,
} from '../world/buildings.ts';
import { loadColorTexture } from './loadTexture.ts';
import { rowBreaks } from './meshLattice.ts';
import { latticeHeight, makePullOffMesh } from './pullOffDecal.ts';
import type { PointOfInterest } from '../world/pointsOfInterest.ts';
import { PULL_OFF_REACH_ROWS, pullOffCentre, pullOffFor } from '../world/pullOff.ts';
import { BULB_OUT_M, StoopLights } from './stoopLight.ts';
import { depthHeight, type SpriteAnchor } from './spriteLayer.ts';

/** Same window as the scenery cards: past the fog a shack is a flat fog fill. */
const BUILDING_ROWS_AHEAD = 120;
/** Far enough back that the exit lane is behind the camera before it goes. */
const BUILDING_ROWS_BEHIND = PULL_OFF_REACH_ROWS + 3;
/** Walls run this far below the lowest ground so a slope never shows a gap. */
const FOUNDATION_SINK_M = 0.4;
/** A marker floats this far above the ridge, clear of the roof up close. */
const POI_LIFT_M = 0.8;
/** The roof sprite tiles every this many metres. */
const ROOF_TILE_M = 2;

/** Material slots, in geometry-group order. */
export const BUILDING_PART = { front: 0, side: 1, roof: 2, steps: 3 } as const;
type Part = keyof typeof BUILDING_PART;

/** Night glow for the walls: black except window panes and the stoop bulb. */
const GLOW_URL: Record<BuildingDesign, Partial<Record<Part, string>>> = {
  shack: {
    front: '/sprites/buildings/shack-front-glow.png',
    side: '/sprites/buildings/shack-side-glow.png',
  },
};

const SPRITE_URL: Record<BuildingDesign, Record<Part, string>> = {
  shack: {
    front: '/sprites/buildings/shack-front.png',
    side: '/sprites/buildings/shack-side.png',
    roof: '/sprites/buildings/shack-roof.png',
    steps: '/sprites/buildings/shack-steps.png',
  },
};

/** Stoop treads: at most this rise each (the footing is one step), never more than `STEP_MAX`. */
export const STEP_RISE_M = 0.25;
const STEP_MAX = 6;
const STEP_RUN_M = 0.3;
/** The top tread doubles as a landing outside the door. */
const LANDING_RUN_M = 0.55;
/** A sill this close to the ground gets no stoop. */
const STOOP_MIN_RISE_M = 0.06;
/** The stoop overhangs the door frame by this much each side. */
const STOOP_MARGIN_M = 0.2;
/** Stoop blocks run this far under the ground so a slope never shows a gap. */
const STOOP_SINK_M = 0.3;

/**
 * Centreline shift from `fromRow` to `toRow`: ∫ slope, where `bend.sample(i)`
 * is the slope on [i − 1, i]. This is Φ(toRow) − Φ(fromRow) in `bendMath`
 * terms, and it does not depend on the streamer's anchor frame.
 */
export function centrelineShift(
  bend: Pick<BendField, 'sample'>,
  fromRow: number,
  toRow: number,
): number {
  if (toRow < fromRow) return -centrelineShift(bend, toRow, fromRow);
  let acc = 0;
  let t = fromRow;
  while (t < toRow) {
    const i = Math.floor(t) + 1;
    const end = Math.min(toRow, i);
    acc += bend.sample(i) * (end - t);
    t = end;
  }
  return acc;
}

export { rowBreaks };

export interface BuildingGeometryInput {
  building: BuildingInstance;
  rowSpacing: number;
  /** Centreline shift from `building.row` to a row; see `centrelineShift`. */
  shift: (row: number) => number;
  /**
   * Ground under the footprint, world Y. Without `door` the floor sits at the
   * highest ground and there is no stoop.
   */
  ground: Pick<FootprintGround, 'min' | 'max'> & Partial<Pick<FootprintGround, 'door' | 'stoop'>>;
}

export interface BuildingGeometry {
  /** World Y of the mesh origin. */
  baseY: number;
  /** Non-indexed triangles in the mesh's local frame. */
  positions: Float32Array;
  uvs: Float32Array;
  groups: { start: number; count: number; materialIndex: number }[];
  /** The stoop bulb, mesh-local, just proud of the front wall. */
  bulb: { x: number; y: number; z: number };
}

/**
 * Mesh-local triangles for one building. The local frame sits at the
 * building's near row on the centreline, at `baseY`:
 *
 *   local(row, localX, y) = (shift(row) + localX, y, −(row − building.row) · rowSpacing)
 *
 * so every vertex lands where the road skew puts that road-local point, and
 * the renderer only has to move the origin each frame.
 */
export function buildBuildingGeometry(input: BuildingGeometryInput): BuildingGeometry {
  const { building: b, rowSpacing, shift, ground } = input;
  const shape = BUILDING_SHAPES[b.design];
  const s = b.side;
  const r0 = b.row;
  const r1 = r0 + shape.lengthM / rowSpacing;
  const baseY = ground.min - FOUNDATION_SINK_M;
  const doorGround = ground.door ?? ground.max;
  const floorY = shackFloor({ max: ground.max, door: doorGround }) - baseY;
  const eaveY = floorY + shape.wallM;
  const ridgeY = eaveY + shape.ridgeM;
  // The wall sprite's foot sits on the floor; below it the foundation row smears down.
  const wallBottomV = floorY;
  const front = s * b.frontM;
  const back = s * (b.frontM + shape.depthM);

  const pos: number[] = [];
  const uv: number[] = [];
  const groups: BuildingGeometry['groups'] = [];
  const vert = (row: number, x: number, y: number, u: number, v: number): void => {
    pos.push(shift(row) + x, y, -(row - r0) * rowSpacing);
    uv.push(u, v);
  };
  type V = [row: number, x: number, y: number, u: number, v: number];
  const quad = (a: V, bb: V, c: V, d: V): void => {
    for (const p of [a, bb, c, a, c, d]) vert(...p);
  };
  const group = (part: Part, fill: () => void): void => {
    const start = pos.length / 3;
    fill();
    groups.push({ start, count: pos.length / 3 - start, materialIndex: BUILDING_PART[part] });
  };

  // Road-facing wall. Read left to right from the road, so it mirrors by side.
  group('front', () => {
    const breaks = rowBreaks(r0, r1);
    const u = (row: number): number => {
      const t = (row - r0) / (r1 - r0);
      return s > 0 ? 1 - t : t;
    };
    const vBase = (0 - wallBottomV) / shape.wallM;
    for (let i = 0; i + 1 < breaks.length; i++) {
      const ra = breaks[i] ?? r0;
      const rb = breaks[i + 1] ?? r1;
      quad(
        [ra, front, 0, u(ra), vBase],
        [rb, front, 0, u(rb), vBase],
        [rb, front, eaveY, u(rb), 1],
        [ra, front, eaveY, u(ra), 1],
      );
    }
  });

  // Gable end at the near row: a camera-facing card, cut to a pentagon by the sprite's alpha.
  group('side', () => {
    const span = shape.wallM + shape.ridgeM;
    const vBase = (0 - wallBottomV) / span;
    const uRoad = s > 0 ? 0 : 1;
    quad(
      [r0, front, 0, uRoad, vBase],
      [r0, back, 0, 1 - uRoad, vBase],
      [r0, back, ridgeY, 1 - uRoad, 1],
      [r0, front, ridgeY, uRoad, 1],
    );
  });

  // Two roof slopes meeting at a ridge that runs along the road.
  group('roof', () => {
    const ov = shape.overhangM;
    const ovRows = ov / rowSpacing;
    const pitch = shape.ridgeM / (shape.depthM / 2);
    const ridgeX = s * (b.frontM + shape.depthM / 2);
    const eaveDrop = ov * pitch;
    const slopeLen = Math.hypot(shape.depthM / 2 + ov, shape.ridgeM + eaveDrop) / ROOF_TILE_M;
    const breaks = rowBreaks(r0 - ovRows, r1 + ovRows);
    const along = (row: number): number => ((row - r0) * rowSpacing) / ROOF_TILE_M;
    const eaves = [front - s * ov, back + s * ov];
    for (const eaveX of eaves) {
      for (let i = 0; i + 1 < breaks.length; i++) {
        const ra = breaks[i] ?? r0;
        const rb = breaks[i + 1] ?? r1;
        quad(
          [ra, eaveX, eaveY - eaveDrop, along(ra), 0],
          [rb, eaveX, eaveY - eaveDrop, along(rb), 0],
          [rb, ridgeX, ridgeY, along(rb), slopeLen],
          [ra, ridgeX, ridgeY, along(ra), slopeLen],
        );
      }
    }
  });

  // Stoop: blocks stepping down from the sill toward the road, each from its
  // tread to below the ground. Side faces sit on constant rows, like the gable.
  group('steps', () => {
    const rise = floorY - (doorGround - baseY);
    if (rise < STOOP_MIN_RISE_M) return;
    const n = Math.min(STEP_MAX, Math.max(1, Math.ceil(rise / STEP_RISE_M)));
    const h = rise / n;
    const bottom = Math.min(ground.stoop ?? doorGround, doorGround) - baseY - STOOP_SINK_M;
    const ra = frontWallRow(b, rowSpacing, SHACK_FACADE.doorAlongM - STOOP_MARGIN_M);
    const rb = frontWallRow(
      b,
      rowSpacing,
      SHACK_FACADE.doorAlongM + SHACK_FACADE.doorWidthM + STOOP_MARGIN_M,
    );
    const lo = Math.min(ra, rb);
    const hi = Math.max(ra, rb);
    const breaks = rowBreaks(lo, hi);
    const along = (row: number): number => (row - lo) * rowSpacing;
    let inner = b.frontM;
    for (let k = 0; k < n; k++) {
      const top = floorY - k * h;
      const outer = inner - (k === 0 ? LANDING_RUN_M : STEP_RUN_M);
      const xi = s * inner;
      const xo = s * outer;
      for (let i = 0; i + 1 < breaks.length; i++) {
        const r0b = breaks[i] ?? lo;
        const r1b = breaks[i + 1] ?? hi;
        // Tread.
        quad(
          [r0b, xo, top, along(r0b), outer],
          [r1b, xo, top, along(r1b), outer],
          [r1b, xi, top, along(r1b), inner],
          [r0b, xi, top, along(r0b), inner],
        );
        // Riser, facing the road.
        quad(
          [r0b, xo, bottom, along(r0b), bottom],
          [r1b, xo, bottom, along(r1b), bottom],
          [r1b, xo, top, along(r1b), top],
          [r0b, xo, top, along(r0b), top],
        );
      }
      for (const row of [lo, hi]) {
        quad(
          [row, xo, bottom, outer, bottom],
          [row, xi, bottom, inner, bottom],
          [row, xi, top, inner, top],
          [row, xo, top, outer, top],
        );
      }
      inner = outer;
    }
  });

  const bulbRow = frontWallRow(b, rowSpacing, SHACK_FACADE.lampAlongM);
  const bulb = {
    x: shift(bulbRow) + s * (b.frontM - BULB_OUT_M),
    y: wallBottomV + SHACK_FACADE.lampUpM,
    z: -(bulbRow - r0) * rowSpacing,
  };
  return { baseY, positions: new Float32Array(pos), uvs: new Float32Array(uv), groups, bulb };
}

function configureSprite(tex: THREE.Texture, repeat: boolean): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  // Walls clamp so UVs below 0 smear the foundation row down to the ground.
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (tex.image) tex.needsUpdate = true;
}

function partMaterial(url: string, repeat: boolean, glowUrl?: string): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.map = loadColorTexture(url, (tex) => {
    configureSprite(tex, repeat);
    mat.needsUpdate = true;
  });
  configureSprite(mat.map, repeat);
  if (glowUrl) {
    mat.emissive.setRGB(1, 1, 1);
    mat.emissiveIntensity = 0;
    mat.emissiveMap = loadColorTexture(glowUrl, (tex) => {
      configureSprite(tex, repeat);
      mat.needsUpdate = true;
    });
    configureSprite(mat.emissiveMap, repeat);
  }
  return mat;
}

/** The marker for a building: the middle of its plan, just above the ridge. */
export function buildingPoi(
  building: BuildingInstance,
  height: SceneryHeight,
  rowSpacing: number,
): PointOfInterest {
  const shape = BUILDING_SHAPES[building.design];
  const floor = shackFloor(footprintGround(building, height, rowSpacing));
  const pullOff = pullOffFor(building, rowSpacing);
  return {
    id: keyOf(building),
    kind: building.design,
    row: building.row + shape.lengthM / 2 / rowSpacing,
    localX: building.side * (building.frontM + shape.depthM / 2),
    y: floor + shape.wallM + shape.ridgeM + POI_LIFT_M,
    stop: {
      // Level with the near gable, so the parked rider sees the shack ahead rather than beside.
      row: building.row,
      lastRow: pullOff.padRowEnd,
      laneX: (row) => building.side * pullOffCentre(pullOff, row),
    },
  };
}

interface LiveBuilding {
  building: BuildingInstance;
  mesh: THREE.Mesh;
  poi: PointOfInterest;
}

const keyOf = (b: BuildingInstance): string => `${b.design}:${b.row}:${b.side}`;

/**
 * Roadside buildings, parented to the world root next to the scenery cards.
 * Each building's mesh is baked once relative to its near row; per frame
 * only the origin follows the streamer's anchor, like a card.
 */
export class BuildingLayer {
  readonly group = new THREE.Group();
  private world: World;
  private readonly materials: Record<BuildingDesign, THREE.MeshLambertMaterial[]>;
  private readonly lamps = new StoopLights();
  private live = new Map<string, LiveBuilding>();
  /** Seed, spacing and world params: when this changes every building reshapes. */
  private shapeKey = '';
  private windowKey = '';

  constructor(
    parent: THREE.Object3D,
    world: World,
    private readonly anchor: SpriteAnchor,
  ) {
    this.world = world;
    this.group.name = 'buildings';
    parent.add(this.group);
    const urls = SPRITE_URL.shack;
    const glow = GLOW_URL.shack;
    this.materials = {
      shack: [
        partMaterial(urls.front, false, glow.front),
        partMaterial(urls.side, false, glow.side),
        partMaterial(urls.roof, true, glow.roof),
        partMaterial(urls.steps, true),
      ],
    };
  }

  /** Windows and stoop lamps, 0 by day to 1 at night: `DayNightSample.lamps`. */
  setLampLevel(level: number): void {
    this.lamps.setLevel(level);
    for (const list of Object.values(this.materials)) {
      for (const mat of list) if (mat.emissiveMap) mat.emissiveIntensity = this.lamps.getLevel();
    }
  }

  setWorld(world: World): void {
    this.world = world;
    this.shapeKey = '';
  }

  /** Buildings currently in the window, for the inspector. */
  getInstances(): BuildingInstance[] {
    return [...this.live.values()].map((l) => ({ ...l.building }));
  }

  /** Every building in the window, marked above the middle of its roof. */
  getPointsOfInterest(): PointOfInterest[] {
    return [...this.live.values()].map((l) => l.poi);
  }

  update(playerRow: number): void {
    const params = this.anchor.getParams();
    const lo = Math.floor(playerRow);
    const start = lo - BUILDING_ROWS_BEHIND;
    const end = lo + Math.min(params.rowsAhead, BUILDING_ROWS_AHEAD);
    const shapeKey = [
      this.world.getSeed(),
      params.rowSpacing,
      params.roadColSpacing,
      params.landscapeColSpacing,
      JSON.stringify(this.world.getParams()),
      JSON.stringify(getBuildingSpawn()),
    ].join('|');
    if (shapeKey !== this.shapeKey) {
      this.clear();
      this.shapeKey = shapeKey;
      this.windowKey = '';
    }
    const windowKey = `${start}|${end}`;
    if (windowKey !== this.windowKey) {
      this.sync(start, end, params);
      this.windowKey = windowKey;
    }
    for (const { building, mesh } of this.live.values()) {
      let x = this.anchor.worldXAtRow(building.row);
      if (x === null && building.row < playerRow) {
        // The road under the shack has streamed out, but its exit lane still reaches the bike.
        const here = this.anchor.worldXAtRow(playerRow);
        if (here !== null) x = here - centrelineShift(this.world.bend, building.row, playerRow);
      }
      mesh.visible = x !== null;
      if (x === null) continue;
      mesh.position.x = x;
      mesh.position.z = -building.row * params.rowSpacing;
    }
  }

  dispose(): void {
    this.clear();
    for (const list of Object.values(this.materials)) {
      for (const mat of list) {
        mat.map?.dispose();
        mat.emissiveMap?.dispose();
        mat.dispose();
      }
    }
    this.lamps.dispose();
    this.group.removeFromParent();
  }

  private sync(start: number, end: number, params: ReturnType<SpriteAnchor['getParams']>): void {
    const height = depthHeight(this.world, params.roadColSpacing, params.landscapeColSpacing);
    const wanted = buildingsInRange(this.world.getSeed(), start, end, height, params.rowSpacing);
    const wantedKeys = new Set(wanted.map(keyOf));
    for (const [key, l] of this.live) {
      if (wantedKeys.has(key)) continue;
      disposeBuilding(l.mesh);
      this.live.delete(key);
    }
    for (const building of wanted) {
      const key = keyOf(building);
      if (this.live.has(key)) continue;
      const mesh = this.makeMesh(building, height, params);
      this.group.add(mesh);
      this.live.set(key, { building, mesh, poi: buildingPoi(building, height, params.rowSpacing) });
    }
  }

  private clear(): void {
    for (const l of this.live.values()) disposeBuilding(l.mesh);
    this.live.clear();
  }

  private makeMesh(
    building: BuildingInstance,
    height: SceneryHeight,
    params: ReturnType<SpriteAnchor['getParams']>,
  ): THREE.Mesh {
    const { rowSpacing, roadColSpacing, landscapeColSpacing } = params;
    const bend = this.world.bend;
    const shift = (row: number): number => centrelineShift(bend, building.row, row);
    const built = buildBuildingGeometry({
      building,
      rowSpacing,
      shift,
      ground: footprintGround(building, height, rowSpacing),
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
    for (const g of built.groups) geometry.addGroup(g.start, g.count, g.materialIndex);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.materials[building.design]);
    mesh.name = `building-${keyOf(building)}`;
    mesh.position.y = built.baseY;
    const world = this.world;
    const lane = makePullOffMesh(
      {
        pullOff: pullOffFor(building, rowSpacing),
        originRow: building.row,
        originY: built.baseY,
        rowSpacing,
        shift,
        ground: (row, localX) =>
          latticeHeight(world, row, localX, roadColSpacing, landscapeColSpacing),
      },
      building.row * 31 + building.side,
      // Lanes of neighbouring lots can overlap; which one is on top must not flicker.
      Math.floor(building.row / getBuildingSpawn().lotRows) % 2 === 0,
    );
    mesh.add(lane);
    mesh.add(
      ...this.lamps.make({
        building,
        bulb: built.bulb,
        originRow: building.row,
        originY: built.baseY,
        rowSpacing,
        shift,
        ground: (row, localX) =>
          latticeHeight(world, row, localX, roadColSpacing, landscapeColSpacing),
      }),
    );
    return mesh;
  }
}

/**
 * The building's own geometry and its children's: the pull-off's geometry,
 * material and painted texture, and the stoop pool's geometry. Stoop
 * materials are shared, and sprites share one built-in quad, so those stay.
 */
function disposeBuilding(mesh: THREE.Mesh): void {
  mesh.geometry.dispose();
  for (const child of mesh.children) {
    const decal = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
    if (!decal.isMesh) continue;
    decal.geometry.dispose();
    if (decal.userData['sharedMaterial'] === true) continue;
    decal.material.map?.dispose();
    decal.material.dispose();
  }
  mesh.removeFromParent();
}
