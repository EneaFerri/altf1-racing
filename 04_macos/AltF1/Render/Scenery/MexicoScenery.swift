import AltF1Core
import Foundation
import simd

/// Mexico City's own scenery (X.5e, `CircuitLook.Landmarks.mexico`; the web's `themes/mexico.ts`
/// and `scenery/stadium.ts`, drawn for real): the Foro Sol's bowl round turns 12–16, two tiers of
/// spectators along its outline with the GP's grandstand, the podium and the screens in its field;
/// the Alfredo Harp Helú ballpark under its white folded roof; Popocatépetl and Iztaccíhuatl on the
/// horizon. The stadiums' outlines come from OSM (`CircuitScenery.stadiums`), the rest is placed
/// here (01_docs/macos.md#scenery-x5).
nonisolated extension SceneryGeometry {
    // MARK: Stadiums

    /// A bowl's cross-section: from its front at the field (`depth` m in from the outline) up and
    /// back to the outline, in (metres in from the outline, height) pairs.
    private struct BowlProfile {
        struct Segment {
            var a: SIMD2<Float>
            var b: SIMD2<Float>
            var part: SceneryParts.Part
            /// The texture's v at a and b.
            var va: Float
            var vb: Float
            /// Which way is inside the stand from the segment (its faces turn the other way).
            var inside: SIMD2<Float>
            /// Metres along the stand per texture repeat.
            var tile: Float
        }

        var segments: [Segment] = []
        var depth: Float
        var top: Float = 0
        /// How far in from the outline each tier's front row is (m).
        var tierFronts: [Float] = []

        /// `tiers`: rows (rise, depth, count) above a front wall of `front` m; between tiers a
        /// concourse `gap` m deep and a fascia `step` m high; a parapet on top. `crowd`: the
        /// crowd's part. Each row's riser shows the torsos of the row below, its tread their laps
        /// (`SceneryTextures.seatedCrowd`: four rows per repeat).
        init(
            front: Float, tiers: [(rise: Float, depth: Float, count: Int)], gap: Float, step: Float, crowd: SceneryParts.Part,
            band: SceneryParts.Part = .fascia
        ) {
            let parapet: Float = 1.2
            let back: Float = 0.5
            depth = tiers.reduce(0) { $0 + $1.depth * Float($1.count) } + gap * Float(tiers.count - 1) + back
            var d = depth
            var h: Float = 0
            func add(_ b: SIMD2<Float>, _ part: SceneryParts.Part, _ va: Float, _ vb: Float, _ tile: Float, inside: SIMD2<Float>? = nil) {
                let a = SIMD2(d, h)
                // A riser's inside is behind it, a tread's under it.
                let inside = inside ?? (abs(b.y - a.y) > abs(b.x - a.x) ? SIMD2(-1, 0) : SIMD2(0, -1))
                segments.append(Segment(a: a, b: b, part: part, va: va, vb: vb, inside: inside, tile: tile))
                (d, h) = (b.x, b.y)
            }
            add(SIMD2(d, front), .fascia, 1, 0, 14)
            var row = 0
            for (t, tier) in tiers.enumerated() {
                if t > 0 {
                    add(SIMD2(d - gap, h), .standConcrete, 0, 1, 4)
                    add(SIMD2(d, h + step), band, 1, 0, 14)
                }
                tierFronts.append(d)
                for _ in 0..<tier.count {
                    let r = Float(row % 4) / 4
                    add(SIMD2(d - tier.depth, h), crowd, r + 0.25, r + 0.125, 8)
                    add(SIMD2(d, h + tier.rise), crowd, r + 0.125, r, 8)
                    row += 1
                }
            }
            add(SIMD2(d, h + parapet), .standConcrete, 1, 0, 4)
            top = h
            add(SIMD2(0, h), .standConcrete, 0, 1, 4)
            add(SIMD2(0, 0), .stadiumFacade, 0, top / 6, 6, inside: SIMD2(1, 0))
        }

        /// The cross-section's outline (for the stand's ends), from the front's foot round to the back's.
        var outline: [SIMD2<Float>] { segments.map(\.a) + [segments[segments.count - 1].b] }
    }

    /// Where a bowl's stand runs along its outline: its back points (on the outline), the way
    /// in from each (mitred at the joints) and how far that way reaches per metre of depth.
    private struct BowlRun {
        var back: [Vec2]
        var inward: [Vec2]
        /// Turned round on its own footprint, `span` m deep: its rows face out of the stadium (where
        /// the track runs right behind it), its back the field.
        var flipped = false
        var span = 0.0

        /// Point `d` m in from station `i`'s back (on the outline; on the field's side when
        /// `flipped`), kept from crossing its neighbours' (at a sharp corner the rows meet instead
        /// of folding over).
        func at(_ i: Int, _ d: Double) -> Vec2 {
            let d = flipped ? span - d : d
            let p = back[i] + inward[i] * d
            for j in [i - 1, i + 1] where j >= 0 && j < back.count {
                let q = back[j] + inward[j] * d
                let (lo, hi) = j < i ? (q, p) : (p, q)
                let (blo, bhi) = j < i ? (back[j], back[i]) : (back[i], back[j])
                if (hi - lo).dot(bhi - blo) < 0 { return p.lerp(to: q, 0.5) }
            }
            return p
        }

        var length: Double { zip(back, back.dropFirst()).reduce(0) { $0 + $1.0.distance(to: $1.1) } }
    }

    /// The stadiums: the Foro Sol (the one the track runs through) and the ballpark. Their stands go
    /// where they fit beside the track and clear of the grandstands and the pits; nothing else
    /// stands in them.
    static func addStadiums(
        _ parts: inout SceneryParts, _ track: Track, _ stadiums: [[Vec2]], _ ground: Ground.Grid, _ keepClear: inout [Circle]
    ) {
        for outline in stadiums {
            let ring = simplified(open(outline), tolerance: 9)
            let foroSol = track.samples.contains { insidePolygon($0.position, ring) }
            let profile =
                foroSol
                ? BowlProfile(
                    front: 2.4, tiers: [(0.45, 0.85, 15), (0.58, 0.8, 13)], gap: 2.6, step: 1.6, crowd: .bowlCrowd(0),
                    band: .fasciaGreen)
                : BowlProfile(front: 1.4, tiers: [(0.5, 0.85, 18)], gap: 0, step: 0, crowd: .bowlCrowd(1))
            let reach = Reach(back: Double(profile.depth), roof: 0)
            let blocked = keepClear
            let pieces = bowlPieces(ring, pieceLength: 15, depth: reach.back).filter { box in
                let c = box.front - box.towardsTrack * (box.depth / 2)
                return fitsBeside(track, box, reach) && !blocked.contains { hypot(c.x - $0.x, c.z - $0.z) < $0.r }
            }
            // A run with the track close behind it faces the track instead (the fans watch the race,
            // not an empty field).
            let runs = bowlRuns(pieces).map { run -> BowlRun in
                let n = Double(run.back.count)
                let behind = run.back.indices.reduce(0.0) { $0 + clearance(track, run.back[$1]) } / n
                let ahead = run.back.indices.reduce(0.0) { $0 + clearance(track, run.at($1, reach.back)) } / n
                guard behind < ahead, behind < 25 else { return run }
                var turned = run
                turned.flipped = true
                turned.span = reach.back
                return turned
            }
            for run in runs { addBowl(&parts, run, profile) }
            let facingField = runs.filter { !$0.flipped }
            if foroSol {
                // The main stand (the longest): under its cantilevered roof, the hospitality's
                // parasols on the turf in front of it.
                let main = facingField.max { $0.length < $1.length }
                if let main {
                    addCantileverRoof(&parts, main, profile)
                    addParasols(&parts, track, ring, main, profile)
                }
                addFloodlightMasts(&parts, facingField.filter { $0.length != main?.length }, top: profile.top)
                addScreens(&parts, facingField, top: profile.top)
                addField(&parts, track, ring, ground)
                addForoSolGrandPrix(&parts, track, ring, &keepClear)
            } else {
                addFoldedRoof(&parts, runs, profile)
                addTurf(&parts, ring, ground)
            }
            keepClear += pieces.map(\.cover)
        }
    }

    /// `ring` without the points that stray less than `tolerance` m from the line through their
    /// neighbours (Douglas–Peucker), so a jagged OSM outline gives straight stands.
    private static func simplified(_ ring: [Vec2], tolerance: Double) -> [Vec2] {
        guard ring.count > 4 else { return ring }
        func keep(_ points: ArraySlice<Vec2>) -> [Vec2] {
            guard let a = points.first, let b = points.last, points.count > 2 else { return Array(points) }
            let ab = b - a
            let length = max(ab.length, 1e-9)
            var (far, index) = (0.0, points.startIndex)
            for i in points.indices.dropFirst().dropLast() {
                let d = abs((points[i] - a).cross(ab)) / length
                if d > far { (far, index) = (d, i) }
            }
            guard far > tolerance else { return [a, b] }
            return keep(points[points.startIndex...index]).dropLast() + keep(points[index...points.endIndex - 1])
        }
        // Split at the point farthest from the first, then simplify both halves.
        let far = ring.indices.max { ring[$0].distance(to: ring[0]) < ring[$1].distance(to: ring[0]) }!
        let closed = ring + [ring[0]]
        return Array(keep(closed[0...far]).dropLast() + keep(closed[far...]).dropLast())
    }

    /// The pieces joined into runs where they meet end to end (their back corners shared).
    private static func bowlRuns(_ pieces: [Footprint]) -> [BowlRun] {
        func ends(_ p: Footprint) -> (Vec2, Vec2) {
            let c = p.corners
            return (c[2], c[3])
        }
        var groups: [[Footprint]] = []
        for piece in pieces {
            if let last = groups.last?.last, ends(last).1.distance(to: ends(piece).0) < 0.5 {
                groups[groups.count - 1].append(piece)
            } else {
                groups.append([piece])
            }
        }
        // The outline is closed: a run through its first point continues the last one.
        if groups.count > 1, let first = groups.first?.first, let last = groups.last?.last,
            ends(last).1.distance(to: ends(first).0) < 0.5
        {
            groups[0] = groups.removeLast() + groups[0]
        }
        return groups.map { group in
            var back = [ends(group[0]).0]
            var inward = [group[0].towardsTrack]
            for (k, piece) in group.enumerated() {
                back.append(ends(piece).1)
                if k + 1 < group.count {
                    let n = (piece.towardsTrack + group[k + 1].towardsTrack).normalized
                    inward.append(n * (1 / max(0.55, n.dot(piece.towardsTrack))))
                } else {
                    inward.append(piece.towardsTrack)
                }
            }
            return BowlRun(back: back, inward: inward)
        }
    }

    /// One run of a bowl: its rows of spectators, fascias and concourse lofted along it, the
    /// facade behind, the ends closed.
    private static func addBowl(_ parts: inout SceneryParts, _ run: BowlRun, _ profile: BowlProfile) {
        let n = run.back.count
        func point(_ i: Int, _ q: SIMD2<Float>) -> SIMD3<Float> {
            let p = run.at(i, Double(q.x))
            return SIMD3(Float(p.x), q.y, Float(p.z))
        }
        var builders: [SceneryParts.Part: MeshBuilder] = [:]
        var along: Float = 0
        for i in 0..<(n - 1) {
            let step = Float(run.back[i].distance(to: run.back[i + 1]))
            for s in profile.segments {
                let corners = [point(i, s.a), point(i + 1, s.a), point(i + 1, s.b), point(i, s.b)]
                let mid = (s.a + s.b) / 2 + s.inside * 0.5
                let inside = (point(i, mid) + point(i + 1, mid)) / 2
                let (u0, u1) = (along / s.tile, (along + step) / s.tile)
                builders[s.part, default: MeshBuilder()].face(
                    corners, inside: inside, uv: [SIMD2(u0, s.va), SIMD2(u1, s.va), SIMD2(u1, s.vb), SIMD2(u0, s.vb)])
            }
            along += step
        }
        // The ends: the cross-section in concrete.
        let section = profile.outline
        let triangles = triangulate(section.map { Vec2(Double($0.x), Double($0.y)) })
        for (i, other) in [(0, 1), (n - 1, n - 2)] {
            let away = run.back[i] - run.back[other]
            let normal = simd_normalize(SIMD3(Float(away.x), 0, Float(away.z)))
            var builder = MeshBuilder()
            let base = UInt32(builder.positions.count)
            for q in section {
                builder.positions.append(point(i, q))
                builder.normals.append(normal)
                builder.uvs.append(SIMD2(q.x, q.y) / 4)
            }
            for t in stride(from: 0, to: triangles.count, by: 3) {
                let (a, b, c) = (triangles[t], triangles[t + 1], triangles[t + 2])
                let pa = builder.positions[Int(base) + a]
                let face = simd_cross(builder.positions[Int(base) + b] - pa, builder.positions[Int(base) + c] - pa)
                builder.indices += simd_dot(face, normal) >= 0
                    ? [base + UInt32(a), base + UInt32(b), base + UInt32(c)]
                    : [base + UInt32(a), base + UInt32(c), base + UInt32(b)]
            }
            builders[.standConcrete, default: MeshBuilder()].append(builder)
        }
        for (part, builder) in builders { parts.edit(part) { $0.append(builder) } }
    }

    /// Floodlight masts behind the Foro Sol's stands, one every ~80 m: a tapering lattice tower
    /// 50 m tall, its frame of lamps tilted down towards the field.
    private static func addFloodlightMasts(_ parts: inout SceneryParts, _ runs: [BowlRun], top: Float) {
        for run in runs where run.length > 50 {
            var next = 25.0
            var walked = 0.0
            for i in 0..<(run.back.count - 1) {
                let step = run.back[i].distance(to: run.back[i + 1])
                while walked + step >= next {
                    let p = run.back[i].lerp(to: run.back[i + 1], (next - walked) / step)
                    let n = run.inward[i].normalized
                    addMast(&parts, p - n * 3, facing: n, height: 50)
                    next += 80
                }
                walked += step
            }
        }
    }

    private static func addMast(_ parts: inout SceneryParts, _ at: Vec2, facing: Vec2, height: Float) {
        let base = SIMD3(Float(at.x), 0, Float(at.z))
        let yaw = Float(atan2(facing.x, facing.z))
        // Four legs leaning in, braced every 5 m.
        let foot: Float = 1.6
        let head: Float = 0.6
        let corners: [SIMD2<Float>] = [SIMD2(-1, -1), SIMD2(1, -1), SIMD2(1, 1), SIMD2(-1, 1)]
        let frame = placed(base, yaw: yaw)
        func p(_ c: SIMD2<Float>, _ y: Float) -> SIMD3<Float> {
            let r = foot + (head - foot) * y / height
            let v = frame * SIMD4(c.x * r, y, c.y * r, 1)
            return SIMD3(v.x, v.y, v.z)
        }
        for c in corners { parts[.lightMast].limb(p(c, 0), p(c, height), 0.14, 0.1, sides: 4) }
        var y: Float = 4
        while y < height {
            for k in 0..<4 {
                parts[.lightMast].limb(p(corners[k], y - 2.5), p(corners[(k + 1) % 4], y + 2.5), 0.05, 0.05, sides: 3)
            }
            y += 5
        }
        // The head: a frame of 4 × 3 lamps facing the field, tilted down.
        let headFrame = frame * placed(SIMD3(0, height + 3, 0.6), pitch: 0.35)
        parts[.lightMast].box(headFrame * placed(.zero, scale: SIMD3(9, 6, 0.4)))
        for r in 0..<3 {
            for c in 0..<4 {
                parts[.lightBank].box(
                    headFrame * placed(SIMD3(Float(c) * 2.1 - 3.15, Float(r) * 1.8 - 1.8, 0.35), scale: SIMD3(1.7, 1.4, 0.3)))
            }
        }
    }

    /// The giant screens on the Foro Sol's rim, facing the field: on the middle of its two longest
    /// runs, a black frame on a truss over the parapet.
    private static func addScreens(_ parts: inout SceneryParts, _ runs: [BowlRun], top: Float) {
        for run in runs.sorted(by: { $0.length > $1.length }).prefix(2) where run.length > 60 {
            // The run's middle.
            var walked = 0.0
            let half = run.length / 2
            for i in 0..<(run.back.count - 1) {
                let step = run.back[i].distance(to: run.back[i + 1])
                if walked + step >= half {
                    let p = run.back[i].lerp(to: run.back[i + 1], (half - walked) / step)
                    let n = run.inward[i].normalized
                    let frame = placed(SIMD3(Float(p.x), top + 1.2, Float(p.z)), yaw: Float(atan2(n.x, n.z)))
                    let (w, h): (Float, Float) = (22, 12)
                    for x: Float in [-w / 3, w / 3] {
                        parts[.lightMast].box(frame * placed(SIMD3(x, 3, 0.4), scale: SIMD3(0.6, 6, 0.6)))
                    }
                    parts[.ledFrame].box(frame * placed(SIMD3(0, 6 + h / 2, 0.4), scale: SIMD3(w + 1, h + 1, 1)))
                    parts[.ledScreen].face(
                        [
                            frame.point(SIMD3(-w / 2, 6.5, 0.95)), frame.point(SIMD3(w / 2, 6.5, 0.95)),
                            frame.point(SIMD3(w / 2, 6.5 + h, 0.95)), frame.point(SIMD3(-w / 2, 6.5 + h, 0.95)),
                        ],
                        inside: frame.point(SIMD3(0, 6.5 + h / 2, 0)),
                        uv: [SIMD2(0, 1), SIMD2(1, 1), SIMD2(1, 0), SIMD2(0, 0)])
                    break
                }
                walked += step
            }
        }
    }

    /// A field's tile (m): the ground's own cells in four, split along the same diagonal, so that the
    /// field lies flat on the slopes and nothing of the ground shows through.
    private static func tiles(_ ring: [Vec2], _ ground: Ground.Grid) -> [(centre: Vec2, corners: [Vec2])] {
        let b = polygonBounds(ring)
        let cell = ground.cell / 4
        var tiles: [(Vec2, [Vec2])] = []
        for r in Int((b.minZ - ground.minZ) / cell)...Int((b.maxZ - ground.minZ) / cell) {
            for c in Int((b.minX - ground.minX) / cell)...Int((b.maxX - ground.minX) / cell) {
                let (x, z) = (ground.minX + Double(c) * cell, ground.minZ + Double(r) * cell)
                let centre = Vec2(x + cell / 2, z + cell / 2)
                guard insidePolygon(centre, ring) else { continue }
                tiles.append((centre, [Vec2(x, z), Vec2(x + cell, z), Vec2(x + cell, z + cell), Vec2(x, z + cell)]))
            }
        }
        return tiles
    }

    /// The ballpark's turf, wall to wall.
    private static func addTurf(_ parts: inout SceneryParts, _ ring: [Vec2], _ ground: Ground.Grid) {
        var field = MeshBuilder()
        for (_, corners) in tiles(ring, ground) { field.tile(corners, repeats: 16) }
        parts.edit(.outfield) { $0.append(field) }
    }

    /// The Foro Sol's field round the track: mown turf in stripes wherever it is clear of the road.
    private static func addField(_ parts: inout SceneryParts, _ track: Track, _ ring: [Vec2], _ ground: Ground.Grid) {
        var field = MeshBuilder()
        var green = MeshBuilder()
        var blue = MeshBuilder()
        for (centre, corners) in tiles(ring, ground) where corners.allSatisfy({ clearance(track, $0) > 0.3 }) {
            // Near the road the run-off is painted asphalt: green on one side of the track, blue on
            // the other (the S's insides and outsides), turf beyond.
            if clearance(track, centre) < paintedReach {
                if locateOnTrack(track, centre).lateral < 0 { green.tile(corners, repeats: 48) } else { blue.tile(corners, repeats: 48) }
            } else {
                field.tile(corners, repeats: 16)
            }
        }
        parts.edit(.outfield) { $0.append(field) }
        parts.edit(.paintGreen) { $0.append(green) }
        parts.edit(.paintBlue) { $0.append(blue) }
    }

    /// How far past the walls the Foro Sol's run-off is painted (m).
    private static let paintedReach = 24.0

    /// The main stand's roof: a steel canopy over the upper tier from columns behind the stand,
    /// rust-brown underneath, trusses under it, a green band of boards along its front edge.
    private static func addCantileverRoof(_ parts: inout SceneryParts, _ run: BowlRun, _ profile: BowlProfile) {
        let back: Float = profile.top + 9
        let front: Float = profile.top + 7.5
        let reach = Double((profile.tierFronts.last ?? profile.depth / 2) + 2)
        func p(_ i: Int, _ d: Double, _ y: Float) -> SIMD3<Float> {
            let q = run.at(i, d)
            return SIMD3(Float(q.x), y, Float(q.z))
        }
        var top = MeshBuilder()
        var under = MeshBuilder()
        var band = MeshBuilder()
        var steel = MeshBuilder()
        var along: Float = 0
        for i in 0..<(run.back.count - 1) {
            let step = Float(run.back[i].distance(to: run.back[i + 1]))
            let (a, b) = (p(i, -2, back), p(i + 1, -2, back))
            let (c, d) = (p(i + 1, reach, front), p(i, reach, front))
            top.face([a, b, c, d], inside: (a + c) / 2 - SIMD3(0, 2, 0), uv: [])
            let down = SIMD3<Float>(0, -0.7, 0)
            under.face([a + down, b + down, c + down, d + down], inside: (a + c) / 2 + SIMD3(0, 2, 0), uv: [])
            // The front edge: a band of boards 2.4 m tall facing the field.
            let (u0, u1) = (along / 14, (along + step) / 14)
            let lift = SIMD3<Float>(0, 0.9, 0)
            let drop = SIMD3<Float>(0, -1.5, 0)
            band.face([d + drop, c + drop, c + lift, d + lift], inside: (p(i, reach - 3, front) + p(i + 1, reach - 3, front)) / 2,
                uv: [SIMD2(u0, 1), SIMD2(u1, 1), SIMD2(u1, 0), SIMD2(u0, 0)])
            along += step
        }
        for i in stride(from: 0, to: run.back.count, by: 2) {
            // A column behind the stand, a truss under the roof out to its front.
            let foot = p(i, -2.5, 0)
            let head = p(i, -2.5, back - 0.3)
            steel.limb(foot, head, 0.5, 0.4, sides: 8)
            let tip = p(i, reach, front - 0.8)
            steel.limb(head, tip, 0.18, 0.12, sides: 4)
            steel.limb(p(i, -2.5, back - 4), p(i, reach * 0.5, back - 0.9), 0.12, 0.12, sides: 4)
        }
        parts.edit(.roofSteel) { $0.append(top) }
        parts.edit(.roofUnder) { $0.append(under) }
        parts.edit(.fasciaGreen) { $0.append(band) }
        parts.edit(.lightMast) { $0.append(steel) }
    }

    /// The hospitality in front of the main stand: tables under white parasols on the turf between
    /// the stand and the track.
    private static func addParasols(_ parts: inout SceneryParts, _ track: Track, _ ring: [Vec2], _ run: BowlRun, _ profile: BowlProfile) {
        var random = SceneryRandom(71)
        var shades = MeshBuilder()
        var poles = MeshBuilder()
        var tables = MeshBuilder()
        for i in 0..<(run.back.count - 1) {
            let length = run.back[i].distance(to: run.back[i + 1])
            var t = 2.5
            while t < length {
                for row in 0..<3 {
                    let d = Double(profile.depth) + 4 + Double(row) * 5 + (random.next() - 0.5) * 1.5
                    let p = run.at(i, d).lerp(to: run.at(i + 1, d), t / length) + Vec2(random.next() - 0.5, random.next() - 0.5) * 1.5
                    guard insidePolygon(p, ring), clearance(track, p) > 3 else { continue }
                    let base = SIMD3(Float(p.x), 0, Float(p.z))
                    poles.limb(base, base + SIMD3(0, 2.5, 0), 0.04, 0.04, sides: 4)
                    shades.pyramid(placed(base + SIMD3(0, 2.0, 0), yaw: Float(random.next())), sides: 8, radius: 1.4, height: 0.55)
                    tables.prism(placed(base), sides: 8, bottom: 0.55, top: 0.55, height: 0.75)
                }
                t += 5
            }
        }
        parts.edit(.parasol) { $0.append(shades) }
        parts.edit(.lightMast) { $0.append(poles) }
        parts.edit(.ledFrame) { $0.append(tables) }
    }

    // MARK: The Grand Prix in the Foro Sol

    /// The GP's own build in the stadium: a tall temporary grandstand on scaffolding facing the
    /// hairpin, the podium in front of the old stands with its screen, and boards along the track.
    private static func addForoSolGrandPrix(_ parts: inout SceneryParts, _ track: Track, _ ring: [Vec2], _ keepClear: inout [Circle]) {
        // The grandstand: inside the hairpin, along the run to turn 13, 24 rows on scaffolding.
        let rows = 24
        let (rise, rowDepth): (Float, Float) = (0.5, 0.85)
        let reach = Reach(back: Double(Float(rows) * rowDepth) + 2, roof: 2)
        let stand = footprintBox(track, grandstandSpot.map { TrackSpot($0.at, $0.gap) })
        if fitsBeside(track, stand, reach) {
            addScaffoldStand(&parts, stand, rows: rows, rise: rise, depth: rowDepth)
            keepClear.append(stand.cover)
        }
        // The podium: in the field between the track and the old stands, facing them.
        let podium = footprintBox(track, podiumSpot.map { TrackSpot($0.at, $0.gap) })
        if podium.corners.allSatisfy({ insidePolygon($0, ring) && clearance(track, $0) > 2 }) {
            addPodium(&parts, podium)
            keepClear.append(podium.cover)
        }
    }

    /// Where the GP's grandstand stands (lap fraction, metres past the wall: left of the track).
    private static let grandstandSpot: [(at: Double, gap: Double)] = [(0.8605, -3), (0.8735, -3), (0.8735, -28), (0.8605, -28)]
    /// Where the podium stands (right of the track, after the hairpin).
    private static let podiumSpot: [(at: Double, gap: Double)] = [(0.9, 14), (0.9055, 14), (0.9055, 34), (0.9, 34)]

    /// A temporary grandstand: raked rows of fans on a steel frame (posts and braces under the
    /// rows and behind them), stairs at its ends, a white canopy on masts over it.
    private static func addScaffoldStand(_ parts: inout SceneryParts, _ box: Footprint, rows: Int, rise: Float, depth: Float) {
        let frame = placed(SIMD3(Float(box.front.x), 0, Float(box.front.z)), yaw: Float(atan2(box.towardsTrack.x, box.towardsTrack.z)))
        let length = Float(box.length)
        let base: Float = 1.6
        let total = Float(rows) * depth
        let top = base + Float(rows) * rise
        parts.edit(.fascia) { $0.box(frame * placed(SIMD3(0, base / 2, -0.1), scale: SIMD3(length, base, 0.2)), tile: 0) }
        parts.edit(.bowlCrowd(0)) { crowd in
            for row in 0..<rows {
                let r = Float(row % 4) / 4
                let y = base + Float(row) * rise
                let z = -Float(row) * depth
                let tread = [SIMD3(-length / 2, y, z), SIMD3(length / 2, y, z), SIMD3(length / 2, y, z - depth), SIMD3(-length / 2, y, z - depth)]
                let riser = [SIMD3(-length / 2, y, z - depth), SIMD3(length / 2, y, z - depth), SIMD3(length / 2, y + rise, z - depth), SIMD3(-length / 2, y + rise, z - depth)]
                let u = length / 8
                crowd.face(tread.map(frame.point), inside: frame.point(SIMD3(0, y - 1, z - depth / 2)), uv: [SIMD2(0, r + 0.25), SIMD2(u, r + 0.25), SIMD2(u, r + 0.125), SIMD2(0, r + 0.125)])
                crowd.face(riser.map(frame.point), inside: frame.point(SIMD3(0, y, z - depth - 1)), uv: [SIMD2(0, r + 0.125), SIMD2(u, r + 0.125), SIMD2(u, r), SIMD2(0, r)])
            }
        }
        parts.edit(.lightMast) { steel in
            // Posts every 2.5 m along and 2.55 m back, up to the rows above them; braces across.
            var x = -length / 2
            while x <= length / 2 + 0.01 {
                var row = 0
                while row < rows {
                    let y = base + Float(row) * rise
                    let z = -Float(row) * depth - depth
                    steel.limb(frame.point(SIMD3(x, 0, z)), frame.point(SIMD3(x, y, z)), 0.06, 0.06, sides: 4)
                    if row + 3 < rows {
                        let z2 = z - 3 * depth
                        steel.limb(frame.point(SIMD3(x, 0.3, z)), frame.point(SIMD3(x, y + 3 * rise - 0.3, z2)), 0.04, 0.04, sides: 3)
                    }
                    row += 3
                }
                x += 2.5
            }
            // The back: posts to the top and the canopy's masts.
            for k in 0...Int(length / 10) {
                let x = -length / 2 + length * Float(k) / Float(max(1, Int(length / 10)))
                steel.limb(frame.point(SIMD3(x, 0, -total)), frame.point(SIMD3(x, top + 5.5, -total)), 0.2, 0.16, sides: 6)
            }
        }
        parts.edit(.standConcrete) { $0.box(frame * placed(SIMD3(0, top + 0.6, -total - 0.1), scale: SIMD3(length, 1.2, 0.2)), tile: 4) }
        // A screen tower beside it: a scaffold 14 m tall, the screen on top facing the track.
        let tower = SIMD3(length / 2 + 4, 0, -4)
        parts.edit(.lightMast) { steel in
            for (dx, dz) in [(Float(-1.2), Float(-1.2)), (1.2, -1.2), (1.2, 1.2), (-1.2, 1.2)] {
                steel.limb(frame.point(tower + SIMD3(dx, 0, dz)), frame.point(tower + SIMD3(dx, 14, dz)), 0.08, 0.08, sides: 4)
            }
            var y: Float = 1.5
            while y < 14 {
                steel.limb(frame.point(tower + SIMD3(-1.2, y, 1.2)), frame.point(tower + SIMD3(1.2, y + 1.5, 1.2)), 0.04, 0.04, sides: 3)
                y += 3
            }
        }
        parts.edit(.ledFrame) { $0.box(frame * placed(tower + SIMD3(0, 17.5, 1.3), scale: SIMD3(11, 7, 0.6))) }
        parts.edit(.ledScreen) {
            $0.face(
                [
                    frame.point(tower + SIMD3(-5, 14.5, 1.62)), frame.point(tower + SIMD3(5, 14.5, 1.62)),
                    frame.point(tower + SIMD3(5, 20.5, 1.62)), frame.point(tower + SIMD3(-5, 20.5, 1.62)),
                ],
                inside: frame.point(tower + SIMD3(0, 17.5, 0)), uv: [SIMD2(0, 1), SIMD2(1, 1), SIMD2(1, 0), SIMD2(0, 0)])
        }
        // The canopy: a white membrane sloping down towards the track.
        parts.edit(.canopy) {
            $0.face(
                [
                    frame.point(SIMD3(-length / 2 - 1, top + 5.5, -total - 0.5)), frame.point(SIMD3(length / 2 + 1, top + 5.5, -total - 0.5)),
                    frame.point(SIMD3(length / 2 + 1, top + 3.6, 1)), frame.point(SIMD3(-length / 2 - 1, top + 3.6, 1)),
                ],
                inside: frame.point(SIMD3(0, top, -total / 2)), uv: [])
        }
    }

    /// The podium: a black stage with the three steps (red tops), a screen on trusses behind it.
    /// It faces away from the track (`box`'s far side), towards the old stands.
    private static func addPodium(_ parts: inout SceneryParts, _ box: Footprint) {
        let centre = box.front - box.towardsTrack * (box.depth / 2)
        let away = box.towardsTrack * -1
        let frame = placed(SIMD3(Float(centre.x), 0, Float(centre.z)), yaw: Float(atan2(away.x, away.z)))
        let length = Float(box.length)
        parts.edit(.podium) { stage in
            stage.box(frame * placed(SIMD3(0, 0.6, 0), scale: SIMD3(length, 1.2, 10)))
            for (x, h) in [(Float(0), Float(1.5)), (-3.2, 1.1), (3.2, 0.8)] {
                stage.box(frame * placed(SIMD3(x, 1.2 + h / 2, -1.5), scale: SIMD3(3, h, 2.4)))
            }
            // The steps up to the stage at its front.
            for k in 0..<4 {
                stage.box(frame * placed(SIMD3(0, Float(k) * 0.3 + 0.15, 5.4 + Float(3 - k) * 0.4), scale: SIMD3(6, 0.3, 0.4)))
            }
        }
        parts.edit(.podiumTop) { top in
            for (x, h) in [(Float(0), Float(1.5)), (-3.2, 1.1), (3.2, 0.8)] {
                top.box(frame * placed(SIMD3(x, 1.2 + h + 0.03, -1.5), scale: SIMD3(3.02, 0.06, 2.42)))
            }
        }
        // The backdrop: a screen 16 × 9 m on two truss towers.
        let (w, h): (Float, Float) = (16, 9)
        parts.edit(.lightMast) { truss in
            for x in [-w / 2 - 1, w / 2 + 1] {
                for (dx, dz) in [(Float(-0.5), Float(-0.5)), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)] {
                    truss.limb(frame.point(SIMD3(x + dx, 0, -4.5 + dz)), frame.point(SIMD3(x + dx, h + 4, -4.5 + dz)), 0.06, 0.06, sides: 4)
                }
            }
            truss.box(frame * placed(SIMD3(0, h + 4, -4.5), scale: SIMD3(w + 3, 1, 1)))
        }
        parts.edit(.ledFrame) { $0.box(frame * placed(SIMD3(0, 3 + h / 2, -4.7), scale: SIMD3(w + 0.6, h + 0.6, 0.5))) }
        parts.edit(.ledScreen) {
            $0.face(
                [
                    frame.point(SIMD3(-w / 2, 3, -4.42)), frame.point(SIMD3(w / 2, 3, -4.42)),
                    frame.point(SIMD3(w / 2, 3 + h, -4.42)), frame.point(SIMD3(-w / 2, 3 + h, -4.42)),
                ],
                inside: frame.point(SIMD3(0, 3 + h / 2, -6)), uv: [SIMD2(0, 1), SIMD2(1, 1), SIMD2(1, 0), SIMD2(0, 0)])
        }
    }

    // MARK: The ballpark's roof

    /// The Alfredo Harp Helú ballpark's roof: white folded plates (alternate ridges and valleys)
    /// cantilevered over its stands from steel columns behind them.
    private static func addFoldedRoof(_ parts: inout SceneryParts, _ runs: [BowlRun], _ profile: BowlProfile) {
        let backHeight = profile.top + 6.5
        let reach = Double(profile.depth) - 2.5
        for run in runs {
            func p(_ i: Int, _ d: Double, _ y: Float) -> SIMD3<Float> {
                let q = run.at(i, d)
                return SIMD3(Float(q.x), y, Float(q.z))
            }
            for i in 0..<run.back.count {
                // A ridge at every other station, a valley between.
                let ridge: Float = i % 2 == 0 ? 1.4 : -0.6
                if i + 1 < run.back.count {
                    let ridgeNext: Float = (i + 1) % 2 == 0 ? 1.4 : -0.6
                    let a = p(i, -0.5, backHeight + ridge * 0.4)
                    let b = p(i + 1, -0.5, backHeight + ridgeNext * 0.4)
                    let c = p(i + 1, reach, backHeight - 2.2 + ridgeNext)
                    let d = p(i, reach, backHeight - 2.2 + ridge)
                    let under = (a + b + c + d) / 4 - SIMD3(0, 3, 0)
                    parts[.canopy].face([a, b, c], inside: under, uv: [])
                    parts[.canopy].face([a, c, d], inside: under, uv: [])
                    // The roof's front edge: a steel beam.
                    parts[.lightMast].limb(d, c, 0.25, 0.25, sides: 4)
                }
                if i % 2 == 0 {
                    // A column behind the stand to the roof, a tie down to the front edge.
                    let foot = p(i, -1.2, 0)
                    let head = p(i, -1.2, backHeight + ridge * 0.4 + 0.3)
                    parts[.lightMast].limb(foot, head, 0.45, 0.35, sides: 8)
                    parts[.lightMast].limb(head, p(i, reach, backHeight - 2.2 + ridge), 0.08, 0.08, sides: 4)
                }
            }
        }
    }

    // MARK: The town

    /// A dome of copper (the Palacio de los Deportes', the velodrome's): a low cupola of copper
    /// panels over the whole footprint.
    static func addSmoothDome(_ parts: inout SceneryParts, _ ring: [Vec2], top: Float) {
        let b = polygonBounds(ring)
        let (rx, rz) = (Float(b.maxX - b.minX) / 2, Float(b.maxZ - b.minZ) / 2)
        let centre = SIMD3(Float(b.minX + b.maxX) / 2, top, Float(b.minZ + b.maxZ) / 2)
        // Low, faceted into its copper panels.
        parts.edit(.copper) { $0.dome(centre, rx: rx, ry: min(rx, rz) * 0.3, rz: rz, around: 28, up: 6) }
    }

    /// One of Mexico City's black water tanks on a flat roof (six roofs in ten), off its middle.
    static func addWaterTank(_ parts: inout SceneryParts, _ ring: [Vec2], top: Float, _ random: inout SceneryRandom) {
        let b = polygonBounds(ring)
        let (u, v, chance) = (random.next(), random.next(), random.next())
        guard chance < 0.6, b.maxX - b.minX > 5, b.maxZ - b.minZ > 5 else { return }
        let c = Vec2((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)
        let spot = c + Vec2((u - 0.5) * (b.maxX - b.minX) * 0.4, (v - 0.5) * (b.maxZ - b.minZ) * 0.4)
        guard insidePolygon(spot, ring) else { return }
        let base = SIMD3(Float(spot.x), top, Float(spot.z))
        parts.edit(.waterTank) {
            $0.prism(placed(base), sides: 10, bottom: 0.55, top: 0.6, height: 1.3)
            $0.pyramid(placed(base + SIMD3(0, 1.3, 0)), sides: 10, radius: 0.6, height: 0.22)
        }
    }

    // MARK: The Valley of Mexico

    /// Popocatépetl and Iztaccíhuatl to the south-east (by compass from `north`), snow-capped, and
    /// the low hazy ridges round the rest of the valley (the web's `valleyOfMexico`, set farther
    /// and taller).
    static func addValleyOfMexico(_ parts: inout SceneryParts, _ track: Track, north: Vec2) {
        let b = trackBounds(track)
        let centre = Vec2((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)
        func bearing(_ degrees: Double) -> Double {
            let r = degrees * .pi / 180
            let x = north.x * cos(r) - north.z * sin(r)
            let z = north.z * cos(r) + north.x * sin(r)
            return atan2(z, x)
        }
        func at(_ angle: Double, _ distance: Double) -> Vec2 { centre + Vec2(cos(angle), sin(angle)) * distance }
        let popo = bearing(131)
        let izta = bearing(118)
        // Popocatépetl: the near-perfect cone, its crater on top.
        addMountain(&parts, at(popo, 4150), radius: 1500, height: 560, across: 0, stretch: 1, crater: true, snow: 0.6, part: .volcanoRock, seed: 1)
        // Iztaccíhuatl, "the sleeping woman": a long massif of three summits across the view.
        let across = izta + .pi / 2
        for (k, (h, r)) in [(400.0, 950.0), (450.0, 1000.0), (380.0, 920.0)].enumerated() {
            let p = at(izta, 4250) + Vec2(cos(across), sin(across)) * (Double(k) - 1) * 600
            addMountain(&parts, p, radius: r, height: h, across: across, stretch: 1.5, crater: false, snow: 0.55, part: .volcanoRock, seed: Int32(2 + k))
        }
        // The ridges round the valley, everywhere but behind the volcanoes.
        var random = SceneryRandom(61)
        let count = 30
        for i in 0..<count {
            let a = popo + 0.45 + (2 * .pi - 0.95) * Double(i) / Double(count - 1) + (random.next() - 0.5) * 0.06
            let distance = 3600 + random.next() * 350
            let height = 110 + random.next() * 150
            let radius = 520 + random.next() * 380
            addMountain(
                &parts, at(a, distance), radius: radius, height: height, across: a + .pi / 2, stretch: 1.6, crater: false, snow: nil,
                part: .ridge(i % 4), seed: Int32(10 + i))
        }
    }

    /// A mountain: rings of a cone with concave flanks, gullies down its sides, `stretch` times
    /// longer along the `across` bearing; above `snow` of its height (ragged) its snow cap.
    private static func addMountain(
        _ parts: inout SceneryParts, _ c: Vec2, radius: Double, height: Double, across: Double, stretch: Double, crater: Bool,
        snow: Double?, part: SceneryParts.Part, seed: Int32
    ) {
        typealias T = ProceduralTextures
        let rings = 16
        let around = 56
        let axis = Vec2(cos(across), sin(across))
        let side = Vec2(-axis.z, axis.x)
        var grid: [SIMD3<Float>] = []
        for i in 0...rings {
            let f = Float(i) / Float(rings)
            for j in 0..<around {
                let a = Float(j) / Float(around) * 2 * .pi
                let gully = 1 - 0.09 * abs(sin(a * 7 + T.noise(a, f * 3, period: 64, seed: seed) * 3)) * f
                let rough = 1 + (T.noise(a * 3, f * 5, period: 64, seed: seed + 50) - 0.5) * 0.12
                var h = pow(1 - f, crater ? 1.6 : 1.3) * gully * rough
                if crater && f < 0.07 { h = pow(1 - 0.07, 1.6) - 0.02 * (0.07 - f) / 0.07 }
                let r = Double(f) * radius * Double(0.94 + 0.12 * T.noise(a * 2, 0.5, period: 64, seed: seed + 9))
                let p = c + axis * (Double(cos(a)) * r * stretch) + side * (Double(sin(a)) * r)
                grid.append(SIMD3(Float(p.x), Float(height) * h - 25, Float(p.z)))
            }
        }
        func index(_ i: Int, _ j: Int) -> Int { i * around + (j % around) }
        var normals = [SIMD3<Float>](repeating: .zero, count: grid.count)
        var triangles: [(Int, Int, Int)] = []
        for i in 0..<rings {
            for j in 0..<around {
                let (a, b, c2, d) = (index(i, j), index(i, j + 1), index(i + 1, j + 1), index(i + 1, j))
                for t in [(a, c2, b), (a, d, c2)] {
                    // Wound counter-clockwise seen from outside (above).
                    var n = simd_cross(grid[t.1] - grid[t.0], grid[t.2] - grid[t.0])
                    var tri = t
                    if n.y < 0 {
                        n = -n
                        tri = (t.0, t.2, t.1)
                    }
                    triangles.append(tri)
                    for k in [tri.0, tri.1, tri.2] { normals[k] += n }
                }
            }
        }
        let peak = Float(height) - 25
        var builders: [SceneryParts.Part: MeshBuilder] = [:]
        for (a, b, c2) in triangles {
            let mid = (grid[a] + grid[b] + grid[c2]) / 3
            var target = part
            if let snow {
                let angle = atan2(mid.z - Float(c.z), mid.x - Float(c.x))
                let line = Float(snow) + (T.noise(angle * 4, 0.3, period: 64, seed: seed + 20) - 0.5) * 0.22
                if mid.y > peak * line { target = .volcanoSnow }
            }
            builders[target, default: MeshBuilder()].triangle(
                (grid[a], grid[b], grid[c2]), normals: (simd_normalize(normals[a]), simd_normalize(normals[b]), simd_normalize(normals[c2])))
        }
        for (target, builder) in builders { parts.edit(target) { $0.append(builder) } }
    }
}

nonisolated extension simd_float4x4 {
    /// A point through this transform.
    func point(_ p: SIMD3<Float>) -> SIMD3<Float> {
        let v = self * SIMD4(p, 1)
        return SIMD3(v.x, v.y, v.z)
    }
}
