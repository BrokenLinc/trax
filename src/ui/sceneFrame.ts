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
  PUMP_NOTE,
  SCENE_NAMES,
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
}

/** On a 16 by 16 grid. */
const ICONS: Readonly<Record<SceneKind, string>> = {
  counter: `
    <path fill="#c9a56a" d="M4 1h8v4h-8z"/><path fill="#3a5a3a" d="M5 2h6v2h-6z"/>
    <path fill="#a8743c" d="M2 6h12v5h-12z"/><path fill="#ffe9bf" d="M4 7h2v1h-2zM7 7h2v1h-2zM10 7h2v1h-2zM4 9h2v1h-2zM7 9h2v1h-2zM10 9h2v1h-2z"/>
    <path fill="#6b4526" d="M1 11h14v4h-14z"/><path fill="#ffd98a" d="M7 12h2v1h-2z"/>`,
  pump: `
    <path fill="#fff3bd" d="M4 0h4v3h-4z"/><path fill="#c8402a" d="M2 3h8v11h-8z"/>
    <path fill="#efe2c0" d="M3 5h6v3h-6z"/><path fill="#1d1a17" d="M4 6h4v1h-4z"/>
    <path fill="#8b8378" d="M1 14h10v2h-10z"/>
    <path fill="#a99a80" d="M10 9h2v1h-2zM12 5h1v5h-1zM11 4h1v2h-1zM13 9h1v4h-1z"/>`,
  search: `
    <path fill="#a99a80" d="M5 1h5v1h-5zM3 3h1v5h-1zM11 3h1v5h-1zM5 9h5v1h-5zM4 2h1v1h-1zM10 2h1v1h-1zM4 8h1v1h-1z"/>
    <path fill="#c9a56a" d="M10 9h2v2h2v2h1v2h-2v-1h-2v-2h-1z"/>`,
  back: `
    <path fill="#4a3a2a" d="M3 1h10v14h-10z"/><path fill="#2c231b" d="M5 3h6v4h-6z"/>
    <path fill="#a99a80" d="M6 8h1v-1h2v1h1v2h-1v-2h-2v2h-1z"/><path fill="#d9b26a" d="M5 10h6v4h-6z"/><path fill="#2c231b" d="M7 11h2v2h-2z"/>`,
  porch: `<path fill="#6b3b28" d="M4 1h8v14h-8z"/><path fill="#ffd98a" d="M10 8h1v2h-1z"/>`,
};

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
  .mode7-inventory .mode7-tab {
    position: absolute;
    top: calc(50% - 44px);
    width: 56px;
    height: 76px;
    padding: 0;
    background: #2a2018;
    ${bezel()}
    cursor: inherit;
  }
  .mode7-inventory .mode7-tab:first-of-type { right: calc(100% + ${RIM - 2}px); }
  .mode7-inventory .mode7-tab:last-of-type { left: calc(100% + ${RIM - 2}px); }
  .mode7-inventory .mode7-tab svg { width: 40px; height: 40px; opacity: 0.6; }
  .mode7-inventory .mode7-tab:hover svg { opacity: 1; }
  .mode7-inventory .mode7-tab[aria-selected='true'] { background: #6b4a26; }
  .mode7-inventory .mode7-tab[aria-selected='true'] svg { opacity: 1; }
  .mode7-tabs[hidden] { display: none; }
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
  private readonly tabs = document.createElement('div');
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
    this.tabs.className = 'mode7-tabs';
    this.tabs.setAttribute('role', 'tablist');
    this.left.className = this.right.className = 'mode7-focal';
    this.left.append(this.keeper, this.front, this.says);
    this.middle.className = 'mode7-middle';
    const parts = document.createElement('div');
    parts.className = 'mode7-parts';
    parts.append(this.left, this.middle, this.right);
    this.el.append(this.backdrop, parts, this.tabs);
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
    const who = home?.who ?? null;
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
    else if (scene === 'back') this.say(BACK_NOTE);
    else this.say(isShop(place) ? (this.minder?.greeting ?? '') : GREETINGS[place]);
    this.showTabs(scenesAt(place), scene);
    this.painted = this.stood = '';
    if (!arrived) this.paint();
  }

  private get minder(): Keeper | null {
    const { place, keeper = 0 } = this.view ?? {};
    return place && isShop(place) ? (KEEPERS[place][keeper] ?? null) : null;
  }

  /** Have a deal acknowledged. `kept` is whether some of it was handed back. */
  thank(kept: boolean): void {
    this.say([this.minder?.thanks ?? '', ...(kept ? [HANDED_BACK] : [])].join(' '));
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
    const { place, home } = view;
    const who = home?.who ?? null;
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

  private showTabs(scenes: readonly SceneKind[], at: SceneKind): void {
    this.tabs.hidden = scenes.length < 2;
    this.tabs.replaceChildren(
      ...scenes.map((scene) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'mode7-tab';
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(scene === at));
        tab.setAttribute('aria-label', SCENE_NAMES[scene]);
        tab.innerHTML = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges">${ICONS[scene]}</svg>`;
        tab.addEventListener('click', () => {
          if (scene !== at) this.onGo(scene);
        });
        return tab;
      }),
    );
  }
}

/** A picture repeated along the length of whatever it is put in. */
function strip(url: string): HTMLDivElement {
  const div = document.createElement('div');
  div.style.backgroundImage = `url("${url}")`;
  return div;
}
