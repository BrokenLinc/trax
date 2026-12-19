/**
 * Main-thread wrapper for the procedural V-twin synth.
 *
 *   const ctx = new AudioContext();
 *   const engine = await VTwinEngine.create(ctx, { vAngle: 45, muffler: 0.6 });
 *   engine.connect(ctx.destination);
 *   // every frame, from your physics:
 *   engine.update({ rpm, throttle, load, cut });
 *
 * The output is mono: route it through a PannerNode to place the bike in 3D.
 */
import type { VTwinConfig, VTwinMessage } from './vtwinProcessor.ts';
// Vite bundles the processor as its own script so addModule() gets plain JS.
import processorUrl from './vtwinProcessor.ts?worker&url';

export type { VTwinConfig };

export interface VTwinState {
  /** Engine speed in revolutions per minute. */
  rpm: number;
  /** Throttle opening 0..1 (drives intake roar and exhaust brightness). */
  throttle: number;
  /** Combustion load 0..1: how hard the engine is working (torque demand). */
  load: number;
  /** True while ignition is cut (rev limiter, quickshifter): pulses stop, crackle starts. */
  cut?: boolean;
}

export type VTwinCreateOptions = Partial<VTwinConfig>;

const loadedContexts = new WeakMap<BaseAudioContext, Promise<void>>();

export class VTwinEngine {
  readonly context: BaseAudioContext;
  readonly node: AudioWorkletNode;
  private readonly params: {
    rpm: AudioParam;
    throttle: AudioParam;
    load: AudioParam;
    cut: AudioParam;
  };

  /** Load the worklet (once per context) and create an engine voice. */
  static async create(
    context: BaseAudioContext,
    options: VTwinCreateOptions = {},
  ): Promise<VTwinEngine> {
    let loading = loadedContexts.get(context);
    if (!loading) {
      loading = context.audioWorklet.addModule(processorUrl);
      loadedContexts.set(context, loading);
    }
    await loading;
    return new VTwinEngine(context, options);
  }

  private constructor(context: BaseAudioContext, config: Partial<VTwinConfig>) {
    this.context = context;
    this.node = new AudioWorkletNode(context, 'vtwin-processor', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: config,
    });
    const p = this.node.parameters as unknown as Map<string, AudioParam>;
    this.params = {
      rpm: p.get('rpm')!,
      throttle: p.get('throttle')!,
      load: p.get('load')!,
      cut: p.get('cut')!,
    };
  }

  connect(destination: AudioNode): AudioNode {
    this.node.connect(destination);
    return destination;
  }

  disconnect(): void {
    this.node.disconnect();
  }

  /** Push the latest engine state. Call once per physics or render frame; smoothing happens in the synth. */
  update(state: VTwinState): void {
    const t = this.context.currentTime;
    this.params.rpm.setValueAtTime(state.rpm, t);
    this.params.throttle.setValueAtTime(state.throttle, t);
    this.params.load.setValueAtTime(state.load, t);
    this.params.cut.setValueAtTime(state.cut ? 1 : 0, t);
  }

  /** Change the engine's character on the fly (V angle, pipes, muffler, ...). */
  configure(config: Partial<VTwinConfig>): void {
    this.post({ type: 'config', config });
  }

  /** Play the gearbox clunk. Call when your sim changes gear. */
  shift(): void {
    this.post({ type: 'shift' });
  }

  private post(message: VTwinMessage): void {
    this.node.port.postMessage(message);
  }

  dispose(): void {
    this.node.disconnect();
    this.node.port.close();
  }
}
