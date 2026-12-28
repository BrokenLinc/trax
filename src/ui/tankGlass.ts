import type { InventoryItem } from '../inventory/inventory.ts';
import { ITEMS } from '../inventory/items.ts';
import { SUBSTANCES, volume } from '../inventory/substances.ts';
import { DIAL, DIAL_MARGIN, DIAL_PLACE, paintRing } from './dial.ts';

/** Which way its filler neck leans from upright, and where on the dial that puts its mouth. */
const NECK_RAD = -0.68;
export const NECK = [0.5 + Math.sin(NECK_RAD) * 0.46, 0.5 - Math.cos(NECK_RAD) * 0.46] as const;
/** How far in the glass starts, in the dial's pixels. */
const GLASS_R = DIAL / 2 - 4;
/** The least that shows, so the last drops in a tank can still be seen. */
const LEAST = 0.03;
/** The surface as a weight on a spring: how it tips, and how soon it lies flat. */
const SLOSH = { pull: 55, drag: 1.7, most: 5 };
/** Opening the bags rocks the bike a little; pouring stirs it. */
const NUDGE = 26;
const STIR = 40;

export const TANK_GLASS_STYLE = `
  .mode7-inventory .mode7-glass {
    position: fixed;
    right: calc(var(--dev-panel-w, 0px) + ${DIAL_MARGIN}px);
    ${DIAL_PLACE}
    z-index: 1;
    border-radius: 50%;
    filter: drop-shadow(0 2px 2px #0009);
  }
  .mode7-inventory .mode7-glass canvas { width: 100%; height: 100%; }
`;

/** How far down a round glass its liquid starts, 0 at the top to 1, for the share of it that is full. */
export function surfaceDepth(share: number): number {
  const full = Math.min(1, Math.max(0, share));
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const depth = (low + high) / 2;
    // The part of a circle under a level line.
    const c = 2 * depth - 1;
    const under = (Math.acos(c) - c * Math.sqrt(1 - c * c)) / Math.PI;
    if (under > full) low = depth;
    else high = depth;
  }
  return (low + high) / 2;
}

const css = (r: number, g: number, b: number): string =>
  `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;

/**
 * The fuel gauge with the bags open: the same dial, seen into. As much of the
 * glass is wet as the tank is full, so it can be read, poured into and pumped.
 */
export class TankGlass {
  readonly el = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private level = 0;
  /** What pouring in what is in hand would make it. */
  private after = 0;
  private tilt = 0;
  private swing = 0;
  private frame = 0;
  private last = 0;

  constructor() {
    this.el.className = 'mode7-item mode7-glass is-fixed';
    this.el.dataset['slot'] = 'tank';
    this.el.setAttribute('role', 'img');
    [this.canvas.width, this.canvas.height] = [DIAL, DIAL];
    this.el.append(this.canvas);
  }

  /** Show the tank as it is, or as it is about to be. */
  show(tank: InventoryItem, after = tank): void {
    const { capacityMl = 1 } = ITEMS[tank.kind];
    const level = volume(tank.fill) / capacityMl;
    if (level > this.level && this.frame) this.swing += STIR * (Math.random() - 0.5);
    this.level = level;
    this.after = volume(after.fill) / capacityMl;
    this.el.dataset['item'] = String(tank.id);
    if (!this.frame) this.draw();
  }

  start(): void {
    if (this.frame) return;
    this.swing = NUDGE;
    this.last = performance.now();
    const step = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0, now - this.last) / 1000);
      this.last = now;
      this.swing += (-this.tilt * SLOSH.pull - this.swing * SLOSH.drag) * dt;
      this.tilt = Math.max(-SLOSH.most, Math.min(SLOSH.most, this.tilt + this.swing * dt));
      if (this.calm.matches) [this.tilt, this.swing] = [0, 0];
      this.draw();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private draw(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, DIAL, DIAL);
    const middle = DIAL / 2;
    const top = (share: number): number =>
      share <= 0 ? Infinity : middle - GLASS_R + surfaceDepth(Math.max(LEAST, share)) * GLASS_R * 2;
    const [sure, likely] = [
      top(Math.min(this.level, this.after)),
      top(Math.max(this.level, this.after)),
    ];
    const [r, g, b] = SUBSTANCES.gasoline.color;
    paintRing(ctx, (x, y, out) => {
      const lean = ((x + 0.5 - middle) / GLASS_R) * this.tilt;
      const deep = y + 0.5 - sure - lean;
      const shine = x + y < 30 && x + y > 25 && out > 13 ? 45 : 0;
      if (deep < 0) {
        const coming = y + 0.5 - likely - lean >= 0 && ((x >> 1) + (y >> 1)) % 2 === 0;
        return coming ? css(r, g, b) : css(18 + shine, 15 + shine, 12 + shine);
      }
      if (deep < 1.6) {
        // Gasoline shows every colour where it meets the air.
        const hue = x * 0.5 + this.tilt;
        const rainbow = [0, 2.1, 4.2].map((turn) => 70 * Math.sin(hue + turn) + 30);
        return css(r + (rainbow[0] ?? 0), g + (rainbow[1] ?? 0), b + (rainbow[2] ?? 0));
      }
      const shade = 1 - Math.min(0.35, deep * 0.012) - (out > GLASS_R - 2 ? 0.2 : 0);
      return css(r * shade + shine, g * shade + shine, b * shade + shine);
    });
    // The filler neck, leaning in from the edge of the window so there is room for a nozzle.
    const [ax, ay] = [Math.sin(NECK_RAD), -Math.cos(NECK_RAD)];
    for (let y = 0; y < middle; y++) {
      for (let x = 0; x < middle; x++) {
        const [dx, dy] = [x + 0.5 - middle, y + 0.5 - middle];
        const up = dx * ax + dy * ay - (middle - 6);
        const across = Math.abs(dx * ay - dy * ax);
        if (up < 0 || up > 7 || across > 6) continue;
        ctx.fillStyle =
          across > 5 || up > 6
            ? '#0c0a08'
            : up > 4 && across < 3
              ? '#1d1a17'
              : up > 4
                ? '#f4ead2'
                : '#a99a80';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}
