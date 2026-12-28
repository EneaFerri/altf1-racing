import Foundation

/// A track definition that can't be compiled.
public struct TrackError: Error, CustomStringConvertible {
    public let description: String
}

/// Compiles track data into geometry, surfaces and lookup grids (`track/buildTrack.ts`). Pure and
/// deterministic. With branches, also compiles one route per branch and outlines all the roads with
/// one set of walls; with `pitLane`, the pit lane's route too (Phase 4: the Grand Prix only).
public func buildTrack(_ def: TrackDefinition, pitLane: Bool = false) throws -> Track {
    let minWidth = def.minWidth ?? TrackRules.minWidth
    for (i, point) in def.points.enumerated() where point.width < minWidth {
        throw TrackError(description: "\(def.name): point \(i) is \(point.width) m wide, minimum is \(minWidth) m")
    }
    if let sectorPoints = def.sectorPoints {
        let increasing = sectorPoints.enumerated().allSatisfy { i, p in
            p > (i == 0 ? 0 : sectorPoints[i - 1])
        }
        if sectorPoints.count != TrackRules.sectorCount - 1 || !increasing
            || sectorPoints.contains(where: { $0 >= def.points.count })
        {
            throw TrackError(
                description: "\(def.name): sectorPoints must be \(TrackRules.sectorCount - 1) increasing control points after 0")
        }
    }
    for branch in def.branches ?? [] {
        for (i, point) in branch.points.enumerated() where point.width < TrackRules.minShortcutWidth {
            throw TrackError(description: "\(def.name): branch point \(i) is \(point.width) m wide")
        }
        if !(0 < branch.fromPoint && branch.fromPoint < branch.toPoint) {
            throw TrackError(description: "\(def.name): a branch must run forwards and not over the start line")
        }
        // A branch's route counts its points anew: no banked circuit has one.
        if def.banking != nil {
            throw TrackError(description: "\(def.name): banked corners and branches don't go together")
        }
    }

    let lane = pitLane ? def.pitLane : nil
    if pitLane && lane == nil { throw TrackError(description: "\(def.name): no pit lane in its data") }
    if let lane { try checkPitLane(def, lane) }

    let main = try compileLoop(def, route: -1)
    var routes = try (def.branches ?? []).enumerated().map { r, branch in
        try compileRoute(def, branch, route: r, main: main)
    }
    if let lane { routes.append(try compilePitLane(def, lane, route: routes.count, main: main)) }
    var track = main.track
    if routes.isEmpty { return try withCrossing(def, track) }
    let walls = outlineWalls(main.track, routes)
    if let lane { openKerbs(&track, routes[routes.count - 1], lane.side) }
    track.walls = walls
    track.wallGrid = SegmentGrid(walls.map { ($0.a, $0.b) })
    track.routes = try routes.map { try withCrossing(def, $0) }
    return try withCrossing(def, track)
}

/// `road` with its crossing, when `def` has one: the road as seen from each of its two levels.
private func withCrossing(_ def: TrackDefinition, _ road: Track) throws -> Track {
    guard let center = def.crossing else { return road }
    let samples = road.samples
    let n = samples.count
    func near(_ i: Int) -> Bool {
        samples[wrapIndex(i, n)].position.distance(to: center) <= TrackRules.crossingRadius + TrackRules.crossingReach
    }
    // The stretches of road round the crossing: the two that cross.
    var stretches: [Crossing.Span] = []
    for i in 0..<n where near(i) && !near(i - 1) {
        var last = i
        while near(last + 1) { last += 1 }
        stretches.append((i, last % n))
    }
    if stretches.count != 2 {
        throw TrackError(description: "\(def.name): \(stretches.count) roads at its crossing, it needs two")
    }
    /// A stretch's height where it is nearest the crossing.
    func heightOf(_ span: Crossing.Span) -> Double {
        var best = span.first
        var i = span.first
        while i != (span.last + 1) % n {
            if samples[i].position.distance(to: center) < samples[best].position.distance(to: center) { best = i }
            i = (i + 1) % n
        }
        return samples[best].height
    }
    let firstIsOver = heightOf(stretches[0]) > heightOf(stretches[1])
    let over = stretches[firstIsOver ? 0 : 1]
    let under = stretches[firstIsOver ? 1 : 0]
    let centerSegments = (0..<n).map { i in (samples[i].position, samples[(i + 1) % n].position) }
    /// The road without `other`'s stretch: its asphalt and its walls.
    func without(_ other: Crossing.Span) -> Track {
        func on(_ sample: Int) -> Bool {
            other.first <= other.last
                ? sample >= other.first && sample <= other.last : sample >= other.first || sample <= other.last
        }
        var view = road
        // A wall of another road (the pit lane) counts by that road's own samples: none is near here.
        view.walls = road.walls.filter { $0.route != road.walls[0].route || !on($0.sample) }
        view.centerGrid = SegmentGrid(centerSegments, keep: { !on($0) })
        view.wallGrid = SegmentGrid(view.walls.map { ($0.a, $0.b) })
        return view
    }
    var crossed = road
    crossed.crossing = Crossing(
        center: center, radius: TrackRules.crossingRadius, over: over, under: under,
        views: (over: without(under), under: without(over)))
    return crossed
}

private struct Loop {
    var track: Track
    /// Sample index of each control point.
    var controlIndices: [Int]
}

/// The main loop with `branch` driven instead of the stretch it skips, plus where the branch runs.
private func compileRoute(_ def: TrackDefinition, _ branch: TrackBranch, route: Int, main: Loop) throws -> Track {
    let fromPoint = branch.fromPoint
    let toPoint = branch.toPoint
    let removed = toPoint - fromPoint - 1
    let shift = branch.points.count - removed
    var routeDef = def
    routeDef.points = Array(def.points[0...fromPoint]) + branch.points + Array(def.points[toPoint...])
    // Kerbs keep their corners: ranges after the branch move with the points, inside it vanish.
    func moved(_ ranges: [PointRange]) -> [PointRange] {
        ranges.compactMap { range in
            if range.toPoint <= fromPoint { return range }
            if range.fromPoint >= toPoint {
                return PointRange(fromPoint: range.fromPoint + shift, toPoint: range.toPoint + shift)
            }
            return nil
        }
    }
    routeDef.highKerbs = moved(def.highKerbs)
    routeDef.kerbStretches = def.kerbStretches?.map(moved)
    // Sectors are timed on main-loop progress: the route reuses the main loop's (set below).
    routeDef.sectorPoints = nil
    let loop = try compileLoop(routeDef, route: route)
    func sampleAt(_ control: Int, _ of: Loop) -> TrackSample {
        of.track.samples[of.controlIndices[control]]
    }
    let span = BranchSpan(
        from: sampleAt(fromPoint, loop).distance,
        to: sampleAt(fromPoint + branch.points.count + 1, loop).distance,
        mainFrom: sampleAt(fromPoint, main).distance,
        mainTo: sampleAt(toPoint, main).distance,
        start: 0,
        mainLength: main.track.length)
    var track = loop.track
    track.sectorStarts = main.track.sectorStarts
    track.walls = loop.track.walls.map { wall in
        var w = wall
        w.progress = routeProgress(span, wall.progress)
        return w
    }
    track.branch = span
    return track
}

private func checkPitLane(_ def: TrackDefinition, _ lane: PitLaneDefinition) throws {
    let n = def.points.count
    func valid(_ p: Int) -> Bool { p >= 0 && p < n }
    if !valid(lane.fromPoint) || !valid(lane.toPoint) || lane.fromPoint == lane.toPoint {
        throw TrackError(description: "\(def.name): the pit lane must leave and rejoin at two of the track's points")
    }
    if lane.points.count < 2 || lane.points.contains(where: { !($0.width > 0) }) {
        throw TrackError(description: "\(def.name): the pit lane needs at least two points, each with a width")
    }
}

/// The pit lane's route: the main loop from where the lane rejoins (`toPoint`) round to where it
/// leaves (`fromPoint`), then the lane back to the start. No run-off and no kerbs on the lane.
private func compilePitLane(
    _ def: TrackDefinition, _ lane: PitLaneDefinition, route: Int, main: Loop
) throws -> Track {
    let n = def.points.count
    var around: [TrackPoint] = []
    var i = lane.toPoint
    while true {
        around.append(def.points[i])
        if i == lane.fromPoint { break }
        i = (i + 1) % n
    }
    var laneDef = def
    laneDef.points = around + lane.points
    laneDef.highKerbs = []
    // So do the real kerbs (as the banked corners below), cut where the lane leaves and rejoins.
    let last = around.count - 1
    laneDef.kerbStretches = def.kerbStretches?.map { ranges in
        ranges.flatMap { range -> [PointRange] in
            let from = (range.fromPoint - lane.toPoint + n) % n
            let to = (range.toPoint - lane.toPoint + n) % n
            return from <= to
                ? [PointRange(fromPoint: from, toPoint: to)]
                : [PointRange(fromPoint: from, toPoint: last), PointRange(fromPoint: 0, toPoint: to)]
        }
        .filter { $0.fromPoint < last }
        .map { PointRange(fromPoint: $0.fromPoint, toPoint: min($0.toPoint, last)) }
    }
    laneDef.sectorPoints = nil
    laneDef.runoffWidth = 0
    laneDef.runoffs = nil
    // The banked corners keep their points, now counted from where the lane rejoins.
    laneDef.banking = def.banking?.map { corner in
        var moved = corner
        moved.fromPoint = (corner.fromPoint - lane.toPoint + n) % n
        moved.toPoint = (corner.toPoint - lane.toPoint + n) % n
        return moved
    }
    if laneDef.banking?.contains(where: { $0.fromPoint > $0.toPoint || $0.toPoint >= around.count }) == true {
        throw TrackError(description: "\(def.name): the pit lane leaves or rejoins in a banked corner")
    }
    let loop = try compileLoop(laneDef, route: route)
    let span = BranchSpan(
        from: loop.track.samples[loop.controlIndices[around.count - 1]].distance,
        to: loop.track.length,
        mainFrom: main.track.samples[main.controlIndices[lane.fromPoint]].distance,
        mainTo: main.track.samples[main.controlIndices[lane.toPoint]].distance,
        start: main.track.samples[main.controlIndices[lane.toPoint]].distance,
        mainLength: main.track.length)
    func onLane(_ i: Int) -> Bool { loop.track.samples[i].distance >= span.from }
    // The lane's rules come in metres along its points (from `fromPoint`): onto the route's distances.
    func routeAt(_ k: Int) -> Double {
        loop.track.samples[loop.controlIndices[around.count - 1 + k]].distance
    }
    let polyline = ([def.points[lane.fromPoint]] + lane.points).map(\.at)
    var metres: [Double] = [0]
    for k in 1..<polyline.count {
        metres.append(metres[k - 1] + jsHypot(polyline[k].x - polyline[k - 1].x, polyline[k].z - polyline[k - 1].z))
    }
    func toRoute(_ m: Double) -> Double {
        let found = metres.firstIndex { $0 > m } ?? -1
        let k = max(0, min(metres.count - 2, found - 1))
        let gap = metres[k + 1] - metres[k]
        let f = (m - metres[k]) / (gap != 0 ? gap : 1)
        return routeAt(k) + (routeAt(k + 1) - routeAt(k)) * f
    }
    let side: Double = lane.side == .right ? 1 : -1
    let pitRules = PitLaneRules(
        limitFrom: toRoute(lane.limit.from),
        limitTo: toRoute(lane.limit.to),
        speedLimit: lane.speedLimit,
        boxes: lane.boxes.map(toRoute),
        side: side,
        // The garages are beyond the lane, away from the track, but for Monaco's.
        garageSide: lane.garagesInside == true ? -side : side)
    func noKerbs(_ kerb: [KerbKind]) -> [KerbKind] {
        kerb.enumerated().map { i, k in onLane(i) ? .none : k }
    }
    var track = loop.track
    if track.elevated { track.samples = levelWithRoad(main.track, loop.track, onLane) }
    track.sectorStarts = main.track.sectorStarts
    track.sides.left.kerb = noKerbs(loop.track.sides.left.kerb)
    track.sides.right.kerb = noKerbs(loop.track.sides.right.kerb)
    track.walls = loop.track.walls.map { wall in
        var w = wall
        w.progress = routeProgress(span, wall.progress)
        return w
    }
    track.branch = span
    track.pit = true
    track.pitRules = pitRules
    return track
}

/// The pit lane's samples (`onLane` of `lane`), level with `road` wherever they reach into its asphalt
/// or its run-off (flat across): the two are one surface there. Past it the difference fades out over
/// `laneLevelFade` m along the lane, nowhere steeper than `laneMaxGrade`.
private func levelWithRoad(_ road: Track, _ lane: Track, _ onLane: (Int) -> Bool) -> [TrackSample] {
    let fade = TrackRules.laneLevelFade
    var samples = lane.samples
    let n = samples.count
    func ease(_ f: Double) -> Double { f * f * (3 - 2 * f) }
    // What each sample inside the road's edges is off by, and the steepest it may be.
    var steepest = [Double](repeating: TrackRules.laneMaxGrade, count: n)
    let off = samples.enumerated().map { i, s -> Double? in
        guard onLane(i) else { return nil }
        let loc = locateOnLoop(road, s.position)
        let edge = loc.halfWidth + runoffAt(road, loc.lateral >= 0 ? .right : .left, loc.index)
        if abs(loc.lateral) - s.halfWidth > edge { return nil }
        steepest[i] = max(steepest[i], abs(loc.grade) * 1.1)
        return loc.height - s.height
    }
    let level = samples.enumerated().map { i, s -> Double in
        guard onLane(i) else { return s.height }
        if let own = off[i] { return s.height + own }
        // The nearest samples inside the edges behind and ahead.
        var behind = i
        while behind >= 0 && off[behind] == nil { behind -= 1 }
        var ahead = i
        while ahead < n && off[ahead] == nil { ahead += 1 }
        let before = behind >= 0 ? s.distance - samples[behind].distance : .infinity
        let after = ahead < n ? samples[ahead].distance - s.distance : .infinity
        let a = behind >= 0 ? off[behind]! : 0
        let b = ahead < n ? off[ahead]! : 0
        if before + after < 2 * fade { return s.height + a + (b - a) * ease(before / (before + after)) }
        if before < fade { return s.height + a * ease(1 - before / fade) }
        if after < fade { return s.height + b * ease(1 - after / fade) }
        return s.height
    }
    // The grade limited from either end, the two averaged.
    var (up, down) = (level, level)
    func limited(_ h: Double, _ from: Double, _ most: Double) -> Double {
        min(from + most, max(from - most, h))
    }
    for i in 1..<n where onLane(i) {
        up[i] = limited(up[i], up[i - 1], steepest[i] * (samples[i].distance - samples[i - 1].distance))
    }
    for i in stride(from: n - 2, through: 0, by: -1) where onLane(i) {
        down[i] = limited(down[i], down[i + 1], steepest[i] * (samples[i + 1].distance - samples[i].distance))
    }
    let heights = level.indices.map { up[$0] == down[$0] ? level[$0] : (up[$0] + down[$0]) / 2 }
    let original = samples
    for i in 0..<n {
        let (prev, next) = ((i - 1 + n) % n, (i + 1) % n)
        guard [prev, i, next].contains(where: { heights[$0] != original[$0].height }) else { continue }
        let run = (original[next].distance - original[prev].distance + lane.length).truncatingRemainder(dividingBy: lane.length)
        samples[i].height = heights[i]
        samples[i].grade = (heights[next] - heights[prev]) / run
    }
    return samples
}

/// One outline for all the roads: the main loop's walls plus each route's walls along its branch,
/// leaving out every segment that lies entirely inside another road's drivable area, so the roads
/// open into each other where they split and join.
private func outlineWalls(_ main: Track, _ routes: [Track]) -> [WallSegment] {
    let roads: [(track: Track, branchOnly: Bool)] = [(main, false)] + routes.map { ($0, true) }
    func onBranch(_ track: Track, _ distance: Double) -> Bool {
        guard let branch = track.branch else { return true }
        return distance >= branch.from && distance <= branch.to
    }
    func inside(_ road: Track, _ p: Vec2) -> Bool {
        let loc = locateOnLoop(road, p)
        if !onBranch(road, loc.distance) { return false }
        let side: TrackSide = loc.lateral >= 0 ? .right : .left
        return abs(loc.lateral) < loc.halfWidth + runoffAt(road, side, loc.index) - 0.01
    }
    var walls: [WallSegment] = []
    for (r, road) in roads.enumerated() {
        let others = roads.enumerated().filter { $0.offset != r }.map(\.element.track)
        for wall in road.track.walls {
            if road.branchOnly && !onBranch(road.track, road.track.samples[wall.sample].distance) { continue }
            let covered = others.contains { inside($0, wall.a) && inside($0, wall.b) }
            if !covered { walls.append(wall) }
        }
    }
    return walls
}

/// The track's kerbs left out where the pit lane opens onto it: nobody drives in over one.
private func openKerbs(_ track: inout Track, _ lane: Track, _ side: TrackSide) {
    let out: Double = side == .right ? 1 : -1
    let n = track.samples.count
    let open = track.samples.map { s in
        let loc = locateOnLoop(lane, s.position + s.normal * (out * s.halfWidth))
        return loc.distance >= lane.branch!.from && abs(loc.lateral) < loc.halfWidth
    }
    let cut = track.sides[side].kerb.enumerated().map { i, kerb in open[i] || open[(i + 1) % n] ? .none : kerb }
    if side == .right { track.sides.right.kerb = cut } else { track.sides.left.kerb = cut }
}

/// One closed road: samples, kerbs, run-off and its own walls (`route`: −1 = main loop).
private func compileLoop(_ def: TrackDefinition, route: Int) throws -> Loop {
    let spline = sampleClosedSpline(def.points.map(\.at), spacing: TrackRules.sampleSpacing)
    let points = spline.samples
    let params = spline.params
    let controlIndices = spline.controlIndices
    let n = points.count
    func at<T>(_ list: [T], _ i: Int) -> T { list[wrapIndex(i, n)] }

    let tangents = (0..<n).map { i in (at(points, i + 1) - at(points, i - 1)).normalized }
    func spacing(_ i: Int) -> Double {
        let a = at(points, i)
        let b = at(points, i + 1)
        return jsHypot(b.x - a.x, b.z - a.z)
    }

    var distance = 0.0
    var samples: [TrackSample] = []
    samples.reserveCapacity(n)
    for i in 0..<n {
        let tangent = tangents[i]
        // Heading decreases when turning right, so negate to make right turns positive.
        let turn = wrapAngle(at(tangents, i + 1).heading - at(tangents, i - 1).heading)
        samples.append(
            TrackSample(
                position: points[i],
                tangent: tangent,
                normal: .right(tangent.heading),
                distance: distance,
                curvature: -turn / (spacing(i - 1) + spacing(i)),
                halfWidth: widthAt(def, params[i]) / 2,
                height: heightAt(def, params[i]),
                grade: 0))
        distance += spacing(i)
    }
    let length = distance
    let elevated = def.points.contains { $0.height != nil }
    // Grade: the height's change over the samples either side.
    if elevated {
        let heights = samples.map(\.height)
        for i in 0..<n {
            let rise = at(heights, i + 1) - at(heights, i - 1)
            samples[i].grade = rise / (spacing(i - 1) + spacing(i))
        }
    }

    for corner in def.banking ?? [] { tilt(&samples, controlIndices, length, corner) }

    // Side of the corner's inside for each sample (curvature > 0 = right turn = inside is right).
    func inside(_ i: Int) -> TrackSide { samples[i].curvature > 0 ? .right : .left }

    var kerbLeft = [KerbKind](repeating: .none, count: n)
    var kerbRight = [KerbKind](repeating: .none, count: n)
    var runoffLeft = [RunoffKind](repeating: .grass, count: n)
    var runoffRight = [RunoffKind](repeating: .grass, count: n)
    func toSamples(_ metres: Double) -> Int { Int(jsRound(metres / TrackRules.sampleSpacing)) }

    // Low kerbs: both sides of every real corner, extended a little before and after, or the circuit's
    // real ones.
    for range in def.kerbStretches?.left ?? [] {
        for (i, _) in stretch(samples, controlIndices, length, range.fromPoint, range.toPoint, ramp: 1) { kerbLeft[i] = .low }
    }
    for range in def.kerbStretches?.right ?? [] {
        for (i, _) in stretch(samples, controlIndices, length, range.fromPoint, range.toPoint, ramp: 1) { kerbRight[i] = .low }
    }
    let kerbsEverywhere = def.kerbs == .everywhere
    let kerbReach = toSamples(TrackRules.kerbExtension)
    for i in 0..<n where def.kerbStretches == nil {
        if !kerbsEverywhere && abs(samples[i].curvature) < TrackRules.kerbMinCurvature { continue }
        for k in -kerbReach...kerbReach {
            let j = wrapIndex(i + k, n)
            kerbLeft[j] = .low
            kerbRight[j] = .low
        }
    }

    // A banked corner is one corner: kerbed all along, however little it bends halfway round.
    for corner in def.banking ?? [] {
        for (i, _) in stretch(samples, controlIndices, length, corner.fromPoint, corner.toPoint, ramp: 1) {
            kerbLeft[i] = .low
            kerbRight[i] = .low
        }
    }

    // Gravel traps outside tight corners, mostly downstream where cars run wide (a circuit with its
    // real run-offs has its own).
    let real = try def.runoffs.map { try realRunoffs(def, $0, samples, controlIndices) }
    for i in 0..<n where real == nil {
        if abs(samples[i].curvature) < TrackRules.gravelMinCurvature { continue }
        let outsideIsLeft = inside(i) == .right
        for k in -toSamples(TrackRules.gravelBefore)...toSamples(TrackRules.gravelAfter) {
            let j = wrapIndex(i + k, n)
            if outsideIsLeft { runoffLeft[j] = .gravel } else { runoffRight[j] = .gravel }
        }
    }

    // High kerbs on the inside of the declared corners (e.g. a chicane), replacing low ones.
    for range in def.highKerbs {
        let from = controlIndices[range.fromPoint]
        let span = (controlIndices[range.toPoint] - from + n) % n
        for k in 0...span {
            let i = (from + k) % n
            if abs(samples[i].curvature) >= TrackRules.highKerbMinCurvature {
                if inside(i) == .right { kerbRight[i] = .high } else { kerbLeft[i] = .high }
            }
        }
    }

    // A banked corner's outside is paved: its road runs up to the barrier.
    for corner in def.banking ?? [] where real == nil {
        for (i, _) in stretch(samples, controlIndices, length, corner.fromPoint, corner.toPoint, ramp: 1) {
            if corner.inside == .left { runoffRight[i] = .asphalt } else { runoffLeft[i] = .asphalt }
        }
    }
    if let real {
        runoffLeft = real.left.bands.map(widest)
        runoffRight = real.right.bands.map(widest)
    }
    let open = real.map { (left: $0.left.extra, right: $0.right.extra) }
    let extra = def.crossing.map { narrowCrossing(def, $0, samples, open) } ?? open
    let walls =
        buildWall(samples, def, .left, route: route, extra: extra?.left)
        + buildWall(samples, def, .right, route: route, extra: extra?.right)
    let centerSegments = (0..<n).map { i in (samples[i].position, at(samples, i + 1).position) }

    let track = Track(
        name: def.name,
        maxHalfWidth: samples.map(\.halfWidth).max() ?? 0,
        elevated: elevated,
        runoffWidth: def.runoffWidth,
        maxRunoffWidth: extra.map { def.runoffWidth + max($0.left.max() ?? 0, $0.right.max() ?? 0) },
        gradedRunoffs: real != nil && def.gradedRunoffs == true,
        kerbInset: def.kerbBand?.inset ?? TrackRules.kerbInset,
        kerbOutset: def.kerbBand?.outset ?? TrackRules.kerbOutset,
        length: length,
        sectorStarts: sectorStarts(def, samples, controlIndices, length),
        samples: samples,
        sides: TrackSides(
            left: TrackSideInfo(kerb: kerbLeft, runoff: runoffLeft, bands: real?.left.bands, extraRunoff: extra?.left),
            right: TrackSideInfo(
                kerb: kerbRight, runoff: runoffRight, bands: real?.right.bands, extraRunoff: extra?.right)),
        walls: walls,
        centerGrid: SegmentGrid(centerSegments),
        wallGrid: SegmentGrid(walls.map { ($0.a, $0.b) }),
        routes: [])
    return Loop(track: track, controlIndices: controlIndices)
}

/// The run-off either side at a crossing (`def.crossing`), down to `TrackRules.crossingRunoff` m
/// between the bridge's walls and under it, eased out linearly over `crossingRamp` m; `extra`:
/// what the run-off already has beyond `runoffWidth`.
private func narrowCrossing(
    _ def: TrackDefinition, _ center: Vec2, _ samples: [TrackSample], _ extra: (left: [Double], right: [Double])?
) -> (left: [Double], right: [Double]) {
    func narrowed(_ own: [Double]?) -> [Double] {
        samples.enumerated().map { i, s in
            let own = own?[i] ?? 0
            let past = (s.position.distance(to: center) - TrackRules.crossingRadius) / TrackRules.crossingRamp
            let share = 1 - min(1, max(0, past))
            let cut = min(0, TrackRules.crossingRunoff - def.runoffWidth - own)
            return own + cut * share
        }
    }
    return (narrowed(extra?.left), narrowed(extra?.right))
}

/// Where each timing sector starts: at the declared control points, or every length / count.
private func sectorStarts(
    _ def: TrackDefinition, _ samples: [TrackSample], _ controlIndices: [Int], _ length: Double
) -> [Double] {
    let count = TrackRules.sectorCount
    let ends =
        def.sectorPoints.map { $0.map { samples[controlIndices[$0]].distance } }
        ?? (0..<(count - 1)).map { i in (Double(i + 1) * length) / Double(count) }
    return [0] + ends
}

/// Width at spline parameter `param`, eased between control points so edges stay smooth.
private func widthAt(_ def: TrackDefinition, _ param: Double) -> Double {
    let n = def.points.count
    let i = Int(param.rounded(.down))
    let f = param - Double(i)
    let a = def.points[i % n].width
    let b = def.points[(i + 1) % n].width
    return a + ((b - a) * (1 - cos(Double.pi * f))) / 2
}

/// Height at spline parameter `param`: a Catmull-Rom curve through the points' heights (0 where
/// they have none), so the grade changes smoothly too.
private func heightAt(_ def: TrackDefinition, _ param: Double) -> Double {
    let n = def.points.count
    let i = Int(param.rounded(.down))
    let t = param - Double(i)
    func h(_ k: Int) -> Double { def.points[wrapIndex(i + k, n)].height ?? 0 }
    let p0 = h(-1)
    let p1 = h(0)
    let p2 = h(1)
    let p3 = h(2)
    // Same order of operations as the web, so both compute the very same heights.
    let a = 2 * p1
    let b = (p2 - p0) * t
    let c = (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
    let d = (3 * p1 - p0 - 3 * p2 + p3) * t * t * t
    return 0.5 * (a + b + c + d)
}

/// Wall polyline offset from the centreline (local width + run-off), each segment facing the track.
private func buildWall(
    _ samples: [TrackSample], _ def: TrackDefinition, _ side: TrackSide, route: Int, extra: [Double]?
) -> [WallSegment] {
    let sign: Double = side == .right ? 1 : -1
    let points = samples.enumerated().map { i, s in
        s.position + s.normal * (sign * (s.halfWidth + def.runoffWidth + (extra?[i] ?? 0)))
    }
    return points.enumerated().map { i, a in
        let b = points[(i + 1) % points.count]
        let toRight = Vec2.right((b - a).heading)
        // The right wall faces left (towards the track) and vice versa.
        return WallSegment(
            a: a, b: b, normal: side == .right ? toRight * -1 : toRight, route: route, sample: i,
            progress: samples[i].distance)
    }
}

/// The surface most of a run-off is made of.
private func widest(_ bands: [RunoffBand]) -> RunoffKind {
    bands.dropFirst().reduce(bands[0]) { most, band in band.width > most.width ? band : most }.kind
}

/// One side's real run-off per sample: its bands, and its width beyond `runoffWidth`.
private typealias RealSide = (bands: [[RunoffBand]], extra: [Double])

/// The real run-offs (`def.runoffs`) per side and sample: their bands, and the run-off's width beyond
/// `runoffWidth`. The barrier moves from one stretch's distance to the next over `runoffEase` m; on a
/// corner's inside it stays within `insideRunoffShare` of the radius from the centreline, so it never
/// folds, opening again at 45°. With `def.gradedRunoffs` the bands' edges are eased as the barrier is,
/// and that limit over `insideRunoffEase` m.
private func realRunoffs(
    _ def: TrackDefinition, _ runoffs: RealRunoffs, _ samples: [TrackSample], _ controlIndices: [Int]
) throws -> (left: RealSide, right: RealSide) {
    let n = samples.count
    let spacing = TrackRules.sampleSpacing
    let reach = Int(jsRound(TrackRules.runoffEase / 2 / spacing))
    let insideReach = Int(jsRound(TrackRules.insideRunoffEase / 2 / spacing))
    let graded = def.gradedRunoffs ?? false
    func compile(_ side: TrackSide, _ stretches: [RunoffStretch]) throws -> RealSide {
        // Before the first stretch's start, the last one runs on over the line.
        guard var current = stretches.last else {
            throw TrackError(description: "\(def.name): no run-off on the \(side.rawValue)")
        }
        let starts = Dictionary(stretches.map { (controlIndices[$0.fromPoint], $0) }) { _, last in last }
        let bands = (0..<n).map { i -> [RunoffBand] in
            current = starts[i] ?? current
            return current.bands
        }
        let widths = bands.map { $0.reduce(0) { $0 + $1.width } }
        let sign: Double = side == .right ? 1 : -1
        var most = samples.map { s in
            s.curvature * sign > 0
                ? max(TrackRules.insideRunoffMin, TrackRules.insideRunoffShare / abs(s.curvature) - s.halfWidth)
                : Double.infinity
        }
        // Away from a corner's inside the limit grows a metre per metre; twice round, over the line.
        for k in 1..<(2 * n) { most[k % n] = min(most[k % n], most[(k - 1) % n] + spacing) }
        for k in stride(from: 2 * n - 2, through: 0, by: -1) { most[k % n] = min(most[k % n], most[(k + 1) % n] + spacing) }
        // The least of the limits near each sample, then their mean: never above its own.
        let even = graded ? overNear(overNear(most, insideReach) { $0.min()! }, insideReach, mean) : most
        let extra = zip(overNear(widths, reach, mean), even).map { min($0, $1) - def.runoffWidth }
        return (graded ? gradeBands(bands, reach) : bands, extra)
    }
    return (try compile(.left, runoffs.left), try compile(.right, runoffs.right))
}

private func mean(_ values: [Double]) -> Double { values.reduce(0, +) / Double(values.count) }

/// `of` the values within `reach` samples of each one, round the loop.
private func overNear(_ values: [Double], _ reach: Int, _ of: ([Double]) -> Double) -> [Double] {
    values.indices.map { i in of((-reach...reach).map { values[wrapIndex(i + $0, values.count)] }) }
}

/// Each sample's `bands` as wide as the mean of those within `reach` samples of the same surfaces.
private func gradeBands(_ bands: [[RunoffBand]], _ reach: Int) -> [[RunoffBand]] {
    bands.indices.map { i in
        var own = bands[i]
        var count = 1.0
        for way in [-1, 1] {
            for k in 1...reach {
                let near = bands[wrapIndex(i + way * k, bands.count)]
                if !sameSurfaces(own, near) { break }
                for b in own.indices { own[b].width += near[b].width }
                count += 1
            }
        }
        for b in own.indices { own[b].width /= count }
        return own
    }
}

/// The samples from control point `fromPoint` to `toPoint` (over the line if it must), each with how
/// far into the stretch it is: 0 at its ends, 1 from `ramp` m inside them.
private func stretch(
    _ samples: [TrackSample], _ controlIndices: [Int], _ length: Double, _ fromPoint: Int, _ toPoint: Int,
    ramp: Double
) -> [(i: Int, f: Double)] {
    let n = samples.count
    let from = controlIndices[fromPoint]
    let span = (controlIndices[toPoint] - from + n) % n
    /// Metres along it from its start to sample `i`.
    func along(_ i: Int) -> Double {
        (samples[i].distance - samples[from].distance + length).truncatingRemainder(dividingBy: length)
    }
    let total = along((from + span) % n)
    return (0...span).map { k in
        let i = (from + k) % n
        let m = along(i)
        return (i, min(1, min(m, total - m) / ramp))
    }
}

/// Tilts the samples of a banked corner (`BankedCorner`), eased in and out (smoothstep).
private func tilt(
    _ samples: inout [TrackSample], _ controlIndices: [Int], _ length: Double, _ corner: BankedCorner
) {
    func slope(_ degrees: Double) -> Double { tan((degrees * Double.pi) / 180) }
    let (bottom, top) = (slope(corner.bottom), slope(corner.top))
    // Rising away from the inside, steeper as it rises.
    let sign: Double = corner.inside == .left ? 1 : -1
    let ramp = TrackRules.bankRamp
    for (i, f) in stretch(samples, controlIndices, length, corner.fromPoint, corner.toPoint, ramp: ramp) {
        let share = f * f * (3 - 2 * f)
        samples[i].bank = ((sign * (bottom + top)) / 2) * share
        samples[i].bankCurve = ((top - bottom) / (2 * samples[i].halfWidth)) * share
    }
}
