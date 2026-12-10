import Foundation

// The few signal blocks the synthesizer is made of (`dsp.ts`). Our own, not AVAudioUnit's, so web
// and Mac compute the very same samples (01_docs/audio.md).

/// White noise from a seeded xorshift32: the same sequence on every machine.
struct Noise {
    private var state: UInt32

    init(seed: Int) {
        let s = UInt32(truncatingIfNeeded: seed)
        state = s == 0 ? 1 : s
    }

    /// -1..1.
    mutating func next() -> Double {
        var x = state
        x ^= x << 13
        x ^= x >> 17
        x ^= x << 5
        state = x
        return Double(x) / 2_147_483_648 - 1
    }

    /// 0..1.
    mutating func unit() -> Double { (next() + 1) / 2 }
}

/// How much a one-pole smoother moves each sample to follow its target in `seconds`.
func smoothing(_ seconds: Double, _ sampleRate: Double) -> Double {
    seconds <= 0 ? 1 : 1 - exp(-1 / (seconds * sampleRate))
}

/// A decay per sample that leaves 1/1000 (−60 dB) after `seconds`.
func decay(_ seconds: Double, _ sampleRate: Double) -> Double {
    exp(log(0.001) / (seconds * sampleRate))
}

/// A biquad filter (RBJ's cookbook), direct form I; its coefficients set by `lowpass`/`bandpass`.
struct Biquad {
    private var b0 = 1.0
    private var b1 = 0.0
    private var b2 = 0.0
    private var a1 = 0.0
    private var a2 = 0.0
    private var x1 = 0.0
    private var x2 = 0.0
    private var y1 = 0.0
    private var y2 = 0.0

    mutating func lowpass(_ frequency: Double, _ q: Double, _ sampleRate: Double) {
        let w = angular(frequency, sampleRate)
        let cosW = cos(w)
        let alpha = sin(w) / (2 * q)
        let a0 = 1 + alpha
        b1 = (1 - cosW) / a0
        b0 = b1 / 2
        b2 = b0
        a1 = (-2 * cosW) / a0
        a2 = (1 - alpha) / a0
    }

    /// Peak gain 1 at `frequency`.
    mutating func bandpass(_ frequency: Double, _ q: Double, _ sampleRate: Double) {
        let w = angular(frequency, sampleRate)
        let cosW = cos(w)
        let alpha = sin(w) / (2 * q)
        let a0 = 1 + alpha
        b0 = alpha / a0
        b1 = 0
        b2 = -b0
        a1 = (-2 * cosW) / a0
        a2 = (1 - alpha) / a0
    }

    mutating func process(_ x: Double) -> Double {
        let y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2 = x1
        x1 = x
        y2 = y1
        y1 = y
        return y
    }
}

/// `frequency` in radians per sample, kept below Nyquist.
private func angular(_ frequency: Double, _ sampleRate: Double) -> Double {
    (2 * Double.pi * min(frequency, sampleRate * 0.45)) / sampleRate
}
