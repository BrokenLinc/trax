export interface Spot {
  x: number;
  y: number;
}

/** Where an end of the hose is held, and which way it leaves there. */
export interface HoseEnd extends Spot {
  /** One long. */
  toward: Spot;
}

interface Bead extends Spot {
  /** Where it was a step ago, which is all the speed it has. */
  px: number;
  py: number;
}

const BEADS = 28;
const STEP_SEC = 1 / 120;
/** However long a frame took, catch up by no more than this. */
const MOST_STEPS = 6;
const PASSES = 14;
/** CSS pixels a second, each second. */
const GRAVITY = 2400;
/** Speed kept from one step to the next. */
const KEPT = 0.985;
/** Beads two apart stay at least this share of straight, so the rubber never folds. */
const STIFF = 0.93;

/**
 * A hanging hose, as beads on a string: each falls, then is pulled back until
 * all are the right distance apart and both ends are where they are held.
 */
export class Hose {
  private readonly beads: Bead[] = [];
  private late = 0;

  get points(): readonly Spot[] {
    return this.beads;
  }

  /** Hang it afresh, with no swing left from before. */
  reset(from: HoseEnd, to: HoseEnd, length: number): void {
    this.beads.length = 0;
    for (let i = 0; i < BEADS; i++) {
      const t = i / (BEADS - 1);
      const sag = Math.sin(Math.PI * t) * length * 0.35;
      const [x, y] = [from.x + (to.x - from.x) * t + sag * 0.3, from.y + (to.y - from.y) * t + sag];
      this.beads.push({ x, y, px: x, py: y });
    }
    for (let i = 0; i < 240; i++) this.fall(from, to, length);
    for (const b of this.beads) [b.px, b.py] = [b.x, b.y];
  }

  step(dt: number, from: HoseEnd, to: HoseEnd, length: number): void {
    if (this.beads.length === 0) this.reset(from, to, length);
    this.late = Math.min(this.late + dt, STEP_SEC * MOST_STEPS);
    for (; this.late >= STEP_SEC; this.late -= STEP_SEC) this.fall(from, to, length);
    this.hold(from, to, length / (BEADS - 1));
  }

  private fall(from: HoseEnd, to: HoseEnd, length: number): void {
    for (const b of this.beads) {
      const [vx, vy] = [(b.x - b.px) * KEPT, (b.y - b.py) * KEPT];
      [b.px, b.py] = [b.x, b.y];
      b.x += vx;
      b.y += vy + GRAVITY * STEP_SEC * STEP_SEC;
    }
    const gap = length / (BEADS - 1);
    for (let pass = 0; pass < PASSES; pass++) {
      this.hold(from, to, gap);
      for (let i = 0; i < BEADS - 1; i++) this.part(i, i + 1, gap, true);
      for (let i = 0; i < BEADS - 2; i++) this.part(i, i + 2, gap * 2 * STIFF, false);
    }
    this.hold(from, to, gap);
  }

  /** Both ends, and the bead next to each, which gives the end its direction. */
  private hold(from: HoseEnd, to: HoseEnd, gap: number): void {
    const put = (i: number, x: number, y: number): void => {
      const b = this.beads[i];
      if (b) [b.x, b.y] = [x, y];
    };
    put(0, from.x, from.y);
    put(1, from.x + from.toward.x * gap, from.y + from.toward.y * gap);
    put(BEADS - 1, to.x, to.y);
    put(BEADS - 2, to.x + to.toward.x * gap, to.y + to.toward.y * gap);
  }

  /** Move two beads to be `apart`, or at least that when not `exact`. */
  private part(i: number, j: number, apart: number, exact: boolean): void {
    const [a, b] = [this.beads[i], this.beads[j]];
    if (!a || !b) return;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const now = Math.hypot(dx, dy) || 0.001;
    if (!exact && now >= apart) return;
    const pull = ((now - apart) / now) * (exact ? 0.5 : 0.25);
    a.x += dx * pull;
    a.y += dy * pull;
    b.x -= dx * pull;
    b.y -= dy * pull;
  }
}
