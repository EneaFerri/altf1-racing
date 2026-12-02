import AltF1Core

/// How a stretch of wall is drawn (the physics wall is the same everywhere; the web's `WallStyle`).
enum WallStyle: Sendable {
    /// Tyre stacks (beside gravel).
    case tyres
    /// A steel guard rail.
    case armco
    /// A guard rail with a tall catch fence on it (a street circuit: Monaco).
    case armcoFence
    /// Concrete with a fence on top (by the stands and the pits).
    case concrete
    /// A fast street circuit's wall (Jeddah's, all round the lap): solid concrete blocks with their
    /// top and back, painted panels, rubber marks; a tall debris fence on steel posts above.
    case streetWall
}

/// What differs between the real circuits' looks (the web's `RealCircuitLook`): their ground, their
/// trees, their barrier, a town's hills, a night race. A circuit without one keeps the plain
/// look (rule 5: one circuit at a time, 01_docs/macos.md#scenery-x5).
struct CircuitLook: Sendable {
    enum GroundKind: Sendable { case grass, paving, sand }
    /// `real`: lifelike plane trees, Eldar pines and date palms, and a line of trees behind the
    /// walls (Baku: `SceneryGeometry.addRealTree`); `mexico`: Mexico City's park, lifelike too:
    /// ash trees, eucalyptus, Mexican cypresses and fan palms (`SceneryGeometry.addMexicoTree`);
    /// `datePalms`: lifelike date palms only, where the layout plants them (Jeddah's Corniche);
    /// `ardennes`: Spa's forest of Norway spruces, a line of them behind the walls with their
    /// branches and a few broadleaf trees among them (`SceneryGeometry.addArdennesTree`);
    /// `english`: the English countryside's broadleaf trees, lifelike: plane trees for its oaks and
    /// sycamores, and ashes (Silverstone: `SceneryGeometry.addEnglishTree`); `miami`: Florida's
    /// palms, lifelike: tall royal palms and date palms, in the open and in a line behind the walls
    /// all round (`SceneryGeometry.addMiamiPalm`).
    enum Trees: Sendable { case pines, broadleaf, real, mexico, datePalms, ardennes, english, miami }

    var ground: GroundKind
    var trees: Trees
    /// Trees scattered in the open, besides the woods.
    var parkTrees: Int
    var barrier: WallStyle
    /// Green-grey hills behind the town, away from the sea (Monaco).
    var hills: Bool
    /// The ground turns to green slopes from this height up (Monaco's Moyenne Corniche).
    var highland: Double?
    /// A night race (Singapore, Las Vegas).
    var night: Bool
    /// The town's facades: (wall, window frames); nil: the Riviera's (`SceneryGeometry.facades`).
    var facades: [(UInt32, UInt32)]? = nil
    /// Kerbs painted otherwise than red and white along a stretch (main-loop progress, m).
    var kerbs: [KerbPaint] = []
    /// A great city's skyline far off to the north (São Paulo's), hazy on the horizon.
    var skyline: Bool = false
    /// The lakes' water (São Paulo's: green-brown); nil: none.
    var lake: UInt32? = nil
    /// The share of low buildings with a flat concrete roof (São Paulo's slabs and water tanks) instead
    /// of terracotta tiles; 0: all tiled (the Riviera).
    var flatRoofs: Double = 0
    /// The sea's colour when not the Riviera's deep blue-green (Baku's grey-green Caspian).
    var seaTint: UInt32? = nil
    /// A circuit's own landmarks' materials (Baku's limestone, glass, carpet).
    var landmarks: Landmarks? = nil
    /// A run-off painted on its ground, drawn as its own strip beside the road: Lusail's (maroon, an
    /// orange line, Sadu diamonds; `SceneryTextures.lusailRunoff`), all round its flat lap; Spa's
    /// (Belgium's red and yellow; `SceneryTextures.spaRunoff`) and Silverstone's (a striped teal strip
    /// and a blue band; `SceneryTextures.silverstoneRunoff`) by the kerbs only (`runoffPaintAtKerbs`);
    /// Miami's (turquoise, palm shadows painted on it; `SceneryTextures.miamiRunoff`) all round.
    var runoffPaint: RunoffPaint? = nil
    /// The paint only within this many metres along the lap of a kerb (Spa's corners), the grass on
    /// the rest of the run-off; nil: all round (Lusail's). The web's `TrackTheme.runoff.atKerbs`.
    var runoffPaintAtKerbs: Double? = nil
    /// The paint only this many metres across from the road's edge, the ground's grass beyond
    /// (Silverstone's strip by the kerb, on a 20 m run-off); nil: across the whole run-off. The
    /// web's `TrackTheme.runoff.across`.
    var runoffPaintAcross: Double? = nil
    /// A forest circuit (Spa's Ardennes): its woods denser than the others' (2400 trees in all, 400
    /// in each wood), as the web's `RealCircuitLook.forest`.
    var forest: Forest? = nil
    /// Grandstands along a slope drawn in steps (15 m pieces, each on its own ground: Spa's, down to
    /// Eau Rouge and up the Raidillon), not as one box on the lowest ground under it.
    var steppedStands: Bool = false
    /// The camera's far plane when not `defaultFarPlane` (m): Jeddah's, so that its landmarks 10–13
    /// km away stand on the horizon beyond the track's ends (`SceneryGeometry.horizon`).
    var farPlane: Float? = nil
    /// A flat circuit with one rise and no land of its own (Miami's chicane on its bridge): the
    /// ground plane stays at 0 (not under the lowest point) and the run-off keeps its paint all round.
    var flatLand: Bool = false

    /// The camera's far plane on every other circuit (m).
    nonisolated static let defaultFarPlane: Float = 5000

    enum Landmarks: Sendable { case baku, mexico, jeddah, silverstone, miami }

    enum RunoffPaint: Sendable { case lusail, spa, silverstone, miami }

    /// How many trees at most in the woods, in all and in each wood.
    struct Forest: Sendable {
        var trees: Int
        var perWood: Int
    }

    /// A stretch of kerbs in their own colours, blocks in turn.
    struct KerbPaint: Sendable {
        var from: Double
        var to: Double
        var colors: [SIMD3<Float>]
    }

    /// The circuits whose scenery is done: Monaco (X.5a), Singapore (X.5b), São Paulo (X.5c), Baku
    /// (X.5d), Mexico City (X.5e), Jeddah (X.5f), Lusail (X.5g), Spa-Francorchamps (X.5h),
    /// Silverstone (X.5i), Miami (X.5j). Others are added one at a time.
    static func of(_ circuitId: String) -> CircuitLook? {
        switch circuitId {
        case "monaco":
            // Riviera stone paving and umbrella pines, guard rails with catch fences, the hills of
            // the Alpes-Maritimes behind the town, green slopes above it.
            CircuitLook(ground: .paving, trees: .pines, parkTrees: 0, barrier: .armcoFence, hills: true, highland: 75, night: false)
        case "singapore":
            // Marina Bay at night: the park's grass and broadleaf trees, guard rails with catch
            // fences, floodlights every 30 m, the town lit window by window, stars.
            CircuitLook(ground: .grass, trees: .broadleaf, parkTrees: 500, barrier: .armcoFence, hills: false, highland: nil, night: true)
        case "saoPaulo":
            // Interlagos: the park's grass and broadleaf woods, guard rails, the lake by the Descida
            // do Lago, the town's houses round the park in Brazil's colours with terracotta roofs, the
            // city's skyline to the north; the Senna S's kerbs in yellow, green and blue (the
            // tribute to Ayrton Senna), the others red and white.
            CircuitLook(
                ground: .grass, trees: .broadleaf, parkTrees: 700, barrier: .armco, hills: false, highland: nil,
                night: false,
                facades: [
                    (0xF2EFE6, 0x4D6F8A), (0xF0D27A, 0x6B5A3A), (0xE7A98A, 0x7A4B2C), (0x9CC7D8, 0xF2F2F2),
                    (0xB9D3A6, 0x5E6B4A), (0xE8DCC8, 0x8A5A3A), (0xD9876A, 0xF2EFE6), (0xC9C6C0, 0x3A4A5A),
                ],
                kerbs: [
                    KerbPaint(
                        from: 245, to: 600,
                        colors: [SIMD3(0.98, 0.80, 0.05), SIMD3(0.0, 0.55, 0.22), SIMD3(0.05, 0.25, 0.65)])
                ],
                skyline: true, lake: 0x3E5A44, flatRoofs: 0.4)
        case "baku":
            // Baku by the Caspian: the boulevard's stone paving, lifelike plane trees, Eldar pines and
            // date palms (a line of them behind the walls), guard
            // rails with catch fences; the town's honey sandstone (the oil boom's Belle Époque
            // blocks, flat roofs), the grey-green Caspian, the old town's limestone walls, the
            // Maiden Tower, Government House, the Carpet Museum and the Flame Towers on the hill.
            CircuitLook(
                ground: .paving, trees: .real, parkTrees: 0, barrier: .armcoFence, hills: false,
                highland: nil, night: false,
                facades: [
                    (0xDCC59C, 0x5A4A36), (0xE6D5B3, 0x4A5A66), (0xCFB385, 0x6B4E33), (0xEDE3CD, 0x3F4F5C),
                    (0xD4BC92, 0x7A6A55), (0xC9A97A, 0x4A3A2A),
                ],
                flatRoofs: 0.75, seaTint: 0x2C5258, landmarks: .baku)
        case "mexico":
            // The Magdalena Mixiuhca sports park at 2240 m: its grass, lifelike ash trees,
            // eucalyptus, cypresses and fan palms in its woods, in the open and behind the walls;
            // walls with catch fences; the neighbourhoods round the park in Mexico City's colours
            // (whitewash, ochre, terracotta, Mexican pink and blue; flat concrete roofs with water
            // tanks), the copper domes of the Palacio de los Deportes and the velodrome, the
            // park's lakes; the Foro Sol's bowl round turns 12–16 with the GP's grandstand, the
            // podium and the screens, the Alfredo Harp Helú ballpark under its white roof, and
            // Popocatépetl and Iztaccíhuatl on the horizon (`MexicoScenery.swift`).
            CircuitLook(
                ground: .grass, trees: .mexico, parkTrees: 900, barrier: .armcoFence, hills: false,
                highland: nil, night: false,
                facades: [
                    (0xF1EEE6, 0x6B5A48), (0xE8C27A, 0x5A4A36), (0xC9714F, 0xF1EEE6), (0xE58FB0, 0xF1EEE6),
                    (0x3F7FB5, 0xF1EEE6), (0xE2D3B5, 0x7A5A3A), (0xB9C7A0, 0x4F5A3C), (0xD9A066, 0x3F4F5C),
                ],
                lake: 0x4F6A55, flatRoofs: 0.85, landmarks: .mexico)
        case "jeddah":
            // The Corniche at night: its pale paving, lifelike date palms in rows along both sides
            // of the lap, concrete walls with tall debris fences all round (no guard rails, as the
            // real one), floodlights every 30 m, the towers along the shore lit window by window,
            // the Red Sea, the lagoon and the Yacht Club's marina with its yachts; on the horizon
            // the Jeddah Tower (under construction: cranes, aviation lights) and King Fahd's
            // Fountain (`JeddahScenery.swift`).
            CircuitLook(
                ground: .paving, trees: .datePalms, parkTrees: 0, barrier: .streetWall, hills: false,
                highland: nil, night: true, landmarks: .jeddah, farPlane: 9000)
        case "lusail":
            // Lusail in the desert at night (owner: "an open circuit, no barriers"): the floodlit
            // track amid wide painted run-offs (after the owner's photo: Qatar's maroon by the
            // kerbs, an orange line, Sadu diamonds), the desert's sand beyond, a low
            // tyre barrier far out (stands and pits behind concrete), date palms round the
            // complex, its buildings lit window by window, the main grandstand and the F1's stands.
            CircuitLook(
                ground: .sand, trees: .datePalms, parkTrees: 160, barrier: .tyres, hills: false,
                highland: nil, night: true, flatRoofs: 1, runoffPaint: .lusail)
        case "spa":
            // Spa-Francorchamps in the Ardennes, on its real land (Eau Rouge, Raidillon, the descent
            // to Stavelot): a dense forest of lifelike Norway spruces with a few broadleaf trees, up
            // to the walls all round; Belgium's red and yellow kerbs and, by the corners, the run-off
            // painted in bands of red and yellow (after the owner's photo of Eau Rouge); guard
            // rails, OSM's grandstands, pit lane and buildings.
            CircuitLook(
                ground: .grass, trees: .ardennes, parkTrees: 2500, barrier: .armco, hills: false,
                highland: nil, night: false,
                kerbs: [KerbPaint(from: 0, to: .infinity, colors: [SIMD3(0.85, 0.12, 0.08), SIMD3(0.95, 0.76, 0.02)])],
                runoffPaint: .spa, runoffPaintAtKerbs: 25, forest: Forest(trees: 5000, perWood: 1000),
                steppedStands: true)
        case "silverstone":
            // Silverstone on the old airfield (owner: "as realistic as possible", after the photos):
            // its lawns and woods of lifelike broadleaf trees, white and dark kerbs and, by the corners, a strip
            // painted by the kerb in striped teal and blue; an open circuit (owner, 2026-12-01: "no
            // walls where there are none"): wide run-offs, a low tyre barrier far out; OSM's
            // 22 grandstands and the Wing on the Hamilton Straight: glass floors under its
            // wing-shaped roof, red trusses, the chequered media tower (`SilverstoneScenery.swift`).
            CircuitLook(
                ground: .grass, trees: .english, parkTrees: 900, barrier: .tyres, hills: false,
                highland: nil, night: false,
                kerbs: [KerbPaint(from: 0, to: .infinity, colors: [SIMD3(0.92, 0.92, 0.92), SIMD3(0.13, 0.15, 0.2)])],
                landmarks: .silverstone, runoffPaint: .silverstone, runoffPaintAtKerbs: 25, runoffPaintAcross: 8)
        case "miami":
            // Miami round the Hard Rock Stadium (owner: "as realistic as possible", after the photos):
            // lawns and lifelike palms (royal and date palms, a line of them behind the walls), the run-off painted turquoise all round with palm shadows on
            // it, red and white kerbs, concrete walls (a temporary circuit in the stadium's car
            // parks); the stadium with its white canopy, four masts and cables, the fake marina's
            // yachts inside turns 7–8, the campus's buildings and the F1's grandstands
            // (`MiamiScenery.swift`).
            CircuitLook(
                ground: .grass, trees: .miami, parkTrees: 1400, barrier: .concrete, hills: false,
                highland: nil, night: false, flatRoofs: 1, landmarks: .miami, runoffPaint: .miami, flatLand: true)
        default:
            nil
        }
    }
}
