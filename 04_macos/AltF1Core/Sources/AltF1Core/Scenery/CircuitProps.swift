import Foundation

/// A circuit's own props (landmarks, main stands, bridges…) as plain data: solids in metres, each
/// with a finish of the circuit's palette. Written once in the web's `scenery/props/<id>.ts`
/// (`solids.ts` documents every field) and exported into the circuit's JSON.
public struct CircuitProps: Decodable, Sendable {
    public struct Finish: Decodable, Sendable {
        public enum Pattern: String, Decodable, Sendable {
            case plain, concrete, glass, windows, crowd, panels, lattice, screen, brick, tiles, vitrine
        }
        public var pattern: Pattern?
        public var color: String
        public var accent: String?
        public var shirts: [String]?
        public var tile: Double?
        public var roughness: Double?
        public var metallic: Double?
        public var lit: Double?
        public var glow: Double?
        public var alpha: Double?
        public var membrane: Bool?
    }

    public enum Solid: Sendable {
        /// Its middle and size; turned round y, then x, then z (rad).
        case box(finish: String, at: SIMD3<Double>, size: SIMD3<Double>, yaw: Double, pitch: Double, roll: Double)
        case tube(finish: String, from: SIMD3<Double>, to: SIMD3<Double>, r0: Double, r1: Double, sides: Int)
        case prism(finish: String, roof: String?, ring: [SIMD2<Double>], bottom: Double, top: Double)
        case sheet(finish: String, rows: [[SIMD3<Double>]])
        /// A painted board facing +z, turned by `yaw`: `text` across it (`SignSheets`).
        case sign(at: SIMD3<Double>, size: SIMD2<Double>, yaw: Double, text: String, ink: String, board: String, serif: Bool)
    }

    /// Solids sharing a frame: its place, the way its +z faces, its level (nil: on the ground).
    public struct Prop: Decodable, Sendable {
        public var at: Vec2
        public var yaw: Double
        public var level: Double?
        /// On the horizon: hazy, no shadow.
        public var far: Bool?
        public var solids: [Solid]
    }

    /// A run-off painted in bands, from the road's edge out; `repeat` m along the lap per repeat.
    public struct Paint: Decodable, Sendable {
        public struct Band: Decodable, Sendable {
            public enum Pattern: String, Decodable, Sendable { case stripes, stars, diamonds }
            public var to: Double
            public var color: String
            public var alt: String?
            public var pattern: Pattern?
            public var size: Double?
            public var slant: Double?
        }
        public var bands: [Band]
        public var `repeat`: Double
        public var atKerbs: Double?
    }

    /// A run-off painted in its own bands along one stretch of a side, `from`–`to` in shares of the
    /// lap: its first paved band, out to that band's end (Jeddah's murals).
    public struct Mural: Decodable, Sendable {
        public var side: TrackSide
        public var from: Double
        public var to: Double
        public var bands: [Paint.Band]
        public var `repeat`: Double
        /// Bands that swoop along the lap (Singapore's): marks of a share of the lap, then where every
        /// band ends there (m from the road's edge); the bands' own `to` then only lay out the image.
        public var sweep: [[Double]]?

        /// Where each band of a `sweep` ends at `share` of the lap, evenly from one mark to the next.
        public static func edges(_ sweep: [[Double]], at share: Double) -> [Double] {
            guard let next = sweep.firstIndex(where: { $0[0] > share }) else { return Array(sweep.last!.dropFirst()) }
            guard next > 0 else { return Array(sweep[0].dropFirst()) }
            let (before, after) = (sweep[next - 1], sweep[next])
            let f = (share - before[0]) / (after[0] - before[0])
            return zip(before, after).dropFirst().map { $0 + ($1 - $0) * f }
        }

        public var paint: Paint { Paint(bands: bands, repeat: `repeat`, atKerbs: nil) }
    }

    /// One side's kerbs in other colours than the circuit's, `from`–`to` in shares of the lap
    /// (Barcelona's green ones), blocks in turn.
    public struct KerbStretch: Decodable, Sendable {
        public var side: TrackSide
        public var from: Double
        public var to: Double
        public var colors: [String]
    }

    public struct Grass: Decodable, Sendable {
        public var dark: String
        public var light: String
    }

    public struct Crowd: Decodable, Sendable {
        public var seat: String
        public var shirts: [String]
    }

    /// A pit lane with a look of its own (Monaco's): `floor` its tarmac, its lines among the props,
    /// guard rails along it, and no wall drawn before the garages, from `before` m before the first box
    /// to `after` m past the last.
    public struct PitLaneLook: Decodable, Sendable {
        public struct Garages: Decodable, Sendable {
            public var before: Double
            public var after: Double
        }
        public var floor: String
        public var garages: Garages
    }

    public var finishes: [String: Finish]
    public var kerbs: [String]
    /// The length of a kerb's block (m); nil: 1.5.
    public var kerbBlock: Double?
    public var kerbStretches: [KerbStretch]?
    /// The road cut finely across: tight bends on a ramp (Città Studi).
    public var fineRoad: Bool?
    public var paint: Paint?
    public var murals: [Mural]?
    public var grass: Grass?
    public var crowd: Crowd?
    public var pitLane: PitLaneLook?
    public var props: [Prop]
    /// Ground they cover: no tree, plain building, stand or pit building there.
    public var covers: [[Vec2]]
}

extension CircuitProps.Solid: Decodable {
    private enum Key: String, CodingKey {
        case kind, finish, at, size, yaw, pitch, roll, from, to, r0, r1, sides, roof, ring, bottom, top, rows
        case text, ink, board, serif
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        let kind = try c.decode(String.self, forKey: .kind)
        if kind == "sign" {
            self = .sign(
                at: try c.decode(SIMD3<Double>.self, forKey: .at), size: try c.decode(SIMD2<Double>.self, forKey: .size),
                yaw: try c.decodeIfPresent(Double.self, forKey: .yaw) ?? 0, text: try c.decode(String.self, forKey: .text),
                ink: try c.decode(String.self, forKey: .ink), board: try c.decode(String.self, forKey: .board),
                serif: try c.decodeIfPresent(Bool.self, forKey: .serif) ?? false)
            return
        }
        let finish = try c.decode(String.self, forKey: .finish)
        func number(_ key: Key) throws -> Double { try c.decode(Double.self, forKey: key) }
        switch kind {
        case "box":
            self = .box(
                finish: finish, at: try c.decode(SIMD3<Double>.self, forKey: .at),
                size: try c.decode(SIMD3<Double>.self, forKey: .size),
                yaw: try c.decodeIfPresent(Double.self, forKey: .yaw) ?? 0,
                pitch: try c.decodeIfPresent(Double.self, forKey: .pitch) ?? 0,
                roll: try c.decodeIfPresent(Double.self, forKey: .roll) ?? 0)
        case "tube":
            self = .tube(
                finish: finish, from: try c.decode(SIMD3<Double>.self, forKey: .from),
                to: try c.decode(SIMD3<Double>.self, forKey: .to), r0: try number(.r0), r1: try number(.r1),
                sides: try c.decode(Int.self, forKey: .sides))
        case "prism":
            self = .prism(
                finish: finish, roof: try c.decodeIfPresent(String.self, forKey: .roof),
                ring: try c.decode([SIMD2<Double>].self, forKey: .ring), bottom: try number(.bottom), top: try number(.top))
        case "sheet":
            self = .sheet(finish: finish, rows: try c.decode([[SIMD3<Double>]].self, forKey: .rows))
        default:
            throw DecodingError.dataCorruptedError(forKey: .kind, in: c, debugDescription: "unknown solid \(kind)")
        }
    }
}
