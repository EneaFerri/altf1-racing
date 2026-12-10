# Audio (A, owner 2026-12-09)

Each player hears **their own car**, never the circuit: the engine, a hard stop, going off the
track (and the kerbs), the crashes. Synthesized from code (no sound files), realistic but light,
and **the same on the web and the Mac**. Sound On / Off on the start screen, and M switches it in
the race (a badge at the bottom centre says so); the loudness is the device's own (owner). Steps: [roadmap.md](roadmap.md#a--audio-owner-2026-12-09).

## Layout

```
01_packages/audio/            @altf1/audio: pure (no DOM, no Web Audio), ported 1:1 to Swift
  src/params.ts               AUDIO_PARAMS: gearbox, cue thresholds, the synthesis' numbers
  src/engine.ts               gearFor (shifts with hysteresis), engineRpm (idle, launch, revs)
  src/cues.ts                 soundCues: state + own input → SoundCues, one tick, pure
  src/dsp.ts                  Noise (xorshift32), Biquad (RBJ), smoothing and decay factors
  src/synth.ts                CarSynth: set(cues), setVolume, render(buffer); also `@altf1/audio/synth`
01_packages/client/src/audio/ the web's player
  CarAudio.ts                 a mode's sound: cues each tick → the synthesizer; M; unlock, hidden tab
  carSynth.worklet.ts         CarSynth on the audio thread (AudioWorklet)
  synthMessage.ts             page → audio thread messages (cues, level)
  soundSettings.ts            sound on or off, in localStorage (`altf1.sound`)
client/src/view/hud/SoundBadge.ts  `M · SOUND ON/OFF`, bottom centre, lit up when it changes
```

The Mac (A.2):

```
04_macos/AltF1Core/Sources/AltF1Audio/   the 1:1 port (a second target of the AltF1Core product)
  Params.swift                AudioParams.baseline: the web's AUDIO_PARAMS
  Engine.swift, Cues.swift    gearFor, engineRpm; soundCues, SoundCues, CueMemory
  DSP.swift, CarSynth.swift   Noise, Biquad, smoothing, decay; CarSynth
04_macos/AltF1Core/Tests/AltF1CoreTests/AudioParityTests.swift   parity with the web, its speed
04_macos/AltF1/Audio/         the Mac's player
  CarAudio.swift              a session's sound: cues each tick → the synthesizer; M; the badge's state
  SoundOutput.swift           AVAudioEngine + AVAudioSourceNode at the device's rate; `SynthFeed`:
                              the cues handed to the audio thread under a lock
  SoundSettings.swift         sound on or off, in UserDefaults (`altf1.sound`)
04_macos/AltF1/UI/HUD/SoundBadge.swift   `M · SOUND ON/OFF` beside the keys, lit up when it changes
```

## Flow

1. Each mode calls `CarAudio.tick(state, playerId, input)` right after each simulation step
   (Test and Time trial, the single-player GP, both online modes on the predicted state). Per tick,
   not per frame, so no crash in `GameState.impacts` (which lists the last tick's only) is missed.
2. `soundCues` turns it into `SoundCues` (below), a small plain object, posted to the audio thread.
3. `CarSynth` follows the cues sample by sample (each smoothed, so 60 updates a second never step)
   and renders 48 kHz mono.

No own car on the track (spectating, a finished GP driver, the single-player results): the cues
are `SILENT_CUES` and everything fades out in ~0.1 s.

## Cues (`soundCues`)

| Cue                       | From                                                                                                        | Notes                                                                                                                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rpm`                     | speed, the gear                                                                                             | 8 gears at a real F1 car's speeds (28 … 97 m/s); up past 97% of a gear's top, down below 70% of the lower one's. Idle 4 000, 12 500 at a gear's top; in 1st the clutch lets the throttle rev it to 9 000 (the grid, a launch). |
| `load`                    | the own input's throttle (or reverse)                                                                       | 0 for 3 ticks at a shift: the cut you hear.                                                                                                                                                                                    |
| `squeal`                  | only a hard stop from a very high speed: `brakePressure` 0.6 → 0.9 times speed 45 → 62 m/s, rolling forward | times the share of wheels on asphalt or kerbs. Owner: the first take (from 0.55 at any speed, or any slide) squealed in every corner, a quarter of a lap; then (A.1c) from 60 m/s, too rare; now (A.1d) from 45 m/s.           |
| `scrub`                   | a fast corner: sideways speed 3 → 10 m/s times speed 50 → 70 m/s                                            | times the same share. Every corner slides a little in the game (2–9 m/s sideways), so slow ones stay silent: 7–15% of a lap, at about half.                                                                                    |
| `grass`, `gravel`, `kerb` | `wheelSurfaces` share × speed (full at 30 m/s)                                                              |                                                                                                                                                                                                                                |
| `impacts`                 | `GameState.impacts` of the own car, ≥ 1 m/s                                                                 | level = strength / 25 m/s; a wall or a car.                                                                                                                                                                                    |

## Synthesis (`CarSynth`)

- **Engine**: a V6, each cylinder firing once per four-stroke cycle (two revolutions). Twelve
  harmonics of the cycle (rpm / 120: 104 Hz at 12 500 rpm), the 6th the firing frequency, the lower
  ones the cylinders' differences, a growl under the note; each firing a little stronger or weaker
  at random (±35%), plus a rasp: noise shaped by each firing pulse. Through an "exhaust" lowpass
  that opens with load and revs (400 → 2 600 Hz). (First take: harmonics of half the firing
  frequency through 6 000 Hz; the owner heard a scream, not an engine: the spectrum's centre at
  full revs went from ~930 to ~480 Hz.) A slow random drift of the pitch (0.4%), the turbo's whistle with its boost
  spooling up (0.5 s), and pops and crackles for 0.7 s after lifting off above 7 000 rpm.
- **Tyres**: the squeal, noise in a narrow band (1 150 Hz, Q 7) that wobbles ±70 Hz six times a
  second; the scrub, much lighter (two thirds of the squeal's level, ~14 dB under a full engine): noise in a
  wide, low band (650 Hz, Q 1.4) broken into grains, a scrape rather than a whistle.
- **Ground**: brown noise through a 260 Hz lowpass on grass and gravel; stones clicking on the
  floor on gravel; the kerbs' stripes (1 m) as knocks whose rate follows the speed. And the part
  small speakers play (they barely reach 260 Hz): each knock shakes a rattle out of the car, the
  grass and the gravel hiss under the tyres (noise through 1 400 Hz). A.1e (owner: "the kerbs and
  off the track must be heard much more"): a kerb at 180 km/h about twice as loud, now near a full
  engine; grass and gravel ~1.5×.
- **Crashes**: up to 3 at once: a thud falling 140 → 45 Hz, a crunch of lowpassed noise, and on a
  wall a faint steel ring.
- The mix through a soft `tanh` clip, then the level: 1, or 0 with the sound off (smoothed).

Filters and wobbles are updated every 32 samples; nothing is allocated while rendering. A second
of everything at once renders in ~11 ms on the development Mac (about 1% of the audio thread), off the
page's thread: the frames are untouched.

## Web specifics

- Browsers start audio only after a key or a click: the `AudioContext` is resumed on the first one.
  A hidden tab stops the ticks, so its audio is suspended too and resumed on return.
- The AudioWorklet needs a secure context (https or localhost). Over plain http on the LAN or
  Tailscale there is none: the same `CarSynth` then runs in a ScriptProcessor on the page (2 048
  samples, ~43 ms late; still light).
- The worklet imports `@altf1/audio/synth` alone (7 kB): the package's index would bring the whole
  Model.

## Mac specifics

- Each session (`DriveSession`, `GrandPrixSession`, `OnlineSession`) owns a `CarAudio` and calls
  `tick` right after its step, as on the web; the screen's `onDisappear` (online: `stop()`) ends it.
- One `AVAudioEngine` for the app (`SoundOutput.shared`): started with a race, paused 0.5 s after it
  closes (the sound faded out first), and while the app is hidden or its window in the Dock (the
  ticks stop: no drone). A device switched (headphones) restarts it.
- The synthesizer runs at the device's own rate (48 or 44.1 kHz): no resampling.
- `SynthFeed` takes every tick's cues under a `Mutex` and applies them at the start of each buffer
  (~10 ms), so no crash is lost; a second of everything at once renders in ~9 ms (the target is
  optimised in Debug too).

## Same sound on web and Mac

The platforms' own nodes (Web Audio's oscillators and filters, AVAudioUnit) would not sound alike,
so the synthesizer is ours, in plain arithmetic: the TypeScript is the reference, the Swift port
computes the same samples, checked by parity fixtures from `01_tools/swiftExport/fixtures.ts`
(`audio.json`: the cues of two cars lapping Monza, off the track, on the kerbs, braking, crashing;
the samples of a run of cues: idle, full revs, a lift's pops, a hard stop, a kerb, grass and gravel,
two crashes, silence). Its noise is a seeded xorshift32, so it is reproducible too. Results
(2026-12-09): the cues and the samples are **bit-identical** (the tests allow 1e-9 and 1e-5).

## Tuning

Every number is in `AUDIO_PARAMS` (`01_packages/audio/src/params.ts`). Tune by ear on the web
(A.1); the Mac follows by parity.
