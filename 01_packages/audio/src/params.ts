/**
 * Every tunable number of the game's sound (A.1, 01_docs/audio.md): the gearbox and the engine's
 * revs, what makes each sound start, and the synthesis. Web and Mac play the same numbers (the
 * Swift port in 04_macos/AltF1Core: AltF1Audio).
 */
export interface AudioParams {
  readonly gearbox: GearboxParams;
  readonly cues: CueParams;
  readonly engine: EngineSoundParams;
  readonly squeal: SquealParams;
  readonly scrub: ScrubParams;
  readonly rumble: RumbleParams;
  readonly impact: ImpactParams;
  /** The whole mix before the volume (linear). */
  readonly masterGain: number;
}

export interface GearboxParams {
  /** The top speed of each gear (m/s), 1st to 8th: at it the engine is at `maxRpm`. */
  readonly gearTopSpeeds: readonly number[];
  /** Engine revs at a gear's top speed. */
  readonly maxRpm: number;
  /** Revs with the car at rest and no throttle. */
  readonly idleRpm: number;
  /** Revs held by the clutch with the throttle down at walking speed (a launch). */
  readonly launchRpm: number;
  /** Up a gear past this share of its top speed. */
  readonly upshiftAt: number;
  /** Down a gear below this share of the lower gear's top speed. */
  readonly downshiftAt: number;
  /** A shift cuts the power for this many ticks (the sound's dip). */
  readonly shiftCutTicks: number;
}

export interface CueParams {
  /**
   * Only a hard stop from a very high speed squeals: brake pressure from `brakeSquealFrom` (full at
   * `brakeSquealFull`, 0..1) and speed from `brakeSquealSpeed` (full at `brakeSquealSpeedFull`, m/s).
   */
  readonly brakeSquealFrom: number;
  readonly brakeSquealFull: number;
  readonly brakeSquealSpeed: number;
  readonly brakeSquealSpeedFull: number;
  /**
   * A fast corner scrubs the tyres, lightly: sideways speed from `scrubFrom` (full at `scrubFull`,
   * m/s), at a speed from `scrubSpeed` (full at `scrubSpeedFull`, m/s). Every corner slides a
   * little in the game (2–9 m/s sideways), so slow ones stay silent.
   */
  readonly scrubFrom: number;
  readonly scrubFull: number;
  readonly scrubSpeed: number;
  readonly scrubSpeedFull: number;
  /** Off the asphalt, the rumble is full at this speed (m/s). */
  readonly rumbleFullSpeed: number;
  /** An impact this hard (closing speed, m/s) is the loudest; softer than `impactFrom`: silent. */
  readonly impactFull: number;
  readonly impactFrom: number;
}

export interface EngineSoundParams {
  /** Cylinders, each firing once per four-stroke cycle (two crank revolutions): a V6. */
  readonly cylinders: number;
  /**
   * Loudness of the four-stroke cycle's harmonics (rpm / 120 and up): the `cylinders`-th is the
   * firing frequency, the lower ones the cylinders' differences, the growl under the note.
   */
  readonly harmonics: readonly number[];
  /** How much each firing's strength varies at random: a tone becomes an engine. */
  readonly roughness: number;
  /** Rasp: noise shaped by each firing pulse, at full load. */
  readonly rasp: number;
  /** How sharp each firing pulse is (higher = shorter, harsher). */
  readonly pulseSharpness: number;
  /** The exhaust's lowpass: cutoff off throttle and at full load and revs (Hz). */
  readonly cutoffLow: number;
  readonly cutoffHigh: number;
  /** Loudness off throttle and at full load. */
  readonly gainCoast: number;
  readonly gainLoad: number;
  /** The turbo's whistle: pitch at no and full revs (Hz), loudness at full boost. */
  readonly turboLow: number;
  readonly turboHigh: number;
  readonly turboGain: number;
  /** Random drift of the pitch (share of it): a real engine never holds one note. */
  readonly pitchWobble: number;
  /** Lifting off above these revs pops and crackles for `popSeconds`, `popRate` a second. */
  readonly popFromRpm: number;
  readonly popSeconds: number;
  readonly popRate: number;
  readonly popGain: number;
  /** How fast the revs and the load follow the cues (s). */
  readonly rpmSmoothing: number;
  readonly loadSmoothing: number;
}

export interface SquealParams {
  /** The tyres' band (Hz), its sharpness (Q) and its wobble (Hz either side, times a second). */
  readonly frequency: number;
  readonly q: number;
  readonly wobbleDepth: number;
  readonly wobbleRate: number;
  readonly gain: number;
  readonly smoothing: number;
}

export interface ScrubParams {
  /** A wide, low band (Hz, Q) of noise, broken into grains: a scrape, not a whistle. */
  readonly frequency: number;
  readonly q: number;
  /** Each grain's level varies at random this much (0..1). */
  readonly grain: number;
  readonly gain: number;
  readonly smoothing: number;
}

export interface RumbleParams {
  /** The ground's low roar: lowpass cutoff (Hz) and loudness on grass and on gravel. */
  readonly cutoff: number;
  readonly grassGain: number;
  readonly gravelGain: number;
  /** Stones hitting the floor on gravel: how many a second at full speed, how loud. */
  readonly stoneRate: number;
  readonly stoneGain: number;
  /** A kerb's stripes under the tyres: their length (m) and the bumps' loudness. */
  readonly kerbStripe: number;
  readonly kerbGain: number;
  /** Each stripe's sharpness (higher = a shorter knock) and the rattle it shakes out of the car. */
  readonly kerbSharpness: number;
  readonly kerbRattle: number;
  /**
   * The part small speakers play (above the roar's lowpass): a lowpass cutoff (Hz) for the kerb's
   * rattle and the hiss of the grass and the gravel under the tyres, and the hiss's loudness.
   */
  readonly hissCutoff: number;
  readonly grassHiss: number;
  readonly gravelHiss: number;
  readonly smoothing: number;
}

export interface ImpactParams {
  /** At most this many crashes sound at once (the oldest gives way). */
  readonly voices: number;
  /** The thud: start and end pitch (Hz), how long it rings (s), loudness. */
  readonly thudFrom: number;
  readonly thudTo: number;
  readonly thudSeconds: number;
  readonly thudGain: number;
  /** The crunch of carbon: noise through a lowpass (Hz), how long (s), loudness. */
  readonly crunchCutoff: number;
  readonly crunchSeconds: number;
  readonly crunchGain: number;
  /** A wall rings a little (steel): its two tones (Hz), how long (s), loudness. */
  readonly ringTones: readonly number[];
  readonly ringSeconds: number;
  readonly ringGain: number;
}

export const AUDIO_PARAMS: AudioParams = {
  gearbox: {
    // A real F1 car's gear speeds (≈ 100, 140, 175, 210, 245, 275, 305, 345 km/h), to the
    // game's top speed (CAR_PARAMS.maxSpeed 95 m/s).
    gearTopSpeeds: [28, 39, 49, 58, 68, 76, 85, 97],
    maxRpm: 12_500,
    idleRpm: 4_000,
    launchRpm: 9_000,
    upshiftAt: 0.97,
    downshiftAt: 0.7,
    shiftCutTicks: 3,
  },
  cues: {
    brakeSquealFrom: 0.6,
    brakeSquealFull: 0.9,
    brakeSquealSpeed: 45,
    brakeSquealSpeedFull: 62,
    scrubFrom: 3,
    scrubFull: 10,
    scrubSpeed: 50,
    scrubSpeedFull: 70,
    rumbleFullSpeed: 30,
    impactFull: 25,
    impactFrom: 1,
  },
  engine: {
    cylinders: 6,
    harmonics: [0.55, 0.4, 0.6, 0.35, 0.25, 1, 0.2, 0.15, 0.3, 0.08, 0.05, 0.25],
    roughness: 0.35,
    rasp: 0.35,
    pulseSharpness: 6,
    cutoffLow: 400,
    cutoffHigh: 2_600,
    gainCoast: 0.3,
    gainLoad: 1,
    turboLow: 2_400,
    turboHigh: 6_200,
    turboGain: 0.025,
    pitchWobble: 0.004,
    popFromRpm: 7_000,
    popSeconds: 0.7,
    popRate: 22,
    popGain: 0.5,
    rpmSmoothing: 0.025,
    loadSmoothing: 0.04,
  },
  squeal: {
    frequency: 1_150,
    q: 7,
    wobbleDepth: 70,
    wobbleRate: 6.5,
    gain: 2.2,
    smoothing: 0.08,
  },
  scrub: {
    frequency: 650,
    q: 1.4,
    grain: 0.8,
    gain: 1.4,
    smoothing: 0.12,
  },
  rumble: {
    cutoff: 260,
    grassGain: 1.1,
    gravelGain: 1.5,
    stoneRate: 260,
    stoneGain: 0.7,
    kerbStripe: 1,
    kerbGain: 0.45,
    kerbSharpness: 6,
    kerbRattle: 0.5,
    hissCutoff: 1_400,
    grassHiss: 0.12,
    gravelHiss: 0.2,
    smoothing: 0.05,
  },
  impact: {
    voices: 3,
    thudFrom: 140,
    thudTo: 45,
    thudSeconds: 0.35,
    thudGain: 1.2,
    crunchCutoff: 2_800,
    crunchSeconds: 0.22,
    crunchGain: 0.9,
    ringTones: [430, 1_170],
    ringSeconds: 0.45,
    ringGain: 0.12,
  },
  masterGain: 0.5,
};
