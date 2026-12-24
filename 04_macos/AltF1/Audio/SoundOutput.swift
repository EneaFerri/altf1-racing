import AVFoundation
import AltF1Audio
import Synchronization
#if os(macOS)
    import AppKit
#else
    import UIKit
#endif

/// The synthesizer on the audio thread: the cues of each tick and the volume, handed over under a
/// lock and applied at the start of each buffer, so a crash between two buffers is never lost.
nonisolated final class SynthFeed: @unchecked Sendable {
    /// Cues kept while nothing plays them (the engine paused): only the newest.
    private static let maxPending = 32

    private struct Pending {
        var cues: [SoundCues] = []
        var volume: Double?
    }

    private let synth: CarSynth
    private let pending = Mutex(Pending())

    init(sampleRate: Double) {
        synth = CarSynth(sampleRate: sampleRate)
        pending.withLock { $0.cues.reserveCapacity(Self.maxPending) }
    }

    func send(_ cues: SoundCues) {
        pending.withLock {
            if $0.cues.count >= Self.maxPending { $0.cues.removeFirst() }
            $0.cues.append(cues)
        }
    }

    func setVolume(_ volume: Double) {
        pending.withLock { $0.volume = volume }
    }

    /// On the audio thread.
    func render(_ out: UnsafeMutableBufferPointer<Float>) {
        pending.withLock {
            if let volume = $0.volume { synth.setVolume(volume) }
            $0.volume = nil
            for cues in $0.cues { synth.set(cues) }
            $0.cues.removeAll(keepingCapacity: true)
        }
        synth.render(out)
    }
}

/// The app's sound output (A.2, 01_docs/audio.md): one `AVAudioEngine` playing the synthesizer
/// through an `AVAudioSourceNode`, at the device's own rate. Runs while a race is on screen;
/// paused in the menus and while the app is hidden or its window in the Dock (the race's ticks
/// stop, the sound with them instead of droning on). On iOS (I.1) an ambient session: it mixes
/// with other apps' sound and the silent switch mutes it; paused in the background.
final class SoundOutput {
    static let shared = SoundOutput()

    /// How long after the last race closes the engine is paused (s): the sound fades out first.
    private static let pauseDelay = 0.5

    private let engine = AVAudioEngine()
    private var feed: SynthFeed?
    /// Races open (one at a time; a new one may open before the old one closes).
    private var users = 0
    private var hidden = false
    private var observers: [NSObjectProtocol] = []

    private init() {
        let center = NotificationCenter.default
        let watch = { [weak self] (name: Notification.Name, hidden: Bool) in
            self?.observers.append(
                center.addObserver(forName: name, object: nil, queue: .main) { _ in
                    MainActor.assumeIsolated {
                        self?.hidden = hidden
                        self?.update()
                    }
                })
        }
        #if os(macOS)
            watch(NSApplication.didHideNotification, true)
            watch(NSApplication.didUnhideNotification, false)
            watch(NSWindow.didMiniaturizeNotification, true)
            watch(NSWindow.didDeminiaturizeNotification, false)
        #else
            try? AVAudioSession.sharedInstance().setCategory(.ambient)
            watch(UIApplication.didEnterBackgroundNotification, true)
            watch(UIApplication.willEnterForegroundNotification, false)
            // A call or an alarm stops the engine: start it again once it is over.
            observers.append(
                center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { _ in
                    MainActor.assumeIsolated { self.update() }
                })
        #endif
        // A device switched (headphones in or out) stops the engine: start it again.
        observers.append(
            center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { _ in
                MainActor.assumeIsolated { self.update() }
            })
    }

    /// A race starts: the synthesizer's feed (nil with no audio device).
    func open() -> SynthFeed? {
        users += 1
        let feed = self.feed ?? makeFeed()
        update()
        return feed
    }

    /// A race ends: silence, then the engine paused unless another race opened meanwhile.
    func close() {
        feed?.send(.silent)
        users = max(users - 1, 0)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.pauseDelay) { [weak self] in
            self?.update()
        }
    }

    private func makeFeed() -> SynthFeed? {
        let rate = engine.outputNode.outputFormat(forBus: 0).sampleRate
        guard rate > 0, let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else { return nil }
        let feed = SynthFeed(sampleRate: rate)
        let node = Self.sourceNode(feed, format)
        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: format)
        self.feed = feed
        return feed
    }

    /// Built outside the main actor: AVAudioEngine calls its block on the audio thread.
    private nonisolated static func sourceNode(_ feed: SynthFeed, _ format: AVAudioFormat) -> AVAudioSourceNode {
        AVAudioSourceNode(format: format) { _, _, frameCount, audioBufferList in
            let buffers = UnsafeMutableAudioBufferListPointer(audioBufferList)
            guard let data = buffers.first?.mData else { return noErr }
            let out = UnsafeMutableBufferPointer(start: data.assumingMemoryBound(to: Float.self), count: Int(frameCount))
            feed.render(out)
            return noErr
        }
    }

    private func update() {
        guard feed != nil else { return }
        let wanted = users > 0 && !hidden
        if wanted && !engine.isRunning {
            #if os(iOS)
                try? AVAudioSession.sharedInstance().setActive(true)
            #endif
            try? engine.start()
        } else if !wanted && engine.isRunning {
            engine.pause()
        }
    }
}
