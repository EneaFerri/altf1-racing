import { BOT_DRIVER, type BotParams } from '../config/bot';
import type { CarParams } from '../config/car';
import type { PitParams } from '../config/pit';
import { SLOPE_PARAMS, type SlopeParams } from '../config/slope';
import type { WetParams } from '../config/weather';
import { wrapAngle } from '../math/angle';
import { add, distance, dot, headingOf, scale, sub, type Vec2 } from '../math/vec2';
import { bankSlope } from '../track/query';
import type { Track, TrackSample } from '../track/types';

/**
 * What a bot aims for at each centreline sample of the road it drives. Pure data, rebuilt when
 * params change.
 */
export interface BotPlan {
  /** The closed road the bot drives: the main loop, or a route through a branch (`shortcuts`). */
  readonly road: Track;
  /** Racing line: signed offset from the centreline (m, + = right), per sample. */
  readonly lateral: readonly number[];
  /** Racing line points (centreline + lateral), per sample. */
  readonly line: readonly Vec2[];
  /** Highest speed to carry through each sample (m/s), braking zones included. */
  readonly speed: readonly number[];
}

/** The bot's car: the player's `CarParams` with `performance` applied to acceleration and top speed. */
export function botCarParams(car: CarParams, bot: BotParams): CarParams {
  return {
    ...car,
    engineAccel: car.engineAccel * bot.performance,
    maxSpeed: car.maxSpeed * bot.performance,
  };
}

/**
 * Builds a bot's racing line and speed profile for `track`:
 * 1. the racing line: the centreline pulled straight, outside → apex → outside, within `lineCut` of
 *    the usable half-width (see `relaxLine`);
 * 2. the speed through each point is what the car can turn at there (from `CarParams`, so retuning
 *    the car keeps bots valid), scaled by `cornerSpeed` and capped by `topSpeed`;
 * 3. a backward pass makes the bot brake in time (`brakeUse` of `brakeDecel`, less downhill and
 *    more uphill on an elevated track: `slope`) for what comes next.
 * `player` is the player's car; the bot's own car (`botCarParams`) is derived from it.
 * On a wet track (`wet`, 01_docs/weather.md) it plans with the wet brakes and grip.
 */
export function buildBotPlan(
  track: Track,
  player: CarParams,
  bot: BotParams,
  slope: SlopeParams = SLOPE_PARAMS,
  wet?: WetParams,
): BotPlan {
  // A shortcut, never the pit lane (that is `buildPitPlan`'s).
  const shortcut = track.routes.find((route) => !route.pit);
  const car = wet ? wetPlanCar(player, wet) : player;
  return planRoad(bot.shortcuts ? (shortcut ?? track) : track, car, bot, slope);
}

/**
 * A bot's plan for a lap through the pit lane (`track` built with its pit lane) to stop in box
 * `box`: the same racing line and speeds on the pit lane's route, no faster than the speed limit
 * between the limit lines and slow enough to stop (`pit.boxSpeed`) as it reaches its box, where the
 * stop starts by itself (`sim/pit.ts`); it brakes in time for both like for a corner.
 * See 01_docs/bot.md#pit-stops.
 */
export function buildPitPlan(
  track: Track,
  player: CarParams,
  bot: BotParams,
  box: number,
  pit: PitParams,
  slope: SlopeParams = SLOPE_PARAMS,
  wet?: WetParams,
): BotPlan {
  const road = track.routes.find((route) => route.pit);
  if (!road) throw new Error(`${track.name}: no pit lane to plan a stop through`);
  const rules = road.pitRules!;
  const at = rules.boxes[box % rules.boxes.length]!;
  const car = wet ? wetPlanCar(player, wet) : player;
  return planRoad(road, car, bot, slope, ({ distance: d }) => {
    // Just before the box: slow enough for the stop to begin; if it still hasn't, just after it too.
    const reach = pit.boxReach - PIT_STOP_MARGIN;
    if (d >= at - reach && d <= at) return pit.boxSpeed / 2;
    if (d > at && d <= at + reach) return pit.boxSpeed - PIT_LIMIT_MARGIN;
    if (d >= rules.limitFrom && d <= rules.limitTo) return rules.speedLimit - PIT_LIMIT_MARGIN;
    return Infinity;
  });
}

/** The bot aims to be this far (m) inside its box's reach when it gets slow enough to stop. */
const PIT_STOP_MARGIN = 1;
/** The bot keeps this much (m/s) under the pit lane's speed limit, and its box's. */
const PIT_LIMIT_MARGIN = 0.5;

/**
 * The car as a bot plans it on a wet track: the brakes as weak as the wet makes them, the yaw it
 * counts on in corners scaled like the grip (a car sliding wider must corner slower).
 * Planning only: the simulation applies the wet itself.
 */
function wetPlanCar(car: CarParams, wet: WetParams): CarParams {
  return {
    ...car,
    brakeDecel: car.brakeDecel * wet.traction * wet.brake,
    maxYawRate: car.maxYawRate * wet.grip ** WET_YAW_SHARE,
  };
}

/** How much of the wet grip loss a bot takes off its cornering yaw (0 = none, 1 = all). */
const WET_YAW_SHARE = 0.5;

/** Braking never counts on less than this share of the planned deceleration (steep descents). */
const MIN_BRAKING = 0.25;

/**
 * The plan on `track`; `cap`, if given, limits the speed at each sample (the pit lane's limit and
 * the stop in the box), and the braking pass makes the bot slow down in time for it.
 */
function planRoad(
  track: Track,
  player: CarParams,
  bot: BotParams,
  slope: SlopeParams,
  cap?: (sample: TrackSample) => number,
): BotPlan {
  const car = botCarParams(player, bot);
  const n = track.samples.length;
  const at = <T>(list: readonly T[], i: number): T => list[((i % n) + n) % n]!;

  const lateral = relaxLine(track, bot.lineCut);
  const line = track.samples.map((s, i) => add(s.position, scale(s.normal, lateral[i]!)));

  const topSpeed = bot.topSpeed * car.maxSpeed;
  const curvature = line.map((_, i) => lineCurvature(line, i, at));
  const speed = curvature.map((k, i) => {
    // A banked corner holds the car: it turns harder towards the low side (`slopeUnder`).
    const s = track.samples[i]!;
    const tilt = slope.bankTurn * -bankSlope(s, lateral[i]!) * Math.sign(k);
    // The pit lane has walls either side: no cutting its bends.
    const care = track.pit && s.distance >= track.branch!.from ? BOT_DRIVER.pitLaneCare : 1;
    const turning = cornerSpeed(Math.abs(k), car, bot, (1 + tilt) * care);
    return Math.min(topSpeed, turning, cap ? cap(s) : Infinity);
  });

  // Braking: going backwards round the loop (twice, so the start line wraps), no point may need
  // more deceleration than planned to reach the next one's speed.
  const planned = bot.brakeUse * car.brakeDecel;
  // Gravity along the slope helps braking uphill and works against it downhill.
  const decelAt = (i: number): number =>
    track.elevated
      ? Math.max(
          MIN_BRAKING * planned,
          planned + slope.gravity * slope.factor * track.samples[i]!.grade,
        )
      : planned;
  for (let pass = 0; pass < 2 * n; pass++) {
    const i = n - 1 - (pass % n);
    const next = (i + 1) % n;
    const reachable = Math.sqrt(
      speed[next]! ** 2 + 2 * decelAt(i) * distance(line[i]!, line[next]!),
    );
    if (reachable < speed[i]!) speed[i] = reachable;
  }
  return { road: track, lateral, line, speed };
}

/** Signed curvature (1/m, + = right) of the racing line at point `i`, over two samples each side. */
function lineCurvature(
  line: readonly Vec2[],
  i: number,
  at: (list: readonly Vec2[], i: number) => Vec2,
): number {
  const before = sub(at(line, i), at(line, i - 2));
  const after = sub(at(line, i + 2), at(line, i));
  const arc = (distance(at(line, i - 2), at(line, i)) + distance(at(line, i), at(line, i + 2))) / 2;
  // Heading decreases when turning right, so negate to make right turns positive.
  return arc > 0 ? -wrapAngle(headingOf(after) - headingOf(before)) / arc : 0;
}

/**
 * Highest speed at which the car's grip-mode yaw rate can follow `curvature`, using `cornerSpeed`
 * of it. Yaw at speed v is `maxYawRate · (1 − highSpeedSteerLoss · v / maxSpeed)`, and following
 * the curve needs `v · curvature`: solving the equality for v gives the formula below. `hold`: the
 * banking's share of the yaw rate (1 on a level road).
 */
function cornerSpeed(curvature: number, car: CarParams, bot: BotParams, hold: number): number {
  const yaw = bot.cornerSpeed * car.maxYawRate * hold;
  return yaw / (curvature + (yaw * car.highSpeedSteerLoss) / car.maxSpeed);
}

/**
 * Racing line as signed offsets from the centreline. Starts on the centreline and repeatedly moves
 * every point to the midpoint of its neighbours `lineSpan` m before and after (projected back onto
 * the sample's normal), like a string pulled tight between the track edges: the result runs
 * outside → apex → outside and has the lowest curvature the allowed width permits.
 * The width allowed is `cut` of each sample's half-width minus `edgeMargin`.
 */
function relaxLine(track: Track, cut: number): number[] {
  const samples = track.samples;
  const n = samples.length;
  const span = Math.max(1, Math.round((BOT_DRIVER.lineSpan * n) / track.length));
  const room = samples.map((s) => cut * Math.max(0, s.halfWidth - BOT_DRIVER.edgeMargin));
  const lateral = samples.map(() => 0);
  const point = (i: number): Vec2 => {
    const j = ((i % n) + n) % n;
    return add(samples[j]!.position, scale(samples[j]!.normal, lateral[j]!));
  };
  for (let iteration = 0; iteration < BOT_DRIVER.lineIterations; iteration++) {
    for (let i = 0; i < n; i++) {
      const mid = scale(add(point(i - span), point(i + span)), 0.5);
      const offset = dot(sub(mid, samples[i]!.position), samples[i]!.normal);
      lateral[i] = Math.max(-room[i]!, Math.min(room[i]!, offset));
    }
  }
  return lateral;
}
