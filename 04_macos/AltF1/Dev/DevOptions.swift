#if DEBUG
    import AltF1Core
    import RealityKit
    import AppKit

    /// Debug builds only: start straight into a race, drive it by itself and save snapshots of the
    /// 3D view, to check the look without a person at the keys (01_docs/macos.md#dev-options).
    ///
    /// - `ALTF1_START=<circuit id>`: open that circuit's Test session at launch (e.g. `monza`).
    /// - `ALTF1_MODE=timeTrial` or `grandPrix`: that mode instead of Test; for the Grand Prix
    ///   `ALTF1_TEAM=<team id>` and `ALTF1_WEATHER=rain|variable`, and `ALTF1_GP=<frame>:<key>,…` presses its
    ///   keys at those frames (`confirm`, `start<laps>`).
    /// - `ALTF1_AUTOPILOT=1`: a simple driver follows the centreline; `=<m/s>`: until it is that fast, then
    ///   steers flat out into the barriers, for a real crash.
    /// - `ALTF1_CAMERA=pov`: start in first person; `orbit:<deg>:<m>:<m>`: look at the car from that
    ///   angle round it (0 = from behind, 90 = its right side), distance and height.
    /// - `ALTF1_SNAPSHOTS=120,900`: save the view at those frames to the app's temporary folder.
    /// - `ALTF1_TOUR=<lap>[:<m>[:<m>]],…`: snapshots without the HUD from round the circuit, whatever
    ///   the car does: at that share of the lap (0…1), that high (default 2.6 m), looking down the
    ///   road; with a third number, from that far to the road's right (− left), looking at it; with
    ///   `pit` before it, at that share of the pit lane (a Grand Prix's). Named after the circuit, so
    ///   several circuits can be toured at once.
    /// - `ALTF1_QUIT=1`: quit after the last snapshot.
    /// - `ALTF1_ONLINE=<address>,<nickname>,<practice|grandPrix>,<circuit name>`: join that server
    ///   and enter that room at launch (online, X.7).
    /// - `ALTF1_DAMAGE=<fw>,<rw>,<fl>,<fr>,<rl>,<rr>`: every car drawn with that damage (0…1), from
    ///   frame `ALTF1_DAMAGE_AT` on (default 0; later, the parts that break off fly away).
    /// - `ALTF1_HIT=<frame>:<m/s>:<m>:<m>,…`: the followed car hit at those frames, that hard, that far to
    ///   its right and ahead of its middle, as if it were a wall: its damage, sparks, debris.
    /// - `ALTF1_TYRES=soft|medium|intermediate|wet`: every car drawn on that compound.
    /// - `ALTF1_HUD=0`: snapshots of the 3D view alone.
    /// - `ALTF1_SAFETY_CAR=<m>`: the safety car drawn that far ahead of the followed car, its light
    ///   bar flashing (R.3: to see it without an online race).
    /// - `ALTF1_QUALITY=high|balanced|light`: that graphics quality, whatever the start menu's (Q).
    /// - `ALTF1_GPU=1`: print the GPU's time for the film pass, the frames a second and the pixels drawn,
    ///   every 120 frames (Q).
    /// - `ALTF1_YELLOW_FLAG=<m>`: a crash into the right-hand wall that far ahead of the player's
    ///   start: the yellow flag's post (R.2: to see it without a Grand Prix).
    ///
    /// A snapshot is the 3D view with the HUD drawn over it by `ImageRenderer` (`overlay`): the
    /// layout and the numbers are true, the glass is drawn flatter than on screen.
    @MainActor
    enum DevOptions {
        private static let env = ProcessInfo.processInfo.environment

        /// The HUD of the race on screen, drawn at a size (set by `RaceScreen`).
        static var overlay: ((CGSize) -> CGImage?)? {
            didSet { if env["ALTF1_HUD"] == "0" { overlay = nil } }
        }

        static var startCircuit: String? { env["ALTF1_START"] }
        static var mode: SinglePlayerMode { SinglePlayerMode.allCases.first { "\($0)" == env["ALTF1_MODE"] } ?? .test }
        static var team: TeamId { env["ALTF1_TEAM"].flatMap(TeamId.init) ?? .ferrari }
        static var weather: Weather { env["ALTF1_WEATHER"].flatMap(Weather.init) ?? .dry }
        /// `ALTF1_WETNESS=<0…1>`: the rain's look at that wetness, whatever the simulation's (where it
        /// may rain).
        static var wetness: Double? { env["ALTF1_WETNESS"].flatMap(Double.init) }
        /// The Grand Prix on screen, for `ALTF1_GP`'s keys.
        static weak var grandPrix: GrandPrixSession?

        /// `ALTF1_GP`'s keys due at `frame`.
        static func pressKeys(frame: Int) {
            guard let session = grandPrix else { return }
            for entry in (env["ALTF1_GP"] ?? "").split(separator: ",") {
                let parts = entry.split(separator: ":")
                guard parts.count == 2, Int(parts[0]) == frame else { continue }
                // Through the race's own key handling, as if pressed (the results card too).
                if parts[1] == "confirm" { session.keyboard.onAction(.confirm) }
                if parts[1].hasPrefix("start"), let laps = Int(parts[1].dropFirst(5)) {
                    session.command(.startRace(laps: laps))
                }
            }
        }
        static var compound: TyreCompound? { env["ALTF1_TYRES"].flatMap(TyreCompound.init) }
        private static let blows: [[Double]] = (env["ALTF1_HIT"] ?? "").split(separator: ",").map { $0.split(separator: ":").compactMap { Double($0) } }
        /// What `ALTF1_HIT` has done to the followed car so far.
        private static var struck = CarDamage.none
        static var hitsAnything: Bool { !blows.isEmpty }
        /// `ALTF1_HIT`'s impacts due at `frame`.
        static func hits(frame: Int, on car: CarState) -> [ImpactEvent] {
            blows.filter { $0.count == 4 && Int($0[0]) == frame }.map { blow in
                let point = Vec2.toWorld(car.position, car.heading, ahead: blow[3], side: blow[2])
                let away = abs(blow[3]) > 1 ? Vec2.forward(car.heading) * (blow[3] > 0 ? -1 : 1) : Vec2.right(car.heading) * (blow[2] > 0 ? -1 : 1)
                let impact = ImpactEvent(carId: car.id, other: "wall", point: point, normal: away, strength: blow[1])
                struck = impactDamage(struck, car, impact, .baseline)
                return impact
            }
        }
        /// `ALTF1_DAMAGE`'s look, once `ALTF1_DAMAGE_AT` is reached; nil otherwise.
        static func damage(frame: Int, followed: Bool) -> CarDamage? {
            if hitsAnything { return followed ? struck : nil }
            let values = (env["ALTF1_DAMAGE"] ?? "").split(separator: ",").compactMap { Double($0) }
            guard values.count == 6, frame >= Int(env["ALTF1_DAMAGE_AT"] ?? "0") ?? 0 else { return nil }
            var damage = CarDamage.none
            damage.frontWing = values[0]
            damage.rearWing = values[1]
            damage.tyres = Array(values[2...])
            return damage
        }
        /// `ALTF1_ONLINE`'s server address, nickname, mode and circuit name.
        static var online: (address: String, nickname: String, mode: OnlineMode, track: String)? {
            let parts = (env["ALTF1_ONLINE"] ?? "").split(separator: ",").map(String.init)
            guard parts.count == 4, let mode = OnlineMode(rawValue: parts[2]) else { return nil }
            return (parts[0], parts[1], mode, parts[3])
        }
        static var autopilot: Bool { env["ALTF1_AUTOPILOT"] != nil }
        /// The speed (m/s) from which `ALTF1_AUTOPILOT` steers off the road.
        private static let crashFrom = env["ALTF1_AUTOPILOT"].flatMap { $0 == "1" ? nil : Double($0) }
        static var quality: GraphicsQuality? { env["ALTF1_QUALITY"].flatMap(GraphicsQuality.init) }
        /// `ALTF1_SAFETY_CAR`'s distance ahead of the followed car (m); nil: none.
        static var safetyCarAhead: Double? { env["ALTF1_SAFETY_CAR"].flatMap(Double.init) }
        /// `ALTF1_YELLOW_FLAG`'s crash on `track`, `ahead` m from `start` along the lap; nil: none.
        static func yellowFlag(_ track: Track, from start: Vec2) -> YellowFlag? {
            guard let ahead = env["ALTF1_YELLOW_FLAG"].flatMap(Double.init) else { return nil }
            let progress = locateOnLoop(track, start).distance + ahead
            let n = track.samples.count
            let sample = track.samples[Int((progress / track.length * Double(n)).rounded()) % n]
            let point = sample.position + sample.normal * (sample.halfWidth + 2)
            return YellowFlag(
                carId: "dev", point: point, progress: sample.distance, sector: sectorAt(track, sample.distance),
                since: 1234, until: .max)
        }
        static var measuresGPU: Bool { env["ALTF1_GPU"] == "1" }
        /// Prints the GPU's time for `view`'s film pass, each frame's command buffer.
        static func measureGPU(_ view: ARView) {
            view.renderCallbacks.postProcess = GPUTimes().measuring(view.renderCallbacks.postProcess)
        }
        static var firstPerson: Bool { env["ALTF1_CAMERA"] == "pov" }
        /// `ALTF1_TELEMETRY=1`: the F3 telemetry open from the start.
        static var telemetry: Bool { env["ALTF1_TELEMETRY"] == "1" }
        static var orbit: (angle: Double, distance: Double, height: Double)? {
            let parts = (env["ALTF1_CAMERA"] ?? "").split(separator: ":")
            guard parts.count == 4, parts[0] == "orbit",
                let a = Double(parts[1]), let d = Double(parts[2]), let h = Double(parts[3])
            else { return nil }
            return (a * .pi / 180, d, h)
        }
        /// GPU times gathered on the renderer's and the command buffers' own threads.
        private nonisolated final class GPUTimes: @unchecked Sendable {
            private let lock = NSLock()
            private var sum = 0.0
            private var count = 0
            private var since = CACurrentMediaTime()

            /// `film` (nil: the frame as it is drawn), its command buffer timed.
            func measuring(_ film: ((ARView.PostProcessContext) -> Void)?) -> (ARView.PostProcessContext) -> Void {
                { context in
                    if let film {
                        film(context)
                    } else {
                        let blit = context.commandBuffer.makeBlitCommandEncoder()
                        blit?.copy(from: context.sourceColorTexture, to: context.targetColorTexture)
                        blit?.endEncoding()
                    }
                    let size = "\(context.sourceColorTexture.width)×\(context.sourceColorTexture.height)"
                    context.commandBuffer.addCompletedHandler { self.add($0.gpuEndTime - $0.gpuStartTime, size) }
                }
            }

            private func add(_ seconds: Double, _ size: String) {
                lock.lock()
                defer { lock.unlock() }
                sum += seconds
                count += 1
                guard count == 120 else { return }
                let now = CACurrentMediaTime()
                print(String(format: "GPU %.2f ms a frame, %.0f fps at ", sum / 120 * 1000, 120 / (now - since)) + size)
                (sum, count, since) = (0, 0, now)
            }
        }

        private static var snapshots: [Int] {
            (env["ALTF1_SNAPSHOTS"] ?? "").split(separator: ",").compactMap { Int($0) }
        }

        /// Steers for a point 12 m ahead on the centreline, at a speed the bends allow.
        private static var crashing = false
        static func drive(_ car: CarState, _ track: Track) -> InputCommand {
            let loc = locateOnTrack(track, car.position)
            let road = roadOf(track, loc.route)
            let n = road.samples.count
            let ahead = road.samples[(loc.index + 6) % n]
            let error = wrapAngle((ahead.position - car.position).heading - car.heading)
            var bend = 0.0
            for k in 0..<50 { bend = max(bend, abs(road.samples[(loc.index + k) % n].curvature)) }
            let wanted = min(85, (24 / max(bend, 1e-4)).squareRoot())
            let speed = car.velocity.dot(.forward(car.heading))
            if let crashFrom, speed > crashFrom || crashing {
                crashing = true
                return InputCommand(throttle: 1, brake: 0, steer: 0.35)
            }
            return InputCommand(
                throttle: speed < wanted ? 1 : 0, brake: speed > wanted + 3 ? 1 : 0,
                steer: max(-1, min(1, -error * 2.5)))
        }

        /// `ALTF1_TOUR`'s stops: share of the lap (or of the pit lane), height, distance to the road's side.
        private static let tour: [(lap: Double, height: Double, side: Double?, pit: Bool)] =
            (env["ALTF1_TOUR"] ?? "").split(separator: ",").compactMap { stop in
                let pit = stop.hasPrefix("pit")
                let parts = stop.dropFirst(pit ? 3 : 0).split(separator: ":").compactMap { Double($0) }
                guard let lap = parts.first else { return nil }
                return (lap, parts.count > 1 ? parts[1] : 2.6, parts.count > 2 ? parts[2] : nil, pit)
            }
        /// The tour starts at this frame and moves on every so many (the shadows settle meanwhile).
        private static let tourStart = 120
        private static let tourStep = 12

        /// Holds the camera at the tour's stop of `frame`.
        static func moveOnTour(_ camera: PerspectiveCamera, _ track: Track, frame: Int) {
            guard !tour.isEmpty else { return }
            let stop = tour[min(tour.count - 1, max(0, frame - tourStart) / tourStep)]
            let lane = stop.pit ? track.routes.first(where: \.pit) : nil
            let road = lane ?? track
            let n = road.samples.count
            func sample(_ ahead: Double) -> TrackSample {
                let from = lane?.branch.map { $0.from + stop.lap * ($0.to - $0.from) } ?? stop.lap * track.length
                let i = Int(((from + ahead) / road.length * Double(n)).rounded(.down)) % n
                return road.samples[(i + n) % n]
            }
            func world(_ p: Vec2, _ y: Double) -> SIMD3<Float> { SIMD3(Float(p.x), Float(y), Float(p.z)) }
            let here = sample(0)
            let target = stop.side == nil ? sample(60) : here
            camera.camera.fieldOfViewInDegrees = 65
            camera.look(
                at: world(target.position, target.height + 1),
                from: world(here.position + here.normal * (stop.side ?? 0), here.height + stop.height), relativeTo: nil)
        }

        /// The scene with the HUD over it, as PNG data.
        private static func composite(_ scene: CGImage, _ hud: CGImage?) -> Data? {
            let rect = CGRect(x: 0, y: 0, width: scene.width, height: scene.height)
            guard let context = CGContext(
                    data: nil, width: scene.width, height: scene.height, bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return nil }
            context.draw(scene, in: rect)
            if let hud { context.draw(hud, in: rect) }
            guard let image = context.makeImage() else { return nil }
            return NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
        }

        static func snapshotIfDue(_ view: ARView, frame: Int) {
            let stops = tour.indices.map { tourStart + ($0 + 1) * tourStep - 1 }
            let due = snapshots + stops
            guard due.contains(frame) else { return }
            let last = frame == due.max()
            let stop = stops.firstIndex(of: frame)
            let hud = stop == nil ? overlay?(view.bounds.size) : nil
            let name = stop.map { "altf1-\(startCircuit ?? "tour")-\($0)" } ?? "altf1-\(frame)"
            view.snapshot(saveToHDR: false) { image in
                let scene = image?.cgImage(forProposedRect: nil, context: nil, hints: nil)
                guard let scene, let png = composite(scene, hud) else { return }
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(name).png")
                try? png.write(to: url)
                print("snapshot: \(url.path)")
                if last && env["ALTF1_QUIT"] == "1" { NSApp.terminate(nil) }
            }
        }
    }
#endif
