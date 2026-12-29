import * as THREE from 'three';

/**
 * A stovepipe with smoke coming out of it: somebody is home. It has to read
 * from as far off as the house does, so the puffs are few and big.
 */

const PUFFS = 9;
/** Seconds from the pipe to nothing. */
const LIFE_SEC = 7;
const RISE_M = 10;
/** How far it leans by the top. */
const LEAN_M = 4;
const [SMALL_M, BIG_M] = [0.6, 3.4];
/** Low, by day too: the picture is brightened later, and pale smoke is lost against snow and sky. */
const [DAY_SHADE, NIGHT_SHADE] = [0.42, 0.36];
const PIPE = { w: 0.24, h: 1.1, sunkM: 0.6 } as const;

/** A ragged round puff, in whole pixels. */
function puffTexture(): THREE.DataTexture {
  const n = 12;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const ragged = ((x * 7 + y * 13) % 5) * 0.05;
      // Dark underneath.
      const shade = 92 + Math.floor((y / n) * 4) * 22;
      data.set([shade, shade, shade, d + ragged < 0.95 ? 255 : 0], (y * n + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class ChimneySmoke {
  private readonly smoke = new THREE.MeshBasicMaterial({
    map: puffTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  private readonly iron = new THREE.MeshLambertMaterial({ color: '#3a3532' });
  private readonly plumes = new Set<THREE.BufferGeometry>();
  private time = 0;

  /** A pipe and its smoke, to stand at a point on a roof. */
  make(x: number, y: number, z: number): THREE.Mesh[] {
    const pipe = new THREE.Mesh(new THREE.BoxGeometry(PIPE.w, PIPE.h, PIPE.w), this.iron);
    pipe.position.set(x, y + PIPE.h / 2 - PIPE.sunkM, z);
    const geometry = new THREE.BufferGeometry();
    const corners = PUFFS * 4;
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(corners * 4), 4));
    const uv = Array.from({ length: PUFFS }, () => [0, 0, 1, 0, 1, 1, 0, 1]).flat();
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geometry.setIndex(
      Array.from({ length: PUFFS }, (_, i) => [0, 1, 2, 0, 2, 3].map((c) => c + i * 4)).flat(),
    );
    this.shape(geometry);
    this.plumes.add(geometry);
    geometry.addEventListener('dispose', () => this.plumes.delete(geometry));
    const plume = new THREE.Mesh(geometry, this.smoke);
    plume.position.set(x, y + PIPE.h - PIPE.sunkM, z);
    // It never holds still long enough to keep bounds for.
    plume.frustumCulled = false;
    for (const mesh of [pipe, plume]) mesh.userData['sharedMaterial'] = true;
    return [pipe, plume];
  }

  setLampLevel(level: number): void {
    this.smoke.color.setScalar(DAY_SHADE + (NIGHT_SHADE - DAY_SHADE) * level);
  }

  drift(dt: number): void {
    if (dt <= 0) return;
    this.time += dt;
    for (const plume of this.plumes) this.shape(plume);
  }

  private shape(geometry: THREE.BufferGeometry): void {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const color = geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < PUFFS; i++) {
      const age = (this.time / LIFE_SEC + i / PUFFS) % 1;
      const half = (SMALL_M + (BIG_M - SMALL_M) * age) / 2;
      const x = LEAN_M * age * age + Math.sin(age * 9 + i) * 0.15;
      const y = RISE_M * age;
      // Solid most of the way: half gone, it can't be told from what is behind it.
      const opacity = Math.min(1, age * 8, (1 - age) * 2.5);
      for (const [c, [dx, dy]] of CORNERS.entries()) {
        position.setXYZ(i * 4 + c, x + dx * half, y + dy * half, 0);
        color.setXYZW(i * 4 + c, 1, 1, 1, opacity);
      }
    }
    position.needsUpdate = color.needsUpdate = true;
  }

  dispose(): void {
    this.smoke.map?.dispose();
    this.smoke.dispose();
    this.iron.dispose();
  }
}

const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;
