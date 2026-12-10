import type { SoundCues } from '@altf1/audio';

/** What the page sends the synthesizer on the audio thread (`carSynth.worklet.ts`). */
export type SynthMessage =
  | { readonly type: 'cues'; readonly cues: SoundCues }
  | { readonly type: 'volume'; readonly volume: number };
