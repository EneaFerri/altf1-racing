import Foundation

/// Grass on a paved town's ground (the web's `scenery/lawns.ts`; Piacenza's moats and gardens): its
/// outlines cut along the ground's own triangles, so that both lie in the same planes. Pure.
public enum Lawns {
    /// A corner on the ground: x, height, z.
    public typealias Corner = SIMD3<Double>

    /// Pieces smaller than this are left out (m²).
    private static let leastArea = 0.01

    /// Triangles of the ground inside `rings`, three corners each, counter-clockwise from above.
    public static func triangles(_ grid: Ground.Grid, _ rings: [[Vec2]]) -> [Corner] {
        var out: [Corner] = []
        func corner(_ c: Int, _ r: Int) -> Corner {
            Corner(grid.minX + Double(c) * grid.cell, grid.heights[r * grid.cols + c], grid.minZ + Double(r) * grid.cell)
        }
        func cells(_ from: Double, _ to: Double, _ min0: Double, _ count: Int) -> Range<Int> {
            let first = max(0, Int(((from - min0) / grid.cell).rounded(.down)))
            let last = min(count - 2, Int(((to - min0) / grid.cell).rounded(.down)))
            return first..<max(first, last + 1)
        }
        for ring in rings where ring.count >= 3 {
            let b = polygonBounds(ring)
            for r in cells(b.minZ, b.maxZ, grid.minZ, grid.rows) {
                // The row's strip of the outline first: each of its triangles then has little to cut.
                let z = grid.minZ + Double(r) * grid.cell
                let strip = cut(cut(ring, 0, 1, -z), 0, -1, z + grid.cell)
                if strip.count < 3 { continue }
                for c in cells(b.minX, b.maxX, grid.minX, grid.cols) {
                    // The ground's two triangles: the same split as `Grid.triangle`.
                    let (p, q, s, t) = (corner(c, r), corner(c + 1, r), corner(c + 1, r + 1), corner(c, r + 1))
                    out += inside(strip, p, s, q)
                    out += inside(strip, p, t, s)
                }
            }
        }
        return out
    }

    /// The part of `ring` over one of the ground's triangles, lying in it.
    private static func inside(_ ring: [Vec2], _ a: Corner, _ b: Corner, _ c: Corner) -> [Corner] {
        var piece = ring
        for (p, q) in [(a, b), (b, c), (c, a)] {
            // Its corners run so that its inside is on this side of each edge.
            let (nx, nz) = (q.z - p.z, p.x - q.x)
            piece = cut(piece, nx, nz, -(p.x * nx + p.z * nz))
            if piece.count < 3 { return [] }
        }
        guard abs(area(piece)) >= leastArea else { return [] }
        // The plane through the triangle: y = a.y + u·(x - a.x) + v·(z - a.z).
        let (e, f) = (b - a, c - a)
        let d = e.x * f.z - f.x * e.z
        let u = (e.y * f.z - f.y * e.z) / d
        let v = (e.x * f.y - f.x * e.y) / d
        let faces = triangulate(piece)
        var out: [Corner] = []
        for k in stride(from: 0, to: faces.count, by: 3) {
            let corners = faces[k..<k + 3].map { piece[$0] }
            // A hollow outline cut in two pieces keeps a seam between them: nothing over it.
            let middle = (corners[0] + corners[1] + corners[2]) * (1.0 / 3)
            guard insidePolygon(middle, ring) else { continue }
            out += corners.map { Corner($0.x, a.y + u * ($0.x - a.x) + v * ($0.z - a.z), $0.z) }
        }
        return out
    }

    /// The part of `ring` where `nx·x + nz·z + d` ≥ 0 (Sutherland–Hodgman).
    private static func cut(_ ring: [Vec2], _ nx: Double, _ nz: Double, _ d: Double) -> [Vec2] {
        var out: [Vec2] = []
        for (i, p) in ring.enumerated() {
            let q = ring[(i + 1) % ring.count]
            let (a, b) = (nx * p.x + nz * p.z + d, nx * q.x + nz * q.z + d)
            if a >= 0 { out.append(p) }
            if (a >= 0) != (b >= 0) { out.append(p + (q - p) * (a / (a - b))) }
        }
        return out
    }

    /// Signed area (m²).
    static func area(_ ring: [Vec2]) -> Double {
        ring.indices.reduce(0) { sum, i in
            let (p, q) = (ring[i], ring[(i + 1) % ring.count])
            return sum + (p.x * q.z - q.x * p.z) / 2
        }
    }
}
