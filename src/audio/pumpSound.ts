import { createRng } from '../world/rng.ts';

/** Everything at the pump that knocks, clicks or rings, rather than runs. */
export type PumpNoise = 'unhook' | 'insert' | 'shutoff' | 'hang' | 'bell' | 'rattle';

/** One thing struck: the tones it rings with, and the scrape or tick of the contact. */
interface Strike {
  /** After the start, seconds. */
  at?: number;
  tones: ReadonlyArray<readonly [hz: number, gain: number, decaySec: number]>;
  tick?: readonly [hz: number, gain: number];
}

const STRIKES: Readonly<Record<PumpNoise, readonly Strike[]>> = {
  unhook: [
    {
      tones: [
        [880, 0.22, 0.05],
        [2130, 0.14, 0.035],
      ],
      tick: [3200, 0.3],
    },
  ],
  // Down the neck, then to rest against the side of it.
  insert: [
    {
      tones: [
        [310, 0.5, 0.09],
        [790, 0.3, 0.06],
        [1730, 0.14, 0.04],
      ],
      tick: [2200, 0.5],
    },
    { at: 0.075, tones: [[355, 0.22, 0.06]], tick: [1800, 0.2] },
  ],
  // The lever springs back, and the valve closes behind it.
  shutoff: [
    { tones: [[1510, 0.2, 0.025]], tick: [3600, 0.55] },
    {
      at: 0.035,
      tones: [
        [150, 0.6, 0.11],
        [430, 0.35, 0.07],
      ],
      tick: [1300, 0.3],
    },
  ],
  hang: [
    {
      tones: [
        [225, 0.45, 0.13],
        [570, 0.28, 0.1],
        [1340, 0.12, 0.07],
      ],
      tick: [1900, 0.4],
    },
  ],
  // A padlock tugged at on its chain.
  rattle: [0, 0.07, 0.17].map((at, i) => ({
    at,
    tones: [
      [640 - i * 45, 0.2, 0.05],
      [1870 + i * 130, 0.13, 0.035],
      [3150, 0.06, 0.02],
    ],
    tick: [2700, 0.3],
  })),
  // Short, or one ring would cover the pitch of the pour until the next.
  bell: [
    {
      tones: [
        [1960, 0.1, 0.16],
        [3930, 0.04, 0.1],
        [5410, 0.025, 0.06],
      ],
    },
  ],
};

const MASTER_GAIN = 0.45;
/** The pump's own motor, under the pour. */
const HUM = 0.08;
const TICK_SEC = 0.012;
const NOISE_SEC = 2;
const FADE_SEC = 0.04;
/** Without a fresh word for this long the pouring dies away: pulled out, or the tab is hidden. */
const HOLD_SEC = 0.2;

const SOUND_M_PER_S = 343;
/** How much taller than wide a container is, near enough for all of them. */
const TALLNESS = 1.6;
/** Air past the opening moves too, so even a full neck has a pitch. Share of the height. */
const NECK = 0.2;

/**
 * The note of the air left in a container as it fills: a pipe shut at one end.
 * It climbs slowly at first and fast at the end, higher in a small bottle than
 * in a tank, so the ear knows when to stop.
 */
export function airPitchHz(capacityMl: number, share: number): number {
  const heightM = TALLNESS * Math.cbrt(capacityMl / 1e6);
  const air = 1 - Math.min(1, Math.max(0, share)) + NECK;
  return SOUND_M_PER_S / (4 * heightM * air);
}

interface Stream {
  air: BiquadFilterNode;
  flow: GainNode;
  hum: GainNode;
}

/** The sound of the gas pump, and of a tap. Has its own context, so muting the engine leaves it on. */
export class PumpSound {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private out: GainNode | null = null;
  private stream: Stream | null = null;

  play(noise: PumpNoise, volume: number): void {
    const { ctx, out } = this.open();
    out.gain.value = volume * MASTER_GAIN;
    if (volume <= 0) return;
    for (const { at = 0, tones, tick } of STRIKES[noise]) {
      const start = ctx.currentTime + at;
      for (const [frequency, level, decay] of tones) {
        const osc = new OscillatorNode(ctx, { frequency });
        osc.connect(struck(ctx, start, level, decay)).connect(out);
        osc.start(start);
        osc.stop(start + decay * 7);
      }
      if (!tick) continue;
      const [frequency, level] = tick;
      const source = new AudioBufferSourceNode(ctx, { buffer: this.noise });
      source
        .connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 1.2 }))
        .connect(struck(ctx, start, level, TICK_SEC))
        .connect(out);
      source.start(start, Math.random());
      source.stop(start + TICK_SEC * 7);
    }
  }

  /** Call every frame something is being filled. A tap has no motor to it. */
  pour(capacityMl: number, share: number, volume: number, motor: boolean): void {
    const { ctx, out } = this.open();
    out.gain.value = volume * MASTER_GAIN;
    this.stream ??= this.startStream(ctx, out);
    const now = ctx.currentTime;
    const { air, flow, hum } = this.stream;
    hum.gain.setTargetAtTime(motor ? HUM : 0, now, FADE_SEC);
    air.frequency.setTargetAtTime(airPitchHz(capacityMl, share), now, FADE_SEC);
    flow.gain.cancelScheduledValues(now);
    flow.gain.setTargetAtTime(1, now, FADE_SEC);
    flow.gain.setTargetAtTime(0, now + HOLD_SEC, FADE_SEC);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.stream = null;
  }

  /** First reached from a press on the page: browsers only start audio on one. */
  private open(): { ctx: AudioContext; out: GainNode } {
    if (this.ctx && this.out) return { ctx: this.ctx, out: this.out };
    const ctx = new AudioContext();
    void ctx.resume();
    const out = new GainNode(ctx, { gain: 0 });
    out.connect(ctx.destination);
    const length = Math.round(ctx.sampleRate * NOISE_SEC);
    const noise = new AudioBuffer({ length, sampleRate: ctx.sampleRate });
    const rng = createRng('pump');
    noise.copyToChannel(
      Float32Array.from({ length }, () => rng() * 2 - 1),
      0,
    );
    Object.assign(this, { ctx, out, noise });
    return { ctx, out };
  }

  /** Liquid ringing the air above it, its splash, and the pump's own motor under both. */
  private startStream(ctx: AudioContext, out: GainNode): Stream {
    const flow = new GainNode(ctx, { gain: 0 });
    flow.connect(out);
    const rush = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true });
    const air = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 300, Q: 7 });
    // Uneven, the way a stream gulps: two slow wobbles that never line up.
    const gulp = new GainNode(ctx, { gain: 1.5 });
    for (const [frequency, depth] of [
      [6.3, 0.35],
      [10.7, 0.25],
    ] as const) {
      const wobble = new OscillatorNode(ctx, { frequency });
      wobble.connect(new GainNode(ctx, { gain: depth })).connect(gulp.gain);
      wobble.start();
    }
    rush.connect(air).connect(gulp).connect(flow);
    rush
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.3 }))
      .connect(new GainNode(ctx, { gain: 0.09 }))
      .connect(flow);
    rush.start();
    const hum = new GainNode(ctx, { gain: 0 });
    const motor = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 98 });
    motor
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 330, Q: 0.7 }))
      .connect(hum)
      .connect(flow);
    motor.start();
    return { air, flow, hum };
  }
}

/** Loud at once, then dying away. The short rise keeps it from clicking twice. */
function struck(ctx: AudioContext, start: number, level: number, decay: number): GainNode {
  const gain = new GainNode(ctx, { gain: 0 });
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + 0.002);
  gain.gain.setTargetAtTime(0, start + 0.002, decay);
  return gain;
}
