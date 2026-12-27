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
}
