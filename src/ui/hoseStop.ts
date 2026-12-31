import type { PumpNoise } from '../audio/pumpSound.ts';
import { FuelPump } from '../inventory/fuelPump.ts';
import { dollars } from '../inventory/money.ts';
import { WaterTap } from '../inventory/waterTap.ts';
import { Hose, type HoseEnd, type Spot } from './hose.ts';
import { HOSE_LOCKED } from './scenes.ts';

/** What a hose hangs on, what is on the end of it, and where the parts of both are, each in its own pixels. */
interface Fixture {
  /** Its sprites, and what a screen reader calls the nozzle. */
  stand: string;
  nozzle: string;
  label: string;
  w: number;
  h: number;
  /** How far into the ground it goes, past the bottom of the scene's own padding. */
  sunk: number;
  /** Room beside it for the loop of hose. */
  reach: number;
  /** Where the hose comes out, and which way. */
  outlet: Spot & { toward: Spot };
  /** Where the tip of the nozzle hangs, and how it is turned there. */
  holster: Spot & { turn: number };
  /** The nozzle, all from the tip of its spout, which points left. */
  end: {
    w: number;
    h: number;
    tip: Spot;
    grip: Spot;
    joint: Spot;
    /** The way the hose leaves the joint. */
    tail: Spot;
    /** Turned this far, the spout points down into what is under it. */
    pour: number;
  };
  /** The least hose there is to see. */
  least: number;
  ink: ReadonlyArray<readonly [color: string, half: number, shift: number]>;
}

const PUMP: Fixture = {
  stand: '/sprites/pump/pump.png',
  nozzle: '/sprites/pump/nozzle.png',
  label: 'Pump nozzle',
  w: 111,
  h: 330,
  sunk: 0,
  reach: 76,
  outlet: { x: 106, y: 212, toward: { x: 0.8, y: 0.6 } },
  holster: { x: 102, y: 122, turn: 50 },
  end: {
    w: 64,
    h: 53,
    tip: { x: 1, y: 3 },
    grip: { x: 44, y: 22 },
    joint: { x: 59, y: 39 },
    tail: { x: 0.49, y: 0.87 },
    pour: -60,
  },
  least: 210,
  ink: [
    ['#120d09', 4, 0],
    ['#35302f', 3, 0],
    ['#6b625c', 1, -1],
  ],
};
const TAP: Fixture = {
  stand: '/sprites/pump/tap.png',
  nozzle: '/sprites/pump/sprayer.png',
  label: 'Hose nozzle',
  w: 160,
  h: 323,
  sunk: 8,
  reach: 50,
  outlet: { x: 149, y: 210, toward: { x: 0, y: 1 } },
  holster: { x: 46, y: 232, turn: 35 },
  end: {
    w: 52,
    h: 45,
    tip: { x: 1, y: 7 },
    grip: { x: 34, y: 20 },
    joint: { x: 37, y: 43 },
    tail: { x: 0.2, y: 0.98 },
    pour: -75,
  },
  least: 250,
  ink: [
    ['#141a10', 4, 0],
    ['#3d6238', 3, 0],
    ['#83a866', 1, -1],
  ],
};
/** Where the pump's lamp and screens are on it. */
const GLOBE = { x: 26, y: 8, size: 60 };
const MONEY = { x: 31, y: 103, w: 49, h: 16 };
const FUEL = { x: 31, y: 125, w: 49, h: 57 };
/** And on the tap: the board nailed to it, and the padlock through its wheel. */
const SIGN = { x: 8, y: 35, w: 142, h: 52, turn: -4.5 };
const PADLOCK = { x: 103, y: 137, w: 46, h: 53 };

/** The hose winds out of the pump as the nozzle is pulled away, and back in again. */
const HOSE = { slack: 1.12, spare: 50, windPerSec: 5 };
/** The nozzle on its way somewhere by itself: a spring, a little loose. */
const SPRING = { pull: 190, drag: 19 };
const HELD_PER_SEC = 30;
const TURN_PER_SEC = 14;
/** Close enough to the mouth of a container to start pouring, CSS pixels. */
const THERE_PX = 5;
/** A press that moves less than this picks the nozzle up to carry. */
const CLICK_PX = 6;

export const HOSE_STOP_STYLE = `
  .mode7-hosestop {
    position: absolute;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
  }
  .mode7-hosestop[hidden] { display: none; }
  .mode7-pump { position: relative; flex: none; }
  .mode7-pump > div:first-child {
    position: absolute;
    left: 0;
    bottom: 0;
    image-rendering: pixelated;
    transform-origin: 0 100%;
  }
  .mode7-pump i {
    position: absolute;
    left: ${GLOBE.x - 12}px;
    top: ${GLOBE.y - 12}px;
    width: ${GLOBE.size + 24}px;
    height: ${GLOBE.size + 24}px;
    border-radius: 50%;
    background: radial-gradient(#fff3bdcc 0 34%, #ffc94d55 46%, #ffc94d00 70%);
    opacity: 0;
    transition: opacity 0.3s;
  }
  .mode7-pump .is-running i { opacity: 1; }
  .mode7-pump output {
    position: absolute;
    display: grid;
    place-items: center;
    overflow: hidden;
    color: #b08a55;
    font: 700 13px/1.25 ui-monospace, Menlo, monospace;
    text-align: center;
  }
  .mode7-pump .is-running output { color: #ffc94d; }
  .mode7-pump .mode7-sign {
    left: ${SIGN.x}px;
    top: ${SIGN.y}px;
    width: ${SIGN.w}px;
    height: ${SIGN.h}px;
    rotate: ${SIGN.turn}deg;
    color: #4a2f22;
    font-size: 24px;
    line-height: 1;
    letter-spacing: 2px;
  }
  .mode7-pump .mode7-sign small { margin-top: 3px; font-size: 11px; font-weight: 700; letter-spacing: 0; }
  .mode7-pump b {
    position: absolute;
    left: ${PADLOCK.x}px;
    top: ${PADLOCK.y}px;
    width: ${PADLOCK.w}px;
    height: ${PADLOCK.h}px;
    background: url('/sprites/pump/padlock.png');
    transform-origin: 50% 0;
  }
  .mode7-pump [hidden] { display: none; }
  .mode7-pump b.is-tugged { animation: mode7-tug 0.4s ease-out; }
  @keyframes mode7-tug { 20% { rotate: 14deg; } 45% { rotate: -10deg; } 70% { rotate: 6deg; } }
  .mode7-pump small { display: block; font-size: 9px; font-weight: 400; }
  .mode7-hose { position: fixed; left: 0; top: 0; z-index: 40; pointer-events: none; image-rendering: pixelated; }
  .mode7-nozzle {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 41;
    image-rendering: pixelated;
    touch-action: none;
  }
  .mode7-nozzle:hover { filter: brightness(1.3); }
  .mode7-nozzle.is-busy { pointer-events: none; }
`;

/** What there is to run a hose from. */
export type Outlet = FuelPump | WaterTap;

/** The opening of a container, and how many quarter turns it lies from upright. */
export interface Mouth extends Spot {
  turn: number;
}

/** What a hose needs to know about the things it can be used on. */
export interface HoseStopHost {
  /** What is under a point that could be filled, if anything. */
  itemAt: (x: number, y: number) => number | null;
  /** Why it can't be pumped into, or null when it can. */
  refusal: (id: number) => string | null;
  refuse: (id: number | null, why: string) => void;
  /** Where on screen its opening is, or null when it is out of sight. */
  mouth: (id: number) => Mouth | null;
  /** Pump for a moment. False when that was all. */
  run: (id: number, dt: number) => boolean;
  hear: (noise: PumpNoise) => void;
  /** The nozzle was taken in hand, let go of, or is done pouring. */
  changed: () => void;
}

export interface HoseStopView {
  outlet: Outlet;
  /** Cents left to pay with. */
  money: number;
}

type Doing =
  | { what: 'home' }
  | { what: 'held'; carried: boolean; pressX: number; pressY: number }
  /** `seated` once the spout is all the way in. */
  | { what: 'filling'; id: number; seated: boolean };

const litres = (ml: number): string => `${(ml / 1000).toFixed(1)} L`;

/** The way to hold a nozzle, `pour` for something upright, so it goes straight in. The short way round. */
function into({ turn }: Mouth, pour: number): number {
  const held = pour + turn * 90;
  return held > 180 ? held - 360 : held;
}

function turnedBy({ x, y }: Spot, degrees: number): Spot {
  const a = (degrees * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

/**
 * A gas pump or a water tap beside the bags. The nozzle, on the end of its
 * hose, goes in whatever is to be filled, and at the pump the money goes as it runs.
 */
export class HoseStop {
  readonly el = document.createElement('div');
  /** Over everything else on the screen, which `el` is not. */
  readonly above: readonly HTMLElement[];
  private readonly stand = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly globe = document.createElement('i');
  private readonly sign = document.createElement('output');
  private readonly whose = document.createElement('small');
  private readonly padlock = document.createElement('b');
  private readonly moneyText = document.createElement('output');
  private readonly fuelText = document.createElement('output');
  private readonly canvas = document.createElement('canvas');
  private readonly nozzle = document.createElement('div');
  private readonly hose = new Hose();
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  private fixture = PUMP;
  private view: HoseStopView | null = null;
  private doing: Doing = { what: 'home' };
  /** On its hook, rather than on the way there. */
  private hung = true;
  private pointer: Spot = { x: 0, y: 0 };
  /** The tip of the nozzle, its speed, and how it is turned. */
  private tip = { x: 0, y: 0, vx: 0, vy: 0, turn: 0 };
  private length = 0;
  private scale = 1;
  private room = Infinity;
  private frame = 0;
  private last = 0;

  constructor(private readonly host: HoseStopHost) {
    this.el.className = 'mode7-hosestop';
    this.el.hidden = true;
    this.stand.className = 'mode7-pump';
    const screens = [
      [this.moneyText, MONEY],
      [this.fuelText, FUEL],
    ] as const;
    for (const [out, { x, y, w, h }] of screens) {
      Object.assign(out.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
    }
    this.sign.className = 'mode7-sign';
    this.sign.append('WATER', this.whose);
    this.padlock.addEventListener('animationend', () => this.padlock.classList.remove('is-tugged'));
    this.body.append(this.globe, this.moneyText, this.fuelText, this.sign, this.padlock);
    this.stand.append(this.body);

    this.el.append(this.stand);

    this.canvas.className = 'mode7-hose';
    this.nozzle.className = 'mode7-nozzle';
    this.nozzle.setAttribute('role', 'img');
    this.nozzle.addEventListener('pointerdown', this.onPress);
    this.above = [this.canvas, this.nozzle];
    this.showAbove(false);
  }

  /** Whether the nozzle is in the rider's hand. */
  get inHand(): boolean {
    return this.doing.what === 'held';
  }

  show(view: HoseStopView | null): void {
    const was = this.view;
    this.view = view;
    const off = view === null;
    this.el.hidden = off;
    this.showAbove(!off);
    if (off) {
      if (was) this.stop();
      return;
    }
    if (was?.outlet !== view.outlet) this.dress(view.outlet);
    this.write(view);
    if (!was) this.start();
  }

  /** Make it the kind of thing this comes out of. */
  private dress(outlet: Outlet): void {
    const pump = outlet instanceof FuelPump;
    this.fixture = pump ? PUMP : TAP;
    const { w, h, sunk, stand, nozzle, label, end } = this.fixture;
    this.el.style.bottom = `${-sunk}px`;
    for (const part of [this.globe, this.moneyText, this.fuelText]) part.hidden = !pump;
    this.sign.hidden = pump;
    if (!pump) this.whose.textContent = outlet.sign;
    this.padlock.hidden = pump || !outlet.locked;
    Object.assign(this.body.style, {
      width: `${w}px`,
      height: `${h}px`,
      background: `url('${stand}')`,
    });
    Object.assign(this.nozzle.style, {
      width: `${end.w}px`,
      height: `${end.h}px`,
      background: `url('${nozzle}')`,
      transformOrigin: `${end.tip.x}px ${end.tip.y}px`,
    });
    this.nozzle.setAttribute('aria-label', label);
    this.fit(this.room);
  }

  /** Not with `hidden`: the page shows every canvas, whatever that says. */
  private showAbove(on: boolean): void {
    for (const el of this.above) el.style.display = on ? '' : 'none';
  }

  /** Shrink it to the height there is for it, CSS pixels. */
  fit(room: number): void {
    const { w, h, reach } = this.fixture;
    this.room = room;
    this.scale = Math.min(1, Math.max(0.5, room / h));
    this.stand.style.width = `${(w + reach) * this.scale}px`;
    this.stand.style.height = `${h * this.scale}px`;
    this.body.style.transform = `scale(${this.scale})`;
    if (this.view && this.doing.what === 'home') this.settle();
  }

  /** Hang the nozzle up. False when it already is. */
  putBack(): boolean {
    if (this.doing.what === 'home') return false;
    this.go({ what: 'home' });
    return true;
  }

  readonly onMove = (e: PointerEvent): void => {
    if (this.doing.what !== 'held') return;
    this.pointer = { x: e.clientX, y: e.clientY };
  };

  readonly onRelease = (e: PointerEvent): void => {
    const { doing } = this;
    if (doing.what !== 'held' || e.button !== 0) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    const moved = Math.hypot(e.clientX - doing.pressX, e.clientY - doing.pressY) > CLICK_PX;
    if (!doing.carried && !moved) {
      doing.carried = true;
      return;
    }
    const id = this.host.itemAt(e.clientX, e.clientY);
    if (id === null) {
      this.go({ what: 'home' });
      return;
    }
    const { outlet, money = 0 } = this.view ?? {};
    const broke = outlet instanceof FuelPump && !outlet.canRun(money);
    const why = this.host.refusal(id) ?? (broke ? 'You are out of money.' : null);
    if (!why) {
      this.go({ what: 'filling', id, seated: false });
      return;
    }
    this.go({ what: 'home' });
    this.host.refuse(id, why);
  };

  private readonly onPress = (e: PointerEvent): void => {
    if (e.button !== 0 || this.doing.what === 'held') return;
    e.preventDefault();
    if (this.nozzle.hasPointerCapture(e.pointerId)) {
      this.nozzle.releasePointerCapture(e.pointerId);
    }
    this.pointer = { x: e.clientX, y: e.clientY };
    if (this.view?.outlet instanceof WaterTap && this.view.outlet.locked) {
      this.padlock.classList.add('is-tugged');
      this.host.hear('rattle');
      this.host.refuse(null, HOSE_LOCKED);
      return;
    }
    if (this.hung || this.doing.what === 'filling') this.host.hear('unhook');
    this.hung = false;
    this.go({
      what: 'held',
      carried: false,
      pressX: e.clientX,
      pressY: e.clientY,
    });
  };

  private go(doing: Doing): void {
    this.doing = doing;
    this.nozzle.classList.toggle('is-busy', doing.what === 'held');
    document.body.classList.toggle('mode7-inventory-grabbing', doing.what === 'held');
    this.host.changed();
  }

  private write({ outlet }: HoseStopView): void {
    if (!(outlet instanceof FuelPump)) return;
    this.body.classList.toggle('is-running', this.doing.what === 'filling');
    this.moneyText.textContent = dollars(outlet.paid);
    const each = document.createElement('small');
    each.textContent = `${dollars(outlet.pricePerL)} a litre`;
    this.fuelText.replaceChildren(litres(outlet.pumpedMl), each);
  }

  private start(): void {
    this.doing = { what: 'home' };
    this.settle();
    this.last = performance.now();
    const step = (now: number): void => {
      this.move(Math.min(0.05, Math.max(0, now - this.last) / 1000));
      this.last = now;
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    this.doing = { what: 'home' };
    this.nozzle.classList.remove('is-busy');
    document.body.classList.remove('mode7-inventory-grabbing');
  }

  /** Everything hanging still where it belongs. */
  private settle(): void {
    this.hung = true;
    const { holster, least } = this.fixture;
    this.tip = { ...this.onStand(holster), vx: 0, vy: 0, turn: holster.turn };
    this.length = least * this.scale;
    this.hose.reset(this.outlet(), this.joint(), this.length);
  }

  private onStand({ x, y }: Spot): Spot {
    const { left, bottom } = this.stand.getBoundingClientRect();
    return { x: left + x * this.scale, y: bottom - (this.fixture.h - y) * this.scale };
  }

  private outlet(): HoseEnd {
    const { outlet } = this.fixture;
    return { ...this.onStand(outlet), toward: outlet.toward };
  }

  private joint(): HoseEnd {
    const { joint, tail } = this.fixture.end;
    const at = turnedBy(joint, this.tip.turn);
    return {
      x: this.tip.x + at.x,
      y: this.tip.y + at.y,
      toward: turnedBy(tail, this.tip.turn),
    };
  }

  /** Where the tip should be now, and how it should be turned. */
  private goal(): Spot & { turn: number } {
    const { doing } = this;
    const { holster, end } = this.fixture;
    if (doing.what === 'filling') {
      const mouth = this.host.mouth(doing.id);
      if (mouth) return { ...mouth, turn: into(mouth, end.pour) };
      // What it was in has been put away.
      this.go({ what: 'home' });
    }
    if (doing.what === 'held') {
      const id = this.host.itemAt(this.pointer.x, this.pointer.y);
      const mouth = id !== null && !this.host.refusal(id) ? this.host.mouth(id) : null;
      if (mouth) return { ...mouth, turn: into(mouth, end.pour) };
      const grip = turnedBy(end.grip, this.tip.turn);
      return { x: this.pointer.x - grip.x, y: this.pointer.y - grip.y, turn: 0 };
    }
    return { ...this.onStand(holster), turn: holster.turn };
  }

  private move(dt: number): void {
    const { tip } = this;
    const goal = this.goal();
    const [dx, dy] = [goal.x - tip.x, goal.y - tip.y];
    if (this.calm.matches) Object.assign(tip, goal, { vx: 0, vy: 0 });
    else if (this.doing.what === 'held') {
      const share = 1 - Math.exp(-HELD_PER_SEC * dt);
      tip.x += dx * share;
      tip.y += dy * share;
      [tip.vx, tip.vy] = [0, 0];
    } else {
      const keep = Math.exp(-SPRING.drag * dt);
      tip.vx = (tip.vx + dx * SPRING.pull * dt) * keep;
      tip.vy = (tip.vy + dy * SPRING.pull * dt) * keep;
      tip.x += tip.vx * dt;
      tip.y += tip.vy * dt;
    }
    tip.turn += (goal.turn - tip.turn) * (1 - Math.exp(-TURN_PER_SEC * dt));
    if (Math.hypot(goal.x - tip.x, goal.y - tip.y) < THERE_PX) this.arrive(dt);

    const [from, to] = [this.outlet(), this.joint()];
    const apart = Math.hypot(to.x - from.x, to.y - from.y);
    const need = Math.max(this.fixture.least * this.scale, apart * HOSE.slack + HOSE.spare);
    // Never shorter than the way there, however fast it is pulled.
    const wound = this.length + (need - this.length) * (1 - Math.exp(-HOSE.windPerSec * dt));
    this.length = Math.max(apart * 1.04, wound);
    if (this.calm.matches) this.hose.reset(from, to, need);
    else this.hose.step(dt, from, to, this.length);
    this.draw();
  }

  /** The nozzle is where it was going: hung up, or in something and pouring. */
  private arrive(dt: number): void {
    const { doing } = this;
    if (doing.what === 'home' && !this.hung) {
      this.hung = true;
      this.host.hear('hang');
    }
    if (doing.what !== 'filling') return;
    if (!doing.seated) {
      doing.seated = true;
      this.host.hear('insert');
    }
    if (this.host.run(doing.id, dt)) {
      if (this.view) this.write(this.view);
      return;
    }
    this.host.hear('shutoff');
    this.go({ what: 'home' });
  }

  private draw(): void {
    const { x, y, turn } = this.tip;
    const { ink, end } = this.fixture;
    const left = Math.round(x - end.tip.x);
    const top = Math.round(y - end.tip.y);
    this.nozzle.style.transform = `translate(${left}px, ${top}px) rotate(${turn.toFixed(1)}deg)`;

    const { canvas } = this;
    if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
      [canvas.width, canvas.height] = [window.innerWidth, window.innerHeight];
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const line = smooth(this.hose.points);
    for (const [color, half, shift] of ink) {
      ctx.fillStyle = color;
      for (const p of line) {
        const [u, v] = [Math.round(p.x) + shift, Math.round(p.y) + shift];
        // Two boxes crossed make a round enough dot with hard pixels.
        ctx.fillRect(u - half, v - half + 1, half * 2, half * 2 - 2 || 1);
        ctx.fillRect(u - half + 1, v - half, half * 2 - 2 || 1, half * 2);
      }
    }
  }
}

/** Spots two pixels apart along a curve through the middles of a line's stretches. */
function smooth(points: readonly Spot[]): Spot[] {
  const line: Spot[] = [];
  const middle = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  points.forEach((p, i) => {
    const [before, after] = [points[i - 1] ?? p, points[i + 1] ?? p];
    const [a, b] = [
      i === 0 ? p : middle(before, p),
      i === points.length - 1 ? p : middle(p, after),
    ];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const [u, v, w] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      line.push({ x: u * a.x + v * p.x + w * b.x, y: u * a.y + v * p.y + w * b.y });
    }
  });
  return line;
}
