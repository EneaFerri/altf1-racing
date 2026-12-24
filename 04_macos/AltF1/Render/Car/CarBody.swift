import RealityKit
import simd

/// The car's bodywork (01_docs/macos.md#car), after the 2026 Ferrari: its sizes from the FIA's 2026
/// technical regulations and from photos of the car, scaled on its wheelbase. A flat-topped nose on a
/// dark chin, the cockpit's surround, a tall airbox and a cover that thins to a high fin, sidepods
/// raked back over a deep undercut, the floor's boards and slats, a squared crash structure. The
/// wings: `CarWings.swift`; the wheels: `CarWheels.swift`. Real size: a 3.4 m wheelbase, 1.9 m wide
/// (the simulation's own wheels, `carWheels`, stand 15–30 cm away; only the physics feels them). One
/// set of meshes for every car, one per finish; where it breaks: `CarBreaks.swift`.
@MainActor
enum CarBody {
    /// What a mesh is finished in (`CarEntity` gives each its material).
    enum Finish: Hashable, CaseIterable {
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

    /// The car's meshes, one set for every car: whole, and in the pieces it breaks into; where a piece
    /// tears off, the frayed edges left on its host and on itself.
    struct Meshes {
        var whole: [Group: [Finish: MeshResource]] = [:]
        var pieces: [Piece: [Finish: MeshResource]] = [:]
        var stump: [Piece: MeshResource] = [:]
        var torn: [Piece: MeshResource] = [:]
    }

    static let meshes: Meshes = {
        var made = Meshes()
        var whole: [Group: Parts] = [:]
        // A shape that fails is a programming error in the tables below, never a runtime case.
        @MainActor func mesh(_ part: MeshBuilder, round group: Group) -> MeshResource? {
            var part = part
            let middle = pivot(group)
            part.positions = part.positions.map { $0 - middle }
            return try! part.mesh(name: "body")
        }
        let (pieces, breaks) = broken()
        for (piece, parts) in pieces {
            for (finish, part) in parts where !part.isEmpty {
                let printed = CarDecals.wrap(part, finish)
                whole[piece.group, default: [:]][finish, default: .init()].append(printed)
                made.pieces[piece, default: [:]][finish] = mesh(printed, round: piece.group)
            }
        }
        for (group, parts) in whole {
            for (finish, part) in parts { made.whole[group, default: [:]][finish] = mesh(part, round: group) }
        }
        for (piece, edges) in breaks {
            made.stump[piece] = mesh(edges.stump, round: (piece.host ?? .chassis).group)
            made.torn[piece] = mesh(edges.torn, round: piece.group)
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

        give(cut(chassis(), off: .nose, towards: SIMD3(0, 0, -1), seed: 1) { p in
            -2.53 + MeshBuilder.tooth(p.x * 0.7 + p.y, deep: 0.022, seed: 1) - p.z
        }, to: .chassis)
        for (side, half, tip, mirrored, boards) in [
            (Float(-1), Piece.frontLeft, Piece.tipLeft, Piece.mirrorLeft, Piece.boardLeft), (1, .frontRight, .tipRight, .mirrorRight, .boardRight),
        ] {
            let seed = side < 0 ? 100 : 200
            let outward = SIMD3(side, 0, 0)
            var wing = frontWing(side)
            give([.endplate: wing.removeValue(forKey: .endplate) ?? .init()], to: tip)
            wing = cut(wing, off: tip, towards: outward, seed: seed) { p in abs(p.x) - 0.43 - MeshBuilder.tooth(p.z + 5, deep: 0.026, seed: seed) }
            give(cut(wing, off: half, towards: outward, seed: seed + 7) { p in
                // Beside the nose's foot; behind it nothing is left to hold the flaps.
                abs(p.x) - 0.155 + 0.25 * min(1, max(0, (p.z + 2.6) / 0.08)) - MeshBuilder.tooth(p.z + 5, deep: 0.018, seed: seed + 7)
            }, to: .nose)
            give(cut(mirror(side), off: mirrored, towards: outward, seed: seed + 11) { p in
                abs(p.x) - 0.36 - MeshBuilder.tooth(p.z + 5, deep: 0.014, seed: seed + 11)
            }, to: .chassis)
            give(board(side), to: boards)
            give(rearPlate(side), to: side < 0 ? .plateLeft : .plateRight)
        }
        give(rearFlap(), to: .flap)
        give(cut(rearWing(), off: .rear, towards: SIMD3(0, 1, 0), seed: 300) { p in
            p.y - 0.6 - MeshBuilder.tooth(p.z, deep: 0.02, seed: 300)
        }, to: .chassis)
        return (pieces, breaks)
    }

    // MARK: Chassis

    private static func chassis() -> Parts {
        var m: Parts = [:]
        m[.body, default: .init()].skin(spine, mirrored: true, step: 0.03, fine: 5, soft: 3, closed: (true, false))
        // The tail is open: the gearbox's dark in it.
        let tail = Section.rings([spine[spine.count - 2], spine[spine.count - 1]], mirrored: true, step: 1, fine: 5).last!
        m[.dark, default: .init()].cap(tail.map { $0 * SIMD3(0.97, 1, 1) - SIMD3(0, 0, 0.05) }, facing: SIMD3(0, 0, 1))
        // The crash structure's bulkhead behind the nose's tip, seen once that is gone.
        let bulkhead = Section.rings([spine[2], spine[3]], mirrored: true, step: 0.1, fine: 5)[1]
        m[.dark, default: .init()].cap(bulkhead.map { SIMD3($0.x * 0.96, $0.y, $0.z) }, facing: SIMD3(0, 0, -1))
        engineCover(&m)
        for side: Float in [-1, 1] {
            sidepod(side, &m)
        }
        floor(&m)
        tailEnd(&m)
        suspension(&m)
        nose(&m)
        camera(&m)
        halo(&m)
        return m
    }

    typealias P = SIMD2<Float>

    /// A closed section's right half: its belly, its widest point, the edge of its nearly flat back.
    private static func hull(_ z: Float, belly: P, side: P, shoulder: P, top: Float) -> Section {
        let rise = top - shoulder.y
        return Section(z: z, outline: [
            P(0, belly.y), P(belly.x * 0.75, belly.y), side, shoulder,
            P(shoulder.x * 0.91, shoulder.y + rise * 0.52), P(shoulder.x * 0.72, shoulder.y + rise * 0.82),
            P(shoulder.x * 0.45, shoulder.y + rise * 0.95), P(shoulder.x * 0.2, shoulder.y + rise * 0.99), P(0, top),
        ])
    }

    /// Round the open cockpit: over the rim and down inside it.
    private static func cockpit(_ z: Float, belly: P, side: P, shoulder: P, rim: P, inside: P) -> Section {
        Section(z: z, outline: [
            P(0, belly.y), P(belly.x * 0.75, belly.y), side, shoulder, rim, inside,
            P(inside.x - 0.01, 0.44), P(inside.x * 0.75, 0.35), P(0, 0.34),
        ])
    }

    /// The nose, the survival cell round the cockpit and the deck under the engine's cover.
    private static let spine: [Section] = [
        hull(-2.888, belly: P(0.045, 0.17), side: P(0.056, 0.187), shoulder: P(0.053, 0.204), top: 0.217),
        hull(-2.86, belly: P(0.066, 0.162), side: P(0.08, 0.19), shoulder: P(0.076, 0.219), top: 0.24),
        hull(-2.63, belly: P(0.08, 0.195), side: P(0.102, 0.26), shoulder: P(0.098, 0.328), top: 0.358),
        hull(-2.36, belly: P(0.088, 0.245), side: P(0.12, 0.34), shoulder: P(0.116, 0.441), top: 0.472),
        hull(-2.09, belly: P(0.1, 0.27), side: P(0.138, 0.39), shoulder: P(0.134, 0.524), top: 0.556),
        hull(-1.85, belly: P(0.115, 0.262), side: P(0.155, 0.41), shoulder: P(0.15, 0.572), top: 0.604),
        hull(-1.65, belly: P(0.13, 0.24), side: P(0.172, 0.415), shoulder: P(0.166, 0.6), top: 0.632),
        hull(-1.25, belly: P(0.17, 0.175), side: P(0.212, 0.41), shoulder: P(0.203, 0.638), top: 0.672),
        hull(-0.95, belly: P(0.21, 0.125), side: P(0.25, 0.4), shoulder: P(0.238, 0.652), top: 0.688),
        hull(-0.68, belly: P(0.25, 0.1), side: P(0.292, 0.4), shoulder: P(0.274, 0.654), top: 0.692),
        cockpit(-0.6, belly: P(0.265, 0.1), side: P(0.308, 0.4), shoulder: P(0.288, 0.642), rim: P(0.252, 0.692), inside: P(0.193, 0.664)),
        cockpit(-0.25, belly: P(0.3, 0.1), side: P(0.335, 0.4), shoulder: P(0.306, 0.642), rim: P(0.262, 0.712), inside: P(0.2, 0.685)),
        cockpit(-0.05, belly: P(0.3, 0.1), side: P(0.335, 0.4), shoulder: P(0.306, 0.642), rim: P(0.255, 0.765), inside: P(0.193, 0.745)),
        cockpit(0.06, belly: P(0.3, 0.1), side: P(0.335, 0.4), shoulder: P(0.3, 0.644), rim: P(0.235, 0.795), inside: P(0.165, 0.782)),
        hull(0.13, belly: P(0.3, 0.1), side: P(0.335, 0.39), shoulder: P(0.29, 0.644), top: 0.76),
        hull(0.5, belly: P(0.3, 0.1), side: P(0.335, 0.36), shoulder: P(0.285, 0.57), top: 0.66),
        hull(0.9, belly: P(0.29, 0.1), side: P(0.33, 0.33), shoulder: P(0.285, 0.52), top: 0.6),
        hull(1.3, belly: P(0.25, 0.13), side: P(0.305, 0.32), shoulder: P(0.272, 0.475), top: 0.55),
        hull(1.66, belly: P(0.2, 0.22), side: P(0.262, 0.335), shoulder: P(0.24, 0.42), top: 0.5),
    ]

    /// The engine's cover: a skirt that runs out onto the sidepods, a neck, a crown that thins to the
    /// fin; ahead of it all the airbox's open mouth.
    private static func engineCover(_ m: inout Parts) {
        func cover(_ z: Float, skirt: P, fillet: P, neck: P, waist: P, crown: P, top: Float) -> Section {
            Section(z: z, outline: [
                P(0, skirt.y - 0.05), P(skirt.x * 0.7, skirt.y - 0.05), skirt, fillet, neck, waist, crown,
                P(crown.x * 0.62, crown.y + (top - crown.y) * 0.76), P(0, top),
            ])
        }
        let shape: [Section] = [
            cover(0.1, skirt: P(0.305, 0.64), fillet: P(0.225, 0.7), neck: P(0.158, 0.79), waist: P(0.124, 0.89), crown: P(0.088, 0.985), top: 1.016),
            cover(0.28, skirt: P(0.332, 0.600), fillet: P(0.222, 0.678), neck: P(0.147, 0.775), waist: P(0.112, 0.88), crown: P(0.08, 0.985), top: 1.02),
            cover(0.55, skirt: P(0.340, 0.562), fillet: P(0.21, 0.635), neck: P(0.13, 0.73), waist: P(0.08, 0.85), crown: P(0.042, 0.965), top: 1.012),
            cover(0.9, skirt: P(0.330, 0.520), fillet: P(0.2, 0.592), neck: P(0.11, 0.68), waist: P(0.046, 0.79), crown: P(0.018, 0.93), top: 0.98),
            cover(1.2, skirt: P(0.315, 0.480), fillet: P(0.19, 0.552), neck: P(0.098, 0.635), waist: P(0.03, 0.735), crown: P(0.0125, 0.885), top: 0.932),
            cover(1.5, skirt: P(0.290, 0.438), fillet: P(0.18, 0.512), neck: P(0.09, 0.585), waist: P(0.026, 0.675), crown: P(0.011, 0.83), top: 0.884),
            cover(1.57, skirt: P(0.282, 0.428), fillet: P(0.175, 0.503), neck: P(0.085, 0.575), waist: P(0.025, 0.66), crown: P(0.0105, 0.8), top: 0.868),
            cover(1.65, skirt: P(0.270, 0.416), fillet: P(0.168, 0.492), neck: P(0.08, 0.555), waist: P(0.032, 0.605), crown: P(0.018, 0.642), top: 0.655),
            cover(1.7, skirt: P(0.260, 0.410), fillet: P(0.16, 0.482), neck: P(0.078, 0.54), waist: P(0.036, 0.578), crown: P(0.02, 0.604), top: 0.614),
        ]
        m[.body, default: .init()].skin(shape, mirrored: true, step: 0.028, fine: 6, soft: 3, closed: (false, false))
        let end = Section.rings(Array(shape.suffix(2)), mirrored: true, step: 1, fine: 6).last!
        m[.dark, default: .init()].cap(end.map { $0 - SIMD3(0, 0, 0.04) }, facing: SIMD3(0, 0, 1))
        // The mouth: the airbox's face round it, its lip, the duct down to the engine.
        func mouth(_ z: Float, _ share: Float) -> [SIMD3<Float>] {
            let middle = P(0, 0.9)
            let outline = [P(0, 0.8), P(0.06, 0.8), P(0.098, 0.806), P(0.112, 0.83), P(0.107, 0.87), P(0.095, 0.925), P(0.073, 0.975), P(0.045, 0.998), P(0, 1.002)]
            let ring = Section(z: z, outline: outline.map { middle + ($0 - middle) * share })
            return Section.rings([ring, Section(z: z + 1, outline: ring.outline)], mirrored: true, step: 1, fine: 6)[0]
        }
        let face = Section.rings(Array(shape.prefix(2)), mirrored: true, step: 1, fine: 6)[0]
        m[.body, default: .init()].tube([face, mouth(0.096, 1.03)], closed: (false, false))
        m[.carbon, default: .init()].tube([mouth(0.096, 1.03), mouth(0.088, 1), mouth(0.096, 0.96)], closed: (false, false))
        inside([mouth(0.096, 0.96), mouth(0.2, 0.9), mouth(0.4, 0.8)], &m[.dark, default: .init()])
        // The pillar that splits it.
        m[.carbon, default: .init()].bar(SIMD3(0, 0.8, 0.125), SIMD3(0, 1.0, 0.125), 0.012, 0.05, up: SIMD3(0, 0, 1))

        // The fin's edge, stepped where the air lets go of it.
        let edge = MonotoneCubic(xs: shape.map(\.z), ys: shape.map { $0.outline.last!.y })
        for k in 0..<10 {
            let (z, long) = (0.56 + Float(k) * 0.068, Float(0.068))
            m[.body, default: .init()].plate([P(z, edge(z) - 0.02), P(z, edge(z) + 0.001), P(z + long, edge(z) + 0.004), P(z + long, edge(z + long) - 0.02)], x: 0, thick: 0.011)
        }
    }

    /// One sidepod: its mouth under a lip raked far forward, a full flank that hangs over the undercut
    /// and runs down to the tail, the dark wall below it.
    private static func sidepod(_ side: Float, _ m: inout Parts) {
        // The wall's foot, its top, the flank's lower lip, its widest, its shoulder, its top, against the chassis.
        func section(_ z: Float, rake: Float = 0, _ points: [P]) -> Section { Section(z: z, rake: rake, outline: points.map { P($0.x * side, $0.y) }) }
        let mouth: [P] = [P(0.2, 0.39), P(0.42, 0.375), P(0.565, 0.4), P(0.668, 0.455), P(0.703, 0.53), P(0.672, 0.598), P(0.5, 0.63), P(0.2, 0.632)]
        let rake: Float = 0.8
        let body: [Section] = [
            section(-0.5, rake: rake, mouth),
            section(-0.36, rake: 0.72, [P(0.2, 0.29), P(0.4, 0.3), P(0.53, 0.338), P(0.66, 0.42), P(0.714, 0.51), P(0.688, 0.598), P(0.5, 0.64), P(0.2, 0.646)]),
            section(-0.1, rake: 0.42, [P(0.27, 0.16), P(0.385, 0.17), P(0.46, 0.25), P(0.632, 0.345), P(0.716, 0.455), P(0.688, 0.567), P(0.5, 0.627), P(0.2, 0.64)]),
            section(0.2, rake: 0.14, [P(0.27, 0.09), P(0.39, 0.1), P(0.447, 0.19), P(0.605, 0.278), P(0.706, 0.39), P(0.676, 0.515), P(0.5, 0.6), P(0.2, 0.628)]),
            section(0.55, [P(0.27, 0.085), P(0.385, 0.095), P(0.435, 0.168), P(0.575, 0.236), P(0.667, 0.335), P(0.642, 0.458), P(0.48, 0.558), P(0.17, 0.6)]),
            section(0.9, [P(0.26, 0.085), P(0.355, 0.095), P(0.4, 0.165), P(0.507, 0.228), P(0.58, 0.315), P(0.558, 0.422), P(0.43, 0.515), P(0.16, 0.56)]),
            section(1.2, [P(0.23, 0.1), P(0.295, 0.11), P(0.333, 0.172), P(0.402, 0.232), P(0.45, 0.312), P(0.435, 0.402), P(0.35, 0.475), P(0.14, 0.515)]),
            section(1.5, [P(0.19, 0.17), P(0.233, 0.18), P(0.26, 0.215), P(0.292, 0.265), P(0.315, 0.33), P(0.305, 0.395), P(0.262, 0.445), P(0.13, 0.475)]),
            section(1.68, [P(0.16, 0.24), P(0.19, 0.25), P(0.214, 0.275), P(0.238, 0.31), P(0.252, 0.355), P(0.246, 0.4), P(0.216, 0.435), P(0.12, 0.455)]),
        ]
        m[.body, default: .init()].skin(body, mirrored: false, step: 0.03, fine: 6, soft: 3, closed: (false, true))
        // The mouth: its lip rounded in, the duct behind it.
        let middle = mouth.reduce(P.zero, +) / Float(mouth.count)
        func ring(_ z: Float, _ share: Float) -> [SIMD3<Float>] {
            let drawn = section(z, rake: rake, mouth.map { middle + ($0 - middle) * share })
            return Section.rings([drawn, section(z + 1, rake: rake, drawn.outline.map { P($0.x * side, $0.y) })], mirrored: false, step: 1, fine: 6)[0]
        }
        m[.body, default: .init()].tube([ring(-0.5, 1), ring(-0.511, 0.975), ring(-0.509, 0.945), ring(-0.48, 0.915)], closed: (false, false))
        inside([ring(-0.48, 0.915), ring(-0.38, 0.88), ring(-0.22, 0.8)], &m[.dark, default: .init()])
        // The vanes across the mouth.
        for (y, z) in [(Float(0.47), Float(-0.47)), (0.55, -0.53)] {
            m[.carbon, default: .init()].bar(SIMD3(side * 0.29, y, z), SIMD3(side * 0.68, y, z), 0.05, 0.008)
        }
    }

    /// A duct seen from within, its far end closed.
    private static func inside(_ rings: [[SIMD3<Float>]], _ mesh: inout MeshBuilder) {
        mesh.hollow(rings)
        if let last = rings.last { mesh.cap(last, facing: SIMD3(0, 0, -1)) }
    }

    /// The floor's boards ahead of a sidepod: a tall panel behind the front wheel, three slats from it
    /// back to the floor, the lowest the deepest, their stays.
    private static func board(_ side: Float) -> Parts {
        var m: Parts = [:]
        var carbon = MeshBuilder()
        // The panel: upright, turned out a little at its tail, its corners round.
        carbon.sheet((0...8).map { i in
            let t = Float(i) / 8
            let round = 0.035 * (1 - (1 - pow(2 * t - 1, 6)).squareRoot())
            let (low, high) = (0.078 + round * 0.5, 0.425 - 0.02 * t - round)
            return (0...6).map { k in
                let v = Float(k) / 6
                return SIMD3(side * (0.842 + 0.014 * t * t - 0.012 * v * v), low + (high - low) * v, -1.05 + 0.18 * t)
            }
        }, thick: 0.011)
        for (low, high, reach) in [(Float(0.085), Float(0.185), Float(0.72)), (0.212, 0.262, 0.68), (0.29, 0.335, 0.62)] {
            carbon.sheet((0...12).map { i in
                let t = Float(i) / 12
                let x = 0.846 - 0.2 * t * t * (reach / 0.62)
                let (a, b) = (low - 0.01 * t, high - (high - 0.15) * 0.3 * t)
                return (0...4).map { k in
                    let v = Float(k) / 4
                    return SIMD3(side * (x - 0.034 * v * v), a + (b - a) * v, -0.9 + reach * t)
                }
            }, thick: 0.007)
        }
        // The stay to the chassis, the camera on the panel, the slats' bracket.
        carbon.aerofoil([Aerofoil(x: side > 0 ? 0.22 : -0.84, y: 0.2, z: -1.02, chord: 0.09, angle: 0.1), Aerofoil(x: side > 0 ? 0.84 : -0.22, y: 0.2, z: -1.02, chord: 0.09, angle: 0.1)], rows: 4)
        carbon.block(SIMD3(0.03, 0.035, 0.05), SIMD3(side * 0.838, 0.442, -0.93), round: 0.5)
        carbon.plate([P(-0.612, 0.085), P(-0.606, 0.305), P(-0.59, 0.305), P(-0.585, 0.085)], x: side * 0.79, thick: 0.006)
        m[.carbon, default: .init()].append(carbon)
        m[.metal, default: .init()].bar(SIMD3(side * 0.3, 0.42, -0.86), SIMD3(side * 0.835, 0.33, -0.95), 0.012, 0.008)
        return m
    }

    /// A wing mirror on its arm from the cockpit's side and its stay from the sidepod.
    private static func mirror(_ side: Float) -> Parts {
        var m: Parts = [:]
        let at = SIMD3<Float>(side * 0.585, 0.755, -0.6)
        // The housing: a box with round edges, its nose full, its top falling away outwards, swept back.
        let across: [Float] = [-0.108, -0.107, -0.102, -0.094, 0, 0.06, 0.094, 0.11, 0.117, 0.12]
        let share: [Float] = [0.55, 0.82, 0.95, 1, 1, 0.97, 0.88, 0.72, 0.52, 0.3]
        m[.trim, default: .init()].tube(zip(across, share).map { x, size in
            (0..<28).map { j in
                let t = 2 * Float.pi * (Float(j) + 0.5) / 28
                let (c, s) = (cos(t), sin(t))
                let square = copysign(pow(abs(c), c > 0 ? 0.3 : 0.6), c)
                let z = square * (c > 0 ? 0.024 : 0.062) * (0.6 + 0.4 * size)
                return at + SIMD3(side * x, copysign(pow(abs(s), 0.42), s) * 0.037 * size + x * 0.03, z + (x + 0.1) * 0.18)
            }
        })
        m[.dark, default: .init()].block(SIMD3(0.196, 0.06, 0.004), at + SIMD3(side * -0.004, 0, 0.0245 + 0.018), round: 0.3)
        m[.glass, default: .init()].sheet([Float(-0.092), 0, 0.084].map { x in
            [Float(-0.025), 0.025].map { y in at + SIMD3(side * x, y + x * 0.03, 0.0275 + (x + 0.1) * 0.18) }
        }, thick: 0.003)
        m[.trim, default: .init()].sweep(
            [SIMD3(side * 0.25, 0.672, -0.66), SIMD3(side * 0.38, 0.69, -0.65), SIMD3(side * 0.49, 0.728, -0.62)], width: 0.05, height: 0.013, around: 10)
        m[.trim, default: .init()].sweep(
            [SIMD3(side * 0.6, 0.6, -0.57), SIMD3(side * 0.612, 0.67, -0.585), SIMD3(side * 0.6, 0.735, -0.6)], width: 0.01, height: 0.045, up: SIMD3(0, 0, 1), around: 10)
        return m
    }

    /// The floor from the bib to the diffuser: its raised edge, the winglets along it, the cut ahead of
    /// the rear wheel; the diffuser's walls and strakes, the tail's winglets.
    private static func floor(_ m: inout Parts) {
        func plank(_ z: Float, _ half: Float, _ y: Float, edge: Float = 0) -> Section {
            Section(z: z, outline: [
                P(0, y - 0.015), P(half * 0.5, y - 0.015), P(half * 0.92, y - 0.012), P(half, y + edge), P(half - 0.006, y + 0.012 + edge),
                P(half * 0.9, y + 0.013), P(half * 0.5, y + 0.015), P(half * 0.2, y + 0.015), P(0, y + 0.015),
            ])
        }
        m[.floor, default: .init()].skin([
            plank(-1.225, 0.1, 0.075), plank(-1.15, 0.15, 0.065), plank(-0.98, 0.2, 0.06), plank(-0.82, 0.4, 0.058), plank(-0.55, 0.55, 0.058, edge: 0.01),
            plank(-0.36, 0.665, 0.058, edge: 0.03), plank(-0.15, 0.715, 0.058, edge: 0.04), plank(0.3, 0.725, 0.06, edge: 0.03), plank(1.0, 0.725, 0.062, edge: 0.03),
            plank(1.2, 0.7, 0.063, edge: 0.03), plank(1.33, 0.58, 0.065, edge: 0.02), plank(1.45, 0.42, 0.07), plank(1.6, 0.365, 0.085),
            plank(1.77, 0.36, 0.135), plank(1.915, 0.365, 0.21),
        ], mirrored: true, step: 0.05, fine: 3)
        // The plank under it, the skid blocks let into it.
        m[.dark, default: .init()].block(SIMD3(0.3, 0.012, 2.7), SIMD3(0, 0.038, 0.1), round: 0.02)
        for z: Float in [-0.95, 0.35, 1.2] { m[.metal, default: .init()].block(SIMD3(0.12, 0.006, 0.18), SIMD3(0, 0.032, z), round: 0.1) }
        for side: Float in [-1, 1] {
            // The edge's long winglet on its brackets, then the short vanes ahead of the rear tyre.
            m[.carbon, default: .init()].sheet(
                (0...10).map { i in
                    let t = Float(i) / 10
                    let (z, x) = (-0.12 + 1.02 * t, side * (0.722 - 0.012 * t))
                    return [SIMD3(x + side * 0.012, 0.128 + 0.016 * t, z), SIMD3(x - side * 0.02, 0.143 + 0.016 * t, z), SIMD3(x - side * 0.056, 0.139 + 0.016 * t, z)]
                }, thick: 0.006)
            for z: Float in [-0.05, 0.25, 0.55, 0.84] {
                m[.carbon, default: .init()].bar(SIMD3(side * 0.69, 0.07, z), SIMD3(side * 0.695, 0.142, z), 0.045, 0.005, up: SIMD3(1, 0, 0))
            }
            for (k, z) in [Float(0.95), 1.06, 1.17].enumerated() {
                let x = 0.72 - Float(k) * 0.028
                m[.metal, default: .init()].sheet((0...4).map { i in
                    let t = Float(i) / 4
                    return [SIMD3(side * x, 0.092, z + 0.13 * t), SIMD3(side * (x + 0.012 - 0.03 * t), 0.112 + 0.016 * t, z + 0.13 * t), SIMD3(side * (x - 0.05), 0.124 + 0.03 * t, z + 0.13 * t)]
                }, thick: 0.004)
            }
            // The diffuser's wall, its cut near the floor, and the strakes.
            for (x, low, last) in [(Float(0.362), Float(0.05), Float(1.95)), (0.24, 0.075, 1.9), (0.11, 0.085, 1.87)] {
                m[.floor, default: .init()].plate([P(1.42, low), P(1.44, 0.095), P(1.72, 0.14), P(last, 0.235), P(last + 0.015, 0.17), P(last - 0.05, low + 0.02)], x: side * x, thick: 0.008)
            }
            // The curled fences beside the rear tyre, the tail's stacked winglets inside it.
            for (x, z, high) in [(Float(0.44), Float(1.44), Float(0.2)), (0.5, 1.38, 0.15)] {
                m[.carbon, default: .init()].sheet((0...5).map { i in
                    let t = Float(i) / 5
                    return (0...3).map { k in
                        let v = Float(k) / 3
                        return SIMD3(side * (x - 0.05 * t + 0.03 * v * v), 0.06 + (high - 0.06) * v * (0.6 + 0.4 * t), z + 0.2 * t)
                    }
                }, thick: 0.006)
            }
            for (y, reach) in [(Float(0.235), Float(0.465)), (0.3, 0.475), (0.365, 0.475), (0.43, 0.465)] {
                let (a, b) = side > 0 ? (Float(0.37), reach) : (-reach, -0.37)
                m[.carbon, default: .init()].aerofoil([Aerofoil(x: a, y: y, z: 1.93, chord: 0.12, angle: 0.4), Aerofoil(x: b, y: y + 0.012, z: 1.94, chord: 0.12, angle: 0.4)], rows: 3)
            }
            m[.carbon, default: .init()].plate([P(1.9, 0.2), P(1.9, 0.44), P(2.03, 0.5), P(2.07, 0.47), P(2.05, 0.24), P(1.98, 0.2)], x: side * 0.47, thick: 0.007)
        }
    }

    /// The gearbox and its squared crash structure with the rain light, the exhaust.
    private static func tailEnd(_ m: inout Parts) {
        func beam(_ z: Float, _ y: Float, _ w: Float, _ h: Float) -> Section {
            Section(z: z, outline: [P(0, y - h), P(w * 0.86, y - h), P(w, y - h * 0.8), P(w, y + h * 0.8), P(w * 0.86, y + h), P(0, y + h)])
        }
        m[.carbon, default: .init()].skin([
            beam(1.4, 0.32, 0.14, 0.13), beam(1.75, 0.335, 0.115, 0.12), beam(2.05, 0.35, 0.085, 0.095), beam(2.36, 0.356, 0.064, 0.086),
            beam(2.5, 0.357, 0.061, 0.085), beam(2.535, 0.357, 0.056, 0.079),
        ], mirrored: true)
        // The rain light: a ring of lamps in its dark glass.
        m[.glass, default: .init()].block(SIMD3(0.09, 0.135, 0.008), SIMD3(0, 0.357, 2.537), round: 0.5)
        m[.lamp, default: .init()].sweep(
            (0...32).map { k in
                let t = 2 * Float.pi * Float(k) / 32
                return SIMD3(0.029 * cos(t), 0.357 + 0.046 * sin(t), 2.542)
            }, width: 0.014, height: 0.01, up: SIMD3(0, 0, 1), around: 8)
        let pipe: [(Float, Float)] = [(1.6, 0.066), (1.93, 0.062), (1.965, 0.062), (1.968, 0.057), (1.75, 0.054)]
        let rings = pipe.map { z, r in (0..<32).map { j in SIMD3(cos(2 * Float.pi * Float(j) / 32) * r, 0.515 + sin(2 * Float.pi * Float(j) / 32) * r, z) } }
        m[.metal, default: .init()].tube(Array(rings[0...3]), closed: (false, false))
        inside(Array(rings[3...4].reversed()), &m[.dark, default: .init()])
        // The jack's hook under the tail.
        m[.metal, default: .init()].bar(SIMD3(-0.03, 0.262, 2.44), SIMD3(0.03, 0.262, 2.44), 0.014, 0.014)
    }

    /// Wishbones, push rods, track rods, the drive shafts, to the wheels' own hubs; the brakes' ducts
    /// inside the wheels turn with them (`CarWheels.swift`).
    private static func suspension(_ m: inout Parts) {
        var arms = MeshBuilder()
        /// An arm shaped to the air, `chord` along the car.
        func arm(_ side: Float, _ a: SIMD3<Float>, _ b: SIMD3<Float>, chord: Float = 0.06, thick: Float = 0.016) {
            let flip = SIMD3<Float>(side, 1, 1)
            arms.bar(a * flip, b * flip, chord, thick)
        }
        let (front, rear) = (frontAxle, rearAxle)
        for side: Float in [-1, 1] {
            // Front: the upper arms from the chassis's shoulder, the lower ones, the steering's rod, the push rod.
            // They meet near the wheel's middle, clear of the tyre at full lock.
            arm(side, SIMD3(0.14, 0.545, front - 0.16), SIMD3(0.69, 0.515, front - 0.01), chord: 0.085)
            arm(side, SIMD3(0.19, 0.585, front + 0.34), SIMD3(0.69, 0.5, front - 0.015), chord: 0.07)
            arm(side, SIMD3(0.11, 0.285, front - 0.18), SIMD3(0.69, 0.195, front - 0.01), chord: 0.065)
            arm(side, SIMD3(0.17, 0.24, front + 0.36), SIMD3(0.69, 0.195, front), chord: 0.065)
            arm(side, SIMD3(0.13, 0.36, front - 0.2), SIMD3(0.69, 0.3, front - 0.115), chord: 0.055)
            arm(side, SIMD3(0.16, 0.565, front + 0.1), SIMD3(0.68, 0.225, front + 0.01), chord: 0.036, thick: 0.028)
            // Rear.
            arm(side, SIMD3(0.17, 0.46, rear - 0.34), SIMD3(0.6, 0.535, rear - 0.02), chord: 0.07)
            arm(side, SIMD3(0.12, 0.45, rear + 0.16), SIMD3(0.6, 0.535, rear + 0.02), chord: 0.07)
            arm(side, SIMD3(0.2, 0.22, rear - 0.36), SIMD3(0.6, 0.185, rear - 0.01))
            arm(side, SIMD3(0.12, 0.24, rear + 0.18), SIMD3(0.6, 0.185, rear + 0.02))
            arm(side, SIMD3(0.12, 0.35, rear + 0.02), SIMD3(0.6, 0.355, rear), chord: 0.055, thick: 0.055)
            arm(side, SIMD3(0.15, 0.25, rear - 0.12), SIMD3(0.59, 0.5, rear - 0.03), chord: 0.032, thick: 0.028)
        }
        m[.carbon, default: .init()].append(arms)
    }

    /// On and under the nose: its dark chin on the wing, cameras, the pitot, aerials.
    private static func nose(_ m: inout Parts) {
        var carbon = MeshBuilder()
        // The chin: a rounded box from the tip down onto the plane, cut off square behind.
        func chin(_ z: Float, _ half: Float, _ low: Float, _ high: Float) -> Section {
            Section(z: z, outline: [
                P(0, low), P(half * 0.86, low), P(half, low + 0.014), P(half, (low + high) / 2), P(half * 0.985, high - 0.012), P(half * 0.86, high), P(0, high + 0.004),
            ])
        }
        carbon.skin([
            chin(-2.905, 0.058, 0.108, 0.176), chin(-2.89, 0.082, 0.1, 0.186), chin(-2.85, 0.1, 0.096, 0.2), chin(-2.72, 0.108, 0.096, 0.262),
            chin(-2.58, 0.112, 0.098, 0.31), chin(-2.565, 0.108, 0.102, 0.31),
        ], mirrored: true, step: 0.02)
        for side: Float in [-1, 1] {
            // The cameras' pods on their stubs.
            carbon.block(SIMD3(0.05, 0.034, 0.11), SIMD3(side * 0.235, 0.47, -2.0), round: 0.5)
            carbon.bar(SIMD3(side * 0.12, 0.465, -2.0), SIMD3(side * 0.22, 0.47, -2.0), 0.07, 0.012)
        }
        // The pitot's mast, the telemetry's aerials.
        carbon.bar(SIMD3(0, 0.665, -1.22), SIMD3(0, 0.8, -1.22), 0.012, 0.007)
        carbon.bar(SIMD3(0, 0.795, -1.21), SIMD3(0, 0.8, -1.31), 0.006, 0.006)
        carbon.bar(SIMD3(0, 0.655, -1.36), SIMD3(0, 0.75, -1.36), 0.006, 0.004)
        for x: Float in [-0.012, 0.012] { carbon.bar(SIMD3(0, 0.745, -1.36), SIMD3(x, 0.86, -1.36), 0.0035, 0.0035) }
        m[.carbon, default: .init()].append(carbon)
    }

    /// On the airbox: the T camera with its fins, the horns beside it, the aerials' box behind.
    private static func camera(_ m: inout Parts) {
        var carbon = MeshBuilder()
        // The stalk, narrow at its foot; the camera across it, a wing each side.
        carbon.skin([
            Section(z: 0.15, outline: [P(0, 1.0), P(0.02, 1.0), P(0.024, 1.03), P(0.03, 1.08), P(0.02, 1.095), P(0, 1.098)]),
            Section(z: 0.17, outline: [P(0, 1.0), P(0.03, 1.0), P(0.034, 1.03), P(0.044, 1.085), P(0.03, 1.108), P(0, 1.112)]),
            Section(z: 0.27, outline: [P(0, 1.0), P(0.026, 1.0), P(0.03, 1.03), P(0.044, 1.085), P(0.03, 1.108), P(0, 1.112)]),
            Section(z: 0.33, outline: [P(0, 1.0), P(0.008, 1.0), P(0.01, 1.03), P(0.03, 1.08), P(0.02, 1.1), P(0, 1.104)]),
        ], mirrored: true)
        carbon.aerofoil([
            Aerofoil(x: -0.155, y: 1.09, z: 0.215, chord: 0.085, angle: 0.02, thick: 0.2), Aerofoil(x: -0.05, y: 1.092, z: 0.185, chord: 0.12, angle: 0.02, thick: 0.24),
            Aerofoil(x: 0.05, y: 1.092, z: 0.185, chord: 0.12, angle: 0.02, thick: 0.24), Aerofoil(x: 0.155, y: 1.09, z: 0.215, chord: 0.085, angle: 0.02, thick: 0.2),
        ], rows: 12)
        for (x, z) in [(Float(-0.03), Float(0.21)), (0.03, 0.21), (0, 0.29)] {
            carbon.plate([P(z - 0.018, 1.1), P(z - 0.01, 1.135), P(z + 0.008, 1.135), P(z + 0.02, 1.1)], x: x, thick: 0.007)
        }
        m[.camera, default: .init()].append(carbon)
        carbon = MeshBuilder()
        for side: Float in [-1, 1] {
            // A stub with the flag on it, a small wing behind.
            carbon.block(SIMD3(0.07, 0.034, 0.11), SIMD3(side * 0.1, 0.954, 0.29), round: 0.3)
            let (a, b) = side > 0 ? (Float(0.08), Float(0.22)) : (-0.22, -0.08)
            let (near, far) = (Aerofoil(x: 0, y: 0.95, z: 0.3, chord: 0.11, angle: 0.03, thick: 0.18), Aerofoil(x: 0, y: 0.938, z: 0.33, chord: 0.085, angle: 0.03, thick: 0.18))
            func at(_ x: Float, _ s: Aerofoil) -> Aerofoil {
                var s = s
                s.x = x
                return s
            }
            carbon.aerofoil(side > 0 ? [at(a, near), at(b, far)] : [at(a, far), at(b, near)], rows: 6)
        }
        carbon.block(SIMD3(0.05, 0.02, 0.12), SIMD3(0, 1.027, 0.44), round: 0.3)
        carbon.bar(SIMD3(0, 1.03, 0.46), SIMD3(0, 1.09, 0.48), 0.014, 0.003)
        m[.carbon, default: .init()].append(carbon)
    }

    /// The halo: its hoop round the driver's head on its two mounts, the pillar ahead, the small wing
    /// along its brow.
    private static func halo(_ m: inout Parts) {
        // Round the hoop: θ = 0 ahead, ±124° at the mounts; it rises towards the front.
        func point(_ degrees: Float, out: Float = 0, up: Float = 0) -> SIMD3<Float> {
            let theta = degrees * .pi / 180
            return SIMD3((0.335 + out) * sin(theta), 0.845 + 0.09 * cos(theta * 0.78) + up, -0.3 - (0.42 + out) * cos(theta))
        }
        var hoop = MeshBuilder()
        let ends = [-1, 1].map { (side: Float) -> [SIMD3<Float>] in
            let end = point(side * 124)
            return [SIMD3(end.x + side * 0.006, 0.79, end.z + 0.09), SIMD3(end.x + side * 0.004, 0.72, end.z + 0.16), SIMD3(end.x, 0.67, end.z + 0.2)]
        }
        hoop.sweep(ends[0].reversed() + (0...44).map { point(-124 + 248 * Float($0) / 44) } + ends[1], width: 0.06, height: 0.052, around: 20)
        let front = point(0)
        hoop.sweep(
            [front + SIMD3(0, 0.004, 0.012), SIMD3(0, 0.89, front.z - 0.05), SIMD3(0, 0.79, front.z - 0.135), SIMD3(0, 0.66, front.z - 0.225)],
            width: 0.036, height: 0.085, up: SIMD3(0, 0, -1), around: 16)
        hoop.sheet((0...20).map { k in
            let a = -62 + 124 * Float(k) / 20
            return [point(a, out: 0.055, up: 0.03), point(a, out: 0.022, up: 0.046), point(a, out: -0.012, up: 0.045)]
        }, thick: 0.007)
        for side: Float in [-1, 1] {
            hoop.sheet((0...8).map { k in
                let a = side * (66 + 40 * Float(k) / 8)
                return [point(a, out: 0.045, up: 0.028), point(a, out: 0.02, up: 0.04), point(a, out: 0, up: 0.038)]
            }, thick: 0.006)
        }
        // The knot where the pillar meets it, flat ahead.
        hoop.block(SIMD3(0.12, 0.062, 0.07), front + SIMD3(0, -0.006, -0.012), round: 0.45)
        m[.halo, default: .init()].append(hoop)
    }

    /// The height of the halo's hoop, its tube's middle, at the angle of `p` round it.
    static func hoop(_ p: SIMD3<Float>) -> Float { 0.845 + 0.09 * cos(atan2(p.x / 0.335, -(p.z + 0.3) / 0.42) * 0.78) }
}
