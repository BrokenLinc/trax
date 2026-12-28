import { bezel } from './frame.ts';

/** Letting go here empties a container, or throws the item away. */
export type GroundUse = 'empty' | 'discard';

const LABELS: Readonly<Record<GroundUse, string>> = {
  empty: 'Pour out on the ground',
  discard: 'Throw away',
};

/** On a 16 by 16 grid, one path a colour. */
const ICONS: Readonly<Record<GroundUse, string>> = {
  empty: `
    <path fill="#8a6a3f" d="M2 1h5v1h1v1h1v1h1v3h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-2h1z"/>
    <path fill="#c9a56a" d="M3 2h3v1h1v1h1v2h-1v-1h-1v-1h-1v-1h-2z"/>
    <path fill="#6cb4dc" d="M10 6h1v2h1v3h-1v-2h-1zM5 13h9v1h-9zM3 14h12v1h-12z"/>
    <path fill="#b9e2f5" d="M11 11h1v1h-1zM7 13h4v1h-4z"/>`,
  discard: `
    <path fill="#8a6a3f" d="M6 1h4v1h3v2h-10v-2h3z"/>
    <path fill="#c9a56a" d="M4 5h8v10h-8z"/>
    <path fill="#5b4326" d="M5 6h1v8h-1zM7 6h2v8h-2zM10 6h1v8h-1z"/>`,
};

export const GROUND_STYLE = `
  .mode7-ground {
    position: absolute;
    left: 50%;
    bottom: calc(var(--inventory-h, 0px) + 8px);
    translate: -50% 0;
    z-index: 99999;
    display: none;
    gap: 8px;
    pointer-events: none;
  }
  .mode7-ground.is-on { display: flex; }
  /* At a stop the middle is taken, so they go in the corner. */
  .has-scene > .mode7-ground { left: 14px; top: 14px; bottom: auto; flex-direction: column; translate: none; }
  .mode7-ground > div {
    display: grid;
    place-items: center;
    width: 84px;
    height: 84px;
    background: #1f1812e6;
    ${bezel()}
  }
  .mode7-ground > div[hidden] { display: none; }
  .mode7-ground > div.is-over { background-color: #55391f; }
  .mode7-ground svg { width: 64px; height: 64px; }
  .mode7-ground .is-over svg { transform: scale(1.12); }
`;

/** Two places clear of the bags, there only while something is in hand. */
export class GroundTargets {
  readonly el = document.createElement('div');
  private readonly spots: ReadonlyArray<readonly [GroundUse, HTMLElement]>;

  constructor() {
    this.el.className = 'mode7-ground';
    this.spots = (['empty', 'discard'] as const).map((use) => {
      const spot = document.createElement('div');
      spot.dataset['ground'] = use;
      spot.setAttribute('role', 'img');
      spot.setAttribute('aria-label', LABELS[use]);
      spot.innerHTML = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges">${ICONS[use]}</svg>`;
      this.el.appendChild(spot);
      return [use, spot] as const;
    });
  }

  /** Offer only what can be done with what is in hand. */
  show(can: Readonly<Record<GroundUse, boolean>>): void {
    this.el.classList.add('is-on');
    for (const [use, spot] of this.spots) spot.hidden = !can[use];
  }

  hide(): void {
    this.el.classList.remove('is-on');
    for (const [, spot] of this.spots) spot.classList.remove('is-over');
  }

  /** Which one is under the pointer, lighting it up. */
  under(x: number, y: number): GroundUse | null {
    let found: GroundUse | null = null;
    for (const [use, spot] of this.spots) {
      const r = spot.getBoundingClientRect();
      const over = r.width > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom;
      spot.classList.toggle('is-over', over);
      if (over) found = use;
    }
    return found;
  }
}
