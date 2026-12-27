import RealityKit
import simd

/// The car's bodywork (01_docs/macos.md#car): the Ferrari SF-26 modelled in Blender (`CarModel`), one
/// set of meshes for every car, one per finish, and where it breaks into pieces (`CarBreaks.swift`).
/// The wheels: `CarWheels.swift`. Real size: a 3.4 m wheelbase, 1.9 m wide (the simulation's own
/// wheels, `carWheels`, stand 15–30 cm away; only the physics feels them).
@MainActor
enum CarBody {
    /// What a mesh is finished in (`CarEntity` gives each its material); as `car.mesh` names them.
    enum Finish: String, CaseIterable {
        case body, trim, carbon, halo, camera, floor, dark, metal, glass, wing, frontWing, endplate, lamp

        /// Whether its shadow shows: the rest is small, or lies within the shadow of these.
        var casts: Bool {
            switch self {
            case .body, .carbon, .halo, .floor, .wing, .frontWing, .endplate: true
            case .trim, .camera, .dark, .metal, .glass, .lamp: false
            }
        }
    }

    /// What the whole car is drawn in, each part round its own point (`pivot`; the shaders count on it).
    enum Group: Hashable, CaseIterable { case chassis, frontLeft, frontRight, rear }

    /// What bends or breaks off as one (`CarShell`), once the car is damaged; the chassis is all the rest.
    enum Piece: Hashable, CaseIterable {
        case chassis, nose, frontLeft, frontRight, tipLeft, tipRight, rear, flap, plateLeft, plateRight, mirrorLeft, mirrorRight, boardLeft, boardRight

        var group: Group {
            switch self {
            case .chassis, .nose, .mirrorLeft, .mirrorRight, .boardLeft, .boardRight: .chassis
            case .frontLeft, .tipLeft: .frontLeft
            case .frontRight, .tipRight: .frontRight
            case .rear, .flap, .plateLeft, .plateRight: .rear
            }
        }

        /// What it is fixed to (nil: the car itself).
        var host: Piece? {
            switch self {
            case .chassis: nil
            case .nose, .rear, .mirrorLeft, .mirrorRight, .boardLeft, .boardRight: .chassis
            case .frontLeft, .frontRight: .nose
            case .tipLeft: .frontLeft
            case .tipRight: .frontRight
            case .flap, .plateLeft, .plateRight: .rear
            }
        }
    }

    /// The axles (z) and the wheels' outer faces (m).
    static let frontAxle: Float = -1.65
    static let rearAxle: Float = 1.75
    static let trackHalf: Float = 0.95

    /// What each group turns about (m, in the car).
    static func pivot(_ group: Group) -> SIMD3<Float> {
        switch group {
        case .chassis: .zero
        case .frontLeft: SIMD3(-0.1, 0.1, -2.66)
        case .frontRight: SIMD3(0.1, 0.1, -2.66)
        case .rear: SIMD3(0, 0.62, 1.8)
        }
    }

    typealias Parts = [Finish: MeshBuilder]

    /// A bit of the car, or what the bits gone have left of a piece: its skin, its frayed edges, and how it
    /// lies once it is off.
    struct Bit {
        var skin: [Finish: MeshResource] = [:]
        var edge: MeshResource?
        /// Where the piece itself tears off its host: seen once it has.
        var torn: MeshResource?
        var lie = MeshBuilder.Lie()
    }

    /// The car's meshes, one set for every car: whole; each piece as its bits break off it, one by one
    /// (`left[0]`: all of it), and those bits in that order; the frayed edge a piece leaves on its host.
    struct Meshes {
        var whole: [Group: [Finish: MeshResource]] = [:]
        var left: [Piece: [Bit]] = [:]
        var bits: [Piece: [Bit]] = [:]
        var stump: [Piece: MeshResource] = [:]
    }

    static let meshes: Meshes = {
        var made = Meshes()
        var whole: [Group: Parts] = [:]
        // A shape that fails is an error in the model, never a runtime case.
        @MainActor func mesh(_ part: MeshBuilder, round group: Group) -> MeshResource? {
            var part = part
            let middle = pivot(group)
            part.positions = part.positions.map { $0 - middle }
            return try! part.mesh(name: "body")
        }
        @MainActor func bit(_ shape: Shape, of piece: Piece) -> Bit {
            var bit = Bit(edge: mesh(shape.edge, round: piece.group), torn: mesh(shape.torn, round: piece.group))
            var all = MeshBuilder()
            for (finish, part) in shape.parts where !part.isEmpty {
                bit.skin[finish] = mesh(part, round: piece.group)
                all.append(part)
            }
            let middle = pivot(piece.group)
            all.positions = all.positions.map { $0 - middle }
            bit.lie = all.lie
            return bit
        }
        let (pieces, breaks) = broken()
        for (piece, parts) in pieces {
            var printed: Parts = [:]
            for (finish, part) in parts where !part.isEmpty {
                printed[finish] = CarDecals.wrap(part, finish)
                whole[piece.group, default: [:]][finish, default: .init()].append(printed[finish]!)
            }
            // Its bits only start to go once what it held is gone: that break frays it too.
            var edge = MeshBuilder()
            for (held, tear) in breaks where held.host == piece { edge.append(tear.stump) }
            let (left, bits) = shattered(Shape(parts: printed, edge: edge, torn: breaks[piece]?.torn ?? .init()), piece)
            made.left[piece] = left.map { bit($0, of: piece) }
            made.bits[piece] = bits.map { bit($0, of: piece) }
        }
        for (group, parts) in whole {
            for (finish, part) in parts { made.whole[group, default: [:]][finish] = mesh(part, round: group) }
        }
        for (piece, edges) in breaks {
            made.stump[piece] = mesh(edges.stump, round: (piece.host ?? .chassis).group)
        }
        return made
    }()

    // MARK: Pieces

    /// The bodywork in its pieces, cut where carbon gives way: the wing at the nose and past its middle,
    /// the nose behind its tip, the rear wing's pylons, the mirrors' arms.
    private static func broken() -> (pieces: [Piece: Parts], breaks: [Piece: (stump: MeshBuilder, torn: MeshBuilder)]) {
        var pieces: [Piece: Parts] = [:]
        var breaks: [Piece: (stump: MeshBuilder, torn: MeshBuilder)] = [:]
        /// Gives `piece` what of `parts` lies past the cut, its host the rest.
        func cut(_ parts: Parts, off piece: Piece, towards: SIMD3<Float>, seed: Int, depth: (SIMD3<Float>) -> Float) -> Parts {
            var rest: Parts = [:]
            for (k, finish) in Finish.allCases.enumerated() {
                guard let part = parts[finish] else { continue }
                let (stays, goes) = part.broken(towards: towards, seed: seed + k * 1000, depth: depth)
                rest[finish] = stays.skin
                pieces[piece, default: [:]][finish, default: .init()].append(goes.skin)
                breaks[piece, default: (.init(), .init())].stump.append(stays.fray)
                breaks[piece]?.torn.append(goes.fray)
            }
            return rest
        }
        func give(_ parts: Parts, to piece: Piece) {
            for (finish, part) in parts { pieces[piece, default: [:]][finish, default: .init()].append(part) }
        }

        give(cut(CarModel.parts("chassis"), off: .nose, towards: SIMD3(0, 0, -1), seed: 1) { p in
            -2.53 + MeshBuilder.tooth(p.x * 0.7 + p.y, deep: 0.022, seed: 1) - p.z
        }, to: .chassis)
        for (side, half, tip, mirrored, boards) in [
            (Float(-1), Piece.frontLeft, Piece.tipLeft, Piece.mirrorLeft, Piece.boardLeft), (1, .frontRight, .tipRight, .mirrorRight, .boardRight),
        ] {
            let seed = side < 0 ? 100 : 200
            let outward = SIMD3(side, 0, 0)
            var wing = CarModel.parts("frontWing", sides: [side])
            give([.endplate: wing.removeValue(forKey: .endplate) ?? .init()], to: tip)
            wing = cut(wing, off: tip, towards: outward, seed: seed) { p in abs(p.x) - 0.43 - MeshBuilder.tooth(p.z + 5, deep: 0.026, seed: seed) }
            give(cut(wing, off: half, towards: outward, seed: seed + 7) { p in
                // Beside the nose's foot; behind it nothing is left to hold the flaps.
                abs(p.x) - 0.155 + 0.25 * min(1, max(0, (p.z + 2.6) / 0.08)) - MeshBuilder.tooth(p.z + 5, deep: 0.018, seed: seed + 7)
            }, to: .nose)
            give(cut(CarModel.parts("mirror", sides: [side]), off: mirrored, towards: outward, seed: seed + 11) { p in
                abs(p.x) - 0.36 - MeshBuilder.tooth(p.z + 5, deep: 0.014, seed: seed + 11)
            }, to: .chassis)
            give(CarModel.parts("board", sides: [side]), to: boards)
            give(CarModel.parts("rearPlate", sides: [side]), to: side < 0 ? .plateLeft : .plateRight)
        }
        give(CarModel.parts("rearFlap"), to: .flap)
        give(cut(CarModel.parts("rearWing"), off: .rear, towards: SIMD3(0, 1, 0), seed: 300) { p in
            p.y - 0.6 - MeshBuilder.tooth(p.z, deep: 0.02, seed: 300)
        }, to: .chassis)
        return (pieces, breaks)
    }

    /// What `piece` shatters into, and round where it is held (m): what is farthest from there goes first.
    private static func shatters(_ piece: Piece) -> (count: Int, mount: SIMD3<Float>) {
        switch piece {
        case .chassis, .nose, .mirrorLeft, .mirrorRight: (1, .zero)
        case .tipLeft: (9, SIMD3(-0.43, 0.11, -2.62))
        case .tipRight: (9, SIMD3(0.43, 0.11, -2.62))
        case .frontLeft: (5, SIMD3(-0.155, 0.11, -2.62))
        case .frontRight: (5, SIMD3(0.155, 0.11, -2.62))
        case .rear: (6, SIMD3(0, 0.6, 1.86))
        case .flap: (5, SIMD3(0, 0.9, 2.32))
        case .plateLeft: (5, SIMD3(-0.566, 0.86, 2.08))
        case .plateRight: (5, SIMD3(0.566, 0.86, 2.08))
        case .boardLeft: (6, SIMD3(-0.62, 0.09, -0.3))
        case .boardRight: (6, SIMD3(0.62, 0.09, -0.3))
        }
    }

    /// Bodywork, its frayed edges, and those it only shows once it is off the car.
    private struct Shape {
        var parts: Parts
        var edge: MeshBuilder
        var torn: MeshBuilder
    }

    /// `whole` as its bits break off, one by one: what is left each time (first: all of it), and the bits.
    private static func shattered(_ whole: Shape, _ piece: Piece) -> (left: [Shape], bits: [Shape]) {
        let (count, mount) = shatters(piece)
        guard count > 1 else { return ([whole], []) }
        let sites = MeshBuilder.sites(count, in: Finish.allCases.flatMap { whole.parts[$0]?.positions ?? [] }, from: mount)
        let seed = 400 + 50 * (Piece.allCases.firstIndex(of: piece) ?? 0)
        var (left, bits) = ([whole], [Shape]())
        for i in sites.indices.dropLast() {
            let (site, others) = (sites[i], Array(sites[(i + 1)...]))
            let towards = simd_normalize(site - others.reduce(.zero, +) / Float(others.count))
            func depth(_ p: SIMD3<Float>) -> Float {
                var near = Float.infinity
                for other in others { near = min(near, simd_distance(p, other)) }
                // Ragged on two scales: wide bites, small teeth.
                let along = p.x * 1.1 + p.y * 1.3 + p.z * 0.9 + 9
                return near - simd_distance(p, site) + MeshBuilder.tooth(along * 0.33, deep: 0.05, seed: seed + i + 7) + MeshBuilder.tooth(along, deep: 0.014, seed: seed + i)
            }
            var (rest, bit) = (Shape(parts: [:], edge: .init(), torn: .init()), Shape(parts: [:], edge: .init(), torn: .init()))
            for (k, finish) in Finish.allCases.enumerated() {
                guard let part = left[i].parts[finish] else { continue }
                let (stays, goes) = part.broken(towards: towards, seed: seed + i + k * 1000, depth: depth)
                (rest.parts[finish], bit.parts[finish]) = (stays.skin, goes.skin)
                rest.edge.append(stays.fray)
                bit.edge.append(goes.fray)
            }
            // The edges it already had part with it.
            let (edges, tears) = (left[i].edge.broken(towards: towards, seed: 0, depth: depth), left[i].torn.broken(towards: towards, seed: 0, depth: depth))
            rest.edge.append(edges.stays.skin)
            rest.torn = tears.stays.skin
            bit.edge.append(edges.goes.skin)
            bit.torn = tears.goes.skin
            left.append(rest)
            bits.append(bit)
        }
        return (left, bits)
    }

    /// How high the halo's hoop is at `p`, over the car's length (m): above it only the wing on its brow.
    static func hoop(_ p: SIMD3<Float>) -> Float {
        let top: [SIMD2<Float>] = [SIMD2(-0.6, 0.913), SIMD2(-0.41, 0.899), SIMD2(-0.265, 0.872), SIMD2(-0.027, 0.826), SIMD2(0.134, 0.765)]
        let k = max(1, top.firstIndex { $0.x > p.z } ?? top.count - 1)
        return simd_mix(top[k - 1].y, top[k].y, simd_clamp((p.z - top[k - 1].x) / (top[k].x - top[k - 1].x), 0, 1))
    }
}
