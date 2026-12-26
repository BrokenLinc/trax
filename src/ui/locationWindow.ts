import type { PoiKind, PointOfInterest } from '../world/pointsOfInterest.ts';

/**
 * What a kind of place says on arrival. All placeholders for now: this is
 * where trade, a minigame or a puzzle plugs in, one per kind.
 */
const CONTENT: Record<PoiKind, string> = {
  shack:
    'The door is shut and nobody answers. Placeholder: a puzzle or something hidden could go here.',
  diner:
    'Coffee on the burner, a jukebox in the corner, one stool free. Placeholder: food, rumours and small jobs could go here.',
  bait: 'Live worms, block ice, and a wall of old lures. Placeholder: fishing gear and a fishing minigame could go here.',
  produce:
    'Crates of whatever came up this week, and ferns in coffee cans. Placeholder: buying and trading food and plants could go here.',
  garage:
    'A radio plays under somebody’s truck. Placeholder: fuel, repairs and bike parts could go here.',
  junk: 'Everything is for sale and nothing has a price on it. Placeholder: bartering with what is in your bags could go here.',
};

const STYLE_ID = 'mode7-location-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-location {
      position: absolute;
      inset: 0;
      z-index: 20;
      display: none;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      /* Leaves the inventory in view beside it, or below it in a narrow window. */
      padding: 0 var(--inventory-w, 0px) var(--inventory-h, 0px) 0;
      background: rgba(12, 10, 8, 0.35);
      font-family: ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
    }
    .mode7-location.is-open {
      display: flex;
    }
    .mode7-location section {
      box-sizing: border-box;
      width: min(440px, calc(100% - 32px));
      padding: 24px;
      border: 2px solid #8a6a3f;
      background: #1f1812;
      box-shadow: 0 0 0 4px #14100c;
      color: #f3e6cb;
    }
    .mode7-location h2 {
      margin: 0 0 12px;
      font-size: 20px;
      color: #ffd98a;
    }
    .mode7-location p {
      margin: 0 0 20px;
      font-size: 14px;
      line-height: 1.5;
    }
    .mode7-location button {
      padding: 10px 16px;
      border: 2px solid #8a6a3f;
      background: #3a2a1a;
      color: #ffe9bf;
      font: 700 14px/1 inherit;
      font-family: inherit;
      cursor: pointer;
    }
    .mode7-location button:hover,
    .mode7-location button:focus-visible {
      background: #55391f;
      outline: 2px solid #ffd98a;
      outline-offset: 2px;
    }
  `;
  document.head.appendChild(style);
}

/** The window that opens when the bike has stopped at a place. */
export class LocationWindow {
  private readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly leave: HTMLButtonElement;

  constructor(parent: HTMLElement, onLeave: () => void) {
    ensureStyle();
    this.el = document.createElement('div');
    this.el.className = 'mode7-location';
    const panel = document.createElement('section');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    this.title = document.createElement('h2');
    this.title.id = 'mode7-location-title';
    panel.setAttribute('aria-labelledby', this.title.id);
    this.body = document.createElement('p');
    this.leave = document.createElement('button');
    this.leave.type = 'button';
    this.leave.textContent = 'Ride on';
    this.leave.addEventListener('click', onLeave);
    panel.append(this.title, this.body, this.leave);
    this.el.appendChild(panel);
    parent.appendChild(this.el);
  }

  open(poi: PointOfInterest): void {
    this.title.textContent = poi.name;
    this.body.textContent = CONTENT[poi.kind];
    this.el.classList.add('is-open');
    this.leave.focus();
  }

  close(): void {
    this.el.classList.remove('is-open');
    this.leave.blur();
  }

  destroy(): void {
    this.el.remove();
  }
}
