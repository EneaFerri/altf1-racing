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
        #expect(scenery.city?.count == 327)
        #expect(scenery.city?.contains { $0.landmark == "casino" } == true)
        // The passage before Portier, and the tunnel, open to the harbour on its left.
        #expect(scenery.tunnels?.count == 2 && scenery.tunnels?.first?.gallery == nil)
        #expect(scenery.tunnels?.last?.gallery?.side == .left)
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
            // Città Studi has none: they are the real streets of a university town.
            #expect(scenery.stands.isEmpty == (entry.id == "cittaStudi"), "\(entry.id)")
            #expect((land != nil) == entry.elevated, "\(entry.id)")
        }
    }

    /// The circuits with props of their own: every solid's finish is there, and nothing but a few of the
    /// older ones goes without. Jeddah's are only paint.
    @Test func propsDecodeWithTheirFinishes() throws {
        let entries = try CircuitCatalog.entries()
        let plain = entries.filter { ["mexico", "lasVegas", "baku", "lusail", "spa", "miami"].contains($0.id) }
        #expect(try plain.count == 6 && plain.allSatisfy { try CircuitCatalog.props($0.id) == nil })
        // Barcelona's green kerbs, on the outside of turns 5 and 7.
        #expect(try CircuitCatalog.props("barcelona")?.kerbStretches?.map(\.side) == [.right, .right])
        // Monaco's pit lane: red tarmac, open before its garages.
        #expect(try CircuitCatalog.props("monaco")?.pitLane?.garages.before == 60)
        // Monza's kerbs' short blocks of green, white and red.
        #expect(try CircuitCatalog.props("monza")?.kerbBlock == 1.9)
        // Jeddah's run-offs: each mural along its own stretch, its bands from the road outwards.
        let murals = try #require(try CircuitCatalog.props("jeddah")?.murals)
        #expect(murals.count == 25)
        for mural in murals {
            #expect(0 <= mural.from && mural.from < mural.to && mural.to <= 1)
            #expect(!mural.bands.isEmpty && zip(mural.bands, mural.bands.dropFirst()).allSatisfy { $0.to < $1.to })
        }
        // Singapore's run-offs: bands that swoop, as many edges at every mark.
        let swept = try #require(try CircuitCatalog.props("singapore")?.murals).filter { $0.sweep != nil }
        #expect(swept.count > 10 && swept.allSatisfy { mural in mural.sweep!.allSatisfy { $0.count == mural.bands.count + 1 } })
        let halfway = CircuitProps.Mural.edges([[0.2, 1, 4], [0.4, 3, 10]], at: 0.3)
        #expect(zip(halfway, [2, 7]).allSatisfy { abs($0 - $1) < 1e-9 })
        #expect(CircuitProps.Mural.edges([[0.2, 1, 4], [0.4, 3, 10]], at: 0.9) == [3, 10])
        for entry in entries where !plain.contains(where: { $0.id == entry.id }) {
            let props = try #require(try CircuitCatalog.props(entry.id))
            #expect(props.props.isEmpty == (entry.id == "jeddah"))
            #expect(props.kerbs.count >= 2)
            for solid in props.props.flatMap(\.solids) {
                let used: [String] =
                    switch solid {
                    case let .box(finish, _, _, _, _, _), let .tube(finish, _, _, _, _, _), let .sheet(finish, _): [finish]
                    case let .prism(finish, roof, _, _, _): [finish, roof ?? finish]
                    case .sign: []
                    }
                for name in used { #expect(props.finishes[name] != nil, "\(entry.id): \(name)") }
            }
        }
    }
}

extension SceneryTests {
    /// Piacenza's shop signs: each on a place of its own, the same board (Astrua's two) shared.
    @Test func signsShareTheirSheets() throws {
        let props = try #require(try CircuitCatalog.props("piacenza"))
        let sheets = SignSheets(props)
        let signs = props.props.flatMap(\.solids).filter { if case .sign = $0 { true } else { false } }
        #expect(sheets.boards.contains { $0.text == "Bardini Cioccolateria" })
        #expect(sheets.boards.count > 300 && sheets.boards.count <= signs.count)
        #expect(sheets.count == (sheets.boards.count + 167) / 168)
        for solid in signs {
            let spot = try #require(sheets.spot(solid))
            #expect(spot.sheet < sheets.count)
            #expect(spot.u.lowerBound >= 0 && spot.u.upperBound <= 1 && spot.v.lowerBound >= 0 && spot.v.upperBound <= 1)
        }
        #expect(sheets.spot(.sheet(finish: "", rows: [])) == nil)
    }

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

    /// A town's tiled roofs (the web's `roofs.test.ts`): the same slope in from every side.
    @Test func hippedRoofsRiseTheSameFromEverySide() throws {
        let block = [Vec2(0, 0), Vec2(20, 0), Vec2(20, 10), Vec2(0, 10)]
        for ring in [block, Array(block.reversed())] {
            let roof = try #require(HipRoof(over: ring))
            for p in roof.inner {
                let reach = min(p.x, 20 - p.x)
                #expect(reach > 2)
                #expect(abs(min(p.z, 10 - p.z) - reach) < 1e-9)
                #expect(abs(roof.rise - reach * 0.42) < 1e-9)
            }
        }
        #expect(HipRoof(over: [Vec2(0, 0), Vec2(30, 0.2), Vec2(0, 0.4)]) == nil)
    }

    /// Lawns (the web's `lawns.test.ts`): in the ground's planes, their whole area once, facing up.
    @Test func lawnsLieInTheGround() {
        var grid = Ground.Grid(minX: 0, minZ: 0, cell: 8, cols: 11, rows: 11, heights: Array(repeating: 0, count: 121))
        for i in 0..<121 { grid.heights[i] = Double((i * 37) % 11) * 0.1 }
        let lawn = [Vec2(10, 12), Vec2(61, 12), Vec2(61, 50), Vec2(10, 50)]
        for ring in [lawn, Array(lawn.reversed())] {
            let corners = Lawns.triangles(grid, [ring])
            var area = 0.0
            for k in stride(from: 0, to: corners.count, by: 3) {
                let (a, b, c) = (corners[k], corners[k + 1], corners[k + 2])
                let up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)
                #expect(up >= -1e-9)
                area += up / 2
            }
            #expect(abs(area - 51 * 38) < 1e-3)
            #expect(corners.allSatisfy { abs(grid.height(Vec2($0.x, $0.z))! - $0.y) < 1e-6 })
        }
    }

    /// Piacenza's moats: never higher than the land, at their level inside.
    @Test func moatsAreDugInTheLand() {
        let ring = [Vec2(0, 0), Vec2(10, 0), Vec2(10, 10), Vec2(0, 10)]
        let ground = Ground.withMoats({ $0.x }, [.init(level: 4, ring: ring)])
        #expect(ground(Vec2(8, 5)) == 4)
        #expect(ground(Vec2(2, 5)) == 2)
        #expect(ground(Vec2(20, 5)) == 20)
    }

    /// Città Studi: its streets keep their level over the tunnel; the court lies at the road's own.
    @Test func streetsRunOverTheSunkenRoad() throws {
        let (scenery, land) = try CircuitCatalog.scenery("cittaStudi")
        let dip = try #require(scenery.dip)
        let track = try buildTrack(CircuitCatalog.definition("cittaStudi"))
        let streets = Ground.onLand(Ground.under(bridge: dip.from...dip.to, of: track), try #require(land), sea: [])
        let ground = Ground.withCourts(streets, track, dip)
        let road = track.samples.filter { $0.distance >= dip.from * track.length && $0.distance <= dip.to * track.length }
        let court = try #require(road.map(\.height).min())
        #expect(abs(ground(Vec2(-262, -326)) - court) < 0.6)
        #expect(ground(Vec2(-250, -263)) - court > 4)
        #expect(ground(Vec2(-250, -263)) == streets(Vec2(-250, -263)))
    }
}
