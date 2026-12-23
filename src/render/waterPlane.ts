import * as THREE from 'three';
import { DEFAULT_WATER_PARAMS } from '../world/waterline.ts';
import type { DayColor, DayNightSample } from './dayNight.ts';

export interface WaterPlaneParams {
  /** Water level in scene space, metres. */
  y: number;
  /** Edge length of the square plane in world units. */
  size: number;
}

export const DEFAULT_WATER_PLANE: WaterPlaneParams = {
  y: DEFAULT_WATER_PARAMS.y,
  size: 2048,
};

/** The bright path under the sun or moon. */
export interface WaterGlitter {
  /** Metres sideways per metre ahead. 0 runs straight up the view. */
  bearing: number;
  /** Half-width of the path, in the same slope units. */
  width: number;
  /** Share of streaks lit in the middle of the path, 0–1. */
  strength: number;
  color: DayColor;
}

/** Sideways slope of the path with the sun on the horizon. The view's edge is near 0.79. */
const LOW_SUN_BEARING = 0.5;
/** The backdrop slides 1.3 × swing at 740 m, and the path has to turn with it. */
const SWING_TO_BEARING = 1.3 / 740;

/**
 * The sun lights the land from behind the camera and is never drawn, so the
 * path takes only its side of the sky: right at dawn, left at dusk. A high
 * sun scatters a few sparks widely; a low one draws a dense, narrow path.
 */
export function waterGlitter(day: DayNightSample, swing: number): WaterGlitter {
  const turn = swing * SWING_TO_BEARING;
  const up = day.sunElevation;
  if (up > -0.12) {
    const low = 1 - THREE.MathUtils.smoothstep(up, 0.12, 0.75);
    const lit = THREE.MathUtils.smoothstep(up, -0.12, 0.04);
    const side = Math.sign(day.sun.x) * Math.sqrt(Math.max(0, 1 - up * up));
    return {
      bearing: side * LOW_SUN_BEARING + turn,
      width: 0.5 - 0.34 * low,
      strength: lit * (0.05 + 0.4 * low),
      // Cream overhead, gold as it sinks.
      color: { r: 1, g: 0.95 - 0.23 * low, b: 0.84 - 0.44 * low },
    };
  }
  return {
    bearing: day.moonAcross * LOW_SUN_BEARING + turn,
    width: 0.14,
    // From nothing where the sun path ends, so the two never swap at a visible level.
    strength: day.moon * 0.3 * THREE.MathUtils.smoothstep(-up, 0.12, 0.4),
    color: { r: 0.62, g: 0.7, b: 0.86 },
  };
}

/**
 * Large horizontal water surface at a fixed scene Y. Attached to the scene
 * root (not worldRoot) so it always surrounds the camera; the ripples are
 * looked up in the land's frame, so they still pass by with the shore.
 */
export class WaterPlane {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshLambertMaterial;
  private params: WaterPlaneParams;
  private readonly uniforms = {
    waterTime: { value: 0 },
    landFromScene: { value: new THREE.Matrix4() },
    skyLow: { value: new THREE.Color() },
    glitterColor: { value: new THREE.Color() },
    /** Bearing, half-width, strength. */
    glitter: { value: new THREE.Vector3(0, 0.3, 0) },
  };

  constructor(params: WaterPlaneParams = DEFAULT_WATER_PLANE) {
    this.params = params;
    this.geometry = new THREE.PlaneGeometry(params.size, params.size);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = createWaterMaterial(this.uniforms);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.position.y = params.y;
    this.mesh.frustumCulled = false;
  }

  getParams(): WaterPlaneParams {
    return this.params;
  }

  setParams(params: WaterPlaneParams): void {
    this.params = params;
    this.mesh.position.y = params.y;
  }

  /** Seconds the surface has been moving. The shore foam keeps the same time. */
  getTime(): number {
    return this.uniforms.waterTime.value;
  }

  /** `land` is this frame's world-root matrix. `swing` is what the sky was given. */
  update(dt: number, land: THREE.Matrix4, day: DayNightSample, swing: number): void {
    const u = this.uniforms;
    u.waterTime.value += dt;
    u.landFromScene.value.copy(land).invert();
    // Display colours into the linear frame, the way the sky shader does it.
    u.skyLow.value.setRGB(day.skyLow.r, day.skyLow.g, day.skyLow.b).convertSRGBToLinear();
    const g = waterGlitter(day, swing);
    u.glitter.value.set(g.bearing, g.width, g.strength);
    u.glitterColor.value.setRGB(g.color.r, g.color.g, g.color.b).convertSRGBToLinear();
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

function mustReplace(source: string, token: string, replacement: string): string {
  if (!source.includes(token)) throw new Error(`water shader is missing ${token}`);
  return source.replace(token, replacement);
}

function createWaterMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0x2c6f78, toneMapped: false });
  material.customProgramCacheKey = () => 'mode7-water-v1';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = mustReplace(
      shader.vertexShader,
      '#include <common>',
      '#include <common>\nvarying vec3 vScenePos;',
    );
    shader.vertexShader = mustReplace(
      shader.vertexShader,
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvScenePos = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <common>',
      `#include <common>
varying vec3 vScenePos;
uniform float waterTime;
uniform mat4 landFromScene;
uniform vec3 skyLow;
uniform vec3 glitterColor;
uniform vec3 glitter;

float waterHash(vec2 p) {
  p = mod(p, 1024.0);
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// One streak per cell, brightening and fading on its own clock. Rows are
// staggered so streak ends do not line up.
float streaks(vec2 at, vec2 cell, float rate) {
  float row = floor(at.y / cell.y);
  float along = at.x / cell.x + waterHash(vec2(row, 7.0)) * 5.0;
  float col = floor(along);
  float phase = waterHash(vec2(col, row));
  float wave = 0.5 + 0.5 * sin(6.2832 * (phase + waterTime * rate * (0.6 + 0.8 * phase)));
  // Fading toward its ends, a streak grows from the middle and shrinks back into it.
  float mid = abs(fract(along) - 0.5) * 2.0;
  return wave * (1.0 - 0.45 * mid * mid);
}`,
    );
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <color_fragment>',
      `#include <color_fragment>
vec3 toWater = vScenePos - cameraPosition;
float waterDist = length(toWater);
vec2 waterAt = (landFromScene * vec4(vScenePos, 1.0)).xz;
// Streaks keep about the same size on the pixel grid: cells double with distance, so none
// gets thinner than a grid row and flickers.
float rowM = waterDist * waterDist / (max(2.0, -toWater.y) * 400.0);
float lodY = max(0.0, log2(max(rowM, 0.001) * 1.8));
float lodX = max(1.0, log2(waterDist * 0.04));
vec2 fine = vec2(exp2(floor(lodX)), exp2(floor(lodY)));
vec2 coarse = vec2(fine.x, fine.y * 2.0);
float between = step(waterHash(floor(waterAt / vec2(fine.x, coarse.y))), fract(lodY));
vec2 waterCell = mix(fine, coarse, between);
float ripple = streaks(waterAt, waterCell, 0.22);
diffuseColor.rgb *= 1.0 + 0.2 * smoothstep(0.7, 0.8, ripple) - 0.16 * (1.0 - smoothstep(0.14, 0.22, ripple));
// Low angles mirror the sky, steep ones show the water.
float graze = pow(1.0 - clamp(-toWater.y / waterDist, 0.0, 1.0), 5.0);`,
    );
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <opaque_fragment>',
      `outgoingLight = mix(outgoingLight, skyLow, graze * (0.22 + 0.16 * step(0.55, ripple)));
#include <opaque_fragment>`,
    );
    // After the fog: the path has to carry on into the haze, or it stops at mid-distance.
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <fog_fragment>',
      `#include <fog_fragment>
float ahead = max(1.0, -toWater.z);
float offPath = abs(toWater.x / ahead - glitter.x) / glitter.y;
float path = exp(-offPath * offPath * 1.6) * step(0.0, -toWater.z);
float spark = streaks(waterAt + 311.0, waterCell * vec2(0.5, 1.0), 0.5);
float lit = step(1.0 - path * glitter.z, spark);
float haze = 1.0 - 0.75 * smoothstep(120.0, 440.0, waterDist);
gl_FragColor.rgb = mix(gl_FragColor.rgb, glitterColor, lit * haze * 0.85);
gl_FragColor.rgb += glitterColor * path * glitter.z * 0.1 * haze;`,
    );
  };
  return material;
}
