import AltF1Audio
import AltF1Core
import Foundation
import Observation

/// The own car's sound in every mode (A.2, the web's `audio/CarAudio.ts`, 01_docs/audio.md): each
/// tick's cues from the state and the player's input (`soundCues`), played by the synthesizer
/// (`CarSynth`) on the audio thread. M switches it on and off (the badge says so); the Mac's own
/// volume sets the loudness. A session makes one, calls `tick` after each step and `stop` when it
/// leaves the screen.
@Observable
final class CarAudio {
    /// How long the badge stays lit after M (s).
    private static let litSeconds = 2.5

    @ObservationIgnored private var memory = CueMemory.new
    @ObservationIgnored private var feed: SynthFeed?
    @ObservationIgnored private var unlit: Task<Void, Never>?
    private(set) var on = SoundSettings.on
    /// Just switched: the badge stands out.
    private(set) var lit = false

    init() {
        feed = SoundOutput.shared.open()
        feed?.setVolume(on ? 1 : 0)
    }

    /// After each tick: the cues of car `id` (nil: silence, e.g. on the results).
    func tick(_ state: GameState?, _ id: CarId, _ input: InputCommand) {
        guard let feed else { return }
        guard let state else {
            memory = .new
            feed.send(.silent)
            return
        }
        let result = soundCues(state, id, input, memory)
        memory = result.memory
        feed.send(result.cues)
    }

    /// M: sound on or off.
    func toggle() {
        on.toggle()
        SoundSettings.on = on
        feed?.setVolume(on ? 1 : 0)
        lit = true
        unlit?.cancel()
        unlit = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.litSeconds))
            if !Task.isCancelled { self?.lit = false }
        }
    }

    /// The race paused (iOS, I.1): silence until the next tick's cues.
    func silence() {
        memory = .new
        feed?.send(.silent)
    }

    /// The race left the screen.
    func stop() {
        guard feed != nil else { return }
        feed = nil
        unlit?.cancel()
        SoundOutput.shared.close()
    }
}
