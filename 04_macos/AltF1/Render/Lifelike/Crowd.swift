import AltF1Core
import Foundation
import RealityKit
import simd

/// A row of seats, its tread's front and back edges (`SceneryParts.seats`); `finish`: the circuit's
/// own crowd sitting there (`CircuitProps`; nil: a plain stand).
nonisolated struct SeatRow: Sendable {
    var front: [SIMD3<Float>]
    var back: [SIMD3<Float>]
    var finish: String?
}

/// The spectators of a circuit's stands (01_docs/macos.md#lifelike): benches of eight seats
/// and those in them, drawn many times over (instances) along every row; near the camera with
/// their arms and legs, further off as plain figures, very far only as painted on the stand.
@MainActor
final class Crowd {
    let root = Entity()
    private var blocks: [(near: [Entity], far: [Entity], middle: SIMD3<Float>)] = []

    private nonisolated static let seats = 8
    private nonisolated static let pitch: Float = 0.56
    private nonisolated static let kinds = 5
    private nonisolated static let aisle: Float = 0.55
    /// The stands in blocks this wide (m), all their limbs nearer than `closeUp`, none past `sight`.
    private nonisolated static let block: Float = 36
    private static let closeUp: Float = 65
    private static let sight: Float = 420

    init(_ rows: [SeatRow], _ material: (String?) async throws -> CustomMaterial) async throws {
        root.name = "crowd"
        let (benches, places) = await Task.detached {
            ((0..<Self.kinds).map { (Self.bench($0, near: true), Self.bench($0, near: false)) }, Self.places(rows))
        }.value
        var meshes: [(near: MeshResource, far: MeshResource)] = []
        for (i, bench) in benches.enumerated() {
            guard let near = try bench.0.mesh(name: "bench\(i)"), let far = try bench.1.mesh(name: "farBench\(i)") else { return }
            meshes.append((near, far))
        }
        var materials: [String?: CustomMaterial] = [:]
        for (key, kinds) in places {
            if materials[key.finish] == nil { materials[key.finish] = try await material(key.finish) }
            guard let dressed = materials[key.finish] else { continue }
            var bounds = BoundingBox.empty
            for t in kinds.joined() { bounds = bounds.union(SIMD3(t.columns.3.x, t.columns.3.y, t.columns.3.z)) }
            let box = BoundingBox(min: bounds.min - 3, max: bounds.max + 3)
            var (near, far): ([Entity], [Entity]) = ([], [])
            for (kind, place) in kinds.enumerated() where !place.isEmpty {
                let data = try LowLevelInstanceData(instanceCount: place.count)
                data.replaceMutableTransforms { buffer in for (i, t) in place.enumerated() { buffer[i] = t } }
                func entity(_ mesh: MeshResource) throws -> Entity {
                    let entity = ModelEntity(mesh: mesh, materials: [dressed])
                    entity.components.set(try MeshInstancesComponent(mesh: mesh, instances: data, bounds: box))
                    entity.components.set(DynamicLightShadowComponent(castsShadow: false))
                    entity.isEnabled = false
                    root.addChild(entity)
                    return entity
                }
                near.append(try entity(meshes[kind].near))
                far.append(try entity(meshes[kind].far))
            }
            blocks.append((near, far, bounds.center))
        }
    }

    /// Shows each block of seats as closely as it is seen.
    func show(from camera: SIMD3<Float>) {
        for (near, far, middle) in blocks {
            let away = simd_distance(middle, camera)
            for entity in near where entity.isEnabled != (away < Self.closeUp) { entity.isEnabled.toggle() }
            let distant = away >= Self.closeUp && away < Self.sight
            for entity in far where entity.isEnabled != distant { entity.isEnabled.toggle() }
        }
    }

    private nonisolated struct Key: Hashable {
        var finish: String?
        var x: Int
        var z: Int
    }

    /// Where the benches stand, block by block and kind by kind.
    private nonisolated static func places(_ rows: [SeatRow]) -> [Key: [[simd_float4x4]]] {
        var places: [Key: [[simd_float4x4]]] = [:]
        var random = SceneryRandom(91)
        let bench = Float(seats) * pitch
        for row in rows where row.front.count > 1 && row.front.count == row.back.count {
            let line = zip(row.front, row.back).map { ($0 + $1) / 2 }
            var along: [Float] = [0]
            for (a, b) in zip(line, line.dropFirst()) { along.append(along.last! + simd_distance(a, b)) }
            guard let length = along.last, length > bench else { continue }
            func at(_ s: Float, _ points: [SIMD3<Float>]) -> SIMD3<Float> {
                let i = max(1, min(points.count - 1, along.firstIndex { $0 >= s } ?? points.count - 1))
                return simd_mix(points[i - 1], points[i], SIMD3(repeating: (s - along[i - 1]) / max(along[i] - along[i - 1], 1e-4)))
            }
            // As many as fit, the stairs between them.
            let count = Int((length + aisle) / (bench + aisle))
            for k in 0..<count {
                let s = (Float(k) + 0.5) * length / Float(count)
                let p = at(s, line)
                let out = at(s, row.front) - at(s, row.back)
                let key = Key(finish: row.finish, x: Int((p.x / block).rounded(.down)), z: Int((p.z / block).rounded(.down)))
                let kind = Int(random.next() * Double(kinds)) % kinds
                places[key, default: Array(repeating: [], count: kinds)][kind].append(placed(p, yaw: atan2(out.x, out.z)))
            }
        }
        return places
    }

    /// The rows of the crowd's colours (`palette`), a column for each one there.
    private nonisolated enum Tone: Int, CaseIterable { case shirt, skin, hair, trousers, flag, seat }
    private nonisolated static let columns = 64

    /// Eight seats facing +z and who sits in them: some stand, cheer, or hold a flag up.
    private nonisolated static func bench(_ kind: Int, near: Bool) -> MeshBuilder {
        var mesh = MeshBuilder()
        var random = SceneryRandom(300 + kind)
        var flagged = false
        for i in 0..<seats {
            let who = Int(random.next() * Double(columns)) % columns
            let x = (Float(i) - Float(seats - 1) / 2) * pitch
            func paint(_ tone: Tone, _ add: (inout MeshBuilder) -> Void) {
                let from = mesh.positions.count
                add(&mesh)
                let uv = SIMD2((Float(who) + 0.5) / Float(columns), 1 - (Float(tone.rawValue) + 0.5) / Float(Tone.allCases.count))
                mesh.uvs.removeSubrange(from...)
                mesh.uvs += Array(repeating: uv, count: mesh.positions.count - from)
            }
            func block(_ at: SIMD3<Float>, _ size: SIMD3<Float>) -> simd_float4x4 { placed(SIMD3(x, 0, 0) + at, scale: size) }
            paint(.seat) {
                $0.box(block(SIMD3(0, 0.62, -0.24), SIMD3(0.45, 0.42, 0.05)))
                $0.box(block(SIMD3(0, 0.41, -0.04), SIMD3(0.45, 0.05, 0.4)))
            }
            let (empty, mood, build) = (random.next() < 0.1, random.next(), Float(0.94 + random.next() * 0.12))
            if empty { continue }
            let stands = mood < 0.14
            let hip: Float = stands ? 0.88 : 0.46
            let top = hip + 0.52 * build
            let lean = Float(random.next() - 0.3) * 0.16
            let z: Float = stands ? 0.1 : -0.08
            func bar(_ mesh: inout MeshBuilder, _ a: SIMD3<Float>, _ b: SIMD3<Float>, _ w: Float) {
                mesh.bar(SIMD3(x, 0, z) + a, SIMD3(x, 0, z) + b, width: w, height: w)
            }
            guard near else {
                paint(.trousers) {
                    if stands { $0.box(block(SIMD3(0, 0.44, z), SIMD3(0.3, 0.88, 0.18))) } else { $0.box(block(SIMD3(0, 0.3, 0.2), SIMD3(0.34, 0.5, 0.42))) }
                }
                paint(.shirt) { $0.box(block(SIMD3(0, (hip + top) / 2, z + lean / 2), SIMD3(0.44, top - hip, 0.24))) }
                paint(.skin) { $0.box(block(SIMD3(0, top + 0.1, z + lean + 0.02), SIMD3(0.16, 0.2, 0.16))) }
                paint(.hair) { $0.box(block(SIMD3(0, top + 0.21, z + lean), SIMD3(0.19, 0.08, 0.2))) }
                continue
            }
            paint(.trousers) {
                for k: Float in [-0.1, 0.1] {
                    if stands {
                        bar(&$0, SIMD3(k, hip, 0), SIMD3(k * 1.2, 0, 0), 0.15)
                    } else {
                        bar(&$0, SIMD3(k, hip, 0), SIMD3(k * 1.3, hip + 0.03, 0.42), 0.15)
                        bar(&$0, SIMD3(k * 1.3, hip + 0.05, 0.42), SIMD3(k * 1.3, 0.02, 0.4), 0.11)
                    }
                }
            }
            let neck = SIMD3<Float>(0, top, lean)
            paint(.shirt) {
                $0.prism(placed(SIMD3(x, hip - 0.04, z), pitch: atan(lean / 0.52), scale: SIMD3(1, 1, 0.6)), sides: 8, bottom: 0.17, top: 0.215, height: top - hip)
                $0.dome(SIMD3(x, top - 0.045, z + lean), rx: 0.215, ry: 0.07, rz: 0.13)
            }
            paint(.skin) {
                $0.prism(placed(SIMD3(x, top, z + lean)), sides: 6, bottom: 0.05, top: 0.05, height: 0.08)
                $0.prism(placed(SIMD3(x, top + 0.06, z + lean + 0.02)), sides: 8, bottom: 0.065, top: 0.09, height: 0.12)
                $0.dome(SIMD3(x, top + 0.18, z + lean + 0.02), rx: 0.09, ry: 0.09, rz: 0.1)
            }
            paint(.hair) {
                $0.dome(SIMD3(x, top + 0.185, z + lean), rx: 0.1, ry: 0.105, rz: 0.112)
                // A cap's peak.
                if who % 2 == 0 { $0.box(block(SIMD3(0, top + 0.2, z + lean + 0.13), SIMD3(0.15, 0.015, 0.1))) }
            }
            let cheers = mood > 0.86 || (stands && mood > 0.05)
            for k: Float in [-1, 1] {
                let shoulder = neck + SIMD3(k * 0.21, -0.07, 0)
                let elbow = shoulder + (cheers ? SIMD3(k * 0.1, 0.2, 0.08) : SIMD3(k * 0.06, -0.26, 0.05))
                let hand = elbow + (cheers ? SIMD3(k * -0.02, 0.26, 0.06) : SIMD3(-k * 0.12, 0.0, 0.25))
                paint(.shirt) { bar(&$0, shoulder, elbow, 0.09) }
                paint(.skin) { bar(&$0, elbow, hand, 0.065) }
                guard cheers, k > 0, !flagged, kind % 2 == 0 else { continue }
                flagged = true
                paint(.flag) {
                    let foot = SIMD3(x, 0, z) + hand
                    $0.bar(foot - SIMD3(0, 0.1, 0), foot + SIMD3(0, 0.95, 0.1), width: 0.02, height: 0.02)
                    let (a, b) = (foot + SIMD3(0.01, 0.4, 0.05), foot + SIMD3(0.01, 0.93, 0.1))
                    let across = SIMD3<Float>(0.75, -0.04, 0.1)
                    $0.quad(a, b, a + across, b + across, normals: SIMD3(0, 0, 1), SIMD3(0, 0, 1), uv: .zero, .zero, .zero, .zero)
                }
            }
        }
        return mesh
    }

    /// Everyone's colours: shirts, caps and flags mostly the circuit's own (`shirts`), the seats'.
    nonisolated static func palette(seat: SIMD3<Float>, shirts: [SIMD3<Float>]) -> PixelImage {
        let skins: [SIMD3<Float>] = [SIMD3(0.80, 0.60, 0.46), SIMD3(0.66, 0.47, 0.34), SIMD3(0.45, 0.31, 0.22), SIMD3(0.86, 0.68, 0.55)]
        let trousers: [SIMD3<Float>] = [SIMD3(0.16, 0.22, 0.36), SIMD3(0.10, 0.10, 0.12), SIMD3(0.52, 0.46, 0.36), SIMD3(0.24, 0.32, 0.48)]
        let hairs: [SIMD3<Float>] = [SIMD3(0.09, 0.07, 0.06), SIMD3(0.22, 0.14, 0.08), SIMD3(0.42, 0.31, 0.17), SIMD3(0.05, 0.05, 0.05)]
        let plain: [SIMD3<Float>] = [
            SIMD3(0.88, 0.88, 0.86), SIMD3(0.12, 0.13, 0.15), SIMD3(0.62, 0.65, 0.68), SIMD3(0.75, 0.10, 0.10), SIMD3(0.16, 0.27, 0.50),
            SIMD3(0.93, 0.50, 0.12), SIMD3(0.35, 0.40, 0.30),
        ]
        var random = SceneryRandom(41)
        func any(_ colors: [SIMD3<Float>]) -> SIMD3<Float> { colors[Int(random.next() * Double(colors.count)) % colors.count] }
        let own = shirts.isEmpty ? plain : shirts
        let people = (0..<columns).map { who -> [SIMD3<Float>] in
            let shade = Float(0.75 + random.next() * 0.3)
            let shirt = any(random.next() < 0.6 ? own : plain) * shade
            // Those with a peak (`bench`) wear a cap.
            let cap = who % 2 == 0 ? any(random.next() < 0.6 ? own : plain) * shade : any(hairs)
            return [shirt, any(skins), cap, any(trousers) * shade, any(random.next() < 0.5 ? own : plain), seat * Float(0.9 + random.next() * 0.1)]
        }
        return PixelImage.render(columns, Tone.allCases.count) { x, y in SIMD4(people[x][y], 1) }
    }
}
