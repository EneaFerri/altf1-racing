/**
 * Whether a circuit asks for the brakes where the real one does. Wherever the real pole lap slows
 * down (the profile's speed, OpenF1), the game's own simulation drives the corner flat out, with
 * many steerings; used by difficulty.ts (prints it).
 */
import {
  BOT_PARAMS,
  botCarParams,
  botInput,
  buildBotPlan,
  CAR_PARAMS,
  COLLISION_PARAMS,
  createGame,
  findCar,
  findLap,
  headingOf,
  locateOnTrack,
  NEUTRAL_INPUT,
  NEW_BOT_MEMORY,
  SLIPSTREAM_PARAMS,
  stepGame,
  sub,
  SURFACE_PARAMS,
  TICK_RATE,
  wrapAngle,
  type BotPlan,
  type GameState,
  type Track,
} from '../../01_packages/shared/src/index.ts';
import { fullyOffTrack } from '../../01_packages/shared/src/race/trackLimits.ts';
import type { CircuitProfile } from './openf1.ts';

/** The real lap slows down where its speed falls at least this much (km/h) before rising again. */
const REAL_DROP = 6;
/** A flat-out run starts this far before the real braking point and lasts this far past the apex (m, real). */
const RUN_UP = 60;
const RUN_OUT = 130;
/** The flat-out driver steers at the racing line this far ahead (m, and s of travel), this hard. */
const LOOK_AHEAD = [6, 12, 18];
const LOOK_AHEAD_TIME = [0.12, 0.2, 0.3];
const STEER_GAIN = [3, 6];
/** A lap, or a corner's flat-out run, longer than this never ends: the car is stuck (s). */
const STUCK_LAP = 240;
const STUCK_CORNER = 25;
/** How much of the road's width its racing lines use. */
const LINE_CUTS = [0.85, 1];

export interface RealCorner {
  /** Where the real lap starts slowing, and where it is slowest (m from the line). */
  readonly from: number;
  readonly apex: number;
  /** Real speed there (km/h). */
  readonly speed: number;
}

/** A real corner in the game. */
export interface CornerReport extends RealCorner {
  /** The Hard bot's lowest speed there (km/h). */
  readonly game: number;
  /** How many of the flat-out steerings get through without leaving the road, and out of how many. */
  readonly flat: number;
  readonly ways: number;
  /** The fastest of those against the Hard bot (s; negative: faster). */
  readonly gain: number;
}

export interface DifficultyReport {
  readonly corners: readonly CornerReport[];
  /** The best whole lap never lifting against the real pole (s); null: off the road every time. */
  readonly neverLifting: number | null;
}

/** The real corners: each fall of the pole lap's speed by REAL_DROP or more. */
export function realCorners({ speed, spacing }: CircuitProfile): RealCorner[] {
  const n = speed.length;
  const at = (i: number): number => speed[i % n]!;
  // From the fastest point, so that no fall is cut by the line.
  const first = speed.indexOf(Math.max(...speed));
  const corners: RealCorner[] = [];
  let [top, bottom] = [first, first];
  for (let i = first; i <= first + n; i++) {
    if (at(i) < at(bottom)) bottom = i;
    if (at(bottom) <= at(top) - REAL_DROP && (at(i) >= at(bottom) + REAL_DROP || i === first + n)) {
      const metres = (k: number): number => Math.round((k % n) * spacing);
      corners.push({ from: metres(top), apex: metres(bottom), speed: Math.round(at(bottom)) });
      [top, bottom] = [i, i];
    } else if (at(i) >= at(top)) {
      [top, bottom] = [i, i];
    }
  }
  return corners.sort((a, b) => a.apex - b.apex);
}

/** The report of `track`; of the corner at `only` (its `apex`) alone, without the whole lap, if given. */
export function difficultyOf(
  track: Track,
  profile: CircuitProfile,
  only?: number,
): DifficultyReport {
  /** Game metres along the lap per real one. */
  const scale = track.length / profile.length;
  const n = track.samples.length;
  const level = BOT_PARAMS.hard;
  const ctx = {
    track,
    carParams: CAR_PARAMS,
    surfaceParams: SURFACE_PARAMS,
    collisionParams: COLLISION_PARAMS,
    slipstreamParams: SLIPSTREAM_PARAMS,
  };
  const distanceOf = (state: GameState): number => findLap(state, 'bot')!.distance;

  /** Every tick of the Hard bot's flying lap. */
  const botLap = (): GameState[] => {
    const plan = buildBotPlan(track, CAR_PARAMS, level);
    const botCtx = { ...ctx, carParamsById: { bot: botCarParams(CAR_PARAMS, level) } };
    let state = createGame(track, ['bot']);
    let memory = NEW_BOT_MEMORY;
    const lap: GameState[] = [];
    // The first lap starts from the grid.
    for (let ticks = 0; findLap(state, 'bot')!.laps < 2; ticks++) {
      if (ticks > 2 * STUCK_LAP * TICK_RATE)
        throw new Error('the Hard bot does not finish its laps');
      const result = botInput(findCar(state, 'bot')!, plan, memory);
      memory = result.memory;
      state = stepGame(state, { bot: result.input }, botCtx);
      if (findLap(state, 'bot')!.laps === 1) lap.push(state);
    }
    return lap;
  };

  /**
   * Full throttle from `start`, steering at `line`: the ticks until `done`, or null when the car
   * leaves the road or hits a wall first.
   */
  const flatOut = (
    start: GameState,
    line: BotPlan,
    [ahead, time, gain]: readonly [number, number, number],
    done: (state: GameState) => boolean,
    stuck: number,
  ): number | null => {
    let state = start;
    for (let ticks = 0; ticks <= stuck * TICK_RATE; ticks++) {
      if (done(state)) return ticks;
      const car = findCar(state, 'bot')!;
      const speed = Math.hypot(car.velocity.x, car.velocity.z);
      const here = locateOnTrack(track, car.position).index;
      const step = Math.round(((ahead + time * speed) * n) / track.length);
      const aim = line.line[(here + step) % n]!;
      const error = wrapAngle(headingOf(sub(aim, car.position)) - car.heading);
      const steer = Math.max(-1, Math.min(1, -error * gain));
      state = stepGame(state, { bot: { ...NEUTRAL_INPUT, throttle: 1, steer } }, ctx);
      if (state.impacts.length > 0 || fullyOffTrack(track, findCar(state, 'bot')!)) return null;
    }
    return null;
  };
  const drivers = LINE_CUTS.map((lineCut) =>
    buildBotPlan(track, CAR_PARAMS, { ...level, lineCut }),
  ).flatMap((line) =>
    LOOK_AHEAD.flatMap((a) =>
      LOOK_AHEAD_TIME.flatMap((t) =>
        STEER_GAIN.map((g) => ({ line, steering: [a, t, g] as const })),
      ),
    ),
  );
  /** The ticks of each flat-out run from `start` to `done` that stays on the road. */
  const runs = (start: GameState, done: (state: GameState) => boolean, stuck: number): number[] =>
    drivers
      .map(({ line, steering }) => flatOut(start, line, steering, done, stuck))
      .filter((ticks): ticks is number => ticks !== null);

  const lap = botLap();
  const nearest = (metres: number): number => {
    const gap = (state: GameState): number => Math.abs(distanceOf(state) - metres);
    return lap.reduce((best, state, i) => (gap(state) < gap(lap[best]!) ? i : best), 0);
  };
  const wanted = realCorners(profile).filter((c) => only === undefined || c.apex === only);
  const corners = wanted.map((corner): CornerReport => {
    const real = profile.length;
    const first = nearest(((corner.from - RUN_UP + real) % real) * scale);
    const start = lap[first]!;
    const from = distanceOf(start);
    /** Metres driven since the start, over the line too. */
    const driven = (state: GameState): number =>
      (distanceOf(state) - from + track.length) % track.length;
    const until = (metres: number): number =>
      ((corner.apex + metres) * scale - from + track.length) % track.length;
    const past = (state: GameState): boolean => driven(state) >= until(RUN_OUT);
    const through = runs(start, past, STUCK_CORNER);
    const onwards = [...lap.slice(first), ...lap.slice(0, first)];
    const bot = onwards.findIndex(past);
    const speeds = onwards
      .slice(
        0,
        onwards.findIndex((state) => driven(state) >= until(RUN_OUT / 2)),
      )
      .map((state) => findCar(state, 'bot')!.velocity)
      .map((v) => Math.hypot(v.x, v.z) * 3.6);
    return {
      ...corner,
      game: Math.round(Math.min(...speeds)),
      flat: through.length,
      ways: drivers.length,
      gain: through.length > 0 ? (Math.min(...through) - bot) / TICK_RATE : 0,
    };
  });
  const whole =
    only === undefined ? runs(lap[0]!, (state) => findLap(state, 'bot')!.laps > 1, STUCK_LAP) : [];
  return {
    corners,
    neverLifting:
      whole.length > 0 && profile.pole ? Math.min(...whole) / TICK_RATE - profile.pole.time : null,
  };
}
