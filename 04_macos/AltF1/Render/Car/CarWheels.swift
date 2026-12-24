import RealityKit
import simd

/// The car's wheels (01_docs/macos.md#car), the 2026 ones' sizes: 18-inch rims (463 mm at the bead, 496
/// at the lip) under low tyres, narrower at the front: the FIA's front rim is 334 mm wide over its lips,
/// the tyre just past them; the rear one 420 mm. A smooth dark dish covers each rim down to its spokes: ten
/// pairs in front, eight slim ones deep inside behind. Made once per size, their axle along x, their
/// outside towards +x.
@MainActor
enum CarWheels {
    struct Size: Hashable {
        var radius: Float
        var width: Float
    }

    static let front = Size(radius: 0.3525, width: 0.34)
    static let rear = Size(radius: 0.355, width: 0.43)

    /// How far inside the wheel's face its hub stands (m).
    private static let frontHub: Float = 0.014
    private static let rearHub: Float = 0.052

    struct Meshes {
        let tyre, sidewall, rim, cover, nut, duct, looseTread: MeshResource
    }

    private static var made: [Size: Meshes] = [:]

    static func meshes(_ size: Size) -> Meshes? {
        if let meshes = made[size] { return meshes }
        func mesh(_ build: (inout MeshBuilder) -> Void, tangents: ((SIMD3<Float>) -> SIMD3<Float>)? = nil) -> MeshResource? {
            var mesh = MeshBuilder()
            build(&mesh)
            return try? mesh.mesh(name: "wheel", tangents: tangents)
        }
        let half = size.width / 2
        guard
            let tyre = mesh({ tyre(size, &$0) }, tangents: { simd_normalize(SIMD3(0, $0.z, -$0.y)) }), let sidewall = CarTyres.sidewallMesh(width: size.width, radius: size.radius),
            let rim = mesh({ size == front ? frontRim(half, &$0) : rearRim(half, &$0) }),
            let cover = mesh({ dish(half, depth: size == front ? 0.034 : 0.066, hub: size == front ? frontHub : rearHub, &$0) }),
            let nut = mesh({ nut(half, depth: size == front ? frontHub : rearHub, &$0) }),
            let duct = mesh({ duct(half, vanes: size == front ? 2 : 4, &$0) }),
            let looseTread = mesh({ looseTread(size, &$0) })
        else { return nil }
        let meshes = Meshes(tyre: tyre, sidewall: sidewall, rim: rim, cover: cover, nut: nut, duct: duct, looseTread: looseTread)
        made[size] = meshes
        return meshes
    }

    /// Its sidewalls bulge from the rim's edge into round shoulders, the tread nearly flat.
    private static func tyre(_ size: Size, _ mesh: inout MeshBuilder) {
        let (r, half) = (size.radius, size.width / 2)
        let wall = stride(from: Float(0.7), through: 0.955, by: 0.03).map { SIMD2(CarTyres.sidewallBulge($0, half: half), $0 * r) }
        let shoulder = [(Float(0.031), Float(0.972)), (0.041, 0.985), (0.056, 0.993), (0.078, 0.998), (0.11, 1)].map { SIMD2(half - $0.0, $0.1 * r) }
        let right = wall + shoulder
        mesh.turned(right.map { $0 * SIMD2(-1, 1) } + right.reversed(), around: 84)
    }

    /// The lip the tyre sits against, and its twin on the car's side.
    private static func lip(_ half: Float, _ mesh: inout MeshBuilder, down profile: [SIMD2<Float>]) {
        let edge: [SIMD2<Float>] = [SIMD2(half - 0.018, 0.2515), SIMD2(half - 0.007, 0.2505), SIMD2(half - 0.003, 0.2475), SIMD2(half - 0.004, 0.2415), SIMD2(half - 0.012, 0.2365)]
        mesh.turned(edge + profile, around: 72, hollow: true)
        mesh.turned(edge.map { $0 * SIMD2(-1, 1) } + [SIMD2(0.04 - half, 0.231), SIMD2(0.08 - half, 0.229)], around: 48, hollow: true)
    }

    private static func frontRim(_ half: Float, _ mesh: inout MeshBuilder) {
        lip(half, &mesh, down: [SIMD2(half - 0.03, 0.2325), SIMD2(half - 0.08, 0.2305), SIMD2(half - 0.105, 0.228), SIMD2(half - 0.112, 0.22), SIMD2(half - 0.112, 0.04)])
        spokes(half, count: 10, from: SIMD2(0.05, 0.034), to: SIMD2(0.165, 0.066), split: 0.1, width: 0.011, &mesh)
        hub(half, depth: frontHub, &mesh)
    }

    private static func rearRim(_ half: Float, _ mesh: inout MeshBuilder) {
        lip(half, &mesh, down: [
            SIMD2(half - 0.03, 0.2335), SIMD2(half - 0.09, 0.2305), SIMD2(half - 0.15, 0.2275), SIMD2(half - 0.163, 0.2255), SIMD2(half - 0.168, 0.217), SIMD2(half - 0.168, 0.05),
        ])
        spokes(half, count: 8, from: SIMD2(0.05, 0.078), to: SIMD2(0.17, 0.108), split: 0, width: 0.014, &mesh)
        mesh.turned([SIMD2(half - 0.165, 0.076), SIMD2(half - 0.105, 0.074), SIMD2(half - 0.085, 0.068), SIMD2(half - 0.07, 0.056)], around: 40)
        hub(half, depth: rearHub, &mesh)
    }

    /// Spokes `from` near the hub `to` the dish's edge (radius, depth), each in two `split` apart (rad),
    /// thicker at its foot.
    private static func spokes(_ half: Float, count: Int, from: SIMD2<Float>, to: SIMD2<Float>, split: Float, width: Float, _ mesh: inout MeshBuilder) {
        for k in 0..<count {
            let a = 2 * Float.pi * Float(k) / Float(count)
            func at(_ angle: Float, _ p: SIMD2<Float>) -> SIMD3<Float> { SIMD3(half - p.y, sin(angle) * p.x, cos(angle) * p.x) }
            let foot = from + (to - from) * 0.28
            mesh.bar(at(a, from), at(a, foot), split > 0 ? 0.03 : 0.026, 0.026, up: SIMD3(1, 0, 0))
            for side: Float in split > 0 ? [-1, 1] : [0] {
                mesh.bar(at(a + side * split * 0.4, foot - SIMD2(0.012, 0)), at(a + side * split, to), width, 0.02, up: SIMD3(1, 0, 0))
            }
        }
    }

    /// The dish over a rim, smooth down to its edge round the spokes; its fasteners, and the notches of
    /// the bright ring round the hub.
    private static func dish(_ half: Float, depth: Float, hub: Float, _ mesh: inout MeshBuilder) {
        mesh.turned([
            SIMD2(half - 0.019, 0.2345), SIMD2(half - 0.018, 0.231), SIMD2(half - 0.02, 0.222), SIMD2(half - 0.018 - depth * 0.22, 0.205), SIMD2(half - 0.018 - depth * 0.55, 0.183),
            SIMD2(half - 0.018 - depth * 0.85, 0.165), SIMD2(half - 0.018 - depth, 0.155), SIMD2(half - 0.024 - depth, 0.1515), SIMD2(half - 0.05 - depth, 0.151),
        ], around: 72, hollow: true)
        func around(_ count: Int, _ body: (SIMD3<Float>) -> Void) {
            for k in 0..<count {
                let a = 2 * Float.pi * (Float(k) + 0.5) / Float(count)
                body(SIMD3(0, sin(a), cos(a)))
            }
        }
        around(8) { mesh.bar($0 * 0.2235 + SIMD3(half - 0.026, 0, 0), $0 * 0.2235 + SIMD3(half - 0.0165, 0, 0), 0.007, 0.007, up: $0) }
        around(26) { mesh.bar($0 * 0.0605 + SIMD3(half - hub - 0.003, 0, 0), $0 * 0.066 + SIMD3(half - hub - 0.003, 0, 0), 0.0045, 0.004, up: SIMD3(1, 0, 0)) }
    }

    /// The bright ring round the hub and the nut's tip.
    private static func nut(_ half: Float, depth: Float, _ mesh: inout MeshBuilder) {
        let face = half - depth
        mesh.turned([SIMD2(face - 0.012, 0.065), SIMD2(face - 0.005, 0.0645), SIMD2(face - 0.004, 0.0625), SIMD2(face - 0.005, 0.0555), SIMD2(face - 0.014, 0.055)], around: 48)
        mesh.turned([SIMD2(face + 0.002, 0.0185), SIMD2(face + 0.012, 0.0175), SIMD2(face + 0.016, 0.014), SIMD2(face + 0.016, 0.0105), SIMD2(face + 0.004, 0.0085), SIMD2(face + 0.004, 0.001)], around: 24)
    }

    /// The hub's face inside the ring, the nut on it.
    private static func hub(_ half: Float, depth: Float, _ mesh: inout MeshBuilder) {
        let face = half - depth
        mesh.turned([SIMD2(face - 0.05, 0.053), SIMD2(face - 0.015, 0.052), SIMD2(face - 0.011, 0.049), SIMD2(face - 0.012, 0.034), SIMD2(face - 0.009, 0.0325), SIMD2(face + 0.001, 0.0315), SIMD2(face + 0.004, 0.028), SIMD2(face + 0.004, 0.012)], around: 40)
    }

    /// The brakes' drum inside the wheel and its small vanes in the air (it steers, never spins).
    private static func duct(_ half: Float, vanes: Int, _ mesh: inout MeshBuilder) {
        mesh.turned([SIMD2(0.03 - half, 0.226), SIMD2(-0.006 - half, 0.224), SIMD2(-0.022 - half, 0.212), SIMD2(-0.03 - half, 0.18), SIMD2(-0.032 - half, 0.002)], around: 48)
        for k in 0..<vanes {
            let y = (Float(k) - Float(vanes - 1) / 2) * 0.085
            mesh.sheet((0...4).map { i in
                let t = Float(i) / 4
                return (0...2).map { j in SIMD3(-half - 0.028 - 0.026 * Float(j) * (0.6 + 0.4 * t), y + 0.004 * Float(j), -0.13 + 0.26 * t) }
            }, thick: 0.005)
        }
        mesh.block(SIMD3(0.05, 0.13, 0.07), SIMD3(-half - 0.05, 0, 0.09), round: 0.4)
    }

    /// A torn-off tread: an open band 3 cm thick, wider than the rim (`CarDamageLook.looseTreadRadius`),
    /// its outside, inside and both edges.
    private static func looseTread(_ size: Size, _ mesh: inout MeshBuilder) {
        let outer = size.radius * CarDamageLook.looseTreadRadius
        let inner = outer - 0.03
        let half = size.width * 0.425
        mesh.turned([SIMD2(-half, inner), SIMD2(-half, outer), SIMD2(half, outer), SIMD2(half, inner)], around: 40)
        mesh.turned([SIMD2(-half, inner), SIMD2(half, inner)], around: 40, hollow: true)
    }
}
