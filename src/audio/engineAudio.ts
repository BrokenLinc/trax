import { ENGINE_IDLE_RPM, type EngineState } from './engine.ts';
import { VTwinEngine } from './vtwin/vtwinEngine.ts';

/** Sits under the synth's own volume so the bike doesn't drown the mix. */
const MASTER_GAIN = 0.7;
/** The engine swells in: at full level from the first sample it lands as a pop. */
const RISE_SEC = 0.3;
const FALL_SEC = 0.025;
/** Without a fresh update for this long it dies away: the window is hidden. */
const HOLD_SEC = 0.3;
/** Long enough for the fall to reach silence. A context suspended mid-wave clicks. */
const SUSPEND_AFTER_MS = 200;

/**
 * Plays the gearbox state through the procedural V-twin voice.
 *
 * The context is created on the first enable, which must be a user gesture.
 * Turning the engine off fades it, then suspends the context so turning it back
 * on is instant.
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private voice: VTwinEngine | null = null;
  private master: GainNode | null = null;
  private suspending: ReturnType<typeof setTimeout> | undefined;
  private loading: Promise<void> | null = null;
  private enabled = false;
  private latest: EngineState | null = null;
  private heardShifts = 0;

  setEnabled(on: boolean): void {
    this.enabled = on;
    clearTimeout(this.suspending);
    if (on) {
      this.start();
      return;
    }
    const { ctx, master } = this;
    if (!ctx || !master) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, FALL_SEC);
    this.suspending = setTimeout(() => void ctx.suspend(), SUSPEND_AFTER_MS);
  }

  /** Call every frame with the gearbox state; a changed shift count plays the clunk. */
  update(state: EngineState): void {
    this.latest = state;
    const { ctx, voice, master } = this;
    if (!ctx || !voice || !master || !this.enabled) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(MASTER_GAIN, now, RISE_SEC);
    master.gain.setTargetAtTime(0, now + HOLD_SEC, FALL_SEC);
    voice.update({ rpm: state.rpm, throttle: state.throttle, load: state.load, cut: state.cut });
    if (state.shifts !== this.heardShifts) {
      this.heardShifts = state.shifts;
      voice.shift();
    }
  }

  dispose(): void {
    this.enabled = false;
    clearTimeout(this.suspending);
    this.voice?.dispose();
    this.voice = null;
    this.master = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  private start(): void {
    // Shifts made while the engine was off shouldn't clunk on the next frame.
    if (this.latest) this.heardShifts = this.latest.shifts;
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    if (this.loading) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    void ctx.resume();
    this.loading = VTwinEngine.create(ctx, { idleRpm: ENGINE_IDLE_RPM })
      .then((voice) => {
        if (this.ctx !== ctx) {
          voice.dispose();
          return;
        }
        const master = new GainNode(ctx, { gain: 0 });
        voice.connect(master).connect(ctx.destination);
        this.voice = voice;
        this.master = master;
        if (this.latest) {
          this.heardShifts = this.latest.shifts;
          this.update(this.latest);
        }
        if (!this.enabled) void ctx.suspend();
      })
      .catch((err: unknown) => {
        console.error('Engine audio failed to load', err);
      })
      .finally(() => {
        this.loading = null;
      });
  }
}
