import AltF1Core
import RealityKit
import simd

/// Grass blades standing beside the road: one small
/// tuft, drawn many times over (instances) along the edges, only in the stretches near the camera.
@MainActor
final class Turf {
    let root = Entity()
    private var stretches: [(near: Entity, far: Entity, middle: SIMD3<Float>)] = []

    /// A tuft's side (m), how far from the road they reach, and how far from the camera they show.
    private nonisolated static let side: Float = 0.5
    private nonisolated static let reach = 4.5
    private nonisolated static let stretch = 40.0
    private static let sight: Float = 62
    /// The stretches nearer than this have all their blades, the others a few, wider.
    private static let closeUp: Float = 30

    init(_ track: Track, _ material: CustomMaterial) async throws {
        root.name = "turf"
        let blades = GraphicsQuality.current.blades
        let (full, thin, places) = await Task.detached {
            (Self.tuft(blades, width: 1), Self.tuft(blades / 4, width: 1.8), Self.places(track))
        }.value
        guard let near = try full.mesh(name: "tuft"), let far = try thin.mesh(name: "farTuft") else { return }
        for place in places where !place.isEmpty {
            let data = try LowLevelInstanceData(instanceCount: place.count)
            data.replaceMutableTransforms { buffer in for (i, t) in place.enumerated() { buffer[i] = t } }
            let points = place.map { SIMD3($0.columns.3.x, $0.columns.3.y, $0.columns.3.z) }
            let bounds = points.reduce(BoundingBox.empty) { $0.union($1) }
            func entity(_ mesh: MeshResource) throws -> Entity {
                let entity = ModelEntity(mesh: mesh, materials: [material])
                entity.components.set(
                    try MeshInstancesComponent(mesh: mesh, instances: data, bounds: BoundingBox(min: bounds.min - 1, max: bounds.max + 1)))
                entity.components.set(DynamicLightShadowComponent(castsShadow: false))
                entity.isEnabled = false
                root.addChild(entity)
                return entity
            }
            stretches.append((try entity(near), try entity(far), bounds.center))
        }
    }

    /// Shows the stretches near the camera.
    func show(from camera: SIMD3<Float>) {
        for (near, far, middle) in stretches {
            let away = simd_distance(middle, camera)
            let (full, thin) = (away < Self.closeUp, away >= Self.closeUp && away < Self.sight)
            if near.isEnabled != full { near.isEnabled = full }
            if far.isEnabled != thin { far.isEnabled = thin }
        }
    }

    /// Its blades, each a leaning sliver; U: its own number, V: 0 at its foot … 1 at its tip.
    private nonisolated static func tuft(_ blades: Int, width: Float) -> MeshBuilder {
        var mesh = MeshBuilder()
        var random = SceneryRandom(77)
        for _ in 0..<blades {
            let foot = SIMD3(Float(random.next() - 0.5) * side * 1.15, -0.01, Float(random.next() - 0.5) * side * 1.15)
            let a = Float(random.next()) * 2 * .pi
            let across = SIMD3(cos(a), 0, sin(a)) * Float(0.0022 + random.next() * 0.0022) * width
            let height = Float(0.03 + random.next() * random.next() * 0.06)
            let lean = Float(random.next()) * 2 * .pi
            let tip = foot + SIMD3(cos(lean) * height * 0.55, height, sin(lean) * height * 0.55)
            let base = UInt32(mesh.positions.count)
            mesh.positions += [foot - across, foot + across, tip]
            // Lit as the ground they stand on.
            mesh.normals += Array(repeating: simd_normalize(SIMD3(cos(lean) * 0.25, 1, sin(lean) * 0.25)), count: 3)
            let each = Float(random.next())
            mesh.uvs += [SIMD2(each, 0), SIMD2(each + 0.01, 0), SIMD2(each, 1)]
            mesh.indices += [base, base + 1, base + 2]
        }
        return mesh
    }

    /// Where the tufts stand, stretch by stretch: on the grass beside the road, thinner further out.
    private nonisolated static func places(_ track: Track) -> [[simd_float4x4]] {
        var stretches = Array(repeating: [simd_float4x4](), count: Int(track.length / stretch) * 2 + 2)
        var random = SceneryRandom(78)
        let n = track.samples.count
        for (k, side) in [(-1.0, TrackSide.left), (1.0, .right)] {
            let info = track.sides[side]
            for i in 0..<n {
                let (s, next) = (track.samples[i], track.samples[(i + 1) % n])
                let span = (i + 1 == n ? track.length : next.distance) - s.distance
                var from = info.kerb[i] == .none ? 0.3 : track.kerbOutset + 0.15
                // The run-off's first grass.
                guard let bands = info.bands?[i], let band = bands.firstIndex(where: { $0.kind == .grass }) else { continue }
                let grass = runoffBandSpan(track, side, i, band: band, at: i)
                from = max(from, band > 0 ? grass.from + 0.1 : 0)
                let width = min(from + reach, grass.to - (band == bands.count - 1 ? 0.4 : 0.1))
                guard width > from else { continue }
                let share = span / Double(Self.side) * (width - from) / Double(Self.side) * 0.8
                for _ in 0..<Int(share + random.next()) {
                    let t = random.next()
                    let out = from + (width - from) * random.next()
                    if random.next() < (out - from) / reach * 0.5 { continue }
                    let half = s.halfWidth + (next.halfWidth - s.halfWidth) * t
                    let p = s.position + (next.position - s.position) * t + s.normal * (k * (half + out))
                    let (a, b) = (surfaceHeight(s, k * (half + out)), surfaceHeight(next, k * (half + out)))
                    let y = a + (b - a) * t
                    let size = Float(0.7 + random.next() * 0.6)
                    let index = min(stretches.count / 2 - 1, Int(s.distance / stretch)) * 2 + (k > 0 ? 1 : 0)
                    stretches[index].append(
                        placed(
                            SIMD3(Float(p.x), Float(y) + 0.005, Float(p.z)), yaw: Float(random.next()) * 2 * .pi,
                            scale: SIMD3(1, size, 1)))
                }
            }
        }
        return stretches
    }
}
