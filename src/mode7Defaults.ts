import type { FlightParams } from './player/flight.ts';
import type { FuelParams } from './player/fuel.ts';
import type { PullInCueParams } from './player/pullIn.ts';
import type { ForestTuning } from './render/forestField.ts';
import type { RiderMotionParams } from './render/riderMotion.ts';
import type { HeadlightParams } from './render/headlight.ts';
import type { BuildingSpawnParams } from './world/buildings.ts';
import type { ChaseCameraParams } from './render/camera.ts';
import type { SceneFogParams } from './render/scene.ts';
import type { PoiParams } from './world/pointsOfInterest.ts';
import type { DirtParams } from './world/road.ts';
import type { WaterParams } from './world/waterline.ts';
import type { BendFieldParams } from './world/bendField.ts';
import type { DepthMapParams } from './world/depthMap.ts';
import type { WorldParams } from './world/world.ts';

/** Mesh lattice spacing knobs (row + road/landscape column spacing). */
export interface TerrainMeshSpacingParams {
  rowSpacing: number;
  roadColSpacing: number;
  landscapeColSpacing: number;
}

/** Player movement knobs exposed in the debug UI. */
export interface PlayerParams {
  /** Acceleration when forward is held (rows/sec²). */
  accel: number;
  /** Braking while rolling forward with reverse held (rows/sec²), positive value. */
  decel: number;
  /** Pushing back with reverse held, once stopped (rows/sec²), positive value. */
  reverseAccel: number;
  /** Passive friction toward zero speed (rows/sec², applied as drag). */
  friction: number;
  /** Forward speed cap (rows/sec). */
  maxSpeed: number;
  /** Speed cap going backwards (rows/sec), positive value. */
  maxReverseSpeed: number;
  /** Multiplier on forward accel while Shift is held. */
  boostFactor: number;
  /**
   * Max strafe speed as a fraction of forward world speed (|speed| × rowSpacing).
   * No strafe when |speed| is zero.
   */
  strafeSpeedFactor: number;
  /** Symmetric lateral acceleration toward target or zero (m/s²). */
  strafeAccel: number;
  /**
   * Bend drift strength: lateral metres per (row travelled × bend slope change).
   * Positive slope change (tightening right) pushes the player left.
   */
  driftFactor: number;
}
// Paste over MODE7_DEFAULTS and DEFAULT_WORLD_PARAMS in src/mode7Defaults.ts

/**
 * Single source of truth for tunable defaults exposed in the debug UI. Promote
 * live values via `formatMode7DefaultsModuleSnippet`.
 */
export const MODE7_DEFAULTS: {
  depth: DepthMapParams;
  bend: BendFieldParams;
  camera: ChaseCameraParams;
  fog: SceneFogParams;
  terrain: TerrainMeshSpacingParams;
  water: WaterParams;
  player: PlayerParams;
  flight: FlightParams;
  fuel: FuelParams;
  headlight: HeadlightParams;
  buildings: BuildingSpawnParams;
  forest: ForestTuning;
  poi: PoiParams;
  pullInCues: PullInCueParams;
  dirt: DirtParams;
  riderMotion: RiderMotionParams;
} = {
  depth: {
    // Rolling forested hills: a few hundred metres between crests, tens of
    // metres tall, with the high-frequency crinkle turned down.
    frequency: 0.013,
    amplitude: 38,
    octaves: 2,
    lacunarity: 2,
    gain: 0.5,
    roadDatumPull: 0.48,
    shoulderBlendColumns: 2,
  },
  bend: {
    // Highway bends. Slope change has to stay inside full-lock strafe,
    // or the bike is thrown off the asphalt no matter how hard you steer.
    frequency: 0.005,
    amplitude: 2.6,
    detailWeight: 0.1,
    detailFrequency: 0.008,
  },
  camera: {
    aheadMeters: 52,
    aimElevation: 1.7,
    height: 2.7,
    back: 6.6,
    fov: 48,
    near: 0.12,
    far: 900,
  },
  fog: {
    // The haze in front of the horizon card. Hills fade into that
    // colour, not the sky. Keep it equal to `NOON_FOG` in `dayNight.ts`.
    color: 0x9dbcba,
    near: 80,
    far: 460,
  },
  terrain: {
    rowSpacing: 4,
    roadColSpacing: 4.5,
    landscapeColSpacing: 50,
  },
  water: {
    // Just under the road's lowest dip. See `WaterParams`.
    y: -20,
    treeClearM: 5,
  },
  player: {
    // Rows are 4 m, so 1 row/s is about 9 mph: 0–60 in 3 s, top speed 120 mph.
    accel: 2.5,
    decel: 9.5,
    // Backing up is a rider pushing with their feet: 5 mph at most.
    reverseAccel: 0.5,
    maxReverseSpeed: 0.56,
    friction: 0.8,
    maxSpeed: 13.5,
    boostFactor: 1.6,
    // The sharpest bend needs about 0.19 to hold; more makes a tap jump the lane.
    strafeSpeedFactor: 0.3,
    strafeAccel: 220,
    driftFactor: 8.25,
  },
  fuel: {
    burns: true,
    // About eight abandoned places, so there is time to find the next can.
    rangeKm: 20,
    // 20 mph on fumes.
    limpSpeed: 2.2,
    pumpVolume: 1,
  },
  flight: {
    // Off: the bike stays on the road. On: crests launch and gravity pulls down.
    enabled: false,
    gravity: 66,
  },
  headlight: {
    color: 0xfff1d4,
    intensity: 33,
    range: 106,
    coneDeg: 23.5,
    penumbra: 1,
    decay: 0.76,
    mountHeight: 1.15,
    mountAhead: 1.6,
    aimAhead: 2,
    aimHeight: 1.1,
    // Tilt the lamp with the road under the bike, so uphills don't eat the beam.
    aimMode: 'pitch',
    pitchSpanM: 4,
    tailColor: 0xff2210,
    tailIntensity: 16,
    tailRange: 18,
  },
  buildings: {
    // Front wall past the 13.5 m riding limit + rider half-width + roof overhang.
    lotRows: 72,
    // Room for both side roads, and one place's button is gone before the next one's shows.
    minGapM: 200,
    chance: 0.82,
    frontMinM: 15,
    frontMaxM: 16.5,
    maxGroundSpanM: 2.5,
    leftChance: 0.5,
    candidates: 5,
    design: 'mix',
  },
  forest: {
    minM: 16.5,
    reachM: 280,
    nearM: 40,
    stepM: 14,
    nearKeep: 0.32,
    farKeep: 1,
    jitter: 0.75,
    heightScale: 1,
    heightWobble: 1,
    hueScale: 0.65,
    shadeSpread: 0.24,
    tiltDeg: 5,
    stretch: 0.1,
  },
  poi: {
    // A dot from the first range, its distance from the second, a stop button from the third.
    // The switch is for the first two: the button always shows.
    enabled: false,
    dotRangeM: 400,
    distanceRangeM: 200,
    actionRangeM: 100,
  },
  pullInCues: {
    buttonPress: true,
    stoppingLabel: true,
    sound: true,
    letterbox: true,
    cameraTurn: true,
    paintedPath: true,
    cancelPrompt: true,
    progressRing: true,
    cancelWithAction: true,
    // Off: a rider still correcting the steering would cancel by accident.
    cancelWithRiding: false,
  },
  dirt: {
    sound: true,
    volume: 1,
    dust: true,
    dustAmount: 1,
  },
  riderMotion: {
    hair: true,
    hairStrength: 1,
    hairTempo: 1,
    hairFps: 12,
    wheel: true,
    treadContrast: 1,
  },
};

export const DEFAULT_WORLD_PARAMS: WorldParams = {
  depth: MODE7_DEFAULTS.depth,
  bend: MODE7_DEFAULTS.bend,
};

/** Live values used by the UI copy action (mirrors `MODE7_DEFAULTS` shape). */
export type Mode7DefaultsSnapshot = typeof MODE7_DEFAULTS;

function numLiteral(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(n);
}

function boolLiteral(v: boolean): string {
  return v ? 'true' : 'false';
}

function hexLiteral(n: number): string {
  return `0x${(n >>> 0).toString(16).padStart(6, '0')}`;
}

function formatDepthInner(p: DepthMapParams): string {
  return [
    `    // Rolling forested hills: a few hundred metres between crests, tens of`,
    `    // metres tall, with the high-frequency crinkle turned down.`,
    `    frequency: ${numLiteral(p.frequency)},`,
    `    amplitude: ${numLiteral(p.amplitude)},`,
    `    octaves: ${numLiteral(p.octaves)},`,
    `    lacunarity: ${numLiteral(p.lacunarity)},`,
    `    gain: ${numLiteral(p.gain)},`,
    `    roadDatumPull: ${numLiteral(p.roadDatumPull)},`,
    `    shoulderBlendColumns: ${numLiteral(p.shoulderBlendColumns)},`,
  ].join('\n');
}

function formatBendInner(p: BendFieldParams): string {
  return [
    `    // Highway bends. Slope change has to stay inside full-lock strafe,`,
    `    // or the bike is thrown off the asphalt no matter how hard you steer.`,
    `    frequency: ${numLiteral(p.frequency)},`,
    `    amplitude: ${numLiteral(p.amplitude)},`,
    `    detailWeight: ${numLiteral(p.detailWeight)},`,
    `    detailFrequency: ${numLiteral(p.detailFrequency)},`,
  ].join('\n');
}

function formatCameraInner(p: ChaseCameraParams): string {
  return [
    `    aheadMeters: ${numLiteral(p.aheadMeters)},`,
    `    aimElevation: ${numLiteral(p.aimElevation)},`,
    `    height: ${numLiteral(p.height)},`,
    `    back: ${numLiteral(p.back)},`,
    `    fov: ${numLiteral(p.fov)},`,
    `    near: ${numLiteral(p.near)},`,
    `    far: ${numLiteral(p.far)},`,
  ].join('\n');
}

function formatFogInner(p: SceneFogParams): string {
  return [
    `    // The haze in front of the horizon card. Hills fade into that`,
    `    // colour, not the sky. Keep it equal to \`NOON_FOG\` in \`dayNight.ts\`.`,
    `    color: ${hexLiteral(p.color)},`,
    `    near: ${numLiteral(p.near)},`,
    `    far: ${numLiteral(p.far)},`,
  ].join('\n');
}

function formatTerrainInner(p: TerrainMeshSpacingParams): string {
  return [
    `    rowSpacing: ${numLiteral(p.rowSpacing)},`,
    `    roadColSpacing: ${numLiteral(p.roadColSpacing)},`,
    `    landscapeColSpacing: ${numLiteral(p.landscapeColSpacing)},`,
  ].join('\n');
}

function formatWaterInner(p: WaterParams): string {
  return [`    y: ${numLiteral(p.y)},`, `    treeClearM: ${numLiteral(p.treeClearM)},`].join('\n');
}

function formatPlayerInner(p: PlayerParams): string {
  return [
    `    accel: ${numLiteral(p.accel)},`,
    `    decel: ${numLiteral(p.decel)},`,
    `    reverseAccel: ${numLiteral(p.reverseAccel)},`,
    `    maxReverseSpeed: ${numLiteral(p.maxReverseSpeed)},`,
    `    friction: ${numLiteral(p.friction)},`,
    `    maxSpeed: ${numLiteral(p.maxSpeed)},`,
    `    boostFactor: ${numLiteral(p.boostFactor)},`,
    `    strafeSpeedFactor: ${numLiteral(p.strafeSpeedFactor)},`,
    `    strafeAccel: ${numLiteral(p.strafeAccel)},`,
    `    driftFactor: ${numLiteral(p.driftFactor)},`,
  ].join('\n');
}

function formatHeadlightInner(p: HeadlightParams): string {
  return [
    `    color: ${hexLiteral(p.color)},`,
    `    intensity: ${numLiteral(p.intensity)},`,
    `    range: ${numLiteral(p.range)},`,
    `    coneDeg: ${numLiteral(p.coneDeg)},`,
    `    penumbra: ${numLiteral(p.penumbra)},`,
    `    decay: ${numLiteral(p.decay)},`,
    `    mountHeight: ${numLiteral(p.mountHeight)},`,
    `    mountAhead: ${numLiteral(p.mountAhead)},`,
    `    aimAhead: ${numLiteral(p.aimAhead)},`,
    `    aimHeight: ${numLiteral(p.aimHeight)},`,
    `    // Tilt the lamp with the road under the bike, so uphills don't eat the beam.`,
    `    aimMode: '${p.aimMode}',`,
    `    pitchSpanM: ${numLiteral(p.pitchSpanM)},`,
    `    tailColor: ${hexLiteral(p.tailColor)},`,
    `    tailIntensity: ${numLiteral(p.tailIntensity)},`,
    `    tailRange: ${numLiteral(p.tailRange)},`,
  ].join('\n');
}

function formatBuildingsInner(p: BuildingSpawnParams): string {
  return [
    `    // Front wall past the 13.5 m riding limit + rider half-width + roof overhang.`,
    `    lotRows: ${numLiteral(p.lotRows)},`,
    `    // Room for both side roads, and one place's button is gone before the next one's shows.`,
    `    minGapM: ${numLiteral(p.minGapM)},`,
    `    chance: ${numLiteral(p.chance)},`,
    `    frontMinM: ${numLiteral(p.frontMinM)},`,
    `    frontMaxM: ${numLiteral(p.frontMaxM)},`,
    `    maxGroundSpanM: ${numLiteral(p.maxGroundSpanM)},`,
    `    leftChance: ${numLiteral(p.leftChance)},`,
    `    candidates: ${numLiteral(p.candidates)},`,
    `    design: '${p.design}',`,
  ].join('\n');
}

function formatForestInner(p: ForestTuning): string {
  return [
    `    minM: ${numLiteral(p.minM)},`,
    `    reachM: ${numLiteral(p.reachM)},`,
    `    nearM: ${numLiteral(p.nearM)},`,
    `    stepM: ${numLiteral(p.stepM)},`,
    `    nearKeep: ${numLiteral(p.nearKeep)},`,
    `    farKeep: ${numLiteral(p.farKeep)},`,
    `    jitter: ${numLiteral(p.jitter)},`,
    `    heightScale: ${numLiteral(p.heightScale)},`,
    `    heightWobble: ${numLiteral(p.heightWobble)},`,
    `    hueScale: ${numLiteral(p.hueScale)},`,
    `    shadeSpread: ${numLiteral(p.shadeSpread)},`,
    `    tiltDeg: ${numLiteral(p.tiltDeg)},`,
    `    stretch: ${numLiteral(p.stretch)},`,
  ].join('\n');
}

function formatPoiInner(p: PoiParams): string {
  return [
    `    // A dot from the first range, its distance from the second, a stop button from the third.`,
    `    enabled: ${boolLiteral(p.enabled)},`,
    `    dotRangeM: ${numLiteral(p.dotRangeM)},`,
    `    distanceRangeM: ${numLiteral(p.distanceRangeM)},`,
    `    actionRangeM: ${numLiteral(p.actionRangeM)},`,
  ].join('\n');
}

function formatPullInCuesInner(p: PullInCueParams): string {
  return [
    `    buttonPress: ${boolLiteral(p.buttonPress)},`,
    `    stoppingLabel: ${boolLiteral(p.stoppingLabel)},`,
    `    sound: ${boolLiteral(p.sound)},`,
    `    letterbox: ${boolLiteral(p.letterbox)},`,
    `    cameraTurn: ${boolLiteral(p.cameraTurn)},`,
    `    paintedPath: ${boolLiteral(p.paintedPath)},`,
    `    cancelPrompt: ${boolLiteral(p.cancelPrompt)},`,
    `    progressRing: ${boolLiteral(p.progressRing)},`,
    `    cancelWithAction: ${boolLiteral(p.cancelWithAction)},`,
    `    // Off: a rider still correcting the steering would cancel by accident.`,
    `    cancelWithRiding: ${boolLiteral(p.cancelWithRiding)},`,
  ].join('\n');
}

function formatDirtInner(p: DirtParams): string {
  return [
    `    sound: ${boolLiteral(p.sound)},`,
    `    volume: ${numLiteral(p.volume)},`,
    `    dust: ${boolLiteral(p.dust)},`,
    `    dustAmount: ${numLiteral(p.dustAmount)},`,
  ].join('\n');
}

function formatRiderMotionInner(p: RiderMotionParams): string {
  return [
    `    hair: ${boolLiteral(p.hair)},`,
    `    hairStrength: ${numLiteral(p.hairStrength)},`,
    `    hairTempo: ${numLiteral(p.hairTempo)},`,
    `    hairFps: ${numLiteral(p.hairFps)},`,
    `    wheel: ${boolLiteral(p.wheel)},`,
    `    treadContrast: ${numLiteral(p.treadContrast)},`,
  ].join('\n');
}

function formatFuelInner(p: FuelParams): string {
  return [
    `    burns: ${boolLiteral(p.burns)},`,
    `    // About eight abandoned places, so there is time to find the next can.`,
    `    rangeKm: ${numLiteral(p.rangeKm)},`,
    `    // 20 mph on fumes.`,
    `    limpSpeed: ${numLiteral(p.limpSpeed)},`,
    `    pumpVolume: ${numLiteral(p.pumpVolume)},`,
  ].join('\n');
}

function formatFlightInner(p: FlightParams): string {
  return [
    `    // Off: the bike stays on the road. On: crests launch and gravity pulls down.`,
    `    enabled: ${boolLiteral(p.enabled)},`,
    `    gravity: ${numLiteral(p.gravity)},`,
  ].join('\n');
}

function formatDefaultsExportsBlock(live: Mode7DefaultsSnapshot): string {
  const body = [
    `  depth: {`,
    formatDepthInner(live.depth),
    `  },`,
    `  bend: {`,
    formatBendInner(live.bend),
    `  },`,
    `  camera: {`,
    formatCameraInner(live.camera),
    `  },`,
    `  fog: {`,
    formatFogInner(live.fog),
    `  },`,
    `  terrain: {`,
    formatTerrainInner(live.terrain),
    `  },`,
    `  water: {`,
    formatWaterInner(live.water),
    `  },`,
    `  player: {`,
    formatPlayerInner(live.player),
    `  },`,
    `  flight: {`,
    formatFlightInner(live.flight),
    `  },`,
    `  fuel: {`,
    formatFuelInner(live.fuel),
    `  },`,
    `  headlight: {`,
    formatHeadlightInner(live.headlight),
    `  },`,
    `  buildings: {`,
    formatBuildingsInner(live.buildings),
    `  },`,
    `  forest: {`,
    formatForestInner(live.forest),
    `  },`,
    `  poi: {`,
    formatPoiInner(live.poi),
    `  },`,
    `  pullInCues: {`,
    formatPullInCuesInner(live.pullInCues),
    `  },`,
    `  dirt: {`,
    formatDirtInner(live.dirt),
    `  },`,
    `  riderMotion: {`,
    formatRiderMotionInner(live.riderMotion),
    `  },`,
  ].join('\n');

  return [
    `/**`,
    ` * Single source of truth for tunable defaults exposed in the debug UI. Promote`,
    ` * live values via \`formatMode7DefaultsModuleSnippet\`.`,
    ` */`,
    `export const MODE7_DEFAULTS: {`,
    `  depth: DepthMapParams;`,
    `  bend: BendFieldParams;`,
    `  camera: ChaseCameraParams;`,
    `  fog: SceneFogParams;`,
    `  terrain: TerrainMeshSpacingParams;`,
    `  water: WaterParams;`,
    `  player: PlayerParams;`,
    `  flight: FlightParams;`,
    `  fuel: FuelParams;`,
    `  headlight: HeadlightParams;`,
    `  buildings: BuildingSpawnParams;`,
    `  forest: ForestTuning;`,
    `  poi: PoiParams;`,
    `  pullInCues: PullInCueParams;`,
    `  dirt: DirtParams;`,
    `  riderMotion: RiderMotionParams;`,
    `} = {`,
    body,
    `};`,
    ``,
    `export const DEFAULT_WORLD_PARAMS: WorldParams = {`,
    `  depth: MODE7_DEFAULTS.depth,`,
    `  bend: MODE7_DEFAULTS.bend,`,
    `};`,
  ].join('\n');
}

/**
 * Paste over `MODE7_DEFAULTS` + `DEFAULT_WORLD_PARAMS` in `src/mode7Defaults.ts`
 * (types/imports at top of that file stay as-is).
 */
export function formatMode7DefaultsModuleSnippet(live: Mode7DefaultsSnapshot): string {
  return [
    `// Paste over MODE7_DEFAULTS and DEFAULT_WORLD_PARAMS in src/mode7Defaults.ts`,
    ``,
    formatDefaultsExportsBlock(live),
    ``,
  ].join('\n');
}
