import Foundation

/// Yellow flags and debris (`config/flags.ts`, R.2, 01_docs/flags.md): a car hitting a wall hard
/// leaves debris on the track and brings out the yellow flag in that sector, in a Grand Prix's
/// qualifying and race.
public struct FlagParams: Codable, Hashable, Sendable {
    /// A wall hit at least this hard (closing speed, m/s) leaves debris.
    public var debrisImpact: Double
    /// The debris stays, and the sector's yellow flag is out, this long (s).
    public var seconds: Double
    /// The same car's hits closer together than this (s) are one crash.
    public var sameCrash: Double

    public static let baseline = FlagParams(debrisImpact: 22, seconds: 15, sameCrash: 2)
}

/// A crash's debris and yellow flag (`race/flags.ts`): the debris lies round `point` until tick
/// `until`, the flag is out in timing sector `sector` (0-based) as long.
public struct YellowFlag: Codable, Hashable, Sendable {
    public var carId: CarId
    public var point: Vec2
    /// Main-loop progress there (m from the line).
    public var progress: Double
    public var sector: Int
    public var since: Int
    public var until: Int

    public init(carId: CarId, point: Vec2, progress: Double, sector: Int, since: Int, until: Int) {
        self.carId = carId
        self.point = point
        self.progress = progress
        self.sector = sector
        self.since = since
        self.until = until
    }
}

/// `flags` after a tick of `state` on `track`: expired ones gone, a new one for each hard wall hit by
/// one of `drivers` (not the same crash as a flag of that car's still out).
public func stepYellowFlags(
    _ flags: [YellowFlag], _ state: GameState, _ track: Track, drivers: [CarId], _ p: FlagParams = .baseline
) -> [YellowFlag] {
    let tick = state.tick
    var next = flags.filter { $0.until > tick }
    for impact in state.impacts where impact.other == "wall" && impact.strength >= p.debrisImpact {
        guard drivers.contains(impact.carId) else { continue }
        let sameCrash = next.contains {
            $0.carId == impact.carId && Double(tick - $0.since) < p.sameCrash * Double(tickRate)
        }
        if sameCrash { continue }
        let progress = locateOnLoop(roadOn(track, state.car(impact.carId)?.level), impact.point).distance
        next.append(
            YellowFlag(
                carId: impact.carId, point: impact.point, progress: progress, sector: sectorAt(track, progress),
                since: tick, until: tick + Int(jsRound(p.seconds * Double(tickRate)))))
    }
    return next
}

/// The timing sector (0-based) at main-loop `progress`.
public func sectorAt(_ track: Track, _ progress: Double) -> Int {
    var sector = 0
    for (i, start) in track.sectorStarts.enumerated() where progress >= start { sector = i }
    return sector
}

/// The sectors under a yellow flag, in order, each once.
public func yellowSectors(_ flags: [YellowFlag]) -> [Int] { Array(Set(flags.map(\.sector))).sorted() }

/// The side of the track `flag`'s crash was on: 1 right of the driving direction, −1 left.
public func crashSide(_ track: Track, _ flag: YellowFlag) -> Double {
    let road = roadOn(track, levelAt(track, flag.point, flag.progress))
    return locateOnLoop(road, flag.point).lateral >= 0 ? 1 : -1
}
