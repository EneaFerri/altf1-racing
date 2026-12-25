import Foundation

/// Tiled roofs over a town's real footprints (the web's `scenery/roofs.ts`; Piacenza's). Pure.
public struct HipRoof: Sendable {
    /// The slopes' upper edge: one point for each of the outline's, `rise` m over the eaves.
    public let inner: [Vec2]
    public let rise: Double

    /// How far in from the eaves the slopes reach at most (m), and how much they rise per metre.
    private static let slopeReach = 4.5
    private static let slope = 0.42
    /// The reach as a share of area / perimeter (a long block's ridge is at 2).
    private static let reachShare = 1.5

    /// The slopes of a hipped roof over `ring`: its outline moved in by the same distance all round.
    /// Nil where no such outline exists (a footprint with too short sides): its roof stays flat.
    public init?(over ring: [Vec2]) {
        var area = 0.0
        var perimeter = 0.0
        for (i, a) in ring.enumerated() {
            let b = ring[(i + 1) % ring.count]
            area += (a.x * b.z - b.x * a.z) / 2
            perimeter += a.distance(to: b)
        }
        guard perimeter > 0, area != 0 else { return nil }
        let most = min(Self.slopeReach, Self.reachShare * abs(area) / perimeter)
        for reach in [most, most / 2, most / 4] {
            if let inner = Self.inset(ring, area > 0 ? reach : -reach) {
                self.inner = inner
                rise = reach * Self.slope
                return
            }
        }
        return nil
    }

    /// `ring` moved in by `by` (its sign: the ring's winding); nil if a side turned round or vanished,
    /// or a sharp corner's point left the house.
    private static func inset(_ ring: [Vec2], _ by: Double) -> [Vec2]? {
        let n = ring.count
        let sides = ring.indices.map { i -> Vec2 in
            let (a, b) = (ring[i], ring[(i + 1) % n])
            return (b - a) * (1 / a.distance(to: b))
        }
        var inner: [Vec2] = []
        for (i, p) in ring.enumerated() {
            let (a, b) = (sides[(i - 1 + n) % n], sides[i])
            // Both sides' lines moved in: the corner goes along their bisector.
            let k = 1 + a.dot(b)
            guard k >= 0.15 else { return nil }
            inner.append(Vec2(p.x + (-a.z - b.z) * by / k, p.z + (a.x + b.x) * by / k))
        }
        let sound = ring.indices.allSatisfy { i in (inner[(i + 1) % n] - inner[i]).dot(sides[i]) > 0.05 }
        return sound && inner.allSatisfy { insidePolygon($0, ring) } ? inner : nil
    }
}
