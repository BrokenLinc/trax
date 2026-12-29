import * as THREE from 'three';

import type { World } from '../world/world.ts';
import type { BendField } from '../world/bendField.ts';
import type { SceneryHeight } from '../world/scenery.ts';
import {
  BUILDING_SHAPES,
  FACADES,
  buildingsInRange,
  footprintGround,
  buildingFloor,
  type FootprintGround,
  frontWallRow,
  getBuildingSpawn,
  isAbandoned,
  isWreck,
  type BuildingInstance,
} from '../world/buildings.ts';
import { DECOR, DECOR_SHEET, PLACE_PX_PER_M } from '../world/decor.ts';
import { placeStyle, type DecorPlacement, type PlaceStyle } from '../world/places.ts';
import { loadColorTexture } from './loadTexture.ts';
import { rowBreaks } from './meshLattice.ts';
import { latticeHeight, makePullOffMesh } from './pullOffDecal.ts';
import {
  HOLED_ROOF_TILES,
  ROOF_SIGN_H_M,
  paintFront,
  paintHoledRoof,
  paintRoof,
  paintRoofSign,
  paintSide,
  paintSteps,
  type PaintedWall,
  type PixelSheet,
} from './placePaint.ts';
import type { PointOfInterest } from '../world/pointsOfInterest.ts';
import {
  PULL_OFF_REACH_ROWS,
  pullOffCentre,
  parkingShift,
  PARK_SHORT_M,
  pullOffFor,
} from '../world/pullOff.ts';
import { isLivedIn, placeId } from '../world/homes.ts';
import { ChimneySmoke } from './chimneySmoke.ts';
import { BULB_OUT_M, StoopLights } from './stoopLight.ts';
import { depthHeight, type SpriteAnchor } from './spriteLayer.ts';
import { buildWreckGeometry, paintWreck } from './wreck.ts';

/** Same window as the scenery cards: past the fog a shack is a flat fog fill. */
const BUILDING_ROWS_AHEAD = 120;
/**
 * Beyond this many rows a new building may take a few frames to paint, one
 * wall a frame, so its arrival never costs a visible stutter. It is deep in
 * the fog there. Nearer than this, after a jump, it is painted at once.
 */
const PAINT_AHEAD_ROWS = 90;
/** Far enough back that the exit lane is behind the camera before it goes. */
const BUILDING_ROWS_BEHIND = PULL_OFF_REACH_ROWS + 3;
/** Walls run this far below the lowest ground so a slope never shows a gap. */
const FOUNDATION_SINK_M = 0.4;
/** A marker floats this far above the ridge, clear of the roof up close. */
const POI_LIFT_M = 0.8;
/** Where the stovepipe comes through the ridge, as a share of its length from the near end. */
const CHIMNEY_ALONG = 0.3;
/** The roof sprite tiles every this many metres. */
const ROOF_TILE_M = 2;

/** Material slots, in geometry-group order. */
export const BUILDING_PART = { front: 0, side: 1, roof: 2, steps: 3, sign: 4 } as const;
type Part = keyof typeof BUILDING_PART;

const DECOR_URL = '/sprites/buildings/decor.png';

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
/** An awning leaves the wall this far under the eave and falls this much by its outer edge. */
const AWNING_DROP_M = 0.28;
const AWNING_FALL_M = 0.4;
/** Awnings stop this far short of each end of the wall. */
const AWNING_INSET_M = 0.3;
const POST_W_M = 0.12;
/** The roof sign's feet stand just inside the near gable. */
const SIGN_BACK_M = 0.15;
/** Decor cards run this far under the ground, so a slope shows no gap. */
const DECOR_SINK_M = 0.04;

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
  /** How far a front awning reaches toward the road, metres; none when 0 or left out. */
  awningM?: number;
  /** Size of the sign standing on the ridge, metres. */
  sign?: { w: number; h: number } | null;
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
  const { building: b, rowSpacing, shift, ground, awningM = 0, sign = null } = input;
  const shape = BUILDING_SHAPES[b.design];
  const facade = FACADES[b.design];
  const s = b.side;
  const r0 = b.row;
  const r1 = r0 + shape.lengthM / rowSpacing;
  const baseY = ground.min - FOUNDATION_SINK_M;
  const doorGround = ground.door ?? ground.max;
  const floorY = buildingFloor({ max: ground.max, door: doorGround }) - baseY;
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
    const ra = frontWallRow(b, rowSpacing, facade.doorAlongM - STOOP_MARGIN_M);
    const rb = frontWallRow(b, rowSpacing, facade.doorAlongM + facade.doorWidthM + STOOP_MARGIN_M);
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

  if (awningM > 0) {
    const inset = AWNING_INSET_M / rowSpacing;
    const [ra, rb] = [r0 + inset, r1 - inset];
    const top = eaveY - AWNING_DROP_M;
    const low = top - AWNING_FALL_M;
    const outer = front - s * awningM;
    group('roof', () => {
      const breaks = rowBreaks(ra, rb);
      const along = (row: number): number => ((row - r0) * rowSpacing) / ROOF_TILE_M;
      for (let i = 0; i + 1 < breaks.length; i++) {
        const a = breaks[i] ?? ra;
        const z = breaks[i + 1] ?? rb;
        quad(
          [a, outer, low, along(a), 0],
          [z, outer, low, along(z), 0],
          [z, front, top, along(z), awningM / ROOF_TILE_M],
          [a, front, top, along(a), awningM / ROOF_TILE_M],
        );
      }
    });
    // Posts face the rider, like the gable.
    group('steps', () => {
      const span = (rb - ra) * rowSpacing;
      const n = Math.max(1, Math.round(span / 3.2));
      for (let i = 0; i <= n; i++) {
        const row = ra + ((rb - ra) * i) / n;
        const xi = outer + s * POST_W_M;
        quad(
          [row, outer, 0, 0, 0],
          [row, xi, 0, POST_W_M, 0],
          [row, xi, low, POST_W_M, low],
          [row, outer, low, 0, low],
        );
      }
    });
  }

  if (sign) {
    group('sign', () => {
      const row = r0 + SIGN_BACK_M / rowSpacing;
      const mid = s * (b.frontM + shape.depthM / 2);
      quad(
        [row, mid - sign.w / 2, ridgeY, 0, 0],
        [row, mid + sign.w / 2, ridgeY, 1, 0],
        [row, mid + sign.w / 2, ridgeY + sign.h, 1, 1],
        [row, mid - sign.w / 2, ridgeY + sign.h, 0, 1],
      );
    });
  }

  const bulbRow = frontWallRow(b, rowSpacing, facade.lampAlongM);
  const bulb = {
    x: shift(bulbRow) + s * (b.frontM - BULB_OUT_M),
    y: wallBottomV + facade.lampUpM,
    z: -(bulbRow - r0) * rowSpacing,
  };
  return { baseY, positions: new Float32Array(pos), uvs: new Float32Array(uv), groups, bulb };
}

export interface DecorGeometryInput {
  building: BuildingInstance;
  decor: readonly DecorPlacement[];
  rowSpacing: number;
  shift: (row: number) => number;
  /** World Y of the building mesh's origin, whose frame these share. */
  baseY: number;
  /** Terrain height, world Y. */
  ground: (row: number, localX: number) => number;
}

/** Upright cards for the things around a building, all cut from the one decor sheet. */
export function buildDecorGeometry(input: DecorGeometryInput): {
  positions: Float32Array;
  uvs: Float32Array;
} {
  const { building: b, decor, rowSpacing, shift, baseY, ground } = input;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const d of decor) {
    const { w, h } = DECOR[d.kind];
    const rect = DECOR_SHEET.rects[d.kind];
    const row = b.row + d.alongM / rowSpacing;
    const mid = b.side * d.outM;
    const [xa, xb] = [mid - w / 2, mid + w / 2];
    // The lower end rests on the ground; the other digs in.
    const y0 = Math.min(ground(row, xa), ground(row, xb)) - DECOR_SINK_M - baseY;
    const dx = shift(row);
    const z = -d.alongM;
    const left = rect.x / DECOR_SHEET.width;
    const right = (rect.x + rect.w) / DECOR_SHEET.width;
    const [ua, ub] = d.mirrored ? [right, left] : [left, right];
    const v1 = 1 - rect.y / DECOR_SHEET.height;
    const v0 = 1 - (rect.y + rect.h) / DECOR_SHEET.height;
    const corners = [
      [xa, y0, ua, v0],
      [xb, y0, ub, v0],
      [xb, y0 + h, ub, v1],
      [xa, y0 + h, ua, v1],
    ] as const;
    for (const i of [0, 1, 2, 0, 2, 3] as const) {
      const [x, y, u, v] = corners[i];
      positions.push(dx + x, y, z);
      uvs.push(u, v);
    }
  }
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs) };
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

function spriteMaterial(map: THREE.Texture | null): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function sheetTexture(sheet: PixelSheet, repeat: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(sheet.data, sheet.width, sheet.height);
  configureSprite(tex, repeat);
  tex.needsUpdate = true;
  return tex;
}

function paintedMaterial(sheet: PixelSheet, repeat: boolean, glow?: PixelSheet) {
  const mat = spriteMaterial(sheetTexture(sheet, repeat));
  if (glow) {
    mat.emissive.setRGB(1, 1, 1);
    mat.emissiveIntensity = 0;
    mat.emissiveMap = sheetTexture(glow, repeat);
  }
  return mat;
}

function disposeMaterial(mat: THREE.MeshLambertMaterial): void {
  mat.map?.dispose();
  mat.emissiveMap?.dispose();
  mat.dispose();
}

/** The marker for a building: the middle of its plan, just above the ridge. */
export function buildingPoi(
  building: BuildingInstance,
  height: SceneryHeight,
  rowSpacing: number,
): PointOfInterest {
  const shape = BUILDING_SHAPES[building.design];
  const floor = buildingFloor(footprintGround(building, height, rowSpacing));
  const pullOff = pullOffFor(building, rowSpacing);
  const style = placeStyle(building);
  return {
    id: keyOf(building),
    kind: building.design,
    name: style.name,
    row: building.row + shape.lengthM / 2 / rowSpacing,
    localX: building.side * (building.frontM + shape.depthM / 2),
    y: floor + shape.wallM + shape.ridgeM + (style.roofSign ? ROOF_SIGN_H_M : 0) + POI_LIFT_M,
    stop: {
      // Short of the near gable, so the parked rider sees the place ahead rather than beside.
      row: building.row - PARK_SHORT_M / rowSpacing,
      lastRow: pullOff.padRowEnd,
      laneX: (row) => building.side * (pullOffCentre(pullOff, row) + parkingShift(pullOff, row)),
      side: building.side,
      extraRoomM: (row) => parkingShift(pullOff, row),
    },
  };
}

interface LiveBuilding {
  building: BuildingInstance;
  mesh: THREE.Mesh;
  /** Painted for this building alone, in material-slot order. */
  own: THREE.MeshLambertMaterial[];
  poi: PointOfInterest;
}

/** A building's sheets, painted one step at a time. */
class PaintJob {
  readonly style: PlaceStyle;
  private front: PaintedWall | null = null;
  private side: PaintedWall | null = null;
  private roof: PixelSheet | null = null;
  private wreck: PixelSheet | null = null;

  constructor(readonly building: BuildingInstance) {
    this.style = placeStyle(building);
  }

  /** Paint the next sheet. False once there is nothing left to paint. */
  step(): boolean {
    const { design } = this.building;
    if (isWreck(design)) {
      if (this.wreck) return false;
      this.wreck = paintWreck(design, this.style);
    } else if (!this.front) this.front = paintFront(design, this.style);
    else if (!this.side) this.side = paintSide(design, this.style);
    else if (!this.roof) this.roof = this.paintRoof();
    else return false;
    return true;
  }

  private paintRoof(): PixelSheet {
    const paint = isAbandoned(this.building.design) ? paintHoledRoof : paintRoof;
    return paint(this.style.roof, this.style);
  }

  /** The one sheet a wreck is cut from. */
  finishWreck(): PixelSheet {
    return this.wreck ?? paintWreck(this.building.design, this.style);
  }

  /** Everything, painting whatever is still missing. */
  finish(): { front: PaintedWall; side: PaintedWall; roof: PixelSheet; sign: PaintedWall | null } {
    const { design } = this.building;
    return {
      front: this.front ?? paintFront(design, this.style),
      side: this.side ?? paintSide(design, this.style),
      roof: this.roof ?? this.paintRoof(),
      sign: paintRoofSign(this.style),
    };
  }
}

const keyOf = placeId;

/**
 * Roadside buildings, parented to the world root next to the scenery cards.
 * Each building's mesh is baked once relative to its near row; per frame
 * only the origin follows the streamer's anchor, like a card.
 */
export class BuildingLayer {
  readonly group = new THREE.Group();
  private world: World;
  private readonly steps = paintedMaterial(paintSteps(), true);
  private readonly decor: THREE.MeshLambertMaterial;
  private readonly lamps = new StoopLights();
  private readonly smoke = new ChimneySmoke();
  private live = new Map<string, LiveBuilding>();
  private readonly painting = new Map<string, PaintJob>();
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
    const decor = spriteMaterial(null);
    decor.map = loadColorTexture(DECOR_URL, (tex) => {
      configureSprite(tex, false);
      decor.needsUpdate = true;
    });
    this.decor = decor;
  }

  /** Windows and stoop lamps, 0 by day to 1 at night: `DayNightSample.lamps`. */
  setLampLevel(level: number): void {
    this.lamps.setLevel(level);
    this.smoke.setLampLevel(level);
    for (const l of this.live.values()) this.light(l.own);
  }

  private light(own: readonly THREE.MeshLambertMaterial[]): void {
    for (const mat of own) if (mat.emissiveMap) mat.emissiveIntensity = this.lamps.getLevel();
  }

  /** Let the chimneys smoke for a while. */
  drift(dt: number): void {
    this.smoke.drift(dt);
  }

  /** A shack with nobody in it shows no light. */
  private isEmpty(building: BuildingInstance): boolean {
    return building.design === 'shack' && !isLivedIn(this.world.getSeed(), building);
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
    this.paintNext(playerRow, params);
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
    disposeMaterial(this.steps);
    disposeMaterial(this.decor);
    this.lamps.dispose();
    this.smoke.dispose();
    this.group.removeFromParent();
  }

  private sync(start: number, end: number, params: ReturnType<SpriteAnchor['getParams']>): void {
    const height = depthHeight(this.world, params.roadColSpacing, params.landscapeColSpacing);
    const wanted = buildingsInRange(this.world.getSeed(), start, end, height, params.rowSpacing);
    const wantedKeys = new Set(wanted.map(keyOf));
    for (const key of this.painting.keys()) if (!wantedKeys.has(key)) this.painting.delete(key);
    for (const [key, l] of this.live) {
      if (wantedKeys.has(key)) continue;
      disposeBuilding(l);
      this.live.delete(key);
    }
    for (const building of wanted) {
      const key = keyOf(building);
      if (this.live.has(key) || this.painting.has(key)) continue;
      this.painting.set(key, new PaintJob(building));
    }
  }

  /** One step of one far building, plus the whole of any that is already near. */
  private paintNext(playerRow: number, params: ReturnType<SpriteAnchor['getParams']>): void {
    let stepped = false;
    for (const [key, job] of this.painting) {
      const far = job.building.row > playerRow + PAINT_AHEAD_ROWS;
      if (far) {
        if (stepped) continue;
        stepped = true;
        if (job.step()) continue;
      }
      this.painting.delete(key);
      this.raise(key, job, params);
    }
  }

  private raise(key: string, job: PaintJob, params: ReturnType<SpriteAnchor['getParams']>): void {
    const { building } = job;
    const height = depthHeight(this.world, params.roadColSpacing, params.landscapeColSpacing);
    const { mesh, own } = this.makeMesh(job, height, params);
    this.group.add(mesh);
    const poi = buildingPoi(building, height, params.rowSpacing);
    this.live.set(key, { building, mesh, own, poi });
  }

  private clear(): void {
    for (const l of this.live.values()) disposeBuilding(l);
    this.live.clear();
    this.painting.clear();
  }

  private makeHouse(
    job: PaintJob,
    height: SceneryHeight,
    rowSpacing: number,
    shift: (row: number) => number,
  ): Pick<LiveBuilding, 'mesh' | 'own'> & { bulb: BuildingGeometry['bulb'] } {
    const { building, style } = job;
    const { front, side, roof, sign } = job.finish();
    const built = buildBuildingGeometry({
      building,
      rowSpacing,
      shift,
      ground: footprintGround(building, height, rowSpacing),
      awningM: style.awningM,
      sign: sign && {
        w: sign.color.width / PLACE_PX_PER_M,
        h: sign.color.height / PLACE_PX_PER_M,
      },
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
    for (const g of built.groups) geometry.addGroup(g.start, g.count, g.materialIndex);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const lit = !this.isEmpty(building);
    const own = [
      paintedMaterial(front.color, false, lit ? front.glow : undefined),
      paintedMaterial(side.color, false, lit ? side.glow : undefined),
      paintedMaterial(roof, true),
      ...(sign ? [paintedMaterial(sign.color, false, sign.glow)] : []),
    ];
    if (isAbandoned(building.design)) {
      own[2]?.map?.repeat.set(1 / HOLED_ROOF_TILES.across, 1 / HOLED_ROOF_TILES.up);
    }
    this.light(own);
    // Slot order is `BUILDING_PART`; the planks are the same everywhere, so they are shared.
    const slots = [...own.slice(0, 3), this.steps, ...own.slice(3)];
    const mesh = new THREE.Mesh(geometry, slots);
    mesh.name = `building-${keyOf(building)}`;
    mesh.position.y = built.baseY;
    return { mesh, own, bulb: built.bulb };
  }

  private makeWreck(
    job: PaintJob,
    lowest: number,
    lie: Pick<Parameters<typeof buildWreckGeometry>[0], 'rowSpacing' | 'shift' | 'ground'>,
  ): Pick<LiveBuilding, 'mesh' | 'own'> & { bulb: null } {
    const { building, style } = job;
    const baseY = lowest - FOUNDATION_SINK_M;
    const cut = buildWreckGeometry({ building, style, baseY, ...lie });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(cut.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(cut.uvs, 2));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const material = paintedMaterial(job.finishWreck(), false);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `building-${keyOf(building)}`;
    mesh.position.y = baseY;
    return { mesh, own: [material], bulb: null };
  }

  private makeMesh(
    job: PaintJob,
    height: SceneryHeight,
    params: ReturnType<SpriteAnchor['getParams']>,
  ): Pick<LiveBuilding, 'mesh' | 'own'> {
    const { building, style } = job;
    const { rowSpacing, roadColSpacing, landscapeColSpacing } = params;
    const bend = this.world.bend;
    const shift = (row: number): number => centrelineShift(bend, building.row, row);
    const world = this.world;
    const ground = (row: number, localX: number): number =>
      latticeHeight(world, row, localX, roadColSpacing, landscapeColSpacing);
    const built = isWreck(building.design)
      ? this.makeWreck(job, footprintGround(building, height, rowSpacing).min, {
          rowSpacing,
          shift,
          ground,
        })
      : this.makeHouse(job, height, rowSpacing, shift);
    const { mesh, own, bulb } = built;
    const cards = buildDecorGeometry({
      building,
      decor: style.decor,
      rowSpacing,
      shift,
      baseY: mesh.position.y,
      ground,
    });
    const decorGeometry = new THREE.BufferGeometry();
    decorGeometry.setAttribute('position', new THREE.BufferAttribute(cards.positions, 3));
    decorGeometry.setAttribute('uv', new THREE.BufferAttribute(cards.uvs, 2));
    decorGeometry.computeVertexNormals();
    const decor = new THREE.Mesh(decorGeometry, this.decor);
    decor.name = 'decor';
    decor.userData['sharedMaterial'] = true;
    mesh.add(decor);
    const lane = makePullOffMesh(
      {
        pullOff: pullOffFor(building, rowSpacing),
        originRow: building.row,
        originY: mesh.position.y,
        rowSpacing,
        shift,
        ground,
      },
      building.row * 31 + building.side,
      // Lanes of neighbouring lots can overlap; which one is on top must not flicker.
      Math.floor(building.row / getBuildingSpawn().lotRows) % 2 === 0,
    );
    mesh.add(lane);
    if (isLivedIn(world.getSeed(), building)) {
      const shape = BUILDING_SHAPES[building.design];
      const along = shape.lengthM * CHIMNEY_ALONG;
      const x =
        shift(building.row + along / rowSpacing) +
        building.side * (building.frontM + shape.depthM / 2);
      const floor = buildingFloor(footprintGround(building, height, rowSpacing));
      const ridge = floor + shape.wallM + shape.ridgeM - mesh.position.y;
      mesh.add(...this.smoke.make(x, ridge, -along));
    }
    if (!bulb || isAbandoned(building.design) || this.isEmpty(building)) return { mesh, own };
    mesh.add(
      ...this.lamps.make({
        building,
        bulb,
        originRow: building.row,
        originY: mesh.position.y,
        rowSpacing,
        shift,
        ground,
      }),
    );
    return { mesh, own };
  }
}

/**
 * The building's own geometry and paint, and its children's: the pull-off's geometry,
 * material and painted texture, and the stoop pool's geometry. Stoop
 * materials are shared, and sprites share one built-in quad, so those stay.
 */
function disposeBuilding({ mesh, own }: LiveBuilding): void {
  for (const mat of own) disposeMaterial(mat);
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
