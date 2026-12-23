import * as THREE from 'three';

import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import { loadColorTexture } from './loadTexture.ts';
import { ROCK_TILE_METRES } from './rockTexture.ts';
import { SHADOW_MASK_LAYOUT } from './shadowMask.ts';
import { ASPHALT_U_MAX, ASPHALT_U_MIN } from './terrainSurface.ts';

/** World metres per repeat of the forest-floor tile. */
export const GROUND_TILE_METRES = 13;

/**
 * Atlas sample stays fully in charge inside this distance from the
 * centreline (metres). Past {@link ROAD_BLEND_OUTER} the tiling ground
 * takes over, so distant hills are not a stretched edge texel.
 */
export const ROAD_BLEND_INNER = 6.8;
export const ROAD_BLEND_OUTER = 15;

const GROUND_URL = '/textures/ground-forest.png';

function mustReplace(source: string, token: string, replacement: string): string {
  if (!source.includes(token)) {
    throw new Error(`terrain shader is missing ${token}`);
  }
  return source.replace(token, replacement);
}

function configureGround(tex: THREE.Texture): void {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  if (tex.image) tex.needsUpdate = true;
}

export function createGroundTexture(): THREE.Texture {
  return loadColorTexture(GROUND_URL, configureGround);
}

/**
 * Lit terrain: the chunk atlas (road and near shoulder) blended into a
 * world-metre tiling ground map. `groundUv.x` is road-local X in metres
 * and `groundUv.y` is absolute Z. Vertex colors carry the hill tint. The
 * per-vertex `rock` weight swaps the ground for a rock texture on steep faces.
 */
/** Live shadow uniforms, shared with the terrain so it can update them without a recompile. */
export interface TerrainShadowUniforms {
  map: { value: THREE.Texture };
  strength: { value: number };
  tint: { value: THREE.Color };
  rowSpacing: { value: number };
}

/** The water's level and clock, for the wet band and foam along the shore. */
export interface TerrainWaterUniforms {
  level: { value: number };
  time: { value: number };
}

export function createTerrainMaterial(
  roadMap: THREE.Texture,
  groundMap: THREE.Texture,
  rockMap: THREE.Texture,
  shadow: TerrainShadowUniforms,
  water: TerrainWaterUniforms,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: roadMap,
    roughness: 0.92,
    metalness: 0,
    flatShading: false,
    side: THREE.DoubleSide,
    vertexColors: true,
  });

  material.customProgramCacheKey = () => 'mode7-terrain-ground-v21';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['groundMap'] = { value: groundMap };
    shader.uniforms['groundTile'] = { value: GROUND_TILE_METRES };
    shader.uniforms['roadBlendInner'] = { value: ROAD_BLEND_INNER };
    shader.uniforms['roadBlendOuter'] = { value: ROAD_BLEND_OUTER };
    shader.uniforms['roadHalf'] = { value: MODE7_DEFAULTS.terrain.roadColSpacing };
    shader.uniforms['roadUMin'] = { value: ASPHALT_U_MIN };
    shader.uniforms['roadUMax'] = { value: ASPHALT_U_MAX };
    shader.uniforms['rockMap'] = { value: rockMap };
    shader.uniforms['rockTile'] = { value: ROCK_TILE_METRES };
    shader.uniforms['waterLevel'] = water.level;
    shader.uniforms['waterTime'] = water.time;
    shader.uniforms['shadowMap'] = shadow.map;
    shader.uniforms['shadowStrength'] = shadow.strength;
    shader.uniforms['shadowTint'] = shadow.tint;
    shader.uniforms['shadowRowSpacing'] = shadow.rowSpacing;
    shader.uniforms['shadowHalfWidth'] = { value: SHADOW_MASK_LAYOUT.halfWidthM };
    shader.uniforms['shadowPeriod'] = { value: SHADOW_MASK_LAYOUT.periodRows };

    shader.vertexShader = mustReplace(
      shader.vertexShader,
      '#include <uv_pars_vertex>',
      `#include <uv_pars_vertex>
attribute vec2 groundUv;
attribute float rock;
varying vec2 vGroundUv;
varying vec2 vRockUv;
varying float vRock;`,
    );
    shader.vertexShader = mustReplace(
      shader.vertexShader,
      '#include <uv_vertex>',
      `#include <uv_vertex>
vGroundUv = groundUv;
// Along the road × height: a face parallel to the road gets level strata.
// Halved along the road, which the chase view foreshortens, so blocks stay blocky.
vRockUv = vec2(groundUv.y * 0.5, position.y);
vRock = rock;`,
    );

    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <uv_pars_fragment>',
      `#include <uv_pars_fragment>
uniform sampler2D groundMap;
uniform float groundTile;
uniform float roadBlendInner;
uniform float roadBlendOuter;
uniform float roadHalf;
uniform float roadUMin;
uniform float roadUMax;
uniform sampler2D rockMap;
uniform float rockTile;
uniform sampler2D shadowMap;
uniform float shadowStrength;
uniform vec3 shadowTint;
uniform float shadowRowSpacing;
uniform float shadowHalfWidth;
uniform float shadowPeriod;
uniform float waterLevel;
uniform float waterTime;
varying vec2 vGroundUv;
varying vec2 vRockUv;
varying float vRock;

float terrainHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
float terrainNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(terrainHash(i), terrainHash(i + vec2(1.0, 0.0)), f.x),
    mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}`,
    );
    shader.fragmentShader = mustReplace(
      shader.fragmentShader,
      '#include <map_fragment>',
      `// The chase view squashes the road lengthwise, so stock mip selection smears the lines sideways.
vec2 roadUv = vMapUv;
float pastEdge = abs(vGroundUv.x) - roadHalf;
if (pastEdge > 0.0) {
  // The vertex U spreads the whole shoulder over one landscape column, which cuts the painted
  // edge line in half and smears the outer part. Hold the lane's scale past the line, then
  // let the gravel spread out to where the ground tile takes over.
  float lane = (roadUMax - roadUMin) / (2.0 * roadHalf);
  float off = min(pastEdge, 0.6) * lane + max(0.0, pastEdge - 0.6) * lane * 0.4;
  roadUv.x = vGroundUv.x < 0.0 ? roadUMin - off : roadUMax + off;
}
vec4 roadTexel = texture2D(map, roadUv, -1.5);
vec2 groundWrapped = fract(vGroundUv / groundTile);
vec4 groundTexel = texture2D(groundMap, groundWrapped);
float roadKeep = 1.0 - smoothstep(roadBlendInner, roadBlendOuter, abs(vGroundUv.x));
// Bend the rock lookup a few metres so the tile's repeat does not line up along a face.
vec2 rockAt = vRockUv + 5.0 * vec2(terrainNoise(vRockUv * 0.06), terrainNoise(vRockUv * 0.06 + 31.0));
vec4 rockTexel = texture2D(rockMap, fract(rockAt / rockTile));
rockTexel.rgb *= 0.8 + 0.4 * terrainNoise(vRockUv * 0.09 + 7.0);
// Soil gives way to rock in ragged patches, half a metre to a few metres across.
vec2 patchAt = floor(vec2(vGroundUv.y, vRockUv.y + vGroundUv.x) * 4.0) / 4.0;
float ragged = 0.65 * terrainNoise(patchAt * 0.28) + 0.35 * terrainNoise(patchAt * 1.1);
float rockCover = smoothstep(0.46, 0.54, vRock * 1.15 + (ragged - 0.5) * 0.95);
vec4 offRoad = mix(groundTexel, rockTexel, rockCover);
vec4 sampledDiffuseColor = mix(offRoad, roadTexel, roadKeep);
diffuseColor *= sampledDiffuseColor;
float shadowU = (vGroundUv.x + shadowHalfWidth) / (2.0 * shadowHalfWidth);
float shade = 0.0;
if (shadowU > 0.0 && shadowU < 1.0) {
  float shadowRow = -vGroundUv.y / shadowRowSpacing;
  shade = texture2D(shadowMap, vec2(shadowU, shadowRow / shadowPeriod)).r;
}
// Sun leaks through the crown in half-metre flecks, so a canopy shadow reads as dappled.
float fleck = terrainHash(floor(vGroundUv * 2.0));
shade *= (0.78 + 0.22 * step(0.3, fleck)) * shadowStrength;
// Multiplied into the surface colour. The engine lights mostly with ambient fill, so
// taking away only the key light would barely show; phase 3 rebalances the lights.
diffuseColor.rgb *= mix(vec3(1.0), shadowTint, shade);
float aboveWater = vRockUv.y - waterLevel;
if (aboveWater < 6.0) {
  // Swell climbs a cliff; on a lake's flat bank it barely laps.
  float swell = mix(0.14, 2.2, smoothstep(0.35, 0.7, vRock));
  vec2 shoreAt = floor(vec2(vGroundUv.y, vGroundUv.x) * 1.5) / 1.5;
  float lap = terrainNoise(shoreAt * 0.22 + vec2(waterTime * 0.25, 0.0));
  float wash = swell * (0.25 + 1.1 * lap);
  diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(wash, wash + swell * 1.2 + 0.1, aboveWater));
  float broken = step(0.36, terrainNoise(shoreAt * 1.1 - vec2(waterTime * 0.5, 0.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.82, 0.78), broken * step(aboveWater, wash));
}`,
    );
  };

  return material;
}
