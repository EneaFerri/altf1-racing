import Foundation
import Testing

@testable import AltF1Core

/// The scenery's pure geometry: triangulation, placement beside the track, the real land.
@Suite struct SceneryTests {
    /// Area of the triangles, and whether each faces up (+Y) with x–z on the ground.
    private func cover(_ ring: [Vec2], _ triangles: [Int]) -> (area: Double, up: Bool) {
        var area = 0.0
        var up = true
        for t in stride(from: 0, to: triangles.count, by: 3) {
            let (a, b, c) = (ring[triangles[t]], ring[triangles[t + 1]], ring[triangles[t + 2]])
            let y = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)
            area += abs(y) / 2
            if y <= 0 { up = false }
        }
        return (area, up)
    }

    @Test func triangulatesAnyRingFacingUp() {
        // An L, both windings: 3 × 1 + 1 × 1 = 4 m².
        let l = [Vec2(0, 0), Vec2(3, 0), Vec2(3, 1), Vec2(1, 1), Vec2(1, 2), Vec2(0, 2)]
        for ring in [l, Array(l.reversed())] {
            let result = cover(ring, triangulate(ring))
            #expect(abs(result.area - 4) < 1e-9)
            #expect(result.up)
        }
    }

    @Test func monacosSceneryLoadsAndStandsBesideTheTrack() throws {
        let (scenery, land) = try CircuitCatalog.scenery("monaco")
        #expect(scenery.city?.count == 326)
        #expect(scenery.city?.contains { $0.landmark == "casino" } == true)
        #expect(scenery.tunnel != nil)
        let track = try buildTrack(CircuitCatalog.definition("monaco"))
        for stand in scenery.stands {
            for box in standPieces(track, stand.footprint, Reach(back: 10.4, roof: 3), pieceLength: 15) {
                #expect(clearance(track, box.front) > 0)
            }
        }
        let landGrid = try #require(land)
        let ground = Ground.onLand(track, landGrid, sea: scenery.sea ?? [])
        // Under the road, the ground is just under it; in the sea, the sea floor.
        let s = track.samples[100]
        #expect(abs(ground(s.position) - (s.height - Ground.drop)) < 1e-9)
        let water = try #require(scenery.sea?.first)
        let wet = water.first { p in insidePolygon(p * 0.999 + water[water.count / 2] * 0.001, water) }
        if let wet { #expect(ground(wet * 0.999 + water[water.count / 2] * 0.001) == Ground.seaFloor) }
    }
}

extension SceneryTests {
    @Test func triangulatesSingaporesBayQuickly() throws {
        let sea = try #require(try CircuitCatalog.scenery("singapore").scenery.sea)
        let clock = ContinuousClock()
        let elapsed = clock.measure {
            for ring in sea {
                let triangles = triangulate(ring)
                #expect(triangles.count >= (ring.count - 3) * 3 - 9)
            }
        }
        #expect(elapsed < .seconds(2))
    }
}

extension SceneryTests {
    @Test func everyCircuitsSceneryDecodes() throws {
        for entry in try CircuitCatalog.entries() {
            let (scenery, land) = try CircuitCatalog.scenery(entry.id)
            #expect(!scenery.stands.isEmpty, "\(entry.id)")
            #expect((land != nil) == entry.elevated, "\(entry.id)")
        }
    }

    /// The circuits with props of their own (Monza and the 2026 season's twelve): every solid's finish
    /// is there, and nothing but the other older ones goes without.
    @Test func propsDecodeWithTheirFinishes() throws {
        let entries = try CircuitCatalog.entries()
        let plain = entries.prefix(13).filter { $0.id != "monza" }
        #expect(try plain.count == 12 && plain.allSatisfy { try CircuitCatalog.props($0.id) == nil })
        // Its kerbs' short blocks of green, white and red.
        #expect(try CircuitCatalog.props("monza")?.kerbBlock == 1.9)
        for entry in entries where !plain.contains(where: { $0.id == entry.id }) {
            let props = try #require(try CircuitCatalog.props(entry.id))
            #expect(!props.props.isEmpty)
            #expect(props.kerbs.count >= 2)
            for solid in props.props.flatMap(\.solids) {
                let used: [String] =
                    switch solid {
                    case let .box(finish, _, _, _, _, _), let .tube(finish, _, _, _, _, _), let .sheet(finish, _): [finish]
                    case let .prism(finish, roof, _, _, _): [finish, roof ?? finish]
                    }
                for name in used { #expect(props.finishes[name] != nil, "\(entry.id): \(name)") }
            }
        }
    }
}

extension SceneryTests {
    @Test func bowlPiecesFaceTheFieldEitherWinding() {
        // A 40 m square field: 3 pieces of ~13 m on each side, every one facing the middle, its
        // front 5 m inside the outline.
        let square = [Vec2(0, 0), Vec2(40, 0), Vec2(40, 40), Vec2(0, 40), Vec2(0, 0)]
        for ring in [square, Array(square.reversed())] {
            let pieces = bowlPieces(ring, pieceLength: 15, depth: 5)
            #expect(pieces.count == 12)
            for piece in pieces {
                let back = piece.front - piece.towardsTrack * piece.depth
                let toMiddle = Vec2(20, 20) - piece.front
                #expect(toMiddle.dot(piece.towardsTrack) > 0)
                #expect(min(back.x, back.z, 40 - back.x, 40 - back.z) < 1e-9)
                #expect(abs(piece.length - 40.0 / 3) < 1e-9)
            }
        }
    }

    @Test func mexicosStadiumsStandOffTheTrack() throws {
        let (scenery, _) = try CircuitCatalog.scenery("mexico")
        let stadiums = try #require(scenery.stadiums)
        #expect(stadiums.count == 2)
        let track = try buildTrack(CircuitCatalog.definition("mexico"))
        let reach = Reach(back: 22, roof: 0)
        for outline in stadiums {
            let pieces = bowlPieces(outline, pieceLength: 15, depth: reach.back).filter { fitsBeside(track, $0, reach) }
            #expect(pieces.count > 20)
            // Their very corners may stand where the wall steps out with the run-off.
            for piece in pieces { #expect(piece.corners.allSatisfy { clearance(track, $0) > -2.5 }) }
        }
    }
}
