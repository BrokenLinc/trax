import { UPRIGHT } from '../inventory/inventory.ts';
import { ITEMS, ITEM_PX, itemUrl } from '../inventory/items.ts';
import { LOW_FUEL } from '../player/fuel.ts';
import { contentsPicture } from './contentsPicture.ts';

/** The level is redrawn this many times between full and empty. */
const STEPS = 50;
const STYLE_ID = 'mode7-fuel-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-fuel {
      position: absolute;
      left: 14px;
      bottom: 14px;
      z-index: 2;
      pointer-events: none;
      filter: drop-shadow(0 0 1px #000) drop-shadow(0 2px 2px #0009);
    }
    .mode7-fuel.is-inline { position: relative; left: 0; bottom: 0; margin: 0 0 20px; }
    .mode7-fuel[hidden] { display: none; }
    .mode7-fuel img, .mode7-fuel canvas {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      image-rendering: pixelated;
    }
    .mode7-fuel.is-low { animation: mode7-fuel-low 1s steps(2, jump-none) infinite; }
    .mode7-fuel.is-dry { animation-duration: 0.4s; }
    @keyframes mode7-fuel-low {
      to { filter: drop-shadow(0 0 1px #ff5a3c) drop-shadow(0 0 5px #ff5a3c); }
    }
    @media (prefers-reduced-motion: reduce) {
      .mode7-fuel.is-low { animation: none; filter: drop-shadow(0 0 3px #ff5a3c); }
    }
  `;
  document.head.appendChild(style);
}

/** The bike's tank, in the corner while riding or `inline` in a window, with its level showing as it does in the inventory. */
export class FuelGauge {
  private readonly el = document.createElement('div');
  private shown = -1;

  constructor(parent: HTMLElement, inline = false) {
    ensureStyle();
    this.el.className = 'mode7-fuel';
    this.el.classList.toggle('is-inline', inline);
    this.el.setAttribute('role', 'img');
    // Two sprite pixels to a CSS pixel on sharp screens, one to one on others.
    const scale = window.devicePixelRatio >= 2 ? 2 : 1;
    this.el.style.width = `${(ITEMS.gasTank.w * ITEM_PX) / scale}px`;
    this.el.style.height = `${(ITEMS.gasTank.h * ITEM_PX) / scale}px`;
    parent.appendChild(this.el);
  }

  update({ level, hidden }: { level: number; hidden: boolean }): void {
    this.el.hidden = hidden;
    // Any drop left shows as one, so only a dry tank looks dry.
    const step = level > 0 ? Math.max(1, Math.round(level * STEPS)) : 0;
    if (step === this.shown) return;
    this.shown = step;
    const { capacityMl = 0 } = ITEMS.gasTank;
    const tank = new Image();
    tank.src = itemUrl('gasTank');
    tank.alt = '';
    const ml = Math.round((step / STEPS) * capacityMl);
    this.el.replaceChildren(
      tank,
      contentsPicture('gasTank', UPRIGHT, { fill: step ? { gasoline: ml } : null }),
    );
    this.el.classList.toggle('is-low', level < LOW_FUEL);
    this.el.classList.toggle('is-dry', step === 0);
    this.el.setAttribute('aria-label', `Fuel: ${Math.round(level * 100)}%`);
  }

  destroy(): void {
    this.el.remove();
  }
}
