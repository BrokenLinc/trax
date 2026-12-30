import type { Tune } from '../inventory/items.ts';

/** Two quick notes per cue, Hz: up for "stopping", down for "it's yours again". */
const NOTES = {
  confirm: [440, 660],
  cancel: [520, 330],
} as const;

const RATTLE_SEC = 0.55;
const RATTLE_HZ = 38;

const NOTE_SEC = 0.07;
const GAIN = 0.12;

/** Knuckles on a door: seconds apart, and how hard. */
const KNOCKS = [
  [0, 0.5],
  [0.17, 0.42],
  [0.34, 0.6],
] as const;

const BURST_SEC = 0.45;

/** A bar of each: seconds in, Hz, seconds it rings, and how loud. */
type Note = readonly [at: number, hz: number, rings: number, loud: number];
const BANJO: readonly Note[] = [392, 494, 587, 784, 494, 587, 392, 587, 494, 784].map(
  (hz, i) => [i * 0.115, hz, 0.38, i % 4 === 0 ? 0.2 : 0.14] as const,
);
const HARMONICA: readonly Note[] = [
  [0, 392, 0.45, 0.05],
  [0, 494, 0.45, 0.05],
  [0.42, 440, 0.3, 0.05],
  [0.42, 523, 0.3, 0.05],
  [0.7, 392, 0.8, 0.055],
  [0.7, 494, 0.8, 0.055],
];
/** Bone on bone, dry, and a spoon among them. */
const CHIME_HZ = [820, 1040, 930, 1260, 2350] as const;

/**
 * Short interface blips. Kept apart from the engine's audio, which is
 * suspended whenever the engine sound is off.
 */
export class CueSound {
  private ctx: AudioContext | null = null;

  /** Call from an input press: browsers only start audio on one. */
  play(cue: keyof typeof NOTES): void {
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    void ctx.resume();
    NOTES[cue].forEach((frequency, i) => {
      const start = ctx.currentTime + i * NOTE_SEC;
      const end = start + NOTE_SEC * 1.6;
      const osc = new OscillatorNode(ctx, { type: 'triangle', frequency });
      const gain = new GainNode(ctx, { gain: 0 });
      // Ramped at both ends: a bare start or stop clicks.
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(GAIN, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0005, end);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(end);
    });
  }

  /** Three on a wooden door. */
  knock(): void {
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    void ctx.resume();
    for (const [after, loud] of KNOCKS) {
      const start = ctx.currentTime + after + 0.01;
      const osc = new OscillatorNode(ctx, { type: 'triangle', frequency: 190 });
      osc.frequency.exponentialRampToValueAtTime(85, start + 0.07);
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(loud, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    }
  }

  /** Play a thing, or have the road shake it. `loud` 1 is in the hand. */
  tune(tune: Tune, loud = 1): void {
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    void ctx.resume();
    const start = ctx.currentTime + 0.01;
    if (tune === 'rattle') {
      this.shake(ctx, start, loud);
      return;
    }
    if (tune === 'banjo') this.notes(ctx, start, BANJO, 'sawtooth', 0.004, loud);
    else if (tune === 'harmonica') this.notes(ctx, start, HARMONICA, 'square', 0.05, loud);
    else {
      const struck = Array.from({ length: 2 + Math.floor(Math.random() * 3) }, (_, i): Note => {
        const hz = CHIME_HZ[Math.floor(Math.random() * CHIME_HZ.length)] ?? CHIME_HZ[0];
        return [i * 0.07 + Math.random() * 0.05, hz, hz > 2000 ? 0.7 : 0.12, 0.09];
      });
      this.notes(ctx, start, struck, 'triangle', 0.002, loud);
    }
  }

  private notes(
    ctx: AudioContext,
    from: number,
    notes: readonly Note[],
    type: OscillatorType,
    attack: number,
    loud: number,
  ): void {
    for (const [at, frequency, rings, level] of notes) {
      const start = from + at;
      const osc = new OscillatorNode(ctx, { type, frequency });
      const soft = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: frequency * 4 });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level * loud, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + rings);
      osc.connect(soft).connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + rings);
    }
  }

  /** A dry hiss, chopped up. */
  private shake(ctx: AudioContext, start: number, loud: number): void {
    const { sampleRate } = ctx;
    const noise = new AudioBuffer({ length: Math.round(sampleRate * RATTLE_SEC), sampleRate });
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      const swell = Math.sin((Math.PI * t) / RATTLE_SEC);
      samples[i] = (Math.random() * 2 - 1) * swell * (1 - ((t * RATTLE_HZ) % 1)) ** 3;
    }
    const buzz = new AudioBufferSourceNode(ctx, { buffer: noise });
    const thin = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 3800 });
    buzz
      .connect(thin)
      .connect(new GainNode(ctx, { gain: 0.35 * loud }))
      .connect(ctx.destination);
    buzz.start(start);
  }

  /** A shut can giving way. */
  burst(): void {
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    void ctx.resume();
    const start = ctx.currentTime + 0.01;
    const noise = new AudioBuffer({
      length: Math.round(ctx.sampleRate * BURST_SEC),
      sampleRate: ctx.sampleRate,
    });
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 4;
    }
    const bang = new AudioBufferSourceNode(ctx, { buffer: noise });
    const gain = new GainNode(ctx, { gain: 0.5 });
    // The tin itself rings after the bang.
    const ring = new OscillatorNode(ctx, { type: 'square', frequency: 410 });
    ring.frequency.exponentialRampToValueAtTime(230, start + BURST_SEC);
    const fade = new GainNode(ctx, { gain: 0.1 });
    fade.gain.setValueAtTime(0.1, start);
    fade.gain.exponentialRampToValueAtTime(0.0005, start + BURST_SEC);
    bang.connect(gain).connect(ctx.destination);
    ring.connect(fade).connect(ctx.destination);
    bang.start(start);
    ring.start(start);
    ring.stop(start + BURST_SEC);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
