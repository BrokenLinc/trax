import * as THREE from 'three';

import type { SpriteAnchor } from './spriteLayer.ts';

const DASH_M = 0.9;
const GAP_M = 1.1;
const DASH_HALF_M = 0.14;
/** The bar across the lane where the bike will stand. */
const STOP_HALF_M = 0.9;
const STOP_DEPTH_M = 0.35;
/** Clear of the pull-off decal it is drawn over. */
const LIFT_M = 0.08;
/** Vertices in one dash: two triangles. */
const DASH_VERTS = 6;

export interface PullInRoute {
  startRow: number;
  targetRow: number;
  rowSpacing: number;
  /** Metres from the centreline at a row, as the bike will ride it. */
  x: (row: number) => number;
  /** Centreline shift from `targetRow` to a row; see `centrelineShift`. */
  shift: (row: number) => number;
  /** Ground height, world Y. */
  ground: (row: number, localX: number) => number;
}

/**
 * Dashes along the route, nearest first, then the stop bar. Built around the
 * target row on the centreline, like a building is around its own row.
 */
export function buildPullInPath(route: PullInRoute): Float32Array {
  const { startRow, targetRow, rowSpacing } = route;
  const pos: number[] = [];
  const quad = (r0: number, r1: number, half: number): void => {
    const vert = (row: number, side: number): void => {
      const x = route.x(row) + side * half;
      pos.push(
        route.shift(row) + x,
        route.ground(row, x) + LIFT_M,
        -(row - targetRow) * rowSpacing,
      );
    };
    vert(r0, -1);
    vert(r0, 1);
    vert(r1, 1);
    vert(r0, -1);
    vert(r1, 1);
    vert(r1, -1);
  };
  const dash = DASH_M / rowSpacing;
  const pitch = (DASH_M + GAP_M) / rowSpacing;
  for (let r = startRow; r + dash < targetRow; r += pitch) quad(r, r + dash, DASH_HALF_M);
  quad(targetRow, targetRow + STOP_DEPTH_M / rowSpacing, STOP_HALF_M);
  return new Float32Array(pos);
}

/** The dotted line on the ground showing where the bike is about to take itself. */
export class PullInPath {
  private readonly material = new THREE.MeshBasicMaterial({
    color: 0xffd98a,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  private mesh: THREE.Mesh | null = null;
  private route: PullInRoute | null = null;

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly anchor: SpriteAnchor,
  ) {}

  show(route: PullInRoute): void {
    this.hide();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(buildPullInPath(route), 3));
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'pull-in-path';
    this.mesh.renderOrder = 2;
    this.parent.add(this.mesh);
    this.route = route;
  }

  /** Follow the road's anchor and drop the dashes the bike has already covered. */
  update(playerRow: number, visible: boolean): void {
    if (!this.mesh || !this.route) return;
    const { startRow, targetRow, rowSpacing } = this.route;
    const x = this.anchor.worldXAtRow(targetRow);
    this.mesh.visible = visible && x !== null;
    if (x === null) return;
    this.mesh.position.set(x, 0, -targetRow * rowSpacing);
    const total = this.mesh.geometry.getAttribute('position').count;
    const covered = Math.ceil(((playerRow - startRow) * rowSpacing) / (DASH_M + GAP_M));
    const first = Math.min(total - DASH_VERTS, Math.max(0, covered) * DASH_VERTS);
    this.mesh.geometry.setDrawRange(first, total - first);
  }

  hide(): void {
    this.mesh?.geometry.dispose();
    this.mesh?.removeFromParent();
    this.mesh = null;
    this.route = null;
  }

  dispose(): void {
    this.hide();
    this.material.dispose();
  }
}
