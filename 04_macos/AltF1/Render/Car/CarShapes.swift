import RealityKit
import simd

/// The car's shapes that are neither boxes nor lofts.
nonisolated extension MeshBuilder {
    /// A rounded bar bent along `path`, `width` across and `height` tall, `up` its top's side.
    mutating func sweep(_ path: [SIMD3<Float>], width: Float, height: Float, up: SIMD3<Float> = SIMD3(0, 1, 0), around: Int = 16) {
        guard path.count > 1 else { return }
        let first = UInt32(positions.count)
        for (i, p) in path.enumerated() {
            let along = simd_normalize(path[min(i + 1, path.count - 1)] - path[max(i - 1, 0)])
            let side = simd_normalize(simd_cross(along, up))
            let top = simd_cross(side, along)
            for j in 0...around {
                let a = 2 * Float.pi * Float(j) / Float(around)
                positions.append(p + side * (cos(a) * width / 2) + top * (sin(a) * height / 2))
                normals.append(simd_normalize(side * (cos(a) / width) + top * (sin(a) / height)))
                uvs.append(SIMD2(Float(j) / Float(around), Float(i)))
            }
        }
        let ring = UInt32(around + 1)
        for i in 0..<UInt32(path.count - 1) {
            for j in 0..<UInt32(around) {
                let (a, b) = (first + i * ring + j, first + (i + 1) * ring + j)
                indices += [a, b, a + 1, a + 1, b, b + 1]
            }
        }
    }

    /// A closed skin over `rings` (the same points round each, one ring after another along it),
    /// smooth all over, its ends closed when asked.
    mutating func tube(_ rings: [[SIMD3<Float>]], closed: (first: Bool, last: Bool) = (true, true)) {
        guard let around = rings.first?.count, rings.count > 1 else { return }
        let first = UInt32(positions.count)
        var faces: [UInt32] = []
        let count = UInt32(around)
        for i in 0..<UInt32(rings.count - 1) {
            for j in 0..<count {
                let (a, b) = (i * count + j, i * count + (j + 1) % count)
                faces += [a, b, a + count, b, b + count, a + count]
            }
        }
        let points = rings.flatMap { $0 }
        var smooth = [SIMD3<Float>](repeating: .zero, count: points.count)
        // Which side is out: away from each ring's middle, all told.
        var outward: Float = 0
        let middles = rings.map { $0.reduce(.zero, +) / Float(around) }
        for t in stride(from: 0, to: faces.count, by: 3) {
            let (a, b, c) = (Int(faces[t]), Int(faces[t + 1]), Int(faces[t + 2]))
            let n = simd_cross(points[b] - points[a], points[c] - points[a])
            for i in [a, b, c] { smooth[i] += n }
            outward += simd_dot(n, points[a] - middles[a / around])
        }
        let sign: Float = outward < 0 ? -1 : 1
        positions += points
        normals += smooth.map { simd_length($0) > 1e-12 ? simd_normalize($0) * sign : SIMD3(0, 1, 0) }
        uvs += Array(repeating: .zero, count: points.count)
        for t in stride(from: 0, to: faces.count, by: 3) {
            indices += sign > 0 ? [first + faces[t], first + faces[t + 1], first + faces[t + 2]] : [first + faces[t], first + faces[t + 2], first + faces[t + 1]]
        }
        for (wanted, end, next) in [(closed.first, 0, 1), (closed.last, rings.count - 1, rings.count - 2)] where wanted {
            cap(rings[end], facing: middles[end] - middles[next])
        }
    }

    /// A flat lid over a ring, seen from every point of it from its middle.
    mutating func cap(_ ring: [SIMD3<Float>], facing: SIMD3<Float>) {
        let middle = ring.reduce(.zero, +) / Float(ring.count)
        let n = simd_length(facing) > 1e-6 ? simd_normalize(facing) : SIMD3(0, 0, 1)
        let base = UInt32(positions.count)
        positions += [middle] + ring
        normals += Array(repeating: n, count: ring.count + 1)
        uvs += Array(repeating: .zero, count: ring.count + 1)
        for j in 0..<UInt32(ring.count) {
            let (a, b) = (base + 1 + j, base + 1 + (j + 1) % UInt32(ring.count))
            let front = simd_dot(simd_cross(positions[Int(a)] - middle, positions[Int(b)] - middle), n) > 0
            indices += front ? [base, a, b] : [base, b, a]
        }
    }

    /// A body skinned over its cross-sections, front to back (`Section`): its outlines' matching
    /// points joined by monotone cubics along the car. `soft`: how many times its points are eased
    /// between their neighbours, so a panel's reflections run on without a kink at any section.
    mutating func skin(
        _ sections: [Section], mirrored: Bool, step: Float = 0.03, fine: Int = 5, soft: Int = 0, closed: (first: Bool, last: Bool) = (true, true)
    ) {
        var rings = Section.rings(sections, mirrored: mirrored, step: step, fine: fine)
        for _ in 0..<soft {
            let was = rings
            let around = was[0].count
            for i in 1..<(was.count - 1) {
                for j in 0..<around {
                    let beside = was[i][(j + 1) % around] + was[i][(j + around - 1) % around]
                    rings[i][j] = was[i][j] * 0.5 + (was[i - 1][j] + was[i + 1][j] + beside) * 0.125
                }
            }
        }
        tube(rings, closed: closed)
    }

    /// A wing's element across the car: an aerofoil turned upside down, its trailing edge up.
    mutating func aerofoil(_ stations: [Aerofoil], rows: Int = 22) {
        let xs = stations.map(\.x)
        let keys: [KeyPath<Aerofoil, Float>] = [\.y, \.z, \.chord, \.angle, \.thick]
        let curves = keys.map { key in MonotoneCubic(xs: xs, ys: stations.map { $0[keyPath: key] }) }
        let half = 11
        tube((0...rows).map { row in
            let x = xs.first! + (xs.last! - xs.first!) * Float(row) / Float(rows)
            let (y, z, chord, angle, thick) = (curves[0](x), curves[1](x), curves[2](x), curves[3](x), curves[4](x))
            return (0..<(2 * half)).map { i in
                // Round it: over the top from its nose to its tail, back underneath.
                let over = i <= half
                let t = (1 - cos(Float(over ? i : 2 * half - i) / Float(half) * .pi)) / 2
                let thickness = 5 * thick * (0.2969 * t.squareRoot() - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t * t * t * t)
                let bow = -0.32 * t * (1 - t)
                let (along, up) = (t * chord, (bow + (over ? thickness : -thickness)) * chord)
                return SIMD3(x, y + along * sin(angle) + up * cos(angle), z + along * cos(angle) - up * sin(angle))
            }
        })
    }

    /// A bent sheet through a grid of points, `thick`, with its edges.
    mutating func sheet(_ rows: [[SIMD3<Float>]], thick: Float) {
        func at(_ i: Int, _ j: Int) -> SIMD3<Float> { rows[min(max(i, 0), rows.count - 1)][min(max(j, 0), rows[0].count - 1)] }
        // One ring per row: along one face, back along the other.
        tube(rows.indices.map { i in
            let faces = rows[i].indices.map { j -> (SIMD3<Float>, SIMD3<Float>) in
                let n = simd_normalize(simd_cross(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1))) * thick / 2
                return (rows[i][j] + n, rows[i][j] - n)
            }
            return faces.map(\.0) + faces.reversed().map(\.1)
        })
    }

    /// A shape turned round the axle (along x): its profile's (x, radius), from one end to the other;
    /// `hollow`: seen from within.
    mutating func turned(_ profile: [SIMD2<Float>], around: Int = 48, hollow: Bool = false) {
        let rings = profile.map { p in
            (0..<around).map { j in
                let a = 2 * Float.pi * Float(j) / Float(around)
                return SIMD3(p.x, sin(a) * p.y, cos(a) * p.y)
            }
        }
        if hollow { self.hollow(rings) } else { tube(rings, closed: (false, false)) }
    }

    /// A skin seen from within (a duct, a wheel's dish): `tube` turned inside out, open at both ends.
    mutating func hollow(_ rings: [[SIMD3<Float>]]) {
        var skin = MeshBuilder()
        skin.tube(rings, closed: (false, false))
        let base = UInt32(positions.count)
        positions += skin.positions
        normals += skin.normals.map { -$0 }
        uvs += skin.uvs
        for t in stride(from: 0, to: skin.indices.count, by: 3) {
            indices += [base + skin.indices[t], base + skin.indices[t + 2], base + skin.indices[t + 1]]
        }
    }

    /// A bar from `a` to `b`, `width` × `height` across, its ends closed.
    mutating func bar(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ width: Float, _ height: Float, up: SIMD3<Float> = SIMD3(0, 1, 0)) {
        let along = simd_normalize(b - a)
        // Upright: its height is along the car.
        let side = simd_normalize(simd_cross(along, abs(simd_dot(along, up)) > 0.999 ? SIMD3(0, 0, 1) : up))
        let top = simd_cross(side, along)
        tube([a, b].map { p in
            (0..<12).map { j in
                let t = 2 * Float.pi * Float(j) / 12
                return p + side * (cos(t) * width / 2) + top * (sin(t) * height / 2)
            }
        })
    }

    /// A box with rounded edges, `size` across, up and along, its middle at `at`.
    mutating func block(_ size: SIMD3<Float>, _ at: SIMD3<Float>, round: Float = 0.2) {
        let along: [Float] = [-1, -1 + round, 1 - round, 1]
        tube(along.map { z in
            let share: Float = abs(z) == 1 ? 1 - round * 0.6 : 1
            return (0..<24).map { j in
                let t = 2 * Float.pi * (Float(j) + 0.5) / 24
                let (c, s) = (cos(t), sin(t))
                return at + SIMD3(
                    copysign(pow(abs(c), 0.4), c) * size.x / 2 * share, copysign(pow(abs(s), 0.4), s) * size.y / 2 * share, z * size.z / 2)
            }
        })
    }

    /// A flat plate standing along the car: its outline (z, y), seen from every point of it from its
    /// middle; `thick` across, centred at `x`.
    mutating func plate(_ outline: [SIMD2<Float>], x: Float, thick: Float) {
        let middle = outline.reduce(.zero, +) / Float(outline.count)
        func at(_ p: SIMD2<Float>, _ side: Float) -> SIMD3<Float> { SIMD3(x + side * thick / 2, p.y, p.x) }
        for (i, p) in outline.enumerated() {
            let q = outline[(i + 1) % outline.count]
            for side: Float in [-1, 1] {
                let base = UInt32(positions.count)
                positions += [at(middle, side), at(p, side), at(q, side)]
                normals += Array(repeating: SIMD3(side, 0, 0), count: 3)
                uvs += Array(repeating: .zero, count: 3)
                let front = simd_cross(positions[Int(base) + 1] - positions[Int(base)], positions[Int(base) + 2] - positions[Int(base)]).x * side > 0
                indices += front ? [base, base + 1, base + 2] : [base, base + 2, base + 1]
            }
            let edge = q - p
            var out = simd_normalize(SIMD2(edge.y, -edge.x))
            if simd_dot(out, (p + q) / 2 - middle) < 0 { out = -out }
            let n = SIMD3<Float>(0, out.y, out.x)
            quad(at(p, -1), at(p, 1), at(q, -1), at(q, 1), normals: n, n, uv: .zero, .zero, .zero, .zero)
        }
    }
}

/// One cross-section of a skinned body at `z`: its outline's points (x, y), as many in every section.
nonisolated struct Section {
    var z: Float
    /// How far it leans: its point at height y stands `rake` × (y − 0.45) further ahead.
    var rake: Float = 0
    var outline: [SIMD2<Float>]

    /// The rings of a body: smooth round the outline and along the car. `mirrored`: the outlines are
    /// its right half, from the middle of its belly to the middle of its back.
    static func rings(_ sections: [Section], mirrored: Bool, step: Float, fine: Int) -> [[SIMD3<Float>]] {
        let zs = sections.map(\.z)
        let count = sections[0].outline.count
        let rakes = MonotoneCubic(xs: zs, ys: sections.map(\.rake))
        let across = (0..<count).map { k in MonotoneCubic(xs: zs, ys: sections.map { $0.outline[k].x }) }
        let upward = (0..<count).map { k in MonotoneCubic(xs: zs, ys: sections.map { $0.outline[k].y }) }
        // As many rows as it takes, more where two sections stand close together.
        var rows: [Float] = [zs[0]]
        for (a, b) in zip(zs, zs.dropFirst()) {
            let parts = max(4, Int(((b - a) / step).rounded(.up)))
            rows += (1...parts).map { a + (b - a) * Float($0) / Float(parts) }
        }
        return rows.map { z in
            let outline = (0..<count).map { SIMD2(across[$0](z), upward[$0](z)) }
            let rake = rakes(z)
            return rounded(outline, mirrored: mirrored, fine: fine).map { SIMD3($0.x, $0.y, z - rake * ($0.y - 0.45)) }
        }
    }

    /// A smooth closed curve through the outline.
    private static func rounded(_ points: [SIMD2<Float>], mirrored: Bool, fine: Int) -> [SIMD2<Float>] {
        let n = points.count
        func at(_ i: Int) -> SIMD2<Float> {
            guard mirrored else { return points[(i + n) % n] }
            if i < 0 { return SIMD2(-points[-i].x, points[-i].y) }
            if i >= n { return SIMD2(-points[2 * n - 2 - i].x, points[2 * n - 2 - i].y) }
            return points[i]
        }
        var curve: [SIMD2<Float>] = []
        for i in 0..<(mirrored ? n - 1 : n) {
            let (a, b, c, d) = (at(i - 1), at(i), at(i + 1), at(i + 2))
            for k in 0..<fine {
                let t = Float(k) / Float(fine)
                let (t2, t3) = (t * t, t * t * t)
                let (m0, m1) = ((c - a) * 0.42, (d - b) * 0.42)
                let near: SIMD2<Float> = b * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t)
                let far: SIMD2<Float> = c * (3 * t2 - 2 * t3) + m1 * (t3 - t2)
                curve.append(near + far)
            }
        }
        guard mirrored else { return curve }
        curve.append(points[n - 1])
        return curve + curve.dropFirst().dropLast().reversed().map { SIMD2(-$0.x, $0.y) }
    }
}

/// A wing element at one place along its span: the height and place of its leading edge, its chord,
/// how far its tail is turned up (rad), its thickness (a share of the chord).
nonisolated struct Aerofoil {
    var x: Float
    var y: Float
    var z: Float
    var chord: Float
    var angle: Float
    var thick: Float = 0.1
}
