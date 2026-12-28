/// Where things are on a track (`track/query.ts`).
public struct TrackLocation: Sendable {
    /// The road the point is on: −1 = main loop, else the index in `Track.routes`.
    public var route: Int
    /// Segment index on that road (from sample `index` to the next one).
    public var index: Int
    /// Closest point on the centreline.
    public var point: Vec2
    /// Driving direction at that point (unit).
    public var tangent: Vec2
    /// Signed distance from the centreline: positive = right of the driving direction (m).
    public var lateral: Double
    /// Progress from the start line (m), measured along the main loop (also on a branch).
    public var distance: Double
    /// Half of the asphalt width at this point (m).
    public var halfWidth: Double
    /// Height of the road's surface under the point (m; 0 on a flat track), its banking included.
    public var height: Double
    /// Slope along the driving direction here (+ = uphill; 0 on a flat track).
    public var grade: Double
    /// Slope across the road under the point (+ = rising to the right; 0 where it isn't banked).
    public var bank: Double
}

/// How far the road's surface `lateral` m right of the centreline at `s` is above it (m): 0 where it
/// isn't banked. The tilt grows across the road (`bankCurve`) and fades to level past its edges.
public func bankRise(_ s: TrackSample, _ lateral: Double) -> Double {
    if s.bank == 0 && s.bankCurve == 0 { return 0 }
    let o = max(-s.halfWidth, min(s.halfWidth, lateral))
    let rise = s.bank * o + (s.bankCurve * o * o) / 2
    let past = min(TrackRules.bankFade, abs(lateral) - s.halfWidth)
    if past <= 0 { return rise }
    let edge = (s.bank + s.bankCurve * o) * jsSign(lateral)
    return rise + edge * (past - (past * past) / (2 * TrackRules.bankFade))
}

/// The slope across the road there (rise / run, + = rising to the right): `bankRise`'s own.
public func bankSlope(_ s: TrackSample, _ lateral: Double) -> Double {
    if s.bank == 0 && s.bankCurve == 0 { return 0 }
    let o = max(-s.halfWidth, min(s.halfWidth, lateral))
    let past = max(0, abs(lateral) - s.halfWidth)
    return (s.bank + s.bankCurve * o) * max(0, 1 - past / TrackRules.bankFade)
}

/// Height of the road's surface at sample `s`, `lateral` m right of the centreline (m).
public func surfaceHeight(_ s: TrackSample, _ lateral: Double) -> Double {
    s.height + bankRise(s, lateral)
}

/// How much of the pit lane `lane` lies beside the track at its sample `s`: from and to across it (m,
/// + = right), cut at the edge of the track's asphalt where the two meet; nothing (from = to) where
/// the lane is all on it.
public func laneBesideTrack(_ track: Track, _ lane: Track, _ s: TrackSample) -> (from: Double, to: Double) {
    let main = locateOnLoop(track, s.position)
    if abs(main.lateral) >= main.halfWidth + s.halfWidth { return (-s.halfWidth, s.halfWidth) }
    let out = lane.pitRules!.side
    let across = (main.halfWidth - out * main.lateral) / max(0.5, s.tangent.dot(main.tangent))
    let edge = max(-s.halfWidth, min(s.halfWidth, across))
    return out > 0 ? (edge, s.halfWidth) : (-s.halfWidth, -edge)
}

/// Height of the pit lane's surface at its sample `s`, `lateral` m right of its middle, as it is drawn:
/// the track's and its run-off's own where it crosses them aslant, on a slope.
public func laneSurfaceHeight(_ track: Track, _ s: TrackSample, _ lateral: Double) -> Double {
    let middle = locateOnLoop(track, s.position)
    let runoff = runoffAt(track, middle.lateral >= 0 ? .right : .left, middle.index)
    let own = surfaceHeight(s, lateral)
    if abs(middle.lateral) - s.halfWidth > middle.halfWidth + runoff { return own }
    let main = locateOnLoop(track, s.position + s.normal * lateral)
    // Not another stretch's, on the lane's other side.
    let along = abs(main.distance - middle.distance)
    return min(along, track.length - along) < laneCrossing ? main.height : own
}

/// A pit lane crosses the track's run-off beside this much of the lap at most, from edge to edge (m).
private let laneCrossing = 40.0

/// Where `p` is on the track: the closest centreline point of the road it is most inside (main
/// loop, or a branch), with progress measured along the main loop. On the main loop's asphalt the
/// pit lane never wins: where they meet, the track is the track.
public func locateOnTrack(_ track: Track, _ p: Vec2) -> TrackLocation {
    let main = locateOnLoop(track, p)
    let onMainAsphalt = abs(main.lateral) <= main.halfWidth
    var best = main
    for (route, road) in track.routes.enumerated() {
        if road.pit && onMainAsphalt { continue }
        var loc = locateOnLoop(road, p)
        let branch = road.branch!
        if loc.distance < branch.from || loc.distance > branch.to { continue }
        if abs(loc.lateral) - loc.halfWidth < abs(best.lateral) - best.halfWidth {
            loc.route = route
            loc.distance = routeProgress(branch, loc.distance)
            best = loc
        }
    }
    return best
}

/// Main-loop progress of distance `d` along a route: the same as the main loop's before its branch
/// (from `start`), linear across it, offset after it; wrapped over the line.
public func routeProgress(_ span: BranchSpan, _ d: Double) -> Double {
    func wrap(_ x: Double) -> Double {
        jsMod(jsMod(x, span.mainLength) + span.mainLength, span.mainLength)
    }
    if d <= span.from { return wrap(span.start + d) }
    if d >= span.to { return wrap(d - span.to + span.mainTo) }
    let mainSpan = wrap(span.mainTo - span.mainFrom)
    return wrap(span.mainFrom + ((d - span.from) / (span.to - span.from)) * mainSpan)
}

/// The road `route` of `track` (−1 = the main loop itself).
public func roadOf(_ track: Track, _ route: Int) -> Track {
    route < 0 ? track : track.routes[route]
}

/// `track` as a car on `level` of its crossing meets it (`CarState.level`); itself anywhere else.
public func roadOn(_ track: Track, _ level: CrossingLevel?) -> Track {
    guard let level, let crossing = track.crossing else { return track }
    return crossing[level]
}

/// Which road of the track's crossing something at `p`, `progress` m from the line, is on; nil away
/// from it (always, on a track without one).
public func levelAt(_ track: Track, _ p: Vec2, _ progress: Double) -> CrossingLevel? {
    guard let crossing = track.crossing, p.distance(to: crossing.center) <= crossing.radius else { return nil }
    /// How far along the lap `progress` is from the middle of a road's stretch (m).
    func away(_ level: CrossingLevel) -> Double {
        let (first, last) = crossing.span(level)
        let middle = (track.samples[first].distance + track.samples[last].distance) / 2
        let gap = jsMod(abs(progress - middle), track.length)
        return min(gap, track.length - gap)
    }
    return away(.over) < away(.under) ? .over : .under
}

/// The road of the crossing a car at `p` is on after a tick, `before` its last (`CarState.level`):
/// the same while it is near the crossing, the one it comes in on when it gets there.
public func levelOf(_ track: Track, _ p: Vec2, _ before: CrossingLevel?) -> CrossingLevel? {
    guard let crossing = track.crossing, p.distance(to: crossing.center) <= crossing.radius else { return nil }
    return before ?? levelAt(track, p, locateOnLoop(track, p).distance)
}

/// Closest point of one closed road's centreline to `p`, ignoring branches (distance along that
/// road). Uses the grid near the road, a full scan far away.
public func locateOnLoop(_ track: Track, _ p: Vec2) -> TrackLocation {
    let samples = track.samples
    let n = samples.count
    let nearby = track.centerGrid.query(p, track.maxHalfWidth + (track.maxRunoffWidth ?? track.runoffWidth) + 10)
    let candidates = nearby.isEmpty ? Array(0..<n) : nearby

    var bestIndex = 0
    var bestT = 0.0
    var bestPoint = samples[0].position
    var bestDist = Double.infinity
    for i in candidates {
        let projection = closestPointOnSegment(p, samples[i].position, samples[(i + 1) % n].position)
        let dist = p.distance(to: projection.point)
        if dist < bestDist {
            bestIndex = i
            bestT = projection.t
            bestPoint = projection.point
            bestDist = dist
        }
    }

    let a = samples[bestIndex]
    let b = samples[(bestIndex + 1) % n]
    let tangent = a.tangent.lerp(to: b.tangent, bestT).normalized
    let normal = a.normal.lerp(to: b.normal, bestT).normalized
    let segmentLength = a.position.distance(to: b.position)
    let lateral = (p - bestPoint).dot(normal)
    let (riseA, riseB) = (bankRise(a, lateral), bankRise(b, lateral))
    let (tiltA, tiltB) = (bankSlope(a, lateral), bankSlope(b, lateral))
    return TrackLocation(
        route: -1,
        index: bestIndex,
        point: bestPoint,
        tangent: tangent,
        lateral: lateral,
        distance: jsMod(a.distance + segmentLength * bestT, track.length),
        halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * bestT,
        height: a.height + (b.height - a.height) * bestT + (riseA + (riseB - riseA) * bestT),
        grade: a.grade + (b.grade - a.grade) * bestT,
        bank: tiltA + (tiltB - tiltA) * bestT)
}

/// Surface under point `p`, from its lateral distance to the centreline (01_docs/track.md).
public func surfaceAt(_ track: Track, _ p: Vec2) -> Surface {
    let loc = locateOnTrack(track, p)
    let side: TrackSide = loc.lateral >= 0 ? .right : .left
    let offset = abs(loc.lateral)
    let info = roadOf(track, loc.route).sides[side]
    let kerb = info.kerb[loc.index]
    let edge = loc.halfWidth

    if offset <= edge - track.kerbInset { return .asphalt }
    if offset <= edge + track.kerbOutset && kerb != .none {
        return kerb == .high ? .highKerb : .kerb
    }
    if offset <= edge { return .asphalt }
    switch runoffKindAt(roadOf(track, loc.route), side, loc.index, offset - edge) {
    case .gravel: return .gravel
    case .asphalt: return .asphalt
    case .grass: return .grass
    }
}

/// Whether `p` is beyond the track's edge: outside the asphalt and any kerb there (a paved
/// run-off too). Track limits (`beyondTrackEdge` of `track/query.ts`).
public func beyondTrackEdge(_ track: Track, _ p: Vec2) -> Bool {
    let loc = locateOnTrack(track, p)
    let side: TrackSide = loc.lateral >= 0 ? .right : .left
    let kerb = roadOf(track, loc.route).sides[side].kerb[loc.index]
    return abs(loc.lateral) > loc.halfWidth + (kerb == .none ? 0 : track.kerbOutset)
}

/// The run-off (m) beside sample `index` of `road` on `side`: its width changes along the lap.
public func runoffAt(_ road: Track, _ side: TrackSide, _ index: Int) -> Double {
    road.runoffWidth + (road.sides[side].extraRunoff?[index] ?? 0)
}

/// How far the walls stand from the road's edge at `index`: the wider side's real run-off (m).
public func widestRunoffAt(_ road: Track, _ index: Int) -> Double {
    if road.sides.left.bands == nil { return road.runoffWidth }
    return max(runoffAt(road, .left, index), runoffAt(road, .right, index))
}

/// Whether two run-offs are made of the same surfaces, from the edge out.
func sameSurfaces(_ a: [RunoffBand], _ b: [RunoffBand]) -> Bool {
    a.count == b.count && zip(a, b).allSatisfy { $0.kind == $1.kind }
}

/// Where band `band` of the real run-off of the stretch round sample `index` lies beside sample `at`
/// (`index` or the next: a strip's two ends): from and to, m beyond the road's edge. Cut at the wall,
/// and the last band reaches it. As wide as beside `at` where the run-offs are graded.
public func runoffBandSpan(
    _ road: Track, _ side: TrackSide, _ index: Int, band: Int, at: Int
) -> (from: Double, to: Double) {
    let (own, there) = (road.sides[side].bands![index], road.sides[side].bands![at])
    let bands = road.gradedRunoffs && sameSurfaces(own, there) ? there : own
    let wall = runoffAt(road, side, at)
    let from = bands[..<band].reduce(0) { $0 + $1.width }
    let to = band == bands.count - 1 ? wall : from + bands[band].width
    return (min(from, wall), min(to, wall))
}

/// What the run-off beside sample `index` of `road` is made of, `past` m beyond the road's edge.
public func runoffKindAt(_ road: Track, _ side: TrackSide, _ index: Int, _ past: Double) -> RunoffKind {
    let info = road.sides[side]
    if let bands = info.bands?[index] {
        var end = 0.0
        for band in bands {
            end += band.width
            if past <= end { return band.kind }
        }
        return bands[bands.count - 1].kind
    }
    return info.runoff[index]
}

/// A position and the unit driving direction there.
public struct Pose: Sendable {
    public var position: Vec2
    public var direction: Vec2
}

/// Grid slots painted on a real circuit, as on an F1 grid (spawns use the first ones).
public let gridSlots = 20

/// Starting grid slot `slot` (0 = pole): staggered rows behind the start line, each in the middle of
/// its half of the road, however wide the road is there.
public func gridSlot(_ track: Track, _ slot: Int) -> Pose {
    let n = track.samples.count
    let metresBack = 10 + Double(slot) * 8
    let index = (n - Int(jsRound(metresBack / TrackRules.sampleSpacing))) % n
    let sample = track.samples[index]
    let lateral = (slot % 2 == 0 ? -1.0 : 1.0) * sample.halfWidth / 2
    return Pose(position: sample.position + sample.normal * lateral, direction: sample.tangent)
}
