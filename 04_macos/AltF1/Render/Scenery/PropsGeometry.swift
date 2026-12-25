import AltF1Core
import Foundation
import simd

/// A circuit's own props (`CircuitProps`: landmarks, main stands, bridges) as meshes, one per finish
/// (the web's `scenery/props.ts`, from the same data). Every circuit from Melbourne on.
nonisolated extension SceneryGeometry {
    static func addProps(_ parts: inout SceneryParts, _ circuit: CircuitProps, _ ground: (Vec2) -> Double) {
        let signs = SignSheets(circuit)
        for prop in circuit.props {
            let level = prop.level ?? ground(prop.at)
            let frame = placed(SIMD3(Float(prop.at.x), Float(level), Float(prop.at.z)), yaw: Float(prop.yaw))
            let far = prop.far ?? false
            for solid in prop.solids {
                if let spot = signs.spot(solid) { addSign(&parts, solid, frame, spot) } else { add(&parts, solid, frame, circuit, far: far) }
            }
        }
    }

    /// A painted board: its part of the sheet it is drawn on.
    private static func addSign(_ parts: inout SceneryParts, _ solid: CircuitProps.Solid, _ frame: simd_float4x4, _ spot: SignSheets.Spot) {
        guard case let .sign(at, size, yaw, _, _, _, _) = solid else { return }
        let board = frame * placed(SIMD3<Float>(at), yaw: Float(yaw))
        let (w, h) = (Float(size.x) / 2, Float(size.y) / 2)
        let (u0, u1) = (Float(spot.u.lowerBound), Float(spot.u.upperBound))
        let (v0, v1) = (Float(spot.v.lowerBound), Float(spot.v.upperBound))
        parts.edit(.sign(spot.sheet)) {
            $0.face(
                [board.point(SIMD3(-w, -h, 0)), board.point(SIMD3(w, -h, 0)), board.point(SIMD3(w, h, 0)), board.point(SIMD3(-w, h, 0))],
                inside: board.point(SIMD3(0, 0, -1)), uv: [SIMD2(u0, v0), SIMD2(u1, v0), SIMD2(u1, v1), SIMD2(u0, v1)])
        }
    }

    /// Metres per repeat of a finish's pattern (the web's `TILE`).
    private static func tile(_ finish: CircuitProps.Finish) -> Float {
        if let own = finish.tile { return Float(own) * (finish.lit == nil ? 1 : 8) }
        let repeats: Float
        switch finish.pattern ?? .plain {
        case .plain, .screen: repeats = 0
        case .concrete, .panels, .lattice: repeats = 4
        case .glass, .windows: repeats = 3.4
        case .brick, .tiles: repeats = 3
        case .crowd: repeats = 8.8
        case .vitrine: repeats = 2.7
        }
        return repeats * (finish.lit == nil ? 1 : 8)
    }

    private static func add(
        _ parts: inout SceneryParts, _ solid: CircuitProps.Solid, _ frame: simd_float4x4, _ circuit: CircuitProps, far: Bool
    ) {
        func edit(_ name: String, _ change: (inout MeshBuilder, Float) -> Void) {
            guard let finish = circuit.finishes[name] else { return }
            parts.edit(.prop(name, far: far)) { change(&$0, tile(finish)) }
        }
        func world(_ p: SIMD3<Double>) -> SIMD3<Float> { frame.point(SIMD3<Float>(p)) }
        switch solid {
        case .sign: break
        case let .box(finish, at, size, yaw, pitch, roll):
            edit(finish) { mesh, tile in
                mesh.box(
                    frame * placed(SIMD3<Float>(at), yaw: Float(yaw), pitch: Float(pitch), roll: Float(roll), scale: SIMD3<Float>(size)),
                    tile: tile)
            }
        case let .tube(finish, from, to, r0, r1, sides):
            edit(finish) { mesh, tile in
                mesh.tube(world(from), world(to), Float(r0), Float(r1), sides: sides, tile: max(tile, 1))
            }
        case let .prism(finish, roof, ring, bottom, top):
            let outline = ring.map { p -> Vec2 in
                let w = world(SIMD3(p.x, 0, p.y))
                return Vec2(Double(w.x), Double(w.z))
            }
            let base = frame.columns.3.y
            if top > bottom {
                edit(finish) { mesh, tile in
                    let bay = max(tile, 1)
                    mesh.walls(outline, bottom: base + Float(bottom), top: base + Float(top), bay: bay, floor: bay)
                }
            }
            edit(roof ?? finish) { mesh, tile in mesh.polygon(outline, y: base + Float(top), tile: tile) }
        case let .sheet(finish, rows):
            let crowd = circuit.finishes[finish]?.pattern == .crowd
            let points = rows.map { $0.map(world) }
            edit(finish) { mesh, tile in mesh.sheet(points, tile: max(tile, 1), crowd: crowd) }
            guard crowd, !far else { return }
            for r in stride(from: 0, to: points.count - 1, by: 2) where abs(points[r][0].y - points[r + 1][0].y) < 0.1 {
                parts.seats.append(SeatRow(front: points[r], back: points[r + 1], finish: finish))
            }
        }
    }
}

nonisolated extension MeshBuilder {
    /// A round bar from `a` (radius `ra`) to `b` (`rb`), its ends closed; uv in metres / `tile`.
    mutating func tube(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ ra: Float, _ rb: Float, sides: Int, tile: Float) {
        guard simd_distance(a, b) > 1e-5 else { return }
        let axis = simd_normalize(b - a)
        let helper: SIMD3<Float> = abs(axis.y) > 0.9 ? SIMD3(1, 0, 0) : SIMD3(0, 1, 0)
        let u = simd_normalize(simd_cross(helper, axis))
        let w = simd_cross(axis, u)
        func out(_ k: Int) -> SIMD3<Float> {
            let angle = Float(k) / Float(sides) * 2 * .pi
            return u * cos(angle) + w * sin(angle)
        }
        let around = 2 * .pi * max(ra, rb) / tile
        let up = simd_distance(a, b) / tile
        let base = UInt32(positions.count)
        for k in 0...sides {
            let n = out(k)
            positions += [a + n * ra, b + n * rb]
            normals += [n, n]
            let s = Float(k) / Float(sides) * around
            uvs += [SIMD2(s, 0), SIMD2(s, -up)]
        }
        for k in 0..<UInt32(sides) {
            let (i, j) = (base + 2 * k, base + 2 * k + 2)
            indices += [i, j, i + 1, j, j + 1, i + 1]
        }
        if ra > 0 { face((0..<sides).map { a + out($0) * ra }, inside: b, uv: []) }
        if rb > 0 { face((0..<sides).map { b + out($0) * rb }, inside: a, uv: []) }
    }

    /// A curved surface through a grid of points, lit from both sides (each side its own faces): a
    /// canopy, a shell; `crowd`: a row of seats each two rows of points (a tread, a riser).
    mutating func sheet(_ rows: [[SIMD3<Float>]], tile: Float, crowd: Bool) {
        guard rows.count > 1, let cols = rows.first?.count, cols > 1 else { return }
        func at(_ r: Int, _ c: Int) -> SIMD3<Float> { rows[min(rows.count - 1, max(0, r))][min(cols - 1, max(0, c))] }
        var grid: [SIMD3<Float>] = []
        for r in rows.indices {
            for c in 0..<cols {
                let n = simd_cross(at(r, c + 1) - at(r, c - 1), at(r + 1, c) - at(r - 1, c))
                grid.append(simd_length(n) > 1e-6 ? simd_normalize(n) : SIMD3(0, 1, 0))
            }
        }
        if grid.reduce(Float(0), { $0 + $1.y }) < 0 { grid = grid.map { -$0 } }
        for side: Float in [1, -1] {
            let base = positions.count
            var v: Float = 0
            for r in rows.indices {
                if r > 0 { v -= crowd ? 1 / 8 : simd_distance(at(r, cols / 2), at(r - 1, cols / 2)) / tile }
                var u: Float = 0
                for c in 0..<cols {
                    if c > 0 { u += simd_distance(at(r, c), at(r, c - 1)) / tile }
                    positions.append(at(r, c))
                    normals.append(grid[r * cols + c] * side)
                    uvs.append(SIMD2(u, v))
                }
            }
            for r in 0..<(rows.count - 1) {
                for c in 0..<(cols - 1) {
                    let i = base + r * cols + c
                    for (a, b, d) in [(i, i + 1, i + cols), (i + 1, i + cols + 1, i + cols)] {
                        let n = simd_cross(positions[b] - positions[a], positions[d] - positions[a])
                        let front = simd_dot(n, normals[a] + normals[b] + normals[d]) >= 0
                        indices += (front ? [a, b, d] : [a, d, b]).map(UInt32.init)
                    }
                }
            }
        }
    }
}
