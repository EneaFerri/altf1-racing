/// The gear for `speed` (m/s), from the one engaged (1-based): up past `upshiftAt` of its top
/// speed, down below `downshiftAt` of the lower gear's, so it never hunts between two
/// (`engine.ts`).
public func gearFor(_ speed: Double, _ gear: Int, _ params: GearboxParams) -> Int {
    let tops = params.gearTopSpeeds
    var g = min(max(gear, 1), tops.count)
    while g < tops.count && speed > tops[g - 1] * params.upshiftAt { g += 1 }
    while g > 1 && speed < tops[g - 2] * params.downshiftAt { g -= 1 }
    return g
}

/// The engine's revs in `gear` at `speed` (m/s) with `throttle` (0..1): the wheels' revs, never
/// below idle; at walking speed the clutch lets the throttle rev it towards `launchRpm`.
public func engineRpm(_ speed: Double, _ gear: Int, _ throttle: Double, _ params: GearboxParams) -> Double {
    let tops = params.gearTopSpeeds
    let top = gear >= 1 && gear <= tops.count ? tops[gear - 1] : tops[0]
    let wheels = (params.maxRpm * speed) / top
    let clutch = params.idleRpm + (params.launchRpm - params.idleRpm) * throttle
    return min(max(wheels, gear == 1 ? clutch : params.idleRpm), params.maxRpm)
}
