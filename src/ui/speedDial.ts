import { MODE7_DEFAULTS } from '../mode7Defaults.ts';
import { Dial } from './dial.ts';

/** Speed is in rows a second; a row is `rowSpacing` metres. */
const MPH_PER_SPEED = MODE7_DEFAULTS.terrain.rowSpacing * 2.237;
/** As far as the dial goes: a little past flat out. */
export const DIAL_MPH = 200;

export function mph(speed: number): number {
  return Math.abs(speed) * MPH_PER_SPEED;
}

/** The speedometer, in the corner across from the fuel. */
export class SpeedDial {
  private readonly dial: Dial;

  constructor(parent: HTMLElement) {
    this.dial = new Dial(parent, {
      side: 'left',
      pivot: { x: 26, y: 26 },
      needle: 19,
      swingDeg: 125,
      spring: { pull: 160, drag: 22 },
      marks: ({ text, ticks }) => {
        ticks(20, 21, (i) => (i % 5 === 0 ? 4 : i % 2 === 0 ? 2 : 1));
        text('0', 14, 33);
        text('100', 21, 10);
        text('200', 27, 33);
        text('MPH', 21, 41, '#a99a80');
      },
    });
  }

  update({ speed, hidden }: { speed: number; hidden: boolean }): void {
    this.dial.update(mph(speed) / DIAL_MPH, hidden);
    this.dial.el.setAttribute('aria-label', `Speed: ${Math.round(mph(speed))} mph`);
  }

  destroy(): void {
    this.dial.destroy();
  }
}
