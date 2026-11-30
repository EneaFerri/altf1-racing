import { TICK_RATE } from '../config/sim';
import {
  DRY_FORECAST,
  FORECAST_PARAMS,
  RAIN_FORECAST,
  type Forecast,
  type ForecastParams,
  type Weather,
  wetnessAt,
} from '../config/weather';

/**
 * A variable GP's weather (2.8, 01_docs/weather.md): the wetness it starts at and the one it turns
 * to during the race. One of them is 0: it starts dry and rain comes, or it starts wet and dries.
 */
export interface WeatherTurn {
  readonly from: number;
  readonly to: number;
}

/** A variable GP's turn of weather, drawn (`random` in [0, 1)) when the manager chooses it. */
export function drawWeatherTurn(
  random: () => number,
  p: ForecastParams = FORECAST_PARAMS,
): WeatherTurn {
  const startsWet = random() < 0.5;
  const wet = between(p.wetness, random());
  return startsWet ? { from: wet, to: 0 } : { from: 0, to: wet };
}

/** The weather until the race starts: dry, soaked, or a variable GP's starting wetness. */
export function forecastBefore(weather: Weather, turn: WeatherTurn | null): Forecast {
  if (weather === 'rain') return RAIN_FORECAST;
  if (weather === 'variable' && turn) return [{ tick: 0, wetness: turn.from }];
  return DRY_FORECAST;
}

/**
 * A variable GP's race (from tick `start`, `laps` laps of `lapLength` m): `turn.from` until the
 * weather turns, a random share of the distance in (`turnAt`), then `turn.to` reached in `turnLaps`
 * laps (reckoned at `lapSpeed`).
 */
export function raceForecast(
  turn: WeatherTurn,
  start: number,
  laps: number,
  lapLength: number,
  random: () => number,
  p: ForecastParams = FORECAST_PARAMS,
): Forecast {
  const lapTicks = (lapLength / p.lapSpeed) * TICK_RATE;
  const begins = start + Math.round(laps * lapTicks * between(p.turnAt, random()));
  const ends = begins + Math.max(1, Math.round(lapTicks * between(p.turnLaps, random())));
  return [
    { tick: begins, wetness: turn.from },
    { tick: ends, wetness: turn.to },
  ];
}

/**
 * How the weather looks at a moment (view only, 2.8: a variable GP's turn drawn smoothly, owner
 * 2026-11-30): `cloud` how overcast and dark the sky (0 the theme's own, 1 the rain's), `rain` how
 * hard it falls (0 none … 1 the full rain's drops), `wet` how wet the track is drawn.
 */
export interface WeatherStage {
  readonly cloud: number;
  readonly rain: number;
  readonly wet: number;
}

/**
 * The look reads the forecast ahead (s): the clouds gather `cloudLead` before the track gets wet
 * (and clear before it dries), the rain starts `rainLead` before; fully overcast from a wetness of
 * `overcastAt` on.
 */
export const WEATHER_LOOK_PARAMS = { cloudLead: 45, rainLead: 8, overcastAt: 0.45 } as const;

/**
 * The weather's look at `tick` under `forecast`: the sky clouds over and darkens, then a few drops
 * fall, harder and harder as the track gets wet (the reverse as it dries: the rain eases with the
 * clouds clearing ahead of the track). A steady forecast gives a steady look (a rain GP: 1, 1, 1).
 */
export function weatherStage(
  forecast: Forecast,
  tick: number,
  p: typeof WEATHER_LOOK_PARAMS = WEATHER_LOOK_PARAMS,
): WeatherStage {
  const ahead = (seconds: number): number =>
    wetnessAt(forecast, tick + Math.round(seconds * TICK_RATE));
  const clouds = ahead(p.cloudLead);
  return {
    cloud: smoothstep(Math.min(1, clouds / p.overcastAt)),
    rain: Math.min(ahead(p.rainLead), clouds),
    wet: wetnessAt(forecast, tick),
  };
}

/** The look of a track steadily `wetness` wet (Test's dev rain, a constant forecast). */
export function steadyWeatherStage(wetness: number): WeatherStage {
  return weatherStage([{ tick: 0, wetness }], 0);
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function between([min, max]: readonly [number, number], t: number): number {
  return min + (max - min) * t;
}
