import type { SoundCues } from './cues';
import { Biquad, decay, Noise, smoothing } from './dsp';
import { AUDIO_PARAMS, type AudioParams } from './params';

/** Filters and wobbles are updated once every this many samples (control rate). */
const CONTROL_SAMPLES = 32;
const TAU = 2 * Math.PI;

/** One crash sounding: its thud, crunch and (a wall's) ring, each fading on its own. */
interface ImpactVoice {
  thud: number;
  crunch: number;
  ring: number;
  /** Seconds since the hit (the thud's falling pitch). */
  age: number;
  thudPhase: number;
  ringPhases: number[];
  readonly crunchFilter: Biquad;
}

/**
 * The own car's sound, sample by sample (01_docs/audio.md): the engine, the tyres squealing, the
 * ground off the track and on the kerbs, the crashes. `set` takes each tick's cues; `render`
 * fills the platform's buffers on its audio thread (web: an AudioWorklet; Mac: AVAudioEngine).
 * Deterministic, no allocation while rendering.
 */
export class CarSynth {
  private readonly params: AudioParams;
  private readonly sampleRate: number;
  private readonly dt: number;
  private readonly noise: Noise;

  // Targets, from the last cues; each smoothed towards per sample.
  private gateTarget = 0;
  private rpmTarget = 0;
  private loadTarget = 0;
  private squealTarget = 0;
  private grassTarget = 0;
  private gravelTarget = 0;
  private kerbTarget = 0;
  private speedTarget = 0;
  private volumeTarget = 1;

  private gate = 0;
  private rpm = 0;
  private load = 0;
  private squeal = 0;
  private grass = 0;
  private gravel = 0;
  private kerb = 0;
  private speed = 0;
  private volume = 1;

  // The engine.
  private cyclePhase = 0;
  private firingPhase = 0;
  private firingLevel = 1;
  private wobble = 0;
  private boost = 0;
  private turboPhase = 0;
  private liftLeft = 0;
  private pop = 0;
  private readonly exhaust = new Biquad();
  private readonly popFilter = new Biquad();
  // The tyres and the ground.
  private readonly squealFilter = new Biquad();
  private squealPhase = 0;
  private scrubTarget = 0;
  private scrub = 0;
  private scrubGrain = 0;
  private readonly scrubFilter = new Biquad();
  private brown = 0;
  private stone = 0;
  private kerbPhase = 0;
  private readonly ground = new Biquad();
  private readonly hiss = new Biquad();
  // The crashes.
  private readonly voices: ImpactVoice[];

  private controlLeft = 0;
  private readonly k: {
    readonly gate: number;
    readonly rpm: number;
    readonly load: number;
    readonly squeal: number;
    readonly scrub: number;
    readonly ground: number;
    readonly volume: number;
    readonly boost: number;
    readonly pop: number;
    readonly stone: number;
    readonly thud: number;
    readonly crunch: number;
    readonly ring: number;
  };

  constructor(sampleRate: number, params: AudioParams = AUDIO_PARAMS, seed = 1) {
    this.params = params;
    this.sampleRate = sampleRate;
    this.dt = 1 / sampleRate;
    this.noise = new Noise(seed);
    const { engine, squeal, scrub, rumble, impact } = params;
    this.k = {
      gate: smoothing(0.08, sampleRate),
      rpm: smoothing(engine.rpmSmoothing, sampleRate),
      load: smoothing(engine.loadSmoothing, sampleRate),
      squeal: smoothing(squeal.smoothing, sampleRate),
      scrub: smoothing(scrub.smoothing, sampleRate),
      ground: smoothing(rumble.smoothing, sampleRate),
      volume: smoothing(0.05, sampleRate),
      boost: smoothing(0.5, sampleRate),
      pop: decay(0.012, sampleRate),
      stone: decay(0.004, sampleRate),
      thud: decay(impact.thudSeconds, sampleRate),
      crunch: decay(impact.crunchSeconds, sampleRate),
      ring: decay(impact.ringSeconds, sampleRate),
    };
    this.popFilter.bandpass(900, 1.2, sampleRate);
    this.ground.lowpass(rumble.cutoff, 0.7, sampleRate);
    this.hiss.lowpass(rumble.hissCutoff, 0.7, sampleRate);
    this.scrubFilter.bandpass(scrub.frequency, scrub.q, sampleRate);
    this.voices = Array.from({ length: impact.voices }, () => {
      const crunchFilter = new Biquad();
      crunchFilter.lowpass(impact.crunchCutoff, 0.7, sampleRate);
      return {
        thud: 0,
        crunch: 0,
        ring: 0,
        age: 0,
        thudPhase: 0,
        ringPhases: impact.ringTones.map(() => 0),
        crunchFilter,
      };
    });
  }

  /** The cues of the tick just simulated. */
  set(cues: SoundCues): void {
    const { engine } = this.params;
    if (cues.running && this.loadTarget > 0.5 && cues.load < 0.1 && cues.rpm > engine.popFromRpm) {
      this.liftLeft = engine.popSeconds;
    }
    this.gateTarget = cues.running ? 1 : 0;
    if (cues.running) {
      // A car just out (a start, a reset) starts from its own revs, not from silence's.
      if (this.gate < 0.01) this.rpm = cues.rpm;
      this.rpmTarget = cues.rpm;
      this.loadTarget = cues.load;
    }
    this.squealTarget = cues.squeal;
    this.scrubTarget = cues.scrub;
    this.grassTarget = cues.grass;
    this.gravelTarget = cues.gravel;
    this.kerbTarget = cues.kerb;
    this.speedTarget = cues.speed;
    for (const hit of cues.impacts) this.strike(hit.level, hit.wall);
  }

  /** The output level (0..1): 0 silences it smoothly (the sound switched off). */
  setVolume(volume: number): void {
    this.volumeTarget = volume;
  }

  /** Fills `out[from..<to]` with the next samples (mono, −1..1). */
  render(out: Float32Array, from = 0, to = out.length): void {
    const { engine, squeal, scrub, rumble, impact, gearbox, masterGain } = this.params;
    const sr = this.sampleRate;
    const k = this.k;
    const harmonics = engine.harmonics;
    for (let i = from; i < to; i++) {
      if (this.controlLeft-- <= 0) this.control();

      this.gate += (this.gateTarget - this.gate) * k.gate;
      this.rpm += (this.rpmTarget - this.rpm) * k.rpm;
      this.load += (this.loadTarget - this.load) * k.load;
      this.squeal += (this.squealTarget - this.squeal) * k.squeal;
      this.scrub += (this.scrubTarget - this.scrub) * k.scrub;
      this.grass += (this.grassTarget - this.grass) * k.ground;
      this.gravel += (this.gravelTarget - this.gravel) * k.ground;
      this.kerb += (this.kerbTarget - this.kerb) * k.ground;
      this.speed += (this.speedTarget - this.speed) * k.ground;
      this.volume += (this.volumeTarget - this.volume) * k.volume;
      const revs = this.rpm / gearbox.maxRpm;

      // The engine: the four-stroke cycle's harmonics, each firing a little stronger or weaker,
      // the rasp of each firing, through the exhaust.
      const step = ((this.rpm / 120) * (1 + this.wobble)) / sr;
      this.cyclePhase += step;
      this.cyclePhase -= Math.floor(this.cyclePhase);
      this.firingPhase += step * engine.cylinders;
      if (this.firingPhase >= 1) {
        this.firingPhase -= Math.floor(this.firingPhase);
        this.firingLevel = 1 + engine.roughness * this.noise.next();
      }
      let tone = 0;
      for (let h = 0; h < harmonics.length; h++) {
        tone += harmonics[h]! * Math.sin(TAU * (h + 1) * this.cyclePhase);
      }
      const pulse = Math.pow(0.5 + 0.5 * Math.cos(TAU * this.firingPhase), engine.pulseSharpness);
      const rasp = this.noise.next() * pulse * engine.rasp * (0.3 + 0.7 * this.load);
      const body = this.exhaust.process((tone * 0.45 + rasp) * this.firingLevel);
      const pull = engine.gainCoast + (engine.gainLoad - engine.gainCoast) * this.load;
      let engineOut = body * pull * (0.55 + 0.45 * revs);

      this.boost += (this.load * revs - this.boost) * k.boost;
      this.turboPhase += (engine.turboLow + (engine.turboHigh - engine.turboLow) * revs) / sr;
      this.turboPhase -= Math.floor(this.turboPhase);
      engineOut += Math.sin(TAU * this.turboPhase) * engine.turboGain * this.boost;

      // Lifting off at high revs: pops and crackles in the exhaust.
      if (this.liftLeft > 0) {
        this.liftLeft -= this.dt;
        const chance = (engine.popRate / sr) * (this.liftLeft / engine.popSeconds);
        if (this.noise.unit() < chance) this.pop = 0.5 + 0.5 * this.noise.unit();
      }
      this.pop *= k.pop;
      engineOut += this.popFilter.process(this.noise.next() * this.pop) * engine.popGain * 4;

      // The tyres: a hard stop's squeal (noise in a narrow, wobbling band), a fast corner's scrape
      // (noise in a wide, low band, broken into grains).
      const tyres =
        this.squealFilter.process(this.noise.next()) * this.squeal * squeal.gain +
        this.scrubFilter.process(this.noise.next() * this.scrubGrain) * this.scrub * scrub.gain;

      // The ground: a low roar on grass and gravel, the kerbs' knocks, stones on the floor; and
      // above the roar, what small speakers play: the kerbs' rattle, the grass's and gravel's hiss.
      this.brown = (this.brown + 0.02 * this.noise.next()) / 1.02;
      this.kerbPhase += this.speed / rumble.kerbStripe / sr;
      this.kerbPhase -= Math.floor(this.kerbPhase);
      const knock = Math.pow(0.5 + 0.5 * Math.cos(TAU * this.kerbPhase), rumble.kerbSharpness);
      const bumps = (knock - 0.25) * this.kerb * rumble.kerbGain * 2;
      const roar = this.brown * (this.grass * rumble.grassGain + this.gravel * rumble.gravelGain);
      let groundOut = this.ground.process(roar * 4 + bumps);
      const grit =
        this.kerb * knock * rumble.kerbRattle +
        this.grass * rumble.grassHiss +
        this.gravel * rumble.gravelHiss;
      groundOut += this.hiss.process(this.noise.next() * grit);
      if (this.noise.unit() < (this.gravel * rumble.stoneRate) / sr) {
        this.stone = 0.4 + 0.6 * this.noise.unit();
      }
      this.stone *= k.stone;
      groundOut += this.noise.next() * this.stone * rumble.stoneGain;

      // The crashes.
      let crashes = 0;
      for (let v = 0; v < this.voices.length; v++) {
        const voice = this.voices[v]!;
        if (voice.thud < 1e-4 && voice.crunch < 1e-4 && voice.ring < 1e-4) continue;
        voice.age += this.dt;
        const pitch =
          impact.thudTo + (impact.thudFrom - impact.thudTo) * Math.exp(-voice.age / 0.08);
        voice.thudPhase += pitch / sr;
        voice.thudPhase -= Math.floor(voice.thudPhase);
        crashes += Math.sin(TAU * voice.thudPhase) * voice.thud * impact.thudGain;
        crashes += voice.crunchFilter.process(this.noise.next()) * voice.crunch * impact.crunchGain;
        for (let t = 0; t < voice.ringPhases.length; t++) {
          const phase = voice.ringPhases[t]! + impact.ringTones[t]! / sr;
          voice.ringPhases[t] = phase - Math.floor(phase);
          crashes += Math.sin(TAU * voice.ringPhases[t]!) * voice.ring * impact.ringGain;
        }
        voice.thud *= k.thud;
        voice.crunch *= k.crunch;
        voice.ring *= k.ring;
      }

      const mix = (engineOut + tyres) * this.gate + groundOut + crashes;
      out[i] = Math.tanh(mix * masterGain) * this.volume;
    }
  }

  /**
   * Once per control block: the exhaust opening with load and revs, the tyres' wobble and grains,
   * the pitch's drift.
   */
  private control(): void {
    const { engine, squeal, scrub, gearbox } = this.params;
    const sr = this.sampleRate;
    this.controlLeft = CONTROL_SAMPLES - 1;
    const revs = Math.min(this.rpm / gearbox.maxRpm, 1);
    this.exhaust.lowpass(
      engine.cutoffLow + (engine.cutoffHigh - engine.cutoffLow) * this.load * revs,
      0.9,
      sr,
    );
    this.squealPhase += (squeal.wobbleRate * CONTROL_SAMPLES) / sr;
    this.squealPhase -= Math.floor(this.squealPhase);
    this.squealFilter.bandpass(
      squeal.frequency + squeal.wobbleDepth * Math.sin(TAU * this.squealPhase),
      squeal.q,
      sr,
    );
    this.scrubGrain = 1 - scrub.grain * this.noise.unit();
    this.wobble += (this.noise.next() * engine.pitchWobble - this.wobble) * 0.1;
  }

  /** A crash: the quietest voice (a free one, or the one fading the most) sounds it. */
  private strike(level: number, wall: boolean): void {
    let voice = this.voices[0]!;
    for (const v of this.voices) if (v.thud < voice.thud) voice = v;
    voice.thud = level;
    voice.crunch = level;
    voice.ring = wall ? level : 0;
    voice.age = 0;
    voice.thudPhase = 0;
  }
}
