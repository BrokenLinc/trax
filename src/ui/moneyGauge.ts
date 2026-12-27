import { ITEMS, ITEM_PX, itemUrl } from '../inventory/items.ts';

const STYLE_ID = 'mode7-money-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-money {
      position: absolute;
      bottom: 14px;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 6px;
      color: #ffe9bf;
      font: 700 18px/1 ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      text-shadow: 0 0 2px #000, 0 2px 2px #000;
      pointer-events: none;
    }
    .mode7-money[hidden] { display: none; }
    .mode7-money img { image-rendering: pixelated; filter: drop-shadow(0 0 1px #000) drop-shadow(0 2px 2px #0009); }
  `;
  document.head.appendChild(style);
}

export const dollars = (amount: number): string => `$${amount.toLocaleString('en-US')}`;

/** The rider's money clip and what is in it, beside the tank while riding. */
export class MoneyGauge {
  private readonly el = document.createElement('div');
  private readonly clip = new Image();
  private readonly amount = document.createElement('span');
  private shown = -1;

  constructor(parent: HTMLElement) {
    ensureStyle();
    // The same size on screen as the tank's own picture, just past the end of it.
    const scale = window.devicePixelRatio >= 2 ? 2 : 1;
    this.el.className = 'mode7-money';
    this.el.style.left = `${14 + (ITEMS.gasTank.w * ITEM_PX) / scale + 14}px`;
    this.clip.width = (ITEMS.cash.w * ITEM_PX) / scale;
    this.clip.height = (ITEMS.cash.h * ITEM_PX) / scale;
    this.clip.alt = '';
    this.el.append(this.clip, this.amount);
    parent.appendChild(this.el);
  }

  update({ money, hidden }: { money: number; hidden: boolean }): void {
    this.el.hidden = hidden;
    if (money === this.shown) return;
    this.shown = money;
    this.clip.src = itemUrl('cash', money === 0);
    this.amount.textContent = dollars(money);
    this.el.setAttribute('aria-label', `Money: ${dollars(money)}`);
  }

  destroy(): void {
    this.el.remove();
  }
}
