import Foundation

/// A point given relative to the track (`placement.ts`'s `TrackSpot`): lap fraction (0 = start
/// line, along the main loop) and metres beyond the wall (+ right, − left).
public struct TrackSpot: Codable, Hashable, Sendable {
    public var at: Double
    public var gap: Double

    public init(_ at: Double, _ gap: Double) {
        self.at = at
        self.gap = gap
    }

    public init(from decoder: any Decoder) throws {
        var pair = try decoder.unkeyedContainer()
        at = try pair.decode(Double.self)
        gap = try pair.decode(Double.self)
    }

    public func encode(to encoder: any Encoder) throws {
        var pair = encoder.unkeyedContainer()
        try pair.encode(at)
        try pair.encode(gap)
    }
}

/// A building of a town circuit: its footprint, height and base (> 0: it stands on something, the
/// tunnel's roof), and `landmark` when it has its own model (`casino`, `chapel`, `sands`…).
public struct TownBuilding: Codable, Hashable, Sendable {
    public var points: [Vec2]
    public var height: Double
    public var base: Double
    public var name: String?
    public var landmark: String?
    /// Under clay tiles or a flat roof, where known (Città Studi); nil: by its height.
    public var tiled: Bool?

    public init(points: [Vec2], height: Double, base: Double, name: String? = nil, landmark: String? = nil) {
        self.points = points
        self.height = height
        self.base = base
        self.name = name
        self.landmark = landmark
    }
}

/// A pier: a walkway along `points`, or a deck over the area they close (`area`).
public struct Pier: Codable, Hashable, Sendable {
    public var points: [Vec2]
    public var area: Bool
}

/// The lap fractions a tunnel covers and its roof's top (m).
public struct TunnelSpan: Codable, Hashable, Sendable {
    public var from: Double
    public var to: Double
    public var height: Double
    /// The stretch open to the sea on `side` (Monaco's): such a tunnel is drawn by the circuit's props.
    public var gallery: Gallery?

    public struct Gallery: Codable, Hashable, Sendable {
        public var side: TrackSide
        public var from: Double
        public var to: Double
    }
}

/// The land round an elevated circuit (`<id>Land.ts`): heights on a grid, m above sea level.
public struct LandGrid: Codable, Sendable {
    public var minX: Double
    public var minZ: Double
    public var cell: Double
    public var cols: Int
    public var rows: Int
    public var heights: [Double]
}

/// A real circuit's surroundings, as `01_tools/openf1/scenery.ts` generates them (`<id>Layout.ts`,
/// exported by `01_tools/swiftExport`): stands, pit lane and buildings, woods, and on a town circuit
/// every building, the sea, piers, pools, palms and the tunnel.
public struct CircuitScenery: Codable, Sendable {
    public struct Stand: Codable, Sendable {
        public var name: String
        public var footprint: [TrackSpot]
    }

    public struct PitLane: Codable, Sendable {
        public var width: Double
        public var path: [TrackSpot]
    }

    public var stands: [Stand]
    public var pitLane: PitLane
    public var pitBuildings: [[TrackSpot]]
    public var woods: [[Vec2]]
    public var city: [TownBuilding]?
    public var sea: [[Vec2]]?
    public var islands: [[Vec2]]?
    public var piers: [Pier]?
    public var pools: [[Vec2]]?
    public var palms: [Vec2]?
    public var tunnel: TunnelSpan?
    /// More than one tunnel (Madrid's two under the motorway, Monaco's); then `tunnel` is nil.
    public var tunnels: [TunnelSpan]?
    /// A park circuit's surroundings (São Paulo, Mexico City): the town's buildings round the park
    /// (some domed), its lakes, and north (for far scenery placed by compass).
    public var surroundings: Surroundings?
    /// Towards north in the layout's own frame (the circuits with their own props).
    public var north: Vec2?
    /// Old town walls beside the track, placed by hand (Baku's Icherisheher).
    public var cityWalls: [CityWall]?
    /// Stadiums beside or around the track, their outlines (Mexico City's Foro Sol and the Alfredo
    /// Harp Helú ballpark): bowls of stands facing their fields (`bowlPieces`).
    public var stadiums: [[Vec2]]?
    /// An old raceway beside the track, view only (Monza's high-speed oval), and its width (m).
    public var oval: [Raceway]?
    /// Grass on a paved town (Piacenza's moats, gardens and fields): outlines.
    public var lawns: [[Vec2]]?
    /// The dry moats under a town's walls.
    public var moats: [Moat]?
    /// Where the road runs under the streets (Città Studi's tunnel).
    public var dip: Dip?
    public var ovalWidth: Double?

    /// A dry moat: its outline, the height of its bottom (m).
    public struct Moat: Codable, Sendable {
        public var level: Double
        public var ring: [Vec2]

        public init(level: Double, ring: [Vec2]) {
            self.level = level
            self.ring = ring
        }
    }

    /// A stretch of the lap under the streets, from `from` to `to` (shares of it), and the `courts` open
    /// to the sky down there, their ground at the road's own level.
    public struct Dip: Codable, Sendable {
        public var from: Double
        public var to: Double
        public var courts: [[Vec2]]

        public init(from: Double, to: Double, courts: [[Vec2]]) {
            self.from = from
            self.to = to
            self.courts = courts
        }
    }

    /// A piece of an old raceway: its centreline, its deck's height above the ground (m) and its bank
    /// (radians) at each point.
    public struct Raceway: Codable, Sendable {
        public var points: [Vec2]
        public var height: [Double]
        public var bank: [Double]
    }

    /// An old town wall: its centreline behind the barrier, height and thickness (m).
    public struct CityWall: Codable, Sendable {
        public var name: String
        public var height: Double
        public var thickness: Double
        public var path: [TrackSpot]
    }

    public struct Surroundings: Codable, Sendable {
        public struct Building: Codable, Sendable {
            public var points: [Vec2]
            public var height: Double
            public var base: Double
            public var dome: Bool
        }
        public var buildings: [Building]
        public var lakes: [[Vec2]]
        public var north: Vec2
    }
}

extension CircuitCatalog {
    /// Circuit `id`'s scenery and, on an elevated circuit, its land.
    public static func scenery(_ id: String) throws -> (scenery: CircuitScenery, land: LandGrid?) {
        struct File: Decodable {
            let scenery: CircuitScenery
            let land: LandGrid?
        }
        let file = try JSONDecoder().decode(File.self, from: data(named: id))
        return (file.scenery, file.land)
    }

    /// Circuit `id`'s own props; nil for a circuit whose landmarks are the app's own models.
    public static func props(_ id: String) throws -> CircuitProps? {
        struct File: Decodable { let props: CircuitProps? }
        return try JSONDecoder().decode(File.self, from: data(named: id)).props
    }
}
