import AltF1Core
import RealityKit
import simd

/// The barriers in the round: three-rail guard rails with their profile and
/// posts, concrete slabs with bevelled tops, tyre walls behind their belt, debris fences on posts with
/// their cables. The inner face stands on the physics wall.
nonisolated struct Barriers: Sendable {
    enum Part { case steel, whiteSteel, post, concrete, belt, tyres, wire, board }

    /// Meshes by part, in stretches of the lap (RealityKit skips those out of view).
    private(set) var meshes: [Part: [Int: MeshBuilder]] = [:]
    private static let stretch: Float = 220
    private static let up = SIMD3<Float>(0, 1, 0)

    /// One segment of wall: from `a` to `b`, `from` m along its side, `normal` towards the track.
    private struct Segment {
        var a: SIMD3<Float>
        var b: SIMD3<Float>
        var normal: SIMD3<Float>
        var from: Float
        var length: Float
        var key: Int

        func point(_ along: Float) -> SIMD3<Float> { a + (b - a) * ((along - from) / max(length, 0.001)) }

        /// Every `spacing` m along the side.
        func every(_ spacing: Float) -> StrideTo<Float> {
            stride(from: (from / spacing).rounded(.up) * spacing, to: from + length, by: spacing)
        }
    }

    private mutating func edit(_ part: Part, _ key: Int, _ change: (inout MeshBuilder) -> Void) {
        change(&meshes[part, default: [:]][key, default: MeshBuilder()])
    }

    init(_ track: Track, _ styles: [WallStyle]) {
        var along: Float = 0
        let boarded = Self.boarded(track)
        for (index, wall) in track.walls.enumerated() {
            let road = roadOf(track, wall.route)
            let sample = road.samples[wall.sample]
            let side: TrackSide = wall.normal.dot(sample.normal) < 0 ? .right : .left
            /// The ground's height at one of its ends: up on a banked corner's side.
            func footing(_ s: TrackSample, _ p: Vec2) -> Float {
                Float(surfaceHeight(s, (p - s.position).dot(s.normal)))
            }
            let hA = footing(sample, wall.a)
            let hB = footing(road.samples[(wall.sample + 1) % road.samples.count], wall.b)
            let length = Float(wall.a.distance(to: wall.b))
            let s = Segment(
                a: SIMD3(Float(wall.a.x), hA, Float(wall.a.z)), b: SIMD3(Float(wall.b.x), hB, Float(wall.b.z)),
                normal: SIMD3(Float(wall.normal.x), 0, Float(wall.normal.z)), from: along, length: length, key: Int(along / Self.stretch))
            along += length
            if wall.route < 0, boarded[side == .right ? 1 : 0][wall.sample] { boards(s) }
            switch styles[index] {
            case .armco: rails(s, top: 1.02)
            case .whiteArmco: rails(s, top: 1.02, .whiteSteel)
            case .open: break
            case .armcoFence:
                rails(s, top: 1.02)
                fence(s, from: 1.05, to: 3.9)
            case .tyres: tyres(s)
            case .concrete:
                slab(s, height: 1.1)
                fence(s, from: 1.1, to: 3.9)
            case .streetWall:
                slab(s, height: 1.15)
                fence(s, from: 1.15, to: 4.2)
            }
        }
    }

    /// Boards along the barriers outside the bends and by the start: per side (left, right) and sample.
    private static func boarded(_ track: Track) -> [[Bool]] {
        let n = track.samples.count
        let step = track.length / Double(n)
        var boarded = [[Bool]](repeating: [Bool](repeating: false, count: n), count: 2)
        for (i, s) in track.samples.enumerated() {
            if s.distance < 160 || s.distance > track.length - 260 {
                boarded[0][i] = true
                boarded[1][i] = true
            }
            guard abs(s.curvature) > 1 / 130 else { continue }
            let outside = s.curvature > 0 ? 0 : 1
            for d in -Int(30 / step)...Int(70 / step) { boarded[outside][((i + d) % n + n) % n] = true }
        }
        return boarded
    }

    /// Lettered boards fixed to the barrier's face, `boardLength` m each, four kinds in turn.
    private mutating func boards(_ s: Segment) {
        let up = Self.up
        edit(.board, s.key) { mesh in
            var from = s.from
            while from < s.from + s.length - 0.001 {
                let number = (from / Self.boardLength + 0.0001).rounded(.down)
                let to = min(s.from + s.length, (number + 1) * Self.boardLength)
                let v = Float(Int(number) % 4) / 4
                // Read from the road, their left end is the further one along the right-hand wall.
                func u(_ at: Float) -> Float { at / Self.boardLength - number }
                let left = simd_dot(simd_cross(s.b - s.a, up), s.normal) > 0
                let (u0, u1) = left ? (u(from), u(to)) : (1 - u(from), 1 - u(to))
                let (a, b) = (s.point(from) + s.normal * 0.02, s.point(to) + s.normal * 0.02)
                mesh.quad(
                    a + up * 0.1, a + up * 0.98, b + up * 0.1, b + up * 0.98, normals: s.normal, s.normal,
                    uv: SIMD2(u0, v + 0.248), SIMD2(u0, v + 0.002), SIMD2(u1, v + 0.248), SIMD2(u1, v + 0.002))
                from = to
            }
        }
    }

    private static let boardLength: Float = 7.04

    /// A strip along the segment between two heights and distances behind the wall, seen from its
    /// outer side; V runs from `v` over the strip's own width.
    private static func strip(
        _ mesh: inout MeshBuilder, _ s: Segment, _ y0: Float, _ back0: Float, _ y1: Float, _ back1: Float, v: Float = 0,
        normals n: (SIMD2<Float>, SIMD2<Float>)? = nil
    ) {
        let (p0, p1) = (up * y0 - s.normal * back0, up * y1 - s.normal * back1)
        // Out of a strip going up: towards the track; its own tilt, or as given (up, out) at each edge.
        let d = simd_normalize(SIMD2(y1 - y0, back0 - back1))
        let flat = SIMD2(-d.y, d.x)
        let (n0, n1) = n ?? (flat, flat)
        let (w0, w1) = (up * n0.x + s.normal * n0.y, up * n1.x + s.normal * n1.y)
        let base = UInt32(mesh.positions.count)
        let v1 = v + simd_length(SIMD2(y1 - y0, back1 - back0))
        mesh.positions += [s.a + p0, s.a + p1, s.b + p0, s.b + p1]
        mesh.normals += [w0, w1, w0, w1]
        mesh.uvs += [SIMD2(s.from, v), SIMD2(s.from, v1), SIMD2(s.from + s.length, v), SIMD2(s.from + s.length, v1)]
        let out = up * flat.x + s.normal * flat.y
        let first = simd_dot(simd_cross(mesh.positions[Int(base) + 2] - mesh.positions[Int(base)], p1 - p0), out) >= 0
        mesh.indices += first ? [base, base + 2, base + 1, base + 1, base + 2, base + 3] : [base, base + 1, base + 2, base + 1, base + 3, base + 2]
    }

    /// Half a W-beam's section, from its middle up: (height, how far it stands out).
    private static let beam: [SIMD2<Float>] = [
        SIMD2(-0.155, 0.012), SIMD2(-0.128, 0.03), SIMD2(-0.105, 0.078), SIMD2(-0.05, 0.078), SIMD2(-0.022, 0.02), SIMD2(0.022, 0.02),
        SIMD2(0.05, 0.078), SIMD2(0.105, 0.078), SIMD2(0.128, 0.03), SIMD2(0.155, 0.012),
    ]

    private mutating func rails(_ s: Segment, top: Float, _ part: Part = .steel) {
        edit(part, s.key) { mesh in
            for rail in 0..<3 {
                let middle = top - 0.155 - Float(rail) * 0.328
                for k in 1..<Self.beam.count {
                    let (p, q) = (Self.beam[k - 1], Self.beam[k])
                    Self.strip(&mesh, s, middle + p.x, 0.078 - p.y, middle + q.x, 0.078 - q.y, v: Float(rail) + Float(k) * 0.05)
                }
            }
        }
        let yaw = atan2(s.normal.x, s.normal.z)
        edit(.post, s.key) { mesh in
            for at in s.every(2) {
                mesh.box(placed(s.point(at) - s.normal * 0.15 + Self.up * (top - 0.02) / 2, yaw: yaw, scale: SIMD3(0.07, top - 0.02, 0.13)))
            }
        }
    }

    private mutating func slab(_ s: Segment, height: Float) {
        edit(.concrete, s.key) { mesh in
            Self.strip(&mesh, s, 0, 0, height - 0.04, 0.03)
            Self.strip(&mesh, s, height - 0.04, 0.03, height, 0.07, v: height - 0.04)
            Self.strip(&mesh, s, height, 0.07, height, 0.29, v: height)
            Self.strip(&mesh, s, height, 0.29, 0, 0.36, v: 0)
        }
    }

    /// The debris fence: mesh between posts, leaning in at the top, its cables.
    private mutating func fence(_ s: Segment, from: Float, to: Float) {
        let back: Float = 0.19
        let lean = SIMD2<Float>(0.55, 0.5)
        edit(.wire, s.key) { mesh in
            for (y0, b0, y1, b1) in [(from, back, to, back), (to, back, to + lean.x, back - lean.y)] {
                let first = mesh.uvs.count
                Self.strip(&mesh, s, y0, b0, y1, b1, v: y0)
                for i in first..<mesh.uvs.count { mesh.uvs[i] /= 0.55 }
            }
        }
        let yaw = atan2(s.normal.x, s.normal.z)
        edit(.post, s.key) { mesh in
            for at in s.every(3.2) {
                let foot = s.point(at) - s.normal * (back + 0.05)
                mesh.box(placed(foot + Self.up * (to / 2), yaw: yaw, scale: SIMD3(0.09, to, 0.09)))
                mesh.bar(foot + Self.up * to, foot + Self.up * (to + lean.x) + s.normal * lean.y, width: 0.07, height: 0.07)
            }
            for y in [from + 0.35, (from + to) / 2, to - 0.02] {
                let p = Self.up * y - s.normal * (back - 0.02)
                mesh.bar(s.a + p, s.b + p, width: 0.022, height: 0.022)
            }
        }
    }

    /// Stacks of tyres behind their belt: the belt's face, the top tyres seen over it.
    private mutating func tyres(_ s: Segment) {
        let height: Float = 1.02
        edit(.belt, s.key) { mesh in
            Self.strip(&mesh, s, 0.02, 0, height, 0.02, v: 0.02)
            Self.strip(&mesh, s, height, 0.02, height, 0.06, v: height)
        }
        edit(.tyres, s.key) { mesh in
            for at in s.every(0.62) {
                for row in 0..<2 {
                    let shift: Float = row == 0 ? 0 : 0.31
                    Self.tyre(&mesh, s.point(at + shift) - s.normal * (0.36 + Float(row) * 0.56) + Self.up * (height + 0.03), turn: at)
                }
            }
            // What stands under them, seen between the tops: dark.
            Self.strip(&mesh, s, height - 0.12, 0.06, height - 0.12, 1.25)
            Self.strip(&mesh, s, height - 0.12, 1.2, 0, 1.2)
        }
    }

    /// A worn tyre lying flat, its top at `top`.
    private static func tyre(_ mesh: inout MeshBuilder, _ top: SIMD3<Float>, turn: Float) {
        let section: [(r: Float, y: Float, n: SIMD2<Float>)] = [
            (0.31, -0.2, SIMD2(1, 0)), (0.31, -0.05, SIMD2(0.9, 0.4)), (0.27, 0, SIMD2(0.2, 0.98)), (0.19, -0.02, SIMD2(-0.7, 0.7)),
            (0.17, -0.16, SIMD2(-1, 0.1)),
        ]
        let sides = 9
        let base = UInt32(mesh.positions.count)
        for k in 0...sides {
            let a = turn * 7 + Float(k) / Float(sides) * 2 * .pi
            let out = SIMD3(cos(a), 0, sin(a))
            for p in section {
                mesh.positions.append(top + out * p.r + up * p.y)
                mesh.normals.append(simd_normalize(out * p.n.x + up * p.n.y))
                mesh.uvs.append(SIMD2(Float(k) / 3, p.y + p.r))
            }
        }
        let row = UInt32(section.count)
        for k in 0..<UInt32(sides) {
            for j in 0..<(row - 1) {
                let (i0, i1) = (base + k * row + j, base + (k + 1) * row + j)
                mesh.indices += [i0, i0 + 1, i1, i0 + 1, i1 + 1, i1]
            }
        }
    }
}
