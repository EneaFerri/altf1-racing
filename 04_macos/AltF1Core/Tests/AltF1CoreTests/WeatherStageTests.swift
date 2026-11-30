import Testing

@testable import AltF1Core

/// The weather's look (`weatherStage`) as the web's: the same numbers (`race/forecast.ts`).
@Suite struct WeatherStageTests {
    /// Rain coming (0 → 0.8 from 100 s to 220 s) and drying (the reverse): tick, cloud, rain, wet,
    /// as the TypeScript gives them.
    static let cases: [(String, Int, Double, Double, Double)] = [
        ("coming", 3000, 0, 0, 0),
        ("coming", 3600, 0.015648021134989584, 0, 0),
        ("coming", 5600, 0.6012257240220457, 0.008888888888888889, 0),
        ("coming", 6000, 0.7407407407407407, 0.05333333333333334, 0),
        ("coming", 9000, 1, 0.38666666666666666, 0.3333333333333333),
        ("coming", 12000, 1, 0.72, 0.6666666666666666),
        ("coming", 13200, 1, 0.8, 0.8),
        ("drying", 3000, 1, 0.8, 0.8),
        ("drying", 3600, 1, 0.7666666666666667, 0.8),
        ("drying", 5600, 1, 0.5444444444444445, 0.8),
        ("drying", 6000, 1, 0.5, 0.8),
        ("drying", 9000, 0.3099121068942745, 0.16666666666666674, 0.46666666666666673),
        ("drying", 12000, 0, 0, 0.13333333333333341),
        ("drying", 13200, 0, 0, 0),
    ]

    @Test func looksLikeTheWeb() {
        let forecasts: [String: Forecast] = [
            "coming": [ForecastPoint(tick: 6000, wetness: 0), ForecastPoint(tick: 13200, wetness: 0.8)],
            "drying": [ForecastPoint(tick: 6000, wetness: 0.8), ForecastPoint(tick: 13200, wetness: 0)],
        ]
        for (name, tick, cloud, rain, wet) in Self.cases {
            let stage = weatherStage(forecasts[name]!, tick: tick)
            #expect(abs(stage.cloud - cloud) < 1e-12, "\(name) \(tick) cloud")
            #expect(abs(stage.rain - rain) < 1e-12, "\(name) \(tick) rain")
            #expect(abs(stage.wet - wet) < 1e-12, "\(name) \(tick) wet")
        }
    }

    @Test func isSteadyUnderASteadyForecast() {
        #expect(steadyWeatherStage(0) == WeatherStage(cloud: 0, rain: 0, wet: 0))
        #expect(steadyWeatherStage(1) == WeatherStage(cloud: 1, rain: 1, wet: 1))
    }
}
