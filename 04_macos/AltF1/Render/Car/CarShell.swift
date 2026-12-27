import RealityKit
import simd

/// A car's bodywork as drawn (01_docs/macos.md#damage): whole, in as few parts as it takes, until a hit
/// bends or breaks something; from then on in the pieces it breaks into (`CarBody.Piece`): each bent,
/// shaking loose in the wind, less the bits broken off it or gone, thrown into the `Debris` as they go.
@MainActor
final class CarShell {
    private typealias Piece = CarBody.Piece
    private typealias Look = CarDamageLook

    /// What is drawn of a piece: `frame` turns with it, `skin` is what its lost bits have left.
    private struct Shown {
        let frame = Entity()
        var skin = Entity()
        var lost = 0
        var lamps: [ModelEntity] = []
        var painted: [ModelEntity] = []
    }

    let root = Entity()
    private var finishes: [CarBody.Finish: any RealityKit.Material]
    private let whole = Entity()
    /// Its pieces while it is damaged, and the frayed stumps where some were.
    private var pieces: [Piece: Shown] = [:]
    private var stumps: [Piece: Entity] = [:]
    private var look = Look.intact
    /// The whole car's rain light and the rear wing's; its parts in the body's paint.
    private var lamps: [ModelEntity] = []
    private var painted: [ModelEntity] = []
    private var seconds: Float = 0

    init(_ finishes: [CarBody.Finish: any RealityKit.Material]) {
        self.finishes = finishes
        for (group, meshes) in CarBody.meshes.whole {
            let part = Entity()
            part.position = CarBody.pivot(group)
            Self.draw(meshes, in: finishes, on: part, &lamps, &painted)
            whole.addChild(part)
        }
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
        for lamp in lamps + pieces.values.flatMap(\.lamps) { lamp.model?.materials = [material] }
    }

    // MARK: Breaking

    /// How many bits `piece` breaks into.
    private static func count(_ piece: Piece) -> Int { CarBody.meshes.left[piece]?.count ?? 1 }

    /// How many of them are off the car: all, once the piece is gone or what it is fixed to.
    private static func lost(_ piece: Piece, _ look: Look) -> Int {
        let count = count(piece)
        if let host = piece.host, gone(host, look) { return count }
        let (gone, worn): (Bool, Float) =
            switch piece {
            case .chassis: (false, 0)
            case .nose: (look.noseMissing, 0)
            case .frontLeft: (look.front[0].missing, look.front[0].worn)
            case .frontRight: (look.front[1].missing, look.front[1].worn)
            case .tipLeft: (look.front[0].tipMissing, look.front[0].tipWorn)
            case .tipRight: (look.front[1].tipMissing, look.front[1].tipWorn)
            case .rear: (look.rearMissing, 0)
            case .flap: (look.flapMissing, 0)
            case .plateLeft: (look.plateMissing[0], look.plateWorn[0])
            case .plateRight: (look.plateMissing[1], look.plateWorn[1])
            case .mirrorLeft: (look.mirrorMissing[0], 0)
            case .mirrorRight: (look.mirrorMissing[1], 0)
            case .boardLeft: (look.boardMissing[0], look.boardWorn[0])
            case .boardRight: (look.boardMissing[1], look.boardWorn[1])
            }
        return gone ? count : min(count - 1, Int((worn * Float(count)).rounded()))
    }

    private static func gone(_ piece: Piece, _ look: Look) -> Bool { lost(piece, look) == count(piece) }

    /// Draws `next`. What broke off since the last look goes to `flying` where it was, with how it lies and
    /// the side of the car it left (−1 left, 1 right, 0 the middle); nil: a car first seen damaged, nothing
    /// flies.
    func show(_ next: CarDamageLook, flying: ((_ bit: Entity, _ lie: MeshBuilder.Lie, _ side: Float) -> Void)?) {
        guard next != look else { return }
        let was = look
        look = next
        if next.marks != was.marks, let body = finishes[.body] {
            let material = CarFinish.scarred(body, marks: next.marks)
            finishes[.body] = material
            for part in painted + pieces.values.flatMap(\.painted) { part.model?.materials = [material] }
        }
        guard next.broken else { return mend() }
        if pieces.isEmpty { takeApart() }
        bend(pace: 0)
        for piece in Piece.allCases {
            let (before, after, count) = (Self.lost(piece, was), Self.lost(piece, next), Self.count(piece))
            guard let shown = pieces[piece], after != shown.lost else { continue }
            if let flying, after > before {
                // A piece that goes whole shatters: most of its bits each its own way, the rest in one.
                let alone = after < count ? after : Int.random(in: (before + count - 1) / 2...(count - 1))
                for i in before..<alone { fly(CarBody.meshes.bits[piece]?[i], from: shown.frame, piece, flying) }
                if after == count { fly(CarBody.meshes.left[piece]?[alone], from: shown.frame, piece, flying) }
            }
            draw(piece, lost: after)
        }
        for (piece, stump) in stumps { stump.isEnabled = Self.gone(piece, next) && piece.host.map { Self.lost($0, next) == 0 } ?? false }
    }

    private func fly(_ bit: CarBody.Bit?, from frame: Entity, _ piece: Piece, _ flying: (Entity, MeshBuilder.Lie, Float) -> Void) {
        guard let bit, !bit.skin.isEmpty else { return }
        let entity = Entity()
        var (lamps, painted) = ([ModelEntity](), [ModelEntity]())
        Self.draw(bit.skin, in: finishes, on: entity, &lamps, &painted)
        for edge in [bit.edge, bit.torn] { fray(edge, on: entity) }
        entity.setTransformMatrix(frame.transformMatrix(relativeTo: nil), relativeTo: nil)
        let side: Float =
            switch piece {
            case .frontLeft, .tipLeft, .plateLeft, .mirrorLeft, .boardLeft: -1
            case .frontRight, .tipRight, .plateRight, .mirrorRight, .boardRight: 1
            case .chassis, .nose, .rear, .flap: 0
            }
        flying(entity, bit.lie, side)
    }

    /// Bare carbon, torn.
    private func fray(_ mesh: MeshResource?, on entity: Entity) {
        guard let mesh, let carbon = finishes[.floor] else { return }
        let edge = ModelEntity(mesh: mesh, materials: [carbon])
        edge.castNoShadow()
        entity.addChild(edge)
    }

    /// `piece` without the first `lost` of its bits.
    private func draw(_ piece: Piece, lost: Int) {
        guard var shown = pieces[piece] else { return }
        shown.skin.removeFromParent()
        (shown.skin, shown.lost, shown.lamps, shown.painted) = (Entity(), lost, [], [])
        if lost < Self.count(piece), let left = CarBody.meshes.left[piece]?[lost] {
            Self.draw(left.skin, in: finishes, on: shown.skin, &shown.lamps, &shown.painted)
            if lost > 0 { fray(left.edge, on: shown.skin) }
        }
        shown.frame.addChild(shown.skin)
        shown.frame.isEnabled = lost < Self.count(piece)
        pieces[piece] = shown
    }

    /// As new again.
    private func mend() {
        pieces[.chassis]?.frame.removeFromParent()
        (pieces, stumps) = ([:], [:])
        whole.isEnabled = true
    }

    private func takeApart() {
        whole.isEnabled = false
        for piece in Piece.allCases {
            pieces[piece] = Shown()
            draw(piece, lost: 0)
        }
        for (piece, shown) in pieces {
            guard let host = piece.host else {
                root.addChild(shown.frame)
                continue
            }
            pieces[host]?.frame.addChild(shown.frame)
            if let mesh = CarBody.meshes.stump[piece] {
                let stump = Entity()
                fray(mesh, on: stump)
                stump.isEnabled = false
                pieces[host]?.frame.addChild(stump)
                stumps[piece] = stump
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
        guard let entity = pieces[piece]?.frame else { return }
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
