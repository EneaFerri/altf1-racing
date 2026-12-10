import {
  AUDIO_PARAMS,
  CarSynth,
  NEW_CUE_MEMORY,
  SILENT_CUES,
  soundCues,
  type CueMemory,
} from '@altf1/audio';
import type { CarId, GameState, InputCommand } from '@altf1/shared';
import type { KeyboardController } from '../controller/KeyboardController';
import workletUrl from './carSynth.worklet.ts?worker&url';
import { SoundBadge } from '../view/hud/SoundBadge';
import { setSoundOn, soundOn } from './soundSettings';
import type { SynthMessage } from './synthMessage';

/**
 * The fallback's buffer (samples): where the page is not a secure context (plain http over LAN or
 * Tailscale) there is no AudioWorklet, so the synthesizer runs in a ScriptProcessor on the page.
 */
const FALLBACK_BUFFER = 2_048;

/**
 * The own car's sound in every mode (A.1, 01_docs/audio.md): each tick's cues from the state and
 * the player's input (`soundCues`), played by the synthesizer (`CarSynth`) on the audio thread.
 * M switches it on and off (the badge at the bottom says so); the device sets the loudness. A mode
 * makes one and calls `tick` after each step; a reload ends it.
 */
export class CarAudio {
  private memory: CueMemory = NEW_CUE_MEMORY;
  private readonly context: AudioContext | null;
  /** Delivers a message to the synthesizer; null until it is ready (or with no audio at all). */
  private send: ((message: SynthMessage) => void) | null = null;

  constructor(controller: KeyboardController) {
    this.context = newContext();
    const badge = new SoundBadge(soundOn());
    controller.onAction('toggleMute', () => {
      setSoundOn(!soundOn());
      badge.show(soundOn());
      this.send?.({ type: 'volume', volume: soundOn() ? 1 : 0 });
    });
    const context = this.context;
    if (!context) return;
    void this.connect(context);
    // Browsers start audio only after a key or a click: the first one of the race unlocks it.
    const unlock = (): void => {
      if (context.state === 'suspended' && !document.hidden) void context.resume();
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    // A hidden tab stops the game's ticks: the sound stops with them instead of droning on.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void context.suspend();
      else void context.resume();
    });
  }

  /** After each tick: the cues of car `id` (null: silence, e.g. on the results screen). */
  tick(state: GameState | null, id: CarId, input: InputCommand): void {
    if (!this.send) return;
    if (!state) {
      this.memory = NEW_CUE_MEMORY;
      this.send({ type: 'cues', cues: SILENT_CUES });
      return;
    }
    const { cues, memory } = soundCues(state, id, input, this.memory, AUDIO_PARAMS);
    this.memory = memory;
    this.send({ type: 'cues', cues });
  }

  private async connect(context: AudioContext): Promise<void> {
    let send: (message: SynthMessage) => void;
    try {
      await context.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(context, 'car-synth', {
        numberOfInputs: 0,
        outputChannelCount: [1],
      });
      node.connect(context.destination);
      send = (message) => node.port.postMessage(message);
    } catch {
      const synth = new CarSynth(context.sampleRate);
      const node = context.createScriptProcessor(FALLBACK_BUFFER, 0, 1);
      node.onaudioprocess = (event) => synth.render(event.outputBuffer.getChannelData(0));
      node.connect(context.destination);
      send = (message) => {
        if (message.type === 'cues') synth.set(message.cues);
        else synth.setVolume(message.volume);
      };
    }
    send({ type: 'volume', volume: soundOn() ? 1 : 0 });
    this.send = send;
  }
}

/** The page's audio, or null where the browser has none. */
function newContext(): AudioContext | null {
  try {
    return new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
}
