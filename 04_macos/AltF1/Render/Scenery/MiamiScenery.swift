import AltF1Core
import Foundation
import simd

/// Miami's own scenery (X.5j; the web's `createHardRockStadium` and `miami.ts`'s marina): the Hard
/// Rock Stadium the track runs round, on its OSM outline, and the fake marina inside turns 7–8,
/// after the owner's photos (01_docs/themes.md).
nonisolated extension SceneryGeometry {
    /// The stadium (m): the outer wall's height and inset in its outline, the bowl's tiers (how many,
    /// how deep each), the field's inset, the white canopy's height, thickness, its opening's inset
    /// and the corners' radius; the four masts' height, their inset from the outline's corners, base
    /// radius; the cables from each mast's top to the canopy; points round each rounded corner.
    private enum HardRock {
        static let wall: Float = 30
        static let inset: Double = 4
        static let tiers = 4
        static let tierDepth: Double = 16
        static let field: Double = 86
        static let canopy: Float = 46
        static let canopyThickness: Float = 2.2
        static let opening: Double = 70
        static let corner: Double = 38
        static let mast: Float = 100
        static let mastInset: Double = 26
        static let mastRadius: Float = 1.8
        static let cables = 4
        static let arc = 6
    }

    /// The marina (m; the web's `MARINA`): its apex's share of the lap (real 1620 m of 5394), how
    /// far along the lap either side its legs are taken, its water's largest half-sizes, the deck
    /// round it, the least clearance from the walls; the yachts' lengths and the gap between them.
    private enum Marina {
        static let apex = 1620.0 / 5394
        static let legs = 120.0
        static let maxHalfWidth = 45.0
        static let maxHalfDepth = 30.0
        static let deck = 5.0
        static let clearance = 6.0
        static let boats: [Double] = [22, 26, 19, 30, 24, 20, 28, 21, 25, 18, 27, 23]
        static let boatGap = 2.2
    }

    /// The Hard Rock Stadium on its outline: its pale outer wall, the bowl's aqua seats in tiers down
    /// to the green field, the white canopy over the seats on columns, its four white masts at the
    /// corners with cables down to the canopy.
    static func addHardRockStadium(_ parts: inout SceneryParts, _ outline: [Vec2]) {
        let (centre, angle, length, width) = outlineRectangle(outline)
        let (c, s) = (cos(angle), sin(angle))
        func world(_ x: Double, _ z: Double, _ y: Float) -> SIMD3<Float> {
            SIMD3(Float(centre.x + x * c - z * s), y, Float(centre.z + x * s + z * c))
        }
        let middle = world(0, 0, 0)
        /// The rounded rectangle `inset` m inside the outline, as many points at every inset.
        func contour(_ inset: Double) -> [(Double, Double)] {
            let l = length / 2 - inset
            let w = width / 2 - inset
            let r = max(4, min(HardRock.corner - inset / 2, l, w) * 0.9)
            var points: [(Double, Double)] = []
            for (cx, cz, start) in [(l - r, w - r, 0.0), (-l + r, w - r, 0.5), (-l + r, -w + r, 1.0), (l - r, -w + r, 1.5)] {
                for k in 0...HardRock.arc {
                    let a = (start + 0.5 * Double(k) / Double(HardRock.arc)) * .pi
                    points.append((cx + r * cos(a), cz + r * sin(a)))
                }
            }
            return points
        }
        /// A ring between two insets, `bottom` to `top` m up: its outer and inner walls, its top
        /// (and its underside when it stands off the ground).
        func band(_ part: SceneryParts.Part, _ outer: Double, _ inner: Double, _ bottom: Float, _ top: Float) {
            let (o, i) = (contour(outer), contour(inner))
            let mid = (bottom + top) / 2
            for k in o.indices {
                let n = (k + 1) % o.count
                let (o0, o1) = (o[k], o[n])
                let (i0, i1) = (i[k], i[n])
                parts[part].face(
                    [world(o0.0, o0.1, bottom), world(o1.0, o1.1, bottom), world(o1.0, o1.1, top), world(o0.0, o0.1, top)],
                    inside: SIMD3(middle.x, mid, middle.z), uv: [])
                // The inner wall faces the field: its "inside" is beyond the outer wall.
                parts[part].face(
                    [world(i0.0, i0.1, bottom), world(i1.0, i1.1, bottom), world(i1.0, i1.1, top), world(i0.0, i0.1, top)],
                    inside: world(o0.0 * 2, o0.1 * 2, mid), uv: [])
                parts[part].face(
                    [world(o0.0, o0.1, top), world(o1.0, o1.1, top), world(i1.0, i1.1, top), world(i0.0, i0.1, top)],
                    inside: SIMD3(middle.x, top - 1, middle.z), uv: [])
                if bottom > 0 {
                    parts[part].face(
                        [world(o0.0, o0.1, bottom), world(o1.0, o1.1, bottom), world(i1.0, i1.1, bottom), world(i0.0, i0.1, bottom)],
                        inside: SIMD3(middle.x, bottom + 1, middle.z), uv: [])
                }
            }
        }
        band(.hardRockWall, HardRock.inset, HardRock.inset + 3, 0, HardRock.wall)
        // The tiers, stepping down from under the canopy to the field.
        for k in 0..<HardRock.tiers {
            let outer = HardRock.inset + 3 + Double(k) * HardRock.tierDepth
            band(.hardRockSeats, outer, outer + HardRock.tierDepth, 0, HardRock.wall * (1 - Float(k) / Float(HardRock.tiers)))
        }
        parts[.hardRockField].polygon(
            contour(HardRock.field).map { p in let v = world(p.0, p.1, 0); return Vec2(Double(v.x), Double(v.z)) },
            y: 0.3, tile: 8)
        band(.hardRockCanopy, HardRock.inset - 1, HardRock.opening, HardRock.canopy, HardRock.canopy + HardRock.canopyThickness)

        // Columns under the canopy's outer edge, every ~25 m round the wall.
        let (l, w) = (length / 2 - HardRock.inset, width / 2 - HardRock.inset)
        let sides: [((Double, Double), (Double, Double))] = [((-l, -w), (l, -w)), ((l, -w), (l, w)), ((l, w), (-l, w)), ((-l, w), (-l, -w))]
        let rise = HardRock.canopy - HardRock.wall
        for (a, b) in sides {
            let count = max(2, Int((hypot(b.0 - a.0, b.1 - a.1) / 25).rounded()))
            for i in 1..<count {
                let f = Double(i) / Double(count)
                let p = world(a.0 + (b.0 - a.0) * f, a.1 + (b.1 - a.1) * f, HardRock.wall + rise / 2)
                parts[.hardRockCanopy].box(placed(p, scale: SIMD3(1.2, rise, 1.2)))
            }
        }

        // The four masts and their cables down to the canopy.
        for (sx, sz) in [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)] {
            let x = sx * (length / 2 - HardRock.mastInset)
            let z = sz * (width / 2 - HardRock.mastInset)
            parts[.hardRockMast].prism(
                placed(world(x, z, 0)), sides: 10, bottom: HardRock.mastRadius, top: HardRock.mastRadius * 0.3,
                height: HardRock.mast)
            let top = world(x, z, HardRock.mast * 0.92)
            for k in 0..<HardRock.cables {
                // Fanned out over the canopy, along both sides from the corner.
                let along = Double(k + 1) / Double(HardRock.cables + 1)
                let end =
                    k % 2 == 0
                    ? world(x - sx * along * length / 2, z, HardRock.canopy + HardRock.canopyThickness)
                    : world(x, z - sz * along * width / 2, HardRock.canopy + HardRock.canopyThickness)
                let span = end - top
                let run = simd_length(span)
                let d = span / run
                parts[.hardRockCable].box(
                    placed((top + end) / 2, yaw: atan2(d.x, d.z), pitch: -asin(d.y), scale: SIMD3(0.3, 0.3, run)))
            }
        }
    }

    /// The smallest rectangle round an outline (tried every degree): its centre, the angle of its
    /// long side (radians from +x towards +z) and its sides (the web's `outlineRectangle`).
    static func outlineRectangle(_ outline: [Vec2]) -> (centre: Vec2, angle: Double, length: Double, width: Double) {
        var best = (area: Double.infinity, centre: Vec2.zero, angle: 0.0, length: 0.0, width: 0.0)
        for degree in 0..<90 {
            let a = Double(degree) * .pi / 180
            let (c, s) = (cos(a), sin(a))
            let us = outline.map { $0.x * c + $0.z * s }
            let vs = outline.map { -$0.x * s + $0.z * c }
            let (u0, u1, v0, v1) = (us.min()!, us.max()!, vs.min()!, vs.max()!)
            let area = (u1 - u0) * (v1 - v0)
            if area >= best.area { continue }
            let (u, v) = ((u0 + u1) / 2, (v0 + v1) / 2)
            let long = u1 - u0 >= v1 - v0
            best = (
                area, Vec2(u * c - v * s, u * s + v * c), long ? a : a + .pi / 2, max(u1 - u0, v1 - v0),
                min(u1 - u0, v1 - v0)
            )
        }
        return (best.centre, best.angle, best.length, best.width)
    }

    /// The fake marina inside the turn 7–8 hairpin: "water" (in reality a painted vinyl floor) in a
    /// wooden deck, yachts moored side by side, their bows towards the apex. Along the hairpin's
    /// axis, where it is widest, as large as the walls round it allow. Returns its outline (no tree
    /// grows there).
    static func addMiamiMarina(_ parts: inout SceneryParts, _ track: Track) -> [Vec2] {
        let n = track.samples.count
        let i = Int((Marina.apex * Double(n)).rounded()) % n
        let k = Int((Marina.legs / (track.length / Double(n))).rounded())
        let apex = track.samples[i].position
        let a = track.samples[(i - k + n) % n].position
        let b = track.samples[(i + k) % n].position
        let toMid = (a + b) * 0.5 - apex
        let reach = toMid.length
        let axis = toMid * (1 / reach)
        let across = Vec2(-axis.z, axis.x)
        func point(_ c: Vec2, _ u: Double, _ v: Double) -> Vec2 { c + across * u + axis * v }
        // Its middle where the axis is furthest from the walls.
        var centre = apex
        var t = 0.0
        while t <= reach {
            let c = point(apex, 0, t)
            if clearance(track, c) > clearance(track, centre) { centre = c }
            t += 4
        }
        func rect(_ u0: Double, _ u1: Double, _ v0: Double, _ v1: Double) -> [Vec2] {
            [point(centre, u0, v0), point(centre, u1, v0), point(centre, u1, v1), point(centre, u0, v1)]
        }
        func clear(_ w: Double, _ d: Double) -> Bool {
            let (e, f) = (w + Marina.deck, d + Marina.deck)
            for step in 0...20 {
                let s = -1 + Double(step) / 10
                for p in [point(centre, s * e, -f), point(centre, s * e, f), point(centre, -e, s * f), point(centre, e, s * f)]
                where clearance(track, p) < Marina.clearance {
                    return false
                }
            }
            return true
        }
        var (w, d) = (6.0, 6.0)
        var grown = true
        while grown {
            grown = false
            if w < Marina.maxHalfWidth && clear(w + 2, d) { w += 2; grown = true }
            if d < Marina.maxHalfDepth && clear(w, d + 2) { d += 2; grown = true }
        }
        let e = Marina.deck
        // The dry dock's floor painted as a sandy beach (the owner's photo), a wooden boardwalk round it.
        parts[.marinaSand].polygon(rect(-w, w, -d, d), y: 0.12, tile: 6)
        for deck in [rect(-w - e, w + e, d, d + e), rect(-w - e, -w, -d, d), rect(w, w + e, -d, d), rect(-w - e, w + e, -d - e, -d)] {
            parts[.piers].polygon(deck, y: 0.5, tile: 3)
        }
        // Side by side across it, sterns to the far deck, bows towards the apex.
        var boats: [Mooring] = []
        var u = -w + Marina.boatGap
        for length in Marina.boats {
            let L = min(length, 2 * d - 3)
            let beam = L * Mooring.beam
            if u + beam > w - Marina.boatGap { break }
            boats.append(Mooring(at: point(centre, u + beam / 2, d - 1 - L / 2), bow: axis * -1, length: L))
            u += beam + Marina.boatGap
        }
        var random = SceneryRandom(29)
        for boat in boats { addLuxuryYacht(&parts, boat, &random) }

        // The hospitality beyond it, towards the hairpin's mouth, where the walls leave room: the
        // yacht club's two floors under a blue roof, a dark grey marquee, white pagoda tents.
        let yaw = Float(atan2(axis.x, axis.z))
        var v = d + e + 4
        var covers = [rect(-w - e, w + e, -d - e, d + e)]
        for (kind, halfU, halfV) in [(0, 14.0, 8.0), (1, 12.0, 7.0), (2, 4.0, 4.0), (2, 4.0, 4.0), (2, 4.0, 4.0)] {
            let mid = v + halfV
            let corners = [point(centre, -halfU, mid - halfV), point(centre, halfU, mid - halfV),
                           point(centre, halfU, mid + halfV), point(centre, -halfU, mid + halfV)]
            guard corners.allSatisfy({ clearance(track, $0) > Marina.clearance }) else { break }
            let c = point(centre, 0, mid)
            let base = SIMD3(Float(c.x), 0, Float(c.z))
            let size = SIMD3(Float(2 * halfU), 0, Float(2 * halfV))
            switch kind {
            case 0:
                parts[.clubWall].box(placed(base + SIMD3(0, 3.5, 0), yaw: yaw, scale: SIMD3(size.x, 7, size.z)), tile: 3)
                parts[.cabinGlass].box(placed(base + SIMD3(0, 2.2, 0), yaw: yaw, scale: SIMD3(size.x + 0.1, 1.6, size.z + 0.1)))
                parts[.cabinGlass].box(placed(base + SIMD3(0, 5.4, 0), yaw: yaw, scale: SIMD3(size.x + 0.1, 1.6, size.z + 0.1)))
                parts[.clubRoof].box(placed(base + SIMD3(0, 7.3, 0), yaw: yaw, scale: SIMD3(size.x + 3, 0.6, size.z + 3)))
            case 1:
                parts[.tentDark].box(placed(base + SIMD3(0, 2.5, 0), yaw: yaw, scale: SIMD3(size.x, 5, size.z)))
                addRidgeRoof(&parts, .tentDark, base, yaw: yaw, width: size.x, depth: size.z, eaves: 5, rise: 2.5)
            default:
                parts[.tentWhite].box(placed(base + SIMD3(0, 1.4, 0), yaw: yaw, scale: SIMD3(size.x, 2.8, size.z)))
                addRidgeRoof(&parts, .tentWhite, base, yaw: yaw, width: size.x, depth: size.z, eaves: 2.8, rise: 2.4, peak: true)
            }
            covers.append(corners)
            v = mid + halfV + 3
        }
        return covers.flatMap { $0 }.isEmpty ? [] : outline(covers)
    }

    /// One outline round several rectangles (their corners' bounding box along the marina's axis is
    /// enough to keep the trees away).
    private static func outline(_ rects: [[Vec2]]) -> [Vec2] {
        let points = rects.flatMap { $0 }
        // The convex hull (gift wrapping): a handful of points.
        var hull: [Vec2] = []
        var start = points.min { $0.x < $1.x || ($0.x == $1.x && $0.z < $1.z) }!
        repeat {
            hull.append(start)
            var next = points[0]
            for p in points where next == start || (next - start).cross(p - start) < 0 { next = p }
            start = next
        } while start != hull[0] && hull.count <= points.count
        return hull
    }

    /// A roof on a `width` × `depth` box standing at `base`, from `eaves` up: a ridge along its width,
    /// `rise` above the eaves, or with `peak` a pyramid (a pagoda tent's).
    private static func addRidgeRoof(
        _ parts: inout SceneryParts, _ part: SceneryParts.Part, _ base: SIMD3<Float>, yaw: Float, width: Float,
        depth: Float, eaves: Float, rise: Float, peak: Bool = false
    ) {
        let frame = placed(base, yaw: yaw)
        func p(_ x: Float, _ y: Float, _ z: Float) -> SIMD3<Float> {
            let v = frame * SIMD4(x, y, z, 1)
            return SIMD3(v.x, v.y, v.z)
        }
        let (hx, hz) = (width / 2, depth / 2)
        let inside = p(0, eaves, 0)
        let corners = [p(-hx, eaves, -hz), p(hx, eaves, -hz), p(hx, eaves, hz), p(-hx, eaves, hz)]
        if peak {
            let top = p(0, eaves + rise, 0)
            for k in 0..<4 { parts[part].face([corners[k], corners[(k + 1) % 4], top], inside: inside, uv: []) }
        } else {
            let (r0, r1) = (p(-hx, eaves + rise, 0), p(hx, eaves + rise, 0))
            parts[part].face([corners[0], corners[1], r1, r0], inside: inside, uv: [])
            parts[part].face([corners[3], corners[2], r1, r0], inside: inside, uv: [])
            parts[part].face([corners[0], r0, corners[3]], inside: inside, uv: [])
            parts[part].face([corners[1], r1, corners[2]], inside: inside, uv: [])
        }
    }

    /// A luxury motor yacht (the owner's photo of the marina): a white or navy hull rising to the
    /// bow, a dark band of hull windows, a swim platform; the saloon with its raked windscreen and
    /// a band of tinted windows, an upper deck on the bigger ones, a radar arch on top.
    static func addLuxuryYacht(_ parts: inout SceneryParts, _ boat: Mooring, _ random: inout SceneryRandom) {
        let L = Float(boat.length)
        let B = L * Float(Mooring.beam)
        let F = L * 0.1
        let frame = placed(SIMD3(Float(boat.at.x), 0.12, Float(boat.at.z)), yaw: Float(atan2(boat.bow.x, boat.bow.z)))
        func p(_ x: Float, _ y: Float, _ z: Float) -> SIMD3<Float> {
            let v = frame * SIMD4(x * B, y, z * L, 1)
            return SIMD3(v.x, v.y, v.z)
        }
        let hull: SceneryParts.Part = random.next() > 0.3 ? .hullWhite : .hullNavy
        // The hull's outline (x across, z to the bow), its deck rising towards the bow.
        let outline: [(Float, Float)] = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.15), (0.3, 0.4), (0, 0.5), (-0.3, 0.4), (-0.5, 0.15)]
        func deck(_ z: Float) -> Float { F * (1 + 0.3 * max(0, z + 0.1)) }
        func keel(_ z: Float) -> Float { max(0, (z - 0.2) * F * 1.2) }
        let inside = p(0, F / 2, 0)
        for k in outline.indices {
            let (a, b) = (outline[k], outline[(k + 1) % outline.count])
            parts[hull].face([p(a.0, keel(a.1), a.1), p(b.0, keel(b.1), b.1), p(b.0, deck(b.1), b.1), p(a.0, deck(a.1), a.1)],
                             inside: inside, uv: [])
        }
        parts[.superstructure].face(outline.map { p($0.0, deck($0.1), $0.1) }, inside: p(0, 0, 0), uv: [])
        // Hull windows: a dark band along each side, amidships.
        for x: Float in [-0.505, 0.505] {
            parts[.cabinGlass].face(
                [p(x, F * 0.5, -0.25), p(x, F * 0.5, 0.1), p(x, F * 0.66, 0.1), p(x, F * 0.66, -0.25)],
                inside: p(0, F * 0.58, -0.07), uv: [])
        }
        // The swim platform at the stern.
        parts[.superstructure].box(frame * placed(SIMD3(0, F * 0.25, -0.5 * L - 0.6), scale: SIMD3(B * 0.95, 0.25, 1.2)))
        // Decks: a raked box each, a band of tinted windows round it.
        func addDeck(_ base: Float, _ z0: Float, _ z1: Float, _ half: Float, _ height: Float) {
            let profile: [(Float, Float)] = [(z0, 0), (z1, 0), (z1 - 0.1, height), (z0 + 0.03, height)]
            let mid = p(0, base + height / 2, (z0 + z1) / 2)
            for x in [-half, half] {
                parts[.superstructure].face(profile.map { p(x, base + $0.1, $0.0) }, inside: mid, uv: [])
                parts[.cabinGlass].face(
                    [p(x * 1.01, base + height * 0.3, z0 + 0.05), p(x * 1.01, base + height * 0.3, z1 - 0.08),
                     p(x * 1.01, base + height * 0.8, z1 - 0.12), p(x * 1.01, base + height * 0.8, z0 + 0.06)],
                    inside: mid, uv: [])
            }
            for k in profile.indices {
                let (a, b) = (profile[k], profile[(k + 1) % profile.count])
                // The raked front is the windscreen.
                let part: SceneryParts.Part = k == 1 ? .cabinGlass : .superstructure
                parts[part].face([p(-half, base + a.1, a.0), p(half, base + a.1, a.0), p(half, base + b.1, b.0), p(-half, base + b.1, b.0)],
                                 inside: mid, uv: [])
            }
        }
        let main = deck(0)
        addDeck(main, -0.42, 0.2, 0.42, 2.3)
        var top = main + 2.3
        if L > 22 {
            addDeck(top, -0.32, 0.06, 0.36, 2.0)
            top += 2.0
        }
        // The radar arch: two legs and a bar across.
        for x: Float in [-0.3, 0.3] {
            parts[.superstructure].box(frame * placed(SIMD3(x * B, top + 0.9, -0.12 * L), pitch: -0.25, scale: SIMD3(0.25, 1.8, 0.4)))
        }
        parts[.superstructure].box(frame * placed(SIMD3(0, top + 1.8, -0.14 * L), scale: SIMD3(0.65 * B, 0.3, 0.5)))
    }

    /// The bridge at the chicane (m): the concrete behind each barrier (how far past the run-off,
    /// how thick), the deck's depth under the road, the access road under it (its half-width, how far
    /// it runs either side, its lines' width and dashes).
    private enum Bridge {
        static let behind = 0.6
        static let thickness = 0.8
        static let deck: Float = 0.9
        static let road = 5.5
        static let reach = 70.0
        static let line = 0.15
        static let dash = 3.0
    }

    /// Miami's chicane on its bridge over the southbound access ramp (the web draws a bank): the
    /// raised stretch walled in concrete down to the ground on both sides, open where the access
    /// road passes under its crest (the deck's girders and underside, an abutment at either end of
    /// the opening), and the road itself, two lanes with their lines, across under it.
    /// `level`: the lap as the ground lies under it (`Ground.under(bridge:of:)`).
    static func addMiamiBridge(_ parts: inout SceneryParts, _ track: Track, on level: Track) {
        // Drawn from the road's height over the ground, then stood on it.
        var above = track
        for i in above.samples.indices { above.samples[i].height -= level.samples[i].height }
        guard let crest = above.samples.max(by: { $0.height < $1.height }) else { return }
        parts.raised(by: { p in
            let at = locateOnTrack(level, p)
            return at.lateral.magnitude < 20 ? at.height : level.samples.min { abs($0.distance - crest.distance) < abs($1.distance - crest.distance) }!.height
        }) { addBridge(&$0, above) }
    }

    private static func addBridge(_ parts: inout SceneryParts, _ track: Track) {
        let samples = track.samples
        let raised = samples.indices.filter { samples[$0].height > 0.02 }
        guard let crest = raised.max(by: { samples[$0].height < samples[$1].height }) else { return }
        let top = samples[crest]
        // Along the lap from the crest (m), and whether a sample is over the access road.
        func along(_ i: Int) -> Double {
            var d = samples[i].distance - top.distance
            if d > track.length / 2 { d -= track.length }
            if d < -track.length / 2 { d += track.length }
            return d
        }
        let open = Bridge.road + 1
        func over(_ i: Int) -> Bool { abs(along(i)) < open }
        func edge(_ i: Int, _ side: TrackSide, _ extra: Double) -> SIMD3<Float> {
            let s = samples[i]
            let k: Double = side == .right ? 1 : -1
            let d = s.halfWidth + runoffAt(track, side, i) + Bridge.behind + extra
            return SIMD3(Float(s.position.x + s.normal.x * k * d), 0, Float(s.position.z + s.normal.z * k * d))
        }
        func lifted(_ p: SIMD3<Float>, _ y: Float) -> SIMD3<Float> { SIMD3(p.x, y, p.z) }
        let pairs = zip(raised.dropLast(), raised.dropFirst()).filter { $0.1 == $0.0 + 1 }
        for (i, j) in pairs {
            let (hi, hj) = (Float(samples[i].height), Float(samples[j].height))
            let centre = SIMD3(Float(samples[i].position.x), (hi + hj) / 4, Float(samples[i].position.z))
            for side in [TrackSide.left, .right] {
                let (a, b) = (edge(i, side, 0), edge(j, side, 0))
                let (a2, b2) = (edge(i, side, Bridge.thickness), edge(j, side, Bridge.thickness))
                // Over the access road only the deck's girders; elsewhere the wall down to the ground.
                let bottom: (Float, Float) = over(i) || over(j) ? (hi - Bridge.deck, hj - Bridge.deck) : (0, 0)
                parts[.standConcrete].face(
                    [lifted(a2, bottom.0), lifted(b2, bottom.1), lifted(b2, hj), lifted(a2, hi)], inside: centre, uv: [])
                // Its coping, from behind the barrier to the wall's outer face.
                parts[.standConcrete].face(
                    [lifted(a, hi), lifted(b, hj), lifted(b2, hj), lifted(a2, hi)],
                    inside: lifted(centre, (hi + hj) / 2 - 1), uv: [])
                if over(i) || over(j) {
                    parts[.standConcrete].face(
                        [lifted(a2, bottom.0), lifted(b2, bottom.1), lifted(b, bottom.1), lifted(a, bottom.0)],
                        inside: lifted(centre, (hi + hj) / 2), uv: [])
                }
            }
            if over(i) || over(j) {
                // The deck's underside, wall to wall.
                let (l0, l1) = (edge(i, .left, 0), edge(j, .left, 0))
                let (r0, r1) = (edge(i, .right, 0), edge(j, .right, 0))
                parts[.standConcrete].face(
                    [lifted(l0, hi - Bridge.deck), lifted(l1, hj - Bridge.deck), lifted(r1, hj - Bridge.deck),
                     lifted(r0, hi - Bridge.deck)],
                    inside: lifted(centre, (hi + hj) / 2 + 2), uv: [])
            }
            // An abutment where the opening starts and ends: wall to wall, the ground to the deck.
            if over(i) != over(j) {
                let k = over(i) ? j : i
                let h = Float(samples[k].height) - Bridge.deck
                let (l, r) = (edge(k, .left, Bridge.thickness), edge(k, .right, Bridge.thickness))
                let toward = over(i) ? i : j
                parts[.standConcrete].face(
                    [lifted(l, 0), lifted(r, 0), lifted(r, h), lifted(l, h)],
                    inside: SIMD3(
                        Float(2 * samples[k].position.x - samples[toward].position.x), h / 2,
                        Float(2 * samples[k].position.z - samples[toward].position.z)),
                    uv: [])
            }
        }

        // The access road, square across the track under the crest, as far as it is clear of the
        // other stretches; two lanes, a dashed line between them, solid lines at the edges.
        let across = top.normal
        let tangent = top.tangent
        var points: [Vec2] = []
        var t = -Bridge.reach
        while t <= Bridge.reach {
            let p = top.position + across * t
            let loc = locateOnTrack(track, p)
            let underCrest = abs(loc.distance - top.distance) < 40
            if underCrest || clearance(track, p) > Bridge.road { points.append(p) } else if t > 0 { break } else { points = [] }
            t += 2
        }
        guard let first = points.first, let last = points.last else { return }
        func strip(_ from: Double, _ to: Double, _ a: Vec2, _ b: Vec2) -> [Vec2] {
            [a + tangent * from, b + tangent * from, b + tangent * to, a + tangent * to]
        }
        parts[.pitLane].polygon(strip(-Bridge.road, Bridge.road, first, last), y: 0.04, tile: 8)
        for offset in [-Bridge.road + 0.4, Bridge.road - 0.4] {
            parts[.roadLine].polygon(strip(offset - Bridge.line, offset + Bridge.line, first, last), y: 0.05)
        }
        let length = (last - first).length
        var d = 0.0
        while d + Bridge.dash <= length {
            let a = first + across * d
            parts[.roadLine].polygon(strip(-Bridge.line, Bridge.line, a, a + across * Bridge.dash), y: 0.05)
            d += 2 * Bridge.dash
        }
    }
}
