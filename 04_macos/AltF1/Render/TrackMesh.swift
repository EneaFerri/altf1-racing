import AltF1Core
import RealityKit

/// Triangles collected for one mesh: positions, normals and texture coordinates. Plain data, built
/// on any thread; only `entity` (the GPU upload) runs on the main actor.
nonisolated struct MeshBuilder: Sendable {
    var positions: [SIMD3<Float>] = []
    var normals: [SIMD3<Float>] = []
    var uvs: [SIMD2<Float>] = []
    var indices: [UInt32] = []

    var isEmpty: Bool { indices.isEmpty }

    /// A quad a0–a1 (one end) to b0–b1 (the other), with a normal and uv per corner.
    mutating func quad(
        _ a0: SIMD3<Float>, _ a1: SIMD3<Float>, _ b0: SIMD3<Float>, _ b1: SIMD3<Float>,
        normals na: SIMD3<Float>, _ nb: SIMD3<Float>,
        uv ua0: SIMD2<Float>, _ ua1: SIMD2<Float>, _ ub0: SIMD2<Float>, _ ub1: SIMD2<Float>
    ) {
        quad(a0, a1, b0, b1, normals: na, na, nb, nb, uv: ua0, ua1, ub0, ub1)
    }

    /// The same with a normal of its own at each corner, in the points' order.
    mutating func quad(
        _ a0: SIMD3<Float>, _ a1: SIMD3<Float>, _ b0: SIMD3<Float>, _ b1: SIMD3<Float>,
        normals na: SIMD3<Float>, _ na1: SIMD3<Float>, _ nb: SIMD3<Float>, _ nb1: SIMD3<Float>,
        uv ua0: SIMD2<Float>, _ ua1: SIMD2<Float>, _ ub0: SIMD2<Float>, _ ub1: SIMD2<Float>
    ) {
        let base = UInt32(positions.count)
        positions += [a0, a1, b0, b1]
        normals += [na, na1, nb, nb1]
        uvs += [ua0, ua1, ub0, ub1]
        // Wound counter-clockwise round the given normal: RealityKit's front face, lit as given.
        if simd_dot(simd_cross(b0 - a0, a1 - a0), na) >= 0 {
            indices += [base, base + 2, base + 1, base + 1, base + 2, base + 3]
        } else {
            indices += [base, base + 1, base + 2, base + 1, base + 3, base + 2]
        }
    }

    /// The mesh; `tangents`: each point's own (a surface lit by a relief of its own needs them).
    @MainActor
    func mesh(name: String, tangents: ((SIMD3<Float>) -> SIMD3<Float>)? = nil) throws -> MeshResource? {
        guard !isEmpty else { return nil }
        var descriptor = MeshDescriptor(name: name)
        if let tangents {
            let along = positions.map(tangents)
            descriptor.tangents = MeshBuffer(along)
            descriptor.bitangents = MeshBuffer(zip(normals, along).map { simd_cross($0, $1) })
        }
        descriptor.positions = MeshBuffer(positions)
        descriptor.normals = MeshBuffer(normals)
        descriptor.textureCoordinates = MeshBuffer(uvs)
        descriptor.primitives = .triangles(indices)
        return try MeshResource.generate(from: [descriptor])
    }

    @MainActor
    func entity(_ material: some RealityKit.Material, name: String) throws -> ModelEntity? {
        guard let mesh = try mesh(name: name) else { return nil }
        let entity = ModelEntity(mesh: mesh, materials: [material])
        entity.name = name
        return entity
    }

    /// The same triangles in square tiles of the ground, `side` m wide: only those in view are drawn.
    func tiles(side: Float) -> [MeshBuilder] {
        var cells: [SIMD2<Int32>: [Int]] = [:]
        for t in stride(from: 0, to: indices.count, by: 3) {
            let p = positions[Int(indices[t])]
            cells[SIMD2(Int32((p.x / side).rounded(.down)), Int32((p.z / side).rounded(.down))), default: []].append(t)
        }
        var moved = [UInt32](repeating: .max, count: positions.count)
        return cells.values.map { triangles in
            var tile = MeshBuilder()
            var used: [Int] = []
            for t in triangles {
                for i in indices[t..<(t + 3)].map(Int.init) {
                    if moved[i] == .max {
                        moved[i] = UInt32(tile.positions.count)
                        used.append(i)
                        tile.positions.append(positions[i])
                        tile.normals.append(normals[i])
                        tile.uvs.append(uvs[i])
                    }
                    tile.indices.append(moved[i])
                }
            }
            for i in used { moved[i] = .max }
            return tile
        }
    }
}

/// The circuit's meshes, built from the same compiled `Track` the simulation uses, so what you see
/// is exactly what the physics feels (the web's `TrackView.ts`, in PBR).
enum TrackMesh {
    // Heights above the road, stacked so overlapping layers never flicker (the web's values).
    private static let yRunoff: Float = 0.005
    private static let yGravel: Float = 0.01
    private static let yAsphalt: Float = 0.02
    private static let yEdgeLine: Float = 0.025
    private static let yPaint: Float = 0.035

    /// Metres per texture repeat.
    private static let asphaltTile: Float = 8
    private static let grassTile: Float = 10
    private static let gravelTile: Float = 5
    /// A real run-off's last band runs this far under the wall (m).
    private static let underWall = 0.3
    /// How far inside its own band of the image a swooping mural's colour is taken (m of the image).
    private static let sweptInset = 0.5
    /// Painted white line just inside each asphalt edge (m).
    private static let edgeLineWidth: Float = 0.4

    /// A run-off painted in the circuit's colours: once across it, repeating every `repeat` m.
    struct RunoffPaint {
        let material: any RealityKit.Material
        /// Only within this many metres along the lap of a kerb; nil: all round.
        let atKerbs: Double?
        /// Its texture spans this much from the road's edge (m)…
        let across: Double
        /// …and goes on repeating out to the barrier (Miami's), or ends there.
        let toBarrier: Bool
        let `repeat`: Float
    }

    /// A stretch of run-off whose first paved band has its own paint (Jeddah's murals): `from`–`to`
    /// in shares of the lap.
    struct Mural {
        let side: TrackSide
        let from: Double
        let to: Double
        let material: any RealityKit.Material
        let across: Float
        let `repeat`: Float
        /// Its bands swoop (`CircuitProps.Mural.sweep`): the marks, and where each ends in the image (m).
        let swept: (marks: [[Double]], image: [Double])?
    }

    /// The kerbs along a stretch (main-loop progress, m): `blocks` colour blocks of `block` m each per
    /// repeat of `material`; on `side` only (nil: both), in place of any other's there.
    struct KerbPaint {
        let side: TrackSide?
        let from: Double
        let to: Double
        let blocks: Int
        let block: Float
        let material: any RealityKit.Material
    }

    /// The track as `scenery` dresses it: the road, its kerbs, run-off and barriers, everything painted
    /// on it.
    static func build(_ track: Track, _ scenery: CircuitSceneryResult) throws -> Entity {
        let m = scenery.materials
        let paint = scenery.paint
        let root = Entity()
        root.name = "track"
        var asphalt = MeshBuilder()
        var lines = MeshBuilder()
        var kerbs = scenery.kerbs.map { _ in MeshBuilder() }
        var gravel = MeshBuilder()
        var runoff = MeshBuilder()
        var paintedRunoff = MeshBuilder()
        var murals = scenery.murals.map { _ in MeshBuilder() }

        let pieces = scenery.fineRoad ? Int((2 * track.maxHalfWidth / finePiece).rounded(.up)) : nil
        ribbon(track, &asphalt, y: yAsphalt, tile: asphaltTile, across: asphaltTile, pieces: pieces) { s in (-s.halfWidth, s.halfWidth) }
        for side in [TrackSide.left, .right] {
            let k: Double = side == .right ? 1 : -1
            ribbon(track, &lines, y: yEdgeLine, tile: 1) { s in
                (k * (s.halfWidth - Double(edgeLineWidth)), k * s.halfWidth)
            }
            let paints = track.samples.map { s in
                scenery.kerbs.lastIndex { ($0.side ?? side) == side && s.distance >= $0.from && s.distance < $0.to }
            }
            for (i, kerb) in scenery.kerbs.enumerated() { raisedKerb(track, side, &kerbs[i], kerb) { paints[$0] == i } }
            if let bands = track.sides[side].bands {
                realRunoff(track, side, bands, paint, scenery.murals, &asphalt, &gravel, &runoff, &paintedRunoff, &murals)
            }
        }
        var ground: [Entity?] = [
            try asphalt.entity(m.asphalt, name: "asphalt"), try lines.entity(m.line, name: "lines"),
            try gravel.entity(m.gravel, name: "gravel"), try runoff.entity(scenery.runoff, name: "runoff"),
            try shoulders(track).entity(m.verge, name: "verge"),
        ]
        if let paint { ground.append(try paintedRunoff.entity(paint.material, name: "paintedRunoff")) }
        for (builder, mural) in zip(murals, scenery.murals) { ground.append(try builder.entity(mural.material, name: "mural")) }
        for (builder, kerb) in zip(kerbs, scenery.kerbs) { ground.append(try builder.entity(kerb.material, name: "kerbs")) }
        for (route, road) in track.routes.enumerated() {
            ground += try routeRoad(track, road, route, m, lined: scenery.laneLines)
        }
        if let lane = track.routes.first(where: \.pit) {
            ground += try pitMarkings(track, lane, m)
        }
        ground += [try startLine(track, m), try gridBoxes(track, m)]
        for part in ground.compactMap({ $0 }) {
            // Flat ground shades nothing but itself, in bands: with a shadow this close to what casts it.
            part.components.set(DynamicLightShadowComponent(castsShadow: false))
            root.addChild(part)
        }
        for entity in try barriers(track, m, scenery.wallStyles) { root.addChild(entity) }
        return root
    }

    /// Strip along the track within `band` (signed offsets, + = right), `y` above the road; V along
    /// the track (`tile` m per repeat), U across 0..1 or in metres / `across`; in `pieces` across.
    private static func ribbon(
        _ track: Track, _ builder: inout MeshBuilder, y: Float, tile: Float, across: Float? = nil, pieces: Int? = nil,
        include: (Int) -> Bool = { _ in true }, _ band: (TrackSample) -> (Double, Double)
    ) {
        ribbonAt(track, &builder, y: y, tile: tile, across: across, pieces: pieces, include: include) { s, _, _ in band(s) }
    }

    /// Painted stretches closer than this are one (samples).
    nonisolated private static let paintGap = 8

    /// Whether the run-off at sample `i` of `side` is painted: everywhere without `reach`, else
    /// within `reach` m along the lap of one of that side's kerbs (the web's `paintedByKerbs`).
    nonisolated static func paintedByKerbs(_ track: Track, _ side: TrackSide, _ reach: Double?) -> (Int) -> Bool {
        guard let reach else { return { _ in true } }
        let kerb = track.sides[side].kerb
        let n = kerb.count
        let span = Int((reach / track.length * Double(n)).rounded())
        // Two painted stretches a car's length or two apart are one: painted from both sides.
        let near = span + paintGap
        let last = (0..<n).map { i in (0...near).first { d in kerb[(i - d + n) % n] != .none } }
        let next = (0..<n).map { i in (0...near).first { d in kerb[(i + d) % n] != .none } }
        return { i in
            let (behind, ahead) = (last[i] ?? .max / 2, next[i] ?? .max / 2)
            return min(behind, ahead) <= span || behind + ahead <= 2 * span + paintGap
        }
    }

    /// A banked road's strips across: its tilt grows across it (Zandvoort's).
    private static let bankedColumns = 10
    /// A fine road's strips across are this wide at most (m): the kerbs keep over it round tight bends
    /// on a ramp (Città Studi).
    private static let finePiece = 0.3

    /// The real run-off on `side` (`TrackSideInfo.bands`): grass, gravel and asphalt just where the
    /// physics has them, and the circuit's paint by the kerbs and murals only where the run-off is paved.
    private static func realRunoff(
        _ track: Track, _ side: TrackSide, _ bands: [[RunoffBand]], _ paint: RunoffPaint?, _ murals: [Mural],
        _ asphalt: inout MeshBuilder, _ gravel: inout MeshBuilder, _ grass: inout MeshBuilder, _ painted: inout MeshBuilder,
        _ drawn: inout [MeshBuilder]
    ) {
        let k: Double = side == .right ? 1 : -1
        let byKerb = paintedByKerbs(track, side, paint?.atKerbs)
        /// The first paved band beside each segment, a mural's.
        let paved = bands.map { list in list.firstIndex { $0.kind == .asphalt } }
        /// The mural beside each segment.
        let muralAt = bands.indices.map { i -> Int? in
            let share = track.samples[i].distance / track.length
            guard paved[i] != nil else { return nil }
            return murals.firstIndex { $0.side == side && share >= $0.from && share < $0.to }
        }
        func isPainted(_ i: Int) -> Bool { paint != nil && muralAt[i] == nil && byKerb(i) && bands[i][0].kind == .asphalt }
        func paintReach(_ to: Double) -> Double { paint.map { $0.toBarrier ? to : min($0.across, to) } ?? 0 }
        for band in 0..<(bands.map(\.count).max() ?? 0) {
            func strip(_ kind: RunoffKind, _ builder: inout MeshBuilder, y: Float, tile: Float) {
                ribbonAt(
                    track, &builder, y: y, tile: tile, across: tile,
                    include: { band < bands[$0].count && bands[$0][band].kind == kind }
                ) { s, i, segment in
                    let (from, to) = runoffBandSpan(track, side, segment, band: band, at: i)
                    let beyond = band == bands[segment].count - 1 ? underWall : 0
                    let mural = muralAt[segment] != nil && paved[segment] == band
                    let start = mural ? to : band == 0 && isPainted(segment) ? paintReach(to) : from
                    return (k * (s.halfWidth + start), k * (s.halfWidth + to + beyond))
                }
            }
            strip(.asphalt, &asphalt, y: yGravel, tile: asphaltTile)
            strip(.gravel, &gravel, y: yGravel, tile: gravelTile)
            strip(.grass, &grass, y: yRunoff, tile: grassTile)
        }
        for (m, mural) in murals.enumerated() where mural.side == side {
            func across(_ s: TrackSample, _ i: Int, _ segment: Int) -> (Double, Double) {
                let (from, to) = runoffBandSpan(track, side, segment, band: paved[segment] ?? 0, at: i)
                return (k * (s.halfWidth + from), k * (s.halfWidth + to))
            }
            let include = { (i: Int) in muralAt[i] == m }
            guard let swept = mural.swept else {
                ribbonAt(track, &drawn[m], y: yGravel, tile: mural.repeat, across: mural.across, fromEdge: true, include: include, across)
                continue
            }
            cutRibbon(track, &drawn[m], y: yGravel, tile: mural.repeat, include: include) { s, i, segment in
                let (from, to) = across(s, i, segment)
                // The last segment ends on the line: the lap's end, not its start.
                let share = i < segment ? 1 : s.distance / track.length
                let edges = CircuitProps.Mural.edges(swept.marks, at: share).map { min($0, abs(to - from)) }
                // Each band's own two lines, so that its colour never runs into the next one's.
                return (0..<swept.image.count).flatMap { band -> [(offset: Double, u: Float)] in
                    let (start, own) = band == 0 ? (0.0, 0.0) : (swept.image[band - 1], edges[band - 1])
                    return [
                        (from + k * own, Float(start + sweptInset) / mural.across),
                        (from + k * edges[band], Float(swept.image[band] - sweptInset) / mural.across),
                    ]
                }
            }
        }
        guard let paint else { return }
        ribbonAt(track, &painted, y: yGravel, tile: paint.repeat, across: Float(paint.across), fromEdge: true, include: isPainted) { s, i, segment in
            let to = runoffBandSpan(track, side, segment, band: 0, at: i).to
            return (k * s.halfWidth, k * (s.halfWidth + paintReach(to)))
        }
    }

    /// `ribbon` with a band that may vary per sample (its index too, and the segment's first one's: a
    /// run-off); `across` counts from the road's edge with `fromEdge`.
    private static func ribbonAt(
        _ track: Track, _ builder: inout MeshBuilder, y: Float, tile: Float, across: Float? = nil, fromEdge: Bool = false,
        pieces: Int? = nil, height: (TrackSample, Double) -> Double = surfaceHeight, include: (Int) -> Bool = { _ in true },
        _ band: (TrackSample, Int, _ segment: Int) -> (Double, Double)
    ) {
        let samples = track.samples
        cutRibbon(track, &builder, y: y, tile: tile, height: height, include: include) { s, i, segment in
            let (from, to) = band(s, i, segment)
            let flat = samples[segment].bank == 0 && samples[(segment + 1) % samples.count].bank == 0
            let columns = pieces ?? (flat ? 1 : bankedColumns)
            return (0...columns).map { column in
                let f = Float(column) / Float(columns)
                let offset = from + (to - from) * Double(f)
                return (offset, across.map { Float(fromEdge ? abs(offset) - s.halfWidth : offset) / $0 } ?? f)
            }
        }
    }

    /// `ribbonAt` along the lines `cuts` draws across it (signed offsets and their U, from one side to
    /// the other, as many at every sample of a segment): bands of a width that changes along the lap.
    private static func cutRibbon(
        _ track: Track, _ builder: inout MeshBuilder, y: Float, tile: Float,
        height: (TrackSample, Double) -> Double = surfaceHeight, include: (Int) -> Bool,
        _ cuts: (TrackSample, Int, _ segment: Int) -> [(offset: Double, u: Float)]
    ) {
        let samples = track.samples
        let n = samples.count
        for i in 0..<n where include(i) {
            let a = samples[i]
            let b = samples[(i + 1) % n]
            let vA = Float(a.distance) / tile
            let vB = Float(i + 1 == n ? track.length : b.distance) / tile
            let (here, ahead) = (cuts(a, i, i), cuts(b, (i + 1) % n, i))
            func corner(_ s: TrackSample, _ offset: Double) -> SIMD3<Float> {
                SIMD3(
                    Float(s.position.x + s.normal.x * offset), y + Float(height(s, offset)),
                    Float(s.position.z + s.normal.z * offset))
            }
            for j in here.indices.dropLast() {
                let (p0, p1, q0, q1) = (here[j], here[j + 1], ahead[j], ahead[j + 1])
                builder.quad(
                    corner(a, p0.offset), corner(a, p1.offset), corner(b, q0.offset), corner(b, q1.offset),
                    normals: surfaceNormal(a, p0.offset), surfaceNormal(a, p1.offset), surfaceNormal(b, q0.offset), surfaceNormal(b, q1.offset),
                    uv: SIMD2(p0.u, vA), SIMD2(p1.u, vA), SIMD2(q0.u, vB), SIMD2(q1.u, vB))
            }
        }
    }

    /// A route's own road (a branch, the pit lane) where it leaves the main loop: asphalt and edge
    /// lines, a hair lower so the main road wins where they overlap. The pit lane is drawn only
    /// beside the track, its lines where its own edges are off it: on its asphalt it is the track.
    /// `lined`: a pit lane's edges painted white here; else its lines are the circuit's props.
    private static func routeRoad(_ track: Track, _ road: Track, _ route: Int, _ m: RaceMaterials, lined: Bool) throws -> [ModelEntity] {
        guard let branch = road.branch else { return [] }
        let n = road.samples.count
        let onBranch = road.samples.map { $0.distance >= branch.from && $0.distance <= branch.to }
        let shown = (0..<n).map { i -> (from: Double, to: Double) in
            let s = road.samples[i]
            if !onBranch[i] && !onBranch[(i + n - 1) % n] { return (0, 0) }
            return road.pit ? laneBesideTrack(track, road, s) : (-s.halfWidth, s.halfWidth)
        }
        func height(_ s: TrackSample, _ lateral: Double) -> Double {
            road.pit ? laneSurfaceHeight(track, s, lateral) : surfaceHeight(s, lateral)
        }
        func include(_ i: Int) -> Bool {
            let (a, b) = (shown[i], shown[(i + 1) % n])
            return onBranch[i] && (a.to > a.from || b.to > b.from)
        }
        let line = 0.3
        var asphalt = MeshBuilder()
        var lines = MeshBuilder()
        ribbonAt(
            road, &asphalt, y: yAsphalt - 0.002, tile: asphaltTile, across: asphaltTile, height: height, include: include
        ) { _, i, _ in shown[i] }
        for k: Double in [-1, 1] where lined || !road.pit {
            /// Whether the road's own edge is off the track at sample `i`.
            func edgeOut(_ i: Int) -> Bool {
                let (from, to) = shown[i]
                return to - from > line && (k > 0 ? to : -from) >= road.samples[i].halfWidth
            }
            ribbonAt(
                road, &lines, y: yEdgeLine - 0.002, tile: 1, height: height,
                include: { onBranch[$0] && edgeOut($0) && edgeOut(($0 + 1) % n) }
            ) { s, _, _ in (k * (s.halfWidth - line), k * s.halfWidth) }
        }
        let surface = road.pit ? m.laneAsphalt : m.asphalt
        return [try asphalt.entity(surface, name: "route\(route)"), try lines.entity(m.line, name: "routeLines\(route)")]
            .compactMap { $0 }
    }

    /// A pit box's size (m): length, width and its painted frame.
    private static let pitBox = (length: 6.5, width: 3.2, line: 0.25)

    /// A rectangle painted flat on the road, `from`…`to` ahead and `left`…`right` beside the spot.
    private static func paint(
        _ builder: inout MeshBuilder, _ track: Track, _ position: Vec2, _ heading: Double,
        _ from: Double, _ to: Double, _ left: Double, _ right: Double
    ) {
        let up = SIMD3<Float>(0, 1, 0)
        func at(_ ahead: Double, _ side: Double) -> SIMD3<Float> {
            let p = Vec2.toWorld(position, heading, ahead: ahead, side: side)
            return SIMD3(Float(p.x), roadHeight(track, p) + yPaint, Float(p.z))
        }
        builder.quad(at(from, left), at(from, right), at(to, left), at(to, right), normals: up, up,
                     uv: .zero, .zero, .zero, .zero)
    }

    /// The pit lane's markings: a white frame for each box and the two limit lines across the lane.
    /// The player's own box is painted apart (`ownBoxMark`): online it can change during a race.
    private static func pitMarkings(_ track: Track, _ lane: Track, _ m: RaceMaterials) throws -> [ModelEntity] {
        guard let rules = lane.pitRules else { return [] }
        var white = MeshBuilder()
        let (l, w, line) = (pitBox.length / 2, pitBox.width / 2, pitBox.line)
        for box in rules.boxes.indices {
            let spot = boxSpot(lane, box, .baseline)
            paint(&white, track, spot.position, spot.heading, -l, l, -w, -w + line)
            paint(&white, track, spot.position, spot.heading, -l, l, w - line, w)
            paint(&white, track, spot.position, spot.heading, l - line, l, -w, w)
            paint(&white, track, spot.position, spot.heading, -l, -l + line, -w, w)
        }
        for at in [rules.limitFrom, rules.limitTo] {
            let s = lane.samples.first { $0.distance >= at } ?? lane.samples[0]
            paint(&white, track, s.position, s.tangent.heading, -0.3, 0.3, -s.halfWidth, s.halfWidth)
        }
        return [try white.entity(m.line, name: "pitBoxes")].compactMap { $0 }
    }

    /// The player's pit box `box` filled in yellow inside its frame (the web's `createOwnBoxMark`);
    /// nil without a pit lane. `boxSpot` wraps a box past the last one, like the sim's stop.
    static func ownBoxMark(_ track: Track, box: Int) throws -> ModelEntity? {
        guard let lane = track.routes.first(where: \.pit), lane.pitRules != nil else { return nil }
        let spot = boxSpot(lane, box, .baseline)
        let (l, w) = (pitBox.length / 2 - pitBox.line, pitBox.width / 2 - pitBox.line)
        var yellow = MeshBuilder()
        paint(&yellow, track, spot.position, spot.heading, -l, l, -w, w)
        var gold = PhysicallyBasedMaterial()
        gold.baseColor = .init(tint: .init(red: 0.96, green: 0.77, blue: 0.09, alpha: 1))
        gold.roughness = 0.5
        gold.faceCulling = .none
        return try yellow.entity(gold, name: "ownBox")
    }

    /// The road's normal at a sample, `lateral` m right of its middle: up, tilted by its grade and its
    /// banking (across × along).
    private static func surfaceNormal(_ s: TrackSample, _ lateral: Double = 0) -> SIMD3<Float> {
        let across = SIMD3<Float>(Float(s.normal.x), Float(bankSlope(s, lateral)), Float(s.normal.z))
        let along = SIMD3<Float>(Float(s.tangent.x), Float(s.grade), Float(s.tangent.z))
        return simd_normalize(simd_cross(across, along))
    }

    /// The barriers (`Barriers`), each part in stretches of the lap.
    private static func barriers(_ track: Track, _ m: RaceMaterials, _ styles: [WallStyle]) throws -> [ModelEntity] {
        try Barriers(track, styles).meshes.flatMap { part, stretches in
            let material: any RealityKit.Material =
                switch part {
                case .steel: m.steel
                case .whiteSteel: m.whiteSteel
                case .post: m.post
                case .concrete: m.concrete
                case .belt: m.belt
                case .tyres: m.rubber
                case .wire: m.wire
                case .board: m.board
                }
            return try stretches.values.compactMap { mesh in
                let entity = try mesh.entity(material, name: "\(part)")
                // Nor do wires and the tyres' tops: their belt does.
                if part == .wire || part == .tyres { entity?.components.set(DynamicLightShadowComponent(castsShadow: false)) }
                return entity
            }
        }
    }

    /// A kerb's section across, from the road out: how far (0…1), how high above the road (m).
    private static let kerbSection: [SIMD2<Float>] = [SIMD2(0, 0.006), SIMD2(0.1, 0.018), SIMD2(0.55, 0.036), SIMD2(0.9, 0.046), SIMD2(1, 0)]

    /// The low kerbs of `side` as they are cast: rising gently away from the road, dropping at the back.
    private static func raisedKerb(
        _ track: Track, _ side: TrackSide, _ builder: inout MeshBuilder, _ paint: KerbPaint, _ painted: (Int) -> Bool
    ) {
        let k: Double = side == .right ? 1 : -1
        let tile = paint.block * Float(paint.blocks)
        let kerb = track.sides[side].kerb
        let n = track.samples.count
        for i in 0..<n where kerb[i] == .low && painted(i) {
            let (a, b) = (track.samples[i], track.samples[(i + 1) % n])
            // Down to the road at either end.
            let (hA, hB): (Float, Float) = (kerb[(i + n - 1) % n] == .low ? 1 : 0.2, kerb[(i + 1) % n] == .low ? 1 : 0.2)
            let vA = Float(a.distance) / tile
            let vB = Float(i + 1 == n ? track.length : b.distance) / tile
            func corner(_ s: TrackSample, _ p: SIMD2<Float>, _ h: Float) -> SIMD3<Float> {
                let out = k * (s.halfWidth - track.kerbInset + (track.kerbInset + track.kerbOutset) * Double(p.x))
                return SIMD3(
                    Float(s.position.x + s.normal.x * out), yAsphalt + p.y * h + Float(surfaceHeight(s, out)),
                    Float(s.position.z + s.normal.z * out))
            }
            let width = Float(track.kerbInset + track.kerbOutset)
            for j in 1..<kerbSection.count {
                let (p, q) = (kerbSection[j - 1], kerbSection[j])
                let tilt = SIMD2(p.y - q.y, (q.x - p.x) * width)
                func normal(_ s: TrackSample) -> SIMD3<Float> {
                    let out = SIMD3(Float(s.normal.x * k), 0, Float(s.normal.z * k))
                    return simd_normalize(out * tilt.x + surfaceNormal(s, k * s.halfWidth) * tilt.y)
                }
                builder.quad(
                    corner(a, p, hA), corner(a, q, hA), corner(b, p, hB), corner(b, q, hB), normals: normal(a), normal(b),
                    uv: SIMD2(p.x, vA), SIMD2(q.x, vA), SIMD2(p.x, vB), SIMD2(q.x, vB))
            }
        }
    }

    /// The road's shoulders where grass or sand begins: a strip of dust and torn turf.
    private static func shoulders(_ track: Track) -> MeshBuilder {
        var builder = MeshBuilder()
        for side in [TrackSide.left, .right] {
            let k: Double = side == .right ? 1 : -1
            let kerb = track.sides[side].kerb
            guard let bands = track.sides[side].bands else { continue }
            ribbonAt(
                track, &builder, y: yGravel + 0.004, tile: asphaltTile,
                include: { bands[$0][0].kind == .grass && kerb[$0] == .none }
            ) { s, i, segment in
                let grass = runoffBandSpan(track, side, segment, band: 0, at: i).to
                return (k * s.halfWidth, k * (s.halfWidth + min(2.6, grass)))
            }
        }
        return builder
    }

    /// Chequered strip across the track on the start line.
    private static func startLine(_ track: Track, _ m: RaceMaterials) throws -> ModelEntity? {
        let s = track.samples[0]
        let depth = 1.0
        var builder = MeshBuilder()
        let y = yPaint + Float(s.height) + Float(abs(s.grade) * depth / 2)
        func at(_ ahead: Double, _ side: Double) -> SIMD3<Float> {
            let p = s.position + s.tangent * ahead + s.normal * side
            return SIMD3(Float(p.x), y, Float(p.z))
        }
        let hw = s.halfWidth
        let uMax = Float(hw * 2) / 8
        builder.quad(
            at(-depth / 2, -hw), at(-depth / 2, hw), at(depth / 2, -hw), at(depth / 2, hw),
            normals: surfaceNormal(s), surfaceNormal(s),
            uv: SIMD2(0, 0), SIMD2(uMax, 0), SIMD2(0, 1), SIMD2(uMax, 1))
        return try builder.entity(m.checker, name: "startLine")
    }

    /// The starting grid: an F1-style box at every slot, open at the back (the web's values).
    private static func gridBoxes(_ track: Track, _ m: RaceMaterials) throws -> ModelEntity? {
        var builder = MeshBuilder()
        let front = 3.3
        let half = 1.6
        let tick = 2.0
        let line = 0.3
        for slot in 0..<gridSlots {
            let pose = gridSlot(track, slot)
            let heading = pose.direction.heading
            func paint(_ from: Double, _ to: Double, _ left: Double, _ right: Double) {
                func at(_ ahead: Double, _ side: Double) -> SIMD3<Float> {
                    let p = Vec2.toWorld(pose.position, heading, ahead: ahead, side: side)
                    return SIMD3(Float(p.x), roadHeight(track, p) + yPaint, Float(p.z))
                }
                let up = SIMD3<Float>(0, 1, 0)
                builder.quad(at(from, left), at(from, right), at(to, left), at(to, right), normals: up, up,
                             uv: .zero, .zero, .zero, .zero)
            }
            paint(front - line, front, -half, half)
            paint(front - tick, front, -half, -half + line)
            paint(front - tick, front, half - line, half)
        }
        return try builder.entity(m.line, name: "grid")
    }

    /// The road's height under `p` (0 on a flat track, which is never located).
    static func roadHeight(_ track: Track, _ p: Vec2) -> Float {
        track.elevated ? Float(locateOnTrack(track, p).height) : 0
    }
}
