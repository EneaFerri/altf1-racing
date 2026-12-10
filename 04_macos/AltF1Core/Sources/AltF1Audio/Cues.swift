import AltF1Core

/// One crash of the own car, as loud as it was hard (`cues.ts`).
public struct ImpactCue: Codable, Hashable, Sendable {
    /// 0..1.
    public var level: Double
    /// A wall (steel and concrete ring a little), else another car.
    public var wall: Bool

    public init(level: Double, wall: Bool) {
        self.level = level
        self.wall = wall
    }
}

/// What the own car sounds like after one tick: the synthesizer's input (`CarSynth.set`). Plain
/// data, worked out from the simulation's state and the player's own input only.
public struct SoundCues: Codable, Hashable, Sendable {
    /// False with no own car on the track (spectating, the results): everything falls silent.
    public var running: Bool
    public var rpm: Double
    /// The throttle the engine works against (0..1); 0 while a shift cuts the power.
    public var load: Double
    /// The tyres squealing (0..1): a hard stop from a very high speed.
    public var squeal: Double
    /// The tyres scrubbing through a fast corner (0..1): a light scrape.
    public var scrub: Double
    /// Wheels off the asphalt, times the speed (0..1 each).
    public var grass: Double
    public var gravel: Double
    /// Wheels on a kerb, times the speed (0..1).
    public var kerb: Double
    /// m/s: the kerb's bumps come faster with it.
    public var speed: Double
    /// The crashes of this tick.
    public var impacts: [ImpactCue]

    public static let silent = SoundCues(
        running: false, rpm: 0, load: 0, squeal: 0, scrub: 0, grass: 0, gravel: 0, kerb: 0, speed: 0, impacts: [])
}

/// What the cues remember from one tick to the next.
public struct CueMemory: Codable, Hashable, Sendable {
    public var gear: Int
    /// Ticks of power still cut by the last shift.
    public var cut: Int

    public static let new = CueMemory(gear: 1, cut: 0)
}

/// The cues of car `id` in `state` (the tick just simulated), driven with `input`. Pure: one call
/// per tick, the memory handed back to the next one.
public func soundCues(
    _ state: GameState, _ id: CarId, _ input: InputCommand, _ memory: CueMemory, _ params: AudioParams = .baseline
) -> (cues: SoundCues, memory: CueMemory) {
    guard let car = state.car(id) else { return (.silent, .new) }
    let c = params.cues
    let speed = car.velocity.length

    let gear = gearFor(speed, memory.gear, params.gearbox)
    let cut = gear != memory.gear ? params.gearbox.shiftCutTicks : max(memory.cut - 1, 0)
    let throttle = max(input.throttle, input.reverse)
    let rpm = engineRpm(speed, gear, throttle, params.gearbox)

    let wheels = car.wheelSurfaces
    func share(_ match: (Surface) -> Bool) -> Double {
        Double(wheels.filter(match).count) / Double(max(wheels.count, 1))
    }
    let pace = clamp01(speed / c.rumbleFullSpeed)
    let onRoad = share { $0 == .asphalt || $0 == .kerb || $0 == .highKerb }

    let ahead = Vec2.forward(car.heading)
    let rolling: Double = car.velocity.dot(ahead) > 0 ? 1 : 0
    let brake =
        ramp(car.brakePressure, c.brakeSquealFrom, c.brakeSquealFull)
        * ramp(speed, c.brakeSquealSpeed, c.brakeSquealSpeedFull) * rolling
    let sideways = abs(ahead.cross(car.velocity))
    let scrub = ramp(sideways, c.scrubFrom, c.scrubFull) * ramp(speed, c.scrubSpeed, c.scrubSpeedFull)

    let impacts = state.impacts
        .filter { $0.carId == id && $0.strength >= c.impactFrom }
        .map { ImpactCue(level: clamp01($0.strength / c.impactFull), wall: $0.other == "wall") }

    let cues = SoundCues(
        running: true,
        rpm: rpm,
        load: cut > 0 ? 0 : throttle,
        squeal: brake * onRoad,
        scrub: scrub * onRoad,
        grass: share { $0 == .grass } * pace,
        gravel: share { $0 == .gravel } * pace,
        kerb: share { $0 == .kerb || $0 == .highKerb } * pace,
        speed: speed,
        impacts: impacts)
    return (cues, CueMemory(gear: gear, cut: cut))
}

private func clamp01(_ x: Double) -> Double { min(max(x, 0), 1) }

/// 0 at `from`, 1 at `to`, straight between.
private func ramp(_ x: Double, _ from: Double, _ to: Double) -> Double { clamp01((x - from) / (to - from)) }
