import { describe, expect, it } from 'vitest';
import { CAR_PARAMS } from '../config/car';
import { COLLISION_PARAMS } from '../config/collision';
import { SLIPSTREAM_PARAMS } from '../config/slipstream';
import { SURFACE_PARAMS } from '../config/surfaces';
import { distance, headingOf, scale, vec2 } from '../math/vec2';
import { createCar, type CarState } from '../sim/car';
import { createLapState } from '../sim/laps';
import { placeCarAtPose, stepGame, type GameState, type SimContext } from '../sim/game';
import { NEUTRAL_INPUT } from '../types/input';
import { buildTrack } from './buildTrack';
import { levelAt, locateOnLoop, roadOn, surfaceAt } from './query';
import type { TrackDefinition, TrackSample } from './types';

/** A figure of eight: a lemniscate 700 m across, its second pass through the middle 6 m up. */
const POINTS = 96;
const FIGURE_OF_EIGHT: TrackDefinition = {
  name: 'Figure of eight',
  minWidth: 10,
  runoffWidth: 8,
  highKerbs: [],
  crossing: vec2(0, 0),
  points: Array.from({ length: POINTS }, (_, i) => {
    const a = (2 * Math.PI * i) / POINTS;
    const k = 350 / (1 + Math.sin(a) ** 2);
    // The middle is passed at a = 90° (low) and a = 270° (high).
    return {
      at: vec2(k * Math.cos(a), k * Math.sin(a) * Math.cos(a) * 1.6),
      width: 12,
      height: 3 - 3 * Math.sin(a),
    };
  }),
};

const track = buildTrack(FIGURE_OF_EIGHT);
const crossing = track.crossing!;
const context: SimContext = {
  track,
  carParams: CAR_PARAMS,
  surfaceParams: SURFACE_PARAMS,
  collisionParams: COLLISION_PARAMS,
  slipstreamParams: SLIPSTREAM_PARAMS,
};
const middleOf = (level: 'over' | 'under'): number => {
  const [first, last] = crossing.spans[level];
  return (track.samples[first]!.distance + track.samples[last]!.distance) / 2;
};

/** The sample of `level`'s road where it passes the crossing. */
const sampleOf = (level: 'over' | 'under'): TrackSample =>
  track.samples.reduce((best, s) =>
    Math.abs(s.distance - middleOf(level)) < Math.abs(best.distance - middleOf(level)) ? s : best,
  );

/** A car driven straight on at 60 m/s through the crossing on `level`, from 50 m before it to 50 m past. */
function cross(level: 'over' | 'under', others: readonly CarState[] = []): GameState[] {
  const empty: GameState = {
    tick: 0,
    cars: [...others],
    impacts: [],
    laps: others.map((car) => createLapState(car.id, 0)),
  };
  const { tangent } = sampleOf(level);
  const from = scale(tangent, -50);
  let state = placeCarAtPose(empty, track, 'player', from, tangent, 60);
  const states = [state];
  while (distance(state.cars.at(-1)!.position, from) < 100 && states.length < 300) {
    state = stepGame(state, { player: { ...NEUTRAL_INPUT, throttle: 1 } }, context);
    states.push(state);
  }
  return states;
}

describe('a crossing (Suzuka)', () => {
  it('has the higher road as its bridge', () => {
    const height = (level: 'over' | 'under'): number => {
      const [first, last] = crossing.spans[level];
      return track.samples[Math.round((first + last) / 2)]!.height;
    };
    expect(height('over') - height('under')).toBeGreaterThan(5);
  });

  it('is absent from every other track', () => {
    const plain = buildTrack({ ...FIGURE_OF_EIGHT, crossing: undefined });
    expect(plain.crossing).toBeUndefined();
    expect(roadOn(plain, 'over')).toBe(plain);
    expect(levelAt(plain, vec2(0, 0), 0)).toBeUndefined();
  });

  it('shows each level only its own road and walls', () => {
    for (const level of ['over', 'under'] as const) {
      const road = roadOn(track, level);
      const loc = locateOnLoop(road, vec2(0, 0));
      expect(Math.abs(loc.distance - middleOf(level))).toBeLessThan(5);
      expect(surfaceAt(road, vec2(0, 0))).toBe('asphalt');
      const [first, last] = crossing.spans[level === 'over' ? 'under' : 'over'];
      expect(road.walls.some((w) => w.sample >= first && w.sample <= last)).toBe(false);
      expect(road.walls.length).toBeLessThan(track.walls.length);
    }
  });

  it.each(['over', 'under'] as const)('is driven straight through on the %s road', (level) => {
    const states = cross(level);
    const cars = states.map((s) => s.cars[0]!);
    // On its own road from getting near the crossing until it leaves it, and never on the other.
    const levels = new Set(cars.map((car) => car.level));
    expect(levels).toEqual(new Set([undefined, level]));
    expect(cars.at(-1)!.level).toBeUndefined();
    expect(distance(cars.at(-1)!.position, crossing.center)).toBeGreaterThan(crossing.radius);
    // No wall hit, always on the asphalt, its progress always forwards.
    expect(states.flatMap((s) => s.impacts)).toEqual([]);
    expect(cars.every((car) => car.wheelSurfaces.every((s) => s === 'asphalt'))).toBe(true);
    states.slice(1).forEach((s, i) => {
      expect(s.laps[0]!.distance - states[i]!.laps[0]!.distance).toBeGreaterThan(0);
    });
  });

  it('keeps cars on its two roads from touching', () => {
    const sample = sampleOf('under');
    const parked = (level: 'over' | 'under'): CarState => ({
      ...createCar({
        id: 'parked',
        position: sample.position,
        heading: headingOf(sample.tangent),
      }),
      level,
    });
    const hits = (states: readonly GameState[]): number =>
      states.flatMap((s) => s.impacts).filter((i) => i.other === 'parked').length;
    expect(hits(cross('over', [parked('under')]))).toBe(0);
    expect(hits(cross('under', [parked('under')]))).toBeGreaterThan(0);
  });

  it('puts a car back on its own road', () => {
    const before = cross('over').find((s) => distance(s.cars[0]!.position, crossing.center) < 5)!;
    const after = stepGame(before, { player: { ...NEUTRAL_INPUT, reset: true } }, context);
    expect(after.cars[0]!.level).toBe('over');
    expect(Math.abs(after.laps[0]!.distance - middleOf('over'))).toBeLessThan(10);
  });
});
