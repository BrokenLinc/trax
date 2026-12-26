/** Two quick notes per cue, Hz: up for "stopping", down for "it's yours again". */
const NOTES = {
  confirm: [440, 660],
  cancel: [520, 330],
} as const;

const NOTE_SEC = 0.07;
const GAIN = 0.12;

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

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
