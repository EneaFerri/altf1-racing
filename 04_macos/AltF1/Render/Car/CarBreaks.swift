import RealityKit
import simd

/// Where the bodywork breaks (01_docs/macos.md#damage): the car's shapes cut in two along a ragged
/// line, the splinters and the bare inside a break shows, how a bit comes to lie, and the chips that fly.
nonisolated extension MeshBuilder {
    /// A number of its own for `i`, 0…1: the same break on every car.
    static func chance(_ i: Int, _ seed: Int) -> Float {
        var h = UInt32(truncatingIfNeeded: i &* 374_761_393 &+ seed &* 668_265_263)
        h = (h ^ (h >> 13)) &* 1_274_126_177
        return Float((h ^ (h >> 16)) & 0xFFFF) / 65535
    }

    /// How far a torn edge strays at `t` along it (m): uneven teeth, `deep` at most either way.
    static func tooth(_ t: Float, deep: Float, seed: Int) -> Float {
        let at = t / 0.026
        let i = Int(at.rounded(.down))
        func height(_ i: Int) -> Float { (i % 2 == 0 ? 1 : -1) * (0.25 + 0.75 * chance(i, seed)) * deep }
        return height(i) + (height(i + 1) - height(i)) * (at - Float(i))
    }

    /// One side of a cut: its skin, and what shows only once the other side is gone.
    struct Broken {
        var skin = MeshBuilder()
        /// The inside near the edge and the splinters that stick out of it.
        var fray = MeshBuilder()
    }

    /// This skin cut in two where `depth` (about metres) is 0: what is left where it is negative, what goes
    /// where it is positive. `towards`: the way from the first to the second.
    func broken(towards: SIMD3<Float>, seed: Int, depth: (SIMD3<Float>) -> Float) -> (stays: Broken, goes: Broken) {
        var sides = [Broken(), Broken()]
        var moved = [[UInt32]](repeating: [UInt32](repeating: .max, count: positions.count), count: 2)
        let depths = positions.map(depth)
        typealias Point = (p: SIMD3<Float>, n: SIMD3<Float>, uv: SIMD2<Float>)
        func point(_ i: Int) -> Point { (positions[i], normals[i], uvs[i]) }
        func add(_ v: Point, to side: Int) -> UInt32 {
            sides[side].skin.positions.append(v.p)
            sides[side].skin.normals.append(v.n)
            sides[side].skin.uvs.append(v.uv)
            return UInt32(sides[side].skin.positions.count - 1)
        }
        func kept(_ i: Int, _ side: Int) -> UInt32 {
            if moved[side][i] == .max { moved[side][i] = add(point(i), to: side) }
            return moved[side][i]
        }
        /// The skin seen from within, just under it.
        func line(_ corners: [Point], _ side: Int) {
            let base = UInt32(sides[side].fray.positions.count)
            for c in corners.reversed() {
                sides[side].fray.positions.append(c.p - c.n * 0.0008)
                sides[side].fray.normals.append(-c.n)
                sides[side].fray.uvs.append(.zero)
            }
            for k in 1..<UInt32(max(2, corners.count - 1)) { sides[side].fray.indices += [base, base + k, base + k + 1] }
        }
        var cuts = 0
        for t in stride(from: 0, to: indices.count, by: 3) {
            let tri = (0..<3).map { Int(indices[t + $0]) }
            let over = tri.map { depths[$0] > 0 }
            if over[0] == over[1], over[1] == over[2] {
                let side = over[0] ? 1 : 0
                sides[side].skin.indices += tri.map { kept($0, side) }
                if tri.contains(where: { abs(depths[$0]) < 0.07 }) { line(tri.map(point), side) }
                continue
            }
            // Round the triangle: each corner to its side, each crossing to both.
            var faces: [[UInt32]] = [[], []]
            var corners: [[Point]] = [[], []]
            var edge: [Point] = []
            for k in 0..<3 {
                let (i, j) = (tri[k], tri[(k + 1) % 3])
                let side = depths[i] > 0 ? 1 : 0
                faces[side].append(kept(i, side))
                corners[side].append(point(i))
                guard (depths[i] > 0) != (depths[j] > 0) else { continue }
                let s = depths[i] / (depths[i] - depths[j])
                let mix: Point = (
                    positions[i] + (positions[j] - positions[i]) * s, simd_normalize(normals[i] + (normals[j] - normals[i]) * s + SIMD3(0, 1e-6, 0)),
                    uvs[i] + (uvs[j] - uvs[i]) * s
                )
                for side in 0...1 {
                    faces[side].append(add(mix, to: side))
                    corners[side].append(mix)
                }
                edge.append(mix)
            }
            for side in 0...1 {
                for k in 1..<(faces[side].count - 1) { sides[side].skin.indices += [faces[side][0], faces[side][k], faces[side][k + 1]] }
                line(corners[side], side)
            }
            if edge.count == 2, simd_distance(edge[0].p, edge[1].p) > 1e-4 {
                cuts += 1
                sides[0].fray.splinter(edge[0].p, edge[1].p, towards: towards, normal: edge[0].n, seed: seed &+ cuts)
                sides[1].fray.splinter(edge[0].p, edge[1].p, towards: -towards, normal: edge[0].n, seed: seed &- cuts)
            }
        }
        return (sides[0], sides[1])
    }

    /// A few torn fibres out of the edge a–b, seen from both sides.
    private mutating func splinter(_ a: SIMD3<Float>, _ b: SIMD3<Float>, towards: SIMD3<Float>, normal: SIMD3<Float>, seed: Int) {
        let count = max(1, Int(simd_distance(a, b) / 0.007))
        for k in 0..<min(count, 8) {
            let (long, lean, lift) = (Self.chance(k, seed), Self.chance(k + 31, seed) - 0.5, Self.chance(k + 67, seed) - 0.5)
            guard long > 0.3 else { continue }
            let (from, to) = (a + (b - a) * Float(k) / Float(count), a + (b - a) * Float(k + 1) / Float(count))
            let tip = (from + to) / 2 + towards * (0.004 + 0.034 * long * long * long) + (b - a) * lean + normal * (lift * 0.02)
            for (points, n) in [([from, to, tip], normal), ([to, from, tip], -normal)] {
                let base = UInt32(positions.count)
                positions += points
                normals += [n, n, n]
                uvs += [.zero, .zero, .zero]
                indices += [base, base + 1, base + 2]
            }
        }
    }

    /// `count` points spread over `points`, the farthest from `mount` first: a break's bits form round them.
    static func sites(_ count: Int, in points: [SIMD3<Float>], from mount: SIMD3<Float>) -> [SIMD3<Float>] {
        let some = stride(from: 0, to: points.count, by: max(1, points.count / 600)).map { points[$0] }
        var near = some.map { _ in Float.infinity }
        var sites: [SIMD3<Float>] = []
        var next = some.indices.max { simd_distance(some[$0], mount) < simd_distance(some[$1], mount) }
        while let i = next, sites.count < count {
            sites.append(some[i])
            for k in some.indices { near[k] = min(near[k], simd_distance(some[k], some[i])) }
            next = near.indices.max { near[$0] < near[$1] }
        }
        return sites.sorted { simd_distance($0, mount) > simd_distance($1, mount) }
    }

    /// How a broken bit lies: its middle, the turn that puts its thin side on its own Y, half its size so.
    struct Lie {
        var middle = SIMD3<Float>.zero
        var turn = simd_quatf(angle: 0, axis: SIMD3(0, 1, 0))
        var half = SIMD3<Float>.zero
    }

    var lie: Lie {
        guard !isEmpty else { return Lie() }
        // Its thin side: the way most of its surface faces.
        var facing = simd_float3x3()
        for t in stride(from: 0, to: indices.count, by: 3) {
            let (a, b, c) = (positions[Int(indices[t])], positions[Int(indices[t + 1])], positions[Int(indices[t + 2])])
            let n = simd_cross(b - a, c - a)
            let area = simd_length(n)
            if area > 1e-9 { facing += simd_float3x3(columns: (n * n.x, n * n.y, n * n.z)) * (1 / area) }
        }
        var thin = SIMD3<Float>(0.31, 0.83, 0.47)
        for _ in 0..<24 {
            let next = facing * thin
            guard simd_length(next) > 1e-12 else { break }
            thin = simd_normalize(next)
        }
        let turn = simd_quatf(from: SIMD3(0, 1, 0), to: thin.y < 0 ? -thin : thin)
        let back = turn.inverse
        var (low, high) = (SIMD3<Float>(repeating: .infinity), SIMD3<Float>(repeating: -.infinity))
        for p in positions {
            let q = back.act(p)
            (low, high) = (simd_min(low, q), simd_max(high, q))
        }
        return Lie(middle: turn.act((low + high) / 2), turn: turn, half: (high - low) / 2)
    }

    /// A chip off a panel: a bent, ragged plate about 1 m across lying flat, `thick` for its size.
    static func chip(_ seed: Int, thick: Float) -> MeshBuilder {
        let corners = 5 + Int(chance(1, seed) * 4)
        let long = 0.45 + 0.55 * chance(2, seed)
        let bend = 0.25 * (chance(3, seed) - 0.3)
        let outline = (0..<corners).map { k -> SIMD2<Float> in
            let a = 2 * Float.pi * (Float(k) + 0.7 * (chance(k + 10, seed) - 0.5)) / Float(corners)
            let r = 0.5 * (0.45 + 0.55 * chance(k + 30, seed))
            return SIMD2(cos(a) * r, sin(a) * r * long)
        }
        var mesh = MeshBuilder()
        func at(_ p: SIMD2<Float>, _ side: Float) -> SIMD3<Float> { SIMD3(p.x, bend * (p.x * p.x * 2 - 0.12) + side * thick / 2, p.y) }
        for k in 0..<corners {
            let (p, q) = (outline[k], outline[(k + 1) % corners])
            for side: Float in [-1, 1] {
                let base = UInt32(mesh.positions.count)
                mesh.positions += [at(.zero, side), at(p, side), at(q, side)]
                mesh.normals += [p * 0, p, q].map { simd_normalize(SIMD3(-4 * bend * $0.x, 1, 0) * side) }
                mesh.uvs += [.zero, .zero, .zero]
                mesh.indices += side > 0 ? [base, base + 2, base + 1] : [base, base + 1, base + 2]
            }
            let out = simd_normalize(SIMD3(q.y - p.y, 0, p.x - q.x))
            mesh.quad(at(p, -1), at(p, 1), at(q, -1), at(q, 1), normals: out, out, uv: .zero, .zero, .zero, .zero)
        }
        return mesh
    }
}
