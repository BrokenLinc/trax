/** The dial's own pixels, and how many CSS pixels each is. */
export const DIAL = 52;
export const DIAL_SCALE = 2;
/** CSS pixels a dial keeps from the window's edges. */
export const DIAL_MARGIN = 14;
/** Smaller moves than this are not worth drawing again, degrees. */
const FINE_DEG = 0.5;

const STYLE_ID = 'mode7-dial-style';

/** Clear along the bottom of the screen for the dials, and what lies between them. */
export const DIAL_STRIP = DIAL * DIAL_SCALE + DIAL_MARGIN + 6;

/** Where both kinds of round instrument sit, bags open or not. */
export const DIAL_PLACE = `
  bottom: ${DIAL_MARGIN}px;
  width: ${DIAL * DIAL_SCALE}px;
  height: ${DIAL * DIAL_SCALE}px;`;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .mode7-dial {
      position: absolute;
      ${DIAL_PLACE}
      /* Under the bags, so a window dragged over them covers them. */
      z-index: 29;
      pointer-events: none;
      filter: drop-shadow(0 2px 2px #0009);
    }
    .mode7-dial.is-left { left: ${DIAL_MARGIN}px; }
    .mode7-dial.is-right { right: calc(var(--dev-panel-w, 0px) + ${DIAL_MARGIN}px); }
    .mode7-dial[hidden] { display: none; }
    .mode7-dial canvas { width: 100%; height: 100%; image-rendering: pixelated; }
  `;
  document.head.appendChild(style);
}

const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  M: ['101', '111', '111', '101', '101'],
  P: ['111', '101', '111', '100', '100'],
  H: ['101', '101', '111', '101', '101'],
};
export const CREAM = '#efe2c0';

export interface DialFace {
  side: 'left' | 'right';
  pivot: { x: number; y: number };
  /** How long the needle is, and how far it swings either side of upright. */
  needle: number;
  swingDeg: number;
  /** How hard the needle is pulled to its place, and how much holds it back. */
  spring: { pull: number; drag: number };
  /** Everything that never moves, over the bare face. */
  marks: (ink: DialInk) => void;
}

/** Draws on a face, round its pivot. */
export interface DialInk {
  dot: (deg: number, radius: number, color: string) => void;
  text: (text: string, left: number, top: number, color?: string) => void;
  /** Ticks from the lowest reading to the highest. */
  ticks: (count: number, radius: number, long: (i: number) => number) => void;
}

/** How far a needle leans for a share of its range, degrees from upright. */
export function needleDeg(share: number, swingDeg: number): number {
  return (Math.min(1, Math.max(0, share)) * 2 - 1) * swingDeg;
}

/** A chrome ring lit from the top left. `inside` colours what is in it. */
export function paintRing(
  ctx: CanvasRenderingContext2D,
  inside: (x: number, y: number, r: number) => string | null,
): void {
  const middle = DIAL / 2;
  for (let y = 0; y < DIAL; y++) {
    for (let x = 0; x < DIAL; x++) {
      const [dx, dy] = [x + 0.5 - middle, y + 0.5 - middle];
      const r = Math.hypot(dx, dy);
      if (r > middle) continue;
      const lit = -(dx + dy) / (r * Math.SQRT2 || 1);
      let color: string | null;
      if (r > middle - 1) color = '#0c0a08';
      else if (r > middle - 3) color = lit > 0.55 ? '#f4ead2' : lit > -0.2 ? '#a99a80' : '#574b3c';
      else if (r > middle - 4) color = lit > 0.2 ? '#574b3c' : '#c9b896';
      else color = inside(x, y, r);
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

/** A round instrument with a needle, in a corner of the screen. */
export class Dial {
  readonly el = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly back = document.createElement('canvas');
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private needle: { deg: number; speed: number } | null = null;
  private drawn = Infinity;
  private last = 0;

  constructor(
    parent: HTMLElement,
    private readonly face: DialFace,
  ) {
    ensureStyle();
    this.el.className = `mode7-dial is-${face.side}`;
    this.el.setAttribute('role', 'img');
    for (const canvas of [this.canvas, this.back]) [canvas.width, canvas.height] = [DIAL, DIAL];
    const ctx = this.back.getContext('2d');
    if (ctx) {
      paintRing(ctx, (_x, y, r) => (r > 20 && y < DIAL / 2 ? '#1d1a17' : '#161311'));
      face.marks(this.ink(ctx));
    }
    this.el.append(this.canvas);
    parent.appendChild(this.el);
  }

  /** Call every frame. `share` is how far up its range the needle should be. */
  update(share: number, hidden: boolean): void {
    this.el.hidden = hidden;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (hidden) return;
    const goal = needleDeg(share, this.face.swingDeg);
    if (!this.needle || this.calm.matches) this.needle = { deg: goal, speed: 0 };
    const { needle } = this;
    const { pull, drag } = this.face.spring;
    needle.speed += ((goal - needle.deg) * pull - needle.speed * drag) * dt;
    needle.deg += needle.speed * dt;
    if (Math.abs(needle.deg - this.drawn) < FINE_DEG) return;
    this.drawn = needle.deg;
    this.draw(needle.deg);
  }

  destroy(): void {
    this.el.remove();
  }

  private round(deg: number, radius: number): [x: number, y: number] {
    const a = (deg * Math.PI) / 180;
    const { x, y } = this.face.pivot;
    return [x + Math.sin(a) * radius, y - Math.cos(a) * radius];
  }

  private ink(ctx: CanvasRenderingContext2D): DialInk {
    const dot = (deg: number, radius: number, color: string): void => {
      const [x, y] = this.round(deg, radius);
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
    };
    return {
      dot,
      text: (text, left, top, color = CREAM) => {
        ctx.fillStyle = color;
        [...text].forEach((char, i) =>
          GLYPHS[char]?.forEach((row, y) =>
            [...row].forEach((on, x) => {
              if (on === '1') ctx.fillRect(left + i * 4 + x, top + y, 1, 1);
            }),
          ),
        );
      },
      ticks: (count, radius, long) => {
        for (let i = 0; i <= count; i++) {
          for (let k = 0; k < long(i); k++) {
            dot(needleDeg(i / count, this.face.swingDeg), radius - k, CREAM);
          }
        }
      },
    };
  }

  private draw(deg: number): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const { pivot, needle } = this.face;
    ctx.clearRect(0, 0, DIAL, DIAL);
    ctx.drawImage(this.back, 0, 0);
    for (let r = -4; r <= needle; r += 0.5) {
      const [x, y] = this.round(deg, r);
      ctx.fillStyle = r > needle - 4 ? '#ffd0a0' : '#ff7a35';
      const wide = r < 9 ? 2 : 1;
      ctx.fillRect(Math.floor(x - (wide - 1) / 2), Math.floor(y), wide, 1);
    }
    ctx.fillStyle = '#0c0a08';
    ctx.fillRect(pivot.x - 3, pivot.y - 2, 6, 4);
    ctx.fillRect(pivot.x - 2, pivot.y - 3, 4, 6);
    ctx.fillStyle = '#a99a80';
    ctx.fillRect(pivot.x - 2, pivot.y - 2, 3, 3);
    ctx.fillStyle = '#f4ead2';
    ctx.fillRect(pivot.x - 2, pivot.y - 2, 1, 1);
  }
}
