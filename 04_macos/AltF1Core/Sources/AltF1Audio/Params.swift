/// Every tunable number of the game's sound (`01_packages/audio/src/params.ts`, 01_docs/audio.md):
/// the gearbox and the engine's revs, what makes each sound start, and the synthesis. The web's
/// numbers, so both play the same sound.
public struct AudioParams: Sendable {
    public var gearbox: GearboxParams
    public var cues: CueParams
    public var engine: EngineSoundParams
    public var squeal: SquealParams
    public var scrub: ScrubParams
    public var rumble: RumbleParams
    public var impact: ImpactParams
    /// The whole mix before the volume (linear).
    public var masterGain: Double

    public static let baseline = AudioParams(
        gearbox: GearboxParams(
            // A real F1 car's gear speeds, to the game's top speed.
            gearTopSpeeds: [28, 39, 49, 58, 68, 76, 85, 97], maxRpm: 12_500, idleRpm: 4_000,
            launchRpm: 9_000, upshiftAt: 0.97, downshiftAt: 0.7, shiftCutTicks: 3),
        cues: CueParams(
            brakeSquealFrom: 0.6, brakeSquealFull: 0.9, brakeSquealSpeed: 45, brakeSquealSpeedFull: 62,
            scrubFrom: 3, scrubFull: 10, scrubSpeed: 50, scrubSpeedFull: 70, rumbleFullSpeed: 30,
            impactFull: 25, impactFrom: 1),
        engine: EngineSoundParams(
            cylinders: 6, harmonics: [0.55, 0.4, 0.6, 0.35, 0.25, 1, 0.2, 0.15, 0.3, 0.08, 0.05, 0.25],
            roughness: 0.35, rasp: 0.35, pulseSharpness: 6, cutoffLow: 400, cutoffHigh: 2_600,
            gainCoast: 0.3, gainLoad: 1, turboLow: 2_400, turboHigh: 6_200, turboGain: 0.025,
            pitchWobble: 0.004, popFromRpm: 7_000, popSeconds: 0.7, popRate: 22, popGain: 0.5,
            rpmSmoothing: 0.025, loadSmoothing: 0.04),
        squeal: SquealParams(frequency: 1_150, q: 7, wobbleDepth: 70, wobbleRate: 6.5, gain: 2.2, smoothing: 0.08),
        scrub: ScrubParams(frequency: 650, q: 1.4, grain: 0.8, gain: 1.4, smoothing: 0.12),
        rumble: RumbleParams(
            cutoff: 260, grassGain: 1.1, gravelGain: 1.5, stoneRate: 260, stoneGain: 0.7, kerbStripe: 1,
            kerbGain: 0.45, kerbSharpness: 6, kerbRattle: 0.5, hissCutoff: 1_400, grassHiss: 0.12,
            gravelHiss: 0.2, smoothing: 0.05),
        impact: ImpactParams(
            voices: 3, thudFrom: 140, thudTo: 45, thudSeconds: 0.35, thudGain: 1.2, crunchCutoff: 2_800,
            crunchSeconds: 0.22, crunchGain: 0.9, ringTones: [430, 1_170], ringSeconds: 0.45, ringGain: 0.12),
        masterGain: 0.5)
}

public struct GearboxParams: Sendable {
    /// The top speed of each gear (m/s), 1st to 8th: at it the engine is at `maxRpm`.
    public var gearTopSpeeds: [Double]
    public var maxRpm: Double
    public var idleRpm: Double
    /// Revs the clutch lets the throttle reach at walking speed in 1st.
    public var launchRpm: Double
    /// Up a gear past this share of its top speed.
    public var upshiftAt: Double
    /// Down a gear below this share of the lower gear's top speed.
    public var downshiftAt: Double
    /// Ticks the power is cut by a shift.
    public var shiftCutTicks: Int
}

public struct CueParams: Sendable {
    /// The squeal: brake pressure from/full, and the speed (m/s) from/full.
    public var brakeSquealFrom: Double
    public var brakeSquealFull: Double
    public var brakeSquealSpeed: Double
    public var brakeSquealSpeedFull: Double
    /// The scrub: sideways speed (m/s) from/full, and the speed (m/s) from/full.
    public var scrubFrom: Double
    public var scrubFull: Double
    public var scrubSpeed: Double
    public var scrubSpeedFull: Double
    /// Off the track and on the kerbs: full from this speed (m/s).
    public var rumbleFullSpeed: Double
    /// A crash's strength (m/s) at full level, and the least heard.
    public var impactFull: Double
    public var impactFrom: Double
}

public struct EngineSoundParams: Sendable {
    public var cylinders: Double
    /// The four-stroke cycle's harmonics' levels (the firings are the `cylinders`-th).
    public var harmonics: [Double]
    /// How much each firing's level varies (0..1).
    public var roughness: Double
    /// Each firing's rasp (noise).
    public var rasp: Double
    public var pulseSharpness: Double
    /// The exhaust's lowpass (Hz): coasting at low revs … full load at the top.
    public var cutoffLow: Double
    public var cutoffHigh: Double
    public var gainCoast: Double
    public var gainLoad: Double
    /// The turbo's whistle (Hz) from low to top revs, and its level.
    public var turboLow: Double
    public var turboHigh: Double
    public var turboGain: Double
    /// The pitch's drift (share).
    public var pitchWobble: Double
    /// Lifting off above these revs: pops for this long (s), this many a second.
    public var popFromRpm: Double
    public var popSeconds: Double
    public var popRate: Double
    public var popGain: Double
    /// How fast the revs and the load follow their cues (s).
    public var rpmSmoothing: Double
    public var loadSmoothing: Double
}

public struct SquealParams: Sendable {
    public var frequency: Double
    public var q: Double
    public var wobbleDepth: Double
    public var wobbleRate: Double
    public var gain: Double
    public var smoothing: Double
}

public struct ScrubParams: Sendable {
    public var frequency: Double
    public var q: Double
    /// How much the scrape is broken into grains (0..1).
    public var grain: Double
    public var gain: Double
    public var smoothing: Double
}

public struct RumbleParams: Sendable {
    /// The roar's lowpass (Hz) and its level on grass and gravel.
    public var cutoff: Double
    public var grassGain: Double
    public var gravelGain: Double
    /// Stones on the floor: this many a second at full gravel, this loud.
    public var stoneRate: Double
    public var stoneGain: Double
    /// The kerb's stripes (m): one knock each.
    public var kerbStripe: Double
    public var kerbGain: Double
    public var kerbSharpness: Double
    public var kerbRattle: Double
    /// The hiss's lowpass (Hz) and its level on grass and gravel.
    public var hissCutoff: Double
    public var grassHiss: Double
    public var gravelHiss: Double
    public var smoothing: Double
}

public struct ImpactParams: Sendable {
    /// Crashes sounding at once.
    public var voices: Int
    /// The thud's pitch falls from/to (Hz), fading in `thudSeconds`.
    public var thudFrom: Double
    public var thudTo: Double
    public var thudSeconds: Double
    public var thudGain: Double
    public var crunchCutoff: Double
    public var crunchSeconds: Double
    public var crunchGain: Double
    /// A wall's ring (Hz).
    public var ringTones: [Double]
    public var ringSeconds: Double
    public var ringGain: Double
}
