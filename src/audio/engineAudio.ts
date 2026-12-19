import { ENGINE_IDLE_RPM, type EngineState } from './engine.ts';
import { VTwinEngine } from './vtwin/vtwinEngine.ts';

/** Sits under the synth's own volume so the bike doesn't drown the mix. */
const MASTER_GAIN = 0.7;

/**
 * Plays the gearbox state through the procedural V-twin voice.
 *
 * The context is created on the first enable, which must be a user gesture.
 * Turning the engine off suspends the context so turning it back on is instant.
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private voice: VTwinEngine | null = null;
  private loading: Promise<void> | null = null;
  private enabled = false;
  private latest: EngineState | null = null;
  private heardShifts = 0;

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) this.start();
    else void this.ctx?.suspend();
  }

  /** Call every frame with the gearbox state; a changed shift count plays the clunk. */
  update(state: EngineState): void {
    this.latest = state;
    const voice = this.voice;
    if (!voice || !this.enabled) return;
    voice.update({ rpm: state.rpm, throttle: state.throttle, load: state.load, cut: state.cut });
    if (state.shifts !== this.heardShifts) {
      this.heardShifts = state.shifts;
      voice.shift();
    }
  }

  dispose(): void {
    this.enabled = false;
    this.voice?.dispose();
    this.voice = null;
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
        const master = new GainNode(ctx, { gain: MASTER_GAIN });
        voice.connect(master).connect(ctx.destination);
        this.voice = voice;
        if (this.latest) this.update(this.latest);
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
