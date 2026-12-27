import AltF1Core
import RealityKit
import simd

/// What flies off damaged cars and lies on the road (01_docs/macos.md#damage): the very bits their
/// bodywork has lost (`CarShell`), chips of carbon, shreds of rubber. Purely cosmetic (the simulation never sees them). Thrown with the car's speed, they tumble,
/// sail and flutter in the air, strike the road where it really is and the barriers, slide to a stop
/// flat on it, are kicked up again by whoever drives over them, and in the end fade away.
@MainActor
final class Debris {
    /// Added to the scene's anchor (at the world's origin).
    let root = Entity()
    private let track: Track

    private struct Piece {
        /// Its middle at its origin.
        let entity: Entity
        /// Half its size along its own axes (m); the way it is thinnest.
        let half: SIMD3<Float>
        let flat: SIMD3<Float>
        /// How the air holds it face on (1/m): much for a chip, little for a wing.
        let drag: Float
        let life: Float
        let chip: Bool
        var velocity: SIMD3<Float>
        /// How it turns (rad/s, about this axis in the world).
        var spin: SIMD3<Float>
        /// The road under it: its height and the way up from it, as last looked up at `seen`.
        var ground: Float
        var up = SIMD3<Float>(0, 1, 0)
        var seen: SIMD2<Float>
        var age: Float = 0
        var still = false
    }

    private var pieces: [Piece] = []

    private static let gravity: Float = 9.81
    private static let fadeSeconds: Float = 1.5
    /// Pieces at most at once (the oldest go first, chips before the cars' bits).
    private static let maxPieces = 160
    /// What a barrier stops, and the fence on it (m above the road).
    private static let barrier: Float = 3

    init(_ track: Track) { self.track = track }

    /// Throws `bit` of a car, where it stands in the world, off at `velocity`: on the road for a good while.
    func launch(_ bit: Entity, _ lie: MeshBuilder.Lie, velocity: SIMD3<Float>, ground: Float) {
        // Held by its middle, its thin side up: it comes to rest flat.
        let holder = Entity()
        holder.position = bit.convert(position: lie.middle, to: nil)
        holder.orientation = bit.orientation(relativeTo: nil) * lie.turn
        bit.setParent(holder)
        let back = lie.turn.inverse
        bit.transform = Transform(rotation: back, translation: -back.act(lie.middle))
        let size = 2 * simd_length(lie.half)
        let turn = simd_cross(velocity, SIMD3(0, 1, 0)) * 0.03 + Self.any(5) / max(0.4, size)
        add(holder, half: lie.half, drag: 0.03 / max(0.2, size), life: 28, chip: false, velocity: velocity, spin: turn, ground: ground)
    }

    /// `count` chips from `origin` (world), of `materials`, `size` m across, thrown at `velocity` and
    /// every way at up to `burst` m/s.
    func chips(
        _ count: Int, at origin: SIMD3<Float>, velocity: SIMD3<Float>, burst: Float, size: ClosedRange<Float> = 0.015...0.07,
        ground: Float, materials: [any RealityKit.Material]
    ) {
        for _ in 0..<count {
            guard let shape = Self.shapes.randomElement(), let material = materials.randomElement() else { return }
            // Many small ones, few large.
            let share = Float.random(in: 0...1)
            let across = size.lowerBound + (size.upperBound - size.lowerBound) * share * share
            let chip = ModelEntity(mesh: shape, materials: [material])
            chip.scale = SIMD3(repeating: across)
            chip.position = origin + Self.any(0.16)
            chip.orientation = simd_quatf(angle: .random(in: 0...(2 * .pi)), axis: simd_normalize(Self.any(1) + SIMD3(0, 0.01, 0)))
            let kick = Self.any(burst) + SIMD3(0, Float.random(in: 0.2...1) * burst, 0)
            add(
                chip, half: SIMD3(0.5, 0.03, 0.4) * across, drag: 0.012 / across, life: .random(in: 10...18), chip: true,
                velocity: velocity * Float.random(in: 0.55...1) + kick, spin: Self.any(24), ground: ground)
        }
    }

    private static func any(_ size: Float) -> SIMD3<Float> {
        SIMD3(.random(in: -size...size), .random(in: -size...size), .random(in: -size...size))
    }

    private static let shapes: [MeshResource] = (0..<9).compactMap { try? MeshBuilder.chip($0 * 17 + 3, thick: 0.035).mesh(name: "chip") }

    private func add(
        _ entity: Entity, half: SIMD3<Float>, drag: Float, life: Float, chip: Bool, velocity: SIMD3<Float>, spin: SIMD3<Float>, ground: Float
    ) {
        if pieces.count >= Self.maxPieces { remove(at: pieces.firstIndex(where: \.chip) ?? 0) }
        root.addChild(entity)
        let flat: SIMD3<Float> = half.y <= half.x && half.y <= half.z ? SIMD3(0, 1, 0) : half.x <= half.z ? SIMD3(1, 0, 0) : SIMD3(0, 0, 1)
        pieces.append(
            Piece(
                entity: entity, half: half, flat: flat, drag: drag, life: life, chip: chip, velocity: velocity, spin: spin, ground: ground,
                seen: SIMD2(.infinity, .infinity)))
    }

    /// One frame; `cars`: what may run over what lies on the road.
    func update(_ seconds: Double, cars: some Collection<CarPose>) {
        let dt = min(Float(seconds), 1 / 20)
        guard dt > 0 else { return }
        var index = 0
        while index < pieces.count {
            pieces[index].age += dt
            let age = pieces[index].age - pieces[index].life
            if age > Self.fadeSeconds {
                remove(at: index)
                continue
            }
            if age > 0 { pieces[index].entity.components.set(OpacityComponent(opacity: 1 - age / Self.fadeSeconds)) }
            kick(&pieces[index], cars)
            if !pieces[index].still { move(&pieces[index], dt) }
            index += 1
        }
    }

    private func move(_ piece: inout Piece, _ dt: Float) {
        let entity = piece.entity
        var (at, turned, v) = (entity.position, entity.orientation, piece.velocity)
        v.y -= Self.gravity * dt
        // The air: it holds a plate face on far more than edge on, so it sails, dips and flutters.
        let face = turned.act(piece.flat)
        let speed = simd_length(v)
        let pushed = simd_dot(v, face)
        v -= face * pushed * (1 - 1 / (1 + piece.drag * speed * dt))
        v /= 1 + piece.drag * 0.15 * speed * dt
        piece.spin += simd_cross(face, v) * (pushed * piece.drag * 0.25 * dt)
        piece.spin /= 1 + 0.5 * dt
        at += v * dt

        look(&piece, at)
        strike(piece, &at, &v)

        // The road: how far its lowest corner reaches below its middle, as it lies.
        let axes = [SIMD3<Float>(1, 0, 0), SIMD3(0, 1, 0), SIMD3(0, 0, 1)].map { abs(simd_dot(turned.act($0), piece.up)) }
        let reach = piece.half.x * axes[0] + piece.half.y * axes[1] + piece.half.z * axes[2]
        let low = piece.ground + reach - at.y
        if low >= 0 {
            at.y += low
            let into = simd_dot(v, piece.up)
            if into < 0 { v -= piece.up * into * (into < -1 ? 1.32 : 1) }
            var along = v - piece.up * simd_dot(v, piece.up)
            let sliding = simd_length(along)
            if into < -1 {
                // A bounce: it trips over its corner and rolls on, every time a little otherwise.
                v -= along * 0.18
                piece.spin = piece.spin * 0.45 + simd_cross(piece.up, along) * (0.3 / max(reach, 0.05)) + Self.any(min(6, -into))
            } else if sliding > 0 {
                along *= min(1, 6.5 * dt / sliding)
                v -= along
                piece.spin /= 1 + 5 * dt
            }
            if sliding < 5 {
                // Slow now: it topples onto its flat side.
                let lying = turned.act(piece.flat)
                let to = simd_dot(lying, piece.up) < 0 ? -piece.up : piece.up
                turned = simd_slerp(turned, simd_quatf(from: lying, to: to) * turned, min(1, 7 * dt))
                piece.spin /= 1 + 12 * dt
                if sliding < 0.05, abs(simd_dot(lying, piece.up)) > 0.9995 {
                    piece.still = true
                    (v, piece.spin) = (.zero, .zero)
                }
            }
        }
        let rate = simd_length(piece.spin)
        if rate > 28 { piece.spin *= 28 / rate }
        if rate > 0.01 { turned = simd_quatf(angle: min(rate, 28) * dt, axis: piece.spin / rate) * turned }
        piece.velocity = v
        entity.position = at
        entity.orientation = simd_normalize(turned)
    }

    /// The road under `at`, looked up again every half metre.
    private func look(_ piece: inout Piece, _ at: SIMD3<Float>) {
        let here = SIMD2(at.x, at.z)
        guard track.elevated, simd_distance(here, piece.seen) > 0.5 else { return }
        piece.seen = here
        let loc = locateOnTrack(track, Vec2(Double(at.x), Double(at.z)))
        // Another road over or under this one is not its own.
        guard abs(Float(loc.height) - piece.ground) < 2.5 else { return }
        piece.ground = Float(loc.height)
        let across = Vec2.right(loc.tangent.heading)
        let rise = loc.tangent * loc.grade + across * loc.bank
        piece.up = simd_normalize(SIMD3(-Float(rise.x), 1, -Float(rise.z)))
    }

    /// Off the barriers.
    private func strike(_ piece: Piece, _ at: inout SIMD3<Float>, _ v: inout SIMD3<Float>) {
        guard at.y - piece.ground < Self.barrier, v.x * v.x + v.z * v.z > 0.25,
            let wall = wallContact(track, Vec2(Double(at.x), Double(at.z)), 0.12)
        else { return }
        let normal = SIMD3(Float(wall.normal.x), 0, Float(wall.normal.z))
        at += normal * Float(wall.depth)
        let into = simd_dot(v, normal)
        if into < 0 { v -= normal * into * 1.4 }
    }

    /// Thrown up by a car that drives over it.
    private func kick(_ piece: inout Piece, _ cars: some Collection<CarPose>) {
        let at = piece.entity.position
        guard piece.age > 0.7, piece.age < piece.life, at.y - piece.ground < 0.5 else { return }
        for car in cars where abs(car.forwardSpeed) > 6 {
            let away = Vec2(Double(at.x), Double(at.z)) - car.position
            let (ahead, across) = (away.dot(.forward(car.heading)), away.dot(.right(car.heading)))
            guard ahead > -2.2, ahead < 2.7, abs(across) < 0.95, abs(Double(at.y) - car.y) < 1.5 else { continue }
            let speed = SIMD3(Float(car.velocity.x), 0, Float(car.velocity.z))
            let light = min(1, piece.drag * 12)
            piece.velocity =
                speed * Float.random(in: 0.25...0.6) + Self.any(2) + SIMD3(0, Float.random(in: 0.6...2.4) + Float.random(in: 0...3) * light, 0)
            piece.spin = Self.any(16)
            piece.still = false
            // Not again until it has come down.
            piece.age = max(0, min(piece.age, 0.2))
            return
        }
    }

    private func remove(at index: Int) {
        pieces[index].entity.removeFromParent()
        pieces.remove(at: index)
    }
}
