// The synthesizer alone: the package's index would bring the whole Model (and its circuits) here.
import { CarSynth } from '@altf1/audio/synth';
import type { SynthMessage } from './synthMessage';

// The AudioWorklet's global scope (TypeScript's DOM lib leaves it out).
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

/**
 * The own car's synthesizer on the browser's audio thread (01_docs/audio.md): `AudioOutput` posts
 * each tick's cues and the volume; this fills the output's buffers. Nothing here runs on the
 * page's thread, so the sound never costs a frame.
 */
class CarSynthProcessor extends AudioWorkletProcessor {
  private readonly synth = new CarSynth(sampleRate);

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<SynthMessage>) => {
      const message = event.data;
      if (message.type === 'cues') this.synth.set(message.cues);
      else this.synth.setVolume(message.volume);
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const channels = outputs[0];
    const first = channels?.[0];
    if (!channels || !first) return true;
    this.synth.render(first);
    for (let c = 1; c < channels.length; c++) channels[c]!.set(first);
    return true;
  }
}

registerProcessor('car-synth', CarSynthProcessor);
