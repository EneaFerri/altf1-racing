import AltF1Core

/// How a stretch of wall is drawn (the physics wall is the same everywhere; the web's `WallStyle`).
enum WallStyle: Sendable {
    /// Tyre stacks (beyond a wide run-off).
    case tyres
    /// A steel guard rail.
    case armco
    /// A guard rail with a tall catch fence on it (a street circuit: Monaco).
    case armcoFence
    /// A guard rail painted white (Monaco's tunnel).
    case whiteArmco
    /// Not drawn: the open fronts of the garages (Monaco's).
    case open
    /// Concrete with a fence on top (by the stands and the pits).
    case concrete
    /// A street circuit's wall (Singapore's, Baku's, Jeddah's, Las Vegas's, all round the lap): solid concrete blocks with their
    /// top and back, painted panels, rubber marks; a tall debris fence on steel posts above.
    case streetWall
}

/// What differs between the real circuits' looks (the web's `RealCircuitLook`): their ground, their
/// trees, their barrier, a town's hills, a night race (01_docs/macos.md#scenery-x5).
struct CircuitLook: Sendable {
    enum GroundKind: Sendable { case grass, paving, sand }
    enum TreeKind: Hashable, Sendable {
        case plane, ash, eucalyptus, cypress, italianCypress, pine, eldarPine, spruce, datePalm, royalPalm, fanPalm, shrub
    }

    /// A kind of tree and its share of a mix.
    struct TreeShare: Equatable, Sendable {
        var kind: TreeKind
        var share: Double

        init(_ kind: TreeKind, _ share: Double) {
            self.kind = kind
            self.share = share
        }
    }

    var ground: GroundKind
    /// The grass's darker and lighter tones, when not a park's green (a circuit's props bring their own).
    var grass: (dark: UInt32, light: UInt32)? = nil
    /// Its lifelike trees by their shares: in its woods, in the open and in a line behind the walls.
    var trees: [TreeShare]
    /// Those its layout plants (a town's streets and promenades), when others.
    var planted: [TreeShare]? = nil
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
    /// The lakes' water (São Paulo's: green-brown); nil: a clear one's.
    var lake: UInt32? = nil
    /// The share of low buildings with a flat concrete roof (São Paulo's slabs and water tanks) instead
    /// of terracotta tiles; 0: all tiled (the Riviera).
    var flatRoofs: Double = 0
    /// The low houses under hipped roofs of clay tiles, none a modern hall (Piacenza; the web's
    /// `RealCircuitLook.tiledRoofs`).
    var tiledRoofs = false
    /// A line of trees behind the walls all round, besides the layout's own.
    var wallTrees = true
    /// The sea's colour when not the Riviera's deep blue-green (Baku's grey-green Caspian).
    var seaTint: UInt32? = nil
    /// A circuit's own landmarks' materials (Baku's limestone, glass, carpet).
    var landmarks: Landmarks? = nil
    /// Paint on the run-off where it is asphalt from the road's edge out: Lusail's (maroon, an
    /// orange line, Sadu diamonds; `SceneryTextures.lusailRunoff`) all round; Spa's
    /// (Belgium's red and yellow; `SceneryTextures.spaRunoff`) by the kerbs only (`runoffPaintAtKerbs`);
    /// Miami's (turquoise, palm shadows painted on it; `SceneryTextures.miamiRunoff`) all round, out
    /// to the barrier.
    var runoffPaint: RunoffPaint? = nil
    /// The paint only within this many metres along the lap of a kerb (Spa's corners); nil: all round
    /// (Lusail's). The web's `TrackTheme.runoff.atKerbs`.
    var runoffPaintAtKerbs: Double? = nil
    /// The metres the paint's texture spans from the road's edge out. The web's
    /// `TrackTheme.runoff.across`.
    var runoffPaintAcross: Double = 12
    /// A forest circuit (Spa's Ardennes): its woods denser than the others' (2400 trees in all, 400
    /// in each wood), as the web's `RealCircuitLook.forest`.
    var forest: Forest? = nil
    /// Grandstands along a slope drawn in steps (15 m pieces, each on its own ground: Spa's, down to
    /// Eau Rouge and up the Raidillon), not as one box on the lowest ground under it.
    var steppedStands: Bool = false
    /// The camera's far plane when not `defaultFarPlane` (m): Jeddah's, so that its landmarks 10–13
    /// km away stand on the horizon beyond the track's ends (`SceneryGeometry.horizon`).
    var farPlane: Float? = nil
    /// The stretch of the lap (shares of it) that a bridge carries over the ground (Miami's
    /// chicane): the ground stays level under it, from one end to the other.
    var bridge: ClosedRange<Double>? = nil
    /// The town's `sea` is inland water, each piece at its own level (Melbourne's lake, Montréal's
    /// river, the Bellagio's; the web's `RealCircuitLook.inlandWater`), not the sea at 0.
    var inlandWater: Bool = false

    /// The circuit has its own props (`CircuitProps`: landmarks, main stands, kerb and run-off
    /// colours, grass), drawn from its JSON (`PropsGeometry.swift`).
    var props: Bool = false
    /// Its day's sun, clouds and haze.
    var air = RaceAir()
    /// The circuit's own pit building over its garages (nil: Silverstone's Wing stands there).
    var pitBuilding: PitBuilding? = nil
    /// How light its asphalt is (its albedo): darker where it was just laid (Monza's, in 2024).
    var asphalt: Float = 0.1
    /// A race run after sunset (Yas Marina's): the dusk's sky over the floodlights (`night`).
    var dusk: Bool = false

    /// The camera's far plane on every other circuit (m).
    nonisolated static let defaultFarPlane: Float = 5000

    /// A pit building (`PitScenery.addBuilding`): the glazed floors over the garages, its cladding
    /// and the colour of its edges.
    struct PitBuilding: Sendable {
        var floors: Int
        var cladding: UInt32
        var band: UInt32
        /// One long building over all the garages (Monza's), not a block for each.
        var continuous = false
    }

    enum Landmarks: Sendable { case baku, mexico, jeddah, silverstone, miami, lasVegas }

    enum RunoffPaint: Sendable { case lusail, spa, miami }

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

    /// Every circuit's look; the landmarks and colours of the twelve from Melbourne on are
    /// `CircuitProps`, shared with the web.
    static func of(_ circuitId: String) -> CircuitLook? {
        guard var look = drawn(circuitId) else { return nil }
        // The sun stands where it does over the real circuit.
        if let north = try? CircuitCatalog.scenery(circuitId).0.north { look.air.north = north }
        return look
    }

    private static func drawn(_ circuitId: String) -> CircuitLook? {
        switch circuitId {
        case "monaco":
            // Riviera stone paving, stone pines and cypresses, date palms along the promenades, guard
            // rails with catch fences, the hills of the Alpes-Maritimes behind the town, green slopes
            // above it; the pits and the tunnel the web's props.
            CircuitLook(
                ground: .paving, trees: [.init(.pine, 0.55), .init(.italianCypress, 0.2), .init(.plane, 0.25)], planted: [.init(.datePalm, 1)],
                parkTrees: 0, barrier: .armcoFence, hills: true, highland: 75, night: false, props: true,
                air: RaceAir(bearing: 228, height: 61, cover: 0.3))
        case "monza":
            // The Parco di Monza: oaks, hornbeams and planes up to the guard rails, the old high-speed
            // oval's banked concrete among them, a late summer's haze over the plain.
            CircuitLook(
                ground: .grass, trees: [.init(.plane, 0.6), .init(.ash, 0.4)], parkTrees: 3200, barrier: .armco, hills: false,
                highland: nil, night: false, forest: Forest(trees: 7000, perWood: 2200), props: true,
                air: RaceAir(bearing: 216, height: 45, cover: 0.34, haze: 1.8),
                pitBuilding: PitBuilding(floors: 2, cladding: 0xE8E7E1, band: 0x0B7A3B, continuous: true), asphalt: 0.066)
        case "barcelona":
            // Montmeló's dry hills: stone pines, planes and scrub on straw-coloured grass, guard rails;
            // its kerbs, painted run-offs and bridges the web's props.
            CircuitLook(
                ground: .grass, grass: (0x5C5A30, 0x9C8E54), trees: [.init(.pine, 0.6), .init(.plane, 0.2), .init(.shrub, 0.2)],
                parkTrees: 900, barrier: .armco, hills: false, highland: nil, night: false, props: true,
                air: RaceAir(bearing: 224, height: 67, cover: 0.22, haze: 1.4),
                pitBuilding: PitBuilding(floors: 2, cladding: 0xEDEDEA, band: 0xC8202A))
        case "lasVegas":
            // The Strip at night: dark paving, fan palms along the boulevard, concrete walls with
            // debris fences, the hotels lit window by window, the Sphere, Paris's Eiffel Tower, the Fountains
            // of Bellagio and the Strat far up the Strip (`LasVegasScenery.swift`).
            CircuitLook(
                ground: .paving, trees: [.init(.fanPalm, 0.7), .init(.datePalm, 0.3)], parkTrees: 0, barrier: .streetWall, hills: false,
                highland: nil, night: true, flatRoofs: 1, landmarks: .lasVegas, inlandWater: true,
                air: RaceAir(cover: 0),
                pitBuilding: PitBuilding(floors: 3, cladding: 0x2A2C32, band: 0xC8202A))
        case "singapore":
            // Marina Bay at night: the park's lawns, rain trees and palms, concrete walls with
            // debris fences, floodlights every 30 m, the town lit window by window, stars; its painted
            // run-offs and the flyovers over the first corners the web's props.
            CircuitLook(
                ground: .grass, trees: [.init(.plane, 0.55), .init(.ash, 0.2), .init(.royalPalm, 0.25)], planted: [.init(.royalPalm, 1)],
                parkTrees: 500, barrier: .streetWall, hills: false, highland: nil, night: true, props: true,
                air: RaceAir(cover: 0),
                pitBuilding: PitBuilding(floors: 3, cladding: 0xE6E8EC, band: 0xC8202A))
        case "saoPaulo":
            // Interlagos: the park's grass, eucalyptus and broadleaf woods, guard rails, the lake by the
            // Descida do Lago, the town's houses round the park in Brazil's colours with terracotta
            // roofs, the city's skyline to the north; its white, yellow and green kerbs and turquoise
            // run-offs the web's props.
            CircuitLook(
                ground: .grass, trees: [.init(.eucalyptus, 0.35), .init(.plane, 0.35), .init(.ash, 0.22), .init(.royalPalm, 0.08)],
                parkTrees: 700, barrier: .armco, hills: false, highland: nil, night: false,
                facades: [
                    (0xF2EFE6, 0x4D6F8A), (0xF0D27A, 0x6B5A3A), (0xE7A98A, 0x7A4B2C), (0x9CC7D8, 0xF2F2F2),
                    (0xB9D3A6, 0x5E6B4A), (0xE8DCC8, 0x8A5A3A), (0xD9876A, 0xF2EFE6), (0xC9C6C0, 0x3A4A5A),
                ],
                skyline: true, lake: 0x3E5A44, flatRoofs: 0.4, props: true,
                air: RaceAir(bearing: 278, height: 59, cover: 0.52),
                pitBuilding: PitBuilding(floors: 1, cladding: 0xEDEBE2, band: 0x0B8A3E))
        case "baku":
            // Baku by the Caspian: the boulevard's stone paving, plane trees, Eldar pines and date
            // palms (a line of them behind the walls), concrete walls with debris fences; the town's honey
            // sandstone (the oil boom's Belle Époque blocks, flat roofs), the grey-green Caspian, the
            // old town's limestone walls, the Maiden Tower, Government House, the Carpet Museum and
            // the Flame Towers on the hill.
            CircuitLook(
                ground: .paving, trees: [.init(.plane, 0.66), .init(.eldarPine, 0.34)], planted: [.init(.datePalm, 1)], parkTrees: 0,
                barrier: .streetWall, hills: false, highland: nil, night: false,
                facades: [
                    (0xDCC59C, 0x5A4A36), (0xE6D5B3, 0x4A5A66), (0xCFB385, 0x6B4E33), (0xEDE3CD, 0x3F4F5C),
                    (0xD4BC92, 0x7A6A55), (0xC9A97A, 0x4A3A2A),
                ],
                flatRoofs: 0.75, seaTint: 0x2C5258, landmarks: .baku,
                air: RaceAir(bearing: 229, height: 37, cover: 0.26, haze: 1.5),
                pitBuilding: PitBuilding(floors: 1, cladding: 0xECE9E0, band: 0x0092BC))
        case "mexico":
            // The Magdalena Mixiuhca sports park at 2240 m: its grass, ash trees, eucalyptus, cypresses
            // and fan palms; walls with catch fences; the neighbourhoods round the park in Mexico
            // City's colours (whitewash, ochre, terracotta, Mexican pink and blue; flat concrete roofs
            // with water tanks), the copper domes of the Palacio de los Deportes and the velodrome, the
            // park's lakes; the Foro Sol's bowl round turns 12–16 with the GP's grandstand, the
            // podium and the screens, the Alfredo Harp Helú ballpark under its white roof, and
            // Popocatépetl and Iztaccíhuatl on the horizon (`MexicoScenery.swift`).
            CircuitLook(
                ground: .grass, trees: [.init(.ash, 0.44), .init(.eucalyptus, 0.28), .init(.cypress, 0.2), .init(.fanPalm, 0.08)],
                parkTrees: 900, barrier: .armcoFence, hills: false, highland: nil, night: false,
                facades: [
                    (0xF1EEE6, 0x6B5A48), (0xE8C27A, 0x5A4A36), (0xC9714F, 0xF1EEE6), (0xE58FB0, 0xF1EEE6),
                    (0x3F7FB5, 0xF1EEE6), (0xE2D3B5, 0x7A5A3A), (0xB9C7A0, 0x4F5A3C), (0xD9A066, 0x3F4F5C),
                ],
                lake: 0x4F6A55, flatRoofs: 0.85, landmarks: .mexico,
                air: RaceAir(bearing: 219, height: 49, cover: 0.4, haze: 1.9),
                pitBuilding: PitBuilding(floors: 2, cladding: 0xF0EFEA, band: 0x006847))
        case "jeddah":
            // The Corniche at night: its pale paving, date palms in rows along both sides of the lap,
            // concrete walls with tall debris fences all round (no guard rails, as the real one), white
            // and black kerbs and the run-offs' murals (its props),
            // floodlights every 30 m, the towers along the shore lit window by window, the Red Sea, the
            // lagoon and the Yacht Club's marina with its yachts; on the horizon the Jeddah Tower
            // (under construction: cranes, aviation lights) and King Fahd's Fountain
            // (`JeddahScenery.swift`).
            CircuitLook(
                ground: .paving, trees: [.init(.datePalm, 1)], parkTrees: 0, barrier: .streetWall, hills: false,
                highland: nil, night: true, landmarks: .jeddah, farPlane: 9000, props: true,
                air: RaceAir(cover: 0),
                pitBuilding: PitBuilding(floors: 3, cladding: 0xE9E6DE, band: 0x0B6B3A))
        case "lusail":
            // Lusail in the desert at night (owner: "an open circuit, no barriers"): the floodlit
            // track amid its wide painted run-offs (after the owner's photo: Qatar's maroon by the
            // kerbs, an orange line, Sadu diamonds), tyres beyond them, date palms round the
            // complex, its buildings lit window by window, the main grandstand and the F1's stands.
            CircuitLook(
                ground: .sand, trees: [.init(.datePalm, 1)], parkTrees: 160, barrier: .armco, hills: false,
                highland: nil, night: true, flatRoofs: 1, runoffPaint: .lusail,
                air: RaceAir(cover: 0),
                pitBuilding: PitBuilding(floors: 2, cladding: 0xE9E4DA, band: 0x7A1538))
        case "spa":
            // Spa-Francorchamps in the Ardennes, on its real land (Eau Rouge, Raidillon, the descent
            // to Stavelot): a dense forest of Norway spruces with a few broadleaf trees, up
            // to the walls all round; Belgium's red and yellow kerbs and, by the corners, the run-off
            // painted in bands of red and yellow (after the owner's photo of Eau Rouge); guard
            // rails, OSM's grandstands, pit lane and buildings.
            CircuitLook(
                ground: .grass, trees: [.init(.spruce, 0.84), .init(.plane, 0.1), .init(.ash, 0.06)], parkTrees: 2500, barrier: .armco,
                hills: false, highland: nil, night: false,
                kerbs: [KerbPaint(from: 0, to: .infinity, colors: [SIMD3(0.85, 0.12, 0.08), SIMD3(0.95, 0.76, 0.02)])],
                runoffPaint: .spa, runoffPaintAtKerbs: 25, runoffPaintAcross: 9, forest: Forest(trees: 5000, perWood: 1000),
                steppedStands: true,
                air: RaceAir(bearing: 213, height: 55, cover: 0.58, haze: 1.4),
                pitBuilding: PitBuilding(floors: 2, cladding: 0xDCDDDA, band: 0xE2B007))
        case "silverstone":
            // Silverstone on the old airfield (owner: "as realistic as possible", after the photos):
            // its lawns and woods of broadleaf trees, its real kerbs, painted run-offs and bridges (the
            // web's props), a guard rail behind them (tyres beyond the wide ones); OSM's grandstands and the Wing on the Hamilton Straight: glass floors under its
            // wing-shaped roof, red trusses, the chequered media tower (`SilverstoneScenery.swift`).
            CircuitLook(
                ground: .grass, trees: [.init(.plane, 0.66), .init(.ash, 0.34)], parkTrees: 900, barrier: .armco, hills: false,
                highland: nil, night: false,
                landmarks: .silverstone, props: true,
                air: RaceAir(bearing: 227, height: 54, cover: 0.52, haze: 1.2))
        case "miami":
            // Miami round the Hard Rock Stadium (owner: "as realistic as possible", after the photos):
            // lawns, royal and date palms (a line of them behind the walls), the run-off painted
            // turquoise all round with palm shadows on it, red and white kerbs, concrete walls (a
            // temporary circuit in the stadium's car parks); the stadium with its white canopy, four
            // masts and cables, the fake marina's yachts inside turns 7–8, the campus's buildings and
            // the F1's grandstands (`MiamiScenery.swift`).
            CircuitLook(
                ground: .grass, trees: [.init(.royalPalm, 0.6), .init(.datePalm, 0.4)], parkTrees: 1400, barrier: .concrete, hills: false,
                highland: nil, night: false, flatRoofs: 1, landmarks: .miami, runoffPaint: .miami, runoffPaintAcross: 20,
                bridge: 3330.0 / 5394...3620.0 / 5394,
                air: RaceAir(bearing: 263, height: 51, cover: 0.48, haze: 1.3),
                pitBuilding: PitBuilding(floors: 2, cladding: 0xF0F2F2, band: 0x27B7BE))
        case "melbourne":
            // Albert Park: tall river red gums and plane trees round the lake, the park's green
            // water, walls with catch fences, the suburbs' brick and render, the city beyond.
            season(
                trees: [.init(.eucalyptus, 0.55), .init(.plane, 0.3), .init(.ash, 0.15)], parkTrees: 900, barrier: .armcoFence,
                facades: [
                    (0xB98A6E, 0xE9E4DA), (0xD9D2C4, 0x4A5560), (0x9C5B45, 0xEDE8DE), (0xC9C6BE, 0x3F4A55), (0xE6E0D2, 0x6B5A48),
                ],
                flatRoofs: 0.5, seaTint: 0x31504A, inlandWater: true,
                air: RaceAir(bearing: 310, height: 50, cover: 0.4),
                pits: PitBuilding(floors: 1, cladding: 0xE9ECEC, band: 0x0B6B4F))
        case "shanghai":
            // Jiading's drained marsh: camphor trees and dawn redwoods, canals, guard rails far out.
            season(
                trees: [.init(.plane, 0.5), .init(.spruce, 0.25), .init(.ash, 0.25)], parkTrees: 800, barrier: .armco,
                facades: [(0xE4E2DC, 0x5A6872), (0xCFC8BA, 0x6B4A3A), (0xD8DCDE, 0x44525E)], flatRoofs: 0.8, lake: 0x4E6257,
                air: RaceAir(bearing: 225, height: 43, cover: 0.46, haze: 3.2),
                pits: PitBuilding(floors: 2, cladding: 0xE4E3DF, band: 0xB3221C))
        case "suzuka":
            // The hills over Ise Bay: cedars, cypresses and broadleaf woods round the S curves.
            season(
                trees: [.init(.spruce, 0.4), .init(.plane, 0.35), .init(.ash, 0.25)], parkTrees: 1300, barrier: .armco,
                facades: [(0xF0EEE8, 0x5A6872), (0xD9D2C6, 0x6B5A48), (0xC8CFD3, 0x3F4A55)], flatRoofs: 0.6, lake: 0x46604F,
                forest: Forest(trees: 3600, perWood: 500),
                air: RaceAir(bearing: 220, height: 49, cover: 0.45, haze: 1.3),
                pits: PitBuilding(floors: 2, cladding: 0xF0F0EC, band: 0xC8202A))
        case "sakhir":
            // The desert at night: sand, date palms by the complex, low scrub, tyre barriers far out.
            season(
                ground: .sand, trees: [.init(.datePalm, 0.6), .init(.shrub, 0.4)], parkTrees: 260, barrier: .armco, night: true,
                flatRoofs: 1, lake: 0x2A4A5A,
                air: RaceAir(cover: 0),
                pits: PitBuilding(floors: 2, cladding: 0xE6D8BC, band: 0xB5121B))
        case "sepang":
            // Rainforest and oil palms round deep green lawns, guard rails beyond the run-offs.
            season(
                trees: [.init(.datePalm, 0.3), .init(.royalPalm, 0.2), .init(.plane, 0.3), .init(.ash, 0.2)], parkTrees: 1500,
                barrier: .armco, facades: [(0xEDEAE0, 0x5A6872), (0xD8C9A8, 0x6B4A3A)], lake: 0x5A6A48,
                forest: Forest(trees: 3600, perWood: 700),
                air: RaceAir(bearing: 262, height: 58, cover: 0.58, haze: 2.4),
                pits: PitBuilding(floors: 2, cladding: 0xEDEAE0, band: 0x1D4E9E))
        case "montreal":
            // The Île Notre-Dame: maples and poplars up to the concrete walls, the river round it.
            season(
                trees: [.init(.plane, 0.6), .init(.ash, 0.3), .init(.spruce, 0.1)], parkTrees: 1000, barrier: .concrete,
                facades: [(0xC9C4BA, 0x4A5560), (0xA8705A, 0xE9E4DA), (0xE2DED4, 0x5A6872)], flatRoofs: 0.9, seaTint: 0x2B4C55, inlandWater: true,
                farPlane: 6000,
                air: RaceAir(bearing: 255, height: 50, cover: 0.44),
                pits: PitBuilding(floors: 2, cladding: 0xB08A5E, band: 0xC8202A))
        case "spielberg":
            // Alpine meadows under wooded mountains: spruces, a few broadleaf trees, guard rails.
            season(
                trees: [.init(.spruce, 0.75), .init(.plane, 0.15), .init(.ash, 0.1)], parkTrees: 1000, barrier: .armco,
                facades: [(0xF3EFE4, 0x6B4A2E), (0xE8D9B8, 0x5E6B4A), (0xD9C4A0, 0x7A4B2C)], lake: 0x3F5F58,
                forest: Forest(trees: 4200, perWood: 800), stepped: true, farPlane: 7000,
                air: RaceAir(bearing: 225, height: 57, cover: 0.5, haze: 0.9),
                pits: PitBuilding(floors: 2, cladding: 0x8E9499, band: 0x17294F))
        case "hungaroring":
            // A dry bowl in the hills: acacias and oaks scattered on straw-coloured slopes.
            season(
                trees: [.init(.ash, 0.55), .init(.plane, 0.3), .init(.shrub, 0.15)], parkTrees: 900, barrier: .armco,
                facades: [(0xF0E6D0, 0x7A4B2C), (0xE2C99A, 0x5A4A36), (0xE9E5DA, 0x4A5560)], lake: 0x4A6052, stepped: true,
                air: RaceAir(bearing: 225, height: 54, cover: 0.36, haze: 1.3),
                pits: PitBuilding(floors: 2, cladding: 0xEDEDEA, band: 0x2F7A4A))
        case "zandvoort":
            // The dunes: sea buckthorn and wind-bent pines on sand and marram grass, guard rails.
            season(
                trees: [.init(.shrub, 0.8), .init(.pine, 0.1), .init(.ash, 0.1)], parkTrees: 1400, barrier: .armco,
                facades: [(0x9A5B45, 0xEDE8DE), (0xB87A5A, 0xF2F0EA), (0xE6E2D8, 0x4A5560), (0x7F4A3A, 0xEDE8DE)], lake: 0x3F5C5E,
                stepped: true, farPlane: 6000,
                air: RaceAir(bearing: 210, height: 45, cover: 0.54, haze: 1.2),
                pits: PitBuilding(floors: 2, cladding: 0xF1F1EE, band: 0xE8701A))
        case "madrid":
            // The fairground on its dry plateau: stone pines and planes, concrete walls.
            season(
                trees: [.init(.pine, 0.5), .init(.plane, 0.3), .init(.shrub, 0.2)], parkTrees: 700,
                barrier: .concrete, facades: [(0xD8D3C6, 0x4A5560), (0xB9674A, 0xEDE8DE), (0xC9C6C0, 0x3A4A5A)], flatRoofs: 0.95,
                seaTint: 0x3E5A5A, farPlane: 7000,
                air: RaceAir(bearing: 200, height: 51, cover: 0.24, haze: 1.1),
                pits: PitBuilding(floors: 2, cladding: 0x3A3D42, band: 0xC8202A))
        case "austin":
            // The Texan prairie: live oaks and junipers, guard rails beyond the painted run-offs.
            season(
                trees: [.init(.ash, 0.5), .init(.plane, 0.2), .init(.shrub, 0.3)], parkTrees: 1000,
                barrier: .armco, facades: [(0xE2D6BE, 0x5A4A36), (0xD9D9D4, 0x4A5560), (0xC9B08A, 0x4A3A2A)], flatRoofs: 0.8,
                lake: 0x55604A, farPlane: 6000,
                air: RaceAir(bearing: 212, height: 43, cover: 0.38),
                pits: PitBuilding(floors: 2, cladding: 0xECEAE4, band: 0x1F3F7F))
        case "yasMarina":
            // Yas Island at dusk: date and royal palms, lawns under the floodlights, the marina.
            season(
                trees: [.init(.datePalm, 0.7), .init(.royalPalm, 0.3)], parkTrees: 700, barrier: .armco, night: true, dusk: true,
                flatRoofs: 1, seaTint: 0x1E4A58,
                air: RaceAir(bearing: 243, height: 0, cover: 0.3),
                pits: PitBuilding(floors: 2, cladding: 0xEFEFF2, band: 0x1F6FB0))
        case "piacenza":
            // Piacenza (owner, 2026-12-25: "the surroundings just as the real ones"): the old town's
            // stone paving, its ochre, yellow and brick-red plaster under roofs of clay tiles, the
            // Facsal's planes on the Farnese walls over their grassy moats, guard rails with catch
            // fences, a soft haze over the Po plain; its monuments are its props.
            CircuitLook(
                ground: .paving, grass: (0x4C6B2C, 0x7D9748), trees: [.init(.plane, 1)], parkTrees: 0, barrier: .armcoFence,
                hills: false, highland: nil, night: false,
                facades: [
                    (0xD9A45B, 0x3F5B42), (0xE3C27A, 0x5A4632), (0xC9825A, 0x4A5A48), (0xE8D8B4, 0x3F5B42),
                    (0xC56F4E, 0xE9E0CC), (0xDDB98A, 0x6B4A33), (0xD8CDB8, 0x55606A), (0xB9654A, 0x3A4A3A),
                ],
                tiledRoofs: true, wallTrees: false, props: true,
                air: RaceAir(bearing: 225, height: 52, cover: 0.3, haze: 1.9),
                pitBuilding: PitBuilding(floors: 1, cladding: 0xE9E2D2, band: 0xC4161C))
        case "cittaStudi":
            // Città Studi (owner, 2026-12-28: "everything must be equal to reality"): Milan's university
            // town, its blocks of flats of the 1920s to the 1960s (after a view over them of July 2025),
            // under tiles or flat roofs as from above, its avenues' planes, guard rails, a hazy summer
            // afternoon; the Politecnico, its tunnel and the monuments are its props.
            CircuitLook(
                ground: .paving, grass: (0x486A2C, 0x75964A), trees: [.init(.plane, 1)], parkTrees: 0, barrier: .armco,
                hills: false, highland: nil, night: false,
                facades: [
                    (0xDDC79A, 0x6B5440), (0xC4B7A1, 0x6F7468), (0x875D50, 0xD8D0C2), (0xB07C70, 0x5A4A42),
                    (0xCFCBC1, 0x5F6A70), (0xC6AC78, 0x4F6B52), (0xE2D9C6, 0x7A6A55), (0x75775B, 0xC9C4B2),
                ],
                tiledRoofs: true, wallTrees: false, props: true,
                air: RaceAir(bearing: 235, height: 55, cover: 0.25, haze: 1.6),
                pitBuilding: PitBuilding(floors: 1, cladding: 0xE6E5E0, band: 0x102C53))
        default:
            nil
        }
    }

    /// The look of one of the 2026 season's twelve circuits added together (X.5k), their landmarks and
    /// colours from their props.
    private static func season(
        ground: GroundKind = .grass, trees: [TreeShare], parkTrees: Int, barrier: WallStyle, night: Bool = false, dusk: Bool = false,
        facades: [(UInt32, UInt32)]? = nil, flatRoofs: Double = 0, lake: UInt32? = nil, seaTint: UInt32? = nil,
        inlandWater: Bool = false, forest: Forest? = nil, stepped: Bool = false, farPlane: Float? = nil, air: RaceAir, pits: PitBuilding
    ) -> CircuitLook {
        CircuitLook(
            ground: ground, trees: trees, parkTrees: parkTrees, barrier: barrier, hills: false, highland: nil, night: night,
            facades: facades, lake: lake, flatRoofs: flatRoofs, seaTint: seaTint, forest: forest, steppedStands: stepped,
            farPlane: farPlane, inlandWater: inlandWater, props: true, air: air, pitBuilding: pits, dusk: dusk)
    }
}
