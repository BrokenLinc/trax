import { LOW_FUEL } from '../player/fuel.ts';
import { DIAL_SCALE, Dial, needleDeg } from './dial.ts';

const PIVOT = { x: 26, y: 32 };
const SWING_DEG = 58;

const STYLE_ID = 'mode7-fuel-dial-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  const ring = `0 0 0 ${DIAL_SCALE}px #0c0a08`;
  style.textContent = `
    .mode7-dial i {
      position: absolute;
      left: ${(PIVOT.x - 2) * DIAL_SCALE}px;
      top: ${(PIVOT.y + 7) * DIAL_SCALE}px;
      width: ${4 * DIAL_SCALE}px;
      height: ${4 * DIAL_SCALE}px;
      background: #4a1f12;
      box-shadow: ${ring};
    }
    .mode7-dial.is-low i { background: #ff8a2a; box-shadow: ${ring}, 0 0 14px 4px #ff7a1e; }
    .mode7-dial.is-dry i { animation: mode7-dial-dry 0.8s steps(2, jump-none) infinite; }
    @keyframes mode7-dial-dry { to { background: #4a1f12; box-shadow: ${ring}; } }
    @media (prefers-reduced-motion: reduce) { .mode7-dial.is-dry i { animation: none; } }
  `;
  document.head.appendChild(style);
}

/** The fuel gauge on the handlebars, with a lamp for when it runs low. */
export class FuelDial {
  private readonly dial: Dial;

  constructor(parent: HTMLElement) {
    ensureStyle();
    this.dial = new Dial(parent, {
      side: 'right',
      pivot: PIVOT,
      needle: 20,
      swingDeg: SWING_DEG,
      // A float in a tank is slow to settle, and overshoots a little.
      spring: { pull: 60, drag: 9 },
      marks: ({ dot, text, ticks }) => {
        // The red stretch is exactly where the lamp comes on.
        for (let deg = -SWING_DEG; deg <= needleDeg(LOW_FUEL, SWING_DEG); deg += 1) {
          for (const radius of [23, 24]) dot(deg, radius, '#c8402a');
        }
        ticks(8, 22, (i) => (i % 4 === 0 ? 5 : i % 2 === 0 ? 3 : 1));
        text('E', 8, 29);
        text('F', 41, 29);
      },
    });
    this.dial.el.append(document.createElement('i'));
  }

  update({ level, hidden }: { level: number; hidden: boolean }): void {
    this.dial.update(level, hidden);
    const { el } = this.dial;
    el.classList.toggle('is-low', level < LOW_FUEL);
    el.classList.toggle('is-dry', level <= 0);
    el.setAttribute('aria-label', `Fuel: ${Math.round(level * 100)}%`);
  }

  destroy(): void {
    this.dial.destroy();
  }
}
