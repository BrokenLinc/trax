/** Two quick notes per cue, Hz: up for "stopping", down for "it's yours again". */
const NOTES = {
  confirm: [440, 660],
  cancel: [520, 330],
} as const;

const NOTE_SEC = 0.07;
const GAIN = 0.12;

/** Knuckles on a door: seconds apart, and how hard. */
const KNOCKS = [
  [0, 0.5],
  [0.17, 0.42],
  [0.34, 0.6],
] as const;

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

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
