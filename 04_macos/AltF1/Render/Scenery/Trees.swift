import AltF1Core
import Foundation
import simd

/// The trees (`CircuitLook.trees`): plane trees with a forked trunk and a
/// crown of leaf clumps, pines, conifers, cypresses, eucalyptus, palms with arching fronds.
/// Leaves are alpha-cut cards (`SceneryTextures.leaves`…) round a solid core, lit as one rounded
/// volume (normals from the crown's centre). And a line of them behind the walls wherever the
/// ground beside the track is free (01_docs/macos.md#scenery-x5).
nonisolated extension SceneryGeometry {
    /// Room a tree needs from the next one (m); a palm's.
    private static let treeSpacing = 7.0
    private static let palmSpacing = 5.0
    /// The rows behind the walls: (nearest, farthest) clearance past the wall (m), and how many
    /// of the free spots get a tree.
    private static let wallRows: [(near: Double, far: Double, share: Double)] = [(4, 6.5, 0.95), (10, 14, 0.7)]
    /// A crown's reach (m): no tree this close to a building's wall.
    private static let crownReach = 3.6

    // MARK: Behind the walls

    /// Spots behind the walls on both sides of the main loop, every few metres, in up to two rows:
    /// only where the ground is free (no building, water, stand, pit, the old town's walls) and
    /// clear of the trees and palms already standing (`taken`).
    static func wallTreeSpots(
        _ track: Track, _ scenery: CircuitScenery, blocked: [[Vec2]], avoid: [Circle], taken: [Vec2], palms: [Vec2]
    ) -> [Vec2] {
        var grid = SpotGrid(cell: treeSpacing)
        for p in taken { grid.insert(p, room: treeSpacing) }
        for p in palms { grid.insert(p, room: palmSpacing) }
        let bounds = blocked.map(polygonBounds)
        let walls = (scenery.cityWalls ?? []).map { alongTrack(track, $0.path, step: 4) }
        func nearBuilding(_ p: Vec2) -> Bool {
            blocked.indices.contains { i in
                let b = bounds[i]
                let m = crownReach
                guard p.x >= b.minX - m, p.x <= b.maxX + m, p.z >= b.minZ - m, p.z <= b.maxZ + m else { return false }
                return insidePolygon(p, blocked[i]) || distance(p, toRing: blocked[i]) < m
            }
        }
        func nearWall(_ p: Vec2) -> Bool {
            walls.contains { line in line.contains { $0.distance(to: p) < 9 } }
        }
        var random = SceneryRandom(31)
        var spots: [Vec2] = []
        var last = -Double.infinity
        for s in track.samples where s.distance - last >= treeSpacing {
            last = s.distance
            for side in [-1.0, 1.0] {
                for row in wallRows {
                    let jitter = random.next()
                    let along = (random.next() - 0.5) * 2.5
                    guard random.next() < row.share else { continue }
                    let gap = row.near + (row.far - row.near) * jitter
                    var p = s.position + s.normal * (side * (s.halfWidth + track.runoffWidth + gap)) + s.tangent * along
                    // A wider run-off or another road nearby: step out until the clearance fits.
                    for _ in 0..<2 {
                        let c = clearance(track, p)
                        if c >= gap - 0.5 { break }
                        p = p + s.normal * (side * (gap - c))
                    }
                    let c = clearance(track, p)
                    guard c >= row.near - 0.5, c <= row.far + 2 else { continue }
                    guard !avoid.contains(where: { Vec2($0.x, $0.z).distance(to: p) < $0.r }) else { continue }
                    guard grid.isFree(p, room: treeSpacing), !nearBuilding(p), !nearWall(p) else { continue }
                    grid.insert(p, room: treeSpacing)
                    spots.append(p)
                }
            }
        }
        return spots
    }

    private static func distance(_ p: Vec2, toRing ring: [Vec2]) -> Double {
        var best = Double.infinity
        for i in ring.indices {
            let a = ring[i]
            let b = ring[(i + 1) % ring.count]
            let ab = b - a
            let len2 = ab.x * ab.x + ab.z * ab.z
            let t = len2 > 0 ? min(1, max(0, ((p.x - a.x) * ab.x + (p.z - a.z) * ab.z) / len2)) : 0
            best = min(best, (a + ab * t).distance(to: p))
        }
        return best
    }

    /// Points on a coarse grid, each with the room it keeps round it.
    private struct SpotGrid {
        let cell: Double
        var cells: [SIMD2<Int>: [(Vec2, Double)]] = [:]

        init(cell: Double) { self.cell = cell }

        private func key(_ p: Vec2) -> SIMD2<Int> { SIMD2(Int(floor(p.x / cell)), Int(floor(p.z / cell))) }

        mutating func insert(_ p: Vec2, room: Double) { cells[key(p), default: []].append((p, room)) }

        func isFree(_ p: Vec2, room: Double) -> Bool {
            let k = key(p)
            for dx in -1...1 {
                for dz in -1...1 {
                    for (q, r) in cells[k &+ SIMD2(dx, dz)] ?? [] where q.distance(to: p) < max(r, room) { return false }
                }
            }
            return true
        }
    }

    // MARK: The trees

    /// A tree this near the walls has every branch drawn (m).
    static let closeTrees: Double = 70

    /// A tree at `base`, its kind drawn from `kinds` by their shares (`CircuitLook.trees`).
    /// `close`: by the walls, seen from near (a spruce's branches drawn too).
    static func addTree(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ random: inout SceneryRandom, from kinds: [CircuitLook.TreeShare],
        close: Bool
    ) {
        let size = Float(0.85 + random.next() * 0.4)
        var pick = random.next() * kinds.reduce(0) { $0 + $1.share }
        let kind = kinds.first { share in
            pick -= share.share
            return pick < 0
        }?.kind ?? kinds[0].kind
        switch kind {
        case .plane: addPlaneTree(&parts, base, size, &random, close: close)
        case .ash: addAsh(&parts, base, size, &random, close: close)
        case .eucalyptus: addEucalyptus(&parts, base, size, &random)
        case .pine: addStonePine(&parts, base, size, &random)
        case .eldarPine: addEldarPine(&parts, base, size, &random, close: close)
        case .cypress: addCypress(&parts, base, size, &random, slim: false, close: close)
        case .italianCypress: addCypress(&parts, base, size, &random, slim: true, close: close)
        case .spruce: addConifer(&parts, base, size, &random, close: close)
        case .datePalm: addDatePalm(&parts, base, &random, close: close)
        case .royalPalm: addRoyalPalm(&parts, base, &random, close: close)
        case .fanPalm: addFanPalm(&parts, base, size, &random)
        case .shrub: addShrub(&parts, base, size, &random)
        }
    }

    /// A spruce, a cedar: whole trees drawn branch by branch (`TreeTextures.conifers`).
    private static func addConifer(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom, close: Bool
    ) {
        let height = Float(15 + random.next() * 8) * size
        addWholeTree(
            &parts, base, .conifers, height: height, half: height * Float(0.17 + random.next() * 0.06), trunk: 0.24 * size,
            variants: [0, 0.5], &random, close: close)
    }

    /// A tree drawn whole on cards crossing at its trunk, one of the texture's halves (`variants`: where
    /// each starts); `close`: more cards, a round trunk.
    private static func addWholeTree(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ part: SceneryParts.Part, height: Float, half: Float, trunk: Float,
        variants: [Float], _ random: inout SceneryRandom, close: Bool
    ) {
        let turn = Float(random.next()) * .pi
        let cards = close ? 4 : 2
        if close {
            parts.edit(.barkPine) { $0.limb(base - SIMD3(0, 0.3, 0), base + SIMD3(0, height * 0.12, 0), trunk, trunk * 0.83, sides: 6) }
        }
        parts.edit(part) { mesh in
            for k in 0..<cards {
                let a = turn + Float(k) / Float(cards) * .pi
                mesh.standing(
                    base, side: SIMD3(cos(a), 0, sin(a)) * half * Float(0.92 + random.next() * 0.16), height: height,
                    u: variants[Int(random.next() * Double(variants.count))])
            }
        }
    }

    /// A stone pine: a bare leaning trunk forking half way up into limbs under a wide domed crown of
    /// needle clumps (Madrid's plateau; small and bent, the pines behind Zandvoort's dunes).
    private static func addStonePine(_ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom) {
        let height = Float(7.5 + random.next() * 3.5) * size
        let lean = SIMD3(Float(random.next() - 0.5), 0, Float(random.next() - 0.5)) * 0.16 * height
        let fork = base + SIMD3(0, height * 0.5, 0) + lean * 0.5
        let crown = base + SIMD3(0, height * 0.86, 0) + lean
        let reach = Float(3.0 + random.next() * 1.2) * size
        let under = crown - SIMD3(0, reach, 0)
        parts.edit(.barkPine) { $0.limb(base - SIMD3(0, 0.3, 0), fork, 0.27 * size, 0.19 * size, sides: 7) }
        // Its clumps in a dome: a ring low and wide, one higher and closer in, the top.
        let turn = Float(random.next()) * 2 * .pi
        for (count, out, up) in [(7, 0.78, -0.12), (5, 0.45, 0.22), (1, 0, 0.42)] as [(Int, Float, Float)] {
            for k in 0..<count {
                let a = turn + out + Float(k) / Float(count) * 2 * .pi + Float(random.next() - 0.5) * 0.5
                let at = crown + SIMD3(cos(a) * out, up + Float(random.next() - 0.5) * 0.16, sin(a) * out) * reach
                let r = reach * Float(0.36 + random.next() * 0.1)
                if up < 0 { parts.edit(.barkPine) { $0.limb(fork, at - SIMD3(0, r * 0.2, 0), 0.11 * size, 0.04 * size, sides: 5) } }
                parts.edit(.needleCore) { $0.lump(at, SIMD3(r, r * 0.6, r) * 0.6, around: under, &random) }
                parts.edit(.needles) { needles in
                    for _ in 0..<5 {
                        needles.card(at, side: r * 2.3, facing: randomUnit(&random), around: under, cell: 0, cells: 1)
                    }
                }
            }
        }
    }

    /// A low wind-bent bush (Zandvoort's sea buckthorn, the desert's scrub): two leaf clumps.
    private static func addShrub(_ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom) {
        for k in 0..<2 {
            let r = Float(0.9 + random.next() * 0.8) * size
            let at = base + SIMD3(Float(random.next() - 0.5) * 2 * Float(k), r * 0.5, Float(random.next() - 0.5) * 2 * Float(k))
            parts.edit(.leafCore) { $0.lump(at, SIMD3(r, r * 0.6, r) * 0.6, around: at - SIMD3(0, r, 0), &random) }
            for _ in 0..<3 {
                let facing = randomUnit(&random)
                let cell = Int(random.next() * 4)
                parts.edit(.leaves) { $0.card(at + SIMD3(0, r * 0.15, 0), side: r * 1.9, facing: facing, around: at - SIMD3(0, r, 0), cell: cell, cells: 2) }
            }
        }
    }

    /// A plane tree: a mottled trunk forking at 3 m into four limbs, a rounded crown of nine leaf
    /// clumps (crossed cards, fewer far off) round one big core.
    private static func addPlaneTree(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom, close: Bool
    ) {
        let lean = SIMD3(Float(random.next() - 0.5) * 0.5, 0, Float(random.next() - 0.5) * 0.5) * size
        let fork = base + SIMD3(0, 3.2 * size, 0) + lean
        let centre = base + SIMD3(0, 6.6 * size, 0) + lean * 1.4
        let radius = SIMD3(3.6, 3.0, 3.6) * size * Float(0.9 + random.next() * 0.2)
        parts[.barkPlane].limb(base - SIMD3(0, 0.3, 0), fork, 0.34 * size, 0.24 * size, sides: 8)
        let turn = Float(random.next()) * 2 * .pi
        for k in 0..<4 {
            let a = turn + Float(k) / 4 * 2 * .pi + Float(random.next() - 0.5) * 0.6
            let up = Float(0.35 + random.next() * 0.4)
            let end = centre + SIMD3(cos(a) * radius.x * 0.6, (up - 0.2) * radius.y, sin(a) * radius.z * 0.6)
            parts[.barkPlane].limb(fork, end, 0.16 * size, 0.06 * size, sides: 6)
        }
        parts[.leafCore].lump(centre, radius * 0.5, around: centre, &random)
        let clumps = 9
        for i in 0..<clumps {
            // Spread over the crown (golden angle), fewer underneath.
            let y = 1 - 1.55 * (Float(i) + 0.5) / Float(clumps)
            let ring = sqrt(max(0, 1 - y * y))
            let a = Float(i) * 2.39996 + turn
            let at = centre + SIMD3(cos(a) * ring, y, sin(a) * ring) * radius * 0.72
                + SIMD3(Float(random.next() - 0.5), Float(random.next() - 0.5), Float(random.next() - 0.5)) * size
            let r = Float(1.7 + random.next() * 0.6) * size
            for _ in 0..<(close ? 6 : 3) {
                parts[.leaves].card(at, side: r * (close ? 2.5 : 2.9), facing: randomUnit(&random), around: centre, cell: Int(random.next() * 4), cells: 2)
            }
        }
    }

    /// An Eldar pine (Baku's own): a straight reddish trunk, an open cone of rising limbs.
    private static func addEldarPine(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom, close: Bool
    ) {
        let height = Float(10 + random.next() * 4) * size
        addWholeTree(
            &parts, base, .eldarPines, height: height, half: height * Float(0.27 + random.next() * 0.05), trunk: 0.24 * size,
            variants: [0, 0.5], &random, close: close)
    }

    /// A date palm: a ringed trunk curving slightly, a crown of pinnate fronds arching out
    /// and down from its head, a few dry ones hanging under them.
    private static func addDatePalm(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ random: inout SceneryRandom, close: Bool
    ) {
        let size = Float(0.8 + random.next() * 0.4)
        let height = 9 * size
        let bend = SIMD3(Float(random.next() - 0.5), 0, Float(random.next() - 0.5)) * 1.4 * size
        var head = base
        let segments = 4
        for k in 0..<segments {
            let t0 = Float(k) / Float(segments)
            let t1 = Float(k + 1) / Float(segments)
            let a = base + SIMD3(0, height * t0, 0) + bend * t0 * t0
            let b = base + SIMD3(0, height * t1, 0) + bend * t1 * t1
            parts[.palmBark].limb(k == 0 ? a - SIMD3(0, 0.3, 0) : a, b, (0.36 - 0.1 * t0) * size, (0.36 - 0.1 * t1) * size, sides: 8)
            head = b
        }
        let turn = Float(random.next()) * 2 * .pi
        // The stiff young fronds up in the middle, the older ones lower, the last hanging.
        let fronds = close ? 30 : 16
        parts.edit(.palmLeaf) { leaves in
            for k in 0..<fronds {
                let a = turn + Float(k) * 2.39996
                let rise = 1.25 - 1.55 * Float(k) / Float(fronds) + Float(random.next() - 0.5) * 0.25
                let length = Float(3.9 + random.next() * 1.2) * size
                leaves.frond(head, yaw: a, rise: rise, length: length, width: 1.15 * size, fold: 0.45, close: close)
            }
        }
        parts.edit(.palmDry) { leaves in
            for k in 0..<(close ? 9 : 4) {
                let a = turn + Float(k) * 2.39996 + 0.4
                leaves.frond(
                    head - SIMD3(0, 0.25, 0), yaw: a, rise: -0.75 - Float(random.next()) * 0.4, length: 2.6 * size, width: 0.8 * size,
                    fold: -0.2, close: false)
            }
        }
    }

    /// A royal palm (Roystonea regia, Florida's): a tall smooth pale grey trunk swelling a little
    /// above its base, a glossy green crownshaft at its top, long arching fronds.
    private static func addRoyalPalm(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ random: inout SceneryRandom, close: Bool
    ) {
        let size = Float(0.85 + random.next() * 0.35)
        let height = 15 * size
        let lean = SIMD3(Float(random.next() - 0.5), 0, Float(random.next() - 0.5)) * 0.6 * size
        let segments = 5
        var top = base
        for k in 0..<segments {
            let t0 = Float(k) / Float(segments)
            let t1 = Float(k + 1) / Float(segments)
            let a = base + SIMD3(0, height * t0, 0) + lean * t0
            let b = base + SIMD3(0, height * t1, 0) + lean * t1
            // Swollen low down, slimmer towards the crown.
            func radius(_ t: Float) -> Float { (0.38 + 0.08 * sin(t * .pi * 1.4) - 0.1 * t) * size }
            parts[.royalTrunk].limb(k == 0 ? a - SIMD3(0, 0.3, 0) : a, b, radius(t0), radius(t1), sides: 10)
            top = b
        }
        let shaft = top + SIMD3(0, 2.6 * size, 0) + lean * 0.15
        parts[.crownshaft].limb(top, shaft, 0.3 * size, 0.26 * size, sides: 10)
        let turn = Float(random.next()) * 2 * .pi
        let fronds = close ? 18 : 12
        parts.edit(.palmLeaf) { leaves in
            for k in 0..<fronds {
                let a = turn + Float(k) * 2.39996
                let rise = 1.15 - 1.5 * Float(k) / Float(fronds) + Float(random.next() - 0.5) * 0.25
                let length = Float(4.4 + random.next() * 1.2) * size
                // Its leaflets hang from the midrib.
                leaves.frond(shaft, yaw: a, rise: rise, length: length, width: 1.5 * size, fold: -0.45, close: close)
            }
        }
    }

    /// A Mexican ash (fresno): a straight trunk forking at 2.8 m into three limbs, a dense oval
    /// crown of eleven leaf clumps, a shade darker than a plane tree's.
    private static func addAsh(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom, close: Bool
    ) {
        let lean = SIMD3(Float(random.next() - 0.5) * 0.4, 0, Float(random.next() - 0.5) * 0.4) * size
        let fork = base + SIMD3(0, 2.8 * size, 0) + lean
        let centre = base + SIMD3(0, 7.4 * size, 0) + lean * 1.5
        let radius = SIMD3(3.9, 3.6, 3.9) * size * Float(0.9 + random.next() * 0.2)
        let turn = Float(random.next()) * 2 * .pi
        parts.edit(.barkAsh) { bark in
            bark.limb(base - SIMD3(0, 0.3, 0), fork, 0.38 * size, 0.27 * size, sides: 8)
            for k in 0..<3 {
                let a = turn + Float(k) / 3 * 2 * .pi + Float(random.next() - 0.5) * 0.5
                let end = centre + SIMD3(cos(a) * radius.x * 0.5, (Float(random.next()) * 0.4 - 0.1) * radius.y, sin(a) * radius.z * 0.5)
                bark.limb(fork, end, 0.18 * size, 0.07 * size, sides: 6)
            }
        }
        parts.edit(.ashCore) { $0.lump(centre, radius * 0.55, around: centre, &random) }
        let clumps = 11
        for i in 0..<clumps {
            let y = 1 - 1.6 * (Float(i) + 0.5) / Float(clumps)
            let ring = sqrt(max(0, 1 - y * y))
            let a = Float(i) * 2.39996 + turn
            let at = centre + SIMD3(cos(a) * ring, y, sin(a) * ring) * radius * 0.74
                + SIMD3(Float(random.next() - 0.5), Float(random.next() - 0.5), Float(random.next() - 0.5)) * size
            let r = Float(1.6 + random.next() * 0.6) * size
            parts.edit(.ashLeaves) { leaves in
                for _ in 0..<(close ? 6 : 3) {
                    leaves.card(at, side: r * (close ? 2.5 : 2.9), facing: randomUnit(&random), around: centre, cell: Int(random.next() * 4), cells: 2)
                }
            }
        }
    }

    /// A eucalyptus: tall (17–23 m), a pale peeling trunk that leans a little, limbs up and out
    /// from half its height, an open crown of drooping grey-green leaves high up, the sky through it.
    private static func addEucalyptus(_ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom) {
        let height = Float(17 + random.next() * 6) * size
        let lean = SIMD3(Float(random.next() - 0.5), 0, Float(random.next() - 0.5)) * 0.07 * height
        func trunk(_ t: Float) -> SIMD3<Float> { base + SIMD3(0, height * t, 0) + lean * t * t }
        let turn = Float(random.next()) * 2 * .pi
        var tips: [SIMD3<Float>] = [trunk(0.97)]
        parts.edit(.barkEucalyptus) { bark in
            bark.limb(trunk(0) - SIMD3(0, 0.3, 0), trunk(0.55), 0.42 * size, 0.27 * size, sides: 8)
            bark.limb(trunk(0.55), trunk(0.97), 0.27 * size, 0.08 * size, sides: 7)
            for k in 0..<4 {
                let from = trunk(0.5 + 0.08 * Float(k))
                let a = turn + Float(k) * 1.9
                let reach = Float(3.2 + random.next() * 1.8) * size
                let tip = from + SIMD3(cos(a) * reach, reach * Float(1.1 + random.next() * 0.6), sin(a) * reach)
                bark.limb(from, tip, 0.15 * size, 0.05 * size, sides: 5)
                tips.append(tip)
            }
        }
        let centre = trunk(0.8)
        for tip in tips {
            for _ in 0..<3 {
                let at = tip + SIMD3(Float(random.next() - 0.5) * 2.6, Float(random.next() - 0.7) * 2.2, Float(random.next() - 0.5) * 2.6) * size
                let r = Float(2.1 + random.next() * 0.8) * size
                parts.edit(.eucalyptusCore) { $0.lump(at, SIMD3(r * 0.22, r * 0.17, r * 0.22), around: centre, &random) }
                parts.edit(.eucalyptusLeaves) { leaves in
                    for _ in 0..<5 {
                        // Hanging leaves: cards that stand upright, facing round the crown.
                        var facing = randomUnit(&random)
                        facing.y *= 0.3
                        leaves.card(at, side: r * 2.3, facing: simd_normalize(facing), around: centre, cell: Int(random.next() * 4), cells: 2)
                    }
                }
            }
        }
    }

    /// A cypress, dense to the ground: a Mexican one's dark cone (cedro blanco), 12–16 m tall; `slim`: an
    /// Italian one's flame, the Riviera's.
    private static func addCypress(
        _ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom, slim: Bool, close: Bool
    ) {
        let height = Float(12 + random.next() * (slim ? 5 : 4)) * size
        let half = height * Float((slim ? 0.085 : 0.21) + random.next() * (slim ? 0.025 : 0.05))
        addWholeTree(
            &parts, base, .cypresses, height: height, half: half, trunk: 0.2 * size, variants: [slim ? 0 : 0.5], &random, close: close)
    }

    /// A Mexican fan palm (Washingtonia): a slender trunk 13–19 m tall, flared at the foot, the
    /// skirt of dead fronds under its head, a round crown of fan leaves on long stalks.
    private static func addFanPalm(_ parts: inout SceneryParts, _ base: SIMD3<Float>, _ size: Float, _ random: inout SceneryRandom) {
        let height = Float(13 + random.next() * 6) * size
        let bend = SIMD3(Float(random.next() - 0.5), 0, Float(random.next() - 0.5)) * 1.2 * size
        func at(_ t: Float) -> SIMD3<Float> { base + SIMD3(0, height * t, 0) + bend * t * t }
        parts.edit(.barkFanPalm) { bark in
            bark.limb(at(0) - SIMD3(0, 0.3, 0), at(0.06), 0.55 * size, 0.34 * size, sides: 8)
            for k in 0..<4 {
                let (t0, t1) = (0.06 + 0.235 * Float(k), 0.06 + 0.235 * Float(k + 1))
                bark.limb(at(t0), at(t1), (0.34 - 0.06 * Float(k) / 4) * size, (0.34 - 0.06 * Float(k + 1) / 4) * size, sides: 8)
            }
        }
        let head = at(1)
        parts.edit(.palmSkirt) { $0.limb(head - SIMD3(0, 1.7 * size, 0), head + SIMD3(0, 0.1, 0), 0.3 * size, 0.42 * size, sides: 8) }
        let turn = Float(random.next()) * 2 * .pi
        parts.edit(.palmDry) { skirt in
            for k in 0..<18 {
                let a = turn + Float(k) * 2.39996
                skirt.frond(
                    head - SIMD3(0, Float(k) / 18 * 1.1 * size, 0), yaw: a, rise: -0.9 - Float(random.next()) * 0.25,
                    length: 1.7 * size, width: 0.8 * size, fold: -0.2, close: false)
            }
        }
        let leaves = 30
        for k in 0..<leaves {
            let a = turn + Float(k) * 2.39996
            let rise = 1.3 - 1.9 * Float(k) / Float(leaves) + Float(random.next() - 0.5) * 0.3
            let out = SIMD3(cos(a) * cos(rise), sin(rise), sin(a) * cos(rise))
            let stalk = Float(1.3 + random.next() * 0.5) * size
            let end = head + out * stalk
            parts.edit(.barkFanPalm) { $0.limb(head, end, 0.06 * size, 0.04 * size, sides: 4) }
            // The fan stands across its stalk, its face tilted up.
            let facing = simd_normalize(out + SIMD3(0, 0.9, 0))
            let cell = k > leaves - 6 ? 3 : Int(random.next() * 3)
            parts.edit(.fanLeaf) { $0.fan(end, along: out, facing: facing, side: 1.9 * size, around: head, cell: cell) }
        }
    }

    private static func randomUnit(_ random: inout SceneryRandom) -> SIMD3<Float> {
        let y = Float(random.next() * 2 - 1)
        let a = Float(random.next()) * 2 * .pi
        let r = sqrt(1 - y * y)
        return SIMD3(cos(a) * r, y, sin(a) * r)
    }
}

/// The trees' pieces, merged into one mesh per material like the rest of the scenery.
nonisolated extension MeshBuilder {
    /// A tapered limb from `a` to `b` (radii `ra`, `rb`), its bark in metres (one repeat 1.5 m).
    mutating func limb(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ ra: Float, _ rb: Float, sides: Int) {
        let axis = simd_normalize(b - a)
        let helper: SIMD3<Float> = abs(axis.y) > 0.9 ? SIMD3(1, 0, 0) : SIMD3(0, 1, 0)
        let u = simd_normalize(simd_cross(axis, helper))
        let w = simd_cross(axis, u)
        let length = simd_distance(a, b)
        let tile: Float = 1.5
        let base = UInt32(positions.count)
        for k in 0...sides {
            let angle = Float(k) / Float(sides) * 2 * .pi
            let n = u * cos(angle) + w * sin(angle)
            let s = Float(k) / Float(sides) * max(1, (2 * .pi * ra / tile).rounded())
            positions += [a + n * ra, b + n * rb]
            normals += [n, n]
            uvs += [SIMD2(s, length / tile), SIMD2(s, 0)]
        }
        for k in 0..<UInt32(sides) {
            let (i, j) = (base + 2 * k, base + 2 * k + 2)
            indices += [i, j, i + 1, i + 1, j, j + 1]
        }
    }

    /// A lumpy blob (an icosahedron, its corners pushed in and out) of `radius` on `centre`, lit
    /// as part of the volume round `around`.
    mutating func lump(_ centre: SIMD3<Float>, _ radius: SIMD3<Float>, around: SIMD3<Float>, _ random: inout SceneryRandom) {
        let g: Float = 1.618034
        let corners: [SIMD3<Float>] = [
            SIMD3(-1, g, 0), SIMD3(1, g, 0), SIMD3(-1, -g, 0), SIMD3(1, -g, 0),
            SIMD3(0, -1, g), SIMD3(0, 1, g), SIMD3(0, -1, -g), SIMD3(0, 1, -g),
            SIMD3(g, 0, -1), SIMD3(g, 0, 1), SIMD3(-g, 0, -1), SIMD3(-g, 0, 1),
        ]
        let faces: [UInt32] = [
            0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
            3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
        ]
        let base = UInt32(positions.count)
        for c in corners {
            let d = simd_normalize(c) * Float(0.8 + random.next() * 0.35)
            let p = centre + d * radius
            positions.append(p)
            normals.append(simd_normalize(simd_normalize(p - around) + SIMD3(0, 0.35, 0)))
            uvs.append(.zero)
        }
        // Wound so the outside is the front.
        for f in stride(from: 0, to: faces.count, by: 3) {
            let (i, j, k) = (faces[f], faces[f + 1], faces[f + 2])
            let (a, b, c) = (positions[Int(base + i)], positions[Int(base + j)], positions[Int(base + k)])
            let outward = simd_dot(simd_cross(b - a, c - a), (a + b + c) / 3 - centre) >= 0
            indices += outward ? [base + i, base + j, base + k] : [base + i, base + k, base + j]
        }
    }

    /// A square leaf card of `side` on `centre`, square to `facing`, showing one cell of a
    /// `cells` × `cells` atlas; lit as part of the volume round `around` (both faces alike).
    mutating func card(_ centre: SIMD3<Float>, side: Float, facing: SIMD3<Float>, around: SIMD3<Float>, cell: Int, cells: Int) {
        let helper: SIMD3<Float> = abs(facing.y) > 0.9 ? SIMD3(1, 0, 0) : SIMD3(0, 1, 0)
        let u = simd_normalize(simd_cross(helper, facing)) * side / 2
        let v = simd_cross(facing, u)
        let corners = [centre - u - v, centre + u - v, centre + u + v, centre - u + v]
        let size = 1 / Float(cells)
        // The cell's picture upright: a texture's first row is at v = 1.
        let (c0, top) = (Float(cell % cells) * size, 1 - Float(cell / cells % cells) * size)
        let uv: [SIMD2<Float>] = [SIMD2(c0, top - size), SIMD2(c0 + size, top - size), SIMD2(c0 + size, top), SIMD2(c0, top)]
        let base = UInt32(positions.count)
        for (p, t) in zip(corners, uv) {
            positions.append(p)
            normals.append(simd_normalize(simd_normalize(p - around) + SIMD3(0, 0.5, 0)))
            uvs.append(t)
        }
        indices += [base, base + 1, base + 2, base, base + 2, base + 3]
    }

    /// A needle spray from `root` to `tip`, `width` across: a flat card lying along the branch
    /// (the needle texture's branch runs along its length).
    mutating func spray(_ root: SIMD3<Float>, _ tip: SIMD3<Float>, width: Float, around: SIMD3<Float>) {
        let along = tip - root
        let flatSide = simd_normalize(simd_cross(along, SIMD3(0, 1, 0))) * width / 2
        let corners = [root - flatSide * 0.3, root + flatSide * 0.3, tip + flatSide, tip - flatSide]
        let uv: [SIMD2<Float>] = [SIMD2(0, 0.35), SIMD2(0, 0.65), SIMD2(1, 1), SIMD2(1, 0)]
        let base = UInt32(positions.count)
        for (p, t) in zip(corners, uv) {
            positions.append(p)
            normals.append(simd_normalize(simd_normalize(p - around) + SIMD3(0, 0.8, 0)))
            uvs.append(t)
        }
        indices += [base, base + 1, base + 2, base, base + 2, base + 3]
    }

    /// A tree's upright card on `foot`, `side` to either side: half of the texture from `u`, lit as
    /// a round crown.
    mutating func standing(_ foot: SIMD3<Float>, side: SIMD3<Float>, height: Float, u: Float) {
        let base = UInt32(positions.count)
        for (k, up) in [(-1, 0), (1, 0), (1, 1), (-1, 1)] as [(Float, Float)] {
            positions.append(foot + side * k + SIMD3(0, height * up, 0))
            normals.append(simd_normalize(simd_normalize(side) * k * 0.6 + SIMD3(0, 1, 0)))
            uvs.append(SIMD2(u + (k + 1) / 4, up))
        }
        indices += [base, base + 1, base + 2, base, base + 2, base + 3]
    }

    /// A fan palm's leaf at its stalk's end `foot`, spreading `along` it, square to `facing`: one cell of
    /// `TreeTextures.fanLeaves`, the fan's sides drooping.
    mutating func fan(_ foot: SIMD3<Float>, along: SIMD3<Float>, facing: SIMD3<Float>, side: Float, around: SIMD3<Float>, cell: Int) {
        let u = simd_normalize(simd_cross(along, facing)) * side / 2
        let base = UInt32(positions.count)
        let (c0, top) = (Float(cell % 2) / 2, 1 - Float(cell / 2) / 2)
        for up: Float in [0, 1] {
            for (k, across) in [Float(-1), 0, 1].enumerated() {
                let droop = SIMD3<Float>(0, -abs(across) * side * 0.16 - up * side * 0.1, 0)
                let p = foot + u * across + along * (side * (up - 0.42)) + droop
                positions.append(p)
                normals.append(simd_normalize(simd_normalize(p - around) + SIMD3(0, 0.6, 0)))
                uvs.append(SIMD2(c0 + Float(k) / 4, top - 0.5 + up / 2))
            }
        }
        for k: UInt32 in [0, 1] {
            indices += [base + k, base + k + 1, base + k + 4, base + k, base + k + 4, base + k + 3]
        }
    }

    /// A palm frond from `head`: its midrib rising at `rise` (radians) then arching down under its
    /// own weight, `length` long, `width` across at its widest; the texture's leaflets along it, their
    /// tips `fold` of their reach above the midrib (below: they hang).
    mutating func frond(_ head: SIMD3<Float>, yaw: Float, rise: Float, length: Float, width: Float, fold: Float, close: Bool) {
        let out = SIMD3(cos(yaw), 0, sin(yaw))
        let across = SIMD3(-sin(yaw), 0, cos(yaw))
        let steps = close ? 6 : 4
        let bend = Float(1.6) / Float(steps)
        let base = UInt32(positions.count)
        var p = head
        var pitch = rise
        for k in 0...steps {
            let t = Float(k) / Float(steps)
            let half = width / 2 * (0.4 + 0.6 * sin(min(1, t * 1.1 + 0.08) * .pi))
            let up = simd_normalize(simd_cross(across, out * cos(pitch) + SIMD3(0, sin(pitch), 0)))
            for side: Float in [-1, 0, 1] {
                positions.append(p + across * (side * half) + (up.y < 0 ? -up : up) * (abs(side) * half * fold))
                normals.append(simd_normalize(SIMD3(0, 1, 0) + out * 0.3 - across * (side * fold * 0.8)))
                uvs.append(SIMD2((side + 1) / 2, 1 - t))
            }
            p += (out * cos(pitch) + SIMD3(0, sin(pitch), 0)) * (length / Float(steps))
            // Heavier towards the tip; never past straight down.
            pitch = max(-1.5, pitch - bend * (0.6 + 0.8 * t))
        }
        for k in 0..<UInt32(steps) {
            for side: UInt32 in [0, 1] {
                let (i, j) = (base + 3 * k + side, base + 3 * k + 3 + side)
                indices += [i, j, i + 1, i + 1, j, j + 1]
            }
        }
    }
}
