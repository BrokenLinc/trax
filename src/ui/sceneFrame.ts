import { isShop } from '../inventory/trade.ts';
import type { PoiKind } from '../world/pointsOfInterest.ts';
import { Breathing, ROOM } from './breathing.ts';
import { FRAME, bezel } from './frame.ts';
import { CODGERS, KEEPERS, type Keeper } from './keepers.ts';
import {
  PAINTED_PX,
  SCENE_PX,
  lightPainted,
  loadPainted,
  loadParts,
  neighbourUrl,
  paintBackdrop,
  paintFront,
  paintKeeper,
  paintNeighbour,
  paintRail,
  paintedParts,
  paintedUrl,
  preloadPainted,
  standPainted,
  standUp,
  type Home,
  type SceneLight,
} from './sceneArt.ts';
import {
  BACK_NOTE,
  GREETINGS,
  HANDED_BACK,
  HOSE_LOCKED_NOTE,
  HOSE_NOTE,
  HOSE_UNLOCKED,
  PUMP_NOTE,
  SPIGOT_NOTE,
  sceneName,
  scenesAt,
  type SceneKind,
} from './scenes.ts';

/** CSS pixels: the border, the space inside it, and between its three parts. */
const RIM = FRAME * 2;
const PAD = 8;
/** The least a side can be: a bill of sale, with a little room. */
const SIDE = 224;
/** How tall the counter edge stands in front of the shopkeeper. */
const FRONT_H = 72;
/** How far down behind it they go. */
const LEAN = 8;
/** Its shape, and how much wider than the bags, where the window has the room. */
const ASPECT = 2.8;
const OVER_BAGS = 1.09;

export const SCENE_CHROME = (RIM + PAD) * 2;

export interface SceneView {
  place: PoiKind;
  name: string;
  scene: SceneKind;
  light: SceneLight;
  /** Which of a shop's people is minding it. */
  keeper?: number;
  /** A house with somebody living in it. */
  home?: Home;
  /** Whether the hose has a padlock on it. */
  locked?: boolean;
}

export const SCENE_STYLE = `
  .mode7-scene {
    position: relative;
    flex: none;
    box-sizing: border-box;
    margin: auto;
    background: #1f1812;
    ${bezel(RIM)}
    animation: mode7-scene-in 0.3s ease-out;
  }
  .mode7-scene[hidden] { display: none; }
  @keyframes mode7-scene-in { from { opacity: 0; translate: 0 -16px; } }
  .mode7-backdrop { position: absolute; inset: 0; overflow: hidden; }
  .mode7-backdrop > * { width: 100%; height: 100%; object-fit: cover; object-position: 50% 100%; image-rendering: pixelated; }
  .mode7-parts { position: relative; display: flex; gap: ${PAD}px; box-sizing: border-box; height: 100%; padding: ${PAD}px; }
  .mode7-focal { position: relative; flex: 1 1 0; min-width: ${SIDE}px; }
  .mode7-scene.is-narrow .mode7-focal:first-child { display: none; }
  .mode7-middle, .mode7-focal:last-child { position: relative; z-index: 1; }
  .mode7-middle { display: flex; flex: none; flex-direction: column; align-items: center; justify-content: center; }
  .mode7-keeper, .mode7-front { position: absolute; image-rendering: pixelated; pointer-events: none; }
  .mode7-keeper {
    left: 50%;
    bottom: ${FRONT_H - PAD - LEAN}px;
    translate: -50%;
  }
  /* The whole way along, behind the goods. */
  .mode7-front { left: ${-PAD}px; width: var(--scene-w); bottom: ${-PAD}px; height: ${FRONT_H}px; overflow: hidden; }
  .mode7-keeper[hidden], .mode7-front[hidden] { display: none; }
  .mode7-keeper > * { display: block; }
  .mode7-front > * { width: 100%; height: 100%; }
  .mode7-inventory .mode7-front > canvas { width: auto; }
  .mode7-front > div { background: 0 0 / auto 100% repeat-x; }
  .mode7-says {
    position: relative;
    box-sizing: border-box;
    width: fit-content;
    max-width: 280px;
    margin: 0 auto;
    padding: 7px 10px 8px;
    background: #14100ce8;
    ${bezel()}
    color: #e2cfa4;
    font-size: 12px;
    line-height: 1.4;
  }
  .mode7-says b { display: block; color: #ffd98a; font-size: 14px; }
  .mode7-says:not(.is-spoken) { margin: 0; }
  /* Down on the counter front, clear of every face. */
  .mode7-says.is-spoken { position: absolute; left: 50%; bottom: 0; width: max-content; max-width: 100%; translate: -50%; }
  .mode7-says.is-spoken::after {
    content: '';
    position: absolute;
    left: calc(50% - 6px);
    bottom: calc(100% + 4px);
    border: 6px solid transparent;
    border-bottom-color: #8a6a3f;
  }
  .mode7-inventory .mode7-way {
    position: absolute;
    top: calc(50% - 60px);
    width: 64px;
    height: 104px;
    padding: 0;
    background: #2a2018;
    ${bezel()}
    cursor: inherit;
  }
  .mode7-inventory .mode7-way.is-left { right: calc(100% + ${RIM - 2}px); }
  .mode7-inventory .mode7-way.is-right { left: calc(100% + ${RIM - 2}px); }
  .mode7-inventory .mode7-way:hover { background: #6b4a26; }
  .mode7-way img { position: absolute; image-rendering: pixelated; pointer-events: none; }
  .mode7-way img:first-child { left: 0; right: 0; top: 6px; margin: auto; }
  .mode7-way img:last-child { bottom: -6px; left: 6px; transition: translate 0.12s steps(3); }
  .mode7-way.is-left img:last-child { left: auto; right: 6px; scale: -1 1; }
  .mode7-way.is-right:hover img:last-child { translate: 6px; }
  .mode7-way.is-left:hover img:last-child { translate: -6px; }
  .mode7-ways[hidden] { display: none; }
  @media (prefers-reduced-motion: reduce) { .mode7-scene { animation: none; } }
`;

/**
 * The place the rider has stopped at, over the bags: one picture, with whoever
 * is there on the left, goods in the middle and business on the right. What
 * fills the middle and the right is up to whoever made this.
 */
export class SceneFrame {
  readonly el = document.createElement('section');
  readonly middle = document.createElement('div');
  readonly right = document.createElement('div');
  private readonly left = document.createElement('div');
  private readonly backdrop = document.createElement('div');
  private readonly keeper = document.createElement('div');
  private readonly breathing = new Breathing(this.keeper);
  private readonly front = document.createElement('div');
  private readonly says = document.createElement('p');
  private readonly ways = document.createElement('nav');
  private view: SceneView | null = null;
  /** What the backdrop was last painted for. */
  private painted = '';
  /** Who was last stood behind the counter, and in how much room. */
  private stood = '';

  constructor(private readonly onGo: (scene: SceneKind) => void) {
    this.el.className = 'mode7-scene';
    this.el.hidden = true;
    this.backdrop.className = 'mode7-backdrop';
    this.keeper.className = 'mode7-keeper';
    this.front.className = 'mode7-front';
    this.says.className = 'mode7-says';
    this.says.setAttribute('aria-live', 'polite');
    this.ways.className = 'mode7-ways';
    this.left.className = this.right.className = 'mode7-focal';
    this.left.append(this.keeper, this.front, this.says);
    this.middle.className = 'mode7-middle';
    const parts = document.createElement('div');
    parts.className = 'mode7-parts';
    parts.append(this.left, this.middle, this.right);
    this.el.append(this.backdrop, parts, this.ways);
    preloadPainted();
  }

  show(view: SceneView | null): void {
    const arrived = this.view === null;
    this.view = view;
    this.el.hidden = view === null;
    if (!view) return;
    const { place, name, scene, home } = view;
    this.el.setAttribute('aria-label', name);
    const shop = scene === 'counter' && isShop(place) ? place : null;
    const who = (scene === 'porch' && home?.who) || null;
    this.keeper.hidden = !shop && !who;
    this.front.hidden = !shop && scene !== 'porch';
    if (!this.front.hidden) {
      // Out on a porch there is only what comes through the window.
      const dark = view.light.lamps * (shop ? 0.15 : 0.55);
      this.front.style.filter = `brightness(${1 - dark})`;
      const [edge, h] = [paintedUrl(`${place}-front`), FRONT_H / SCENE_PX];
      this.front.replaceChildren(
        edge ? strip(edge) : shop ? paintFront(shop, 700, h) : paintRail(700, h),
      );
    }
    if (scene === 'pump') this.say(PUMP_NOTE);
    else if (scene === 'hose' && !isShop(place)) this.say(SPIGOT_NOTE);
    else if (scene === 'hose') this.say(view.locked ? HOSE_LOCKED_NOTE : HOSE_NOTE);
    else if (scene === 'back') this.say(BACK_NOTE);
    else this.say(isShop(place) ? (this.minder?.greeting ?? '') : GREETINGS[place]);
    this.showWays(place, scene);
    this.painted = this.stood = '';
    if (!arrived) this.paint();
  }

  private get minder(): Keeper | null {
    const { place, keeper = 0 } = this.view ?? {};
    return place && isShop(place) ? (KEEPERS[place][keeper] ?? null) : null;
  }

  /** Have a deal acknowledged: whether some of it was handed back, and if the hose is now the rider's to use. */
  thank(kept: boolean, unlocked: boolean): void {
    const more = [...(kept ? [HANDED_BACK] : []), ...(unlocked ? [HOSE_UNLOCKED] : [])];
    this.say([this.minder?.thanks ?? '', ...more].join(' '));
  }

  /** Put words in the shopkeeper's mouth, or on the wall where there is none. */
  say(text: string): void {
    const spoken = !this.keeper.hidden;
    const name = document.createElement('b');
    name.textContent = this.view?.name ?? '';
    // A shop has its name over the shelf, and what is said there is all theirs.
    this.says.replaceChildren(...(spoken ? [] : [name]), text);
    this.says.classList.toggle('is-spoken', spoken);
  }

  /** Whether whoever is there can be seen and heard. */
  get attended(): boolean {
    return !this.el.hidden && !this.keeper.hidden && !this.el.classList.contains('is-narrow');
  }

  /** Whether there is room for words over the picture. */
  get readable(): boolean {
    return !this.el.hidden && !this.el.classList.contains('is-narrow');
  }

  /**
   * Go to the next scene over, `by` 1 to the right or -1 to the left. False
   * when there is none.
   */
  step(by: 1 | -1): boolean {
    if (!this.view) return false;
    const scenes = scenesAt(this.view.place);
    const next = scenes[scenes.indexOf(this.view.scene) + by];
    if (next) this.onGo(next);
    return next !== undefined;
  }

  /** Whether it fits a room this wide with a middle of `middle`, leaving out the left if it must. */
  fits(middle: number, room: number): boolean {
    return middle + SIDE + PAD + SCENE_CHROME <= room;
  }

  /** Take up the room there is. CSS pixels: `middle` by `height` is the least the middle needs. */
  fit(middle: number, height: number, room: { w: number; h: number }, bags: number): void {
    if (!this.view) return;
    const full = middle + (SIDE + PAD) * 2 + SCENE_CHROME;
    const narrow = full > room.w;
    const least = height + SCENE_CHROME;
    const like = Math.max(narrow ? 0 : full, least * ASPECT, bags * OVER_BAGS);
    const wide = Math.round(Math.min(room.w, like));
    const tall = Math.round(Math.max(least, Math.min(room.h, wide / ASPECT)));
    this.el.classList.toggle('is-narrow', narrow);
    this.el.style.width = `${wide}px`;
    this.el.style.height = `${tall}px`;
    this.el.style.setProperty('--scene-w', `${this.el.clientWidth}px`);
    this.paint();
  }

  private paint(): void {
    this.paintPlace();
    this.paintPerson();
  }

  private paintPerson(): void {
    const { view, keeper } = this;
    if (!view || keeper.hidden) return;
    const { place, scene, home } = view;
    const who = (scene === 'porch' && home?.who) || null;
    const tall = this.el.clientHeight - FRONT_H + LEAN - PAD;
    // Short enough that a full breath still fits.
    const [w, h] = [this.left.clientWidth, Math.floor(tall / (1 + ROOM))];
    if (w <= 0 || h <= 0) return;
    const url = who ? neighbourUrl(who) : paintedUrl(`${place}-keeper-${view.keeper ?? 0}`);
    const key = `${url}|${JSON.stringify(who)}|${w}|${h}`;
    if (key === this.stood) {
      this.breathing.wake();
      return;
    }
    this.stood = key;
    const temper = (who ? CODGERS[who.look] : this.minder)?.temper ?? 'calm';
    const standIn = (): void => {
      if (who) this.breathing.show(standUp(paintNeighbour(who), w, h), temper);
      else if (isShop(place)) this.breathing.show(standUp(paintKeeper(place), w, h), temper);
    };
    if (!url) {
      standIn();
      return;
    }
    loadPainted(url)
      .then((img) => {
        if (this.stood === key) this.breathing.show(standPainted(img, w, h), temper);
      })
      .catch((error: unknown) => {
        console.warn(`[scene] ${url} would not load, so its stand-in is up`, error);
        if (this.stood === key) standIn();
      });
  }

  private paintPlace(): void {
    const { view } = this;
    if (!view) return;
    const { place, scene, light, home } = view;
    const parts = paintedParts(place, scene, home);
    const [w, h] = [this.backdrop.clientWidth, this.backdrop.clientHeight].map((n) =>
      Math.ceil(n / (parts ? PAINTED_PX : SCENE_PX)),
    );
    const key = `${place}|${scene}|${w}|${h}|${home ? `${home.who !== null}${home.lantern}` : ''}`;
    if (!w || !h || key === this.painted) return;
    this.painted = key;
    const standIn = (): void => {
      this.backdrop.replaceChildren(paintBackdrop(place, scene, light, w, h, home));
    };
    if (!parts) {
      standIn();
      return;
    }
    // The rider may have moved on while it was on its way.
    const still = (): boolean => this.view === view && this.painted === key;
    loadParts(parts)
      .then((loaded) => {
        if (!still()) return;
        this.backdrop.replaceChildren(lightPainted(place, scene, loaded, light, w, h, home));
      })
      .catch((error: unknown) => {
        console.warn(`[scene] ${parts.back} would not load, so its stand-in is up`, error);
        if (still()) standIn();
      });
  }

  /** Point the way to the scenes next door, and to nowhere the rider already is. */
  private showWays(place: PoiKind, at: SceneKind): void {
    const scenes = scenesAt(place);
    const here = scenes.indexOf(at);
    const ways = (['left', 'right'] as const).flatMap((side) => {
      const to = scenes[here + (side === 'left' ? -1 : 1)];
      if (!to) return [];
      const way = document.createElement('button');
      way.type = 'button';
      way.className = `mode7-way is-${side}`;
      way.setAttribute('aria-label', sceneName(place, to));
      way.append(picture(`way-${to}`), picture('way-arrow'));
      way.addEventListener('click', () => this.onGo(to));
      return [way];
    });
    this.ways.hidden = ways.length === 0;
    this.ways.replaceChildren(...ways);
  }
}

function picture(name: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = `/sprites/scenes/${name}.png`;
  img.alt = '';
  img.draggable = false;
  return img;
}

/** A picture repeated along the length of whatever it is put in. */
function strip(url: string): HTMLDivElement {
  const div = document.createElement('div');
  div.style.backgroundImage = `url("${url}")`;
  return div;
}
