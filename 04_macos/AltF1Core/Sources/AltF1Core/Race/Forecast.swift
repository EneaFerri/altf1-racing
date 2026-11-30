/// A variable GP's weather (`race/forecast.ts`, 2.8, 01_docs/weather.md): the wetness it starts at
/// and the one it turns to during the race; one of them is 0.
public struct WeatherTurn: Hashable, Sendable {
    public var from: Double
    public var to: Double
}

/// A variable GP's turn of weather, drawn (`random` in [0, 1)) when the manager chooses it.
public func drawWeatherTurn(_ random: () -> Double, _ p: ForecastParams = .baseline) -> WeatherTurn {
    let startsWet = random() < 0.5
    let wet = between(p.wetness, random())
    return startsWet ? WeatherTurn(from: wet, to: 0) : WeatherTurn(from: 0, to: wet)
}

/// The weather until the race starts: dry, soaked, or a variable GP's starting wetness.
public func forecastBefore(_ weather: Weather, _ turn: WeatherTurn?) -> Forecast {
    if weather == .rain { return rainForecast }
    if weather == .variable, let turn { return [ForecastPoint(tick: 0, wetness: turn.from)] }
    return dryForecast
}

/// A variable GP's race (from tick `start`, `laps` laps of `lapLength` m): `turn.from` until the
/// weather turns, then `turn.to` reached in `turnLaps` laps (`raceForecast`).
public func raceForecast(
    _ turn: WeatherTurn, start: Int, laps: Int, lapLength: Double, _ random: () -> Double,
    _ p: ForecastParams = .baseline
) -> Forecast {
    let lapTicks = (lapLength / p.lapSpeed) * Double(tickRate)
    let begins = start + Int(jsRound(Double(laps) * lapTicks * between(p.turnAt, random())))
    let ends = begins + max(1, Int(jsRound(lapTicks * between(p.turnLaps, random()))))
    return [ForecastPoint(tick: begins, wetness: turn.from), ForecastPoint(tick: ends, wetness: turn.to)]
}

/// How the weather looks at a moment (`race/forecast.ts`, view only: a variable GP's turn drawn
/// smoothly): `cloud` how overcast and dark the sky (0 the clear one, 1 the rain's), `rain` how hard
/// it falls (0 none … 1 the full rain), `wet` how wet the track is drawn.
public struct WeatherStage: Hashable, Sendable {
    public var cloud: Double
    public var rain: Double
    public var wet: Double

    public init(cloud: Double, rain: Double, wet: Double) {
        self.cloud = cloud
        self.rain = rain
        self.wet = wet
    }
}

/// The look reads the forecast ahead (s): the clouds gather `cloudLead` before the track gets wet,
/// the rain starts `rainLead` before; fully overcast from a wetness of `overcastAt` on.
public enum WeatherLookParams {
    public static let cloudLead = 45.0
    public static let rainLead = 8.0
    public static let overcastAt = 0.45
}

/// The weather's look at `tick` under `forecast` (`weatherStage`): the sky clouds over and darkens,
/// then a few drops fall, harder and harder as the track gets wet; the reverse as it dries.
public func weatherStage(_ forecast: Forecast, tick: Int) -> WeatherStage {
    func ahead(_ seconds: Double) -> Double {
        wetnessAt(forecast, tick + Int(jsRound(seconds * Double(tickRate))))
    }
    let clouds = ahead(WeatherLookParams.cloudLead)
    let t = min(1, clouds / WeatherLookParams.overcastAt)
    return WeatherStage(
        cloud: t * t * (3 - 2 * t), rain: min(ahead(WeatherLookParams.rainLead), clouds),
        wet: wetnessAt(forecast, tick))
}

/// The look of a track steadily `wetness` wet (Test, a constant forecast, the dev wetness).
public func steadyWeatherStage(_ wetness: Double) -> WeatherStage {
    weatherStage([ForecastPoint(tick: 0, wetness: wetness)], tick: 0)
}

private func between(_ range: [Double], _ t: Double) -> Double {
    range[0] + (range[1] - range[0]) * t
}
