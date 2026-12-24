import { describe, expect, it } from 'vitest';
import { CAR_PARAMS } from '../config/car';
import { COLLISION_PARAMS } from '../config/collision';
import { DAMAGE_PARAMS } from '../config/damage';
import { SLIPSTREAM_PARAMS } from '../config/slipstream';
import { SURFACE_PARAMS } from '../config/surfaces';
import { TYRE_PARAMS } from '../config/tyres';
import { distance, dot, forward, headingOf, right, scale, sub, add, type Vec2 } from '../math/vec2';
import { buildTrack } from '../track/buildTrack';
import type { Track } from '../track/types';
import { GP_TRACKS } from '../track/layouts';
import { createLapState } from './laps';
import { TEST_TRACK } from '../track/layouts/testTrack';
import { gridSlot, locateOnTrack, runoffAt } from '../track/query';
import { NEUTRAL_INPUT, type InputCommand } from '../types/input';
import {
  createGame,
  findCar,
  findLap,
  placeCar,
  removeCar,
  repairCars,
  spawnOnGrid,
  stepGame,
  type GameState,
  type InputMap,
  type SimContext,
} from './game';

const track = buildTrack(TEST_TRACK);
const ctx: SimContext = {
  track,
  carParams: CAR_PARAMS,
  surfaceParams: SURFACE_PARAMS,
  collisionParams: COLLISION_PARAMS,
  slipstreamParams: SLIPSTREAM_PARAMS,
};
const THROTTLE: InputCommand = { ...NEUTRAL_INPUT, throttle: 1 };

function run(state: GameState, inputs: InputMap, ticks: number, context = ctx): GameState {
  for (let i = 0; i < ticks; i++) state = stepGame(state, inputs, context);
  return state;
}

describe('createGame', () => {
  it('puts every car on the grid, sorted by id, facing the driving direction', () => {
    const state = createGame(track, ['player', 'alpha']);
    expect(state.cars.map((c) => c.id)).toEqual(['alpha', 'player']);
    const [a, b] = state.cars;
    expect(distance(a!.position, b!.position)).toBeGreaterThan(4);
    for (const car of state.cars) {
      const location = locateOnTrack(track, car.position);
      expect(Math.abs(location.lateral)).toBeLessThan(location.halfWidth);
      expect(dot(forward(car.heading), locateOnTrack(track, car.position).tangent)).toBeGreaterThan(
        0.99,
      );
    }
  });
});

describe('stepGame', () => {
  it('advances the tick and every car; cars without input coast', () => {
    const state = run(createGame(track, ['player', 'other']), { player: THROTTLE }, 60);
    expect(state.tick).toBe(60);
    expect(findCar(state, 'player')!.velocity).not.toEqual({ x: 0, z: 0 });
    expect(findCar(state, 'other')!.velocity).toEqual({ x: 0, z: 0 });
  });

  it('does not mutate the previous state', () => {
    const prev = createGame(track, ['player']);
    const snapshot = JSON.parse(JSON.stringify(prev));
    stepGame(prev, { player: THROTTLE }, ctx);
    expect(prev).toEqual(snapshot);
  });

  it('records the surface under each wheel', () => {
    const state = run(createGame(track, ['player']), {}, 1);
    expect(findCar(state, 'player')!.wheelSurfaces).toEqual([
      'asphalt',
      'asphalt',
      'asphalt',
      'asphalt',
    ]);
  });

  it('reset puts the car back on the centreline, facing the track, at rest', () => {
    const start = createGame(track, ['player']);
    const car = start.cars[0]!;
    const lost: GameState = {
      ...start,
      cars: [
        {
          ...car,
          position: add(car.position, scale(track.samples[0]!.normal, 14)),
          heading: 2,
          velocity: scale(forward(2), 20),
        },
      ],
    };
    const reset = findCar(
      stepGame(lost, { player: { ...NEUTRAL_INPUT, reset: true } }, ctx),
      'player',
    )!;
    const location = locateOnTrack(track, reset.position);
    expect(Math.abs(location.lateral)).toBeLessThan(0.01);
    expect(reset.heading).toBeCloseTo(headingOf(location.tangent));
    expect(reset.velocity).toEqual({ x: 0, z: 0 });
  });

  it('keeps a car flat out into the barriers inside the walls, and reports the hits', () => {
    let state = createGame(track, ['player']);
    let hits = 0;
    for (let tick = 0; tick < 600; tick++) {
      state = stepGame(state, { player: { ...THROTTLE, steer: -0.8 } }, ctx);
      hits += state.impacts.length;
      const location = locateOnTrack(track, findCar(state, 'player')!.position);
      expect(Math.abs(location.lateral)).toBeLessThan(location.halfWidth + track.runoffWidth);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('tows a car close behind a fast one (slipstream), never the one in front', () => {
    const start = createGame(track, ['follower', 'leader']);
    const leader = findCar(start, 'leader')!;
    const dir = forward(leader.heading);
    const fast = { velocity: scale(dir, 70) };
    const inLine: GameState = {
      ...start,
      cars: [
        { ...leader, ...fast, id: 'follower', position: add(leader.position, scale(dir, -10)) },
        { ...leader, ...fast },
      ],
    };
    const alone: GameState = { ...inLine, cars: [inLine.cars[0]!], laps: [inLine.laps[0]!] };
    const towed = stepGame(inLine, { follower: THROTTLE, leader: THROTTLE }, ctx);
    const untowed = stepGame(alone, { follower: THROTTLE }, ctx);
    const follower = findCar(towed, 'follower')!;
    expect(follower.slipstream).toBeGreaterThan(0.8);
    expect(findCar(towed, 'leader')!.slipstream).toBe(0);
    expect(dot(follower.velocity, dir)).toBeGreaterThan(
      dot(findCar(untowed, 'follower')!.velocity, dir),
    );
  });

  it('spawnOnGrid puts each new car on the first free grid slot, at rest, on an out-lap', () => {
    const empty: GameState = { tick: 0, cars: [], impacts: [], laps: [] };
    const one = spawnOnGrid(empty, track, 'p2');
    expect(findCar(one, 'p2')!.position).toEqual(gridSlot(track, 0).position);
    const two = spawnOnGrid(one, track, 'p1');
    expect(findCar(two, 'p1')!.position).toEqual(gridSlot(track, 1).position);
    expect(two.cars.map((c) => c.id)).toEqual(['p1', 'p2']);
    expect(two.laps.map((l) => l.carId)).toEqual(['p1', 'p2']);
    expect(findLap(two, 'p1')!.lapStartTick).toBeNull();
    expect(findCar(two, 'p1')!.velocity).toEqual({ x: 0, z: 0 });
  });

  it('spawnOnGrid reuses a slot once its car has driven away, and replaces an existing id', () => {
    const empty: GameState = { tick: 0, cars: [], impacts: [], laps: [] };
    const gone = run(spawnOnGrid(empty, track, 'p1'), { p1: THROTTLE }, 120);
    const next = spawnOnGrid(gone, track, 'p2');
    expect(findCar(next, 'p2')!.position).toEqual(gridSlot(track, 0).position);
    const again = spawnOnGrid(next, track, 'p1');
    expect(again.cars).toHaveLength(2);
    expect(findCar(again, 'p1')!.position).toEqual(gridSlot(track, 1).position);
  });

  it('placeCar parks a car on the centreline ahead of another, at rest', () => {
    const start = run(createGame(track, ['player', 'dummy']), { player: THROTTLE }, 60);
    const player = findCar(start, 'player')!;
    const dummy = findCar(placeCar(start, track, 'dummy', 'player', 25), 'dummy')!;
    const ahead =
      (locateOnTrack(track, dummy.position).distance -
        locateOnTrack(track, player.position).distance +
        track.length) %
      track.length;
    expect(ahead).toBeGreaterThan(24);
    expect(ahead).toBeLessThan(28);
    expect(dummy.velocity).toEqual({ x: 0, z: 0 });
    expect(Math.abs(locateOnTrack(track, dummy.position).lateral)).toBeLessThan(0.01);
  });

  it('placeCar adds a missing car behind another, and removeCar takes it out again', () => {
    const start = createGame(track, ['player']);
    const added = placeCar(start, track, 'bot', 'player', -40);
    expect(added.cars.map((c) => c.id)).toEqual(['bot', 'player']);
    expect(added.laps.map((l) => l.carId)).toEqual(['bot', 'player']);
    const behind =
      (locateOnTrack(track, findCar(start, 'player')!.position).distance -
        locateOnTrack(track, findCar(added, 'bot')!.position).distance +
        track.length) %
      track.length;
    expect(behind).toBeGreaterThan(38);
    expect(behind).toBeLessThan(43);
    expect(removeCar(added, 'bot')).toEqual(start);
  });

  it('times every car: out-lap on the grid, lap 1 starts on the line', () => {
    const start = createGame(track, ['player', 'rival']);
    expect(start.laps.map((l) => l.carId)).toEqual(['player', 'rival']);
    expect(findLap(start, 'player')!.sector).toBe(-1);
    // Full throttle off the grid crosses the line (10 m ahead) within 2 s.
    const moving = run(start, { player: THROTTLE }, 120);
    expect(findLap(moving, 'player')!.sector).toBe(0);
    expect(findLap(moving, 'player')!.lapStartTick).toBeGreaterThan(0);
    expect(findLap(moving, 'rival')!.sector).toBe(-1);
  });

  it('drives each car with its own params when given (carParamsById)', () => {
    const faster = { ...CAR_PARAMS, engineAccel: CAR_PARAMS.engineAccel * 1.2 };
    const start = createGame(track, ['player', 'rival']);
    const inputs = { player: THROTTLE, rival: THROTTLE };
    const end = run(start, inputs, 1, { ...ctx, carParamsById: { rival: faster } });
    const speed = (id: string): number =>
      dot(findCar(end, id)!.velocity, forward(findCar(end, id)!.heading));
    expect(speed('rival')).toBeCloseTo(speed('player') * 1.2, 5);
  });

  it('is deterministic with several cars on the track', () => {
    const script = (tick: number): InputMap => ({
      player: {
        ...THROTTLE,
        steer: Math.sin(tick / 50) > 0 ? 1 : -1,
        brake: tick % 240 > 180 ? 1 : 0,
      },
      rival: { ...THROTTLE, steer: tick % 100 < 50 ? 0.5 : -0.5 },
    });
    const simulate = (): GameState => {
      let state = createGame(track, ['player', 'rival']);
      for (let tick = 0; tick < 900; tick++) state = stepGame(state, script(tick), ctx);
      return state;
    };
    expect(simulate()).toEqual(simulate());
  });
});

describe('stepGame — slopes (Phase 3)', () => {
  const inputs: InputMap = { a: THROTTLE, b: { ...THROTTLE, steer: 0.3 } };
  const race = (on: SimContext): GameState =>
    run(createGame(on.track, ['a', 'b']), inputs, 10 * 60, on);

  it('gives exactly the same race on a flat track whatever the slope settings', () => {
    const flat = race(ctx);
    expect(race({ ...ctx, slopeParams: { gravity: 9.81, factor: 1, bankTurn: 1 } })).toEqual(flat);
  });

  it('gives exactly the same race on heights all at 0 as on the flat track', () => {
    const level = buildTrack({
      ...TEST_TRACK,
      points: TEST_TRACK.points.map((p) => ({ ...p, height: 0 })),
    });
    expect(level.elevated).toBe(true);
    expect(race({ ...ctx, track: level })).toEqual(race(ctx));
  });

  it('slows a car climbing a hill and speeds it down one', () => {
    const n = TEST_TRACK.points.length;
    // Up 15 m over the first quarter of the lap (where the grid is), then down again.
    const hilly = buildTrack({
      ...TEST_TRACK,
      points: TEST_TRACK.points.map((p, i) => ({
        ...p,
        height: 15 * Math.sin((2 * Math.PI * i) / n),
      })),
    });
    const speedAfter = (on: SimContext): number => {
      const car = findCar(run(createGame(on.track, ['a']), { a: THROTTLE }, 3 * 60, on), 'a')!;
      return Math.hypot(car.velocity.x, car.velocity.z);
    };
    const onHill = { ...ctx, track: hilly };
    expect(
      speedAfter({ ...onHill, slopeParams: { gravity: 9.81, factor: 1, bankTurn: 1 } }),
    ).toBeLessThan(
      speedAfter({ ...onHill, slopeParams: { gravity: 9.81, factor: 0, bankTurn: 0 } }),
    );
  });
});

describe('stepGame — banked corners (Zandvoort)', () => {
  const banked = buildTrack(GP_TRACKS.find((d) => d.name === 'Zandvoort')!);
  const corner = banked.samples.reduce((a, b) => (b.bank > a.bank ? b : a));
  /** How far a car in Hugenholtz has turned after half a second at full lock `steer`. */
  const turned = (steer: number, bankTurn: number): number => {
    const game = createGame(banked, ['a']);
    const heading = headingOf(corner.tangent);
    const car = {
      ...game.cars[0]!,
      position: corner.position,
      heading,
      velocity: scale(corner.tangent, 40),
    };
    const on = { ...ctx, track: banked, slopeParams: { gravity: 9.81, factor: 0.5, bankTurn } };
    const after = run({ ...game, cars: [car] }, { a: { ...THROTTLE, steer } }, 20, on);
    return findCar(after, 'a')!.heading - heading;
  };

  it('turns a car harder towards the low side, less towards the high one', () => {
    // Hugenholtz is a left-hander: its low side is the left.
    expect(turned(-1, 0.6)).toBeGreaterThan(turned(-1, 0) * 1.05);
    expect(turned(1, 0.6)).toBeGreaterThan(turned(1, 0) * 0.95);
    expect(turned(1, 0.6)).toBeLessThan(0);
  });
});

describe('stepGame — damage', () => {
  const withDamage: SimContext = { ...ctx, damage: DAMAGE_PARAMS };
  const sample = track.samples[40]!;
  /** Car `p1` at the centreline of sample 40, heading for the right-hand wall at `speed`. */
  const towardsWall = (speed: number): GameState => {
    const game = createGame(track, ['p1']);
    const car = {
      ...game.cars[0]!,
      position: sample.position,
      heading: headingOf(sample.normal),
      velocity: scale(sample.normal, speed),
    };
    return { ...game, cars: [car] };
  };

  it('gives no car a damage field without SimContext.damage (every mode but the GP)', () => {
    const after = run(towardsWall(30), { p1: THROTTLE }, 120);
    expect(after.cars[0]!.damage).toBeUndefined();
  });

  it('damages the front wing in a wall hit and the tyres on the run-off, and keeps it on R', () => {
    const after = run(towardsWall(30), { p1: THROTTLE }, 120, withDamage);
    const damage = after.cars[0]!.damage!;
    expect(damage.frontWing).toBeGreaterThan(0.2);
    expect(Math.min(...damage.tyres)).toBeGreaterThan(0);
    const reset = stepGame(after, { p1: { ...NEUTRAL_INPUT, reset: true } }, withDamage);
    expect(reset.cars[0]!.damage).toEqual(damage);
  });

  it('keeps a car that drives clean undamaged', () => {
    const after = run(createGame(track, ['p1']), { p1: THROTTLE }, 60, withDamage);
    expect(after.cars[0]!.damage).toEqual({ frontWing: 0, rearWing: 0, tyres: [0, 0, 0, 0] });
  });

  it('makes a damaged car slower, and only with SimContext.damage', () => {
    const damaged = (game: GameState): GameState => ({
      ...game,
      cars: [{ ...game.cars[0]!, damage: { frontWing: 1, rearWing: 1, tyres: [1, 1, 1, 1] } }],
    });
    const speed = (game: GameState): number => {
      const { x, z } = game.cars[0]!.velocity;
      return Math.hypot(x, z);
    };
    const start = createGame(track, ['p1']);
    const clean = run(start, { p1: THROTTLE }, 240, withDamage);
    const slow = run(damaged(start), { p1: THROTTLE }, 240, withDamage);
    const ignored = run(damaged(start), { p1: THROTTLE }, 240);
    expect(speed(slow)).toBeLessThan(speed(clean) * 0.97);
    expect(speed(ignored)).toBeCloseTo(speed(clean));
  });

  it('a red tyre or a worn-out set punctures the car: it limps at 190 km/h at most', () => {
    const withTyres: SimContext = { ...withDamage, tyres: TYRE_PARAMS };
    const start = createGame(track, ['p1']);
    const fast = (car: GameState['cars'][number]): GameState['cars'][number] => ({
      ...car,
      velocity: scale(forward(car.heading), 80),
    });
    const speed = (game: GameState): number =>
      Math.hypot(game.cars[0]!.velocity.x, game.cars[0]!.velocity.z);
    const limp = DAMAGE_PARAMS.punctureTopSpeed;
    const redTyre: GameState = {
      ...start,
      cars: [
        { ...fast(start.cars[0]!), damage: { frontWing: 0, rearWing: 0, tyres: [0.8, 0, 0, 0] } },
      ],
    };
    const wornOut: GameState = {
      ...start,
      cars: [{ ...fast(start.cars[0]!), tyres: { compound: 'soft', wear: 0.96 } }],
    };
    const fine: GameState = {
      ...start,
      cars: [{ ...fast(start.cars[0]!), tyres: { compound: 'soft', wear: 0.9 } }],
    };
    // Five seconds flat out: the punctured cars are down to their limp, the other one isn't.
    expect(speed(run(redTyre, { p1: THROTTLE }, 300, withTyres))).toBeLessThanOrEqual(limp + 0.01);
    expect(speed(run(wornOut, { p1: THROTTLE }, 300, withTyres))).toBeLessThanOrEqual(limp + 0.01);
    expect(speed(run(fine, { p1: THROTTLE }, 60, withTyres))).toBeGreaterThan(70);
    // No puncture without damage in the race (every mode but the GP).
    expect(speed(run(redTyre, { p1: THROTTLE }, 60))).toBeGreaterThan(70);
  });

  it('repairCars takes every damage away (and leaves an undamaged state as it is)', () => {
    const crashed = run(towardsWall(30), { p1: THROTTLE }, 120, withDamage);
    expect(repairCars(crashed).cars[0]!.damage).toBeUndefined();
    const clean = createGame(track, ['p1']);
    expect(repairCars(clean)).toBe(clean);
  });
});

/** `p`, or where the track's own wall stands before it (Jeddah's, at the road's edge), 1.3 m in front. */
function beforeWall(track: Track, p: Vec2): Vec2 {
  const loc = locateOnTrack(track, p);
  if (loc.route >= 0) return p;
  const side = loc.lateral >= 0 ? 'right' : 'left';
  const reach = loc.halfWidth + runoffAt(track, side, loc.index);
  if (Math.abs(loc.lateral) < reach) return p;
  const s = track.samples[loc.index]!;
  return add(s.position, scale(s.normal, Math.sign(loc.lateral) * (reach - 1.3)));
}

/** Whether a car's centre going from `a` to `b` crossed one of the track's walls. */
/** From `p` to the nearest wall (m). */
function wallGap(track: Track, p: Vec2): number {
  return Math.min(
    ...track.walls.map(({ a, b }) => {
      const along = sub(b, a);
      const t = dot(sub(p, a), along) / dot(along, along);
      return distance(p, add(a, scale(along, Math.min(1, Math.max(0, t)))));
    }),
  );
}

function crossesWall(track: Track, a: Vec2, b: Vec2): boolean {
  const side = (p: Vec2, from: Vec2, to: Vec2): number =>
    Math.sign((to.x - from.x) * (p.z - from.z) - (to.z - from.z) * (p.x - from.x));
  return track.walls.some(
    (w) => side(a, w.a, w.b) !== side(b, w.a, w.b) && side(w.a, a, b) !== side(w.b, a, b),
  );
}

describe.each(GP_TRACKS.map((d) => [d.name, d] as const))(
  'stepGame — pit lane of %s',
  (_n, def) => {
    it('drives through the pit lane back onto the track, timed over the line, touching no wall', () => {
      const pits = buildTrack(def, { pitLane: true });
      const road = pits.routes.find((route) => route.pit)!;
      const { mainFrom, mainTo, from } = road.branch!;
      // 80 m of the track before the lane, the lane, 80 m of the track after it.
      const stretch = (start: number, sign: 1 | -1) =>
        pits.samples
          .map((s) => ({ s, d: (sign * (s.distance - start) + pits.length) % pits.length }))
          .filter(({ d }) => d > 0 && d < 80)
          .sort((a, b) => sign * (a.d - b.d))
          .map(({ s }) => s.position);
      const path = [
        ...stretch(mainFrom, -1),
        ...road.samples.filter((s) => s.distance >= from).map((s) => s.position),
        ...stretch(mainTo, 1),
      ];
      const pitCtx: SimContext = { ...ctx, track: pits };
      const heading = headingOf(sub(path[3]!, path[0]!));
      let state = createGame(pits, ['p1']);
      state = {
        ...state,
        cars: [
          { ...state.cars[0]!, position: path[0]!, heading, velocity: scale(forward(heading), 15) },
        ],
        laps: [createLapState('p1', locateOnTrack(pits, path[0]!).distance)],
      };
      let next = 0;
      let contacts = 0;
      for (let tick = 0; tick < 120 * 60 && next < path.length - 5; tick++) {
        const car = state.cars[0]!;
        while (next < path.length - 1 && distance(path[next]!, car.position) < 8) next++;
        const to = sub(path[next]!, car.position);
        const error = Math.atan2(dot(to, right(car.heading)), dot(to, forward(car.heading)));
        const speed = Math.hypot(car.velocity.x, car.velocity.z);
        const input = {
          ...NEUTRAL_INPUT,
          steer: Math.max(-1, Math.min(1, error * 2.5)),
          throttle: speed < 15 ? 1 : 0,
        };
        state = stepGame(state, { p1: input }, pitCtx);
        contacts += state.impacts.length;
      }
      expect(next).toBeGreaterThanOrEqual(path.length - 5);
      expect(contacts).toBe(0);
      // Every real pit lane crosses the start line: the lap starts there, timed as on the track.
      expect(state.laps[0]!.lapStartTick).not.toBeNull();
    });

    it('never lets a car scraping the pit wall through it, from the track or from the lane', () => {
      const pits = buildTrack(def, { pitLane: true });
      const lane = pits.routes.findIndex((route) => route.pit);
      const road = pits.routes[lane]!;
      const { garageSide } = road.pitRules!;
      const { from, to } = road.branch!;
      const pitCtx: SimContext = { ...ctx, track: pits };
      const wallSide = -garageSide; // the pit wall: the lane's side towards the track
      let scraped = 0;
      // Along the lane, away from its ramps (where it leaves and rejoins the track).
      const spots = road.samples.filter((s) => s.distance > from + 100 && s.distance < to - 100);
      for (const s of spots.filter((_, i) => i % 20 === 0)) {
        // From the lane, nose into the pit wall (6–29°, 30–70 m/s); from the run-off beyond it too.
        for (const [across, into, inLane] of [
          [s.halfWidth - 1.3, wallSide, true],
          [s.halfWidth + 1 + 1.3, -wallSide, false],
        ] as const) {
          const spot = add(s.position, scale(s.normal, wallSide * across));
          if ((locateOnTrack(pits, spot).route === lane) !== inLane) continue;
          const position = inLane ? spot : beforeWall(pits, spot);
          // Not already in the wall: where the run-off beside it changes it stands a little further off.
          if (!inLane && wallGap(pits, position) < 1) continue;
          for (const [angle, speed] of [
            [0.1, 30],
            [0.25, 50],
            [0.5, 70],
          ] as const) {
            const aim = add(
              scale(s.tangent, Math.cos(angle)),
              scale(s.normal, into * Math.sin(angle)),
            );
            const heading = headingOf(aim);
            let state = createGame(pits, ['p1']);
            state = {
              ...state,
              cars: [
                { ...state.cars[0]!, position, heading, velocity: scale(forward(heading), speed) },
              ],
            };
            for (let tick = 0; tick < 60; tick++) {
              const before = state.cars[0]!.position;
              state = stepGame(state, { p1: THROTTLE }, pitCtx);
              expect(crossesWall(pits, before, state.cars[0]!.position)).toBe(false);
            }
          }
          scraped++;
        }
      }
      expect(scraped).toBeGreaterThanOrEqual(4);
    });
  },
);
