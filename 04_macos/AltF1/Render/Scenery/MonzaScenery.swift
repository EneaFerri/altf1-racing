import AltF1Core
import Foundation
import simd

/// Monza's old high-speed oval (the web's `createOldRaceway`): the weathered concrete banking among
/// the trees, on a bridge where it crosses the Grand Prix track.
nonisolated extension SceneryGeometry {
    /// The parapets along the deck (m), a pier under the bridge every this many points (5 m apart).
    private static let parapet: Float = 0.9
    private static let pierEvery = 4
    private static let pierSize: Float = 1.6

    /// The oval's `pieces`, `width` m wide, on the ground: the curve's outside raised by its bank, on an
    /// embankment down to the ground beside the track, on piers over it.
    static func addOldRaceway(
        _ parts: inout SceneryParts, _ track: Track, _ pieces: [CircuitScenery.Raceway], width: Double, _ ground: (Vec2) -> Double,
        _ keepClear: inout [Circle]
    ) {
        for piece in pieces {
            let edges = racewayEdges(piece, width: width, ground)
            keepClear += polylineFootprint(piece.points, r: width / 2 + 4, step: 8)
            parts.edit(.oldConcrete) { deck in
                for i in 0..<(edges.left.count - 1) {
                    let (a, b, c, d) = (edges.left[i], edges.right[i], edges.right[i + 1], edges.left[i + 1])
                    deck.face([a, b, c, d], inside: (a + c) / 2 - SIMD3(0, 5, 0), uv: [])
                }
                for (edge, other) in [(edges.left, edges.right), (edges.right, edges.left)] {
                    for i in 0..<(edge.count - 1) {
                        let (a, b) = (edge[i], edge[i + 1])
                        let up = SIMD3<Float>(0, parapet, 0)
                        // The parapet, both faces and its top.
                        let out = simd_normalize(simd_float3(a.x - other[i].x, 0, a.z - other[i].z)) * 0.3
                        let within = (a + b) / 2 + up / 2 + out / 2
                        deck.face([a, b, b + up, a + up], inside: within, uv: [])
                        deck.face([a + out, b + out, b + out + up, a + out + up], inside: within, uv: [])
                        deck.face([a + up, b + up, b + up + out, a + up + out], inside: within, uv: [])
                        // The embankment under it, not across the track.
                        let (pa, pb) = (Vec2(Double(a.x), Double(a.z)), Vec2(Double(b.x), Double(b.z)))
                        let (ga, gb) = (Float(ground(pa)) - 0.3, Float(ground(pb)) - 0.3)
                        if clearance(track, pa) > 0, clearance(track, pb) > 0 {
                            deck.face(
                                [SIMD3(a.x, ga, a.z) + out, SIMD3(b.x, gb, b.z) + out, b + out, a + out], inside: (a + b) / 2 - out * 4, uv: [])
                        }
                        if piece.height[i] >= 1, i % pierEvery == 0, clearance(track, pa) >= Double(pierSize) {
                            let tall = a.y - ga
                            deck.box(placed(SIMD3(a.x, ga + tall / 2, a.z), scale: SIMD3(pierSize, tall, pierSize)))
                        }
                    }
                }
            }
        }
    }

    /// The deck's two edges: the outside of the bend raised by its bank.
    private static func racewayEdges(
        _ piece: CircuitScenery.Raceway, width: Double, _ ground: (Vec2) -> Double
    ) -> (left: [SIMD3<Float>], right: [SIMD3<Float>]) {
        let points = piece.points
        var left: [SIMD3<Float>] = []
        var right: [SIMD3<Float>] = []
        for (i, p) in points.enumerated() {
            let along = (points[min(points.count - 1, i + 1)] - points[max(0, i - 1)]).normalized
            let n = Vec2(-along.z, along.x)
            let (a, c) = (points[max(0, i - 4)], points[min(points.count - 1, i + 4)])
            // Turning towards +n puts the outside on the other edge.
            let turn = (p.x - a.x) * (c.z - p.z) - (p.z - a.z) * (c.x - p.x)
            let rise = width * sin(piece.bank[i])
            let level = ground(p) + piece.height[i] + 0.12
            let (l, r) = (p - n * (width / 2), p + n * (width / 2))
            left.append(SIMD3(Float(l.x), Float(level + (turn > 0 ? rise : 0)), Float(l.z)))
            right.append(SIMD3(Float(r.x), Float(level + (turn > 0 ? 0 : rise)), Float(r.z)))
        }
        return (left, right)
    }
}
