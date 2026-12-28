import * as THREE from 'three';

import { colorHex, type DayNightSample } from './dayNight.ts';
import { loadColorTexture } from './loadTexture.ts';

const CLOUD_A_URL = '/sprites/cloud-bank.png';
const CLOUD_B_URL = '/sprites/cloud-streak.png';
const HORIZON_URL = '/sprites/horizon-peak.png';

/** Width over height of `horizon-peak.png`. */
const HORIZON_ASPECT = 768 / 240;

/** One copy of the mountain strip, metres. Its aspect is the PNG's. */
const HORIZON_TILE_W = 980;
const HORIZON_TILE_H = HORIZON_TILE_W / HORIZON_ASPECT;
/** Copies side by side, each mirrored so its edge meets its neighbour. Odd keeps a peak in the middle. */
const HORIZON_TILES = 5;

/** The haze card's height, metres. It is opaque at the bottom and gone at the top. */
const HAZE_H = 260;

/**
 * The sky and the stars, metres. Wide enough for a camera turned toward a
 * building, on a bend that has already slid them sideways.
 */
const SKY_W = 4400;
const SKY_H = 1100;
/** Copies of the star picture side by side, so that a wider sky keeps its stars small. */
const STAR_TILES = SKY_W / 2200;

/**
 * Holds a backdrop card at the camera's far limit. A turned camera puts one
 * side of a card further off than the other, past where drawing stops.
 */
const PIN_FAR = 'gl_Position.z = gl_Position.w * 0.99999;';

const SKY_VERTEX = `varying float vSkyV;
void main() {
  vSkyV = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${PIN_FAR}
}`;

/** Horizon to the top of the view. Colours arrive as sRGB; the frame is linear. */
const SKY_FRAGMENT = `uniform vec3 top;
uniform vec3 low;
varying float vSkyV;
void main() {
  float t = smoothstep(0.0, 1.0, clamp((vSkyV - 0.43) / 0.4, 0.0, 1.0));
  gl_FragColor = vec4(pow(mix(low, top, t), vec3(2.2)), 1.0);
}`;
const MOON_URL = '/sprites/moon.png';

/** World size of the moon card. Half the old generated disc. */
const MOON_SIZE = 39;

interface CloudSlot {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  altitude: number;
}

/**
 * What slides the backdrop sideways.
 *
 * - `heading`: the turn the player has made. The world is sheared by the
 *   road's tangent slope under the player every frame; that slope's angle
 *   is the fake heading, and a far card slides by it as if the view turned.
 *   A steady curve keeps the sky moving for as long as the turn lasts.
 * - `lookahead`: the road's sideways offset one fog distance ahead,
 *   relative to the player's tangent. It moves as a bend comes into view
 *   and then holds through it, so it reads as pinned mid-turn.
 */
export type BackdropSwingMode = 'heading' | 'lookahead';
export const BACKDROP_SWING_MODES: readonly BackdropSwingMode[] = ['heading', 'lookahead'];

/** Share of the road swing. 0 locks a cloud in place, 1 follows the bend. */
export interface SkyCloudParallax {
  near: number;
  far: number;
  mode: BackdropSwingMode;
  /**
   * `heading` mode: metres of swing per radian of turn. A card at distance
   * D, sliding by D per radian, holds its bearing like a real far object;
   * the sky (×1.3 at 820 m) and horizon (×1.3 at 740 m) sit close to that at 600.
   */
  headingScaleM: number;
}

/**
 * Backdrop swing for a turn: the tangent slope (metres sideways per row)
 * as an angle, times the scale. Negative, so turning right slides the
 * scenery left, as it would through a windscreen.
 */
export function headingSwing(tangentSlope: number, rowSpacing: number, scaleM: number): number {
  return -scaleM * Math.atan2(tangentSlope, rowSpacing);
}

/** Closest and farthest cloud cards. The one between them is a blend of these. */
const CLOUD_NEAR_Z = 230;
const CLOUD_FAR_Z = 380;

const DEFAULT_CLOUD_PARALLAX: SkyCloudParallax = {
  near: 0.45,
  far: 0.65,
  mode: 'heading',
  headingScaleM: 600,
};

function configureBackdrop(tex: THREE.Texture): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (tex.image) tex.needsUpdate = true;
}

function configureHorizon(tex: THREE.Texture): void {
  configureBackdrop(tex);
  tex.wrapS = THREE.MirroredRepeatWrapping;
  tex.repeat.x = HORIZON_TILES;
}

function pinFar(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>\n${PIN_FAR}`,
    );
  };
}

/** One column of alpha, solid at the bottom and easing out at the top. */
function createHazeTexture(): THREE.DataTexture {
  const h = 64;
  const data = new Uint8Array(h * 4);
  for (let y = 0; y < h; y++) {
    const t = Math.min(1, Math.max(0, (y / (h - 1) - 0.4) / 0.6));
    data.set([255, 255, 255, Math.round(255 * (1 - t) * (1 - t))], y * 4);
  }
  const tex = new THREE.DataTexture(data, 1, h);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Daytime backdrop. The cards face world +Z and only copy the camera's Y,
 * so a climb keeps the sky in frame without billboarding.
 * A corner passes in `swing`, metres of sideways slide; see
 * `BackdropSwingMode` for where it comes from. Each cloud takes a share of that swing, blended from `near` at
 * the closest card to `far` at the farthest. Fog is off: the terrain fog
 * already fades the hills into this horizon.
 */
export class SkyRig {
  readonly group = new THREE.Group();
  private readonly sky: THREE.Mesh;
  private readonly horizon: THREE.Mesh;
  /** Fog-coloured veil over the feet of the mountains, so fogged hills dissolve into it. */
  private readonly haze: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly horizonMaterial: THREE.MeshBasicMaterial;
  private readonly stars: THREE.Mesh;
  private readonly moon: THREE.Mesh;
  private readonly clouds: CloudSlot[];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly cloudParallax: SkyCloudParallax = { ...DEFAULT_CLOUD_PARALLAX };

  constructor() {
    const cloudA = loadColorTexture(CLOUD_A_URL, configureBackdrop);
    const cloudB = loadColorTexture(CLOUD_B_URL, configureBackdrop);
    const horizonTex = loadColorTexture(HORIZON_URL, configureHorizon);
    const moonTex = loadColorTexture(MOON_URL, configureBackdrop);
    this.textures.push(cloudA, cloudB, horizonTex, moonTex);

    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.materials.push(this.skyMaterial);
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(SKY_W, SKY_H), this.skyMaterial);
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    const horizonMat = new THREE.MeshBasicMaterial({
      map: horizonTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.horizonMaterial = horizonMat;
    this.materials.push(horizonMat);
    this.horizon = new THREE.Mesh(
      new THREE.PlaneGeometry(HORIZON_TILE_W * HORIZON_TILES, HORIZON_TILE_H),
      horizonMat,
    );
    this.horizon.renderOrder = -80;
    this.horizon.frustumCulled = false;
    this.group.add(this.horizon);

    const hazeMat = new THREE.MeshBasicMaterial({
      map: createHazeTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.materials.push(hazeMat);
    this.textures.push(hazeMat.map as THREE.Texture);
    this.haze = new THREE.Mesh(new THREE.PlaneGeometry(4500, HAZE_H), hazeMat);
    this.haze.renderOrder = -70;
    this.haze.frustumCulled = false;
    this.group.add(this.haze);

    const starMat = new THREE.MeshBasicMaterial({
      map: createStarTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      opacity: 0,
    });
    pinFar(starMat);
    this.materials.push(starMat);
    this.textures.push(starMat.map as THREE.Texture);
    this.stars = new THREE.Mesh(new THREE.PlaneGeometry(SKY_W, SKY_H), starMat);
    this.stars.renderOrder = -90;
    this.stars.frustumCulled = false;
    this.stars.visible = false;
    this.group.add(this.stars);

    const moonMat = new THREE.MeshBasicMaterial({
      map: moonTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      opacity: 0,
    });
    this.materials.push(moonMat);
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(MOON_SIZE, MOON_SIZE), moonMat);
    this.moon.renderOrder = -75;
    this.moon.frustumCulled = false;
    this.moon.visible = false;
    // Child of the horizon card, so a bend slides the moon with the mountains.
    this.horizon.add(this.moon);

    const layout: Array<{
      tex: THREE.Texture;
      x: number;
      z: number;
      altitude: number;
      w: number;
      h: number;
    }> = [
      { tex: cloudA, x: -190, z: -280, altitude: 84, w: 200, h: (200 * 96) / 299 },
      { tex: cloudB, x: 170, z: -230, altitude: 98, w: 250, h: (250 * 56) / 341 },
      { tex: cloudA, x: 270, z: -380, altitude: 72, w: 200, h: (200 * 96) / 299 },
    ];

    this.clouds = layout.map((slot) => {
      const mat = new THREE.MeshBasicMaterial({
        map: slot.tex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        side: THREE.FrontSide,
      });
      this.materials.push(mat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(slot.w, slot.h), mat);
      mesh.renderOrder = -50;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, x: slot.x, z: slot.z, altitude: slot.altitude };
    });
  }

  /** Live object. Mutate it, or pass it back through `setCloudParallax`. */
  getCloudParallax(): SkyCloudParallax {
    return this.cloudParallax;
  }

  setCloudParallax(parallax: SkyCloudParallax): void {
    Object.assign(this.cloudParallax, parallax);
  }

  /**
   * `cameraY` is the chase eye height. `swing` is metres of sideways slide,
   * from `headingSwing` or the look-ahead offset. `day` tints the cards and fades the stars and moon.
   * Rotation stays identity.
   */
  update(cameraY: number, swing: number, day: DayNightSample): void {
    const skyX = swing * 1.3;
    const horizonX = swing * 1.3;
    this.sky.position.set(skyX, cameraY + 70, -820);
    this.sky.quaternion.identity();
    this.sky.rotation.set(0, 0, 0);
    const { top, low } = this.skyMaterial.uniforms;
    (top?.value as THREE.Color).setRGB(day.skyTop.r, day.skyTop.g, day.skyTop.b);
    (low?.value as THREE.Color).setRGB(day.skyLow.r, day.skyLow.g, day.skyLow.b);
    this.horizon.position.set(horizonX, cameraY + HORIZON_TILE_H * 0.5 - 72, -740);
    this.horizon.quaternion.identity();
    this.horizon.rotation.set(0, 0, 0);
    // The range is tens of kilometres off, so it gives up some contrast to the air.
    this.horizonMaterial.color.setRGB(day.horizon.r, day.horizon.g, day.horizon.b);
    this.horizonMaterial.opacity = 0.82;
    this.haze.position.set(0, cameraY + 38, -730);
    if (this.haze.material instanceof THREE.MeshBasicMaterial) {
      // Same conversion as the scene fog, or the two would not match.
      this.haze.material.color.setHex(colorHex(day.fog));
    }
    this.stars.position.set(skyX, cameraY + 78, -800);
    this.stars.quaternion.identity();
    this.stars.rotation.set(0, 0, 0);
    const starMat = this.stars.material;
    if (starMat instanceof THREE.MeshBasicMaterial) {
      starMat.opacity = day.star;
      this.stars.visible = day.star > 0.02;
    }
    // Local to the horizon card: same swing, sitting up in the sky in front of it.
    this.moon.position.set(day.moonAcross * 460, 28 + day.moonUp * 210, 20);
    this.moon.quaternion.identity();
    this.moon.rotation.set(0, 0, 0);
    const moonMat = this.moon.material;
    if (moonMat instanceof THREE.MeshBasicMaterial) {
      moonMat.opacity = day.moon;
      // Parked. The fill light still stands in for it.
      this.moon.visible = false;
    }
    const span = CLOUD_FAR_Z - CLOUD_NEAR_Z;
    for (const cloud of this.clouds) {
      const depth = THREE.MathUtils.clamp((-cloud.z - CLOUD_NEAR_Z) / span, 0, 1);
      const share = THREE.MathUtils.lerp(this.cloudParallax.near, this.cloudParallax.far, depth);
      cloud.mesh.position.set(cloud.x + swing * share, cameraY + cloud.altitude, cloud.z);
      cloud.mesh.quaternion.identity();
      cloud.mesh.rotation.set(0, 0, 0);
      paint(cloud.mesh, day.cloud);
    }
  }

  dispose(): void {
    this.sky.geometry.dispose();
    this.horizon.geometry.dispose();
    this.haze.geometry.dispose();
    this.stars.geometry.dispose();
    this.moon.geometry.dispose();
    for (const cloud of this.clouds) cloud.mesh.geometry.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.group.removeFromParent();
  }
}

function paint(mesh: THREE.Mesh, color: { r: number; g: number; b: number }): void {
  const mat = mesh.material;
  if (mat instanceof THREE.MeshBasicMaterial) mat.color.setRGB(color.r, color.g, color.b);
}

/** Pinpoints on a clear night. The card is huge, so each star is one texel plus a faint halo. */
function createStarTexture(): THREE.DataTexture {
  const w = 2048;
  const h = 1024;
  const data = new Uint8Array(w * h * 4);
  let n = 0x12345678;
  const rand = (): number => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
  const plot = (x: number, y: number, r: number, g: number, b: number, a: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = (y * w + x) * 4;
    const prev = data[p + 3] ?? 0;
    if (a < prev) return;
    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    data[p + 3] = a;
  };
  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    const roll = rand();
    const bright = roll > 0.96 ? 255 : roll > 0.7 ? 235 : 190;
    const warm = rand();
    const r = warm > 0.92 ? 255 : warm < 0.07 ? 176 : bright;
    const b = warm < 0.07 ? 255 : bright;
    plot(x, y, r, bright, b, 255);
    if (roll > 0.86) {
      const halo = roll > 0.96 ? 150 : 70;
      plot(x - 1, y, r, bright, b, halo);
      plot(x + 1, y, r, bright, b, halo);
      plot(x, y - 1, r, bright, b, halo);
      plot(x, y + 1, r, bright, b, halo);
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = STAR_TILES;
  // Keeps one whole copy in the middle.
  tex.offset.x = (1 - STAR_TILES) / 2;
  tex.needsUpdate = true;
  return tex;
}
