import AltF1Core
import Foundation
import simd

/// What stands beside a circuit's road (01_docs/macos.md#lifelike): distance boards before
/// the braking points, the marshals' posts with their light panels, the television cameras.
nonisolated extension SceneryGeometry {
    /// Marshals' posts this far apart along the lap (m).
    private static let postSpacing = 330.0
    /// The boards count down to a bend, braked for from at least this much faster (m/s).
    private static let boardDrop = 14.0

    static func addTrackside(
        _ parts: inout SceneryParts, _ track: Track, blocked: [[Vec2]], _ ground: (Vec2) -> Double, _ keepClear: inout [Circle]
    ) {
        let bends = brakingPoints(track)
        for bend in bends { addBrakeBoards(&parts, track, bend) }
        let areas = blocked.map(polygonBounds)
        /// A spot `gap` m behind the wall there, if nothing stands on it.
        func free(_ sample: Int, _ k: Double, gap: Double, room: Double) -> Vec2? {
            let s = track.samples[sample]
            let side: TrackSide = k > 0 ? .right : .left
            let p = s.position + s.normal * (k * (s.halfWidth + runoffAt(track, side, sample) + gap))
            guard clearance(track, p) > gap - 0.6, !keepClear.contains(where: { Vec2($0.x, $0.z).distance(to: p) < $0.r + room }) else { return nil }
            for (ring, b) in zip(blocked, areas)
            where p.x > b.minX - room && p.x < b.maxX + room && p.z > b.minZ - room && p.z < b.maxZ + room && insidePolygon(p, ring) { return nil }
            return p
        }
        func stand(_ p: Vec2, _ sample: Int, room: Double, _ add: (simd_float4x4) -> Void) {
            let s = track.samples[sample]
            keepClear += polylineFootprint([p], r: room)
            // Facing the cars as they come.
            add(placed(SIMD3(Float(p.x), Float(ground(p)), Float(p.z)), yaw: Float(atan2(-s.tangent.x, -s.tangent.z))))
        }
        // Cameras first, outside the slowest bends: they pick their view.
        for bend in bends.sorted(by: { $0.speed < $1.speed }).prefix(8) {
            let k: Double = track.samples[bend.apex].curvature > 0 ? -1 : 1
            let n = track.samples.count
            for d in 0..<12 {
                let i = (bend.apex + d * 3) % n
                guard let p = free(i, k, gap: 3.2, room: 2) else { continue }
                stand(p, i, room: 3) { addCameraTower(&parts, $0, out: Float(k)) }
                break
            }
        }
        var last = -postSpacing
        for (i, s) in track.samples.enumerated() where s.distance - last >= postSpacing {
            for k in [1.0, -1.0] {
                guard let p = free(i, k, gap: 1.9, room: 1.4) else { continue }
                last = s.distance
                stand(p, i, room: 2.6) { addMarshalPost(&parts, $0, out: Float(k)) }
                break
            }
        }
    }

    /// A bend braked for: where the cars turn in, its slowest point (samples), the speed there (m/s).
    private struct Bend {
        var turnIn: Double
        var apex: Int
        var speed: Double
        var length: Double
    }

    private static func brakingPoints(_ track: Track) -> [Bend] {
        let speed = buildBotPlan(track, .baseline, .baseline(.medium)).speed
        let n = speed.count
        // From a fast point on, so that no braking is cut in two by the line.
        let start = speed.indices.max { speed[$0] < speed[$1] } ?? 0
        var bends: [Bend] = []
        var i = 0
        while i < n {
            let from = (start + i) % n
            guard speed[(from + 1) % n] < speed[from] - 0.05 else {
                i += 1
                continue
            }
            var j = i
            while j < n, speed[(start + j + 1) % n] < speed[(start + j) % n] + 0.02 { j += 1 }
            let apex = (start + j) % n
            let length = Double(j - i) * track.length / Double(n)
            if speed[from] - speed[apex] > boardDrop, length > 45 {
                bends.append(Bend(turnIn: track.samples[apex].distance - 6, apex: apex, speed: speed[apex], length: length))
            }
            i = j + 1
        }
        return bends
    }

    /// The boards 200, 150, 100 and 50 m before a bend, on its outside, inside the barrier.
    private static func addBrakeBoards(_ parts: inout SceneryParts, _ track: Track, _ bend: Bend) {
        let n = track.samples.count
        let k: Double = track.samples[bend.apex].curvature > 0 ? -1 : 1
        let side: TrackSide = k > 0 ? .right : .left
        for (row, metres) in [200.0, 150, 100, 50].enumerated() where metres < bend.length + 60 {
            let at = (bend.turnIn - metres + track.length).truncatingRemainder(dividingBy: track.length)
            let i = Int(at / track.length * Double(n)) % n
            let s = track.samples[i]
            let runoff = runoffAt(track, side, i)
            // On a street circuit, up on the wall; else on its own legs.
            let onWall = runoff < 4
            let out = k * (s.halfWidth + runoff - (onWall ? 0.25 : 1.3))
            let p = s.position + s.normal * out
            guard abs(locateOnTrack(track, p).lateral) > s.halfWidth else { continue }
            let foot: Float = onWall ? 1.2 : 0.75
            let frame = placed(
                SIMD3(Float(p.x), Float(surfaceHeight(s, out)), Float(p.z)), yaw: Float(atan2(-s.tangent.x, -s.tangent.z)))
            let (w, h): (Float, Float) = (0.5, 0.36)
            func at_(_ x: Float, _ y: Float, _ z: Float) -> SIMD3<Float> {
                let v = frame * SIMD4(x, y, z, 1)
                return SIMD3(v.x, v.y, v.z)
            }
            let facing = SIMD3(Float(-s.tangent.x), 0, Float(-s.tangent.z))
            // The picture's rows run down, V up.
            let (v0, v1) = (1 - Float(row) / 4 - 0.004, 1 - Float(row + 1) / 4 + 0.004)
            parts[.brakeBoard].quad(
                at_(-w, foot, 0.03), at_(-w, foot + 2 * h, 0.03), at_(w, foot, 0.03), at_(w, foot + 2 * h, 0.03), normals: facing, facing,
                uv: SIMD2(0, v1), SIMD2(0, v0), SIMD2(1, v1), SIMD2(1, v0))
            parts[.pitSteel].box(frame * placed(SIMD3(0, foot + h, 0), scale: SIMD3(2 * w + 0.05, 2 * h + 0.05, 0.04)))
            for x: Float in [-0.35, 0.35] {
                parts[.pitSteel].box(frame * placed(SIMD3(x, (foot + h) / 2, -0.04), scale: SIMD3(0.05, foot + h, 0.05)))
            }
        }
    }

    /// A marshals' post: a deck behind the barrier under a white canopy, its light panel (dark: the
    /// track is clear), two marshals in orange, extinguishers and brooms.
    private static func addMarshalPost(_ parts: inout SceneryParts, _ frame: simd_float4x4, out: Float) {
        parts[.pitSteel].box(frame * placed(SIMD3(0, -0.2, 0), scale: SIMD3(2.4, 0.9, 2.4)))
        for (x, z) in [(-1.1, -1.1), (1.1, -1.1), (-1.1, 1.1), (1.1, 1.1)] as [(Float, Float)] {
            parts[.pitSteel].box(frame * placed(SIMD3(x, 1.45, z), scale: SIMD3(0.06, 2.4, 0.06)))
        }
        parts[.marshalWhite].pyramid(frame * placed(SIMD3(0, 2.62, 0), yaw: .pi / 4), sides: 4, radius: 1.85, height: 0.5)
        parts[.marshalWhite].box(frame * placed(SIMD3(0, 2.55, 0), scale: SIMD3(2.6, 0.18, 2.6)))
        // The panel, on its own mast at the road's side of the deck, towards the oncoming cars.
        let edge = -out * 1.45
        parts[.pitSteel].box(frame * placed(SIMD3(edge, 1.2, 1.3), scale: SIMD3(0.09, 2.9, 0.09)))
        parts[.pitBlack].box(frame * placed(SIMD3(edge, 2.95, 1.36), scale: SIMD3(1.15, 0.85, 0.12)))
        parts[.lightPanel].box(frame * placed(SIMD3(edge, 2.95, 1.43), scale: SIMD3(1.02, 0.72, 0.02)), tile: 0.24)
        let kit = PitScenery.marshals
        PitScenery.addMechanic(&parts, frame * placed(SIMD3(-out * 0.6, 0.25, 0.55), yaw: .pi - out * 0.5), .stand, .nothing, kit: kit)
        PitScenery.addMechanic(&parts, frame * placed(SIMD3(out * 0.35, 0.25, -0.35), yaw: .pi - out * 1.2), .stand, .nothing, kit: kit)
        for x: Float in [0.7, 0.92] {
            parts[.extinguisher].prism(frame * placed(SIMD3(out * x, 0.25, 0.8)), sides: 9, bottom: 0.09, top: 0.09, height: 0.5)
            parts[.pitBlack].box(frame * placed(SIMD3(out * x, 0.8, 0.84), scale: SIMD3(0.05, 0.1, 0.14)))
        }
    }

    /// A television tower: scaffolding, a camera on its head and the one who works it.
    private static func addCameraTower(_ parts: inout SceneryParts, _ frame: simd_float4x4, out: Float) {
        let (deck, half): (Float, Float) = (3.6, 1.05)
        func p(_ x: Float, _ y: Float, _ z: Float) -> SIMD3<Float> {
            let v = frame * SIMD4(x, y, z, 1)
            return SIMD3(v.x, v.y, v.z)
        }
        parts.edit(.pitSteel) { steel in
            let corners: [(Float, Float)] = [(-half, -half), (half, -half), (half, half), (-half, half)]
            for (i, c) in corners.enumerated() {
                let d = corners[(i + 1) % 4]
                steel.bar(p(c.0, -0.6, c.1), p(c.0, deck + 1.05, c.1), width: 0.06, height: 0.06)
                for y: Float in [0.3, 1.9, deck, deck + 0.55, deck + 1.05] { steel.bar(p(c.0, y, c.1), p(d.0, y, d.1), width: 0.05, height: 0.05) }
                steel.bar(p(c.0, 0.3, c.1), p(d.0, 1.9, d.1), width: 0.04, height: 0.04)
                steel.bar(p(d.0, 1.9, d.1), p(c.0, deck, c.1), width: 0.04, height: 0.04)
            }
            steel.box(frame * placed(SIMD3(0, deck, 0), scale: SIMD3(2.1, 0.08, 2.1)))
        }
        // The camera looks up the road, the operator behind it.
        let head = frame * placed(SIMD3(-out * 0.3, deck, 0.45), yaw: -out * 0.35)
        parts.edit(.pitBlack) { black in
            black.prism(head * placed(SIMD3(0, 0, 0)), sides: 6, bottom: 0.28, top: 0.05, height: 1.15)
            black.box(head * placed(SIMD3(0, 1.32, 0), scale: SIMD3(0.24, 0.3, 0.55)))
            black.box(head * placed(SIMD3(0, 1.32, 0.55), scale: SIMD3(0.2, 0.2, 0.6)))
            black.box(head * placed(SIMD3(0, 1.36, 0.88), scale: SIMD3(0.28, 0.26, 0.12)))
        }
        PitScenery.addMechanic(&parts, head * placed(SIMD3(0.05, 0.04, -0.65), yaw: .pi), .stand, .nothing, kit: Teams.all.count)
    }
}
