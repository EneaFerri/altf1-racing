import AltF1Core
import Foundation
import simd

/// Las Vegas' landmarks (the web's `createSphere`, `createEiffel`, `createFountains`, `createStrat`):
/// the Sphere's LED ball, Paris's Eiffel Tower drawn bar by bar, the Fountains of Bellagio in their
/// lake and the Strat far up the Strip; and the hotels' neon crowns.
nonisolated extension SceneryGeometry {
    private static func centroid(_ ring: [Vec2]) -> Vec2 { ring.reduce(Vec2.zero, +) * (1 / Double(ring.count)) }

    // MARK: The Sphere

    /// The Sphere: a ball on its footprint, sunk so that its top is as high as the building; its uv is
    /// the direction from its middle (`sphereSurface` draws its picture by it).
    static func addSphere(_ parts: inout SceneryParts, _ ring: [Vec2], base: Float, height: Float) {
        let c = centroid(ring)
        let radius = Float(ring.map { ($0 - c).length }.max() ?? 80)
        let middle = SIMD3(Float(c.x), base + height - radius, Float(c.z))
        let (around, up) = (96, 48)
        parts.edit(.ledSphere) { mesh in
            let first = UInt32(mesh.positions.count)
            for j in 0...up {
                let e = (Float(j) / Float(up) - 0.5) * .pi
                for i in 0...around {
                    let a = Float(i) / Float(around) * 2 * .pi
                    let n = SIMD3(cos(e) * cos(a), sin(e), cos(e) * sin(a))
                    mesh.positions.append(middle + n * radius)
                    mesh.normals.append(n)
                    mesh.uvs.append(SIMD2(Float(i) / Float(around), Float(j) / Float(up)))
                }
            }
            let row = UInt32(around + 1)
            for j in 0..<UInt32(up) {
                for i in 0..<UInt32(around) {
                    let a = first + j * row + i
                    mesh.indices += [a, a + row, a + 1, a + 1, a + row, a + row + 1]
                }
            }
        }
    }

    // MARK: The Eiffel Tower

    /// Its platforms' share of its height, the first of them on four legs apart.
    private static let eiffelDecks: [Float] = [0.19, 0.38]
    /// Half its width at the ground (m), and how fast it narrows.
    private static let eiffelBase: Float = 22

    /// Half the tower's width at `t` of its height.
    private static func eiffelHalf(_ t: Float) -> Float { eiffelBase * (exp(-3.3 * t) * 0.97 + 0.03 * (1 - t)) }

    /// Paris Las Vegas's Eiffel Tower, half the real one, gilded by its lights: four lattice legs curving
    /// in to one pylon above the second platform, arches between their feet, the platforms, the mast.
    static func addEiffelTower(_ parts: inout SceneryParts, _ ring: [Vec2], base: Float, height: Float) {
        let c = centroid(ring)
        let at = SIMD3(Float(c.x), base, Float(c.z))
        // Square to its footprint's longest wall.
        let wall = ring.indices.map { ring[($0 + 1) % ring.count] - ring[$0] }.max { $0.length < $1.length }!
        let frame = placed(at, yaw: Float(atan2(wall.x, wall.z)))
        let top = height * 0.94
        parts.edit(.goldSteel) { steel in
            func bar(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ width: Float) {
                steel.bar(frame.point(a), frame.point(b), width: width, height: width)
            }
            /// A square section's corners `half` wide round `middle`.
            func square(_ middle: SIMD2<Float>, _ half: Float, _ y: Float) -> [SIMD3<Float>] {
                [SIMD2(-1, -1), SIMD2(1, -1), SIMD2(1, 1), SIMD2(-1, 1)].map { (k: SIMD2<Float>) in
                    SIMD3(middle.x + k.x * half, y, middle.y + k.y * half)
                }
            }
            /// A storey of lattice between two sections: the uprights, a ring, crossed braces.
            func storey(_ low: [SIMD3<Float>], _ high: [SIMD3<Float>], _ width: Float) {
                for k in 0..<4 {
                    let n = (k + 1) % 4
                    bar(low[k], high[k], width)
                    bar(high[k], high[n], width * 0.6)
                    bar(low[k], high[n], width * 0.5)
                    bar(low[n], high[k], width * 0.5)
                }
            }
            // The legs, up to the second platform; each as wide as two fifths of the tower there.
            let joined = eiffelDecks[1]
            let storeys = 16
            for sx: Float in [-1, 1] {
                for sz: Float in [-1, 1] {
                    func leg(_ k: Int) -> [SIMD3<Float>] {
                        let t = joined * Float(k) / Float(storeys)
                        let (half, own) = (eiffelHalf(t), eiffelHalf(t) * (0.27 + 0.2 * t / joined))
                        return square(SIMD2(sx, sz) * (half - own), own, t * top)
                    }
                    for k in 0..<storeys { storey(leg(k), leg(k + 1), 0.55) }
                }
            }
            // The pylon above it.
            let floors = 26
            for k in 0..<floors {
                let (t0, t1) = (joined + (1 - joined) * Float(k) / Float(floors), joined + (1 - joined) * Float(k + 1) / Float(floors))
                storey(square(.zero, eiffelHalf(t0), t0 * top), square(.zero, eiffelHalf(t1), t1 * top), 0.55 - 0.2 * t0)
            }
            // The arches between the feet, under the first platform.
            let spring = eiffelDecks[0] * top
            for side in 0..<4 {
                let turn = simd_quatf(angle: Float(side) * .pi / 2, axis: SIMD3(0, 1, 0))
                for rim: Float in [1, 0.9] {
                    var last: SIMD3<Float>?
                    for k in 0...16 {
                        let a = Float(k) / 16 * .pi
                        let y = spring * (0.12 + 0.76 * rim * sin(a))
                        let p = turn.act(SIMD3(cos(a) * eiffelBase * 0.56 * rim, y, eiffelHalf(y / top) - 0.5))
                        if let last { bar(last, p, 0.5) }
                        last = p
                    }
                }
            }
        }
        // The platforms, lit from within, and the lantern under the mast.
        for deck in eiffelDecks {
            let wide = eiffelHalf(deck) * 2 + 3
            parts[.goldSteel].box(frame * placed(SIMD3(0, deck * top, 0), scale: SIMD3(wide, 0.8, wide)))
            parts[.goldLight].box(frame * placed(SIMD3(0, deck * top + 1.9, 0), scale: SIMD3(wide - 1.5, 2.6, wide - 1.5)))
            parts[.goldSteel].box(frame * placed(SIMD3(0, deck * top + 3.5, 0), scale: SIMD3(wide, 0.6, wide)))
        }
        parts[.goldLight].prism(frame * placed(SIMD3(0, top, 0)), sides: 8, bottom: 2.4, top: 1.6, height: height * 0.025)
        parts[.goldSteel].prism(frame * placed(SIMD3(0, top, 0)), sides: 6, bottom: 0.5, top: 0.15, height: height * 0.06)
        parts[.aviationLight].box(frame * placed(SIMD3(0, height, 0), scale: SIMD3(repeating: 1)))
    }

    // MARK: The Fountains of Bellagio

    /// Jets along the lake, their tallest height (m).
    private static let fountainJets = 44
    private static let tallestJet: Float = 55

    /// The Fountains of Bellagio in the lake `lake`, its water at `level`: a row of lit jets swaying in
    /// height along it, mist at their feet, a ring of small ones round the middle.
    static func addBellagioFountains(_ parts: inout SceneryParts, _ ring: [Vec2], lake: [Vec2], level: Float) {
        let c = centroid(ring)
        let far = lake.max { ($0 - c).length < ($1 - c).length }!
        let row = far - c
        var spots: [(at: Vec2, height: Float)] = (0..<fountainJets).map { i in
            let t = Double(i) / Double(fountainJets - 1) * 2 - 1
            return (c + row * (t * 0.8), tallestJet * Float(0.3 + 0.7 * abs(cos(t * .pi * 1.5))))
        }
        for k in 0..<24 {
            let a = Double(k) / 24 * 2 * .pi
            spots.append((c + Vec2(cos(a), sin(a)) * 16, 14))
        }
        for (at, height) in spots where insidePolygon(at, lake) {
            func tube(_ part: SceneryParts.Part, _ bottom: Double, _ top: Double, _ to: Float) {
                addTube(&parts[part], at, bottom: bottom, top: top, from: 0, to: to, sides: 12) { SIMD3(Float($0.x), level + $1, Float($0.z)) }
            }
            tube(.fountainJet, 0.3, 0.7, height * 0.94)
            // The water falling back round it, thinning upwards; the mist it lands in.
            tube(.fountainSpray, 1.4 + Double(height) * 0.03, 0.8, height)
            tube(.fountainSpray, 4, 3, 3.5)
        }
    }

    // MARK: The Strat

    /// The Strat, 4 km up the Strip: three concrete legs into a shaft, the lit pod three quarters up,
    /// the mast and its red light; on the horizon when it stands beyond it.
    static func addStrat(_ parts: inout SceneryParts, _ ring: [Vec2], base: Float, height: Float, horizon: Horizon) {
        let c = centroid(ring)
        let k = horizon.scale(c)
        let frame = placed(horizon.place(c, 0, middle: c) + SIMD3(0, base, 0), scale: SIMD3(repeating: k))
        let pod = height * 0.72
        parts[.stratConcrete].prism(frame, sides: 12, bottom: 9, top: 7.5, height: pod)
        for leg in 0..<3 {
            let a = Float(leg) / 3 * 2 * .pi
            parts[.stratConcrete].bar(
                frame.point(SIMD3(cos(a) * 24, 0, sin(a) * 24)), frame.point(SIMD3(cos(a) * 6, height * 0.24, sin(a) * 6)),
                width: 7 * k, height: 7 * k)
        }
        let levels: [(low: Float, high: Float, tall: Float, part: SceneryParts.Part)] = [
            (12, 24, 12, .stratConcrete), (25, 27, 5, .goldLight), (27.5, 27.5, 2.5, .stratConcrete), (26, 26, 5, .goldLight), (24, 14, 9, .stratConcrete),
            (12, 10, 5, .goldLight),
        ]
        var y = pod
        for l in levels {
            parts[l.part].prism(frame * placed(SIMD3(0, y, 0)), sides: 24, bottom: l.low, top: l.high, height: l.tall)
            y += l.tall
        }
        parts[.stratConcrete].prism(frame * placed(SIMD3(0, y, 0)), sides: 8, bottom: 3, top: 0.8, height: height - y)
        parts[.aviationLight].box(frame * placed(SIMD3(0, height, 0), scale: SIMD3(repeating: 5)))
    }

    // MARK: Neon

    /// A hotel's neon crown: a glowing band under its roof, a thin one a third of the way down.
    static func addNeon(_ parts: inout SceneryParts, _ ring: [Vec2], top: Float, height: Float, colour: Int) {
        let c = centroid(ring)
        let proud = ring.map { c + ($0 - c) * (1 + 0.35 / max(1, ($0 - c).length)) }
        parts[.neon(colour)].walls(proud, bottom: top - 2.2, top: top - 0.6)
        parts[.neon(colour)].walls(proud, bottom: top - height / 3, top: top - height / 3 + 0.35)
    }
}
