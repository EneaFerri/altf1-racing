import type { CarParams } from '../config/car';
import type { CollisionParams } from '../config/collision';
import type { DamageParams } from '../config/damage';
import { FIXED_DT } from '../config/sim';
import type { SlipstreamParams } from '../config/slipstream';
import { SLOPE_PARAMS, type SlopeParams } from '../config/slope';
import { slideFrom, weatherCompound, type TyreParams } from '../config/tyres';
import type { SurfaceParams } from '../config/surfaces';
import { distance, dot, forward, headingOf, length, right, type Vec2 } from '../math/vec2';
import { gridSlot, levelAt, levelOf, locateOnTrack, roadOn } from '../track/query';
import type { Surface, Track } from '../track/types';
import { NEUTRAL_INPUT, type InputCommand } from '../types/input';
import { createCar, SAFETY_CAR_ID, stepCar, type CarId, type CarState } from './car';
import { resolveCollisions } from './collision/resolve';
import type { ImpactEvent } from './collision/types';
import {
  damagedInput,
  damagedParams,
  limpSpeed,
  NO_PUNCTURES,
  puncturedInput,
  puncturedParams,
  puncturedTyres,
  stepDamage,
} from './damage';
import { heldInBox, inBox, limitedSpeed, pitStep, type PitRules } from './pit';
import { createLapState, stepLap, type LapState } from './laps';
import { slipstreamEffect, slipstreamFactor } from './slipstream';
import { NEW_MEDIUMS, tyredParams, wearTyres, type TyreState } from './tyres';
import { carSurface } from './surface';
import {
  puddleShare,
  trackWetness,
  tyreWetParams,
  wetSurfaceEffect,
  type WetTrack,
} from './weather';

/** Complete simulation state. Plain data only, so it can be copied, compared and sent over the network. */
export interface GameState {
  /** Number of fixed steps simulated so far. */
  readonly tick: number;
  /** Sorted by id, so every machine updates them in the same order. */
  readonly cars: readonly CarState[];
  /** Impacts that happened during the last tick only (empty most of the time). */
  readonly impacts: readonly ImpactEvent[];
  /** Lap timing, one per car, in the same order as `cars`. */
  readonly laps: readonly LapState[];
}

/** Static data the simulation reads but never changes. Not part of GameState (not cloned, not sent). */
export interface SimContext {
  readonly track: Track;
  readonly carParams: CarParams;
  /** Cars that drive a different car than `carParams` (e.g. a bot with a performance edge). */
  readonly carParamsById?: Readonly<Record<CarId, CarParams>>;
  readonly surfaceParams: Readonly<Record<Surface, SurfaceParams>>;
  readonly collisionParams: CollisionParams;
  readonly slipstreamParams: SlipstreamParams;
  /** Slopes on an elevated track (Monaco); left out: SLOPE_PARAMS. */
  readonly slopeParams?: SlopeParams;
  /** Cars take damage (Phase 4: the Grand Prix only); left out: no damage, no `CarState.damage`. */
  readonly damage?: DamageParams;
  /**
   * The pit lane's rules (Phase 4: the Grand Prix, on a track built with its pit lane): the speed
   * limit and the stops in each car's box. Left out: neither.
   */
  readonly pit?: PitRules;
  /**
   * A wet track (2.7, the rain: 01_docs/weather.md): less grip and braking, and its puddles
   * (`placePuddles`) under the wheels; how wet by its forecast (2.8). With `tyres`, by each car's
   * compound (T.2: `tyreWetParams`); without, as `params`. Left out: dry.
   */
  readonly weather?: WetTrack;
  /**
   * Tyre compounds and wear (T.1: the Grand Prix, with its pit lane; 01_docs/tyres.md): each car's
   * `tyres` set its grip, turning and acceleration and wear as it drives; a stop fits new ones.
   * Left out: no `CarState.tyres`, every car as on new mediums.
   */
  readonly tyres?: TyreParams;
}

/** A grid slot counts as free when no car is closer than this to it (m). */
const SPAWN_CLEARANCE = 6;

/** One input per car id; cars without an entry get NEUTRAL_INPUT. */
export type InputMap = Readonly<Record<CarId, InputCommand>>;

/**
 * New race: cars on the starting grid in the given order (first = pole position); on `tyres` when
 * given (a wet start: `weatherCompound`), else none yet (new mediums).
 */
export function createGame(track: Track, carIds: readonly CarId[], tyres?: TyreState): GameState {
  const cars = carIds.map((id, slot) => {
    const { position, direction } = gridSlot(track, slot);
    const car = createCar({ id, position, heading: headingOf(direction) });
    return tyres ? { ...car, tyres } : car;
  });
  const sorted = sortById(cars);
  return {
    tick: 0,
    cars: sorted,
    impacts: [],
    laps: sorted.map((car) => createLapState(car.id, locateOnTrack(track, car.position).distance)),
  };
}

/**
 * Advances the simulation by exactly one fixed tick. Pure: never mutates `state`.
 * Every car moves first (towed by the wakes of the cars as they were at the start of the tick),
 * then one collision pass resolves walls and car-vs-car contacts,
 * then (in a race with damage) each car's impacts and wheels on grass or gravel damage it: from
 * the next tick on it drives the worse for it (`damagedParams`, `damagedInput`),
 * then (with the pit lane's rules) each car's pit stop moves on,
 * then lap timing reads where each car ended up.
 */
export function stepGame(state: GameState, inputs: InputMap, ctx: SimContext): GameState {
  const moved = state.cars.map((car) => {
    // Stopped in its box: held still, whatever its controls (R too).
    if (ctx.pit && inBox(car, state.tick)) {
      return heldInBox(car, ctx.tyres && inputs[car.id]?.compound);
    }
    const given = inputs[car.id] ?? NEUTRAL_INPUT;
    if (given.reset) return resetOnTrack(car, ctx.track);

    const { surfaces, effect: dry } = carSurface(
      roadOn(ctx.track, car.level),
      car,
      ctx.surfaceParams,
    );
    const { weather, tyres } = ctx;
    const wetness = trackWetness(weather, state.tick);
    let effect = dry;
    if (weather && wetness > 0) {
      const share = puddleShare(car, weather.puddles);
      if (tyres) {
        // The safety car runs on the tyres the weather asks for, and never slides (R.3).
        const safety = car.id === SAFETY_CAR_ID;
        const compound = safety
          ? weatherCompound(wetness, tyres)
          : (car.tyres ?? NEW_MEDIUMS).compound;
        const wet = tyreWetParams(compound, wetness, tyres, weather.params);
        effect = {
          ...wetSurfaceEffect(dry, share * wetness, wet),
          ...(!safety && {
            slideFrom: slideFrom(compound, wetness, tyres),
            slideGain: tyres.slideGain,
            slideMaxSpin: tyres.slideMaxSpin,
          }),
        };
      } else {
        effect = wetSurfaceEffect(dry, share, weather.params);
      }
    }
    const own = ctx.carParamsById?.[car.id] ?? ctx.carParams;
    // A damaged car (only with ctx.damage) drives slower, turns and grips less, and may pull.
    const { damage } = ctx;
    const hurt = damage && car.damage ? damagedParams(own, car.damage, damage) : own;
    // Its tyres (only with ctx.tyres): the compound's grip and traction, less as they wear.
    const shod = tyres ? tyredParams(hurt, car.tyres ?? NEW_MEDIUMS, tyres) : hurt;
    // A flat tyre (only with ctx.damage: a red tyre, or a worn-out set): it limps to the pits.
    const flat = damage ? puncturedTyres(car.damage, car.tyres, damage) : NO_PUNCTURES;
    const params = damage ? puncturedParams(shod, flat, damage) : shod;
    const dragged = damage && car.damage ? damagedInput(given, car.damage, damage) : given;
    const input = damage ? puncturedInput(dragged, flat, damage) : dragged;
    const slipstream = slipstreamFactor(car, state.cars, ctx.slipstreamParams);
    const slip = slipstreamEffect(slipstream, ctx.slipstreamParams);
    const { along, turn } = slopeUnder(car, ctx);
    const driven = stepCar(car, input, params, FIXED_DT, effect, slip, along, turn);
    const stepped = damage ? limpSpeed(driven, flat, FIXED_DT, damage) : driven;
    const next: CarState = {
      ...stepped,
      wheelSurfaces: surfaces,
      slipstream,
      ...(tyres && {
        tyres: wearTyres(
          car.tyres ?? NEW_MEDIUMS,
          length(stepped.velocity) * FIXED_DT,
          ctx.track.length,
          tyres,
          wetness,
        ),
      }),
    };
    return ctx.pit ? limitedSpeed(next, ctx.track) : next;
  });
  const resolved = resolveCollisions(moved, ctx.track, ctx.collisionParams, state.cars);
  const { impacts } = resolved;
  const damage = ctx.damage;
  const tick = state.tick + 1;
  // The safety car is never damaged.
  const damaged = damage
    ? resolved.cars.map((car) =>
        car.id === SAFETY_CAR_ID
          ? car
          : { ...car, damage: stepDamage(car, impacts, FIXED_DT, damage) },
      )
    : resolved.cars;
  const { pit } = ctx;
  const stopped = pit ? damaged.map((car) => pitStep(car, ctx.track, tick, pit, damaged)) : damaged;
  const cars = ctx.track.crossing ? stopped.map((car) => onItsRoad(car, ctx.track)) : stopped;
  const laps = state.laps.map((lap, i) =>
    stepLap(
      lap,
      locateOnTrack(roadOn(ctx.track, cars[i]!.level), cars[i]!.position).distance,
      inputs[lap.carId]?.reset ?? false,
      tick,
      ctx.track,
    ),
  );
  return { tick, cars, impacts, laps };
}

/** `car` with the road of the track's crossing it is on now (`CarState.level`), if near it. */
function onItsRoad(car: CarState, track: Track): CarState {
  const { level: before, ...rest } = car;
  const level = levelOf(track, car.position, before);
  return level === before ? car : { ...rest, ...(level && { level }) };
}

/** The cars `stepGame` puts back on the track (R) with `inputs`: none held in its box. */
export function resetCars(state: GameState, inputs: InputMap, ctx: SimContext): CarId[] {
  return state.cars
    .filter((car) => inputs[car.id]?.reset && !(ctx.pit && inBox(car, state.tick)))
    .map((car) => car.id);
}

/** What the slope under `car` does to it. */
interface SlopeEffect {
  /** Gravity along its heading (m/s², + = forward). */
  readonly along: number;
  /** What the road's tilt adds to turning left, a share of the turn rate (`stepCar`). */
  readonly turn: number;
}

const LEVEL: SlopeEffect = { along: 0, turn: 0 };

/**
 * The slope under `car`: gravity along its heading, − g · factor · grade · cos(heading vs. driving
 * direction), and in a banked corner the tilt's own pull and how much it helps turning towards the
 * low side. Nothing on a flat track, which is never even located.
 */
function slopeUnder(car: CarState, ctx: SimContext): SlopeEffect {
  if (!ctx.track.elevated) return LEVEL;
  const { gravity, factor, bankTurn } = ctx.slopeParams ?? SLOPE_PARAMS;
  const loc = locateOnTrack(roadOn(ctx.track, car.level), car.position);
  const facing = forward(car.heading);
  const along = -gravity * factor * loc.grade * dot(facing, loc.tangent);
  if (loc.bank === 0) return { along, turn: 0 };
  // The road's right, seen from the car: ahead of it and to its own right.
  const across = right(headingOf(loc.tangent));
  return {
    along: along - gravity * factor * loc.bank * dot(facing, across),
    turn: bankTurn * loc.bank * dot(right(car.heading), across),
  };
}

export function findCar(state: GameState, id: CarId): CarState | undefined {
  return state.cars.find((car) => car.id === id);
}

export function findLap(state: GameState, id: CarId): LapState | undefined {
  return state.laps.find((lap) => lap.carId === id);
}

/**
 * Puts car `id` at rest on the centreline `metres` along the track from car `targetId` (negative =
 * behind), facing the driving direction, with its timing back to an out-lap. Adds the car if it
 * isn't in the race yet. Returns `state` unchanged if `targetId` is missing.
 * Used to bring the bot in and to park the dev dummy.
 */
export function placeCar(
  state: GameState,
  track: Track,
  id: CarId,
  targetId: CarId,
  metres: number,
): GameState {
  const target = findCar(state, targetId);
  if (!target) return state;
  const n = track.samples.length;
  // Start from the main-loop sample at the target's progress (the target may be on a branch).
  const progress = locateOnTrack(roadOn(track, target.level), target.position).distance;
  const start = track.samples.reduce(
    (best, s, i) =>
      Math.abs(s.distance - progress) < Math.abs(track.samples[best]!.distance - progress)
        ? i
        : best,
    0,
  );
  const step = metres >= 0 ? 1 : n - 1;
  let index = start;
  // Walk sample by sample in the chosen direction, wrapping over the start line.
  while (
    (Math.sign(metres) * (track.samples[index]!.distance - track.samples[start]!.distance) +
      track.length) %
      track.length <
    Math.abs(metres)
  ) {
    index = (index + step) % n;
    if (index === start) break;
  }
  const sample = track.samples[index]!;
  const level = levelAt(track, sample.position, sample.distance);
  const placed = {
    ...createCar({ id, position: sample.position, heading: headingOf(sample.tangent) }),
    ...(level && { level }),
  };
  // A teleport must not count as crossing a sector: the moved car starts a fresh out-lap.
  const timing = createLapState(id, sample.distance);
  const others = state.cars.filter((car) => car.id !== id);
  const cars = sortById([...others, placed]);
  const laps = cars.map((car) =>
    car.id === id ? timing : state.laps.find((lap) => lap.carId === car.id)!,
  );
  return { ...state, cars, laps };
}

/**
 * Puts car `id` on the main loop's centreline `progress` m from the start line, facing the driving
 * direction at `speed` (m/s), its timing on an out-lap (replaces the car if `id` is already
 * there). Used to send the safety car out of the pit lane.
 */
export function placeCarAt(
  state: GameState,
  track: Track,
  id: CarId,
  progress: number,
  speed: number,
): GameState {
  const along = ((progress % track.length) + track.length) % track.length;
  const sample = track.samples.reduce((best, s) =>
    Math.abs(s.distance - along) < Math.abs(best.distance - along) ? s : best,
  );
  return placeCarAtPose(state, track, id, sample.position, sample.tangent, speed);
}

/**
 * Puts car `id` at `position` facing `direction` (unit) at `speed` (m/s), its timing on an out-lap
 * from where it is (replaces the car if `id` is already there). Used to park the safety car at the
 * pit exit.
 */
export function placeCarAtPose(
  state: GameState,
  track: Track,
  id: CarId,
  position: Vec2,
  direction: Vec2,
  speed: number,
): GameState {
  const placed = {
    ...createCar({ id, position, heading: headingOf(direction) }),
    velocity: { x: direction.x * speed, z: direction.z * speed },
  };
  const others = removeCar(state, id);
  const cars = sortById([...others.cars, placed]);
  const laps = cars.map((car) =>
    car.id === id
      ? createLapState(id, locateOnTrack(track, position).distance)
      : others.laps.find((lap) => lap.carId === car.id)!,
  );
  return { ...others, cars, laps };
}

/**
 * Adds car `id` at rest on the first grid slot with no car near it, with its timing on an out-lap
 * (replaces the car if `id` is already there). Used when a player joins a multiplayer room.
 */
export function spawnOnGrid(state: GameState, track: Track, id: CarId): GameState {
  const others = removeCar(state, id);
  let slot = 0;
  while (
    others.cars.some(
      (car) => distance(car.position, gridSlot(track, slot).position) < SPAWN_CLEARANCE,
    )
  ) {
    slot++;
  }
  const { position, direction } = gridSlot(track, slot);
  const car = createCar({ id, position, heading: headingOf(direction) });
  const cars = sortById([...others.cars, car]);
  const laps = cars.map((c) =>
    c.id === id
      ? createLapState(id, locateOnTrack(track, position).distance)
      : others.laps.find((lap) => lap.carId === c.id)!,
  );
  return { ...others, cars, laps };
}

/** Every car as new: their damage gone (when a race's damage is switched off). */
export function repairCars(state: GameState): GameState {
  if (!state.cars.some((car) => car.damage)) return state;
  return { ...state, cars: state.cars.map(({ damage: _damage, ...car }) => car) };
}

/** Takes car `id` out of the race (no-op if it isn't there). */
export function removeCar(state: GameState, id: CarId): GameState {
  return {
    ...state,
    cars: state.cars.filter((car) => car.id !== id),
    laps: state.laps.filter((lap) => lap.carId !== id),
  };
}

/**
 * Puts a car back on the centreline at its nearest point, facing the driving direction, at rest.
 * Its damage stays: only the pits repair a car.
 */
function resetOnTrack(car: CarState, track: Track): CarState {
  const location = locateOnTrack(roadOn(track, car.level), car.position);
  const reset = createCar({
    id: car.id,
    position: location.point,
    heading: headingOf(location.tangent),
  });
  return {
    ...reset,
    ...(car.damage && { damage: car.damage }),
    ...(car.tyres && { tyres: car.tyres }),
    ...(car.level && { level: car.level }),
  };
}

function sortById(cars: readonly CarState[]): CarState[] {
  return [...cars].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
