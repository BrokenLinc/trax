import * as THREE from 'three';

import { createRng, type Rng } from '../world/rng.ts';
import type { SpriteAnchor } from './spriteLayer.ts';

/** Most cards alive at once. Emission stops rather than recycling a visible one. */
const MAX_CARDS = 120;
/** Below this the tyre rolls without lifting anything, rows/s. About 4 mph. */
const MIN_SPEED = 0.4;
/** Speed at which the dust is thickest, rows/s. About 55 mph. */
const FULL_SPEED = 6;
const PUFFS_PER_SEC = { slow: 7, fast: 88 };
const CHIPS_PER_SEC = { slow: 3, fast: 26 };
/**
 * Where the tyres meet the ground, metres ahead of the rider card. The chase
 * view cuts off just under the rear tyre, so the front one's dust, streaming
 * back along the bike, is most of what shows.
 */
const TYRES_M = { front: 1.3, rear: -0.25 };
const FRONT_SHARE = 0.55;
/**
 * Air dragged along by the bike carries fresh dust at this share of its speed.
 * Hardly any at a crawl, where the bike rolls out of its own dust.
 */
const WAKE = { slow: 0.3, fast: 0.93 };
const DRAG_PER_SEC = 0.45;
const GRAVITY = 9.8;
/** Dust dissolves between these distances behind the bike, so none fills the lens. */
const NEAR_FADE_M = { start: 1.4, end: 3.6 };

/** Puff artwork: shapes across, dissolve steps down, one chip shape in the last column. */
const CELL_PX = 16;
const SHAPES = 4;
const COLS = SHAPES + 1;
const STAGES = 6;

export interface DustSource {
  /** Absolute row and metres from the centreline. */
  row: number;
  localX: number;
  /** World Y under the tyre. */
  groundY: number;
  /** Rows/s. */
  speed: number;
  /** 0 on asphalt or in the air, 1 on dirt. */
  dirt: number;
  rowSpacing: number;
}

export interface DustCard {
  row: number;
  localX: number;
  y: number;
  /** Rows/s along the road, then m/s across and up. */
  vRow: number;
  vx: number;
  vy: number;
  groundY: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  chip: boolean;
  shape: number;
  shade: number;
}

/**
 * Cards in the air, with no rendering. They live in road space, so they stay
 * where they were let go while the road carries them back past the camera.
 */
export abstract class CardField {
  readonly cards: DustCard[] = [];

  clear(): void {
    this.cards.length = 0;
  }

  /** `amount` scales how much is let go; 0 lets what is in the air settle. */
  abstract step(dt: number, src: DustSource, amount: number): void;

  /** Carry along what is in the air, and drop what is done. */
  protected drift(dt: number, src: DustSource): void {
    const drag = Math.exp(-DRAG_PER_SEC * dt);
    let kept = 0;
    for (const c of this.cards) {
      c.age += dt;
      const behindM = (src.row - c.row) * src.rowSpacing;
      if (c.age >= c.life || behindM > NEAR_FADE_M.end) continue;
      c.row += c.vRow * dt;
      c.localX += c.vx * dt;
      c.y += c.vy * dt;
      if (c.chip) c.vy -= GRAVITY * dt;
      else {
        c.vRow *= drag;
        c.vx *= drag;
        c.vy *= drag;
        c.size += c.grow * dt;
      }
      if (c.y < c.groundY) {
        // A chip that lands is done; it would only be another pebble.
        if (c.chip) continue;
        c.y = c.groundY;
      }
      this.cards[kept++] = c;
    }
    this.cards.length = kept;
  }

  protected add(card: DustCard): void {
    if (this.cards.length < MAX_CARDS) this.cards.push(card);
  }
}

/** What the tyres lift. */
export class DustField extends CardField {
  private readonly rng: Rng = createRng('dust');
  private puffDebt = 0;
  private chipDebt = 0;

  override clear(): void {
    super.clear();
    this.puffDebt = 0;
    this.chipDebt = 0;
  }

  step(dt: number, src: DustSource, amount: number): void {
    if (dt <= 0) return;
    this.drift(dt, src);
    const speed = Math.abs(src.speed);
    if (src.dirt <= 0 || amount <= 0 || speed < MIN_SPEED) {
      this.puffDebt = 0;
      this.chipDebt = 0;
      return;
    }
    const fast = Math.min(1, speed / FULL_SPEED);
    const rate = (r: { slow: number; fast: number }): number =>
      (r.slow + (r.fast - r.slow) * fast) * src.dirt * amount * dt;
    this.puffDebt += rate(PUFFS_PER_SEC);
    this.chipDebt += rate(CHIPS_PER_SEC);
    for (; this.puffDebt >= 1; this.puffDebt--) this.emit(src, dt, fast, false);
    for (; this.chipDebt >= 1; this.chipDebt--) this.emit(src, dt, fast, true);
  }

  private emit(src: DustSource, dt: number, fast: number, chip: boolean): void {
    const r = this.rng;
    // Thrown to either side, rarely straight back, so it comes out past the bike.
    const across = (r() < 0.5 ? -1 : 1) * (0.25 + 0.75 * r());
    const tyreM = r() < FRONT_SHARE ? TYRES_M.front : TYRES_M.rear;
    this.add({
      // Spread over the step's travel, or at speed the dust comes out in clumps.
      row: src.row + tyreM / src.rowSpacing - src.speed * dt * r(),
      localX: src.localX + across * 0.4,
      y: src.groundY + 0.05,
      vRow:
        src.speed *
        (chip ? 0.85 : WAKE.slow + (WAKE.fast - WAKE.slow) * Math.sqrt(fast)) *
        (0.92 + r() * 0.16),
      vx: across * (chip ? 1.6 : 0.3 + 2.1 * fast),
      vy: chip ? 1.2 + r() * 2 * (0.4 + fast) : 0.12 + r() * (0.2 + 1.2 * fast),
      groundY: src.groundY,
      age: 0,
      life: chip ? 0.9 : 0.5 + r() * (0.4 + 0.5 * fast),
      size: chip ? 0.05 + r() * 0.05 : 0.16 + r() * 0.16,
      grow: chip ? 0 : 0.3 + r() * 0.3 + fast * 0.6,
      chip,
      shape: Math.floor(r() * SHAPES),
      shade: 0.88 + r() * 0.24,
    });
  }
}

/** Metres: the engine, from the rider card and off the road, and how far apart its sides are. */
const ENGINE_M = { ahead: 0.35, up: 0.55, side: 0.42 };
const SMOKE_PER_SEC = 30;

/** Smoke off something burning on the engine: up past the rider when stopped, trailing when not. */
export class SmokeField extends CardField {
  private readonly rng: Rng = createRng('smoke');
  private debt = 0;

  step(dt: number, src: DustSource, amount: number): void {
    if (dt <= 0) return;
    this.drift(dt, src);
    this.debt = amount > 0 ? this.debt + SMOKE_PER_SEC * amount * dt : 0;
    const r = this.rng;
    for (; this.debt >= 1; this.debt--) {
      const side = r() < 0.5 ? -1 : 1;
      this.add({
        row: src.row + ENGINE_M.ahead / src.rowSpacing - src.speed * dt * r(),
        localX: src.localX + side * ENGINE_M.side * (0.7 + 0.6 * r()),
        y: src.groundY + ENGINE_M.up,
        vRow: src.speed * (0.93 + r() * 0.06),
        vx: side * r() * 0.35,
        vy: 1.3 + r() * 1.1,
        groundY: src.groundY,
        age: 0,
        life: 1.1 + r() * 1.1,
        size: 0.22 + r() * 0.16,
        grow: 0.45 + r() * 0.35,
        chip: false,
        shape: Math.floor(r() * SHAPES),
        shade: 0.6 + r() * 0.5,
      });
    }
  }
}

/** How far a card has dissolved, 0 whole to 1 gone: by age, or by nearing the camera. */
export function dustDissolve(card: DustCard, behindM: number): number {
  const old = card.chip ? 0 : card.age / card.life;
  const near = (behindM - NEAR_FADE_M.start) / (NEAR_FADE_M.end - NEAR_FADE_M.start);
  return Math.min(1, Math.max(0, old, near));
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Lumpy puffs that dissolve through an ordered dither: hard pixels, never a soft blur. */
export function paintDustAtlas(): { data: Uint8Array<ArrayBuffer>; width: number; height: number } {
  const width = CELL_PX * COLS;
  const height = CELL_PX * STAGES;
  const data = new Uint8Array(width * height * 4);
  const plot = (x: number, y: number, light: number): void => {
    const k = (y * width + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = Math.round(255 * light);
    data[k + 3] = 255;
  };
  for (let shape = 0; shape < SHAPES; shape++) {
    const rng = createRng(`dust-puff-${shape}`);
    const lumps = Array.from({ length: 6 }, () => {
      const a = rng() * Math.PI * 2;
      const d = rng() * 3.6;
      return { x: 8 + Math.cos(a) * d, y: 7.5 + Math.sin(a) * d * 0.8, r: 2.4 + rng() * 2 };
    });
    for (let stage = 0; stage < STAGES; stage++) {
      const gone = stage / STAGES;
      for (let j = 0; j < CELL_PX; j++) {
        for (let i = 0; i < CELL_PX; i++) {
          let depth = -Infinity;
          for (const l of lumps)
            depth = Math.max(depth, l.r - Math.hypot(i + 0.5 - l.x, j + 0.5 - l.y));
          const cover = 0.6 + depth * 0.2 - gone * 0.95;
          if (cover <= ((BAYER[(j % 4) * 4 + (i % 4)] ?? 0) + 0.5) / 16) continue;
          // Lit from above, in three flat tones. Row 0 is the bottom of the card.
          const lit = j / CELL_PX + depth * 0.06;
          plot(shape * CELL_PX + i, stage * CELL_PX + j, lit > 0.66 ? 1 : lit > 0.4 ? 0.9 : 0.78);
        }
      }
    }
  }
  for (let j = 0; j < height; j++) {
    for (let i = SHAPES * CELL_PX; i < width; i++) plot(i, j, 0.72);
  }
  return { data, width, height };
}

/**
 * Lights reach dust as if it lay this far above the road: just under the tail
 * light, so that grazes it to a dim red. Flat on the road it would glare.
 */
const LIGHT_LIFT_M = 0.35;

/**
 * Light dust like the ground it hangs over. The tail light only shines down,
 * so lit as cards in the air the dust would be black specks over a red road.
 */
function lightLikeGround(shader: { vertexShader: string }): void {
  const project = '#include <project_vertex>';
  const viewPosition = 'vViewPosition = - mvPosition.xyz;';
  if (!shader.vertexShader.includes(viewPosition)) {
    throw new Error('dust: Lambert vertex shader has changed');
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', 'attribute float groundY;\n#include <common>')
    .replace(
      project,
      `${project}\nvec4 lightAt = vec4(position.x, groundY + ${LIGHT_LIFT_M.toFixed(2)}, position.z, 1.0);`,
    )
    .replace(viewPosition, 'vViewPosition = - (modelViewMatrix * lightAt).xyz;');
}

const DUST_COLOR = 0xd3bb8e;
export const SMOKE_COLOR = 0x35302d;

/** Draws dust or smoke, in one call. */
export class DustLayer {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private readonly position: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;
  private readonly groundY: THREE.BufferAttribute;

  constructor(
    parent: THREE.Object3D,
    private readonly anchor: SpriteAnchor,
    readonly field: CardField = new DustField(),
    color = DUST_COLOR,
  ) {
    const { data, width, height } = paintDustAtlas();
    const map = new THREE.DataTexture(data, width, height);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    const verts = MAX_CARDS * 4;
    this.position = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
    this.uv = new THREE.BufferAttribute(new Float32Array(verts * 2), 2);
    this.color = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
    this.groundY = new THREE.BufferAttribute(new Float32Array(verts), 1);
    for (const a of [this.position, this.uv, this.color, this.groundY])
      a.setUsage(THREE.DynamicDrawUsage);
    const normal = new Float32Array(verts * 3);
    for (let i = 0; i < verts; i++) normal[i * 3 + 1] = 1;
    const index: number[] = [];
    for (let v = 0; v < verts; v += 4) index.push(v, v + 1, v + 2, v, v + 2, v + 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('uv', this.uv);
    geometry.setAttribute('color', this.color);
    geometry.setAttribute('groundY', this.groundY);
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setIndex(index);
    const material = new THREE.MeshLambertMaterial({
      map,
      color,
      vertexColors: true,
      alphaTest: 0.5,
      toneMapped: false,
    });
    material.onBeforeCompile = lightLikeGround;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'dust';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  clear(): void {
    this.field.clear();
    this.mesh.visible = false;
  }

  update(dt: number, src: DustSource, amount: number): void {
    this.field.step(dt, src, amount);
    let n = 0;
    for (const c of this.field.cards) {
      const x0 = this.anchor.worldXAtRow(c.row);
      const gone = dustDissolve(c, (src.row - c.row) * src.rowSpacing);
      if (x0 === null || gone >= 1) continue;
      const half = c.size / 2;
      const x = x0 + c.localX;
      const z = -c.row * src.rowSpacing;
      const col = c.chip ? SHAPES : c.shape;
      const stage = Math.floor(gone * STAGES);
      const v = n * 4;
      for (let k = 0; k < 4; k++) {
        const right = k === 1 || k === 2 ? 1 : 0;
        const top = k >= 2 ? 1 : 0;
        // Puffs stand on their base, so they never sink into the ground as they grow.
        this.position.setXYZ(v + k, x + (right * 2 - 1) * half, c.y + top * c.size, z);
        this.uv.setXY(v + k, (col + right) / COLS, (stage + top) / STAGES);
        this.color.setXYZ(v + k, c.shade, c.shade, c.shade);
        this.groundY.setX(v + k, c.groundY);
      }
      n++;
    }
    this.mesh.visible = n > 0;
    if (n === 0) return;
    this.mesh.geometry.setDrawRange(0, n * 6);
    this.position.needsUpdate = true;
    this.uv.needsUpdate = true;
    this.color.needsUpdate = true;
    this.groundY.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
