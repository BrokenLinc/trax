/**
 * Procedural V-twin engine synthesizer: AudioWorklet processor.
 *
 * Signal flow (per sample):
 *   crank angle -> firing events (uneven for a V-twin) -> exhaust pressure pulse per cylinder
 *   -> header pipe waveguide per cylinder -> collector (+ overrun pops)
 *   -> muffler chamber waveguide -> body resonance + rasp band -> throttle-dependent tone filter
 *   -> soft saturation, plus intake roar, valvetrain ticks and gear-shift clunk.
 *
 * Loaded with audioWorklet.addModule(); registers "vtwin-processor".
 */

// Minimal declarations for the AudioWorkletGlobalScope (not in lib.dom).
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}
declare function registerProcessor(name: string, ctor: unknown): void;

export interface VTwinConfig {
  /** Angle between the cylinders in degrees. 45 = classic big-twin "potato" lope, 90 = smoother. */
  vAngle: number;
  /** Header pipe lengths in metres, [front, rear]. Unequal lengths add character. */
  headerLength: [number, number];
  /** Muffler openness 0 (stock, muffled) .. 1 (straight pipes). */
  muffler: number;
  /** Amount of mid-range rasp, 0..1. */
  rasp: number;
  /** Intake roar level, 0..1. */
  intake: number;
  /** Valvetrain / mechanical tick level, 0..1. */
  mechanical: number;
  /** Overrun pops and limiter crackle, 0..1. */
  pops: number;
  /** Saturation drive, 0.5..4. Higher = grittier. */
  drive: number;
  /** Output level, 0..1. */
  volume: number;
  /** Idle RPM, used to scale idle irregularity. */
  idleRpm: number;
}

/** Messages the main-thread wrapper posts to the processor. */
export type VTwinMessage = { type: 'config'; config: Partial<VTwinConfig> } | { type: 'shift' };

export const DEFAULT_VTWIN_CONFIG: VTwinConfig = {
  vAngle: 45,
  headerLength: [0.95, 1.15],
  muffler: 0.55,
  rasp: 0.45,
  intake: 0.35,
  mechanical: 0.3,
  pops: 0.6,
  drive: 1.8,
  volume: 0.8,
  idleRpm: 900,
};

const TAU = Math.PI * 2;
const EXHAUST_GAS_SPEED = 480; // m/s, speed of sound in hot exhaust gas
const EXHAUST_DURATION_DEG = 240; // crank degrees the exhaust valve is open

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const noise = () => Math.random() * 2 - 1;

type FilterType = 'lp' | 'hp' | 'bp' | 'peak';

class Biquad {
  b0 = 1;
  b1 = 0;
  b2 = 0;
  a1 = 0;
  a2 = 0;
  x1 = 0;
  x2 = 0;
  y1 = 0;
  y2 = 0;

  set(type: FilterType, freq: number, q: number, gainDb: number, sr: number): void {
    const w = (TAU * Math.min(freq, sr * 0.45)) / sr;
    const cs = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
    if (type === 'lp') {
      b0 = (1 - cs) / 2;
      b1 = 1 - cs;
      b2 = b0;
      a0 = 1 + al;
      a1 = -2 * cs;
      a2 = 1 - al;
    } else if (type === 'hp') {
      b0 = (1 + cs) / 2;
      b1 = -(1 + cs);
      b2 = b0;
      a0 = 1 + al;
      a1 = -2 * cs;
      a2 = 1 - al;
    } else if (type === 'bp') {
      b0 = al;
      b1 = 0;
      b2 = -al;
      a0 = 1 + al;
      a1 = -2 * cs;
      a2 = 1 - al;
    } else {
      const A = Math.pow(10, gainDb / 40);
      b0 = 1 + al * A;
      b1 = -2 * cs;
      b2 = 1 - al * A;
      a0 = 1 + al / A;
      a1 = -2 * cs;
      a2 = 1 - al / A;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  run(x: number): number {
    const y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Feedback delay with in-loop damping: a pipe whose far end reflects the wave back. */
class Waveguide {
  buf: Float32Array;
  i = 0;
  len = 100;
  lpz = 0;

  constructor(maxSamples: number) {
    this.buf = new Float32Array(maxSamples);
  }

  setLength(samples: number): void {
    this.len = clamp(Math.round(samples), 1, this.buf.length - 1);
  }

  /** r: reflection coefficient (negative = open end), damp: 0..1 loop low-pass coefficient. */
  run(x: number, r: number, damp: number): number {
    const n = this.buf.length;
    let j = this.i - this.len;
    if (j < 0) j += n;
    this.lpz += damp * ((this.buf[j] ?? 0) - this.lpz);
    const y = x + r * this.lpz;
    this.buf[this.i] = y;
    this.i = this.i + 1 === n ? 0 : this.i + 1;
    return y;
  }
}

interface Pulse {
  t: number;
  dur: number;
  amp: number;
}
interface PendingPop {
  at: number;
  amp: number;
}

class VTwinProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 900, minValue: 0, maxValue: 15000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0.1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'cut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  sr: number;
  cfg: VTwinConfig;

  // Engine state
  phi = 0; // crank angle in degrees, 0..720 (one four-stroke cycle)
  rpmS: number;
  thrS = 0;
  loadS = 0.1;
  cycleJit = 1;
  cycleJitT = 1;
  cut = false;

  // Smoothing coefficients
  aRpm: number;
  aCtl: number;
  aJit: number;

  // DSP
  pulses: [Pulse, Pulse] = [
    { t: -1, dur: 1, amp: 0 },
    { t: -1, dur: 1, amp: 0 },
  ];
  headers: [Waveguide, Waveguide] = [new Waveguide(8192), new Waveguide(8192)];
  chamber = new Waveguide(4096);
  dc = new Biquad();
  body = new Biquad();
  raspBp = new Biquad();
  tone1 = new Biquad();
  tone2 = new Biquad();
  intakeBp = new Biquad();
  mechHp = new Biquad();

  // One-shots
  pops: PendingPop[] = [];
  popEnv = 0;
  popAmp = 0;
  thunkEnv = 0;
  thunkPh = 0;
  tickEnv = 0;
  intakeEnv = 0;
  decPop: number;
  decThunk: number;
  decTick: number;
  decIntake: number;

  constructor(options?: { processorOptions?: Partial<VTwinConfig> }) {
    super(options);
    this.sr = sampleRate;
    this.cfg = { ...DEFAULT_VTWIN_CONFIG, ...(options?.processorOptions ?? {}) };
    this.rpmS = this.cfg.idleRpm;
    const sr = this.sr;
    this.aRpm = 1 - Math.exp(-1 / (0.02 * sr));
    this.aCtl = 1 - Math.exp(-1 / (0.03 * sr));
    this.aJit = 1 - Math.exp(-1 / (0.06 * sr));
    this.decPop = Math.exp(-1 / (0.012 * sr));
    this.decThunk = Math.exp(-1 / (0.07 * sr));
    this.decTick = Math.exp(-1 / (0.003 * sr));
    this.decIntake = Math.exp(-1 / (0.025 * sr));
    this.applyConfig();

    this.port.onmessage = (e: MessageEvent<VTwinMessage>) => {
      const m = e.data;
      if (m.type === 'config') {
        Object.assign(this.cfg, m.config);
        this.applyConfig();
      } else if (m.type === 'shift') {
        this.thunkEnv = 1;
        this.thunkPh = 0;
      }
    };
  }

  applyConfig(): void {
    const sr = this.sr;
    const c = this.cfg;
    this.headers[0].setLength(((2 * c.headerLength[0]) / EXHAUST_GAS_SPEED) * sr);
    this.headers[1].setLength(((2 * c.headerLength[1]) / EXHAUST_GAS_SPEED) * sr);
    this.chamber.setLength(((2 * 0.32) / EXHAUST_GAS_SPEED) * sr);
    this.dc.set('hp', 22, 0.7, 0, sr);
    this.body.set('peak', 85, 0.9, 7, sr);
    this.raspBp.set('bp', 650, 1.3, 0, sr);
    this.intakeBp.set('bp', 420, 1.6, 0, sr);
    this.mechHp.set('hp', 3200, 0.7, 0, sr);
  }

  fire(cyl: 0 | 1, rpm: number, dphi: number): void {
    const c = this.cfg;
    const lowRpm = clamp((2000 - rpm) / 1200, 0, 1);
    const overrun = this.thrS < 0.05 && rpm > 1800;
    const popScale = clamp((rpm - 1500) / 3000, 0, 1);

    if (this.cut) {
      // Ignition cut (rev limiter / quickshift): no combustion, unburnt fuel may ignite in the pipe.
      if (Math.random() < c.pops * 0.35) this.queuePop(1.2 + Math.random() * 1.5);
      return;
    }

    const jitter = 0.06 + 0.22 * lowRpm * (1 - this.loadS) + (overrun ? 0.35 : 0);
    let amp = (0.3 + 0.7 * this.loadS) * (1 + jitter * noise()) * (cyl === 0 ? 1 : 0.93);
    if (overrun && Math.random() < 0.08) amp *= 0.15; // lean misfire on decel
    const p = this.pulses[cyl];
    p.t = 0;
    p.dur = clamp(EXHAUST_DURATION_DEG / Math.max(dphi, 1e-6), 16, this.sr * 0.25);
    p.amp = amp;

    if (overrun && Math.random() < c.pops * 0.14 * popScale) {
      this.queuePop(0.8 + Math.random() * 2.2);
    }
    this.tickEnv = 1;
    this.intakeEnv = 1;
  }

  queuePop(amp: number): void {
    if (this.pops.length < 8) {
      this.pops.push({
        at: Math.floor((0.004 + Math.random() * 0.03) * this.sr),
        amp: amp * this.cfg.pops,
      });
    }
  }

  pulseSample(p: Pulse): number {
    if (p.t < 0) return 0;
    const x = p.t / p.dur;
    p.t++;
    if (x > 1.6) {
      p.t = -1;
      return 0;
    }
    const k = 0.12;
    const env = (x / k) * Math.exp(1 - x / k); // fast blowdown, slower decay
    return p.amp * env * (1 + 0.35 * noise()); // turbulence adds grit
  }

  process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
    params: Record<string, Float32Array>,
  ): boolean {
    const channels = outputs[0];
    const out = channels?.[0];
    if (!channels || !out) return true;
    const c = this.cfg;
    const sr = this.sr;
    const rpmT = params.rpm?.[0] ?? this.rpmS;
    const thrT = params.throttle?.[0] ?? 0;
    const loadT = params.load?.[0] ?? 0;
    this.cut = (params.cut?.[0] ?? 0) >= 0.5;

    // Per-block filter updates: open throttle and high revs brighten the exhaust.
    const base = 450 + 2600 * c.muffler;
    const cutoff = base * (0.55 + 0.75 * this.thrS) + this.rpmS * 0.18;
    this.tone1.set('lp', cutoff, 0.75, 0, sr);
    this.tone2.set('lp', cutoff * 1.4, 0.6, 0, sr);

    const firing1 = 360 + c.vAngle; // cylinder 2 fires 360+V after cylinder 1 (common crankpin)
    const reflect = -0.5 - 0.25 * c.muffler;
    const drive = c.drive;
    const satNorm = 1 / Math.tanh(drive);
    const gain = c.volume * 0.6;

    for (let i = 0; i < out.length; i++) {
      this.rpmS += (rpmT - this.rpmS) * this.aRpm;
      this.thrS += (thrT - this.thrS) * this.aCtl;
      this.loadS += (loadT - this.loadS) * this.aCtl;
      this.cycleJit += (this.cycleJitT - this.cycleJit) * this.aJit;

      const rpm = Math.max(0, this.rpmS * this.cycleJit);
      const dphi = (rpm * 6) / sr; // degrees per sample
      const prev = this.phi;
      let ph = prev + dphi;

      if (ph >= 720) {
        ph -= 720;
        // Idle hunting: low-rpm, low-load cycles vary in speed.
        const low =
          clamp((c.idleRpm * 2.2 - rpm) / (c.idleRpm * 1.3), 0, 1) * (1 - 0.6 * this.loadS);
        this.cycleJitT = 1 + noise() * 0.04 * low;
        this.fire(0, rpm, dphi);
      } else if (prev < firing1 && ph >= firing1) {
        this.fire(1, rpm, dphi);
      }
      this.phi = ph;

      // Pops: count down queued afterfires.
      for (let k = this.pops.length - 1; k >= 0; k--) {
        const pending = this.pops[k];
        if (pending && --pending.at <= 0) {
          this.popEnv = 1;
          this.popAmp = pending.amp;
          this.pops.splice(k, 1);
        }
      }
      let pop = 0;
      if (this.popEnv > 1e-4) {
        const e = this.popEnv;
        pop = this.popAmp * (e * noise() * 0.8 + e * e * e * e * e * e * 1.2);
        this.popEnv *= this.decPop;
      }

      // Exhaust: pulses through individual headers into a shared muffler.
      const h0 = this.headers[0].run(this.pulseSample(this.pulses[0]), reflect, 0.35);
      const h1 = this.headers[1].run(this.pulseSample(this.pulses[1]), reflect, 0.35);
      let x = this.chamber.run((h0 + h1) * 0.45 + pop, 0.3, 0.5);
      x = this.dc.run(x);
      let y = this.body.run(x) + this.raspBp.run(x) * c.rasp * 2.2;
      y = this.tone2.run(this.tone1.run(y));

      // Intake: band-limited noise, gated by each intake event, scaled by throttle.
      const intake =
        this.intakeBp.run(noise()) *
        c.intake *
        this.thrS *
        (0.25 + 0.75 * this.intakeEnv) *
        (0.3 + rpm / 5000) *
        0.9;
      this.intakeEnv *= this.decIntake;

      let s = Math.tanh(drive * (y + intake)) * satNorm;

      // Valvetrain ticks: short high-passed noise bursts.
      if (this.tickEnv > 1e-4) {
        s += this.mechHp.run(noise()) * this.tickEnv * c.mechanical * 0.12 * (0.4 + rpm / 6000);
        this.tickEnv *= this.decTick;
      }

      // Gearbox clunk on shift.
      if (this.thunkEnv > 1e-4) {
        this.thunkPh += (TAU * 58) / sr;
        s += (Math.sin(this.thunkPh) * 0.5 + noise() * 0.08) * this.thunkEnv;
        this.thunkEnv *= this.decThunk;
      }

      out[i] = s * gain;
    }
    // Copy to any extra output channels.
    for (let ch = 1; ch < channels.length; ch++) channels[ch]?.set(out);
    return true;
  }
}

registerProcessor('vtwin-processor', VTwinProcessor);
