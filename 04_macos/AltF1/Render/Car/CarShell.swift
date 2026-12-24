import RealityKit
import simd

/// A car's bodywork as drawn (01_docs/macos.md#damage): whole, in as few parts as it takes, until a hit
/// bends or breaks something; from then on in the pieces it breaks into (`CarBody.Piece`): each bent,
/// shaking loose in the wind or gone, thrown into the `Debris` as it breaks off.
@MainActor
final class CarShell {
    private typealias Piece = CarBody.Piece
    private typealias Look = CarDamageLook

    let root = Entity()
    private var finishes: [CarBody.Finish: any RealityKit.Material]
    private let whole = Entity()
    /// Its pieces while it is damaged, and the frayed stumps where some were.
    private var pieces: [Piece: Entity] = [:]
    private var stumps: [Piece: Entity] = [:]
    private var look = Look.intact
    /// The rain light on the tail and the rear wing's; the parts in the body's paint.
    private var lamps: [ModelEntity] = []
    private var painted: [ModelEntity] = []
    /// How many of those are the whole car's.
    private let own: (lamps: Int, painted: Int)
    private var seconds: Float = 0

    init(_ finishes: [CarBody.Finish: any RealityKit.Material]) {
        self.finishes = finishes
        for (group, meshes) in CarBody.meshes.whole {
            let part = Entity()
            part.position = CarBody.pivot(group)
            Self.draw(meshes, in: finishes, on: part, &lamps, &painted)
            whole.addChild(part)
        }
        own = (lamps.count, painted.count)
        root.addChild(whole)
    }

    private static func draw(
        _ meshes: [CarBody.Finish: MeshResource], in finishes: [CarBody.Finish: any RealityKit.Material], on entity: Entity,
        _ lamps: inout [ModelEntity], _ painted: inout [ModelEntity]
    ) {
        for finish in CarBody.Finish.allCases {
            guard let mesh = meshes[finish], let material = finishes[finish] else { continue }
            let part = ModelEntity(mesh: mesh, materials: [material])
            if !finish.casts { part.castNoShadow() }
            entity.addChild(part)
            if finish == .lamp { lamps.append(part) }
            if finish == .body { painted.append(part) }
        }
    }

    /// Its red lights' look.
    func light(_ material: any RealityKit.Material) {
        finishes[.lamp] = material
        for lamp in lamps { lamp.model?.materials = [material] }
    }

    // MARK: Breaking

    /// Whether `piece` is off the car.
    private static func gone(_ piece: Piece, _ look: Look) -> Bool {
        if let host = piece.host, gone(host, look) { return true }
        return switch piece {
        case .chassis: false
        case .nose: look.noseMissing
        case .frontLeft: look.front[0].missing
        case .frontRight: look.front[1].missing
        case .tipLeft: look.front[0].tipMissing
        case .tipRight: look.front[1].tipMissing
        case .rear: look.rearMissing
        case .flap: look.flapMissing
        case .plateLeft: look.plateMissing[0]
        case .plateRight: look.plateMissing[1]
        case .mirrorLeft: look.mirrorMissing[0]
        case .mirrorRight: look.mirrorMissing[1]
        case .boardLeft: look.boardMissing[0]
        case .boardRight: look.boardMissing[1]
        }
    }

    /// Draws `next`. What broke off since the last look goes to `flying` where it was, with the side of
    /// the car it left (−1 left, 1 right, 0 the middle); nil: a car first seen damaged, nothing flies.
    func show(_ next: CarDamageLook, flying: ((_ piece: Entity, _ side: Float) -> Void)?) {
        guard next != look else { return }
        let was = look
        look = next
        if next.marks != was.marks, let body = finishes[.body] {
            let material = CarFinish.scarred(body, marks: next.marks)
            finishes[.body] = material
            for part in painted { part.model?.materials = [material] }
        }
        guard next.broken else { return mend() }
        if pieces.isEmpty { takeApart() }
        if let flying {
            for piece in Piece.allCases where Self.gone(piece, next) && !Self.gone(piece, was) {
                // With its host when that goes at the same time.
                if let host = piece.host, Self.gone(host, next) { continue }
                guard let entity = pieces[piece] else { continue }
                let copy = entity.clone(recursive: true)
                if let torn = CarBody.meshes.torn[piece], let carbon = finishes[.floor] {
                    copy.addChild(ModelEntity(mesh: torn, materials: [carbon]))
                }
                copy.setTransformMatrix(entity.transformMatrix(relativeTo: nil), relativeTo: nil)
                let side: Float =
                    switch piece {
                    case .frontLeft, .tipLeft, .plateLeft, .mirrorLeft, .boardLeft: -1
                    case .frontRight, .tipRight, .plateRight, .mirrorRight, .boardRight: 1
                    default: 0
                    }
                flying(copy, side)
            }
        }
        for (piece, entity) in pieces { entity.isEnabled = !Self.gone(piece, next) }
        for (piece, stump) in stumps { stump.isEnabled = Self.gone(piece, next) }
        bend(pace: 0)
    }

    /// As new again.
    private func mend() {
        pieces[.chassis]?.removeFromParent()
        (pieces, stumps) = ([:], [:])
        lamps.removeSubrange(own.lamps...)
        painted.removeSubrange(own.painted...)
        whole.isEnabled = true
    }

    private func takeApart() {
        whole.isEnabled = false
        for piece in Piece.allCases {
            let entity = Entity()
            Self.draw(CarBody.meshes.pieces[piece] ?? [:], in: finishes, on: entity, &lamps, &painted)
            pieces[piece] = entity
        }
        for (piece, entity) in pieces {
            guard let host = piece.host else {
                root.addChild(entity)
                continue
            }
            pieces[host]?.addChild(entity)
            if let stump = CarBody.meshes.stump[piece], let carbon = finishes[.floor] {
                let made = ModelEntity(mesh: stump, materials: [carbon])
                made.isEnabled = false
                pieces[host]?.addChild(made)
                stumps[piece] = made
            }
        }
    }

    // MARK: Bending

    /// One frame of a damaged car at `speed` (m/s): what is loose shakes in the wind.
    func shake(speed: Float, seconds: Float) {
        guard look.broken else { return }
        self.seconds += seconds
        let pace = min(1, abs(speed) / 70)
        if pace > 0.02 { bend(pace: pace * (0.4 + 0.6 * pace)) }
    }

    /// `piece` turned by `turn` about `hinge` (m, in the car).
    private func turn(_ piece: Piece, _ turn: simd_quatf, about hinge: SIMD3<Float>) {
        guard let entity = pieces[piece] else { return }
        entity.orientation = turn
        entity.position = hinge - CarBody.pivot((piece.host ?? .chassis).group) - turn.act(hinge - CarBody.pivot(piece.group))
    }

    private func bend(pace: Float) {
        let (x, y, z) = (SIMD3<Float>(1, 0, 0), SIMD3<Float>(0, 1, 0), SIMD3<Float>(0, 0, 1))
        /// A panel's beat in the wind: never quite the same twice.
        func beat(_ rate: Float, _ phase: Float) -> Float {
            pace * (0.6 * sin(seconds * rate + phase) + 0.4 * sin(seconds * rate * 1.73 + phase * 2.1)) * (0.75 + 0.25 * sin(seconds * 3.1 + phase))
        }
        for piece in [Piece.nose, .mirrorLeft, .mirrorRight] { turn(piece, simd_quatf(angle: 0, axis: y), about: .zero) }
        for (k, half, tip, plate, board) in [
            (0, Piece.frontLeft, Piece.tipLeft, Piece.plateLeft, Piece.boardLeft), (1, .frontRight, .tipRight, .plateRight, .boardRight),
        ] {
            let side: Float = k == 0 ? -1 : 1
            let phase = Float(k) * 1.9
            let wing = look.front[k]
            turn(
                half, simd_quatf(angle: -side * wing.sweep, axis: y) * simd_quatf(angle: -side * (wing.droop + 0.006 * beat(31, phase) * wing.tipLoose), axis: z),
                about: SIMD3(side * 0.155, 0.11, -2.62))
            // Hanging by its last fibres, its endplate's foot on the road.
            let loose = wing.tipLoose
            turn(
                tip, simd_quatf(angle: -side * loose * (0.11 + 0.035 * beat(27, phase)), axis: y)
                    * simd_quatf(angle: -side * loose * (0.066 - 0.028 * abs(beat(41, phase + 1))), axis: z)
                    * simd_quatf(angle: loose * 0.03 * beat(37, phase + 2), axis: x),
                about: SIMD3(side * 0.43, 0.11, -2.62))
            let bent = look.plateBent[k]
            turn(
                plate, simd_quatf(angle: side * bent * (0.8 + 0.25 * beat(29, phase)), axis: z) * simd_quatf(angle: side * bent * (0.35 + 0.3 * beat(23, phase + 1)), axis: y),
                about: SIMD3(side * 0.566, 0.86, 2.08))
            let dent = look.boardBent[k]
            turn(
                board, simd_quatf(angle: side * dent * (1 + 0.1 * beat(33, phase)), axis: y) * simd_quatf(angle: side * dent * 0.5, axis: z),
                about: SIMD3(side * 0.62, 0.09, -0.3))
        }
        turn(
            .rear, simd_quatf(angle: look.rearTilt * (1 + 0.04 * beat(19, 0)), axis: x) * simd_quatf(angle: -look.rearLean + look.rearTilt * 0.03 * beat(15, 1), axis: z),
            about: SIMD3(0, 0.6, 1.86))
        // The top flap swings back from the end that still holds it.
        let (held, loose) = (look.flapHeld, look.flapLoose)
        turn(
            .flap, simd_quatf(angle: held * loose * (0.24 + 0.09 * beat(25, 0.5)), axis: y) * simd_quatf(angle: held * loose * (0.03 + 0.05 * beat(34, 2)), axis: z)
                * simd_quatf(angle: loose * 0.22 * beat(47, 1), axis: x),
            about: SIMD3(held * 0.555, 0.9, 2.32))
    }
}
