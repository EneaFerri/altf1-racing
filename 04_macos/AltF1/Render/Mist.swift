import AltF1Core
import Foundation
import RealityKit
import simd

/// What hangs in the air behind the cars: the spray off a wet track, tyre smoke, dust, steam. Every puff a
/// card facing the camera, all in one mesh, furthest first. Not RealityKit's own particles: those
/// write their depth, whole squares of it, and the film pass (`RaceFilm`) takes them for solid.
@MainActor
final class Mist {
    enum Kind { case spray, smoke, dust, steam }

    private struct Puff {
        var place: SIMD3<Float>
        var velocity: SIMD3<Float>
        /// The road's height under it.
        var ground: Float
        var age: Float = 0
        var life: Float
        /// Its size when thrown up and how much it has grown at its end (m).
        var size: Float
        var grown: Float
        var turn: Float
        var colour: SIMD3<Float>
        var opacity: Float
        var damping: Float
        var fall: Float
    }

    /// How a kind of puff is thrown up and dies away.
    private struct Look {
        /// Its opacity, seconds, first and last size (m).
        let opacity: Float, life: Float, size: Float, grown: Float
        /// How much of the car's speed it is dragged along by, how fast it rises and scatters (m/s).
        let dragged: Float, rise: Float, scatter: Float
        /// How quickly the air stops it (1/s), how it falls (m/s²; negative: it rises).
        let damping: Float, fall: Float
        /// Half the width it comes from and how far behind the car's middle (m).
        let halfWidth: Float, behind: Float
    }

    private static func look(_ kind: Kind) -> Look {
        switch kind {
        case .spray:
            Look(opacity: 0.34, life: 1.5, size: 0.55, grown: 3.6, dragged: 0.34, rise: 2.6, scatter: 1.1, damping: 1.7, fall: 0.9, halfWidth: 0.85, behind: 2.2)
        case .smoke:
            Look(opacity: 0.22, life: 1.7, size: 0.35, grown: 2.3, dragged: 0.12, rise: 0.8, scatter: 0.7, damping: 2, fall: -0.35, halfWidth: 0.85, behind: 1.75)
        case .dust:
            Look(opacity: 0.34, life: 1.6, size: 0.35, grown: 2.6, dragged: 0.2, rise: 1.3, scatter: 0.9, damping: 2, fall: 0.2, halfWidth: 0.9, behind: 1.75)
        case .steam:
            Look(opacity: 0.2, life: 1.3, size: 0.22, grown: 1.7, dragged: 0.45, rise: 1.5, scatter: 0.4, damping: 1.4, fall: -0.7, halfWidth: 0.12, behind: -0.1)
        }
    }

    /// The most puffs in the air at once.
    private static let capacity = 1200
    /// Cars further than this from the camera throw nothing up (m).
    private static let reach: Float = 320
    /// Position, texture coordinates, the road's height under it, colour and opacity.
    private static let stride = 11

    let entity = Entity()
    private var puffs: [Puff] = []
    private var mesh: LowLevelMesh?
    private var model: ModelEntity?
    private var eye = SIMD3<Float>.zero

    /// `rate` puffs a second thrown up behind the car at `pose`, `side` m right of its middle, for
    /// `seconds`; `owed`: the fraction of one left over from the last frame.
    func throwUp(_ kind: Kind, rate: Float, behind pose: CarPose, side: Float = 0, colour: SIMD3<Float>, seconds: Float, owed: inout Float) {
        let look = Self.look(kind)
        let middle = pose.worldPosition
        guard rate > 0, simd_distance(middle, eye) < Self.reach else {
            owed = 0
            return
        }
        owed += rate * seconds
        let ahead = Vec2.forward(pose.heading)
        let forward = SIMD3(Float(ahead.x), Float(tan(pose.pitch)), Float(ahead.z))
        let right = SIMD3(-forward.z, 0, forward.x)
        let speed = Float(pose.forwardSpeed)
        func any(_ range: Float) -> Float { .random(in: -range...range) }
        func about(_ low: Float, _ high: Float) -> Float { .random(in: low...high) }
        while owed >= 1 {
            owed -= 1
            guard puffs.count < Self.capacity else { continue }
            // Anywhere along the way of this frame: no gaps in the trail at speed.
            let back = look.behind + speed * seconds * about(0, 1)
            let place = middle - forward * back + right * (side + any(look.halfWidth))
            puffs.append(
                Puff(
                    place: place + SIMD3(0, kind == .steam ? 0.55 : 0.2, 0),
                    velocity: forward * speed * look.dragged * about(0.6, 1.3) + right * any(look.scatter)
                        + SIMD3(0, look.rise * about(0.4, 1.3), 0),
                    ground: place.y, life: look.life * about(0.7, 1.3), size: look.size * about(0.7, 1.4),
                    grown: look.grown * about(0.7, 1.3), turn: about(0, 2 * .pi), colour: colour,
                    opacity: look.opacity * about(0.6, 1.2), damping: look.damping, fall: look.fall))
        }
    }

    /// `count` puffs at once round `place`, moving at `velocity`: a crash's dust, a tyre bursting.
    func burst(_ kind: Kind, _ count: Int, at place: SIMD3<Float>, velocity: SIMD3<Float>, spread: Float, ground: Float, colour: SIMD3<Float>) {
        guard simd_distance(place, eye) < Self.reach else { return }
        let look = Self.look(kind)
        func any(_ range: Float) -> Float { .random(in: -range...range) }
        func about(_ low: Float, _ high: Float) -> Float { .random(in: low...high) }
        for _ in 0..<max(0, min(count, Self.capacity - puffs.count)) {
            puffs.append(
                Puff(
                    place: place + SIMD3(any(0.3), any(0.15), any(0.3)),
                    velocity: velocity * about(0.3, 1) + SIMD3(any(spread), about(0, spread) * 0.7, any(spread)), ground: ground,
                    life: look.life * about(0.7, 1.4), size: look.size * about(0.8, 1.8), grown: look.grown * about(0.7, 1.3), turn: about(0, 2 * .pi),
                    colour: colour, opacity: look.opacity * about(0.6, 1.2), damping: look.damping, fall: look.fall))
        }
    }

    /// One frame: the puffs drift, spread and thin out, and turn to the camera. `light`: how bright
    /// the air is.
    func update(camera: simd_float4x4, light: Float, seconds: Float) {
        eye = SIMD3(camera.columns.3.x, camera.columns.3.y, camera.columns.3.z)
        for i in puffs.indices {
            puffs[i].age += seconds
            puffs[i].velocity *= exp(-puffs[i].damping * seconds)
            puffs[i].velocity.y -= puffs[i].fall * seconds
            puffs[i].place += puffs[i].velocity * seconds
            puffs[i].turn += seconds * 0.25
        }
        puffs.removeAll { $0.age >= $0.life }
        guard !puffs.isEmpty || model?.isEnabled == true else { return }
        guard let mesh = mesh ?? make() else { return }
        model?.isEnabled = !puffs.isEmpty
        let across = SIMD3(camera.columns.0.x, camera.columns.0.y, camera.columns.0.z)
        let up = SIMD3(camera.columns.1.x, camera.columns.1.y, camera.columns.1.z)
        let order = puffs.map { simd_distance_squared($0.place, eye) }.enumerated().sorted { $0.element > $1.element }
        mesh.replaceUnsafeMutableBytes(bufferIndex: 0) { bytes in
            let out = bytes.bindMemory(to: Float.self)
            var at = 0
            func put(_ values: Float...) {
                for value in values {
                    out[at] = value
                    at += 1
                }
            }
            for (i, squared) in order {
                let puff = puffs[i]
                let share = puff.age / puff.life
                let size = puff.size + (puff.grown - puff.size) * share.squareRoot()
                // In quickly, out slowly; gone where the camera would be inside it.
                var opacity = puff.opacity * min(1, puff.age * 9) * (1 - share) * (1 - share)
                opacity *= min(1, max(0, (squared.squareRoot() - size * 0.5) / 2.5))
                let (c, s) = (cos(puff.turn) * size / 2, sin(puff.turn) * size / 2)
                let place = SIMD3(puff.place.x, max(puff.place.y, puff.ground + size * 0.22), puff.place.z)
                for (x, y) in [(Float(-1), Float(-1)), (1, -1), (1, 1), (-1, 1)] {
                    let p = place + across * (x * c - y * s) + up * (x * s + y * c)
                    put(p.x, p.y, p.z, x * 0.5 + 0.5, y * 0.5 + 0.5, puff.ground, 0)
                    put(puff.colour.x * light, puff.colour.y * light, puff.colour.z * light, opacity)
                }
            }
        }
        mesh.parts.replaceAll([
            .init(indexCount: puffs.count * 6, topology: .triangle, bounds: BoundingBox(min: eye - 600, max: eye + 600))
        ])
    }

    /// The mesh and its material, the first time there is something to show.
    private func make() -> LowLevelMesh? {
        let float = MemoryLayout<Float>.stride
        let descriptor = LowLevelMesh.Descriptor(
            vertexCapacity: Self.capacity * 4,
            vertexAttributes: [
                .init(semantic: .position, format: .float3, offset: 0), .init(semantic: .uv0, format: .float2, offset: 3 * float),
                .init(semantic: .uv1, format: .float2, offset: 5 * float), .init(semantic: .color, format: .float4, offset: 7 * float),
            ],
            vertexLayouts: [.init(bufferIndex: 0, bufferStride: Self.stride * float)], indexCapacity: Self.capacity * 6)
        guard let made = try? LowLevelMesh(descriptor: descriptor), let resource = try? MeshResource(from: made),
            let material = try? LifelikeMaterials.mist(Self.wisp())
        else { return nil }
        made.withUnsafeMutableIndices { bytes in
            let out = bytes.bindMemory(to: UInt32.self)
            for i in 0..<Self.capacity {
                for (k, corner) in [0, 1, 2, 0, 2, 3].enumerated() { out[i * 6 + k] = UInt32(i * 4 + corner) }
            }
        }
        let shown = ModelEntity(mesh: resource, materials: [material])
        shown.components.set(DynamicLightShadowComponent(castsShadow: false))
        entity.addChild(shown)
        (mesh, model) = (made, shown)
        return made
    }

    /// A puff's shape: a ball of folds, thin and ragged at its edge.
    private static func wisp() throws -> TextureResource {
        typealias T = ProceduralTextures
        let size = 128
        let image = PixelImage.render(size, size) { x, y in
            let p = (SIMD2(Float(x), Float(y)) + 0.5) / Float(size) * 2 - 1
            let folds = T.fbm(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, period: 5, octaves: 4, seed: 71)
            let edge = max(0, 1 - simd_length(p) * (0.98 + folds * 0.35))
            return T.gray(min(1, edge * (0.35 + folds * 1.5)))
        }
        return try TextureResource(image: image.cgImage, options: .init(semantic: .raw))
    }
}
