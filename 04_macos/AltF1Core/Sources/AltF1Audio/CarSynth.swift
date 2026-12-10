import Foundation

/// Filters and wobbles are updated once every this many samples (control rate).
private let controlSamples = 32
private let tau = 2 * Double.pi

/// One crash sounding: its thud, crunch and (a wall's) ring, each fading on its own.
private struct ImpactVoice {
    var thud = 0.0
    var crunch = 0.0
    var ring = 0.0
    /// Seconds since the hit (the thud's falling pitch).
    var age = 0.0
    var thudPhase = 0.0
    var ringPhases: [Double]
    var crunchFilter = Biquad()
}

/// The own car's sound, sample by sample (`synth.ts`, 01_docs/audio.md): the engine, the tyres
/// squealing, the ground off the track and on the kerbs, the crashes. `set` takes each tick's cues;
/// `render` fills the platform's buffers on its audio thread (AVAudioEngine). Deterministic, the
/// web's very samples; no allocation while rendering.
public final class CarSynth {
    private let params: AudioParams
    private let sampleRate: Double
    private let dt: Double
    private var noise: Noise

    // Targets, from the last cues; each smoothed towards per sample.
    private var gateTarget = 0.0
    private var rpmTarget = 0.0
    private var loadTarget = 0.0
    private var squealTarget = 0.0
    private var grassTarget = 0.0
    private var gravelTarget = 0.0
    private var kerbTarget = 0.0
    private var speedTarget = 0.0
    private var volumeTarget = 1.0

    private var gate = 0.0
    private var rpm = 0.0
    private var load = 0.0
    private var squeal = 0.0
    private var grass = 0.0
    private var gravel = 0.0
    private var kerb = 0.0
    private var speed = 0.0
    private var volume = 1.0

    // The engine.
    private var cyclePhase = 0.0
    private var firingPhase = 0.0
    private var firingLevel = 1.0
    private var wobble = 0.0
    private var boost = 0.0
    private var turboPhase = 0.0
    private var liftLeft = 0.0
    private var pop = 0.0
    private var exhaust = Biquad()
    private var popFilter = Biquad()
    // The tyres and the ground.
    private var squealFilter = Biquad()
    private var squealPhase = 0.0
    private var scrubTarget = 0.0
    private var scrub = 0.0
    private var scrubGrain = 0.0
    private var scrubFilter = Biquad()
    private var brown = 0.0
    private var stone = 0.0
    private var kerbPhase = 0.0
    private var ground = Biquad()
    private var hiss = Biquad()
    // The crashes.
    private var voices: [ImpactVoice]

    private var controlLeft = 0
    private let kGate: Double
    private let kRpm: Double
    private let kLoad: Double
    private let kSqueal: Double
    private let kScrub: Double
    private let kGround: Double
    private let kVolume: Double
    private let kBoost: Double
    private let kPop: Double
    private let kStone: Double
    private let kThud: Double
    private let kCrunch: Double
    private let kRing: Double

    public init(sampleRate: Double, params: AudioParams = .baseline, seed: Int = 1) {
        self.params = params
        self.sampleRate = sampleRate
        dt = 1 / sampleRate
        noise = Noise(seed: seed)
        kGate = smoothing(0.08, sampleRate)
        kRpm = smoothing(params.engine.rpmSmoothing, sampleRate)
        kLoad = smoothing(params.engine.loadSmoothing, sampleRate)
        kSqueal = smoothing(params.squeal.smoothing, sampleRate)
        kScrub = smoothing(params.scrub.smoothing, sampleRate)
        kGround = smoothing(params.rumble.smoothing, sampleRate)
        kVolume = smoothing(0.05, sampleRate)
        kBoost = smoothing(0.5, sampleRate)
        kPop = decay(0.012, sampleRate)
        kStone = decay(0.004, sampleRate)
        kThud = decay(params.impact.thudSeconds, sampleRate)
        kCrunch = decay(params.impact.crunchSeconds, sampleRate)
        kRing = decay(params.impact.ringSeconds, sampleRate)
        popFilter.bandpass(900, 1.2, sampleRate)
        ground.lowpass(params.rumble.cutoff, 0.7, sampleRate)
        hiss.lowpass(params.rumble.hissCutoff, 0.7, sampleRate)
        scrubFilter.bandpass(params.scrub.frequency, params.scrub.q, sampleRate)
        var crunchFilter = Biquad()
        crunchFilter.lowpass(params.impact.crunchCutoff, 0.7, sampleRate)
        voices = Array(
            repeating: ImpactVoice(
                ringPhases: Array(repeating: 0, count: params.impact.ringTones.count), crunchFilter: crunchFilter),
            count: params.impact.voices)
    }

    /// The cues of the tick just simulated.
    public func set(_ cues: SoundCues) {
        let engine = params.engine
        if cues.running && loadTarget > 0.5 && cues.load < 0.1 && cues.rpm > engine.popFromRpm {
            liftLeft = engine.popSeconds
        }
        gateTarget = cues.running ? 1 : 0
        if cues.running {
            // A car just out (a start, a reset) starts from its own revs, not from silence's.
            if gate < 0.01 { rpm = cues.rpm }
            rpmTarget = cues.rpm
            loadTarget = cues.load
        }
        squealTarget = cues.squeal
        scrubTarget = cues.scrub
        grassTarget = cues.grass
        gravelTarget = cues.gravel
        kerbTarget = cues.kerb
        speedTarget = cues.speed
        for hit in cues.impacts { strike(hit.level, wall: hit.wall) }
    }

    /// The output level (0..1): 0 silences it smoothly (the sound switched off).
    public func setVolume(_ volume: Double) {
        volumeTarget = volume
    }

    /// Fills `out` with the next samples (mono, −1..1).
    public func render(_ out: UnsafeMutableBufferPointer<Float>) {
        let engine = params.engine
        let squealParams = params.squeal
        let scrubParams = params.scrub
        let rumble = params.rumble
        let impact = params.impact
        let maxRpm = params.gearbox.maxRpm
        let masterGain = params.masterGain
        let sr = sampleRate
        let harmonics = engine.harmonics
        for i in out.indices {
            if controlLeft <= 0 { control() } else { controlLeft -= 1 }

            gate += (gateTarget - gate) * kGate
            rpm += (rpmTarget - rpm) * kRpm
            load += (loadTarget - load) * kLoad
            squeal += (squealTarget - squeal) * kSqueal
            scrub += (scrubTarget - scrub) * kScrub
            grass += (grassTarget - grass) * kGround
            gravel += (gravelTarget - gravel) * kGround
            kerb += (kerbTarget - kerb) * kGround
            speed += (speedTarget - speed) * kGround
            volume += (volumeTarget - volume) * kVolume
            let revs = rpm / maxRpm

            // The engine: the four-stroke cycle's harmonics, each firing a little stronger or
            // weaker, the rasp of each firing, through the exhaust.
            let step = ((rpm / 120) * (1 + wobble)) / sr
            cyclePhase += step
            cyclePhase -= cyclePhase.rounded(.down)
            firingPhase += step * engine.cylinders
            if firingPhase >= 1 {
                firingPhase -= firingPhase.rounded(.down)
                firingLevel = 1 + engine.roughness * noise.next()
            }
            var tone = 0.0
            for h in 0..<harmonics.count {
                tone += harmonics[h] * sin(tau * Double(h + 1) * cyclePhase)
            }
            let pulse = pow(0.5 + 0.5 * cos(tau * firingPhase), engine.pulseSharpness)
            let rasp = noise.next() * pulse * engine.rasp * (0.3 + 0.7 * load)
            let body = exhaust.process((tone * 0.45 + rasp) * firingLevel)
            let pull = engine.gainCoast + (engine.gainLoad - engine.gainCoast) * load
            var engineOut = body * pull * (0.55 + 0.45 * revs)

            boost += (load * revs - boost) * kBoost
            turboPhase += (engine.turboLow + (engine.turboHigh - engine.turboLow) * revs) / sr
            turboPhase -= turboPhase.rounded(.down)
            engineOut += sin(tau * turboPhase) * engine.turboGain * boost

            // Lifting off at high revs: pops and crackles in the exhaust.
            if liftLeft > 0 {
                liftLeft -= dt
                let chance = (engine.popRate / sr) * (liftLeft / engine.popSeconds)
                if noise.unit() < chance { pop = 0.5 + 0.5 * noise.unit() }
            }
            pop *= kPop
            engineOut += popFilter.process(noise.next() * pop) * engine.popGain * 4

            // The tyres: a hard stop's squeal (noise in a narrow, wobbling band), a fast corner's
            // scrape (noise in a wide, low band, broken into grains).
            let squealOut = squealFilter.process(noise.next()) * squeal * squealParams.gain
            let tyres = squealOut + scrubFilter.process(noise.next() * scrubGrain) * scrub * scrubParams.gain

            // The ground: a low roar on grass and gravel, the kerbs' knocks, stones on the floor;
            // and above the roar, what small speakers play: the kerbs' rattle, the grass's and
            // gravel's hiss.
            brown = (brown + 0.02 * noise.next()) / 1.02
            kerbPhase += speed / rumble.kerbStripe / sr
            kerbPhase -= kerbPhase.rounded(.down)
            let knock = pow(0.5 + 0.5 * cos(tau * kerbPhase), rumble.kerbSharpness)
            let bumps = (knock - 0.25) * kerb * rumble.kerbGain * 2
            let roar = brown * (grass * rumble.grassGain + gravel * rumble.gravelGain)
            var groundOut = ground.process(roar * 4 + bumps)
            let grit = kerb * knock * rumble.kerbRattle + grass * rumble.grassHiss + gravel * rumble.gravelHiss
            groundOut += hiss.process(noise.next() * grit)
            if noise.unit() < (gravel * rumble.stoneRate) / sr {
                stone = 0.4 + 0.6 * noise.unit()
            }
            stone *= kStone
            groundOut += noise.next() * stone * rumble.stoneGain

            // The crashes.
            var crashes = 0.0
            for v in 0..<voices.count {
                if voices[v].thud < 1e-4 && voices[v].crunch < 1e-4 && voices[v].ring < 1e-4 { continue }
                voices[v].age += dt
                let pitch = impact.thudTo + (impact.thudFrom - impact.thudTo) * exp(-voices[v].age / 0.08)
                voices[v].thudPhase += pitch / sr
                voices[v].thudPhase -= voices[v].thudPhase.rounded(.down)
                crashes += sin(tau * voices[v].thudPhase) * voices[v].thud * impact.thudGain
                crashes += voices[v].crunchFilter.process(noise.next()) * voices[v].crunch * impact.crunchGain
                for t in 0..<impact.ringTones.count {
                    let phase = voices[v].ringPhases[t] + impact.ringTones[t] / sr
                    voices[v].ringPhases[t] = phase - phase.rounded(.down)
                    crashes += sin(tau * voices[v].ringPhases[t]) * voices[v].ring * impact.ringGain
                }
                voices[v].thud *= kThud
                voices[v].crunch *= kCrunch
                voices[v].ring *= kRing
            }

            let mix = (engineOut + tyres) * gate + groundOut + crashes
            out[i] = Float(tanh(mix * masterGain) * volume)
        }
    }

    /// Once per control block: the exhaust opening with load and revs, the tyres' wobble and grains,
    /// the pitch's drift.
    private func control() {
        let engine = params.engine
        let sr = sampleRate
        controlLeft = controlSamples - 1
        let revs = min(rpm / params.gearbox.maxRpm, 1)
        exhaust.lowpass(engine.cutoffLow + (engine.cutoffHigh - engine.cutoffLow) * load * revs, 0.9, sr)
        squealPhase += (params.squeal.wobbleRate * Double(controlSamples)) / sr
        squealPhase -= squealPhase.rounded(.down)
        squealFilter.bandpass(
            params.squeal.frequency + params.squeal.wobbleDepth * sin(tau * squealPhase), params.squeal.q, sr)
        scrubGrain = 1 - params.scrub.grain * noise.unit()
        wobble += (noise.next() * engine.pitchWobble - wobble) * 0.1
    }

    /// A crash: the quietest voice (a free one, or the one fading the most) sounds it.
    private func strike(_ level: Double, wall: Bool) {
        var quietest = 0
        for v in voices.indices where voices[v].thud < voices[quietest].thud { quietest = v }
        voices[quietest].thud = level
        voices[quietest].crunch = level
        voices[quietest].ring = wall ? level : 0
        voices[quietest].age = 0
        voices[quietest].thudPhase = 0
    }
}
