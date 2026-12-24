import AltF1Core
import Foundation
import simd

/// Jeddah's landmarks on the horizon (X.5f; the web's `createJeddahTower`, `createKingFahdFountain`
/// and `onHorizon`): the Jeddah Tower 10 km to the north and King Fahd's Fountain 13 km to the south,
/// both beyond the camera's far plane, so drawn on the horizon in their real directions, as tall
/// as the real ones look from the track (01_docs/themes.md).
nonisolated extension SceneryGeometry {
    /// Where far landmarks stand: a circle round the track's centre inside the camera's far plane
    /// from anywhere on the track. A landmark beyond it is pulled in to it and scaled with it.
    struct Horizon {
        let centre: Vec2
        let radius: Double

        /// The scale of a landmark standing at `p` (1 within the circle).
        func scale(_ p: Vec2) -> Float {
            let distance = (p - centre).length
            return distance > radius ? Float(radius / distance) : 1
        }

        /// A point of a landmark whose footprint's middle is `middle`: pulled in towards the centre
        /// with it, scaled with it.
        func place(_ p: Vec2, _ y: Float, middle: Vec2) -> SIMD3<Float> {
            let k = Double(scale(middle))
            let q = centre + (p - centre) * k
            return SIMD3(Float(q.x), y * Float(k), Float(q.z))
        }
    }

    static func horizon(_ track: Track, _ look: CircuitLook) -> Horizon {
        let b = trackBounds(track, margin: 0)
        let centre = Vec2((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)
        let reach = hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2
        let far = Double(look.farPlane ?? CircuitLook.defaultFarPlane)
        return Horizon(centre: centre, radius: max(600, far - reach - 100))
    }

    // MARK: The Jeddah Tower

    /// The tower's loft: steps round, rings up, its core between the wings, each wing's taper; the
    /// unclad floodlit floors above this share of its height.
    private static let towerSteps = 48
    private static let towerRings = 16
    private static let towerCore = 0.42
    private static let wingTaper = [0.22, 0.32, 0.42]
    private static let unclad = 0.9
    /// Its unfinished top (m): the core above the last floor, the cranes.
    private static let coreRise: Float = 18
    private static let craneMast: Float = 42
    private static let craneJib: Float = 58
    private static let craneCounter: Float = 20
    /// Aviation lights up the wings, this far apart; drawn this big (m) so that they still shine a
    /// pixel or two wide from the track, as the real ones do from afar.
    private static let aviationStep = 60.0
    private static let lightSize: Float = 10

    /// The Jeddah Tower (Kingdom Tower), under construction: three wings round a core, each tapering
    /// at its own rate (the real one's sloping faces), as high as OSM has it (376 m); dark glass lit
    /// floor by floor, the unclad top floors and the core above them floodlit, three tower cranes,
    /// red aviation lights up the wings and on the cranes, work lights.
    static func addJeddahTower(_ parts: inout SceneryParts, _ ring: [Vec2], height: Float, horizon: Horizon) {
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        let r0 = ring.map { ($0 - c).length }.max() ?? 40
        let farCorner = ring.max { ($0 - c).length < ($1 - c).length }!
        let wing0 = atan2(farCorner.z - c.z, farCorner.x - c.x)
        let k = horizon.scale(c)
        func at(_ p: Vec2, _ y: Float) -> SIMD3<Float> { horizon.place(p, y, middle: c) }
        func radius(_ angle: Double, _ up: Double) -> Double {
            var wings = 0.0
            for (w, taper) in wingTaper.enumerated() {
                let bump = pow(max(0, cos(angle - wing0 - Double(w) * 2 * .pi / 3)), 3)
                wings += bump * (1 - taper * up)
            }
            return r0 * (towerCore + (1 - towerCore) * wings)
        }
        func point(_ angle: Double, _ up: Double) -> Vec2 {
            c + Vec2(cos(angle), sin(angle)) * radius(angle, up)
        }
        // The facade: eight bays and floors (3.2 m) per texture repeat, in the tower's own metres.
        let cell: Float = 3.2 * 8
        for j in 0..<towerRings {
            let (up0, up1) = (Double(j) / Double(towerRings), Double(j + 1) / Double(towerRings))
            let (y0, y1) = (height * Float(up0), height * Float(up1))
            let part: SceneryParts.Part = up0 >= unclad ? .towerTop : .towerGlass
            let inside = at(c, (y0 + y1) / 2)
            var u: Float = 0
            for i in 0..<towerSteps {
                let (a0, a1) = (Double(i) / Double(towerSteps) * 2 * .pi, Double(i + 1) / Double(towerSteps) * 2 * .pi)
                let du = Float((point(a1, up0) - point(a0, up0)).length) / cell
                parts[part].face(
                    [at(point(a0, up0), y0), at(point(a1, up0), y0), at(point(a1, up1), y1), at(point(a0, up1), y1)],
                    inside: inside,
                    uv: [SIMD2(u, y0 / cell), SIMD2(u + du, y0 / cell), SIMD2(u + du, y1 / cell), SIMD2(u, y1 / cell)])
                u += du
            }
        }
        // The last floor: a fan round the core.
        let top = (0...towerSteps).map { point(Double($0) / Double(towerSteps) * 2 * .pi, 1) }
        for i in 0..<towerSteps {
            parts[.towerTop].face([at(c, height), at(top[i], height), at(top[i + 1], height)], inside: at(c, height - 1), uv: [])
        }
        // The core above it, lit by the work lights round its foot.
        let coreRadius = Float(r0 * towerCore * 0.8)
        parts[.towerTop].prism(placed(at(c, height), scale: SIMD3(repeating: k)), sides: 12, bottom: coreRadius, top: coreRadius, height: coreRise)
        let deck = height + coreRise
        for w in 0..<6 {
            let a = Double(w) / 6 * 2 * .pi
            let p = c + Vec2(cos(a), sin(a)) * Double(coreRadius)
            parts[.workLight].box(placed(at(p, deck), scale: SIMD3(repeating: lightSize * 0.8 * k)))
        }
        // Three tower cranes on the core, their jibs turned every way, a red light on each mast
        // and jib tip.
        for w in 0..<3 {
            let a = wing0 + Double(w) * 2 * .pi / 3 + .pi / 3
            let foot = c + Vec2(cos(a), sin(a)) * Double(coreRadius) * 0.6
            let mastTop = deck + craneMast + Float(w) * 6
            let jib = a + 0.9 * Double(w)
            let along = Vec2(cos(jib), sin(jib))
            let yaw = Float(atan2(along.x, along.z))
            let mast = mastTop - deck
            parts[.craneSteel].box(placed(at(foot, deck + mast / 2), scale: SIMD3(2.4, mast, 2.4) * k))
            parts[.craneSteel].box(
                placed(at(foot + along * Double(craneJib / 2), mastTop), yaw: yaw, scale: SIMD3(2, 2, craneJib) * k))
            parts[.craneSteel].box(
                placed(at(foot - along * Double(craneCounter / 2), mastTop), yaw: yaw, scale: SIMD3(3, 3, craneCounter) * k))
            parts[.aviationLight].box(placed(at(foot, mastTop + 4), scale: SIMD3(repeating: lightSize * k)))
            parts[.aviationLight].box(placed(at(foot + along * Double(craneJib), mastTop + 1.5), scale: SIMD3(repeating: lightSize * k)))
        }
        // Red lights up each wing's edge.
        for w in 0..<3 {
            let a = wing0 + Double(w) * 2 * .pi / 3
            var y = aviationStep
            while y < Double(height) {
                let p = c + Vec2(cos(a), sin(a)) * (radius(a, y / Double(height)) + 1)
                parts[.aviationLight].box(placed(at(p, Float(y)), scale: SIMD3(repeating: lightSize * k)))
                y += aviationStep
            }
        }
    }

    // MARK: King Fahd's Fountain

    /// Its jet (OSM: 312 m), how much of it rises in a column.
    private static let fountainHeight: Float = 312
    private static let fountainColumn: Float = 0.85

    /// King Fahd's Fountain, in the sea off the Corniche: the world's tallest jet, lit white at
    /// night: a glowing column rising from a cloud of spray, its crown spreading, the water falling
    /// back in a wide veil drifting downwind.
    static func addKingFahdFountain(_ parts: inout SceneryParts, _ ring: [Vec2], horizon: Horizon) {
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        func at(_ p: Vec2, _ y: Float) -> SIMD3<Float> { horizon.place(p, y, middle: c) }
        let top = fountainHeight * fountainColumn
        addTube(&parts[.fountainJet], c, bottom: 6, top: 14, from: 0, to: top, sides: 10, at)
        addTube(&parts[.fountainSpray], c + Vec2(6, 0), bottom: 14, top: 34, from: top * 0.8, to: fountainHeight, sides: 16, at)
        let veil = top * 0.95
        addTube(&parts[.fountainSpray], c + Vec2(25, 0), bottom: 85, top: 30, from: 0, to: veil, sides: 16, at)
        addTube(&parts[.fountainSpray], c + Vec2(15, 0), bottom: 75, top: 60, from: 0, to: 26, sides: 16, at)
    }

    /// An open tube of water round `centre`, `bottom` to `top` radius (m) from `from` to `to` m up; its
    /// uv: round it, up it (`spraySurface`).
    static func addTube(
        _ builder: inout MeshBuilder, _ centre: Vec2, bottom: Double, top: Double, from: Float, to: Float, sides: Int,
        _ at: (Vec2, Float) -> SIMD3<Float>
    ) {
        let base = UInt32(builder.positions.count)
        for i in 0...sides {
            let a = Double(i) / Double(sides) * 2 * .pi
            let out = Vec2(cos(a), sin(a))
            builder.positions += [at(centre + out * bottom, from), at(centre + out * top, to)]
            builder.normals += [SIMD3(Float(out.x), 0, Float(out.z)), SIMD3(Float(out.x), 0, Float(out.z))]
            builder.uvs += [SIMD2(Float(i) / Float(sides), 0), SIMD2(Float(i) / Float(sides), 1)]
        }
        for i in 0..<UInt32(sides) {
            let k = base + 2 * i
            builder.indices += [k, k + 1, k + 2, k + 2, k + 1, k + 3]
        }
    }
}
