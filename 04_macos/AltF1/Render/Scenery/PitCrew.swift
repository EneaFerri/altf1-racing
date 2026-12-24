import AltF1Core
import Foundation
import simd

/// The pit lane: the town cleared off the real drivable lane, the garages behind the boxes under
/// the circuit's own pit building and, in the Grand Prix, each box's overhead gantry and its crew
/// standing round the car's spot (after the owner's photo of a stop). Static and visual only.
nonisolated enum PitScenery {
    /// Town buildings stay this far beyond the lane's edges (m).
    private static let laneMargin = 3.0
    /// The garages: their front this far beyond the lane's edge (a walkway), deep (m).
    private static let garageGap = 1.5
    private static let garageDepth = 12.0
    /// Shallower where a road passes close behind (Monaco, between the straight and the harbour): this
    /// clear of its walls (m); with less room than the least depth, none.
    private static let roadBehind = 1.0
    private static let leastDepth = 5.0
    /// Along the lane, each box's garage (m): the boxes are 20 m apart.
    private static let garageLength = 20.4

    /// The ground no town building may stand on: the lane (with its entry and exit) and the garages.
    struct Clearance {
        var lane: [Circle]
        var garages: [[Vec2]]
    }

    static func clearance(_ lane: Track) -> Clearance {
        Clearance(lane: pitLaneFootprint(lane, margin: laneMargin), garages: boxes(lane).map(\.garage))
    }

    /// Whether a footprint touches the cleared ground: its outline (every 2 m) or the lane through it.
    static func blocks(_ ring: [Vec2], _ clear: Clearance) -> Bool {
        guard ring.count >= 3 else { return false }
        var outline: [Vec2] = []
        for i in 0..<ring.count {
            let (a, b) = (ring[i], ring[(i + 1) % ring.count])
            let steps = max(1, Int((a.distance(to: b) / 2).rounded(.up)))
            for k in 0..<steps { outline.append(a.lerp(to: b, Double(k) / Double(steps))) }
        }
        if outline.contains(where: { p in clear.lane.contains { hypot(p.x - $0.x, p.z - $0.z) < $0.r } }) { return true }
        if clear.lane.contains(where: { insidePolygon(Vec2($0.x, $0.z), ring) }) { return true }
        return clear.garages.contains { garage in
            outline.contains { insidePolygon($0, garage) } || garage.contains { insidePolygon($0, ring) }
        }
    }

    /// One box: where the car stands, the side its garage is on (+1 its right), the lane's edge
    /// that side (m from the spot), the garage's footprint.
    private struct Box {
        var index: Int
        var spot: Vec2
        var heading: Double
        var garageSide: Double
        var edge: Double
        /// Empty: no room for one.
        var garage: [Vec2]
        var depth: Double
    }

    private static func boxes(_ track: Track) -> [Box] {
        guard let lane = track.routes.first(where: \.pit), let rules = lane.pitRules else { return [] }
        let p = PitParams.baseline
        return rules.boxes.indices.map { index -> Box in
            let (spot, heading) = boxSpot(lane, index, p)
            let along = rules.boxes[index]
            let s = lane.samples.first { $0.distance >= along } ?? lane.samples[0]
            let side: Double = (s.normal * rules.garageSide).dot(Vec2.right(heading)) >= 0 ? 1 : -1
            let edge = s.halfWidth * (1 - p.boxSide)
            func at(_ ahead: Double, _ across: Double) -> Vec2 { Vec2.toWorld(spot, heading, ahead: ahead, side: side * across) }
            let (front, half) = (edge + garageGap, garageLength / 2)
            var depth = garageDepth
            while depth >= leastDepth, stride(from: -half, through: half, by: half / 2).contains(where: { ahead in
                stride(from: 0, through: depth, by: 1).contains { mainRoad(track, at(ahead, front + $0)) < roadBehind }
            }) { depth -= 1 }
            let back = front + depth
            return Box(
                index: index, spot: spot, heading: heading, garageSide: side, edge: edge,
                garage: depth < leastDepth ? [] : [at(-half, front), at(half, front), at(half, back), at(-half, back)], depth: depth)
        }
    }

    /// How far a point is past the main loop's wall (m).
    private static func mainRoad(_ track: Track, _ p: Vec2) -> Double {
        track.samples.indices.lazy.map { i in
            let s = track.samples[i]
            let side: TrackSide = (p - s.position).dot(s.normal) > 0 ? .right : .left
            return s.position.distance(to: p) - s.halfWidth - runoffAt(track, side, i)
        }.min() ?? .infinity
    }

    // MARK: Drawing

    /// The gantries and crews on `track` (built with its drivable lane); `keepClear` gets
    /// the garages, so no tree grows in them.
    static func add(_ parts: inout SceneryParts, _ track: Track, _ keepClear: inout [Circle]) {
        for box in boxes(track) {
            let road = Float(track.elevated ? locateOnTrack(track, box.spot).height : 0)
            let frame = placed(SIMD3(Float(box.spot.x), road, Float(box.spot.z)), yaw: Float(box.heading))
            let kit = box.index < Teams.all.count ? box.index : Teams.all.count
            addGantry(&parts, frame, box, kit: kit)
            addCrew(&parts, frame, kit: kit)
            keepClear += footprint(box)
        }
    }

    /// A circuit's own pit building, in every mode: a garage per box under its team's sign, the
    /// glazed hospitality floors set back over them behind a balcony, a flat roof out over it all.
    static func addBuilding(
        _ parts: inout SceneryParts, _ track: Track, _ look: CircuitLook.PitBuilding, _ ground: (Vec2) -> Double,
        _ keepClear: inout [Circle], glassTile: Float
    ) {
        let floor: Float = 4.2
        let base: Float = 5.6
        let garages = boxes(track).filter { !$0.garage.isEmpty }
        for (i, box) in garages.enumerated() {
            let road = Float(track.elevated ? locateOnTrack(track, box.spot).height : 0)
            let g = box.garage
            let depth = Float(box.depth)
            let across = (g[3] - g[0]).normalized
            if look.continuous, i + 1 < garages.count {
                addLink(&parts, look, from: box, to: garages[i + 1], road: road, floor: floor, base: base, ground, &keepClear, glassTile: glassTile)
            }
            let bottom = min(road, Float(g.map(ground).min()!)) - 0.5
            parts[.pitCladding].walls(g, bottom: bottom, top: road + base, bay: 4, floor: 4)
            let face = placed(
                SIMD3(Float((g[0].x + g[1].x) / 2), road, Float((g[0].z + g[1].z) / 2)), yaw: Float(atan2(across.x, across.z)))
            /// A block of the building: `front` m behind its face, to its back.
            func slab(_ part: SceneryParts.Part, _ y: Float, _ height: Float, front: Float, back: Float? = nil, tile: Float = 4) {
                let back = back ?? depth
                let size = SIMD3(Float(garageLength), height, back - front)
                parts[part].box(face * placed(SIMD3(0, y + height / 2, (front + back) / 2), scale: size), tile: tile)
            }
            // The garage's doors, to the lane and at the back to the paddock.
            for z in [-0.03, depth + 0.03] {
                parts[.pitGarage].box(face * placed(SIMD3(0, 2.1, z), scale: SIMD3(12, 4.2, 0.06)), tile: 6)
            }
            let kit = box.index < Teams.all.count ? box.index : Teams.all.count
            parts[.crewSuit(kit)].box(face * placed(SIMD3(0, 4.75, -0.06), scale: SIMD3(12, 0.7, 0.1)))
            slab(.pitBand, base, 0.5, front: -1.3)
            for k in 0..<look.floors {
                let y = base + 0.5 + Float(k) * floor
                slab(.pitGlass, y, floor - 0.4, front: 1.6, tile: glassTile)
                slab(.pitCladding, y + floor - 0.4, 0.4, front: k + 1 == look.floors ? -2.4 : -0.6)
                // The balcony's rail.
                parts[.pitSteel].box(face * placed(SIMD3(0, y + 1.05, k == 0 ? -1.2 : -0.5), scale: SIMD3(Float(garageLength), 0.07, 0.07)))
                for x in stride(from: Float(-9), through: 9, by: 3) {
                    parts[.pitSteel].box(face * placed(SIMD3(x, y + 0.5, k == 0 ? -1.2 : -0.5), scale: SIMD3(0.06, 1.05, 0.06)))
                }
            }
            slab(.pitBand, base + 0.5 + Float(look.floors) * floor, 0.35, front: -2.45, back: -2.2)
            keepClear += footprint(box)
        }
    }

    /// The building between two garages where it runs on without a break (Monza's): shut roller doors
    /// under the same glazed floors.
    private static func addLink(
        _ parts: inout SceneryParts, _ look: CircuitLook.PitBuilding, from a: Box, to b: Box, road: Float, floor: Float, base: Float,
        _ ground: (Vec2) -> Double, _ keepClear: inout [Circle], glassTile: Float
    ) {
        // The nearest ends of the two, front and back.
        let ends = [(0, 3), (1, 2)]
        let pairs = ends.flatMap { p in ends.map { q in (p, q) } }
        guard let (p, q) = pairs.min(by: { x, y in
            a.garage[x.0.0].distance(to: b.garage[x.1.0]) < a.garage[y.0.0].distance(to: b.garage[y.1.0])
        }) else { return }
        let (from, to) = (a.garage[p.0], b.garage[q.0])
        let length = from.distance(to: to)
        guard length > 0.5, length < 60 else { return }
        let depth = min(a.depth, b.depth)
        let back = (a.garage[p.1] - from).normalized
        let ring = [from, to, to + back * depth, from + back * depth]
        let bottom = min(road, Float(ring.map(ground).min()!)) - 0.5
        parts[.pitCladding].walls(ring, bottom: bottom, top: road + base, bay: 4, floor: 4)
        let middle = (from + to) * 0.5
        let face = placed(SIMD3(Float(middle.x), road, Float(middle.z)), yaw: Float(atan2(back.x, back.z)))
        func slab(_ part: SceneryParts.Part, _ y: Float, _ height: Float, front: Float, back: Float, tile: Float = 4) {
            parts[part].box(
                face * placed(SIMD3(0, y + height / 2, (front + back) / 2), scale: SIMD3(Float(length), height, back - front)), tile: tile)
        }
        let deep = Float(depth)
        for z in [-0.03, deep + 0.03] {
            parts[.pitGarage].box(face * placed(SIMD3(0, 2.1, z), scale: SIMD3(Float(length) * 0.7, 4.2, 0.06)), tile: 6)
        }
        slab(.pitBand, base, 0.5, front: -1.3, back: deep)
        for k in 0..<look.floors {
            let y = base + 0.5 + Float(k) * floor
            slab(.pitGlass, y, floor - 0.4, front: 1.6, back: deep, tile: glassTile)
            slab(.pitCladding, y + floor - 0.4, 0.4, front: k + 1 == look.floors ? -2.4 : -0.6, back: deep)
            slab(.pitSteel, y + 1.015, 0.07, front: k == 0 ? -1.235 : -0.535, back: k == 0 ? -1.165 : -0.465)
        }
        slab(.pitBand, base + 0.5 + Float(look.floors) * floor, 0.35, front: -2.45, back: -2.2)
        keepClear += polylineFootprint([ring.reduce(Vec2.zero, +) * 0.25], r: length / 2 + 2)
    }

    private static func footprint(_ box: Box) -> [Circle] {
        guard !box.garage.isEmpty else { return [] }
        return polylineFootprint([box.garage.reduce(Vec2.zero, +) * 0.25], r: garageLength / 2 + 2)
    }

    /// The overhead gantry: two posts on the walkway, a frame along them, arms out over the car, a
    /// boom over its middle in the team's colour, the hoses down to the wheel guns and the light.
    private static func addGantry(_ parts: inout SceneryParts, _ frame: simd_float4x4, _ box: Box, kit: Int) {
        let g = Float(box.garageSide)
        let post = Float(box.edge) + 0.5
        let height: Float = 3.4
        for ahead: Float in [-2.4, 2.4] {
            parts[.pitSteel].box(frame * placed(SIMD3(g * post, height / 2, -ahead), scale: SIMD3(0.22, height, 0.22)))
            // The arm out over the car, just past its middle.
            let arm = post + 0.5
            parts[.pitSteel].box(frame * placed(SIMD3(g * (post - arm / 2), height, -ahead), scale: SIMD3(arm, 0.16, 0.16)))
        }
        parts[.pitSteel].box(frame * placed(SIMD3(g * post, height, 0), scale: SIMD3(0.18, 0.18, 4.8)))
        // The boom: from behind the car out past its nose, a stripe in the team's colour under it.
        parts[.pitSteel].box(frame * placed(SIMD3(0, height + 0.02, -0.4), scale: SIMD3(0.34, 0.24, 7)))
        parts[.crewHelmet(kit)].box(frame * placed(SIMD3(0, height - 0.12, -0.4), scale: SIMD3(0.36, 0.06, 7.02)))
        // The light hung over the nose, facing the car.
        parts[.pitSteel].box(frame * placed(SIMD3(0, height - 0.4, -2.9), scale: SIMD3(0.03, 0.6, 0.03)))
        parts[.pitSteel].box(frame * placed(SIMD3(0, height - 0.85, -2.9), scale: SIMD3(0.4, 0.3, 0.12)))
        parts[.pitLight].box(frame * placed(SIMD3(0, height - 0.85, -2.83), scale: SIMD3(0.3, 0.2, 0.02)))
        // The wheel guns' air hoses, from the boom's ends down beside each wheel.
        for wheel in carWheels {
            let side = Float(wheel.side) * 1.75
            let ahead = Float(wheel.ahead)
            parts[.pitBlack].bar(
                point(frame, SIMD3(0, height - 0.1, -ahead * 1.4)), point(frame, SIMD3(side * 0.85, 0.6, -ahead)),
                width: 0.04, height: 0.04)
        }
    }

    // MARK: The crew

    enum Pose { case stand, kneel }

    /// What a mechanic's hands hold.
    /// The kit after the teams' and the neutral one: a marshal's orange (`Trackside.swift`).
    static let marshals = Teams.all.count + 1

    enum Holding { case nothing, gun, tyre, jack, sidepod }

    /// Round the car's spot (the sim's `carWheels`): three at each wheel (gun, old tyre off, new
    /// one on), the front and rear jacks, two holding the car steady, two at the front wing.
    private static func addCrew(_ parts: inout SceneryParts, _ frame: simd_float4x4, kit: Int) {
        func man(_ ahead: Float, _ side: Float, facing: SIMD2<Float>, _ pose: Pose, _ holding: Holding) {
            let yaw = atan2(-facing.x, facing.y)
            let at = frame * placed(SIMD3(side, 0, -ahead), yaw: yaw)
            addMechanic(&parts, at, pose, holding, kit: kit)
        }
        for wheel in carWheels {
            let (a, s) = (Float(wheel.ahead), Float(wheel.side))
            let out: Float = s > 0 ? 1 : -1
            // Facing (side, ahead): in towards the wheel.
            let inward = SIMD2<Float>(-out, 0)
            let end: Float = a > 0 ? 1 : -1
            man(a, s + out * 0.75, facing: inward, .kneel, .gun)
            man(a + end * 0.85, s + out * 0.55, facing: SIMD2(-out * 0.6, -end * 0.8), .kneel, .nothing)
            man(a - end * 0.95, s + out * 0.85, facing: SIMD2(-out * 0.8, end * 0.6), .stand, .tyre)
        }
        man(3.7, 0, facing: SIMD2(0, -1), .stand, .jack)
        man(-3.3, 0, facing: SIMD2(0, 1), .stand, .jack)
        for out: Float in [-1, 1] {
            man(0.1, out * 1.45, facing: SIMD2(-out, 0), .stand, .sidepod)
            man(2.75, out * 0.9, facing: SIMD2(-out * 0.3, -0.95), .kneel, .nothing)
        }
    }

    /// One mechanic (about 1.8 m) facing its local −z: boots, legs, the overall in the team's
    /// colour, gloves, the helmet with its dark visor; and what it holds.
    static func addMechanic(
        _ parts: inout SceneryParts, _ at: simd_float4x4, _ pose: Pose, _ holding: Holding, kit: Int
    ) {
        let suit = SceneryParts.Part.crewSuit(kit)
        func limb(_ part: SceneryParts.Part, _ a: SIMD3<Float>, _ b: SIMD3<Float>, _ w: Float) {
            parts[part].bar(point(at, a), point(at, b), width: w, height: w)
        }
        let hip: Float, shoulder: Float
        switch pose {
        case .stand:
            hip = 0.92
            shoulder = 1.45
            for x: Float in [-0.11, 0.11] {
                limb(suit, SIMD3(x, hip, 0), SIMD3(x, 0.1, 0), 0.17)
                parts[.pitBlack].box(at * placed(SIMD3(x, 0.05, -0.05), scale: SIMD3(0.13, 0.1, 0.3)))
            }
        case .kneel:
            hip = 0.6
            shoulder = 1.1
            // The right knee up, its foot flat ahead; the left knee down, its shin along the ground.
            limb(suit, SIMD3(0.11, hip, 0), SIMD3(0.12, 0.52, -0.42), 0.17)
            limb(suit, SIMD3(0.12, 0.52, -0.42), SIMD3(0.12, 0.1, -0.42), 0.15)
            parts[.pitBlack].box(at * placed(SIMD3(0.12, 0.05, -0.47), scale: SIMD3(0.13, 0.1, 0.3)))
            limb(suit, SIMD3(-0.11, hip, 0), SIMD3(-0.11, 0.1, 0.08), 0.17)
            limb(suit, SIMD3(-0.11, 0.1, 0.08), SIMD3(-0.11, 0.1, 0.5), 0.14)
        }
        // The body, a little forward over the work.
        limb(suit, SIMD3(0, hip - 0.05, 0), SIMD3(0, shoulder, -0.08), 0.36)
        parts[.crewHelmet(kit)].prism(at * placed(SIMD3(0, shoulder + 0.05, -0.1)), sides: 10, bottom: 0.14, top: 0.15, height: 0.18)
        parts[.crewHelmet(kit)].dome(point(at, SIMD3(0, shoulder + 0.23, -0.1)), rx: 0.15, ry: 0.13, rz: 0.15)
        parts[.pitBlack].box(at * placed(SIMD3(0, shoulder + 0.15, -0.24), scale: SIMD3(0.22, 0.08, 0.04)))

        // The arms to the hands, then what they hold.
        let hands: (SIMD3<Float>, SIMD3<Float>)
        switch holding {
        case .nothing: hands = (SIMD3(-0.2, shoulder - 0.45, -0.45), SIMD3(0.2, shoulder - 0.45, -0.45))
        case .gun: hands = (SIMD3(-0.1, 0.36, -0.6), SIMD3(0.1, 0.4, -0.55))
        case .tyre: hands = (SIMD3(-0.3, 1.0, -0.35), SIMD3(0.3, 1.0, -0.35))
        case .jack: hands = (SIMD3(-0.15, 0.95, -0.5), SIMD3(0.15, 0.95, -0.5))
        case .sidepod: hands = (SIMD3(-0.18, 0.72, -0.55), SIMD3(0.18, 0.72, -0.55))
        }
        for (x, hand) in [(Float(-0.22), hands.0), (Float(0.22), hands.1)] {
            limb(suit, SIMD3(x, shoulder - 0.05, -0.08), hand, 0.1)
            parts[.pitBlack].box(at * placed(hand, scale: SIMD3(0.1, 0.1, 0.1)))
        }
        switch holding {
        case .nothing, .sidepod:
            break
        case .gun:
            parts[.pitBlack].box(at * placed(SIMD3(0, 0.38, -0.7), scale: SIMD3(0.14, 0.18, 0.4)))
        case .tyre:
            // A new tyre held up against the chest, on its tread.
            parts[.pitBlack].prism(
                at * placed(SIMD3(0.18, 0.95, -0.62), roll: .pi / 2), sides: 14, bottom: 0.36, top: 0.36, height: 0.36)
        case .jack:
            // The jack's handle down to its foot under the car's nose (or gearbox).
            limb(.pitSteel, SIMD3(0, 0.95, -0.55), SIMD3(0, 0.18, -1.05), 0.07)
            parts[.pitSteel].box(at * placed(SIMD3(0, 0.1, -1.1), scale: SIMD3(0.5, 0.2, 0.3)))
        }
    }

    private static func point(_ m: simd_float4x4, _ p: SIMD3<Float>) -> SIMD3<Float> {
        let v = m * SIMD4(p, 1)
        return SIMD3(v.x, v.y, v.z)
    }
}

nonisolated extension MeshBuilder {
    /// A box from `a` to `b` (its length), `width` × `height` across.
    mutating func bar(_ a: SIMD3<Float>, _ b: SIMD3<Float>, width: Float, height: Float) {
        let d = b - a
        let length = simd_length(d)
        guard length > 1e-5 else { return }
        let dir = d / length
        let turn = simd_dot(dir, SIMD3(0, 0, 1)) < -0.9999
            ? simd_quatf(angle: .pi, axis: SIMD3(0, 1, 0)) : simd_quatf(from: SIMD3(0, 0, 1), to: dir)
        var m = simd_float4x4(turn)
        m.columns.0 *= width
        m.columns.1 *= height
        m.columns.2 *= length
        m.columns.3 = SIMD4((a + b) / 2, 1)
        box(m)
    }
}
