import type { PixelPass } from '../render/pixelPass.ts';
import GUI from 'lil-gui';
import type { RiderMotionParams } from '../render/riderMotion.ts';
import type { DirtParams } from '../world/road.ts';

import type { ChaseCamera } from '../render/camera.ts';
import type { SceneFog } from '../render/scene.ts';
import type { TerrainMesh } from '../render/terrainMesh.ts';
import type { WaterPlane } from '../render/waterPlane.ts';
import { getWaterline, setWaterline } from '../world/waterline.ts';
import type { World } from '../world/world.ts';
import type { DebugDraw } from '../render/debugDraw.ts';
import type { PlayerController } from '../player/controller.ts';
import type { FlightParams } from '../player/flight.ts';
import { BACKDROP_SWING_MODES, type SkyRig } from '../render/skyRig.ts';
import type { TopDownView } from './topdownView.ts';
import { HEADLIGHT_AIM_MODES, type HeadlightParams } from '../render/headlight.ts';
import { GEAR_PIECES } from '../render/riderGear.ts';
import type { GearPiece, RiderGear } from '../render/riderGear.ts';
import { BUILDING_DESIGNS, getBuildingSpawn, setBuildingSpawn } from '../world/buildings.ts';
import { cents } from '../inventory/money.ts';
import { STARTING_MONEY } from '../inventory/trade.ts';
import type { FuelParams } from '../player/fuel.ts';
import type { PullInCueParams } from '../player/pullIn.ts';
import type { PoiParams } from '../world/pointsOfInterest.ts';
import { getForestTuning, setForestTuning } from '../render/forestField.ts';
import { REGION_KINDS } from '../world/region.ts';

/**
 * Bind a lil-gui panel to the live mutable knobs of the renderer:
 * noise parameters, terrain window, and visual toggles. Returns the GUI
 * so callers can hide/destroy it from the inspector.
 */
/** How long a second click counts as being sure. */
const SURE_MS = 4000;

export function buildGui(opts: {
  controller: PlayerController;
  flight: FlightParams;
  world: World;
  chaseCamera: ChaseCamera;
  sceneFog: SceneFog;
  pixelPass: PixelPass;
  terrain: TerrainMesh;
  water: WaterPlane;
  debugDraw: DebugDraw;
  topdown: TopDownView;
  sky: SkyRig;
  dayClock: { timeOfDay: number; dayLength: number };
  /** Live headlight settings; the app applies them every frame. */
  headlight: HeadlightParams;
  /** Live marker settings; the overlay reads them every frame. */
  poi: PoiParams;
  /** Live too: each switch takes effect on the next frame. */
  pullInCues: PullInCueParams;
  /** Live: whether something held over another shows what will come of it. */
  inventory: { previews: boolean };
  dirt: DirtParams;
  fuel: FuelParams;
  /** Fill the tank to this share. */
  onFuel: (share: number) => void;
  /** In cents. */
  onMoney: (amount: number) => void;
  riderMotion: RiderMotionParams;
  isHeadlightOn: () => boolean;
  onHeadlight: (on: boolean) => void;
  getGear: () => RiderGear;
  onGear: (gear: Partial<RiderGear>) => void;
  /** Open the catalog of everything that can be given. */
  onCatalog: () => void;
  /** Forget the saved ride and begin a new one. */
  onStartOver: () => void;
  /** Spawn and tree changes need the chunks, shrubs and buildings rebaked. */
  onRebakeScenery: () => void;
  /** The live values of every section, as a `src/mode7Defaults.ts` block. */
  defaultsSnippet: () => string;
  onTimeOfDay: () => void;
  onWireframeChange: (on: boolean) => void;
  onDebugVisible: (on: boolean) => void;
  onTopdownVisible: (on: boolean) => void;
  onTopdownWorldSpace: (on: boolean) => void;
}): GUI {
  const gui = new GUI({ title: 'mode7b', width: 300 });

  const player = gui.addFolder('player');
  const playerParams = opts.controller.getParams();
  const syncPlayer = (): void => opts.controller.setParams(playerParams);
  player.add(playerParams, 'accel', 0, 10, 0.1).name('accel').onChange(syncPlayer);
  player.add(playerParams, 'decel', 0, 15, 0.1).name('brake').onChange(syncPlayer);
  player.add(playerParams, 'reverseAccel', 0, 5, 0.05).name('reverse accel').onChange(syncPlayer);
  player.add(playerParams, 'friction', 0, 5, 0.1).name('friction').onChange(syncPlayer);
  player.add(playerParams, 'maxSpeed', 1, 45, 0.5).name('top speed (rows/s)').onChange(syncPlayer);
  player
    .add(playerParams, 'maxReverseSpeed', 0, 5, 0.01)
    .name('reverse top (rows/s)')
    .onChange(syncPlayer);
  player.add(playerParams, 'boostFactor', 1, 4, 0.05).name('boost').onChange(syncPlayer);
  player
    .add(playerParams, 'strafeSpeedFactor', 0.05, 1.5, 0.01)
    .name('strafe speed factor')
    .onChange(syncPlayer);
  player.add(playerParams, 'strafeAccel', 5, 400, 1).name('strafe accel').onChange(syncPlayer);
  player.add(playerParams, 'driftFactor', 0, 25, 0.05).name('drift factor').onChange(syncPlayer);
  player.add(opts.flight, 'enabled').name('gravity');

  const visuals = gui.addFolder('visuals');
  const visState = {
    wireframe: opts.terrain.isWireframe(),
    debug: opts.debugDraw.isVisible(),
    topdown: opts.topdown.isVisible(),
    topdownWorldSpace: opts.topdown.isWorldSpaceMode(),
  };
  visuals.add(visState, 'wireframe').onChange((v: boolean) => opts.onWireframeChange(v));
  visuals.add(visState, 'debug').onChange((v: boolean) => opts.onDebugVisible(v));
  visuals.add(visState, 'topdown').onChange((v: boolean) => opts.onTopdownVisible(v));
  visuals
    .add(visState, 'topdownWorldSpace')
    .name('topdown world-space')
    .onChange((v: boolean) => opts.onTopdownWorldSpace(v));

  const clouds = opts.sky.getCloudParallax();
  const syncClouds = (): void => opts.sky.setCloudParallax(clouds);
  visuals.add(clouds, 'near', 0, 2, 0.01).name('cloud parallax near').onChange(syncClouds);
  visuals.add(clouds, 'far', 0, 2, 0.01).name('cloud parallax far').onChange(syncClouds);
  visuals
    .add(clouds, 'mode', [...BACKDROP_SWING_MODES])
    .name('backdrop swing')
    .onChange(syncClouds);
  visuals
    .add(clouds, 'headingScaleM', 0, 1500, 10)
    .name('swing per radian (m)')
    .onChange(syncClouds);

  const pixels = opts.pixelPass.getParams();
  const syncPixels = (): void => opts.pixelPass.setParams(pixels);
  visuals.add(pixels, 'enabled').name('pixel grid + grade').onChange(syncPixels);
  visuals.add(pixels, 'rows', 180, 720, 10).name('pixel rows').onChange(syncPixels);
  visuals.add(pixels, 'saturation', 0, 2, 0.01).onChange(syncPixels);
  visuals.add(pixels, 'moss', 0, 1, 0.01).name('greens to moss').onChange(syncPixels);
  visuals.add(pixels, 'contrast', 0, 1, 0.01).onChange(syncPixels);
  visuals.add(pixels, 'levels', 6, 64, 1).name('colour steps').onChange(syncPixels);

  const wl = getWaterline();
  // The plane follows the slider; replanting waits for the release, since it rebakes every chunk.
  const replant = (): void => {
    setWaterline(wl);
    opts.onRebakeScenery();
  };
  visuals
    .add(wl, 'y', -200, 30, 0.5)
    .name('water height')
    .onChange(() => opts.water.setParams({ ...opts.water.getParams(), y: wl.y }))
    .onFinishChange(replant);
  visuals.add(wl, 'treeClearM', 0, 30, 0.5).name('trees above water').onFinishChange(replant);

  const fog = gui.addFolder('fog');
  const fp = opts.sceneFog.getParams();
  const fogGui = {
    color: `#${(fp.color >>> 0).toString(16).padStart(6, '0')}`,
    near: fp.near,
    far: fp.far,
  };
  const syncFog = (): void => {
    opts.sceneFog.setParams({
      color: Number.parseInt(fogGui.color.slice(1), 16),
      near: fogGui.near,
      far: fogGui.far,
    });
  };
  fog.addColor(fogGui, 'color').onChange(syncFog);
  fog.add(fogGui, 'near', 0, 200, 0.5).onChange(syncFog);
  fog.add(fogGui, 'far', 1, 2000, 1).onChange(syncFog);

  // Slider ranges are biased toward the smooth aesthetic of MODE7_DEFAULTS;
  // headroom is preserved at the upper end for users who want to crank up the
  // turbulence on purpose.
  const depth = gui.addFolder('depth map');
  const dp = opts.world.depth.getParams();
  depth.add(dp, 'frequency', 0.001, 2, 0.001).onChange(() => opts.world.depth.setParams(dp));
  depth.add(dp, 'amplitude', 0, 500, 0.05).onChange(() => opts.world.depth.setParams(dp));
  depth.add(dp, 'octaves', 1, 10, 1).onChange(() => opts.world.depth.setParams(dp));
  depth.add(dp, 'lacunarity', 1.5, 3, 0.05).onChange(() => opts.world.depth.setParams(dp));
  depth.add(dp, 'gain', 0.1, 2, 0.01).onChange(() => opts.world.depth.setParams(dp));
  depth
    .add(dp, 'roadDatumPull', 0, 1, 0.01)
    .name('datum pull')
    .onChange(() => opts.world.depth.setParams(dp));
  depth
    .add(dp, 'shoulderBlendColumns', 0, 16, 1)
    .name('shoulder blend cols')
    .onChange(() => opts.world.depth.setParams(dp));

  const region = gui.addFolder('region');
  const regionState = { pin: opts.world.region.getParams().pinned ?? 'seed' };
  region
    .add(regionState, 'pin', ['seed', ...REGION_KINDS])
    .name('pin region')
    .onChange((v: string) => {
      const pinned = REGION_KINDS.find((k) => k === v) ?? null;
      opts.world.region.setParams({ ...opts.world.region.getParams(), pinned });
      opts.onRebakeScenery();
    });

  const mesh = gui.addFolder('mesh');
  const tp = opts.terrain.getParams();
  const syncMesh = (): void => {
    opts.terrain.setParams({
      rowSpacing: tp.rowSpacing,
      roadColSpacing: tp.roadColSpacing,
      landscapeColSpacing: tp.landscapeColSpacing,
    });
  };
  mesh.add(tp, 'rowSpacing', 0.5, 16, 0.25).name('row spacing').onChange(syncMesh);
  mesh.add(tp, 'roadColSpacing', 0.5, 16, 0.25).name('road col spacing').onChange(syncMesh);
  mesh
    .add(tp, 'landscapeColSpacing', 0.5, 50, 0.25)
    .name('landscape col spacing')
    .onChange(syncMesh);

  const bend = gui.addFolder('bend field');
  const bp = opts.world.bend.getParams();
  bend.add(bp, 'frequency', 0.001, 0.1, 0.001).onChange(() => opts.world.bend.setParams(bp));
  bend.add(bp, 'amplitude', 0, 10, 0.01).onChange(() => opts.world.bend.setParams(bp));
  bend.add(bp, 'detailWeight', 0, 0.5, 0.01).onChange(() => opts.world.bend.setParams(bp));
  bend.add(bp, 'detailFrequency', 0.005, 0.3, 0.005).onChange(() => opts.world.bend.setParams(bp));

  const day = gui.addFolder('day');
  day
    .add(opts.dayClock, 'timeOfDay', 0, 1, 0.001)
    .name('time of day')
    .onChange(() => opts.onTimeOfDay());
  day.add(opts.dayClock, 'dayLength', 30, 900, 1).name('day length (s)');

  const bags = gui.addFolder('inventory');
  bags.add(opts.inventory, 'previews').name('preview results');

  const gear = gui.addFolder('rider gear');
  const gearLabels: Record<GearPiece, string> = {
    backpack: 'backpack',
    bedroll: 'bedroll + cup',
    blanket: 'rolled blanket',
    toolRoll: 'tool roll',
    saddlebagLeft: 'left saddlebag',
    saddlebagRight: 'right saddlebag',
  };
  for (const piece of GEAR_PIECES) {
    // Backed by the app, and listened to, so bags moved in the inventory show up here too.
    const worn = {
      get on(): boolean {
        return opts.getGear()[piece];
      },
      set on(on: boolean) {
        opts.onGear({ [piece]: on });
      },
    };
    gear.add(worn, 'on').name(gearLabels[piece]).listen();
  }

  gui.add({ open: opts.onCatalog }, 'open').name('give items… (T)');
  let sure = false;
  const startOver = gui.add(
    {
      start: () => {
        if (sure) {
          opts.onStartOver();
          return;
        }
        sure = true;
        startOver.name('lose this ride? click again');
        window.setTimeout(() => {
          sure = false;
          startOver.name('start over');
        }, SURE_MS);
      },
    },
    'start',
  );
  startOver.name('start over');

  const head = gui.addFolder('headlight');
  const hp = opts.headlight;
  const headState = {
    color: `#${hp.color.toString(16).padStart(6, '0')}`,
    tailColor: `#${hp.tailColor.toString(16).padStart(6, '0')}`,
  };
  // Backed by the app, and listened to, so the H key shows up here too.
  const headOn = {
    get on(): boolean {
      return opts.isHeadlightOn();
    },
    set on(v: boolean) {
      opts.onHeadlight(v);
    },
  };
  head.add(headOn, 'on').listen();
  head.addColor(headState, 'color').onChange((v: string) => {
    hp.color = Number.parseInt(v.slice(1), 16);
  });
  head.add(hp, 'intensity', 0, 200, 0.5);
  head.add(hp, 'range', 10, 400, 1).name('range (m)');
  head.add(hp, 'coneDeg', 5, 80, 0.5).name('cone (deg)');
  head.add(hp, 'penumbra', 0, 1, 0.01);
  head.add(hp, 'decay', 0, 2, 0.01);
  head.add(hp, 'mountHeight', 0, 3, 0.05).name('mount height');
  head.add(hp, 'mountAhead', -1, 4, 0.05).name('mount ahead');
  head.add(hp, 'aimAhead', 2, 150, 0.5).name('aim ahead');
  head.add(hp, 'aimHeight', -3, 3, 0.05).name('aim height');
  head.add(hp, 'aimMode', [...HEADLIGHT_AIM_MODES]).name('aim mode');
  head.add(hp, 'pitchSpanM', 0.5, 20, 0.5).name('pitch span (m)');
  head
    .addColor(headState, 'tailColor')
    .name('tail color')
    .onChange((v: string) => {
      hp.tailColor = Number.parseInt(v.slice(1), 16);
    });
  head.add(hp, 'tailIntensity', 0, 80, 0.5).name('tail intensity');
  head.add(hp, 'tailRange', 1, 60, 0.5).name('tail range (m)');

  // Buildings only exist about 470 m ahead, so a longer dot range would do nothing.
  const poi = gui.addFolder('points of interest');
  poi.add(opts.poi, 'enabled').name('show dot and distance');
  poi.add(opts.poi, 'dotRangeM', 0, 470, 5).name('dot range (m)');
  poi.add(opts.poi, 'distanceRangeM', 0, 470, 5).name('distance range (m)');
  poi.add(opts.poi, 'actionRangeM', 0, 470, 5).name('action range (m)');

  const cues = gui.addFolder('pull-in cues');
  cues.add(opts.pullInCues, 'buttonPress').name('button press');
  cues.add(opts.pullInCues, 'stoppingLabel').name('"Stopping" label');
  cues.add(opts.pullInCues, 'sound').name('sound');
  cues.add(opts.pullInCues, 'letterbox').name('letterbox bars');
  cues.add(opts.pullInCues, 'cameraTurn').name('camera turn');
  cues.add(opts.pullInCues, 'paintedPath').name('painted path');
  cues.add(opts.pullInCues, 'cancelPrompt').name('"Keep riding" prompt');
  cues.add(opts.pullInCues, 'progressRing').name('progress ring');
  cues.add(opts.pullInCues, 'cancelWithAction').name('action button cancels');
  cues.add(opts.pullInCues, 'cancelWithRiding').name('steer/throttle cancels');

  const fuel = gui.addFolder('fuel');
  fuel.add(opts.fuel, 'burns').name('burns fuel');
  fuel.add(opts.fuel, 'rangeKm', 1, 200, 1).name('range of a tank (km)');
  fuel.add(opts.fuel, 'limpSpeed', 0.5, 6, 0.1).name('speed on empty (rows/s)');
  fuel.add(opts.fuel, 'pumpVolume', 0, 3, 0.05).name('pump volume');
  fuel
    .add({ level: 1 }, 'level', 0, 1, 0.05)
    .name('set the level')
    .onChange((share: number) => opts.onFuel(share));

  gui
    .add({ money: STARTING_MONEY / 100 }, 'money', 0, 500, 0.01)
    .name('set the money ($)')
    .onChange((dollars: number) => opts.onMoney(cents(dollars)));

  const dirt = gui.addFolder('riding on dirt');
  dirt.add(opts.dirt, 'sound').name('gravel sound');
  dirt.add(opts.dirt, 'volume', 0, 3, 0.05).name('gravel volume');
  dirt.add(opts.dirt, 'dust').name('dust');
  dirt.add(opts.dirt, 'dustAmount', 0, 3, 0.05).name('dust amount');

  const motion = gui.addFolder('rider motion');
  motion.add(opts.riderMotion, 'hair').name('hair in the wind');
  motion.add(opts.riderMotion, 'hairStrength', 0, 2.5, 0.05).name('hair strength');
  motion.add(opts.riderMotion, 'hairTempo', 0.1, 3, 0.05).name('hair speed');
  motion.add(opts.riderMotion, 'hairFps', 4, 60, 1).name('hair frames/s');
  motion.add(opts.riderMotion, 'wheel').name('wheel turns');
  motion.add(opts.riderMotion, 'treadContrast', 0, 3, 0.05).name('tread contrast');

  // Rebaking streams every chunk again, so only do it when a slider is released.
  const buildings = gui.addFolder('building spawn');
  const bs = getBuildingSpawn();
  const syncSpawn = (): void => {
    setBuildingSpawn(bs);
    Object.assign(bs, getBuildingSpawn());
    buildings.controllersRecursive().forEach((c) => c.updateDisplay());
    opts.onRebakeScenery();
  };
  buildings
    .add(bs, 'design', ['mix', ...BUILDING_DESIGNS])
    .name('kind')
    .onChange(syncSpawn);
  buildings.add(bs, 'chance', 0, 1, 0.01).name('chance per lot').onFinishChange(syncSpawn);
  buildings.add(bs, 'lotRows', 8, 200, 1).name('lot length (rows)').onFinishChange(syncSpawn);
  buildings.add(bs, 'minGapM', 0, 600, 5).name('min gap (m)').onFinishChange(syncSpawn);
  buildings.add(bs, 'leftChance', 0, 1, 0.01).name('left side chance').onFinishChange(syncSpawn);
  buildings.add(bs, 'candidates', 1, 12, 1).name('sites tried per side').onFinishChange(syncSpawn);
  buildings.add(bs, 'frontMinM', 14.5, 60, 0.1).name('front min (m)').onFinishChange(syncSpawn);
  buildings.add(bs, 'frontMaxM', 14.5, 60, 0.1).name('front max (m)').onFinishChange(syncSpawn);
  buildings
    .add(bs, 'maxGroundSpanM', 0, 10, 0.1)
    .name('max slope drop (m)')
    .onFinishChange(syncSpawn);

  const trees = gui.addFolder('tree randomization');
  const ft = getForestTuning();
  const syncTrees = (): void => {
    setForestTuning(ft);
    Object.assign(ft, getForestTuning());
    trees.controllersRecursive().forEach((c) => c.updateDisplay());
    opts.onRebakeScenery();
  };
  trees.add(ft, 'stepM', 4, 40, 0.5).name('grid step (m)').onFinishChange(syncTrees);
  trees.add(ft, 'farKeep', 0, 1, 0.01).name('density').onFinishChange(syncTrees);
  trees.add(ft, 'nearKeep', 0, 1, 0.01).name('near density').onFinishChange(syncTrees);
  trees.add(ft, 'nearM', 0, 200, 1).name('near band (m)').onFinishChange(syncTrees);
  trees.add(ft, 'minM', 14.5, 80, 0.5).name('min distance (m)').onFinishChange(syncTrees);
  trees.add(ft, 'reachM', 40, 600, 5).name('reach (m)').onFinishChange(syncTrees);
  trees.add(ft, 'jitter', 0, 1.5, 0.01).name('position jitter').onFinishChange(syncTrees);
  trees.add(ft, 'heightScale', 0.2, 3, 0.05).name('height scale').onFinishChange(syncTrees);
  trees.add(ft, 'heightWobble', 0, 1, 0.01).name('height wobble').onFinishChange(syncTrees);
  trees.add(ft, 'hueScale', 0, 2, 0.05).name('autumn hue').onFinishChange(syncTrees);
  trees.add(ft, 'shadeSpread', 0, 1, 0.01).name('shade spread').onFinishChange(syncTrees);
  trees.add(ft, 'tiltDeg', 0, 30, 0.5).name('max tilt (deg)').onFinishChange(syncTrees);
  trees.add(ft, 'stretch', 0, 0.4, 0.01).name('width variety').onFinishChange(syncTrees);

  const chase = gui.addFolder('chase camera');
  const cp = opts.chaseCamera.getParams();
  chase.add(cp, 'aheadMeters', 0, 80, 0.5).onChange(() => opts.chaseCamera.setParams(cp));
  chase.add(cp, 'aimElevation', 0, 5, 0.05).onChange(() => opts.chaseCamera.setParams(cp));
  chase.add(cp, 'height', 0.5, 12, 0.05).onChange(() => opts.chaseCamera.setParams(cp));
  chase.add(cp, 'back', 0, 25, 0.1).onChange(() => opts.chaseCamera.setParams(cp));
  chase.add(cp, 'fov', 20, 100, 1).onChange(() => opts.chaseCamera.setParams(cp));
  chase.add(cp, 'near', 0.01, 5, 0.01).onChange(() => opts.chaseCamera.setParams(cp));
  chase.add(cp, 'far', 50, 2000, 1).onChange(() => opts.chaseCamera.setParams(cp));

  const defaultsExport = {
    copyMode7DefaultsSnippet: (): void => {
      const text = opts.defaultsSnippet();
      const copy = async (): Promise<void> => {
        try {
          await navigator.clipboard.writeText(text);
          console.info('[mode7] Copied mode7Defaults.ts snippet to clipboard.');
        } catch {
          console.info(text);
        }
      };
      void copy();
    },
  };
  gui.add(defaultsExport, 'copyMode7DefaultsSnippet').name('copy mode7Defaults snippet');

  for (const folder of gui.foldersRecursive()) folder.close();
  return gui;
}
