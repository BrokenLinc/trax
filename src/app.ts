import * as THREE from 'three';
import type GUI from 'lil-gui';

import { tangentSlopeAtRow, tangentSlopeChangeAtRow } from './world/bendField.ts';
import { World } from './world/world.ts';
import { ChaseCamera, diagnosticChaseVersusThreeLookAtDeg } from './render/camera.ts';
import { createScene, SceneFog } from './render/scene.ts';
import { TerrainMesh, type TerrainSnapshot } from './render/terrainMesh.ts';
import { PlayerMesh } from './render/playerMesh.ts';
import { GEAR_PIECES, type RiderGear } from './render/riderGear.ts';
import { SkyRig, headingSwing } from './render/skyRig.ts';
import {
  colorHex,
  DEFAULT_DAY_LENGTH_SECONDS,
  NOON,
  sampleDayNight,
  wrapDayTime,
  type DayNightSample,
  type DayColor,
} from './render/dayNight.ts';
import { PixelPass } from './render/pixelPass.ts';
import { SpriteLayer } from './render/spriteLayer.ts';
import { BuildingLayer, centrelineShift } from './render/buildingLayer.ts';
import { PoiOverlay } from './render/poiOverlay.ts';
import {
  DEFAULT_POI,
  poiDistanceM,
  poiStage,
  type PoiKind,
  type PoiParams,
  type PoiStop,
  type PointOfInterest,
} from './world/pointsOfInterest.ts';
import { InventoryScreen } from './ui/inventoryScreen.ts';
import { findsAt } from './inventory/scavenge.ts';
import {
  STARTING_MONEY,
  isShop,
  markupAt,
  openingStock,
  interestIn,
  type ShopKind,
} from './inventory/trade.ts';
import {
  Inventory,
  type InventoryItem,
  type Loot,
  type PricedItem,
} from './inventory/inventory.ts';
import { browserOpenMemory } from './inventory/openMemory.ts';
import { ITEMS, STARTING_ITEMS, type ItemKind } from './inventory/items.ts';
import type { Fill } from './inventory/substances.ts';
import { createRng, deriveSeed } from './world/rng.ts';
import { ItemCatalog } from './debug/itemCatalog.ts';
import { forgetGame, setAsideBrokenGame, storeGame, type SavedGame } from './savedGame.ts';
import { getForestTuning } from './render/forestField.ts';
import {
  buildingsInRange,
  getBuildingSpawn,
  hasHose,
  hasPumps,
  isAbandoned,
  isWreck,
  nextBuilding,
  type BuildingInstance,
} from './world/buildings.ts';
import { DEFAULT_HEADLIGHT, applyHeadlight, type HeadlightParams } from './render/headlight.ts';
import { WaterPlane } from './render/waterPlane.ts';
import { getWaterline } from './world/waterline.ts';
import { shadowSunFrom } from './render/shadowMask.ts';
import { DebugDraw } from './render/debugDraw.ts';
import {
  latticeBilinearY,
  meshLateralBounds,
  signedColFromWorldX,
  type MeshLateralBounds,
} from './render/meshLattice.ts';
import { easementAt, easementBounds } from './render/roadEasement.ts';
import { PlayerController } from './player/controller.ts';
import { ACTION_KEY, ActionInput } from './player/actionInput.ts';
import {
  DEFAULT_PULL_IN_CUES,
  planPullIn,
  pullInSecondsLeft,
  pullInX,
  stepPullIn,
  type PullIn,
  type PullInCueParams,
} from './player/pullIn.ts';
import { WaterTap } from './inventory/waterTap.ts';
import { FuelPump, pumpPricePerL } from './inventory/fuelPump.ts';
import { DEFAULT_FUEL, FuelMeter, type FuelParams } from './player/fuel.ts';
import { dressPointer, hidePointer } from './ui/cursor.ts';
import { FuelDial } from './ui/fuelDial.ts';
import { MoneyGauge } from './ui/moneyGauge.ts';
import { CODGERS, keeperAt } from './ui/keepers.ts';
import { LOCKED, REEKS, SMELLS_GOOD, SPIGOT_SIGN, scenesAt, type SceneKind } from './ui/scenes.ts';
import type { Home } from './ui/sceneArt.ts';
import { SpeedDial } from './ui/speedDial.ts';
import { PullInHud } from './ui/pullInHud.ts';
import { PullInPath } from './render/pullInPath.ts';
import { latticeHeight } from './render/pullOffDecal.ts';
import { CueSound } from './audio/cueSound.ts';
import { RoadkillLayer } from './render/roadkillLayer.ts';
import { PumpSound } from './audio/pumpSound.ts';
import { GravelSound } from './audio/gravelSound.ts';
import { DustLayer, SMOKE_COLOR, SmokeField } from './render/dust.ts';
import { ShakeMeter } from './inventory/churning.ts';
import { NOBODY, Neighbour, answerTo } from './inventory/neighbour.ts';
import { isLivedIn, placeId } from './world/homes.ts';
import { DEFAULT_DIRT, dirtUnder, type DirtParams } from './world/road.ts';
import { DEFAULT_FLIGHT, stepFlight, type FlightParams } from './player/flight.ts';
import type { Rng } from './world/rng.ts';
import { createPlayerState, type PlayerState } from './player/state.ts';
import { createEngineState, stepEngine, type EngineState } from './audio/engine.ts';
import { EngineAudio } from './audio/engineAudio.ts';
import { Hud } from './debug/hud.ts';
import { KeyOverlay } from './debug/keyOverlay.ts';
import { buildGui } from './debug/gui.ts';
import { TopDownView } from './debug/topdownView.ts';
import {
  installInspector,
  type Mode7CameraDiagnose,
  type Mode7MeshDump,
  type Mode7ShadowDump,
  type Mode7State,
  type Mode7WorldDump,
} from './debug/inspector.ts';
import { formatMode7DefaultsModuleSnippet, type Mode7DefaultsSnapshot } from './mode7Defaults.ts';
import type { RegionKind } from './world/region.ts';
import {
  EDGE_GUIDE_ROWS,
  EDGE_LOT_REACH_ROWS,
  edgeRideLimits,
  edgeRows,
  type EdgeRows,
} from './world/edges.ts';
import { depthHeight } from './render/spriteLayer.ts';

const CAMERA_DIAGNOSE_HINTS = [
  'sphereNdc.x near 0 means world X=0 projects to horizontal screen centre (symmetric chase frustum).',
  'Centred sphereNdc but “wrong lane” sensation is tangent-aligned bend vs literal screen-centre framing.',
  '?noTopdown=1 skips inset render to A/B chase-only viewport behaviour.',
  'Compare Safari/Firefox vs Chromium/Tauri; confirm browser zoom 100%.',
  'If viewport ≠ drawingBuffer or buffer ≠ client×DPR, resize sync is broken.',
] as const;

/** How far the view turns toward a place on the way in, and how long that takes. */
const VISIT_TURN_RAD = 0.14;
const VISIT_TURN_IN_SEC = 1.4;
const VISIT_TURN_OUT_SEC = 0.5;
/** Share of the view the picture slides up while the letterbox bars are in. */
const LETTERBOX_LIFT = 0.08;
const LETTERBOX_IN_SEC = 0.45;
const LETTERBOX_OUT_SEC = 0.2;
/** The action button does not cancel this soon, so a double tap still stops the bike. */
const CANCEL_GRACE_SEC = 0.35;

/** A stop the rider asked for, from the press until they leave. */
interface Visit {
  poi: PointOfInterest;
  /** Null once the bike stands still. */
  plan: PullIn | null;
  elapsed: number;
  /** 0 at the press, 1 when stopped. */
  progress: number;
  /** Riding keys down on the last step: only a new press cancels. */
  held: RidingKeys;
  /** Somebody has come to the door since the bike stopped, and stays there. */
  met?: true;
}

interface RidingKeys {
  brake: boolean;
  throttle: boolean;
  left: boolean;
  right: boolean;
}

/** A place that has been looked around in. */
/** How loud a thing is on its hook, next to in the hand, and the rows between one sounding and the next. */
const HUNG_LOUD = 0.35;
const JINGLE_ROWS = 3;

interface Search {
  /** Its floor, with whatever is lying on it. */
  floor: number;
  /** What has not been found yet. */
  hidden: Loot[];
  /** What only shows up in the beam of a flashlight. */
  dark: Loot[];
  rng: Rng;
}

/** A house somebody lives in, that the rider has knocked at. */
interface Doorstep {
  /** The step, with whatever has been left on it. */
  step: number;
  neighbour: Neighbour;
  /** What on the step they have already had their say about. */
  seen: Set<string>;
  /** What they still have to give, for want of room on the step. */
  owed: Loot[];
}

/** How far on to look for a derelict house to give somebody the key to, rows. */
const HOUSE_SEARCH_ROWS = 3000;
/** Seconds between saves. */
const SAVE_SEC = 2;
/** Cooking is slow enough to look in on now and then, not every frame. */
const SIMMER_SEC = 0.25;

/** A shop that has been traded with. */
interface Shop {
  kind: ShopKind;
  shelf: number;
  counter: number;
  /** Cents left to spend. */
  till: number;
  /** The rider has bought something here, so the hose is theirs to use. */
  customer?: boolean;
}

const KEY_WORDS =
  'Here. My brother’s place, down the road. Back room’s been locked since he left it.';

/** Something on a doorstep as whoever lives there sees it: put more in it and it is another thing. */
function asSeen({ id, fill, holds }: PricedItem): string {
  return JSON.stringify([id, fill, holds.length]);
}

export interface AppOptions {
  container: HTMLElement;
  seed: string;
  initialDistance: number;
  /** A ride to take up where it was left. It wins over the seed and distance. */
  saved?: SavedGame | null;
  /** Save the ride as it goes along. */
  keeps?: boolean;
  headless: boolean;
  /** When true, skips the inset top-down `renderer.render` (URL `noTopdown=1`). */
  skipTopdown?: boolean;
  /** When true, hides axes, centre line, and the aim marker (URL `noDebug=1`). */
  hideDebug?: boolean;
}

/**
 * The App owns one renderer, one scene, one terrain mesh, one player state,
 * and the loop that drives them. In `headless` mode the rAF loop is skipped
 * and stepping happens only via `tick()` from the inspector — gives scripts
 * frame-exact determinism for screenshots and JSON dumps.
 */
export class App {
  private readonly skipTopdown: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: ChaseCamera;
  private readonly scene: THREE.Scene;
  private readonly ambient: THREE.AmbientLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly headlight: THREE.SpotLight;
  private readonly tailLight: THREE.SpotLight;
  private readonly sceneFog: SceneFog;
  private readonly terrain: TerrainMesh;
  private readonly playerMesh: PlayerMesh;
  private readonly sprites: SpriteLayer;
  private readonly roadkill: RoadkillLayer;
  private readonly buildings: BuildingLayer;
  private readonly sky: SkyRig;
  private readonly water: WaterPlane;
  private readonly debugDraw: DebugDraw;
  private readonly controller: PlayerController;
  private readonly flightParams: FlightParams;
  private readonly player: PlayerState;
  private readonly hud: Hud | null;
  private readonly keys: KeyOverlay | null;
  private readonly gui: GUI | null;
  private readonly topdown: TopDownView;
  private readonly world: World;
  private readonly container: HTMLElement;

  /** Whether the ride is saved, until it is thrown away. */
  private keeps = false;
  private sinceSaved = 0;
  private readonly catalog: ItemCatalog | null;
  private rafHandle: number | null = null;
  private detachInput: (() => void) | null = null;
  private lastTimeMs = 0;
  private fps = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private paused = false;
  private devOverlays = false;
  private headlightOn = false;
  private readonly headlightParams: HeadlightParams = { ...DEFAULT_HEADLIGHT };
  private readonly poiParams: PoiParams = { ...DEFAULT_POI };
  private readonly pois: PoiOverlay;
  private readonly actionInput = new ActionInput();
  private readonly inventory = new Inventory(browserOpenMemory());
  private readonly inventoryScreen: InventoryScreen;
  private readonly fuelParams: FuelParams = { ...DEFAULT_FUEL };
  private readonly fuelMeter = new FuelMeter();
  private readonly shaking = new ShakeMeter();
  /** The row where what hangs on the bike last sounded. */
  private lastJingle = -Infinity;
  private readonly speedDial: SpeedDial;
  private readonly fuelDial: FuelDial;
  private readonly moneyGauge: MoneyGauge;
  /** By seed and place, like the searches. */
  private readonly shops = new Map<string, Shop>();
  /** The pump the rider is standing at. */
  private pump: FuelPump | null = null;
  /** By seed and place, so a place already picked over stays that way. */
  private readonly searches = new Map<string, Search>();
  private readonly doorsteps = new Map<string, Doorstep>();
  /** Whether somebody has come to the door since the rider pulled in. */
  private answered = false;
  /** Seconds since the engine and the jars were last seen to. */
  private simmered = 0;
  /** Days of keeping the jars have yet to be given. */
  private keptFor = 0;
  /** Something on the engine is burning. */
  private smoking = false;
  /** Where the locks are that keys have been handed out or found for. */
  private readonly locks = new Map<string, Pick<BuildingInstance, 'row' | 'side'>>();
  /** The part of the place the rider is in. */
  private part: SceneKind | null = null;
  private readonly pullInCues: PullInCueParams = { ...DEFAULT_PULL_IN_CUES };
  private readonly pullInHud: PullInHud;
  private readonly pullInPath: PullInPath;
  private readonly cueSound: CueSound | null;
  private readonly dirtParams: DirtParams = { ...DEFAULT_DIRT };
  private readonly dust: DustLayer;
  private readonly smoke: DustLayer;
  private readonly gravelSound: GravelSound | null;
  private readonly pumpSound: PumpSound | null;
  private visit: Visit | null = null;
  /** 0 straight ahead, 1 fully turned; the side is kept so it can ease back. */
  private readonly turn = { amount: 0, side: 1 };
  /** 0 bars out, 1 bars in. */
  private letterbox = 0;
  private engineOn = false;
  private readonly engine: EngineState = createEngineState();
  private readonly engineAudio: EngineAudio | null;
  private readonly day = { timeOfDay: NOON, dayLength: DEFAULT_DAY_LENGTH_SECONDS };
  private headless: boolean;
  /** Filled inside `render()` from `gl.VIEWPORT` after each pass boundary. */
  /** Shared pixel grid and colour grade for the main view. The inset stays raw. */
  private readonly pixelPass = new PixelPass();
  private glVpAfterMain: [number, number, number, number] | null = null;
  /** After top-down restores state, or mirrors main-only when inset is skipped. */
  private glVpAfterFrame: [number, number, number, number] | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(opts: AppOptions) {
    this.container = opts.container;
    this.headless = opts.headless;
    this.skipTopdown = opts.skipTopdown ?? false;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: opts.headless,
    });
    // Sprites are unlit cards. The rider's contact is a blob, not a shadow map.
    this.renderer.shadowMap.enabled = false;
    this.container.appendChild(this.renderer.domElement);

    const rig = createScene();
    this.scene = rig.scene;
    this.ambient = rig.ambient;
    this.sun = rig.sun;
    this.moonLight = rig.moon;
    this.sceneFog = new SceneFog(this.scene);
    this.headlight = new THREE.SpotLight(0xfff1d4, 0, 156, 0.55, 0.92, 0.22);
    this.headlight.castShadow = false;
    this.scene.add(this.headlight);
    this.scene.add(this.headlight.target);
    // Wide soft cone. Decay matches the headlight so the lower intensity stays local.
    this.tailLight = new THREE.SpotLight(0xff2210, 0, 18, 1.5, 0.84, 0.22);
    this.tailLight.castShadow = false;
    this.scene.add(this.tailLight);
    this.scene.add(this.tailLight.target);

    const saved = opts.saved ?? null;
    this.world = new World(saved?.seed ?? opts.seed);
    this.water = new WaterPlane();
    this.scene.add(this.water.mesh);

    this.terrain = new TerrainMesh(this.world);
    this.scene.add(this.terrain.mesh);

    this.sprites = new SpriteLayer(this.terrain.mesh, this.world, this.terrain);
    this.roadkill = new RoadkillLayer(this.terrain.mesh, this.world, this.terrain, (id) =>
      this.lyingAt(id),
    );
    this.buildings = new BuildingLayer(this.terrain.mesh, this.world, this.terrain);
    this.sky = new SkyRig();
    this.scene.add(this.sky.group);

    this.playerMesh = new PlayerMesh();
    this.scene.add(this.playerMesh.mesh);

    this.debugDraw = new DebugDraw(this.terrain.getRowCount());
    if (opts.hideDebug) this.debugDraw.setVisible(false);
    this.scene.add(this.debugDraw.group);
    this.terrain.setRowCountSink((n) => this.debugDraw.setRowCount(n));

    this.camera = new ChaseCamera(1);
    this.syncRendererSize();

    this.player = createPlayerState(saved ?? { distance: opts.initialDistance });
    this.controller = new PlayerController();
    this.flightParams = { ...DEFAULT_FLIGHT };
    this.controller.headless = opts.headless;
    this.engineAudio = opts.headless ? null : new EngineAudio();
    this.engineOn = !opts.headless;

    this.pois = new PoiOverlay(this.container, this.poiParams, this.pullInCues);
    this.pullInHud = new PullInHud(this.container, this.pullInCues);
    this.pullInPath = new PullInPath(this.terrain.mesh, this.terrain);
    this.cueSound = opts.headless ? null : new CueSound();
    this.dust = new DustLayer(this.terrain.mesh, this.terrain);
    this.smoke = new DustLayer(this.terrain.mesh, this.terrain, new SmokeField(), SMOKE_COLOR);
    this.gravelSound = opts.headless ? null : new GravelSound();
    this.pumpSound = opts.headless ? null : new PumpSound();
    this.inventory.setMoney(STARTING_MONEY);
    const took = saved !== null && this.takeUp(saved);
    // Built since the ride was saved, or everything, on a new one.
    for (const kind of STARTING_ITEMS) {
      if (!took || ITEMS[kind].fixed || ITEMS[kind].unique) this.inventory.add(kind);
    }
    this.inventoryScreen = new InventoryScreen(this.container, this.inventory, {
      close: () => this.setInventoryOpen(false),
      moved: () => {
        this.wearInventory();
        if (this.part === 'porch') this.offer();
        // The smell goes when the skunk does.
        const shop = this.part === 'counter' ? this.shopOf(this.visit) : null;
        if (shop) this.showShop(shop);
        // Batteries may have gone in, or come out.
        const search = this.searchOf(this.visit);
        if (search && this.visit) this.showSearch(search, this.visit.poi.kind);
      },
      search: () => (this.part === 'porch' ? this.knock() : this.searchHere()),
      whereIs: (place) => this.whereIs(place),
      deal: () => this.makeDeal(),
      play: (tune) => this.cueSound?.tune(tune),
      go: (scene) => this.enterScene(scene),
      pumpNoise: (noise) => this.pumpSound?.play(noise, this.fuelParams.pumpVolume),
      pouring: (capacityMl, share) =>
        this.pumpSound?.pour(capacityMl, share, this.fuelParams.pumpVolume, this.pump !== null),
    });
    dressPointer(this.container);
    this.speedDial = new SpeedDial(this.container);
    this.fuelDial = new FuelDial(this.container);
    this.moneyGauge = new MoneyGauge(this.container);
    this.catalog = opts.headless
      ? null
      : new ItemCatalog(this.container, ({ kind, fill }) => this.giveItem(kind, fill));
    this.hud = opts.headless ? null : new Hud(this.container);
    this.keys = opts.headless
      ? null
      : new KeyOverlay(this.container, {
          onWireframe: () => this.toggleWireframe(),
          onTopdown: () => this.toggleTopdown(),
          onDevOverlays: () => this.setDevOverlays(!this.devOverlays),
          onReseed: () => this.reseed(),
          onPause: () => this.setPaused(!this.paused),
          onCamera: () => this.toggleCameraMode(),
          onHeadlight: () => this.toggleHeadlight(),
          onEngine: () => this.toggleEngine(),
          onInventory: () => this.setInventoryOpen(!this.inventoryScreen.isOpen()),
          onCatalog: () => this.catalog?.toggle(),
        });
    // Always create the top-down: it's useful in headless screenshots too.
    // Pass a parent only when we actually have a visible DOM container.
    this.topdown = new TopDownView(opts.headless ? null : this.container);
    this.gui = opts.headless
      ? null
      : buildGui({
          controller: this.controller,
          flight: this.flightParams,
          world: this.world,
          chaseCamera: this.camera,
          sceneFog: this.sceneFog,
          pixelPass: this.pixelPass,
          terrain: this.terrain,
          water: this.water,
          debugDraw: this.debugDraw,
          topdown: this.topdown,
          sky: this.sky,
          dayClock: this.day,
          headlight: this.headlightParams,
          poi: this.poiParams,
          pullInCues: this.pullInCues,
          inventory: this.inventoryScreen.params,
          dirt: this.dirtParams,
          fuel: this.fuelParams,
          onFuel: (share) => this.setFuel(share),
          onMoney: (amount) => {
            this.inventory.setMoney(amount);
            this.inventoryScreen.refresh();
          },
          riderMotion: this.playerMesh.getMotion(),
          isHeadlightOn: () => this.headlightOn,
          onHeadlight: (on) => this.setHeadlight(on),
          getGear: () => this.getGear(),
          onGear: (gear) => this.setGear(gear),
          onCatalog: () => this.catalog?.toggle(),
          onStartOver: () => this.startOver(),
          onRebakeScenery: () => this.rebakeScenery(),
          defaultsSnippet: () => this.mode7DefaultsSnippet(),
          onTimeOfDay: () => this.applyDay(sampleDayNight(this.day.timeOfDay)),
          onWireframeChange: (v) => this.terrain.setWireframe(v),
          onDebugVisible: (v) => this.debugDraw.setVisible(v),
          onTopdownVisible: (v) => this.topdown.setVisible(v),
          onTopdownWorldSpace: (v) => this.topdown.setWorldSpaceMode(v),
        });
    this.setDevOverlays(false);

    this.resizeObserver = new ResizeObserver(() => {
      this.syncRendererSize();
    });
    this.resizeObserver.observe(this.container);

    if (!opts.headless) {
      this.detachInput = this.controller.attach(window);
      window.addEventListener('keydown', this.handleHotkey);
      // Capture phase, so this runs before an M press that toggles the engine back off.
      window.addEventListener('keydown', this.startAudioOnGesture, true);
      window.addEventListener('pointerdown', this.startAudioOnGesture, true);
      window.addEventListener('resize', this.handleResize);
    }

    // Render one frame so a fresh canvas isn't blank.
    this.simulate(0);
    this.render();

    this.keeps = opts.keeps ?? false;
    if (this.keeps) window.addEventListener('pagehide', this.keep);
    if (!opts.headless) this.start();
  }

  start(): void {
    if (this.rafHandle !== null) return;
    this.lastTimeMs = performance.now();
    const frame = (t: number): void => {
      const dt = Math.min(0.1, (t - this.lastTimeMs) / 1000);
      this.lastTimeMs = t;
      this.pollGamepads();
      // At a stop the world goes on around the parked bike, however long it takes.
      if (!this.paused && (this.isParked() || !this.inventoryScreen.isOpen())) this.simulate(dt);
      else {
        // The road waits while the rider is in the bags. What is on the engine does not.
        if (!this.paused) this.simmer(dt);
        this.refreshOverlays();
      }
      this.render();
      this.sinceSaved += dt;
      if (this.sinceSaved > SAVE_SEC) this.keep();
      this.updateFps(dt);
      this.rafHandle = requestAnimationFrame(frame);
    };
    this.rafHandle = requestAnimationFrame(frame);
  }

  stop(): void {
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  destroy(): void {
    this.stop();
    this.keep();
    window.removeEventListener('pagehide', this.keep);
    this.catalog?.destroy();
    this.detachInput?.();
    this.detachInput = null;
    window.removeEventListener('keydown', this.handleHotkey);
    this.removeAudioGestureListeners();
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.engineAudio?.dispose();
    this.pois.destroy();
    this.pullInHud.destroy();
    this.pullInPath.dispose();
    this.cueSound?.dispose();
    this.gravelSound?.dispose();
    this.pumpSound?.dispose();
    this.dust.dispose();
    this.smoke.dispose();
    this.inventoryScreen.destroy();
    this.speedDial.destroy();
    this.fuelDial.destroy();
    this.moneyGauge.destroy();
    this.hud?.destroy();
    this.keys?.destroy();
    this.gui?.destroy();
    this.topdown.destroy();
    this.playerMesh.dispose();
    this.sprites.dispose();
    this.roadkill.dispose();
    this.buildings.dispose();
    this.sky.dispose();
    this.water.dispose();
    this.terrain.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // --- Inspector / headless control surface --------------------------------

  setPaused(p: boolean): void {
    this.paused = p;
    this.refreshOverlays();
  }

  setHeadless(h: boolean): void {
    if (h === this.headless) return;
    this.headless = h;
    this.controller.headless = h;
    if (h) this.stop();
    else this.start();
  }

  setSeed(seed: string): void {
    this.endVisit();
    this.world.reseed(seed);
    this.terrain.setWorld(this.world);
    this.dust.clear();
    this.smoke.clear();
    this.simulate(0);
    this.render();
  }

  setRegion(kind: RegionKind | null): void {
    this.endVisit();
    this.world.region.setParams({ ...this.world.region.getParams(), pinned: kind });
    this.rebakeScenery();
    this.simulate(0);
    this.render();
  }

  setDistance(distance: number): void {
    this.endVisit();
    // A jump is not a ride: the view starts straight ahead.
    this.turn.amount = 0;
    this.letterbox = 0;
    this.dust.clear();
    this.smoke.clear();
    this.player.distance = distance;
    this.player.prevGroundY = null;
    this.simulate(0);
    this.render();
  }

  setSpeed(speed: number): void {
    this.player.speed = speed;
  }

  setLateralX(lateralX: number): void {
    const bounds = this.playerLateralBounds();
    this.player.lateralX = Math.min(bounds.maxX, Math.max(bounds.minX, lateralX));
    this.simulate(0);
    this.render();
  }

  /** Advance `frames` × `dt` seconds and render once at the end. */
  tick(frames = 1, dt = 1 / 60): void {
    for (let i = 0; i < frames; i++) this.simulate(dt);
    this.render();
  }

  /**
   * The action button: stop at the place on offer, or leave the one the bike
   * is at. On the way in it hands the bike back, if set to.
   */
  interact(): void {
    if (this.paused) return;
    if (this.isParked()) {
      this.endVisit();
      return;
    }
    if (this.inventoryScreen.isOpen()) return;
    if (this.visit) {
      if (this.pullInCues.cancelWithAction && this.visit.elapsed >= CANCEL_GRACE_SEC) {
        this.cancelPullIn();
      }
      return;
    }
    const offer = this.stopOnOffer();
    if (!offer) return;
    this.visit = { ...offer, elapsed: 0, progress: 0, held: this.ridingKeys() };
    this.showPath(offer.plan);
    this.playCue('confirm');
  }

  getState(): Mode7State {
    const lo = Math.floor(this.player.distance);
    return {
      seed: this.world.getSeed(),
      distance: this.player.distance,
      speed: this.player.speed,
      lateralX: this.player.lateralX,
      playerY: this.player.y,
      fps: this.fps,
      paused: this.paused,
      headless: this.headless,
      visit: this.visit ? (this.visit.plan ? 'pulling-in' : 'stopped') : null,
      fuel: this.fuelLevel(),
      money: this.inventory.money,
      rowFloor: lo,
      rowFrac: this.player.distance - lo,
      region: this.world.region.dominant(this.player.distance),
      regionWeights: this.world.region.sample(this.player.distance),
    };
  }

  setShadows(on: boolean): void {
    this.terrain.setShadowsEnabled(on);
    this.render();
  }

  dumpShadows(): Mode7ShadowDump {
    const mask = this.terrain.getShadowMask();
    const start = this.player.distance;
    let shaded = 0;
    let total = 0;
    for (let r = start; r < start + 30; r += 0.5) {
      for (let x = -6; x <= 6; x += 1) {
        total++;
        if (mask.sample(x, r) > 0.5) shaded++;
      }
    }
    return {
      sun: mask.getSun(),
      strength: this.terrain.getShadowStrength(),
      roadShaded: shaded / total,
    };
  }

  getMode7DefaultsSnapshot(): Mode7DefaultsSnapshot {
    const terrain = this.terrain.getParams();
    return {
      depth: { ...this.world.depth.getParams() },
      bend: { ...this.world.bend.getParams() },
      camera: { ...this.camera.getParams() },
      fog: { ...this.sceneFog.getParams() },
      terrain: {
        rowSpacing: terrain.rowSpacing,
        roadColSpacing: terrain.roadColSpacing,
        landscapeColSpacing: terrain.landscapeColSpacing,
      },
      water: getWaterline(),
      player: { ...this.controller.getParams() },
      flight: { ...this.flightParams },
      fuel: { ...this.fuelParams },
      headlight: { ...this.headlightParams },
      buildings: getBuildingSpawn(),
      forest: getForestTuning(),
      poi: { ...this.poiParams },
      pullInCues: { ...this.pullInCues },
      dirt: { ...this.dirtParams },
      riderMotion: { ...this.playerMesh.getMotion() },
    };
  }

  /** Pasteable block for `src/mode7Defaults.ts`: every section the debug panel tunes. */
  mode7DefaultsSnippet(): string {
    return formatMode7DefaultsModuleSnippet(this.getMode7DefaultsSnapshot());
  }

  dumpMesh(): Mode7MeshDump {
    const snap: TerrainSnapshot = this.terrain.snapshot();
    const windowRowStart = this.terrain.getWindowRowStart(this.player.distance);
    return { ...snap, windowRowStart };
  }

  dumpWorld(opts?: { rowsAhead?: number; rowsBehind?: number }): Mode7WorldDump {
    const ahead = opts?.rowsAhead ?? 32;
    const behind = opts?.rowsBehind ?? 8;
    const lo = Math.floor(this.player.distance);
    const start = lo - behind;
    const count = ahead + behind + 1;
    const samples: number[] = [];
    const centreColumn: number[] = [];
    for (let i = 0; i < count; i++) {
      samples.push(this.world.bend.sample(start + i));
      centreColumn.push(this.world.depth.sample(start + i, 0));
    }
    return {
      seed: this.world.getSeed(),
      distance: this.player.distance,
      depth: {
        params: this.world.depth.getParams() as unknown as Record<string, number>,
        centreColumn,
      },
      bend: {
        params: this.world.bend.getParams() as unknown as Record<string, number>,
        samples,
      },
      buildings: this.buildings.getInstances(),
    };
  }

  screenshot(): string {
    this.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  /** Headless/agent diagnostics for chase-camera + inset issues. */
  getCameraDiagnostics(): Mode7CameraDiagnose {
    this.syncRendererSize();
    this.render();

    const cam = this.camera.camera;
    const chaseCtx = this.chaseRigContext();
    this.camera.update(chaseCtx);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    const sp = this.playerMesh.mesh.position;
    const ndcTmp = new THREE.Vector3(sp.x, sp.y, sp.z);
    ndcTmp.project(cam);

    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const params = this.camera.getParams();
    const ahead = Math.max(0, params.aheadMeters);
    const aimRow = this.player.distance + ahead / chaseCtx.rowSpacing;
    const aimY = this.world.depth.sampleBilinear(aimRow, 0) + params.aimElevation;
    const aimFromEyeUnit = new THREE.Vector3(0, aimY, -ahead).sub(cam.position).normalize();
    const dot = fwd.dot(aimFromEyeUnit);

    const dq = diagnosticChaseVersusThreeLookAtDeg(chaseCtx, params);

    const rect = this.container.getBoundingClientRect();
    const cvs = this.renderer.domElement;
    const gl = this.renderer.getContext();

    const db = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(db);
    const bufW = Math.max(1, db.x);
    const bufH = Math.max(1, db.y);
    const glDbW = gl.drawingBufferWidth;
    const glDbH = gl.drawingBufferHeight;

    const clientW = Math.max(1, cvs.clientWidth);
    const clientH = Math.max(1, cvs.clientHeight);
    const pr = this.renderer.getPixelRatio();
    const expectedBufW = Math.floor(clientW * pr);
    const expectedBufH = Math.floor(clientH * pr);
    const vpAfterFrame = readGlViewport(gl);
    const viewportMatchesBuffer =
      vpAfterFrame !== null &&
      vpAfterFrame[0] === 0 &&
      vpAfterFrame[1] === 0 &&
      vpAfterFrame[2] === glDbW &&
      vpAfterFrame[3] === glDbH;
    const bufferMatchesClientDpr =
      Math.abs(cvs.width - expectedBufW) <= 1 && Math.abs(cvs.height - expectedBufH) <= 1;

    return {
      interpret: [...CAMERA_DIAGNOSE_HINTS],
      skipTopdown: this.skipTopdown,
      sphereWorld: { x: sp.x, y: sp.y, z: sp.z },
      sphereNdc: { x: ndcTmp.x, y: ndcTmp.y, z: ndcTmp.z },
      chaseCamera: {
        position: { x: cam.position.x, y: cam.position.y, z: cam.position.z },
        quaternionWxyz: [cam.quaternion.w, cam.quaternion.x, cam.quaternion.y, cam.quaternion.z],
        worldForward: fwd.toArray(),
        aimFromEyeUnit: aimFromEyeUnit.toArray(),
        dotWorldForwardVersusAim: dot,
        aspect: cam.aspect,
        fov: cam.fov,
      },
      sizing: {
        containerRectCssWidth: rect.width,
        containerRectCssHeight: rect.height,
        canvasClientCssWidth: clientW,
        canvasClientCssHeight: clientH,
        canvasAttrWidth: cvs.width,
        canvasAttrHeight: cvs.height,
        canvasStyleWidth: cvs.style.width,
        canvasStyleHeight: cvs.style.height,
        drawingBufferWidthPx: bufW,
        drawingBufferHeightPx: bufH,
        glDrawingBufferWidth: glDbW,
        glDrawingBufferHeight: glDbH,
        pixelRatio: pr,
        devicePixelRatio: Math.round(window.devicePixelRatio * 100) / 100,
        cameraAspect: cam.aspect,
        bufferAspectRatio: bufW / bufH,
        cameraAspectMinusBufferAspect: cam.aspect - bufW / bufH,
        bufferPerCssPx: { sx: bufW / clientW, sy: bufH / clientH },
        viewportMatchesBuffer,
        bufferMatchesClientDpr,
      },
      lookAtComparison: { matrixVsPerspectiveLookAtDeg: dq },
      glViewport: { afterMainPass: this.glVpAfterMain, afterFrame: this.glVpAfterFrame },
    };
  }

  // --- Internals -----------------------------------------------------------

  /**
   * Tangent-aligned sideways offset of the road one fog-distance ahead, in
   * metres. The sample stays on the fractional row `player + ahead`. Reading
   * the integer row ahead of `floor(player)` instead walks back along that
   * fixed row and snaps forward at every crossing, which is the sawtooth.
   */
  /** Sideways slide for the sky cards, per the debug panel's backdrop swing mode. */
  private backdropSwing(): number {
    const p = this.sky.getCloudParallax();
    if (p.mode === 'lookahead') return this.roadSwing();
    const slope = tangentSlopeAtRow(this.player.distance, this.world.bend);
    return headingSwing(slope, this.terrain.getParams().rowSpacing, p.headingScaleM);
  }

  private roadSwing(): number {
    const playerRow = this.player.distance;
    const offsets = this.terrain.snapshot().offsets;
    const start = this.terrain.getWindowRowStart(playerRow);
    const ahead = this.sceneFog.getParams().far / this.terrain.getParams().rowSpacing;
    const target = playerRow + ahead;
    const row = Math.floor(target);
    const last = offsets.length - 1;
    if (last < 0) return 0;
    const index = Math.min(last, Math.max(0, row - start));
    const here = offsets[index] ?? 0;
    const next = offsets[Math.min(last, index + 1)] ?? here;
    const frac = target - row;
    return here + frac * (next - here);
  }

  private chaseRigContext(): {
    playerGroundY: number;
    distance: number;
    world: World;
    rowSpacing: number;
  } {
    return {
      playerGroundY: this.player.y,
      distance: this.player.distance,
      world: this.world,
      rowSpacing: this.terrain.getParams().rowSpacing,
    };
  }

  /** Asphalt and dirt shoulder only: the bike never reaches the grass. */
  /**
   * Edge structures around `row`, as far as they guide the bike, recomputed only when the row,
   * the world or the mesh spacing changes. The key carries all three.
   */
  private edgesNear(row: number): EdgeRows {
    const tp = this.terrain.getParams();
    const r = this.world.region.getParams();
    const key = `${row}|${this.world.getSeed()}|${r.pinned}|${tp.rowSpacing}|${tp.roadColSpacing}|${tp.landscapeColSpacing}`;
    if (this.edgeCache?.key === key) return this.edgeCache.edges;
    const edges = this.edgesBetween(row, row + 1);
    this.edgeCache = { key, edges };
    return edges;
  }

  /** Edge structures that guide the bike anywhere in `[from, to]`, whole rows. */
  private edgesBetween(from: number, to: number): EdgeRows {
    const tp = this.terrain.getParams();
    const ground = depthHeight(this.world, tp.roadColSpacing, tp.landscapeColSpacing);
    const rowStart = from - EDGE_GUIDE_ROWS - 1;
    const rowEnd = to + EDGE_GUIDE_ROWS + 1;
    return edgeRows({
      region: this.world.region,
      height: ground,
      buildings: buildingsInRange(
        this.world.getSeed(),
        rowStart - EDGE_LOT_REACH_ROWS,
        rowEnd + EDGE_LOT_REACH_ROWS,
        ground,
        tp.rowSpacing,
      ),
      rowStart,
      rowEnd,
      rowSpacing: tp.rowSpacing,
    });
  }

  private edgeCache: { key: string; edges: EdgeRows } | null = null;

  private playerLateralBounds(): MeshLateralBounds {
    const tp = this.terrain.getParams();
    // A wall or guardrail on either side stops the bike before it, and guides it in on approach.
    const row = this.player.distance;
    const open = easementBounds(
      meshLateralBounds(tp.cols, tp.roadColSpacing, tp.landscapeColSpacing),
      easementAt(this.stops(), row),
    );
    const limits = edgeRideLimits(this.edgesNear(Math.floor(row)), row, open);
    return {
      minX: Math.max(open.minX, limits.minX),
      maxX: Math.min(open.maxX, limits.maxX),
    };
  }

  private stops(): PoiStop[] {
    return this.placesToStop().flatMap(({ stop }) => (stop ? [stop] : []));
  }

  /** The nearest place in action range that the bike could stop at from here. */
  private placesToStop(): PointOfInterest[] {
    return [...this.buildings.getPointsOfInterest(), ...this.roadkill.getPointsOfInterest()];
  }

  /** What is left on the ground at a place that has been stopped at. */
  private lyingAt(id: string): ItemKind[] | null {
    const search = this.searches.get(`${this.world.getSeed()}|${id}`);
    return search ? this.inventory.contents(search.floor).map(({ kind }) => kind) : null;
  }

  private stopOnOffer(): { poi: PointOfInterest; plan: PullIn } | null {
    const { distance, lateralX } = this.player;
    const { rowSpacing } = this.terrain.getParams();
    let best: { poi: PointOfInterest; plan: PullIn } | null = null;
    let bestM = Infinity;
    for (const poi of this.placesToStop()) {
      const metres = poiDistanceM(poi, distance, lateralX, rowSpacing);
      if (!poi.stop || metres >= bestM) continue;
      if (poiStage(metres, this.poiParams, true) !== 'action') continue;
      const plan = planPullIn(this.player, poi.stop, this.topSpeed());
      if (!plan) continue;
      best = { poi, plan };
      bestM = metres;
    }
    return best;
  }

  private stepVisit(visit: Visit, dt: number, bounds: MeshLateralBounds): void {
    if (!visit.plan) return;
    const now = this.ridingKeys();
    const was = visit.held;
    const rode =
      (now.throttle && !was.throttle) || (now.left && !was.left) || (now.right && !was.right);
    if ((now.brake && !was.brake) || (rode && this.pullInCues.cancelWithRiding)) {
      this.cancelPullIn();
      return;
    }
    visit.held = now;
    visit.elapsed += dt;
    if (!stepPullIn(visit.plan, this.player, dt, this.controller.getParams().accel, bounds)) {
      const left = pullInSecondsLeft(visit.plan, this.player.distance);
      // The estimate shifts a little from a slow start; the ring should never run backwards.
      visit.progress = Math.max(visit.progress, visit.elapsed / (visit.elapsed + left));
      return;
    }
    visit.plan = null;
    visit.progress = 1;
    this.pullInPath.hide();
    this.setInventoryOpen(true);
  }

  private ridingKeys(): RidingKeys {
    const c = this.controller;
    return { brake: c.reverse, throttle: c.forward, left: c.strafeLeft, right: c.strafeRight };
  }

  private playCue(cue: 'confirm' | 'cancel'): void {
    if (this.pullInCues.sound) this.cueSound?.play(cue);
  }

  private showPath(plan: PullIn): void {
    const { rowSpacing, roadColSpacing, landscapeColSpacing } = this.terrain.getParams();
    // Walls hold the bike off the lane in places, so the line has to respect them too.
    const edges = this.edgesBetween(Math.floor(plan.startRow), Math.ceil(plan.targetRow));
    this.pullInPath.show({
      startRow: plan.startRow,
      targetRow: plan.targetRow,
      rowSpacing,
      x: (row) => {
        const { minX, maxX } = edgeRideLimits(edges, row, easementAt([plan.stop], row));
        return Math.min(maxX, Math.max(minX, pullInX(plan, row)));
      },
      shift: (row) => centrelineShift(this.world.bend, plan.targetRow, row),
      ground: (row, localX) =>
        latticeHeight(this.world, row, localX, roadColSpacing, landscapeColSpacing),
    });
  }

  /** Hand the bike back before it has stopped. */
  private cancelPullIn(): void {
    this.playCue('cancel');
    this.endVisit();
  }

  /** Turn the view toward the place being visited and clear the bars, and back once it is left. */
  private easeVisitView(dt: number): void {
    const on = this.visit !== null && this.pullInCues.cameraTurn;
    if (on && this.visit) this.turn.side = Math.sign(this.visit.poi.localX) || 1;
    const step = on ? dt / VISIT_TURN_IN_SEC : -dt / VISIT_TURN_OUT_SEC;
    this.turn.amount = clamp01(this.turn.amount + step);
    this.camera.setTurn(this.turn.side * VISIT_TURN_RAD * ease(this.turn.amount));

    const bars = this.visit !== null && this.pullInCues.letterbox;
    this.letterbox = clamp01(
      this.letterbox + (bars ? dt / LETTERBOX_IN_SEC : -dt / LETTERBOX_OUT_SEC),
    );
    this.camera.setLift(LETTERBOX_LIFT * ease(this.letterbox));
  }

  /** The search of the place the bike is stopped at, or null where there is nothing to look for. */
  private searchOf(visit: Visit | null): Search | null {
    if (!visit || visit.plan) return null;
    const { id, kind } = visit.poi;
    if (kind === 'roadkill') return this.carcassAt(id);
    if (!isAbandoned(kind)) return null;
    const seed = this.world.getSeed();
    const inBack = this.part === 'back';
    const key = `${seed}|${visit.poi.id}${inBack ? '|back' : ''}`;
    const known = this.searches.get(key);
    if (known) return known;
    const { loot, dark, rng } = findsAt(
      seed,
      inBack ? `${visit.poi.id}:back` : visit.poi.id,
      inBack ? 'backRoom' : kind,
      // The front of a place has had one for them already.
      inBack || this.inventory.has('backpack'),
    );
    const search = { floor: this.inventory.arrive('floor'), hidden: loot, dark, rng };
    for (const found of [...loot, ...dark]) {
      if (found.kind === 'houseKey') Object.assign(found, this.keyFrom(visit.poi.row));
    }
    this.searches.set(key, search);
    return search;
  }

  /** The bit of ground with whatever was hit on it, which needs no looking for. */
  private carcassAt(id: string): Search | null {
    const key = `${this.world.getSeed()}|${id}`;
    const known = this.searches.get(key);
    if (known) return known;
    const what = this.roadkill.find(id);
    if (!what) return null;
    const rng = createRng(deriveSeed(this.world.getSeed(), `lying:${id}`));
    const search = { floor: this.inventory.arrive('floor'), hidden: [], dark: [], rng };
    this.inventory.unearth({ kind: what.kind, fill: null }, rng);
    this.searches.set(key, search);
    return search;
  }

  /** Stopped at a place, rather than riding or on the way in. */
  private isParked(): boolean {
    return this.visit !== null && !this.visit.plan;
  }

  /** Go to a part of the place the bike is stopped at. */
  private enterScene(scene: SceneKind): void {
    if (!this.visit || this.visit.plan) return;
    if (scene === 'back' && !this.canUnlock(this.visit.poi.id)) {
      this.inventoryScreen.deny(LOCKED);
      return;
    }
    if (scene === 'back') this.inventory.spendKeysTo(this.placeKey(this.visit.poi.id));
    this.stepOutside();
    this.part = scene;
    if (scene === 'pump') this.enterPump();
    else if (scene === 'hose') this.enterHose();
    else if (scene === 'counter') this.enterShop();
    else if (scene === 'search' || scene === 'back') this.enterSearch();
    else this.inventoryScreen.setPorch(false);
    this.showScene();
    if (scene === 'porch' && this.visit.met) this.openDoor();
    if (scene === 'counter' && this.inventory.reeks()) {
      this.inventoryScreen.tell(this.visit.poi.kind === 'taxidermy' ? SMELLS_GOOD : REEKS);
    }
  }

  /** Draw where the rider is, as it stands now. */
  private showScene(): void {
    const { visit, part: scene } = this;
    if (!visit || !scene) return;
    const { kind, name } = visit.poi;
    const { skyTop, skyLow, lamps } = sampleDayNight(this.day.timeOfDay);
    const light = { skyTop: cssColor(skyTop), skyLow: cssColor(skyLow), lamps };
    // Out back there is no door to have come to, and no window.
    const home = scene === 'porch' ? this.homeOf(visit) : null;
    const keeper = keeperAt(this.world.getSeed(), visit.poi.id);
    this.inventoryScreen.setScene({
      place: kind,
      name,
      scene,
      light,
      keeper,
      ...(home && { home }),
      locked: !this.shopOf(visit)?.customer,
    });
  }

  /** Who lives here, as far as can be seen from the porch. Null where nobody does. */
  private homeOf({ poi }: Visit): Home | null {
    const seed = this.world.getSeed();
    if (!this.isHome(poi)) return null;
    const known = this.doorsteps.get(`${seed}|${poi.id}`)?.neighbour;
    const given = known?.given ?? new Set<ItemKind | 'tea'>();
    const who = known &&
      this.answered && {
        look: known.look,
        pipe: given.has('cobPipe') || given.has('cob'),
        blanket: given.has('blanket'),
      };
    const lantern = (['jarLantern', 'jackOLantern', 'flashlight', 'candle'] as const).some((k) =>
      given.has(k),
    );
    return { who: who || null, lantern };
  }

  private isHome({ id, kind }: PointOfInterest): boolean {
    const here = this.buildings.getInstances().find((b) => placeId(b) === id);
    return kind === 'shack' && here !== undefined && isLivedIn(this.world.getSeed(), here);
  }

  private knock(): void {
    const { visit } = this;
    if (!visit || this.answered) return;
    this.cueSound?.knock();
    if (!this.isHome(visit.poi)) {
      this.inventoryScreen.tell(NOBODY);
      return;
    }
    visit.met = true;
    this.openDoor();
  }

  /** Have whoever lives here stand at the door, with whatever is on the step. */
  private openDoor(): void {
    const { visit } = this;
    if (!visit) return;
    const seed = this.world.getSeed();
    const key = `${seed}|${visit.poi.id}`;
    let door = this.doorsteps.get(key);
    if (door) this.inventory.arrive('floor', door.step);
    else {
      door = {
        step: this.inventory.arrive('floor'),
        neighbour: new Neighbour(seed, visit.poi.id),
        seen: new Set(),
        owed: [],
      };
      this.doorsteps.set(key, door);
    }
    this.answered = true;
    const greeting = `${CODGERS[door.neighbour.look]?.hello ?? ''} ${door.neighbour.greet()}`;
    door.seen = new Set(this.inventory.underfoot().map(asSeen));
    this.inventoryScreen.setPorch(true);
    this.showScene();
    this.inventoryScreen.tell(greeting);
    this.handOver(door);
  }

  /** Have them look over whatever is new on the step, and take the first thing that helps. */
  private offer(): void {
    const { visit } = this;
    const door =
      visit && this.answered && this.doorsteps.get(`${this.world.getSeed()}|${visit.poi.id}`);
    if (!door) return;
    const { neighbour, seen } = door;
    const lying = this.inventory.underfoot();
    const fresh = lying.filter((item) => !seen.has(asSeen(item)));
    door.seen = new Set(lying.map(asSeen));
    const { trouble } = neighbour;
    for (const item of trouble ? fresh : []) {
      const answer = trouble && answerTo(trouble, item);
      if (!answer) continue;
      if (typeof answer === 'string') {
        this.inventoryScreen.tell(answer);
        continue;
      }
      const house = this.keyFrom(visit.poi.row);
      const had = (kind: ItemKind): boolean => this.inventory.hasHad(kind);
      const gifts = neighbour.accept(item, answer, had, house !== null);
      this.inventory.giveAway(item.id, answer.keeps === 'inside');
      door.owed.push(
        ...gifts.map((kind) => ({ kind, fill: null, ...(kind === 'houseKey' && house) })),
      );
      this.showScene();
      this.inventoryScreen.tell(
        gifts.includes('houseKey') ? `${answer.thanks} ${KEY_WORDS}` : answer.thanks,
      );
      break;
    }
    this.handOver(door);
  }

  /** Set down what they have to give, as far as the step has room. */
  private handOver(door: Doorstep): void {
    const given: InventoryItem[] = [];
    for (let [next] = door.owed; next; [next] = door.owed) {
      const item = this.inventory.setDown(next);
      if (!item) break;
      door.owed.shift();
      given.push(item);
    }
    for (const item of this.inventory.underfoot()) door.seen.add(asSeen(item));
    this.wearInventory();
    this.inventoryScreen.showGift(given);
  }

  /** What a key come by at a row would open: the next derelict house on from there still locked. */
  private keyFrom(row: number): { fits: string } | null {
    const seed = this.world.getSeed();
    const { rowSpacing, roadColSpacing, landscapeColSpacing } = this.terrain.getParams();
    const height = depthHeight(this.world, roadColSpacing, landscapeColSpacing);
    const after = (past: number): BuildingInstance | null =>
      nextBuilding('ruin', seed, past, HOUSE_SEARCH_ROWS, height, rowSpacing);
    let house = after(Math.ceil(row));
    while (house && this.isUnlocked(this.placeKey(placeId(house)))) house = after(house.row);
    if (!house) return null;
    const fits = this.placeKey(placeId(house));
    this.locks.set(fits, house);
    return { fits };
  }

  /** A lock stays open once it has been turned. */
  private canUnlock(id: string): boolean {
    const place = this.placeKey(id);
    return this.isUnlocked(place) || this.inventory.hasKeyTo(place);
  }

  private isUnlocked(place: string): boolean {
    return this.searches.has(`${place}|back`);
  }

  /** What a place on this road is known by, among those of every road. */
  private placeKey(id: string): string {
    return `${this.world.getSeed()}|${id}`;
  }

  private whereIs(place: string): string {
    const lock = this.locks.get(place);
    if (!lock || !place.startsWith(`${this.world.getSeed()}|`)) return 'A house on some other road';
    if (this.visit && place.endsWith(`|${this.visit.poi.id}`)) return 'The back room here';
    const metres = (lock.row - this.player.distance) * this.terrain.getParams().rowSpacing;
    const far = Math.abs(metres);
    const away = far < 1000 ? `${Math.round(far / 10) * 10} m` : `${(far / 1000).toFixed(1)} km`;
    const side = lock.side < 0 ? 'left' : 'right';
    return `A derelict house, ${away} ${metres < 0 ? 'back' : 'ahead'}, on the ${side}`;
  }

  /** Put the floor of the place being visited underfoot. */
  private enterSearch(): void {
    const search = this.searchOf(this.visit);
    if (!search || !this.visit) return;
    this.inventory.arrive('floor', search.floor);
    this.showSearch(search, this.visit.poi.kind);
  }

  /** What there is left to find changes with whether the rider has a light. */
  private showSearch({ hidden, dark }: Search, place: PoiKind): void {
    const lit = this.inventory.hasLight();
    this.inventoryScreen.setPlace({
      more: hidden.length > 0 || (lit && dark.length > 0),
      dark: !lit && dark.length > 0,
      outdoors: isWreck(place) || place === 'roadkill',
      bare: place === 'roadkill',
    });
  }

  private stepOutside(): void {
    this.part = null;
    this.answered = false;
    this.inventoryScreen.setScene(null);
    this.leavePump();
    this.inventory.leave('floor');
    this.inventoryScreen.setPlace(null);
    this.inventory.clearCounter();
    this.inventory.leave('counter');
    this.inventory.leave('shelf');
    this.inventoryScreen.setShop(null);
  }

  /** The shop the bike is stopped at, stocked the first time, or null anywhere else. */
  private shopOf(visit: Visit | null): Shop | null {
    if (!visit || visit.plan) return null;
    const { id, kind } = visit.poi;
    if (!isShop(kind)) return null;
    const seed = this.world.getSeed();
    const key = `${seed}|${id}`;
    const known = this.shops.get(key);
    if (known) return known;
    const { goods, till } = openingStock(seed, id, kind);
    const shop = {
      kind,
      till,
      shelf: this.inventory.arrive('shelf'),
      counter: this.inventory.arrive('counter'),
    };
    this.inventory.stock(goods);
    this.shops.set(key, shop);
    return shop;
  }

  private enterShop(): void {
    const shop = this.shopOf(this.visit);
    if (!shop) return;
    this.inventory.arrive('shelf', shop.shelf);
    this.inventory.arrive('counter', shop.counter);
    this.inventory.dealWith((item) => interestIn(shop.kind, item));
    this.showShop(shop);
  }

  private showShop({ kind, till }: Shop): void {
    this.inventoryScreen.setShop({ kind, till, markup: markupAt(kind, this.inventory.reeks()) });
  }

  private makeDeal(): void {
    const shop = this.shopOf(this.visit);
    if (!shop) return;
    const { total } = this.inventoryScreen.currentBill();
    if (-total > shop.till) return;
    const buying = this.inventory.staged().bought.length > 0;
    const done = this.inventory.settle(total);
    if (done) shop.till += total;
    const unlocks = done && buying && !shop.customer && hasHose(shop.kind);
    if (done && buying) shop.customer = true;
    this.showShop(shop);
    this.wearInventory();
    this.inventoryScreen.showDeal(done, unlocks);
  }

  /** Turn up the next thing hidden here. */
  private searchHere(): void {
    const search = this.searchOf(this.visit);
    if (!search || !this.visit) return;
    const pile =
      search.hidden.length > 0 ? search.hidden : this.inventory.hasLight() ? search.dark : [];
    const [next] = pile;
    if (!next) return;
    const found = this.inventory.unearth(next, search.rng);
    if (found) pile.shift();
    this.showSearch(search, this.visit.poi.kind);
    this.inventoryScreen.showFind(found);
  }

  private enterPump(): void {
    const shop = this.shopOf(this.visit);
    if (!shop || !hasPumps(shop.kind)) return;
    this.pump = new FuelPump(pumpPricePerL(markupAt(shop.kind)));
    this.inventoryScreen.setOutlet(this.pump);
  }

  private enterHose(): void {
    const shop = this.shopOf(this.visit);
    this.inventoryScreen.setOutlet(
      shop ? new WaterTap(!shop.customer) : new WaterTap(false, SPIGOT_SIGN),
    );
  }

  /** Hang up, with the garage richer by what was pumped. */
  private leavePump(): void {
    this.inventoryScreen.setOutlet(null);
    if (!this.pump) return;
    const shop = this.shopOf(this.visit);
    if (shop) shop.till += this.pump.paid;
    this.pump = null;
  }

  private fuelLevel(): number {
    const { ml, capacityMl } = this.inventory.fuel();
    return capacityMl > 0 ? ml / capacityMl : 0;
  }

  private setFuel(share: number): void {
    this.inventory.setFuel(share);
    this.inventoryScreen.refresh();
  }

  /** What the engine can manage, rows/s. */
  private topSpeed(): number {
    return this.inventory.fuel().ml > 0 ? Infinity : this.fuelParams.limpSpeed;
  }

  private burnFuel(rows: number): void {
    const { ml, capacityMl } = this.inventory.fuel();
    if (ml <= 0 || rows === 0) return;
    const metres = Math.abs(rows) * this.terrain.getParams().rowSpacing;
    this.inventory.burnFuel(this.fuelMeter.burn(metres, capacityMl, this.fuelParams));
  }

  private endVisit(): void {
    const wasParked = this.isParked();
    this.stepOutside();
    this.visit = null;
    this.pullInPath.hide();
    if (wasParked) this.setInventoryOpen(false);
  }

  private pollGamepads(): void {
    // Browsers leave this out on plain-http pages other than localhost.
    if (!('getGamepads' in navigator)) return;
    const pressed = this.actionInput.poll(navigator.getGamepads());
    if (pressed.back && this.inventoryScreen.isOpen()) this.setInventoryOpen(false);
    else if (pressed.action) this.interact();
    else if (pressed.back && this.visit?.plan && !this.paused) this.cancelPullIn();
  }

  private simulate(dt: number): void {
    const tp = this.terrain.getParams();
    const bounds = this.playerLateralBounds();
    const from = this.player.distance;
    if (dt > 0 && this.visit) this.stepVisit(this.visit, dt, bounds);
    else if (dt > 0) {
      const bendSlopeChange = tangentSlopeChangeAtRow(this.player.distance, this.world.bend);
      this.controller.update(
        this.player,
        dt,
        bounds,
        tp.rowSpacing,
        bendSlopeChange,
        this.player.airborne,
        this.topSpeed(),
      );
    }
    this.burnFuel(this.player.distance - from);
    const depthCol = signedColFromWorldX(
      this.player.lateralX,
      tp.roadColSpacing,
      tp.landscapeColSpacing,
    );
    const groundY = latticeBilinearY(this.world.depth, this.player.distance, depthCol);
    stepFlight(this.player, groundY, dt, this.flightParams);
    this.terrain.update(this.player.distance, this.player.lateralX);
    this.sprites.update(this.player.distance);
    this.buildings.update(this.player.distance);
    this.buildings.drift(dt);
    this.roadkill.update(this.player.distance, sampleDayNight(this.day.timeOfDay).lamps, dt);
    this.playerMesh.animate(dt, this.player.speed, tp.rowSpacing);
    this.playerMesh.update(
      this.player.distance,
      this.world,
      this.player.lateralX,
      tp.roadColSpacing,
      tp.landscapeColSpacing,
      this.player.speed,
      this.player.lateralSpeed,
      this.player.y,
      this.player.airborne,
    );
    this.debugDraw.updateCentreLine(
      this.terrain.snapshot().offsets,
      this.terrain.getParams().rowSpacing,
      this.player.distance,
    );
    const camParams = this.camera.getParams();
    this.debugDraw.updateAimTarget(
      this.player.distance,
      this.world,
      camParams.aheadMeters,
      camParams.aimElevation,
      this.terrain.getParams().rowSpacing,
    );
    this.rideOnDirt(dt, groundY);
    this.easeVisitView(dt);
    this.camera.update(this.chaseRigContext());
    this.pullInPath.update(this.player.distance, this.pullInCues.paintedPath);
    this.debugDraw.setAimVisible(this.camera.getMode() === 'aim');
    if (dt > 0) {
      this.day.timeOfDay = wrapDayTime(this.day.timeOfDay + dt / Math.max(1, this.day.dayLength));
      this.keptFor += dt / Math.max(1, this.day.dayLength);
      this.simmer(dt);
    }
    if (dt > 0) {
      stepEngine(
        this.engine,
        {
          speed: this.player.speed,
          throttle: !this.visit && (this.controller.forward || this.controller.boost),
          airborne: this.player.airborne,
        },
        dt,
      );
    }
    if (this.engineOn) this.engineAudio?.update(this.engine);
    const day = sampleDayNight(this.day.timeOfDay);
    this.applyDay(day);
    const swing = this.backdropSwing();
    this.sky.update(this.camera.camera.position.y, swing, day);
    this.water.update(dt, this.terrain.mesh.matrix, day, swing);
    this.terrain.setWater(this.water.getParams().y, this.water.getTime());
    this.topdown.update(this.player.y);
    this.refreshOverlays();
  }

  /** Cook what is on the engine, and let what is in jars get on with it. */
  private simmer(dt: number): void {
    this.simmered += dt;
    if (this.simmered < SIMMER_SEC) return;
    const seconds = this.simmered;
    this.simmered = 0;
    const { changed, came } = this.inventory.cook(seconds);
    came.push(...this.inventory.age(this.keptFor));
    this.keptFor = 0;
    this.smoking = this.inventory.isBurning();
    this.inventoryScreen.showProgress();
    if (came.some(({ what }) => what === 'tornCan')) this.cueSound?.burst();
    if (!changed && came.length === 0) return;
    this.inventoryScreen.refresh();
    this.inventoryScreen.showMade(came.map(({ id }) => id));
  }

  /** Dust, gravel noise and a shaking from the shoulder and the pull-offs. */
  private rideOnDirt(dt: number, groundY: number): void {
    const { distance, lateralX, speed, airborne } = this.player;
    const { sound, volume, dust, dustAmount } = this.dirtParams;
    const dirt = airborne ? 0 : dirtUnder(lateralX);
    const { rowSpacing } = this.terrain.getParams();
    this.dust.update(
      dt,
      { row: distance, localX: lateralX, groundY, speed, dirt, rowSpacing },
      dust ? dustAmount : 0,
    );
    const engine = {
      row: distance,
      localX: lateralX,
      groundY: this.player.y,
      speed,
      dirt,
      rowSpacing,
    };
    this.smoke.update(dt, engine, this.smoking ? 1 : 0);
    if (dt > 0) this.gravelSound?.update(speed, dirt, sound ? volume : 0);
    const jolts = this.shaking.ride(speed * dt * rowSpacing, dirt, airborne);
    if (jolts > 0 && this.inventory.jostle(jolts)) this.inventoryScreen.refresh();
    if (jolts > 0) this.shakeHung();
  }

  /** Whatever makes a noise on the bike's hooks, when the road shakes it. */
  private shakeHung(): void {
    // Measured either way, since a new road starts back at nothing.
    if (Math.abs(this.player.distance - this.lastJingle) < JINGLE_ROWS) return;
    const loud = this.inventory.hung().flatMap((kind) => (kind && ITEMS[kind].sounds) || []);
    for (const tune of loud) this.cueSound?.tune(tune, HUNG_LOUD);
    this.lastJingle = this.player.distance;
  }

  /** HUD and keycaps. Runs while paused so a held key still reads as pressed. */
  private refreshOverlays(): void {
    const open = this.inventoryScreen.isOpen();
    // Hidden on the way in to a stop. With the bags open the fuel can be seen into instead.
    const hidden = !open && (this.paused || this.visit !== null);
    hidePointer(this.container, !open);
    this.speedDial.update({ speed: this.player.speed, hidden });
    this.fuelDial.update({ level: this.fuelLevel(), hidden: hidden || open });
    const after = this.inventoryScreen.moneyAfter();
    this.moneyGauge.update({
      money: this.inventory.money,
      hidden,
      ...(after !== null && { after }),
    });
    if (this.hud) {
      const lo = Math.floor(this.player.distance);
      this.hud.update({
        fps: this.fps,
        seed: this.world.getSeed(),
        distance: this.player.distance,
        speed: this.player.speed,
        lateralX: this.player.lateralX,
        playerY: this.player.y,
        rowFloor: lo,
        rowFrac: this.player.distance - lo,
        bendAtPlayer: this.world.bend.sample(lo),
        gear: this.engine.gear + 1,
        rpm: this.engine.rpm,
        paused: this.paused,
        headless: this.headless,
      });
    }
    this.keys?.update({
      wireframe: this.terrain.isWireframe(),
      topdown: this.topdown.isVisible(),
      devOverlays: this.devOverlays,
      paused: this.paused,
      cameraLevel: this.camera.getMode() === 'level',
      headlight: this.headlightOn,
      engine: this.engineOn,
      inventory: this.inventoryScreen.isOpen(),
      catalog: this.catalog?.isOpen() ?? false,
    });
  }

  private render(): void {
    if (this.needsSizeHeal()) {
      this.syncRendererSize();
    }
    // Main pass must always use the full drawing buffer; the top-down overlay
    // uses scissor+viewport and must not leave a sub-rectangle active here.
    // Three.js setViewport/setScissor take logical (CSS) pixels; the renderer
    // multiplies by pixelRatio internally — do not pass drawing-buffer sizes.
    const { width, height } = logicalSizeOf(this.renderer.domElement);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, width, height);
    this.pixelPass.render(this.renderer, this.scene, this.camera.camera);
    this.sampleGlViewportInto('afterMainPass');
    const target = this.visit?.plan ? this.visit : this.visit ? null : this.stopOnOffer();
    this.pullInHud.update({
      state: !this.visit ? 'riding' : this.visit.plan ? 'pulling-in' : 'parked',
      progress: this.visit?.progress ?? 0,
      cancel: this.actionInput.getCancelPrompt(this.pullInCues.cancelWithAction),
    });
    this.pois.update({
      points: this.placesToStop(),
      playerRow: this.player.distance,
      playerX: this.player.lateralX,
      anchor: this.terrain,
      root: this.terrain.mesh.matrixWorld,
      camera: this.camera.camera,
      action: target && {
        id: target.poi.id,
        prompt: this.actionInput.getPrompt(),
        pressed: this.visit !== null,
      },
      width,
      height,
    });

    if (!this.skipTopdown) {
      this.topdown.render(this.renderer, this.scene, {
        beforeUnskewed: () =>
          this.terrain.pushUnskewedView(this.player.distance, this.player.lateralX),
        afterUnskewed: () => this.terrain.popUnskewedView(),
      });
    }
    this.sampleGlViewportInto('afterFrame');
  }

  /** Reads `VIEWPORT`; call immediately after renderer operations of interest. */
  private sampleGlViewportInto(
    sink: 'afterMainPass' | 'afterFrame',
  ): [number, number, number, number] | null {
    const gl = this.renderer.getContext();
    const p = gl.getParameter(gl.VIEWPORT) as number[] | Float32Array | Int32Array | null;
    if (!p?.length || p.length < 4) {
      if (sink === 'afterMainPass') this.glVpAfterMain = null;
      else this.glVpAfterFrame = null;
      return null;
    }
    const t: [number, number, number, number] = [
      Number(p[0]),
      Number(p[1]),
      Number(p[2]),
      Number(p[3]),
    ];
    if (sink === 'afterMainPass') this.glVpAfterMain = t;
    else this.glVpAfterFrame = t;
    return t;
  }

  private updateFps(dt: number): void {
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
  }

  /** Keep drawing buffer, camera aspect, and DPR aligned with `#app` layout. */
  private syncRendererSize(): void {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    const { width, height } = sizeOf(this.container);
    this.renderer.setSize(width, height, false);
    this.camera.setAspect(width / height);
  }

  /** True when canvas bitmap size drifted from client CSS × pixel ratio. */
  private needsSizeHeal(): boolean {
    const cvs = this.renderer.domElement;
    const pr = this.renderer.getPixelRatio();
    const expectedW = Math.floor(Math.max(1, cvs.clientWidth) * pr);
    const expectedH = Math.floor(Math.max(1, cvs.clientHeight) * pr);
    return cvs.width !== expectedW || cvs.height !== expectedH;
  }

  private readonly handleResize = (): void => {
    this.syncRendererSize();
    this.render();
  };

  /**
   * The engine counts as on from boot, but browsers only allow audio after a
   * user gesture, so the sound starts on the first key press or click.
   */
  private readonly startAudioOnGesture = (): void => {
    this.removeAudioGestureListeners();
    if (this.engineOn) this.engineAudio?.setEnabled(true);
    this.gravelSound?.start();
  };

  private removeAudioGestureListeners(): void {
    window.removeEventListener('keydown', this.startAudioOnGesture, true);
    window.removeEventListener('pointerdown', this.startAudioOnGesture, true);
  }

  /** Write the ride down. Not every frame: it is all of it, every time. */
  private readonly keep = (): void => {
    this.sinceSaved = 0;
    if (!this.keeps) return;
    storeGame({
      seed: this.world.getSeed(),
      distance: this.player.distance,
      lateralX: this.player.lateralX,
      timeOfDay: this.day.timeOfDay,
      headlight: this.headlightOn,
      inventory: this.inventory.save(),
      shops: [...this.shops],
      searches: [...this.searches].map(([at, { floor, hidden, dark }]) => [
        at,
        { floor, hidden, dark },
      ]),
      doorsteps: [...this.doorsteps].map(([at, { step, seen, owed, neighbour }]) => [
        at,
        { step, seen: [...seen], owed, past: neighbour.past() },
      ]),
      locks: [...this.locks].map(([at, { row, side }]) => [at, { row, side }]),
    });
  };

  /** Carry on with a saved ride, at the roadside if it was stopped somewhere. */
  private takeUp(saved: SavedGame): boolean {
    const fresh = this.inventory.save();
    try {
      this.inventory.restore(saved.inventory);
      this.day.timeOfDay = wrapDayTime(saved.timeOfDay);
      this.headlightOn = saved.headlight;
      for (const [at, shop] of saved.shops) this.shops.set(at, shop);
      for (const [at, { floor, hidden, dark }] of saved.searches) {
        // Only for how things lie when they turn up, so it need not go on from where it was.
        this.searches.set(at, { floor, hidden, dark, rng: createRng(`${at}:again`) });
      }
      for (const [at, { step, seen, owed, past }] of saved.doorsteps) {
        const cut = at.indexOf('|');
        const neighbour = new Neighbour(at.slice(0, cut), at.slice(cut + 1), past);
        this.doorsteps.set(at, { step, neighbour, seen: new Set(seen), owed });
      }
      for (const [at, lock] of saved.locks) {
        this.locks.set(at, lock);
        // Rides from before keys were used up still have the ones to open doors.
        if (this.isUnlocked(at)) this.inventory.spendKeysTo(at);
      }
      return true;
    } catch (err) {
      console.warn('[save] could not take up the saved ride', err);
      setAsideBrokenGame();
      this.inventory.restore(fresh);
      return false;
    }
  }

  private startOver(): void {
    this.keeps = false;
    forgetGame();
    window.location.reload();
  }

  private readonly handleHotkey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    this.actionInput.noteKeyboard();
    const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea, select');
    if (!typing && e.code === 'KeyT') {
      // Or the T would be the first thing typed in it.
      e.preventDefault();
      this.catalog?.toggle();
      return;
    }
    if (!typing && e.code === 'KeyI') {
      this.setInventoryOpen(!this.inventoryScreen.isOpen());
      return;
    }
    if (!typing && this.inventoryScreen.isOpen() && e.code !== 'Backquote') {
      if (e.code === 'KeyR') this.inventoryScreen.turnHeld();
      else if (e.code === 'KeyF') this.inventoryScreen.flipHeld();
      else if (e.code === 'KeyZ') this.inventoryScreen.undo();
      else if (e.code === 'ArrowLeft') this.inventoryScreen.stepScene(-1);
      else if (e.code === 'ArrowRight') this.inventoryScreen.stepScene(1);
      else if (e.code === 'Escape' || (this.isParked() && e.code === ACTION_KEY.code)) {
        e.preventDefault();
        if (!this.inventoryScreen.putBack()) this.setInventoryOpen(false);
      }
      return;
    }
    const target = e.target;
    if (target instanceof HTMLElement) {
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return;
      }
      if (e.code === 'Escape' && target.closest('.mode7-keys')) e.preventDefault();
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.setPaused(!this.paused);
    } else if (e.code === ACTION_KEY.code) {
      this.interact();
    } else if (e.code === 'KeyR') {
      this.reseed();
    } else if (e.code === 'KeyG') {
      this.toggleWireframe();
    } else if (e.code === 'KeyV') {
      this.toggleTopdown();
    } else if (e.code === 'KeyU') {
      this.topdown.setWorldSpaceMode(!this.topdown.isWorldSpaceMode());
    } else if (e.code === 'KeyC') {
      this.toggleCameraMode();
    } else if (e.code === 'KeyH') {
      this.toggleHeadlight();
    } else if (e.code === 'KeyM') {
      this.toggleEngine();
    } else if (e.code === 'Backquote') {
      this.setDevOverlays(!this.devOverlays);
    }
  };

  /** `time` wraps. 0 is midnight, 0.5 is noon. */
  setTimeOfDay(time: number): void {
    this.day.timeOfDay = wrapDayTime(time);
    this.simulate(0);
    this.render();
  }

  setHeadlight(on: boolean): void {
    this.headlightOn = on;
    this.applyDay(sampleDayNight(this.day.timeOfDay));
    this.render();
  }

  getGear(): RiderGear {
    return this.playerMesh.getGear();
  }

  setGear(gear: Partial<RiderGear>): void {
    for (const piece of GEAR_PIECES) {
      const on = gear[piece];
      if (on !== undefined) this.inventory.setGear(piece, on);
    }
    this.wearInventory();
  }

  /** Show the rider with what is in the slots. */
  private wearInventory(): void {
    this.playerMesh.setGear(this.inventory.gear());
    this.playerMesh.setHung(this.inventory.hung());
    this.inventoryScreen.refresh();
    this.render();
  }

  /**
   * The ride holds still while the inventory is open, engine and all. At a stop
   * it shows the place as well, and closing it is riding on.
   */
  setInventoryOpen(open: boolean): void {
    if (open === this.inventoryScreen.isOpen()) return;
    if (open) {
      const [first] = this.visit && this.isParked() ? scenesAt(this.visit.poi.kind) : [];
      if (first) this.enterScene(first);
      this.inventoryScreen.open();
    } else {
      this.inventoryScreen.close();
      if (this.isParked()) this.endVisit();
    }
    if (this.engineOn) this.engineAudio?.setEnabled(!open);
    if (open) this.gravelSound?.update(0, 0, 0);
    this.refreshOverlays();
  }

  giveItem(kind: ItemKind, fill?: Fill): boolean {
    const item = this.inventory.give(kind, fill);
    this.wearInventory();
    return item !== null;
  }

  dumpInventory(): InventoryItem[] {
    return this.inventory.list();
  }

  private toggleWireframe(): void {
    this.terrain.setWireframe(!this.terrain.isWireframe());
  }

  private toggleTopdown(): void {
    this.topdown.setVisible(!this.topdown.isVisible());
  }

  private toggleCameraMode(): void {
    this.camera.toggleMode();
  }

  private toggleHeadlight(): void {
    this.headlightOn = !this.headlightOn;
    this.applyDay(sampleDayNight(this.day.timeOfDay));
    this.refreshOverlays();
  }

  private toggleEngine(): void {
    this.engineOn = !this.engineOn;
    if (!this.engineAudio) return;
    if (this.engineOn) this.engineAudio.update(this.engine);
    this.engineAudio.setEnabled(this.engineOn);
    this.refreshOverlays();
  }

  private applyDay(day: DayNightSample): void {
    this.sceneFog.setColor(colorHex(day.fog));
    this.ambient.color.setRGB(day.ambient.color.r, day.ambient.color.g, day.ambient.color.b);
    this.ambient.intensity = day.ambient.intensity;
    this.sun.color.setRGB(day.sun.color.r, day.sun.color.g, day.sun.color.b);
    this.sun.intensity = day.sun.intensity;
    this.sun.position.set(day.sun.x, day.sun.y, day.sun.z);
    // Shade multiplies the ground toward a cool tint taken from the sky, so it reads as sky-lit.
    this.terrain.setSun(shadowSunFrom(day.sun, day.sunElevation, day.sun.intensity), {
      r: 0.24 + 0.1 * day.sky.r,
      g: 0.26 + 0.1 * day.sky.g,
      b: 0.36 + 0.12 * day.sky.b,
    });
    this.moonLight.color.setRGB(
      day.moonLight.color.r,
      day.moonLight.color.g,
      day.moonLight.color.b,
    );
    this.moonLight.intensity = day.moonLight.intensity;
    this.moonLight.position.set(day.moonLight.x, day.moonLight.y, day.moonLight.z);
    this.buildings.setLampLevel(day.lamps);
    applyHeadlight(
      this.headlight,
      this.tailLight,
      this.headlightParams,
      this.headlightOn,
      this.player.y,
      (aheadM) =>
        this.world.depth.sampleBilinear(
          this.player.distance + aheadM / this.terrain.getParams().rowSpacing,
          0,
        ),
    );
    this.playerMesh.setTailLight(this.headlightOn);
  }

  /** Rebake everything that places scenery around buildings: chunks (grass, forest), shrubs, buildings. */
  private rebakeScenery(): void {
    this.terrain.setWorld(this.world);
    this.dust.clear();
    this.smoke.clear();
    this.sprites.setWorld(this.world);
    this.buildings.setWorld(this.world);
    this.roadkill.setWorld(this.world);
  }

  private reseed(): void {
    this.endVisit();
    this.world.reseed(`${this.world.getSeed()}+${Math.floor(Math.random() * 1e6)}`);
    this.terrain.setWorld(this.world);
    this.dust.clear();
    this.smoke.clear();
  }

  /** Raw HUD and the lil-gui panel. The key strip stays up. */
  private setDevOverlays(on: boolean): void {
    this.devOverlays = on;
    this.hud?.setVisible(on);
    if (!this.gui) return;
    this.container.style.setProperty('--dev-panel-w', on ? '316px' : '0px');
    this.inventoryScreen.fit();
    if (on) this.gui.show();
    else this.gui.hide();
  }
}

function readGlViewport(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
): [number, number, number, number] | null {
  const p = gl.getParameter(gl.VIEWPORT) as number[] | Float32Array | Int32Array | null;
  if (!p?.length || p.length < 4) return null;
  return [Number(p[0]), Number(p[1]), Number(p[2]), Number(p[3])];
}

function sizeOf(el: HTMLElement): { width: number; height: number } {
  const rect = el.getBoundingClientRect();
  return {
    width: Math.max(1, Math.floor(rect.width)),
    height: Math.max(1, Math.floor(rect.height)),
  };
}

/** Logical canvas size for Three.js viewport/scissor (not drawing-buffer pixels). */
function logicalSizeOf(canvas: HTMLCanvasElement): { width: number; height: number } {
  return {
    width: Math.max(1, Math.floor(canvas.clientWidth)),
    height: Math.max(1, Math.floor(canvas.clientHeight)),
  };
}

/** Bootstrap helper used by `main.ts`; also exported for tests/headless. */
export function bootstrap(opts: AppOptions): App {
  const app = new App(opts);
  installInspector(app);
  return app;
}

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function cssColor({ r, g, b }: DayColor): string {
  return `rgb(${[r, g, b].map((v) => Math.round(clamp01(v) * 255)).join(' ')})`;
}
