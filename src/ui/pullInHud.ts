import type { ActionPrompt } from '../player/actionInput.ts';
import type { PullInCueParams } from '../player/pullIn.ts';

export interface PullInHudModel {
  /** The bars go once the bike has stopped, and the place takes over the screen. */
  state: 'riding' | 'pulling-in' | 'parked';
  /** 0 at the press, 1 when the bike stands still. */
  progress: number;
  /** The button that hands the bike back. */
  cancel: ActionPrompt;
}

const STYLE_ID = 'mode7-pull-in-style';
const RING_R = 25;
const RING_LENGTH = 2 * Math.PI * RING_R;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // Bars glide in, but snap away: getting the bike back should feel immediate.
  style.textContent = `
    .mode7-bar {
      position: absolute;
      left: 0;
      right: 0;
      z-index: 3;
      height: max(72px, 10%);
      background: #000;
      pointer-events: none;
      transition: transform 0.12s ease-in;
    }
    .mode7-bar.is-top { top: 0; transform: translateY(-101%); }
    .mode7-bar.is-bottom { bottom: 0; transform: translateY(101%); }
    .mode7-bar.is-on { transform: none; transition: transform 0.45s ease-out; }
    .mode7-cancel {
      position: absolute;
      left: 50%;
      bottom: max(36px, 5%);
      z-index: 6;
      display: flex;
      align-items: center;
      gap: 10px;
      transform: translate(-50%, 50%);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.12s;
      color: #fff3d6;
      font: 700 15px ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      text-shadow: 0 0 3px #14100c, 0 1px 2px #14100c;
      white-space: nowrap;
    }
    .mode7-cancel.is-on { opacity: 1; transition: opacity 0.3s 0.15s; }
    .mode7-cancel div {
      position: relative;
      display: grid;
      place-items: center;
      width: 56px;
      height: 56px;
    }
    .mode7-cancel svg {
      position: absolute;
      inset: 0;
      transform: rotate(-90deg);
      fill: none;
      stroke-width: 4;
    }
    .mode7-cancel svg.is-off { display: none; }
    .mode7-cancel kbd {
      box-sizing: border-box;
      min-width: 30px;
      height: 30px;
      border: 2px solid #14100c;
      border-radius: 6px;
      background: #ffd98a;
      color: #14100c;
      font: inherit;
      line-height: 26px;
      text-align: center;
      text-shadow: none;
    }
    .mode7-cancel kbd.is-pad { border-radius: 50%; }
  `;
  document.head.appendChild(style);
}

/** Says the bike is riding itself, and how to take it back: bars and a cancel button. */
export class PullInHud {
  private readonly bars: HTMLElement[];
  private readonly cancel: HTMLElement;
  private readonly cap: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly ring: SVGCircleElement;

  constructor(
    parent: HTMLElement,
    private readonly params: PullInCueParams,
  ) {
    ensureStyle();
    this.bars = ['is-top', 'is-bottom'].map((edge) => {
      const bar = document.createElement('div');
      bar.className = `mode7-bar ${edge}`;
      return bar;
    });
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 56 56');
    const circle = (stroke: string): SVGCircleElement => {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', '28');
      c.setAttribute('cy', '28');
      c.setAttribute('r', String(RING_R));
      c.setAttribute('stroke', stroke);
      return c;
    };
    this.ring = circle('#ffd98a');
    this.ring.setAttribute('stroke-dasharray', String(RING_LENGTH));
    this.svg.append(circle('rgba(255, 243, 214, 0.25)'), this.ring);
    this.cap = document.createElement('kbd');
    const button = document.createElement('div');
    button.append(this.svg, this.cap);
    this.cancel = document.createElement('div');
    this.cancel.className = 'mode7-cancel';
    this.cancel.append(button, 'Keep riding');
    parent.append(...this.bars, this.cancel);
  }

  update(model: PullInHudModel): void {
    const barsOn = this.params.letterbox && model.state === 'pulling-in';
    for (const bar of this.bars) bar.classList.toggle('is-on', barsOn);
    const promptOn = this.params.cancelPrompt && model.state === 'pulling-in';
    this.cancel.classList.toggle('is-on', promptOn);
    // Left as it was while it fades, so the last frame doesn't jump.
    if (!promptOn) return;
    this.svg.classList.toggle('is-off', !this.params.progressRing);
    this.ring.style.strokeDashoffset = String(RING_LENGTH * (1 - model.progress));
    if (this.cap.textContent !== model.cancel.label) this.cap.textContent = model.cancel.label;
    this.cap.classList.toggle('is-pad', model.cancel.shape === 'pad');
  }

  destroy(): void {
    for (const bar of this.bars) bar.remove();
    this.cancel.remove();
  }
}
