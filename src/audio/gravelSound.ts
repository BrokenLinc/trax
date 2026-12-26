import { createRng } from '../world/rng.ts';

const LOOP_SEC = 3;
/** Loudness at full speed on dirt, before the debug panel's volume. */
const MASTER_GAIN = 0.5;
/** Rows/s where the tyre is loudest. About 70 mph. */
const FULL_SPEED = 8;
/** Below this the tyre is as good as still, rows/s. */
const MIN_SPEED = 0.15;
const FADE_SEC = 0.06;
/** Without a fresh update for this long it dies away: paused, or the tab is hidden. */
const HOLD_SEC = 0.25;

/** Loudness of the loop, RMS, before gain. Noise is even, so this is what the ear hears. */
const LOOP_RMS = 0.13;
/** The end of the loop melts into its start over this long, so there is no seam. */
const SEAM_SEC = 0.25;

/**
 * Loose dirt under a tyre: soft static. Smoothed noise with nothing in it that
 * could be picked out as a single stone, only a slow drift in level so it
 * doesn't sound like a machine.
 */
export function gravelLoop(sampleRate: number, seconds: number): Float32Array<ArrayBuffer> {
  const rng = createRng('gravel');
  const n = Math.round(sampleRate * seconds);
  const seam = Math.round(sampleRate * Math.min(SEAM_SEC, seconds / 4));
  const smoothing = (hz: number): number => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
  const soft = smoothing(1500);
  const deep = smoothing(260);
  const slow = smoothing(5);
  let mid = 0;
  let low = 0;
  let drift = 0;
  const raw = new Float32Array(n + seam);
  for (let i = 0; i < raw.length; i++) {
    const white = rng() * 2 - 1;
    mid += (white - mid) * soft;
    low += (white - low) * deep;
    drift += (rng() * 2 - 1 - drift) * slow;
    // Hiss on top, a breath of body underneath.
    const level = 1 + Math.max(-0.25, Math.min(0.25, drift * 12));
    raw[i] = (white * 0.1 + mid * 0.8 + low * 0.9) * level;
  }
  const out = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    let v = raw[i] ?? 0;
    if (i < seam) {
      const t = (i / seam) * (Math.PI / 2);
      v = v * Math.sin(t) + (raw[n + i] ?? 0) * Math.cos(t);
    }
    out[i] = v;
    energy += v * v;
  }
  const scale = LOOP_RMS / Math.sqrt(energy / n);
  for (let i = 0; i < n; i++) out[i] = (out[i] ?? 0) * scale;
  return out;
}

/** Pitch, brightness and level for a speed on dirt. Pure, so it can be tested. */
export function gravelVoice(
  speed: number,
  dirt: number,
): { gain: number; rate: number; cutoffHz: number } {
  const v = Math.abs(speed);
  const t = Math.min(1, v / FULL_SPEED);
  const rolling = v < MIN_SPEED ? 0 : 0.18 + 0.82 * Math.sqrt(t);
  return {
    gain: rolling * Math.min(1, Math.max(0, dirt)),
    rate: 0.8 + 0.3 * t,
    // Kept low even flat out: a brighter hiss turns harsh next to the engine.
    cutoffHz: 900 + 2600 * t,
  };
}

/** The sound of riding on dirt. Has its own context, so muting the engine leaves it on. */
export class GravelSound {
  private ctx: AudioContext | null = null;
  private nodes: {
    source: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  /** Call from an input press: browsers only start audio on one. */
  start(): void {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    void ctx.resume();
    const loop = gravelLoop(ctx.sampleRate, LOOP_SEC);
    const buffer = new AudioBuffer({ length: loop.length, sampleRate: ctx.sampleRate });
    buffer.copyToChannel(loop, 0);
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2000, Q: 0.4 });
    const gain = new GainNode(ctx, { gain: 0 });
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
    this.nodes = { source, filter, gain };
  }

  /** Call every frame the game runs. */
  update(speed: number, dirt: number, volume: number): void {
    if (!this.ctx || !this.nodes) return;
    const now = this.ctx.currentTime;
    const voice = gravelVoice(speed, dirt);
    const { source, filter, gain } = this.nodes;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(voice.gain * volume * MASTER_GAIN, now, FADE_SEC);
    gain.gain.setTargetAtTime(0, now + HOLD_SEC, FADE_SEC);
    if (voice.gain <= 0) return;
    source.playbackRate.setTargetAtTime(voice.rate, now, FADE_SEC);
    filter.frequency.setTargetAtTime(voice.cutoffHz, now, FADE_SEC);
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.nodes = null;
  }
}
