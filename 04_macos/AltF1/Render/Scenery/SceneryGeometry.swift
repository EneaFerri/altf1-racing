import AltF1Core
import Foundation
import simd

/// The scenery's meshes before they reach the GPU: one `MeshBuilder` per material (few draw
/// calls), and the style of every wall. Pure data, built off the main thread.
nonisolated struct SceneryParts: Sendable {
    enum Part: Hashable, Sendable {
        case groundLow, groundHigh
        case facade(Int), glass, roofTiles, roofFlat
        case belleEpoque, copper, chapel
        case sea, piers, pool
        case hullWhite, hullNavy, superstructure, cabinGlass
        /// The trees (`Trees.swift`): leaf and needle cards, their cores, bark.
        case leaves, leafCore, needles, needleCore, barkPlane, barkPine, palmLeaf, palmDry, palmBark
        /// The woods' conifers (`Trees.addConifer`): whole trees on crossed cards.
        case conifers
        case standCrowd, standConcrete, standRoof, pitConcrete, pitGarage, pitLane
        case tunnelInside, tunnelOutside, tunnelLights
        case hills
        /// São Paulo: the park's lakes, the city's skyline far off (two hazy tones).
        case lake, skylineNear, skylineFar, roofSlab
        /// A night race: walls with lit windows (three tones, the towers), dark roofs.
        case nightWall(Int), nightTower, roofNight
        case floodPole, floodLamp
        /// Singapore's landmarks: the Flyer, Marina Bay Sands' SkyPark, the Esplanade's durians.
        case flyerSteel, flyerRim, flyerCapsule, skyParkDeck, skyParkEdge, durian
        /// Baku's: the old town's limestone (the Maiden Tower, the walls), the Flame Towers' glass,
        /// the Carpet Museum's carpet and its wound ends.
        case limestone, flameGlass, carpet, carpetEnd
        /// Baku's pit boxes (`PitScenery`): each team's crew (overalls, helmets; the last kit neutral),
        /// gloves, boots and tyres, the gantries' steel, their lights, the garages' band.
        case crewSuit(Int), crewHelmet(Int), pitBlack, pitSteel, pitLight, pitBand
        /// A pit building's (`CircuitLook.PitBuilding`): its cladding and slabs, its glazed floors.
        case pitCladding, pitGlass
        /// Mexico City's (`MexicoScenery`): the stadiums' crowds (the Foro Sol's, the ballpark's),
        /// fascias with boards, outer facades, steel (masts, trusses, scaffolding), floodlights,
        /// screens, the ballpark's white roof, the GP's canopy and podium, mown turf, roof water
        /// tanks, the volcanoes, their snow and the valley's ridges (four hazy tones).
        case bowlCrowd(Int), fascia, stadiumFacade, lightMast, lightBank, ledFrame, ledScreen, canopy, podium, podiumTop
        case outfield, waterTank, volcanoRock, volcanoSnow, ridge(Int)
        /// The Foro Sol after the owner's photo: the green bands (between the tiers, the roof's edge),
        /// the main stand's roof (steel on top, rust-brown under), the run-off painted green and
        /// blue, the hospitality's white parasols.
        case fasciaGreen, roofSteel, roofUnder, paintGreen, paintBlue, parasol
        /// More trees: ash, eucalyptus, cypress, fan palm.
        case ashLeaves, ashCore, barkAsh, eucalyptusLeaves, eucalyptusCore, barkEucalyptus
        case cypresses, eldarPines, fanLeaf, palmSkirt, barkFanPalm
        /// Jeddah's (`JeddahScenery`), on the horizon: the Jeddah Tower's glass and its floodlit
        /// unfinished top, the cranes, aviation and work lights; King Fahd's Fountain's jet and spray.
        case towerGlass, towerTop, craneSteel, aviationLight, workLight, fountainJet, fountainSpray
        /// Silverstone's Wing (`SilverstoneScenery`): its glass floors, cladding, the roof's top and
        /// soffit, the red trusses and edge, the media tower's chequered panels.
        case wingGlass, wingCladding, wingRoof, wingSoffit, wingRed, wingTower
        /// Miami's Hard Rock Stadium (`MiamiScenery`): its pale outer wall, aqua seats, turf, the
        /// white canopy, its masts and their cables.
        case hardRockWall, hardRockSeats, hardRockField, hardRockCanopy, hardRockMast, hardRockCable
        /// Miami's bridge at the chicane: the access road's white lines under it; its royal palms'
        /// pale trunks and green crownshafts.
        case roadLine, royalTrunk, crownshaft
        /// Miami's marina: its sandy floor, the yacht club's walls and blue roof, the marquees'
        /// dark and white canvas.
        case marinaSand, clubWall, clubRoof, tentDark, tentWhite
        /// The trackside (`Trackside.swift`): the distance boards, a light panel's
        /// dark lamps, the marshals' canopies and extinguishers.
        case brakeBoard, lightPanel, marshalWhite, extinguisher
        /// A finish of the circuit's own props (`CircuitProps`); `far`: on the horizon.
        case prop(String, far: Bool)
        /// A sheet of the circuit's painted boards (`SignSheets`: Piacenza's shop signs).
        case sign(Int)
        /// Las Vegas' (`LasVegasScenery.swift`): the Sphere's LEDs, the Eiffel Tower's gilded steel and lit
        /// platforms, the Strat's concrete, the hotels' neon.
        case ledSphere, goldSteel, goldLight, stratConcrete, neon(Int)
        /// The weathered concrete of Monza's old oval (`MonzaScenery.swift`).
        case oldConcrete
        /// An exhibition hall's or a works' cladding (a big low building of a circuit with its props).
        case hallWall
    }

    var meshes: [Part: MeshBuilder] = [:]
    /// The stands' rows of seats, for the crowd.
    var seats: [SeatRow] = []
    /// The style of each of `track.walls`.
    var wallStyles: [WallStyle] = []

    /// `part`'s mesh, changed in place: a wood adds its leaves without copying those already there.
    subscript(part: Part) -> MeshBuilder {
        get { meshes[part] ?? MeshBuilder() }
        _modify { yield &meshes[part, default: MeshBuilder()] }
    }

    /// `part`'s mesh changed in place (no copy of what it already holds).
    mutating func edit(_ part: Part, _ change: (inout MeshBuilder) -> Void) { change(&meshes[part, default: MeshBuilder()]) }

    /// What `build` adds, drawn on flat ground at 0, stood on the ground: every point raised by
    /// `height` under it.
    mutating func raised(by height: (Vec2) -> Double, _ build: (inout SceneryParts) -> Void) {
        var flat = SceneryParts()
        build(&flat)
        func up(_ p: SIMD3<Float>) -> SIMD3<Float> { SIMD3(p.x, p.y + Float(height(Vec2(Double(p.x), Double(p.z)))), p.z) }
        for (part, mesh) in flat.meshes {
            var mesh = mesh
            mesh.positions = mesh.positions.map(up)
            self[part].append(mesh)
        }
        seats += flat.seats.map { SeatRow(front: $0.front.map(up), back: $0.back.map(up), finish: $0.finish) }
    }
}

/// Builds a real circuit's surroundings (the web's `realCircuitTheme.ts` and `scenery/*`): on the
/// real land when it has one, every building on its footprint, the sea, piers, pools, yachts,
/// palms, trees in the woods, grandstands, pit buildings, the tunnel, the landmarks.
nonisolated enum SceneryGeometry {
    /// Riviera facades: (wall, shutter), the web's six.
    static let facades: [(UInt32, UInt32)] = [
        (0xEFE2C4, 0x5E7D4F), (0xE2AD6A, 0x7A4B2C), (0xEAA98F, 0x5E7D4F),
        (0xF0D98E, 0x8A8F93), (0xF3F0E8, 0x4D6F8A), (0xD98F6A, 0xEFE2C4),
    ]
    /// Buildings taller than this get the glass facade (m); those over 20 m a flat roof.
    private static let tower = 45.0
    /// A building on a slope rises at least this much above its uphill side (m).
    private static let uphillFloor = 3.2
    /// The sea's surface (m).
    static let seaLevel: Float = 0.15

    struct Result: Sendable {
        var parts: SceneryParts
        var ground: Ground.Grid
    }

    /// `pitLane`: the circuit built with its drivable pit lane, the town cleared off it, its boxes with
    /// their garages, gantries and crews (`PitScenery`). `props`: its own props, everything plain
    /// giving way where they stand.
    static func build(
        _ track: Track, _ scenery: CircuitScenery, _ land: LandGrid, _ look: CircuitLook, pitLane: Track, props: CircuitProps?
    ) -> Result {
        var parts = SceneryParts()
        var scenery = scenery
        let covers = props?.covers ?? []
        if !covers.isEmpty { clear(&scenery, track, of: covers) }
        let sea = scenery.sea ?? []
        let lakes = scenery.surroundings?.lakes ?? []
        // The ground: the real land, its lakes sunk into it; level under a bridge and over a tunnel.
        let level = look.bridge ?? scenery.dip.map { $0.from...$0.to }
        let onGround = level.map { Ground.under(bridge: $0, of: track) } ?? track
        let laneOnGround = look.bridge.map { Ground.under(bridge: $0, of: pitLane) } ?? pitLane
        let streets = Ground.onLand(onGround, land, sea: look.inlandWater ? [] : sea)
        let dry = scenery.dip.map { Ground.withCourts(streets, track, $0) } ?? streets
        let lakeLevels = lakes.map { Ground.lakeLevel(dry, $0) }
        let waters = lakes + (look.inlandWater ? sea : [])
        // Settled under the pit lane in every mode: it is drawn at its heights.
        let moated = Ground.withMoats(waters.isEmpty ? dry : Ground.withLakes(dry, waters), scenery.moats ?? [])
        // The ramps down to a tunnel run between buildings half a metre from the road.
        let grid = Ground.grid(laneOnGround, height: moated, routes: true, cell: scenery.dip == nil ? 8 : 4)
        let ground: (Vec2) -> Double = { grid.height($0) ?? 0 }
        // The town's water: the sea at 0, or inland, each piece at its own level.
        var waterLevel: (Vec2) -> Double = { _ in 0 }
        if look.inlandWater, !sea.isEmpty {
            let levels = sea.map { Ground.lakeLevel(dry, $0) }
            waterLevel = { p in
                levels[sea.firstIndex { insidePolygon(p, $0) } ?? sea.indices.min { Ground.distance(p, to: sea[$0]) < Ground.distance(p, to: sea[$1]) }!]
            }
        }
        addGround(&parts, grid, look)
        if let lawns = scenery.lawns { addLawns(&parts, grid, lawns) }

        parts.wallStyles = wallStyles(track, scenery, look.barrier, props?.pitLane)
        var keepClear: [Circle] = []
        addStands(&parts, track, scenery, look, ground, &keepClear)
        let lane = PitScenery.clearance(pitLane)
        if look.pitBuilding != nil {
            // The boxes' own garages stand along the lane: OSM's pit buildings there give way.
            scenery.pitBuildings.removeAll { PitScenery.blocks(footprintBox(track, $0).corners, lane) }
        }
        addPit(&parts, track, scenery, look, ground, &keepClear, lane: pitLane.routes.first(where: \.pit), ownLane: props?.pitLane != nil)
        if let stadiums = scenery.stadiums {
            if case .miami = look.landmarks {
                for outline in stadiums {
                    let level = outline.map(ground).min()!
                    parts.raised(by: { _ in level }) { addHardRockStadium(&$0, open(outline)) }
                }
            } else {
                parts.raised(by: ground) { addStadiums(&$0, track, stadiums, grid, &keepClear) }
            }
        }
        var marina: [Vec2] = []
        if case .miami = look.landmarks {
            // Laid on the ground, level, as the real one is: at the highest point under it.
            var flat = SceneryParts()
            marina = addMiamiMarina(&flat, track)
            let level = marina.map(ground).max() ?? 0
            parts.raised(by: { _ in level }) { $0 = flat }
            addMiamiBridge(&parts, track, on: onGround)
        }
        var town = scenery.city ?? []
        town.removeAll { PitScenery.blocks(open($0.points), lane) }
        scenery.surroundings?.buildings.removeAll { PitScenery.blocks(open($0.points), lane) }
        if let building = look.pitBuilding {
            PitScenery.addBuilding(&parts, pitLane, building, ground, &keepClear, glassTile: look.night ? 28 : 4)
        }
        if track.routes.contains(where: \.pit) { PitScenery.add(&parts, track, &keepClear) }

        // A park circuit's town round it (São Paulo): its buildings like a town circuit's, domes apart.
        let around = scenery.surroundings?.buildings ?? []
        let domes = Set(around.indices.filter { around[$0].dome }.map { town.count + $0 })
        let city = (town + around.map { TownBuilding(points: $0.points, height: $0.height, base: $0.base) })
            .map { b -> TownBuilding in
            guard track.elevated else { return b }
            var on = b
            if b.base > 0 {
                // On the tunnel's roof: from the road under it.
                let c = b.points.reduce(Vec2.zero, +) * (1 / Double(b.points.count))
                on.base = b.base + locateOnTrack(track, c).height
            } else {
                let under = b.points.map(ground)
                on.base = under.min()!
                on.height = max(b.height, under.max()! - on.base + uphillFloor)
            }
            return on
        }
        addTown(&parts, track, city, look, domes: domes)
        if let walls = scenery.cityWalls { addCityWalls(&parts, track, walls, ground) }
        if look.night { addFloodlights(&parts, track, ground) }
        parts.raised(by: waterLevel) { addWater(&$0, track, scenery) }
        for fountains in city where fountains.landmark == "fountains" {
            let ring = open(fountains.points)
            let middle = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
            guard let lake = sea.first(where: { insidePolygon(middle, $0) }) else { continue }
            addBellagioFountains(&parts, ring, lake: open(lake), level: Float(waterLevel(middle)))
        }
        if let oval = scenery.oval, let width = scenery.ovalWidth { addOldRaceway(&parts, track, oval, width: width, ground, &keepClear) }
        addPools(&parts, scenery, ground)
        for (ring, level) in zip(lakes, lakeLevels) {
            // The water a little under the level its banks ease to, so the shore never shows through.
            parts[.lake].polygon(open(ring), y: Float(level - 0.15), tile: 12)
        }
        if look.skyline { addSkyline(&parts, track, scenery.surroundings?.north ?? Vec2(0, -1), land) }
        for tunnel in scenery.tunnels ?? [] where tunnel.gallery == nil { addTunnel(&parts, track, tunnel) }
        if let tunnel = scenery.tunnel { addTunnel(&parts, track, tunnel) }
        if let props { addProps(&parts, props, ground) }
        if look.hills { addHills(&parts, track, sea) }
        if case .mexico = look.landmarks { addValleyOfMexico(&parts, track, north: scenery.surroundings?.north ?? Vec2(0, -1)) }
        let covered = (lakes + covers + (marina.isEmpty ? [] : [marina])).map { TownBuilding(points: $0, height: 0, base: 0) }
        addTrackside(&parts, track, blocked: (city + covered).map(\.points) + sea, ground, &keepClear)
        addTrees(&parts, track, scenery, city + covered, look, ground, keepClear)
        return Result(parts: parts, ground: grid)
    }

    /// Takes the plain stands, pit buildings and buildings off the ground the circuit's own props
    /// cover (the web's `CircuitExtra.clears`).
    private static func clear(_ scenery: inout CircuitScenery, _ track: Track, of covers: [[Vec2]]) {
        func covered(_ points: [Vec2]) -> Bool {
            let c = points.reduce(Vec2.zero, +) * (1 / Double(points.count))
            return covers.contains { insidePolygon(c, $0) }
        }
        scenery.stands.removeAll { covered(footprintBox(track, $0.footprint).corners) }
        scenery.pitBuildings.removeAll { covered(footprintBox(track, $0).corners) }
        scenery.city?.removeAll { covered($0.points) }
        scenery.surroundings?.buildings.removeAll { covered($0.points) }
    }

    // MARK: Ground

    /// The land as a mesh: stone paving in the town, green slopes above `look.highland`.
    private static func addGround(_ parts: inout SceneryParts, _ grid: Ground.Grid, _ look: CircuitLook) {
        var low = MeshBuilder()
        var high = MeshBuilder()
        func h(_ c: Int, _ r: Int) -> Float { Float(grid.heights[r * grid.cols + c]) }
        func point(_ c: Int, _ r: Int) -> SIMD3<Float> {
            SIMD3(Float(grid.minX + Double(c) * grid.cell), h(c, r), Float(grid.minZ + Double(r) * grid.cell))
        }
        func normal(_ c: Int, _ r: Int) -> SIMD3<Float> {
            let dx = h(min(c + 1, grid.cols - 1), r) - h(max(c - 1, 0), r)
            let dz = h(c, min(r + 1, grid.rows - 1)) - h(c, max(r - 1, 0))
            return simd_normalize(SIMD3(-dx, 2 * Float(grid.cell), -dz))
        }
        let tile: Float = 6
        for r in 0..<(grid.rows - 1) {
            for c in 0..<(grid.cols - 1) {
                // Split along (c, r)–(c+1, r+1), as `Ground.Grid.triangle` reads it.
                for tri in [[(c, r), (c + 1, r), (c + 1, r + 1)], [(c, r), (c + 1, r + 1), (c, r + 1)]] {
                    let average = tri.reduce(Float(0)) { $0 + h($1.0, $1.1) } / 3
                    let isHigh = look.highland.map { average > Float($0) } ?? false
                    let base = UInt32(isHigh ? high.positions.count : low.positions.count)
                    for (cc, rr) in tri {
                        let p = point(cc, rr)
                        if isHigh {
                            high.positions.append(p)
                            high.normals.append(normal(cc, rr))
                            high.uvs.append(SIMD2(p.x, p.z) / 10)
                        } else {
                            low.positions.append(p)
                            low.normals.append(normal(cc, rr))
                            low.uvs.append(SIMD2(p.x, p.z) / tile)
                        }
                    }
                    // Counter-clockwise seen from above.
                    if isHigh { high.indices += [base, base + 2, base + 1] } else { low.indices += [base, base + 2, base + 1] }
                }
            }
        }
        addFarLand(&low, grid)
        parts[.groundLow] = low
        parts[.groundHigh] = high
    }

    /// Lawns lie this far over the paving under them (m).
    private static let lawnLift: Float = 0.06

    /// Grass on a paved town: over the ground, in its planes.
    private static func addLawns(_ parts: inout SceneryParts, _ grid: Ground.Grid, _ rings: [[Vec2]]) {
        let corners = Lawns.triangles(grid, rings).map { SIMD3<Float>($0) }
        parts.edit(.groundHigh) { mesh in
            for k in stride(from: 0, to: corners.count, by: 3) {
                let (a, b, c) = (corners[k], corners[k + 1], corners[k + 2])
                let across = simd_cross(b - a, c - a)
                guard simd_length(across) > 1e-6 else { continue }
                let base = UInt32(mesh.positions.count)
                for p in [a, b, c] {
                    mesh.positions.append(p + SIMD3(0, lawnLift, 0))
                    mesh.normals.append(simd_normalize(across))
                    mesh.uvs.append(SIMD2(p.x, p.z) / 10)
                }
                mesh.indices += [base, base + 1, base + 2]
            }
        }
    }

    /// How far past the grid its land runs on (m), and the steps it is drawn in there.
    private static let farLand: [Float] = [0, 260, 900, 2800]

    /// The land past the grid's edge, out to the horizon: from the edge's own heights to their mean;
    /// the sea's floor stays under the sea.
    private static func addFarLand(_ builder: inout MeshBuilder, _ grid: Ground.Grid) {
        let (c1, r1) = (grid.cols - 1, grid.rows - 1)
        // Once round the edge.
        let edge = (0..<c1).map { ($0, 0) } + (0..<r1).map { (c1, $0) } + (0..<c1).map { (c1 - $0, r1) } + (0..<r1).map { (0, r1 - $0) }
        let heights = edge.map { Float(grid.heights[$0.1 * grid.cols + $0.0]) }
        func isSea(_ h: Float) -> Bool { h <= Float(Ground.seaFloor) + 0.5 }
        let dry = heights.filter { !isSea($0) }
        guard !dry.isEmpty else { return }
        let mean = dry.reduce(0, +) / Float(dry.count)
        let base = UInt32(builder.positions.count)
        for (k, (c, r)) in edge.enumerated() {
            let out = SIMD2<Float>(c == 0 ? -1 : c == c1 ? 1 : 0, r == 0 ? -1 : r == r1 ? 1 : 0)
            let from = SIMD2(Float(grid.minX + Double(c) * grid.cell), Float(grid.minZ + Double(r) * grid.cell))
            for far in farLand {
                let p = from + out * far
                let f = far / farLand.last!
                let h = isSea(heights[k]) ? heights[k] : heights[k] + (mean - heights[k]) * f * f * (3 - 2 * f)
                builder.positions.append(SIMD3(p.x, h, p.y))
                builder.normals.append(SIMD3(0, 1, 0))
                builder.uvs.append(p / 6)
            }
        }
        let steps = UInt32(farLand.count)
        for k in 0..<UInt32(edge.count) {
            let next = (k + 1) % UInt32(edge.count)
            for step in 0..<(steps - 1) {
                let (a, b) = (base + k * steps + step, base + next * steps + step)
                // Counter-clockwise seen from above.
                builder.indices += [a, b, a + 1, a + 1, b, b + 1]
            }
        }
    }

    // MARK: Walls

    /// Beyond a real run-off wider than this the barrier is tyres (m): a car may arrive fast there.
    private static let tyresBeyond = 12.0

    /// Concrete by the stands and the pit lane, tyres beyond a wide run-off, else the circuit's
    /// barrier; a street circuit's walls (Jeddah's) all round the lap, by the stands too.
    static func wallStyles(_ track: Track, _ scenery: CircuitScenery, _ barrier: WallStyle, _ pitLane: CircuitProps.PitLaneLook?) -> [WallStyle] {
        let margin = 15 / track.length
        func stretches(_ spots: [TrackSpot]) -> [(TrackSide, Double, Double)] {
            let side: TrackSide = spots[0].gap >= 0 ? .right : .left
            let ats = spots.map(\.at)
            var from = ats.min()!
            var to = ats.max()!
            if to - from > 0.5 {
                from = ats.filter { $0 < 0.5 }.max()!
                to = ats.filter { $0 >= 0.5 }.min()!
                return [(side, to - margin, 1), (side, 0, from + margin)]
            }
            return [(side, from - margin, to + margin)]
        }
        let concrete = scenery.stands.flatMap { stretches($0.footprint) } + stretches(scenery.pitLane.path)
        return track.walls.map { wall in
            if wall.route >= 0 { return pitLane.map { laneWall(track.routes[wall.route], wall, $0.garages) } ?? .concrete }
            let side: TrackSide = wall.normal.dot(track.samples[wall.sample].normal) < 0 ? .right : .left
            let wide = runoffAt(track, side, wall.sample) > tyresBeyond
            if case .streetWall = barrier { return wide ? .tyres : barrier }
            let at = wall.progress / track.length
            // Across from a tunnel's open gallery: before its tiles, white and with no fence.
            if let tunnel = scenery.tunnels?.first(where: { $0.gallery != nil && at >= $0.from && at <= $0.to }), tunnel.gallery!.side != side {
                return .whiteArmco
            }
            if concrete.contains(where: { $0.0 == side && at >= $0.1 && at <= $0.2 }) { return .concrete }
            return wide ? .tyres : barrier
        }
    }

    /// A wall of a pit lane with a look of its own: guard rails, none before its garages.
    private static func laneWall(_ lane: Track, _ wall: WallSegment, _ garages: CircuitProps.PitLaneLook.Garages) -> WallStyle {
        let rules = lane.pitRules!
        let s = lane.samples[wall.sample]
        let side: Double = wall.normal.dot(s.normal) < 0 ? 1 : -1
        let row = (rules.boxes.min()! - garages.before)...(rules.boxes.max()! + garages.after)
        return side == rules.garageSide && row.contains(s.distance) ? .open : .armco
    }

    // MARK: Stands and pits

    /// Grandstands: seven stepped rows of spectators, a back wall, a roof sloping towards the track.
    private static func addStands(
        _ parts: inout SceneryParts, _ track: Track, _ scenery: CircuitScenery, _ look: CircuitLook,
        _ ground: (Vec2) -> Double, _ keepClear: inout [Circle]
    ) {
        let rows = 7
        let rowDepth: Float = 1.4
        let rowRise: Float = 0.9
        let reach = Reach(back: Double(Float(rows) * rowDepth) + 0.6, roof: 3)
        for stand in scenery.stands {
            for box in standPieces(track, stand.footprint, reach, pieceLength: 15, stepped: look.steppedStands) {
                let y = Float(track.elevated ? box.corners.map(ground).min()! : 0)
                let frame = placed(
                    SIMD3(Float(box.front.x), y, Float(box.front.z)), yaw: Float(atan2(box.towardsTrack.x, box.towardsTrack.z)))
                let length = Float(box.length)
                let depth = Float(rows) * rowDepth
                for row in 0..<rows {
                    let height = Float(row + 1) * rowRise
                    parts[.standCrowd].box(
                        frame * placed(SIMD3(0, height / 2, -(Float(row) + 0.5) * rowDepth), scale: SIMD3(length, height, rowDepth)),
                        tile: 4)
                }
                parts.seats += (0..<rows).map { row in
                    func edge(_ z: Float) -> [SIMD3<Float>] {
                        [-1, 1].map { frame.point(SIMD3($0 * length / 2, Float(row + 1) * rowRise, -z * rowDepth)) }
                    }
                    return SeatRow(front: edge(Float(row)), back: edge(Float(row + 1)))
                }
                let back = Float(rows) * rowRise + 5
                parts[.standConcrete].box(frame * placed(SIMD3(0, back / 2, -depth - 0.3), scale: SIMD3(length, back, 0.6)), tile: 3)
                parts[.standRoof].box(
                    frame * placed(SIMD3(0, back, -depth / 2 + 1), pitch: 0.12, scale: SIMD3(length + 2, 0.4, depth + 4)), tile: 3)
                // The steel that carries it, and at night the lamps over the seats.
                for k in 0..<4 {
                    let x = length * ((Float(k) + 0.5) / 4 - 0.5)
                    parts[.pitSteel].box(
                        frame * placed(SIMD3(x, back - 0.42, -depth / 2 + 1), pitch: 0.12, scale: SIMD3(0.16, 0.5, depth + 3.4)))
                    parts[.pitSteel].bar(
                        frame.point(SIMD3(x, back - 3, -depth)), frame.point(SIMD3(x, back - 1.1, -depth * 0.45)), width: 0.12, height: 0.12)
                    if look.night {
                        parts[.floodLamp].box(
                            frame * placed(SIMD3(x, back - 0.75, -depth * 0.2), pitch: 0.12, scale: SIMD3(1.3, 0.1, 0.28)))
                    }
                }
                keepClear.append(box.cover)
            }
        }
    }

    /// The pit buildings (garages facing the lane) and, outside the Grand Prix, the pit lane itself
    /// (`ownLane`: one with a look of its own, Monaco's).
    private static func addPit(
        _ parts: inout SceneryParts, _ track: Track, _ scenery: CircuitScenery, _ look: CircuitLook,
        _ ground: (Vec2) -> Double, _ keepClear: inout [Circle], lane: Track?, ownLane: Bool
    ) {
        let drivable = track.routes.contains(where: \.pit)
        let onLane = pitLaneFootprint(track, margin: 1)
        for building in scenery.pitBuildings {
            let box = footprintBox(track, building)
            if box.corners.contains(where: { c in onLane.contains { hypot(c.x - $0.x, c.z - $0.z) < $0.r } }) { continue }
            let height: Float = box.length > 150 ? 9 : 6
            let depth = Float(max(8, box.depth))
            let y = Float(track.elevated ? box.corners.map(ground).min()! : 0)
            if case .silverstone = look.landmarks, box.length >= wingLength {
                addSilverstoneWing(&parts, track, box, y: y)
                keepClear.append(box.cover)
                continue
            }
            let frame = placed(SIMD3(Float(box.front.x), y, Float(box.front.z)), yaw: Float(atan2(box.towardsTrack.x, box.towardsTrack.z)))
            parts[.pitConcrete].box(frame * placed(SIMD3(0, height / 2, -depth / 2), scale: SIMD3(Float(box.length), height, depth)), tile: 4)
            // The garages: a row of doors on the face towards the lane.
            parts[.pitGarage].box(frame * placed(SIMD3(0, 2.6, 0.03), scale: SIMD3(Float(box.length) - 1, 5, 0.05)), tile: 6)
            keepClear.append(box.cover)
        }
        if drivable {
            keepClear += pitLaneFootprint(track, margin: 4)
        } else {
            let path = alongTrack(track, scenery.pitLane.path, step: 8)
            if let lane {
                addLane(&parts[.pitLane], track, lane, cut: ownLane)
                let drawn = lane.samples.filter { $0.distance >= lane.branch?.from ?? 0 }
                keepClear += polylineFootprint(drawn.map(\.position), r: (drawn.map(\.halfWidth).max() ?? 0) + 4, step: 4)
            }
            keepClear += polylineFootprint(path, r: scenery.pitLane.width / 2 + 4, step: 8)
        }
    }

    /// The real pit lane where it isn't the track itself, at its own heights.
    /// `cut`: only what lies beside the track, cut at its edge (a lane in its own colour shows on it).
    private static func addLane(_ builder: inout MeshBuilder, _ track: Track, _ lane: Track, cut: Bool) {
        guard let branch = lane.branch else { return }
        let up = SIMD3<Float>(0, 1, 0)
        for (a, b) in zip(lane.samples, lane.samples.dropFirst()) where a.distance >= branch.from && b.distance <= branch.to {
            func across(_ s: TrackSample) -> (from: Double, to: Double) {
                cut ? laneBesideTrack(track, lane, s) : (-s.halfWidth, s.halfWidth)
            }
            let (atA, atB) = (across(a), across(b))
            if cut {
                guard atA.to > atA.from || atB.to > atB.from else { continue }
            } else {
                let main = locateOnLoop(track, a.position)
                guard abs(main.lateral) > main.halfWidth else { continue }
            }
            func at(_ s: TrackSample, _ side: Double) -> SIMD3<Float> {
                let p = s.position + s.normal * side
                let y = cut ? laneSurfaceHeight(track, s, side) : s.height
                return SIMD3(Float(p.x), Float(y) + 0.018, Float(p.z))
            }
            let wide = Float(a.halfWidth * 2) / 8
            let (from, to) = (Float(a.distance) / 8, Float(b.distance) / 8)
            builder.quad(
                at(a, atA.from), at(a, atA.to), at(b, atB.from), at(b, atB.to), normals: up, up,
                uv: SIMD2(0, from), SIMD2(wide, from), SIMD2(0, to), SIMD2(wide, to))
        }
    }

    /// A flat strip `width` wide along an open polyline, on the ground.
    static func addRibbon(_ builder: inout MeshBuilder, _ points: [Vec2], width: Float, lift: Float, ground: (Vec2) -> Double, tile: Float) {
        guard points.count >= 2 else { return }
        let half = Double(width / 2)
        var along: Float = 0
        for i in 0..<(points.count - 1) {
            let (a, b) = (points[i], points[i + 1])
            let d = (b - a).normalized
            let n = Vec2(-d.z, d.x)
            func at(_ p: Vec2) -> SIMD3<Float> { SIMD3(Float(p.x), Float(ground(p)) + lift, Float(p.z)) }
            let length = Float(a.distance(to: b))
            let up = SIMD3<Float>(0, 1, 0)
            builder.quad(
                at(a - n * half), at(a + n * half), at(b - n * half), at(b + n * half), normals: up, up,
                uv: SIMD2(0, along / tile), SIMD2(width / tile, along / tile), SIMD2(0, (along + length) / tile),
                SIMD2(width / tile, (along + length) / tile))
            along += length
        }
    }

    // MARK: Town

    /// Every building on its real footprint and height: pastel facades (seeded per building), glass
    /// towers, terracotta or flat roofs; the Casino and the chapel by their own models.
    private static func addTown(
        _ parts: inout SceneryParts, _ track: Track, _ city: [TownBuilding], _ look: CircuitLook, domes: Set<Int> = []
    ) {
        var random = SceneryRandom(11)
        // Its own sequence, so the facades' picks stay as they were.
        var roofs = SceneryRandom(31)
        // Mexico City's black water tanks on its flat roofs: their own sequence too.
        var tanks = SceneryRandom(53)
        let palette = (look.facades ?? facades).count
        for (index, b) in city.enumerated() {
            let ring = open(b.points)
            guard ring.count >= 3 else { continue }
            switch b.landmark ?? "" {
            case "casino":
                addCasino(&parts, track, ring, base: Float(b.base), height: Float(max(b.height, 18)))
                continue
            case "chapel":
                addChapel(&parts, track, ring, base: Float(b.base), height: Float(min(b.height, 9)))
                continue
            case "flyer":
                addFlyer(&parts, track, ring, base: Float(b.base))
                continue
            case "durian":
                addDurian(&parts, ring, base: Float(b.base))
                continue
            case "flame":
                addFlame(&parts, ring, base: Float(b.base), height: Float(b.height))
                continue
            case "maiden":
                addMaidenTower(&parts, track, ring, base: Float(b.base))
                continue
            case "government":
                addGovernmentHouse(&parts, track, ring, base: Float(b.base), height: Float(b.height))
                continue
            case "carpet":
                addCarpetMuseum(&parts, ring, base: Float(b.base))
                continue
            case "jeddahTower":
                addJeddahTower(&parts, ring, height: Float(b.height), horizon: horizon(track, look))
                continue
            case "kingFahd":
                addKingFahdFountain(&parts, ring, horizon: horizon(track, look))
                continue
            case "sphere":
                addSphere(&parts, ring, base: Float(b.base), height: Float(b.height))
                continue
            case "eiffel":
                addEiffelTower(&parts, ring, base: Float(b.base), height: Float(b.height))
                continue
            case "strat":
                addStrat(&parts, ring, base: Float(b.base), height: Float(b.height), horizon: horizon(track, look))
                continue
            case "fountains":
                continue
            default: break
            }
            let pick = Int(random.next() * Double(palette))
            let top = Float(b.base + b.height)
            if look.night {
                // Dark walls lit window by window; eight bays and floors per texture repeat.
                let wall: SceneryParts.Part = b.height > tower ? .nightTower : .nightWall(pick % 3)
                parts[wall].walls(ring, bottom: Float(b.base), top: top, cells: 8)
                parts[.roofNight].polygon(ring, y: top)
                if case .lasVegas = look.landmarks, b.height > neonFrom {
                    addNeon(&parts, ring, top: top, height: Float(b.height), colour: index % neonColours)
                }
            } else {
                if b.height > tower {
                    parts[.glass].walls(ring, bottom: Float(b.base), top: top, bay: 3, floor: 3.6)
                } else if look.props, !look.tiledRoofs, b.height < tower, ringArea(ring) > hallArea {
                    parts[.hallWall].walls(ring, bottom: Float(b.base), top: top, bay: 12, floor: Float(b.height))
                } else {
                    parts[.facade(pick)].walls(ring, bottom: Float(b.base), top: top)
                }
                let tiled = b.tiled ?? (b.height <= 20)
                if look.tiledRoofs, tiled {
                    addTiledRoof(&parts, ring, top: top)
                } else if domes.contains(index) {
                    if case .mexico = look.landmarks { addSmoothDome(&parts, ring, top: top) } else { addDome(&parts, ring, top: top) }
                } else {
                    let slab = tiled && look.flatRoofs > 0 && roofs.next() < look.flatRoofs
                    parts[slab ? .roofSlab : tiled ? .roofTiles : .roofFlat].polygon(ring, y: top)
                    if slab, case .mexico = look.landmarks { addWaterTank(&parts, ring, top: top, &tanks) }
                }
            }
        }
        // Marina Bay Sands: its three towers are buildings; the SkyPark joins them on top.
        let sands = city.filter { $0.landmark == "sands" }
        if sands.count > 1 { addSkyPark(&parts, sands) }
    }

    /// Metres per repeat of the clay tiles.
    private static let tilesTile: Float = 3

    /// A hipped roof of clay tiles over a house (`HipRoof`), or a flat one where none fits.
    private static func addTiledRoof(_ parts: inout SceneryParts, _ ring: [Vec2], top: Float) {
        guard let roof = HipRoof(over: ring) else {
            parts[.roofTiles].polygon(ring, y: top, tile: tilesTile)
            return
        }
        let ridge = top + Float(roof.rise)
        parts.edit(.roofTiles) { mesh in
            for i in ring.indices {
                let k = (i + 1) % ring.count
                let along = (ring[k] - ring[i]) * (1 / ring[i].distance(to: ring[k]))
                let corners = [(ring[i], top), (ring[k], top), (roof.inner[k], ridge), (roof.inner[i], ridge)]
                let points = corners.map { SIMD3(Float($0.0.x), $0.1, Float($0.0.z)) }
                var normal = simd_normalize(simd_cross(points[1] - points[0], points[3] - points[0]))
                let up = normal.y > 0
                if !up { normal = -normal }
                let base = UInt32(mesh.positions.count)
                for (p, (q, y)) in zip(points, corners) {
                    let rise = y - top
                    mesh.positions.append(p)
                    mesh.normals.append(normal)
                    // Along the eaves and up the slope, in metres.
                    mesh.uvs.append(SIMD2(Float((q - ring[i]).dot(along)), rise * 2.58) / tilesTile)
                }
                mesh.indices += (up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map { base + $0 }
            }
        }
        parts[.roofTiles].polygon(roof.inner, y: ridge, tile: tilesTile)
    }

    /// Las Vegas' hotels from this height on wear neon (m), in this many colours.
    private static let neonFrom = 45.0
    static let neonColours = 4

    /// From this area on a low building is a hall, not a house (m²).
    private static let hallArea: Double = 1500

    private static func ringArea(_ ring: [Vec2]) -> Double {
        abs(ring.indices.reduce(0) { sum, i in
            let (a, b) = (ring[i], ring[(i + 1) % ring.count])
            return sum + a.x * b.z - b.x * a.z
        } / 2)
    }

    /// A domed roof (a gym, a church): rings stepping in towards the middle, flat on top.
    private static func addDome(_ parts: inout SceneryParts, _ ring: [Vec2], top: Float) {
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        let radius = ring.map { ($0 - c).length }.max() ?? 1
        let steps = 5
        var y = top
        for k in 0..<steps {
            let a = Double(k) / Double(steps) * .pi / 2
            let b = Double(k + 1) / Double(steps) * .pi / 2
            let inner = ring.map { c + ($0 - c) * cos(b) }
            let outer = ring.map { c + ($0 - c) * cos(a) }
            let rise = Float((sin(b) - sin(a)) * radius * 0.45)
            parts[.copper].walls(outer, bottom: y, top: y + rise)
            if k == steps - 1 { parts[.copper].polygon(inner, y: y + rise) }
            y += rise
        }
    }

    /// A great city's skyline far off by the compass (`north`): towers 2.6–4.4 km away across 6 km,
    /// tallest in the middle, in two hazy tones that fade them into the distance.
    private static func addSkyline(_ parts: inout SceneryParts, _ track: Track, _ north: Vec2, _ land: LandGrid) {
        let b = trackBounds(track, margin: 0)
        let centre = Vec2((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)
        let across = Vec2(-north.z, north.x)
        var random = SceneryRandom(23)
        for _ in 0..<220 {
            let side = random.next() * 2 - 1
            let far = 2600 + random.next() * 1800
            let at = centre + north * far + across * (side * 3000)
            let width = 18 + random.next() * 30
            let depth = 18 + random.next() * 30
            let height = (40 + random.next() * 120) * (1 - 0.55 * abs(side)) + 20
            let yaw = random.next() * .pi
            let corners = [(-1.0, -1.0), (1, -1), (1, 1), (-1, 1)].map { (u, v) -> Vec2 in
                let x = u * width / 2
                let z = v * depth / 2
                return at + Vec2(x * cos(yaw) - z * sin(yaw), x * sin(yaw) + z * cos(yaw))
            }
            let base = Float(Ground.landHeight(land, at)) - 5
            let part: SceneryParts.Part = far > 3500 ? .skylineFar : .skylineNear
            parts[part].walls(corners, bottom: base, top: base + Float(height) + 5, cells: 1)
            parts[part].polygon(corners, y: base + Float(height) + 5)
        }
    }

    // MARK: Singapore's landmarks

    /// The Singapore Flyer: a 75 m wheel on its hub 90 m up, lit rim, 28 capsules, its face to the track.
    private static func addFlyer(_ parts: inout SceneryParts, _ track: Track, _ ring: [Vec2], base: Float) {
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        let near = track.samples.min { $0.position.distance(to: c) < $1.position.distance(to: c) }!.position
        let radius: Float = 75
        let hub: Float = 90
        // The wheel's own frame: X and Y in its plane, its face (+Z) towards the track.
        let frame = placed(SIMD3(Float(c.x), base + hub, Float(c.z)), yaw: Float(atan2(near.x - c.x, near.z - c.z)))
        func at(_ angle: Float, _ r: Float) -> SIMD3<Float> { SIMD3(cos(angle) * r, sin(angle) * r, 0) }
        let segments = 48
        for k in 0..<segments {
            let a0 = Float(k) / Float(segments) * 2 * .pi
            let a1 = Float(k + 1) / Float(segments) * 2 * .pi
            let mid = (at(a0, radius) + at(a1, radius)) / 2
            let length = simd_distance(at(a0, radius), at(a1, radius)) + 0.3
            parts[.flyerRim].box(frame * placed(mid, roll: (a0 + a1) / 2 + .pi / 2, scale: SIMD3(length, 2.2, 2.2)))
        }
        for k in 0..<16 {
            let a = Float(k) / 16 * 2 * .pi
            parts[.flyerSteel].box(frame * placed(at(a, radius / 2), roll: a + .pi / 2, scale: SIMD3(radius, 0.5, 0.5)))
        }
        for k in 0..<28 {
            let a = Float(k) / 28 * 2 * .pi
            parts[.flyerCapsule].box(frame * placed(at(a, radius + 3), scale: SIMD3(4, 3, 6)))
        }
        parts[.flyerSteel].prism(frame * placed(SIMD3(0, 0, -4), pitch: .pi / 2), sides: 10, bottom: 3, top: 3, height: 8)
        // Two pairs of legs from the ground to the hub, either side of the wheel.
        for side: Float in [-1, 1] {
            for lean: Float in [-1, 1] {
                parts[.flyerSteel].box(frame * placed(SIMD3(lean * 12, -hub / 2, side * 6), roll: lean * 0.13, scale: SIMD3(2, hub * 1.05, 2)))
            }
        }
    }

    /// One of the Esplanade's "durians": a faceted steel-grey shell over its footprint.
    private static func addDurian(_ parts: inout SceneryParts, _ ring: [Vec2], base: Float) {
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        let rx = Float((ring.map(\.x).max()! - ring.map(\.x).min()!) / 2)
        let rz = Float((ring.map(\.z).max()! - ring.map(\.z).min()!) / 2)
        parts[.durian].dome(SIMD3(Float(c.x), base, Float(c.z)), rx: rx, ry: min(rx, rz) * 1.5, rz: rz)
    }

    /// Marina Bay Sands' SkyPark: a 44 m deck along the two towers furthest apart, running 35 m past
    /// them, a lit edge under it.
    private static func addSkyPark(_ parts: inout SceneryParts, _ towers: [TownBuilding]) {
        let centres = towers.map { $0.points.reduce(Vec2.zero, +) * (1 / Double($0.points.count)) }
        var (a, b) = (centres[0], centres[0])
        for p in centres { for q in centres where p.distance(to: q) > a.distance(to: b) { (a, b) = (p, q) } }
        let length = Float(a.distance(to: b)) + 70
        let top = Float(towers.map { $0.base + $0.height }.max()!)
        let mid = a.lerp(to: b, 0.5)
        let frame = placed(SIMD3(Float(mid.x), top + 5, Float(mid.z)), yaw: Float(atan2(b.x - a.x, b.z - a.z)))
        parts[.skyParkDeck].box(frame * placed(.zero, scale: SIMD3(44, 10, length)))
        parts[.skyParkEdge].box(frame * placed(SIMD3(0, -5, 0), scale: SIMD3(44.6, 2.5, length + 0.6)))
    }

    /// A night race's floodlight poles behind the walls: a pole, an arm over the wall, a lamp.
    private static func addFloodlights(_ parts: inout SceneryParts, _ track: Track, _ ground: (Vec2) -> Double) {
        for spot in floodlightSpots(track, spacing: 30, offset: 1.5) {
            let y = Float(ground(spot.at))
            let frame = placed(SIMD3(Float(spot.at.x), y, Float(spot.at.z)), yaw: Float(atan2(spot.facing.x, spot.facing.z)))
            parts[.floodPole].box(frame * placed(SIMD3(0, 5, 0), scale: SIMD3(0.3, 10, 0.3)))
            parts[.floodPole].box(frame * placed(SIMD3(0, 9.9, 1.25), scale: SIMD3(0.2, 0.2, 2.5)))
            parts[.floodLamp].box(frame * placed(SIMD3(0, 9.65, 2.2), scale: SIMD3(1.6, 0.3, 0.9)))
        }
    }

    /// A footprint without its closing point (OSM rings repeat the first at the end).
    static func open(_ ring: [Vec2]) -> [Vec2] {
        ring.count > 3 && ring.first == ring.last ? Array(ring.dropLast()) : ring
    }

    /// The `count` footprint corners closest to the track (the building's front).
    private static func nearestToTrack(_ track: Track, _ ring: [Vec2], _ count: Int) -> [Vec2] {
        Array(ring.sorted { clearance(track, $0) < clearance(track, $1) }.prefix(count))
    }

    /// Monte-Carlo's Casino: Belle Époque walls, a copper mansard, two towers facing the track.
    private static func addCasino(_ parts: inout SceneryParts, _ track: Track, _ ring: [Vec2], base: Float, height: Float) {
        let top = base + height
        parts[.belleEpoque].walls(ring, bottom: base, top: top, bay: 4, floor: 4.5)
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        let inset = ring.map { $0 + (c - $0) * 0.15 }
        parts[.copper].walls(inset, bottom: top, top: top + 4)
        parts[.copper].polygon(ring, y: top)
        parts[.copper].polygon(inset, y: top + 4)
        for corner in nearestToTrack(track, ring, 2) {
            let at = corner + (c - corner) * 0.08
            let towerTop = top + 9
            parts[.belleEpoque].box(placed(SIMD3(Float(at.x), (base + towerTop) / 2, Float(at.z)), scale: SIMD3(6, towerTop - base, 6)), tile: 4)
            parts[.copper].pyramid(placed(SIMD3(Float(at.x), towerTop, Float(at.z)), yaw: .pi / 4), sides: 4, radius: 4.5, height: 7)
        }
    }

    /// The Chapelle Sainte-Dévote: ochre walls, a tiled pyramid roof, a small bell tower.
    private static func addChapel(_ parts: inout SceneryParts, _ track: Track, _ ring: [Vec2], base: Float, height: Float) {
        let top = base + height
        parts[.chapel].walls(ring, bottom: base, top: top)
        let c = ring.reduce(Vec2.zero, +) * (1 / Double(ring.count))
        let radius = Float(ring.map { $0.distance(to: c) }.max() ?? 4)
        parts[.roofTiles].pyramid(placed(SIMD3(Float(c.x), top, Float(c.z)), yaw: .pi / 4), sides: 4, radius: radius, height: radius * 0.6)
        if let corner = nearestToTrack(track, ring, 1).first {
            parts[.chapel].box(placed(SIMD3(Float(corner.x), base + 8, Float(corner.z)), scale: SIMD3(3, 16, 3)), tile: 3.2)
            parts[.roofTiles].pyramid(placed(SIMD3(Float(corner.x), base + 16, Float(corner.z)), yaw: .pi / 4), sides: 4, radius: 2.3, height: 3)
        }
    }

    // MARK: Water

    /// The sea, Port Hercule's piers and their yachts moored stern-to.
    private static func addWater(_ parts: inout SceneryParts, _ track: Track, _ scenery: CircuitScenery) {
        let sea = scenery.sea ?? []
        for ring in sea { parts[.sea].polygon(open(ring), y: seaLevel, tile: 12) }
        for ring in scenery.islands ?? [] { parts[.groundLow].polygon(open(ring), y: seaLevel + 0.01, tile: 6) }
        let piers = scenery.piers ?? []
        for pier in piers {
            if pier.area {
                parts[.piers].polygon(open(pier.points), y: 0.5, tile: 3)
            } else {
                addRibbon(&parts[.piers], pier.points, width: 3, lift: 0.5, ground: { _ in 0 }, tile: 3)
            }
        }
        let boats = mooredBoats(piers, water: sea, clear: { clearance(track, $0) > 3 }, seed: 17)
        addYachts(&parts, boats)
    }

    /// Swimming pools, draped over the ground.
    private static func addPools(_ parts: inout SceneryParts, _ scenery: CircuitScenery, _ ground: (Vec2) -> Double) {
        for ring in scenery.pools ?? [] {
            let r = open(ring)
            parts[.pool].polygon(r, y: 0, tile: 4, heights: r.map { Float(ground($0)) + 0.06 })
        }
    }

    /// Each yacht: a white or navy hull with a pointed bow, a white superstructure with dark
    /// windows, a second deck on the big ones.
    private static func addYachts(_ parts: inout SceneryParts, _ boats: [Mooring]) {
        var random = SceneryRandom(19)
        // The hull's outline (x across, z to the bow) on a 1 × 1 footprint, 1 high.
        let outline: [(Float, Float)] = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.15), (0, 0.5), (-0.5, 0.15)]
        for boat in boats {
            let length = Float(boat.length)
            let beam = length * Float(Mooring.beam)
            let freeboard = length * 0.09
            let frame = placed(SIMD3(Float(boat.at.x), seaLevel, Float(boat.at.z)), yaw: Float(atan2(boat.bow.x, boat.bow.z)))
            func p(_ x: Float, _ y: Float, _ z: Float) -> SIMD3<Float> {
                let v = frame * SIMD4(x * beam, y * freeboard, z * length, 1)
                return SIMD3(v.x, v.y, v.z)
            }
            let hull: SceneryParts.Part = random.next() > 0.25 ? .hullWhite : .hullNavy
            let inside = p(0, 0.5, 0)
            for k in 0..<outline.count {
                let (a, b) = (outline[k], outline[(k + 1) % outline.count])
                parts[hull].face([p(a.0, 0, a.1), p(b.0, 0, b.1), p(b.0, 1, b.1), p(a.0, 1, a.1)], inside: inside, uv: [])
            }
            parts[.superstructure].face(outline.map { p($0.0, 1, $0.1) }, inside: p(0, 0, 0), uv: [])
            parts[.superstructure].box(frame * placed(SIMD3(0, freeboard + 0.9, -0.1 * length), scale: SIMD3(beam * 0.72, 1.8, length * 0.5)))
            parts[.cabinGlass].box(frame * placed(SIMD3(0, freeboard + 1.1, -0.1 * length), scale: SIMD3(beam * 0.74, 0.6, length * 0.46)))
            if length > 26 {
                parts[.superstructure].box(frame * placed(SIMD3(0, freeboard + 2.5, -0.14 * length), scale: SIMD3(beam * 0.56, 1.5, length * 0.3)))
            }
        }
    }

    // MARK: Tunnel

    /// The tunnel over the track (Monaco's, under the Fairmont): walls past the run-off, the
    /// ceiling and the roof slab, portals, a row of glowing lights.
    private static func addTunnel(_ parts: inout SceneryParts, _ track: Track, _ span: TunnelSpan) {
        let n = track.samples.count
        func at(_ i: Int) -> Double { track.samples[i].distance / track.length }
        func inSpan(_ i: Int) -> Bool { span.from <= span.to ? at(i) >= span.from && at(i) <= span.to : at(i) >= span.from || at(i) <= span.to }
        guard let first = (0..<n).first(where: { inSpan($0) && !inSpan(($0 - 1 + n) % n) }) else { return }
        let indices = Array((0..<n).lazy.map { (first + $0) % n }.prefix(while: inSpan))
        let samples = indices.map { track.samples[$0] }
        guard samples.count >= 2 else { return }
        /// How far the run-off's wall is from the road's edge (m), by the sample's distance.
        func walls(_ side: TrackSide) -> [Double: Double] {
            Dictionary(uniqueKeysWithValues: indices.map { (track.samples[$0].distance, runoffAt(track, side, $0)) })
        }
        let (left, right) = (walls(.left), walls(.right))
        let innerHeight: Float = 6.5
        let roof = Float(span.height)
        func inner(_ s: TrackSample, _ side: Double) -> Double {
            side * (s.halfWidth + (side > 0 ? right : left)[s.distance]! + 0.3)
        }
        func outer(_ s: TrackSample, _ side: Double) -> Double { inner(s, side) + side * 1.5 }
        func point(_ s: TrackSample, _ offset: Double, _ y: Float) -> SIMD3<Float> {
            let p = s.position + s.normal * offset
            return SIMD3(Float(p.x), Float(s.height) + y, Float(p.z))
        }
        var distance: Float = 0
        for i in 0..<(samples.count - 1) {
            let (a, b) = (samples[i], samples[i + 1])
            let centre = point(a, 0, innerHeight / 2)
            let length = Float(a.position.distance(to: b.position))
            let uv: [SIMD2<Float>] = [SIMD2(distance / 3, 1), SIMD2((distance + length) / 3, 1), SIMD2((distance + length) / 3, 0), SIMD2(distance / 3, 0)]
            for side in [-1.0, 1.0] {
                // Inside walls face the road; outside walls face away from it.
                parts[.tunnelInside].face(
                    [point(a, inner(a, side), 0), point(b, inner(b, side), 0), point(b, inner(b, side), innerHeight), point(a, inner(a, side), innerHeight)],
                    inside: point(a, inner(a, side) * 2, innerHeight / 2), uv: uv)
                parts[.tunnelOutside].face(
                    [point(a, outer(a, side), 0), point(b, outer(b, side), 0), point(b, outer(b, side), roof), point(a, outer(a, side), roof)],
                    inside: centre, uv: uv)
            }
            parts[.tunnelInside].face(
                [point(a, inner(a, -1), innerHeight), point(b, inner(b, -1), innerHeight), point(b, inner(b, 1), innerHeight), point(a, inner(a, 1), innerHeight)],
                inside: point(a, 0, innerHeight + 2), uv: uv)
            parts[.tunnelOutside].face(
                [point(a, outer(a, -1), roof), point(b, outer(b, -1), roof), point(b, outer(b, 1), roof), point(a, outer(a, 1), roof)],
                inside: centre, uv: uv)
            distance += length
        }
        // Portals: the wall and roof ends at both mouths.
        for (s, away) in [(samples[0], -1.0), (samples[samples.count - 1], 1.0)] {
            let beyond = point(s, 0, innerHeight / 2) + SIMD3(Float(s.tangent.x * away), 0, Float(s.tangent.z * away)) * -1
            for side in [-1.0, 1.0] {
                parts[.tunnelOutside].face(
                    [point(s, inner(s, side), 0), point(s, outer(s, side), 0), point(s, outer(s, side), roof), point(s, inner(s, side), roof)],
                    inside: beyond, uv: [])
            }
            parts[.tunnelOutside].face(
                [point(s, inner(s, -1), innerHeight), point(s, inner(s, 1), innerHeight), point(s, inner(s, 1), roof), point(s, inner(s, -1), roof)],
                inside: beyond, uv: [])
        }
        // A strip light every 6 m down the middle of the ceiling.
        var last = -1.0
        for s in samples where s.distance - last >= 6 {
            last = s.distance
            parts[.tunnelLights].box(
                placed(point(s, 0, innerHeight - 0.1), yaw: Float(atan2(s.tangent.x, s.tangent.z)), scale: SIMD3(0.5, 0.15, 2.4)))
        }
    }

    // MARK: Hills and trees

    /// Green-grey hills behind the town on the side away from the sea (Monaco's Alpes-Maritimes).
    private static func addHills(_ parts: inout SceneryParts, _ track: Track, _ sea: [[Vec2]]) {
        let b = trackBounds(track)
        let centre = Vec2((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)
        let water = sea.flatMap { $0 }
        let toSea = water.isEmpty ? 0 : atan2(water.map(\.z).reduce(0, +) / Double(water.count) - centre.z, water.map(\.x).reduce(0, +) / Double(water.count) - centre.x)
        let land = toSea + .pi
        // From above the town's last slopes to the crests: a fan of ridges, their spurs running down to
        // it, lower to either end where they reach the sea.
        let (rays, steps) = (150, 34)
        let spread = 1.45
        func point(_ i: Int, _ j: Int) -> SIMD3<Float> {
            let across = Double(i) / Double(rays) * 2 - 1
            let out = Double(j) / Double(steps)
            let angle = land + across * spread
            let p = centre + Vec2(cos(angle), sin(angle)) * (980 + out * 2100)
            let (u, v) = (Float(p.x / 1900 + 40), Float(p.z / 1900 + 40))
            let warp = ProceduralTextures.fbm(u * 0.5, v * 0.5, period: 64, octaves: 2, seed: 401)
            let ridge = 1 - abs(2 * ProceduralTextures.fbm(u + warp, v + warp * 0.6, period: 128, octaves: 4, seed: 402) - 1)
            let crag = ProceduralTextures.fbm(u * 6, v * 6, period: 512, octaves: 3, seed: 403)
            let rise = Float(sin(min(1, out * 1.35) * .pi / 2)) * Float(1 - pow(abs(across), 3))
            let height = rise * (170 + 430 * pow(ridge, 2.4) + 60 * crag) - 12
            return SIMD3(Float(p.x), height, Float(p.z))
        }
        let points = (0...rays).map { i in (0...steps).map { j in point(i, j) } }
        parts.edit(.hills) { hills in
            for i in 0...rays {
                for j in 0...steps {
                    let along = points[min(rays, i + 1)][j] - points[max(0, i - 1)][j]
                    let up = points[i][min(steps, j + 1)] - points[i][max(0, j - 1)]
                    let n = simd_normalize(simd_cross(along, up))
                    hills.positions.append(points[i][j])
                    hills.normals.append(n.y < 0 ? -n : n)
                    hills.uvs.append(SIMD2(points[i][j].x, points[i][j].z) / 200)
                }
            }
            let row = UInt32(steps + 1)
            for i in 0..<UInt32(rays) {
                for j in 0..<UInt32(steps) {
                    let a = i * row + j
                    // Seen from the town: wound to face up.
                    hills.indices += [a, a + row, a + 1, a + 1, a + row, a + row + 1]
                }
            }
        }
    }

    /// Trees: dense in the woods, sparse in the open, never in a building, the water or a stand.
    private static func addTrees(
        _ parts: inout SceneryParts, _ track: Track, _ scenery: CircuitScenery, _ city: [TownBuilding], _ look: CircuitLook,
        _ ground: (Vec2) -> Double, _ keepClear: [Circle]
    ) {
        let blocked = city.map(\.points) + (scenery.sea ?? []) + (scenery.stadiums ?? [])
        let blockedBounds = blocked.map(polygonBounds)
        func free(_ p: Vec2) -> Bool {
            !blocked.indices.contains { i in
                let b = blockedBounds[i]
                return p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ && insidePolygon(p, blocked[i])
            }
        }
        var spots: [Vec2] = []
        let forest = look.forest ?? CircuitLook.Forest(trees: 2400, perWood: 400)
        for (i, wood) in scenery.woods.enumerated() {
            let b = polygonBounds(wood)
            let count = min(forest.perWood, Int(jsRound((b.maxX - b.minX) * (b.maxZ - b.minZ) * 0.5 / 81)))
            spots += scatter(track, count: count, area: b, seed: 101 + i, margin: 8, spacing: 9, avoid: keepClear, inside: wood)
        }
        spots = Array(spots.prefix(forest.trees))
        if look.parkTrees > 0 {
            spots += scatter(track, count: look.parkTrees, area: trackBounds(track, margin: 350), seed: 7, margin: 8, spacing: 24, avoid: keepClear)
        }
        var random = SceneryRandom(5)
        for spot in spots where free(spot) {
            let base = SIMD3(Float(spot.x), Float(ground(spot)), Float(spot.z))
            addTree(&parts, base, &random, from: look.trees, close: clearance(track, spot) < closeTrees)
        }
        // The layout's own trees (a town's streets), and a line of them behind the walls.
        let planted = (scenery.palms ?? []).filter(free)
        let behind =
            look.wallTrees
            ? wallTreeSpots(track, scenery, blocked: blocked, avoid: keepClear, taken: spots.filter(free), palms: planted) : []
        var wallRandom = SceneryRandom(17)
        for (row, kinds) in [(planted, look.planted ?? look.trees), (behind, look.trees)] {
            for spot in row {
                addTree(&parts, SIMD3(Float(spot.x), Float(ground(spot)), Float(spot.z)), &wallRandom, from: kinds, close: true)
            }
        }
    }
}
