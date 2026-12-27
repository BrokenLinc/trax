import type { PoiKind, PointOfInterest } from '../world/pointsOfInterest.ts';
import { bezel } from './frame.ts';
import { FuelGauge } from './fuelGauge.ts';

/** What a kind of place says on arrival. A minigame or a puzzle could plug in here too. */
const CONTENT: Record<PoiKind, string> = {
  shack:
    'The door is shut and nobody answers. Placeholder: a puzzle or something hidden could go here.',
  ruin: 'Boarded up and long empty. Whoever left did not take everything.',
  diner:
    'Coffee on the burner, a jukebox in the corner, one stool free. They buy produce and canned food.',
  bait: 'Live worms, block ice, and a wall of old lures. They trade in fish and tackle.',
  produce:
    'Crates of whatever came up this week, and ferns in coffee cans. They buy as well as sell.',
  garage:
    'A radio plays under somebody’s truck. The pumps out front still run. Tools, parts and saddlebags on the wall.',
  junk: 'Everything is for sale, and they will take nearly anything off your hands.',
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
      /* Leaves the inventory in view below it. */
      padding: 0 0 var(--inventory-h, 0px);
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
      background: #1f1812;
      ${bezel(8)}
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
    .mode7-location section > div:last-child { display: flex; gap: 12px; }
    .mode7-location button:disabled { border-color: #4a3a26; background: none; color: #8d7753; cursor: default; }
    .mode7-location button[hidden] { display: none; }
    .mode7-location button {
      padding: 10px 16px;
      border: 2px solid #8a6a3f;
      background: #3a2a1a;
      color: #ffe9bf;
      font: 700 14px/1 inherit;
      font-family: inherit;
      cursor: pointer;
    }
    .mode7-location button:hover:not(:disabled),
    .mode7-location button:focus-visible {
      background: #55391f;
      outline: 2px solid #ffd98a;
      outline-offset: 2px;
    }
  `;
  document.head.appendChild(style);
}

/** What can be done at a place, besides riding on. */
export interface PlaceOffer {
  /** There may be things to find here. */
  search: boolean;
  /** Somebody here buys and sells. */
  trade: boolean;
  /** There is a pump that works. */
  pump: boolean;
}

/** The window that opens when the bike has stopped at a place. */
export class LocationWindow {
  private readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly leave: HTMLButtonElement;
  private readonly search: HTMLButtonElement;
  private readonly trade: HTMLButtonElement;
  private readonly pump: HTMLButtonElement;
  private readonly tank: FuelGauge;
  private pumps = false;

  constructor(
    parent: HTMLElement,
    on: { leave: () => void; search: () => void; trade: () => void; pump: () => void },
  ) {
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
    this.leave.addEventListener('click', on.leave);
    this.search = document.createElement('button');
    this.search.type = 'button';
    this.search.textContent = 'Look around';
    this.search.addEventListener('click', on.search);
    this.trade = document.createElement('button');
    this.trade.type = 'button';
    this.trade.textContent = 'Trade';
    this.trade.addEventListener('click', on.trade);
    this.pump = document.createElement('button');
    this.pump.type = 'button';
    this.pump.addEventListener('click', on.pump);
    const buttons = document.createElement('div');
    buttons.append(this.search, this.trade, this.pump, this.leave);
    panel.append(this.title, this.body);
    this.tank = new FuelGauge(panel, true);
    panel.append(buttons);
    this.el.appendChild(panel);
    parent.appendChild(this.el);
  }

  open(poi: PointOfInterest, offer: PlaceOffer): void {
    this.title.textContent = poi.name;
    this.body.textContent = CONTENT[poi.kind];
    this.el.classList.add('is-open');
    this.search.hidden = !offer.search;
    this.trade.hidden = !offer.trade;
    this.pump.hidden = !offer.pump;
    this.pumps = offer.pump;
    [this.search, this.trade, this.pump, this.leave].find((b) => !b.hidden)?.focus();
  }

  /** Show the tank as it stands, and what the pump is doing. */
  showTank(level: number, pumping: boolean): void {
    this.tank.update({ level, hidden: !this.pumps });
    if (!this.pumps) return;
    const full = level >= 1;
    // A disabled button drops the focus, so pass it on.
    if (full && document.activeElement === this.pump) this.leave.focus();
    this.pump.disabled = full;
    const label = full ? 'Tank is full' : pumping ? 'Stop the pump' : 'Fill the tank';
    if (this.pump.textContent !== label) this.pump.textContent = label;
  }

  close(): void {
    this.el.classList.remove('is-open');
    this.leave.blur();
    this.search.blur();
    this.trade.blur();
    this.pump.blur();
  }

  destroy(): void {
    this.el.remove();
  }
}
