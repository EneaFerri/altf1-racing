import AltF1Core
import Foundation
import simd

/// Silverstone's Wing (X.5i; the web's `createSilverstoneWing`): the pit and paddock building on the
/// Hamilton Straight, after the owner's photo, on OSM's footprint (01_docs/themes.md).
nonisolated extension SceneryGeometry {
    /// A Silverstone pit building at least this long is the Wing (m); the others are plain garages.
    static let wingLength = 150.0
    /// Its garages' and glass floors' heights, the roof's least height and how much it sweeps up
    /// towards the tower, its front edge's lift, overhang and thickness (m); roof segments.
    private static let wingGarages: Float = 6
    private static let wingBody: Float = 14
    private static let wingRoof: Float = 17
    private static let wingSweep: Float = 12
    private static let wingLift: Float = 3
    private static let wingOverhang: Float = 5
    private static let wingThickness: Float = 1.2
    private static let wingSegments = 24
    /// Red trusses under the roof's front edge, this far apart (m).
    private static let wingTruss: Float = 40
    /// The media tower: its width along the building and its height (m; OSM: 30 m).
    private static let wingTower: Float = 34
    private static let wingTowerHeight: Float = 32
    /// The tower's chequered panels: one texture repeat (4 × 4 panels) every this many metres.
    private static let wingPanels: Float = 6

    /// The Wing on footprint `box`, standing at height `y`: garages on the ground floor, two glass
    /// floors above, under its wing-shaped roof (dark on top, white beneath, a red edge, held by red
    /// trusses), which sweeps up to the dark chequered media tower at the Club end (upstream).
    static func addSilverstoneWing(_ parts: inout SceneryParts, _ track: Track, _ box: Footprint, y: Float) {
        let yaw = atan2(box.towardsTrack.x, box.towardsTrack.z)
        // The model's +x (`placed`'s yaw) against the lap's direction beside it: the tower upstream.
        let tangent = locateOnTrack(track, box.front).tangent
        let downstream = cos(yaw) * tangent.x - sin(yaw) * tangent.z > 0
        let towerEnd: Float = downstream ? -1 : 1
        let frame = placed(SIMD3(Float(box.front.x), y, Float(box.front.z)), yaw: Float(yaw))
        func at(_ x: Float, _ y: Float, _ z: Float) -> SIMD3<Float> {
            let v = frame * SIMD4(x, y, z, 1)
            return SIMD3(v.x, v.y, v.z)
        }
        let length = Float(box.length)
        let depth = Float(max(20, box.depth))
        let half = length / 2

        // Garages and the glass floors above them; cladding from the floors up to the roof.
        parts[.pitConcrete].box(
            frame * placed(SIMD3(0, wingGarages / 2, -depth / 2), scale: SIMD3(length, wingGarages, depth)), tile: 4)
        parts[.pitGarage].box(frame * placed(SIMD3(0, 2.6, 0.03), scale: SIMD3(length - 1, 5, 0.05)), tile: 6)
        let floors = wingBody - wingGarages
        parts[.wingGlass].box(
            frame * placed(SIMD3(0, wingGarages + floors / 2, -depth / 2 - 1), scale: SIMD3(length, floors, depth - 2)),
            tile: 4)
        let fill = wingRoof - wingBody
        parts[.wingCladding].box(
            frame * placed(SIMD3(0, wingBody + fill / 2, -depth / 2 - 1), scale: SIMD3(length, fill, depth - 2)), tile: 3)

        // The roof: a thin wing, its front edge higher than its back, rising towards the tower end.
        func rise(_ x: Float) -> Float { wingRoof + wingSweep * pow((towerEnd * x + half) / length, 3) }
        let front = wingOverhang
        let back = -depth - 2
        let t = wingThickness
        for i in 0..<wingSegments {
            let x0 = -half + length * Float(i) / Float(wingSegments)
            let x1 = -half + length * Float(i + 1) / Float(wingSegments)
            let (f0, f1) = (rise(x0) + wingLift, rise(x1) + wingLift)
            let (b0, b1) = (rise(x0), rise(x1))
            let mid = ((x0 + x1) / 2, (f0 + b0) / 2, (front + back) / 2)
            parts[.wingRoof].face(
                [at(x0, f0, front), at(x1, f1, front), at(x1, b1, back), at(x0, b0, back)],
                inside: at(mid.0, mid.1 - t, mid.2), uv: [])
            parts[.wingSoffit].face(
                [at(x0, f0 - t, front), at(x1, f1 - t, front), at(x1, b1 - t, back), at(x0, b0 - t, back)],
                inside: at(mid.0, mid.1, mid.2), uv: [])
            parts[.wingRed].face(
                [at(x0, f0 - t, front), at(x1, f1 - t, front), at(x1, f1, front), at(x0, f0, front)],
                inside: at(mid.0, mid.1, mid.2), uv: [])
            parts[.wingRoof].face(
                [at(x0, b0 - t, back), at(x1, b1 - t, back), at(x1, b1, back), at(x0, b0, back)],
                inside: at(mid.0, mid.1, mid.2), uv: [])
        }

        // Red trusses under the roof's front edge, leaning as the real ones.
        var x = -half + wingTruss / 2
        while x < half {
            let height = rise(x) + wingLift - t - wingBody
            parts[.wingRed].box(
                frame * placed(SIMD3(x, wingBody + height / 2, front - 1), roll: 0.25, scale: SIMD3(0.6, height, 0.6)))
            x += wingTruss
        }

        // The media tower: a dark chequered wedge, its top sloping up to the roof's tip.
        let x0 = towerEnd * (half - wingTower)
        let x1 = towerEnd * half
        let (z0, z1) = (-depth + 2, Float(-2))
        let (low, high) = (wingTowerHeight * 0.72, wingTowerHeight)
        let profile: [(Float, Float)] = [(x0, 0), (x1, 0), (x1, high), (x0, low)]
        let centre = at((x0 + x1) / 2, high / 2, (z0 + z1) / 2)
        func uv(_ u: Float, _ v: Float) -> SIMD2<Float> { SIMD2(u / wingPanels, -v / wingPanels) }
        for z in [z0, z1] {
            parts[.wingTower].face(profile.map { at($0.0, $0.1, z) }, inside: centre, uv: profile.map { uv($0.0, $0.1) })
        }
        for k in 0..<profile.count {
            let (a, b) = (profile[k], profile[(k + 1) % profile.count])
            let run = hypot(b.0 - a.0, b.1 - a.1)
            parts[.wingTower].face(
                [at(a.0, a.1, z0), at(b.0, b.1, z0), at(b.0, b.1, z1), at(a.0, a.1, z1)], inside: centre,
                uv: [uv(0, 0), uv(run, 0), uv(run, z1 - z0), uv(0, z1 - z0)])
        }
    }
}
