import { ITEMS, ITEM_PX, itemUrl } from '../inventory/items.ts';
import { dollars } from '../inventory/money.ts';
import { DIAL, DIAL_MARGIN, DIAL_SCALE } from './dial.ts';

const STYLE_ID = 'mode7-money-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-money {
      position: absolute;
      display: flex;
      align-items: center;
      gap: 6px;
      pointer-events: none;
      bottom: 14px;
      left: ${DIAL_MARGIN * 2 + DIAL * DIAL_SCALE}px;
      z-index: 29;
      color: #ffe9bf;
      font: 700 18px/1 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      text-shadow: 0 0 2px #000, 0 2px 2px #000;
    }
    .mode7-money[hidden] { display: none; }
    .mode7-money img { image-rendering: pixelated; filter: drop-shadow(0 0 1px #000) drop-shadow(0 2px 2px #0009); }
  `;
  document.head.appendChild(style);
}

/**
 * The rider's money clip and what is in it, beside the speedometer wherever
 * they are.
 */
export class MoneyGauge {
  readonly el = document.createElement('div');
  private readonly clip = new Image();
  private readonly amount = document.createElement('span');
  private shown = '';

  constructor(parent: HTMLElement) {
    ensureStyle();
    const scale = window.devicePixelRatio >= 2 ? 2 : 1;
    this.el.className = 'mode7-money';
    this.clip.width = (ITEMS.cash.w * ITEM_PX) / scale;
    this.clip.height = (ITEMS.cash.h * ITEM_PX) / scale;
    this.clip.alt = '';
    this.el.append(this.clip, this.amount);
    parent.appendChild(this.el);
  }

  /** `after` is what a deal on the table would leave. */
  update({ money, after, hidden }: { money: number; after?: number; hidden: boolean }): void {
    this.el.hidden = hidden;
    const text = dollars(money) + (after === undefined ? '' : ` → ${dollars(after)}`);
    if (text === this.shown) return;
    this.shown = text;
    this.clip.src = itemUrl('cash', money === 0);
    this.amount.textContent = text;
    this.el.setAttribute('aria-label', `Your money: ${text}`);
  }

  destroy(): void {
    this.el.remove();
  }
}
