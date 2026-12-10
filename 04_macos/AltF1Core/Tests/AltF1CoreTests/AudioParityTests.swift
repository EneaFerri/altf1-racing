import Foundation
import Testing

@testable import AltF1Audio
@testable import AltF1Core

/// The own car's sound against the web's (A.2): the cues of each recorded tick, and the
/// synthesizer's samples for the same run of cues.
@Suite struct AudioParityTests {
    private struct CueStep: Decodable {
        let state: GameState
        let id: CarId
        let input: InputCommand
        let memory: CueMemory
    }

    private struct Scene: Decodable {
        let ticks: Int
        let volume: Double
        let cues: SoundCues
    }

    private struct Recording: Decodable {
        let cues: [CueStep]
        let sampleRate: Double
        let scenes: [Scene]
        let samples: [Double]
    }

    @Test func cuesLikeTheWeb() throws {
        let recording = try JSONDecoder().decode(Recording.self, from: Fixture.data("audio"))
        let raw = try #require(try Fixture.json("audio") as? [String: Any])
        let rawSteps = try #require(raw["cues"] as? [[String: Any]])
        var failures: [String] = []
        for (k, step) in recording.cues.enumerated() {
            let result = soundCues(step.state, step.id, step.input, step.memory)
            failures += differences(try Fixture.jsonValue(result.cues), rawSteps[k]["cues"], path: "step \(k)", limit: 4)
            failures += differences(try Fixture.jsonValue(result.memory), rawSteps[k]["next"], path: "step \(k)", limit: 4)
            if failures.count >= 12 { break }
        }
        #expect(recording.cues.count > 100)
        #expect(failures.isEmpty, "\(failures.joined(separator: "\n"))")
    }

    @Test func samplesLikeTheWeb() throws {
        let recording = try JSONDecoder().decode(Recording.self, from: Fixture.data("audio"))
        let synth = CarSynth(sampleRate: recording.sampleRate)
        var block = [Float](repeating: 0, count: 128)
        var samples: [Double] = []
        var left = 0
        var index = 0
        for scene in recording.scenes {
            synth.setVolume(scene.volume)
            for t in 0..<scene.ticks {
                var cues = scene.cues
                if t > 0 { cues.impacts = [] }
                synth.set(cues)
                left += 800
                while left >= 128 {
                    block.withUnsafeMutableBufferPointer { synth.render($0) }
                    for x in block {
                        if index % 4 == 0 { samples.append(Double(x)) }
                        index += 1
                    }
                    left -= 128
                }
            }
        }
        // Float samples; libm's last bits may differ between V8 and Darwin.
        let diffs = differences(samples, recording.samples, path: "samples", tolerance: 1e-5)
        #expect(samples.count == recording.samples.count)
        #expect(diffs.isEmpty, "\(diffs.joined(separator: "\n"))")
        #expect(samples.contains { abs($0) > 0.1 })
    }

    /// One second of a car at full throttle on a kerb, crashing, renders in a small share of a second.
    @Test func rendersFarFasterThanRealTime() {
        let synth = CarSynth(sampleRate: 48_000)
        var cues = SoundCues.silent
        cues.running = true
        cues.rpm = 11_000
        cues.load = 1
        cues.kerb = 1
        cues.speed = 60
        cues.impacts = [ImpactCue(level: 1, wall: true)]
        synth.set(cues)
        var block = [Float](repeating: 0, count: 48_000)
        let clock = ContinuousClock()
        let took = clock.measure { block.withUnsafeMutableBufferPointer { synth.render($0) } }
        #expect(took < .milliseconds(100), "1 s of sound took \(took)")
    }
}
