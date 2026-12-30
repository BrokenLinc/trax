import * as THREE from 'three';

import { ITEMS, itemUrl, type ItemKind } from '../inventory/items.ts';
import type { PointOfInterest } from '../world/pointsOfInterest.ts';
import { ROAD_HALF_M } from '../world/road.ts';
import { ROADKILL_X_M, roadkillInRange, type RoadkillInstance } from '../world/roadkill.ts';
import type { World } from '../world/world.ts';
import { loadColorTexture } from './loadTexture.ts';
import { configureCutout, cutoutMaterial, depthHeight, type SpriteAnchor } from './spriteLayer.ts';

const ROWS_AHEAD = 150;
const ROWS_BEHIND = 8;
/** Metres to one of an item's squares: bigger than life, or a squirrel is four pixels. */
const SQUARE_M = 0.21;
/** Let into the gravel, so that it lies there and does not hover. */
const SINK_M = 0.06;
/** The bike stops this far short, with what it stopped for in view. */
const STOP_SHORT_M = 5;
const MARK_UP_M = 1.3;

const BIRDS = 3;
/** Metres: how high and wide they circle, and how broad each is, all larger than life. */
const CIRCLE = { up: 11, step: 2.2, radius: 6.5, span: 3.4 } as const;
const TURNS_PER_SEC = 0.09;
/** They go up when somebody comes this near, metres, and take this long about it. */
const SCARED_M = 34;
const SCATTER_SEC = 3.5;
const SCATTER_UP_M = 34;
/** They roost once it is this dark. */
const ROOST_LAMPS = 0.6;

/** What is lying there now: null when nobody has touched it. */
export type Lying = (id: string) => readonly ItemKind[] | null;

interface Live extends RoadkillInstance {
  poi: PointOfInterest;
  /** Ground height under it. */
  y: number;
  /** 0 circling, 1 gone. */
  scattered: number;
}

/** A buzzard's picture, in pixels. */
const BIRD = { w: 35, h: 12 } as const;

/**
 * A buzzard as seen from the road, black against the sky: wings held in a
 * shallow V with the tips spread like fingers. `up` lifts them for a flap.
 */
function buzzardTexture(up: number): THREE.DataTexture {
  const { w, h } = BIRD;
  const data = new Uint8Array(w * h * 4);
  const plot = (x: number, y: number): void => {
    if (y >= 0 && y < h) data.set([255, 255, 255, 255], (y * w + x) * 4);
  };
  const mid = (w - 1) / 2;
  for (let x = 0; x < w; x++) {
    const out = Math.abs(x - mid) / mid;
    // Up from the shoulder, then level to the tip.
    const line = 3 + up * Math.min(1, out * 1.6) + out * 1.5;
    const deep = out < 0.7 ? 3 : 3 - (out - 0.7) * 7;
    const finger = out > 0.72 && Math.round(Math.abs(x - mid)) % 2 === 0;
    for (let y = 0; y < h; y++) {
      if (y <= line && y > line - (finger ? deep - 1 : deep)) plot(x, y);
      if (((x - mid) / 3) ** 2 + ((y - 2.5) / 2.6) ** 2 <= 1) plot(x, y);
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  configureCutout(tex);
  tex.needsUpdate = true;
  return tex;
}

/** Whatever has been hit and left on the shoulder, and the buzzards that show where. */
export class RoadkillLayer {
  private readonly group = new THREE.Group();
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly cards = new Map<ItemKind, THREE.MeshLambertMaterial>();
  private readonly wings = [5, 1.5].map(
    (up) =>
      new THREE.MeshBasicMaterial({
        map: buzzardTexture(up),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        color: 0x17130f,
      }),
  );
  private readonly bodies: THREE.Mesh[] = [];
  private readonly birds: THREE.Mesh[] = [];
  private live: Live[] = [];
  private key = '';
  private clock = 0;

  constructor(
    parent: THREE.Object3D,
    private world: World,
    private readonly anchor: SpriteAnchor,
    private readonly lying: Lying,
  ) {
    parent.add(this.group);
  }

  setWorld(world: World): void {
    this.world = world;
    this.key = '';
  }

  /** Look again at where everything is. For when what decides that has changed. */
  rebuild(): void {
    this.key = '';
  }

  find(id: string): RoadkillInstance | undefined {
    return this.live.find((l) => l.id === id);
  }

  getPointsOfInterest(): PointOfInterest[] {
    return this.live.filter(({ id }) => this.lying(id)?.length !== 0).map(({ poi }) => poi);
  }

  update(playerRow: number, lamps: number, dt: number): void {
    const { rowSpacing, rowsAhead, roadColSpacing, landscapeColSpacing } = this.anchor.getParams();
    const row = Math.floor(playerRow);
    const key = `${this.world.getSeed()}|${row}|${rowSpacing}`;
    if (key !== this.key) {
      this.key = key;
      const height = depthHeight(this.world, roadColSpacing, landscapeColSpacing);
      const before = new Map(this.live.map((l) => [l.id, l.scattered]));
      this.live = roadkillInRange(
        this.world.getSeed(),
        row - ROWS_BEHIND,
        row + Math.min(rowsAhead, ROWS_AHEAD),
        rowSpacing,
      ).map((r) => {
        const y = height.at(r.row, r.side * ROADKILL_X_M);
        const scattered = before.get(r.id) ?? 0;
        return { ...r, y, scattered, poi: roadkillPoi(r, y, rowSpacing) };
      });
    }
    this.clock += dt;
    let [body, bird] = [0, 0];
    for (const it of this.live) {
      const centre = this.anchor.worldXAtRow(it.row);
      const left = this.lying(it.id);
      if (centre === null) continue;
      const [x, z] = [centre + it.side * ROADKILL_X_M, -it.row * rowSpacing];
      const there = left === null || left.includes(it.kind);
      if (there) {
        const { w, h } = ITEMS[it.kind];
        const mesh = this.pooled(this.bodies, body++);
        mesh.material = this.card(it.kind);
        mesh.scale.set(w * SQUARE_M * -it.side, h * SQUARE_M, 1);
        mesh.position.set(x, it.y + (h * SQUARE_M) / 2 - SINK_M, z);
      }
      // Nothing to eat on an antler.
      if (it.kind === 'antler') continue;
      const near = Math.abs(it.row - playerRow) * rowSpacing < SCARED_M;
      const off = !there || near ? dt : -dt;
      it.scattered = Math.min(1, Math.max(0, it.scattered + off / SCATTER_SEC));
      if (it.scattered === 1 || lamps > ROOST_LAMPS) continue;
      for (let i = 0; i < BIRDS; i++) {
        const turn = (this.clock * TURNS_PER_SEC + i / BIRDS + it.row * 0.37) * Math.PI * 2;
        const flaps = it.scattered > 0 || (this.clock * 0.31 + i * 0.4) % 1 < 0.18;
        const mesh = this.pooled(this.birds, bird++);
        const up = this.wings[flaps && (this.clock * 5 + i) % 1 < 0.5 ? 0 : 1];
        if (up) mesh.material = up;
        const wide = CIRCLE.radius * (1 + it.scattered * 2) - i * 0.9;
        mesh.position.set(
          x + Math.cos(turn) * wide,
          it.y + CIRCLE.up + i * CIRCLE.step + it.scattered ** 2 * SCATTER_UP_M,
          z + Math.sin(turn) * wide,
        );
        // Side on, half its wings are behind the other half.
        const seen = 0.55 + 0.45 * Math.abs(Math.sin(turn));
        mesh.scale.set(CIRCLE.span * seen, (CIRCLE.span * BIRD.h) / BIRD.w, 1);
        mesh.rotation.z = Math.cos(turn) * 0.35;
      }
    }
    for (const mesh of [...this.bodies.slice(body), ...this.birds.slice(bird)]) {
      mesh.visible = false;
    }
  }

  dispose(): void {
    this.plane.dispose();
    for (const mat of [...this.cards.values(), ...this.wings]) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.group.removeFromParent();
  }

  private pooled(pool: THREE.Mesh[], i: number): THREE.Mesh {
    let mesh = pool[i];
    if (!mesh) {
      mesh = new THREE.Mesh(this.plane, this.wings[1]);
      pool.push(mesh);
      this.group.add(mesh);
    }
    mesh.visible = true;
    return mesh;
  }

  private card(kind: ItemKind): THREE.MeshLambertMaterial {
    let mat = this.cards.get(kind);
    if (!mat) {
      mat = cutoutMaterial(loadColorTexture(itemUrl(kind), configureCutout), 0xffffff);
      this.cards.set(kind, mat);
    }
    return mat;
  }
}

export function roadkillPoi(r: RoadkillInstance, y: number, rowSpacing: number): PointOfInterest {
  return {
    id: r.id,
    kind: 'roadkill',
    name: r.kind === 'antler' ? 'SOMETHING SHED' : 'ROADKILL',
    row: r.row,
    localX: r.side * ROADKILL_X_M,
    y: y + MARK_UP_M,
    stop: {
      row: r.row - STOP_SHORT_M / rowSpacing,
      lastRow: r.row,
      // There is no lane: the edge of the pavement is near enough.
      laneX: () => r.side * (ROAD_HALF_M - 1.3),
      side: r.side,
      extraRoomM: () => 0,
    },
  };
}
