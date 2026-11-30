import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../config/sim';
import { DRY_FORECAST, FORECAST_PARAMS as P, RAIN_FORECAST, wetnessAt } from '../config/weather';
import {
  drawWeatherTurn,
  forecastBefore,
  raceForecast,
  steadyWeatherStage,
  weatherStage,
  WEATHER_LOOK_PARAMS as L,
} from './forecast';

/** A `random` handing out `values` in turn. */
const draws = (...values: number[]): (() => number) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('a variable GP’s weather (2.8)', () => {
  it('draws a dry start turning wet, or a wet start drying out', () => {
    expect(drawWeatherTurn(draws(0.9, 0))).toEqual({ from: 0, to: P.wetness[0] });
    expect(drawWeatherTurn(draws(0.1, 1))).toEqual({ from: P.wetness[1], to: 0 });
  });

  it('holds the starting wetness until the race', () => {
    expect(forecastBefore('dry', null)).toBe(DRY_FORECAST);
    expect(forecastBefore('rain', null)).toBe(RAIN_FORECAST);
    expect(forecastBefore('variable', { from: 0.7, to: 0 })).toEqual([{ tick: 0, wetness: 0.7 }]);
  });

  it('turns during the race, within its share of the distance, over its laps', () => {
    const start = 10_000;
    const laps = 10;
    const lapLength = 4500;
    const forecast = raceForecast({ from: 0, to: 0.8 }, start, laps, lapLength, draws(0, 1));
    const lapTicks = (lapLength / P.lapSpeed) * TICK_RATE;
    expect(forecast[0]!.tick).toBe(start + Math.round(laps * lapTicks * P.turnAt[0]));
    expect(forecast[1]!.tick - forecast[0]!.tick).toBe(Math.round(lapTicks * P.turnLaps[1]));
    expect(wetnessAt(forecast, start)).toBe(0);
    expect(wetnessAt(forecast, forecast[1]!.tick)).toBe(0.8);
  });
});

describe('weatherStage (how the weather looks)', () => {
  /** Rain comes from 100 s to 220 s (a 2-lap turn), to 0.8. */
  const coming = [
    { tick: 100 * TICK_RATE, wetness: 0 },
    { tick: 220 * TICK_RATE, wetness: 0.8 },
  ];
  const at = (seconds: number) => weatherStage(coming, seconds * TICK_RATE);

  it('is steady under a steady forecast: the dry and the rain GP as before', () => {
    expect(weatherStage(DRY_FORECAST, 500)).toEqual({ cloud: 0, rain: 0, wet: 0 });
    expect(weatherStage(RAIN_FORECAST, 500)).toEqual({ cloud: 1, rain: 1, wet: 1 });
    expect(steadyWeatherStage(0.3).wet).toBe(0.3);
  });

  it('clouds over before the rain, rains before the track is wet, all of it smoothly', () => {
    // Long before: the theme's sky.
    expect(at(100 - L.cloudLead - 1)).toEqual({ cloud: 0, rain: 0, wet: 0 });
    // The clouds gather while the track is still dry, and no drop falls yet.
    const gathering = at(100 - L.rainLead - 1);
    expect(gathering.cloud).toBeGreaterThan(0);
    expect(gathering.rain).toBe(0);
    expect(gathering.wet).toBe(0);
    // A few drops just before the track gets wet; harder and harder as it does.
    expect(at(100).rain).toBeGreaterThan(0);
    expect(at(100).rain).toBeLessThan(0.1);
    expect(at(200).rain).toBeGreaterThan(at(150).rain);
    // Fully overcast while the rain still builds.
    expect(at(150).cloud).toBe(1);
    expect(at(150).rain).toBeLessThan(0.8);
    // Never a jump: every look moves a little from one second to the next.
    for (let s = 40; s < 240; s++) {
      const [a, b] = [at(s), at(s + 1)];
      expect(Math.abs(b.cloud - a.cloud)).toBeLessThan(0.06);
      expect(Math.abs(b.rain - a.rain)).toBeLessThan(0.06);
      expect(Math.abs(b.wet - a.wet)).toBeLessThan(0.06);
    }
  });

  it('drying: the rain eases and the clouds clear ahead of the track', () => {
    const drying = [
      { tick: 100 * TICK_RATE, wetness: 0.8 },
      { tick: 220 * TICK_RATE, wetness: 0 },
    ];
    const stage = weatherStage(drying, 180 * TICK_RATE);
    expect(stage.rain).toBeLessThan(stage.wet);
    expect(weatherStage(drying, 200 * TICK_RATE).cloud).toBeLessThan(
      weatherStage(drying, 150 * TICK_RATE).cloud,
    );
  });
});
