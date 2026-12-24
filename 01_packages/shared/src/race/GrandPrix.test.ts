import { describe, expect, it } from 'vitest';
import { wetnessAt, type Forecast } from '../config/weather';
import { TICK_RATE } from '../config/sim';
import { add, headingOf, scale } from '../math/vec2';
import { createCar, type CarId } from '../sim/car';
import type { GameState } from '../sim/game';
import { createLapState, type LapState } from '../sim/laps';
import { buildTrack } from '../track/buildTrack';
import { MONZA } from '../track/layouts';
import { locateOnTrack } from '../track/query';
import type { Track, TrackDefinition } from '../track/types';
import { GrandPrix, type GrandPrixRoom } from './GrandPrix';
import { HELD, type StartHold } from './hold';

/** A room whose lap timing the test writes by hand, recording what the Grand Prix does to it. */
class FakeRoom implements GrandPrixRoom {
  constructor(track = 'São Paulo') {
    this.definition = { name: track } as TrackDefinition;
  }
  readonly definition: TrackDefinition;
  /**
   * Only its length is read (a variable GP's forecast): these races have no wall hits and no
   * cars; the track limits' tests give a real one.
   */
  track = { length: 4300 } as Track;
  resets: CarId[] = [];
  /** The forecast, as the Grand Prix last set it. */
  forecast: Forecast = [{ tick: 0, wetness: 0 }];
  setWeather(forecast: Forecast): void {
    this.forecast = forecast;
  }
  /** Rain or dry at tick 0, as the tests ask. */
  get weather(): 'rain' | 'dry' {
    return wetnessAt(this.forecast, 0) > 0 ? 'rain' : 'dry';
  }
  state: GameState = { tick: 0, cars: [], impacts: [], laps: [] };
  hold: StartHold | null = null;
  restarts: CarId[][] = [];
  retired: CarId[] = [];
  spawned: CarId[] = [];
  /** Whether damage is on, as the Grand Prix last set it. */
  damage = false;
  setDamage(on: boolean): void {
    this.damage = on;
  }
  /** The pit boxes, as the Grand Prix last set them. */
  boxes: Readonly<Record<CarId, number>> = {};
  setPitBoxes(boxes: Readonly<Record<CarId, number>>): void {
    this.boxes = boxes;
  }
  restart(order: readonly CarId[]): void {
    this.restarts.push([...order]);
    this.state = { ...this.state, laps: order.map((id) => createLapState(id, 0)) };
  }
  retire(id: CarId): void {
    this.retired.push(id);
    this.state = { ...this.state, laps: this.state.laps.filter((lap) => lap.carId !== id) };
  }
  spawn(id: CarId): void {
    this.spawned.push(id);
    this.state = { ...this.state, laps: [...this.state.laps, createLapState(id, 0)] };
  }
  /** `id` has done `sectors` of the lap it is on, still `valid` or not (`currentSectors`). */
  sectors(id: CarId, sectors: readonly number[], valid = true): void {
    const timing = (lap: LapState): LapState =>
      lap.carId === id ? { ...lap, currentSectors: sectors, valid } : lap;
    this.state = { ...this.state, laps: this.state.laps.map(timing) };
  }
  /** `id`'s best valid time of each sector so far (`LapState.bestSectors`). */
  bests(id: CarId, sectors: readonly (number | null)[]): void {
    const timing = (lap: LapState): LapState =>
      lap.carId === id ? { ...lap, bestSectors: sectors } : lap;
    this.state = { ...this.state, laps: this.state.laps.map(timing) };
  }
  /** `id` has completed `laps` timed laps, the last one `ticks` long (`valid` or not), at `tick`. */
  lap(id: CarId, laps: number, ticks: number, tick: number, valid = true): void {
    const lastLap = { ticks, sectors: [], valid };
    const timing = (lap: LapState): LapState =>
      lap.carId === id ? { ...lap, laps, lastLap } : lap;
    this.state = { ...this.state, tick, laps: this.state.laps.map(timing) };
  }
  /** `id` is on lap `laps` + 1 in `sector` (0-based), at `tick`; null `laps` = still before the line. */
  line(
    id: CarId,
    laps: number | null,
    sector: number,
    tick: number,
    best: number | null = null,
  ): void {
    const timing = (lap: LapState): LapState =>
      lap.carId !== id
        ? lap
        : laps === null
          ? { ...lap, lapStartTick: null }
          : {
              ...lap,
              lapStartTick: 1,
              laps,
              sector,
              bestLap: best === null ? null : { ticks: best, sectors: [], valid: true },
            };
    this.state = { ...this.state, tick, laps: this.state.laps.map(timing) };
  }
}

function grandPrix(...ids: CarId[]): { gp: GrandPrix; room: FakeRoom } {
  const room = new FakeRoom();
  const gp = new GrandPrix(room, () => 0.5);
  for (const id of ids) gp.add(id, id.toUpperCase());
  return { gp, room };
}

describe('GrandPrix — lobby', () => {
  it('makes the first player in the manager, waiting in the lobby', () => {
    const { gp } = grandPrix('p3', 'p1');
    expect(gp.info).toEqual({
      phase: 'lobby',
      manager: 'p3',
      drivers: ['p3', 'p1'],
      qualifying: [],
      race: [],
      raceLaps: null,
      hold: null,
      boxes: { p1: 1, p3: 0 },
      weather: 'dry',
      forecast: [{ tick: 0, wetness: 0 }],
      sectorBests: [null, null, null],
      yellowFlags: [],
    });
    expect(gp.isOpen).toBe(true);
  });

  it('starts only on the manager’s command, and only once', () => {
    const { gp } = grandPrix('p1', 'p2');
    expect(gp.command('p2', { action: 'start' })).toBe(false);
    expect(gp.info.phase).toBe('lobby');
    expect(gp.command('p1', { action: 'start' })).toBe(true);
    expect(gp.info.phase).toBe('qualifying');
    expect(gp.isOpen).toBe(false);
    expect(gp.command('p1', { action: 'start' })).toBe(false);
  });

  it('times laps (for the lap records) only in qualifying and in the race', () => {
    const { gp } = grandPrix('p1');
    expect(gp.isTimed).toBe(false);
    gp.command('p1', { action: 'start' });
    expect(gp.isTimed).toBe(true);
    gp.command('p1', { action: 'endQualifying' });
    expect(gp.isTimed).toBe(false);
    gp.command('p1', { action: 'startRace', laps: 4 });
    expect(gp.isTimed).toBe(true);
    gp.command('p1', { action: 'endRace' });
    expect(gp.isTimed).toBe(false);
  });

  it('turns damage on in qualifying and the race only', () => {
    const { gp, room } = grandPrix('p1');
    const damage: boolean[] = [room.damage];
    gp.command('p1', { action: 'start' });
    damage.push(room.damage);
    gp.command('p1', { action: 'endQualifying' });
    damage.push(room.damage);
    gp.command('p1', { action: 'startRace', laps: 4 });
    damage.push(room.damage);
    gp.command('p1', { action: 'endRace' });
    damage.push(room.damage);
    gp.command('p1', { action: 'playAgain' });
    damage.push(room.damage);
    expect(damage).toEqual([false, true, false, true, false, false]);
  });

  it('gives each driver the lowest free pit box, kept until they leave', () => {
    const { gp, room } = grandPrix('p1', 'p2', 'p3');
    expect(room.boxes).toEqual({ p1: 0, p2: 1, p3: 2 });
    gp.remove('p2');
    expect(room.boxes).toEqual({ p1: 0, p3: 2 });
    gp.add('p4', 'P4');
    expect(gp.info.boxes).toEqual({ p1: 0, p3: 2, p4: 1 });
    expect(room.boxes).toEqual(gp.info.boxes);
  });

  it('hands the manager role to whoever has been there longest when the manager leaves', () => {
    const { gp } = grandPrix('p1', 'p2', 'p3');
    gp.remove('p2');
    gp.remove('p1');
    expect(gp.info.manager).toBe('p3');
    expect(gp.command('p3', { action: 'start' })).toBe(true);
  });
});

describe('GrandPrix — simulated qualifying (single player)', () => {
  it('gives the bots their time: only the player drives, then everyone is on the grid in order', () => {
    const room = new FakeRoom();
    const gp = new GrandPrix(room, () => 0.5);
    gp.add('player', 'You');
    gp.addSimulated('b1', 'Russell', 5300);
    gp.addSimulated('b2', 'Norris', 5500);
    gp.command('player', { action: 'start' });
    expect(room.restarts).toEqual([['player']]);
    expect(gp.info.qualifying.map((e) => [e.id, e.best, e.done])).toEqual([
      ['b1', 5300, true],
      ['b2', 5500, true],
      ['player', null, false],
    ]);
    room.lap('player', 1, 5400, 900);
    gp.afterTick();
    room.lap('player', 2, 5600, 1800);
    gp.afterTick();
    room.lap('player', 3, 5600, 2700);
    gp.afterTick(); // the player's last lap: everyone done
    expect(gp.info.phase).toBe('grid');
    expect(room.restarts.at(-1)).toEqual(['b1', 'player', 'b2']);
  });
});

describe('GrandPrix — qualifying', () => {
  it('puts everyone back on the grid in arrival order with a fresh timing', () => {
    const { gp, room } = grandPrix('p2', 'p1');
    gp.command('p2', { action: 'start' });
    expect(room.restarts).toEqual([['p2', 'p1']]);
    expect(gp.info.qualifying).toEqual([
      { id: 'p2', best: null, setAt: null, laps: 0, done: false },
      { id: 'p1', best: null, setAt: null, laps: 0, done: false },
    ]);
  });

  it('keeps each driver’s best valid lap and takes them off the track after three', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    expect(gp.afterTick()).toBe(false); // nothing finished yet
    room.lap('p1', 1, 5400, 6000);
    room.lap('p2', 1, 5600, 6100);
    expect(gp.afterTick()).toBe(true);
    room.lap('p1', 2, 5300, 11300, false); // faster, but voided by a reset
    room.lap('p2', 2, 5350, 11450);
    gp.afterTick();
    expect(gp.info.qualifying.map((e) => [e.id, e.best, e.laps])).toEqual([
      ['p2', 5350, 2],
      ['p1', 5400, 2],
    ]);
    room.lap('p1', 3, 5500, 16800);
    gp.afterTick();
    expect(room.retired).toEqual(['p1']);
    expect(gp.info.qualifying.find((e) => e.id === 'p1')).toMatchObject({ done: true });
    expect(gp.info.phase).toBe('qualifying'); // p2 is still on a lap
  });

  it('forms the grid when the last driver is done: qualifying order, held', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    room.lap('p1', 3, 5400, 17000);
    room.lap('p2', 3, 5300, 17100);
    gp.afterTick();
    expect(gp.info).toMatchObject({ phase: 'grid', hold: HELD });
    expect(room.restarts.at(-1)).toEqual(['p2', 'p1']);
  });

  it('lets the manager end qualifying early (no time: back of the grid)', () => {
    const { gp, room } = grandPrix('p1', 'p2', 'p3');
    gp.command('p1', { action: 'start' });
    room.lap('p3', 1, 5500, 6000);
    gp.afterTick();
    expect(gp.command('p2', { action: 'endQualifying' })).toBe(false);
    expect(gp.command('p1', { action: 'endQualifying' })).toBe(true);
    expect(room.restarts.at(-1)).toEqual(['p3', 'p1', 'p2']);
  });

  it('goes to the grid when the last driver still on a lap disconnects', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    room.lap('p1', 3, 5400, 17000);
    gp.afterTick();
    gp.remove('p2');
    expect(gp.info.phase).toBe('grid');
    expect(room.restarts.at(-1)).toEqual(['p1']);
  });
});

describe('GrandPrix — start', () => {
  it('starts the race over the chosen laps with the lights from the next second', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    gp.command('p1', { action: 'endQualifying' });
    room.state = { ...room.state, tick: 1000 };
    expect(gp.command('p2', { action: 'startRace', laps: 8 })).toBe(false);
    expect(gp.command('p1', { action: 'startRace', laps: 8 })).toBe(true);
    // random 0.5: lights out 0.6 s after the fifth light.
    expect(gp.info).toMatchObject({
      phase: 'race',
      raceLaps: 8,
      hold: { lightsFrom: 1060, until: 1060 + 240 + 36 },
    });
    expect(gp.command('p1', { action: 'startRace', laps: 4 })).toBe(false);
  });
});

/** A Grand Prix with `ids` on the grid in that order (qualifying ended at once), racing `laps`. */
function racing(laps: number, ...ids: CarId[]): { gp: GrandPrix; room: FakeRoom } {
  const { gp, room } = grandPrix(...ids);
  gp.command(ids[0]!, { action: 'start' });
  gp.command(ids[0]!, { action: 'endQualifying' });
  room.state = { ...room.state, tick: 100 };
  gp.command(ids[0]!, { action: 'startRace', laps });
  return { gp, room };
}

describe('GrandPrix — race', () => {
  it('starts with everyone on the grid order and no line passed', () => {
    const { gp } = racing(4, 'p1', 'p2');
    expect(gp.info.race.map((s) => [s.id, s.name, s.status, s.laps])).toEqual([
      ['p1', 'P1', 'running', 0],
      ['p2', 'P2', 'running', 0],
    ]);
  });

  it('times every line and reorders: who passed more lines, then who got there first', () => {
    const { gp, room } = racing(4, 'p1', 'p2');
    room.line('p2', 0, 0, 500); // p2 crosses the start line first
    expect(gp.afterTick()).toBe(true);
    room.line('p1', 0, 0, 503);
    gp.afterTick();
    expect(gp.afterTick()).toBe(false); // nothing new
    expect(gp.info.race.map((s) => [s.id, s.gap])).toEqual([
      ['p2', null],
      ['p1', 3],
    ]);
  });

  it('counts each pit stop once, when it begins, in the race', () => {
    const { gp, room } = racing(4, 'p1', 'p2');
    const car = (id: CarId, until?: number) =>
      ({ id, ...(until !== undefined && { pitStop: { until } }) }) as GameState['cars'][number];
    room.state = { ...room.state, cars: [car('p1', 900), car('p2')] };
    expect(gp.afterTick()).toBe(true);
    expect(gp.afterTick()).toBe(false); // the same stop, still held
    room.state = { ...room.state, cars: [car('p1'), car('p2', 1200)] };
    gp.afterTick();
    room.state = { ...room.state, cars: [car('p1', 3000), car('p2', 1200)] };
    gp.afterTick();
    expect(gp.info.race.map((s) => [s.id, s.stops])).toEqual([
      ['p1', 2],
      ['p2', 1],
    ]);
  });

  it('takes finishers off the track with their race time, and ends when nobody is racing', () => {
    const { gp, room } = racing(3, 'p1', 'p2'); // no mandatory stop
    const until = gp.info.hold!.until;
    room.line('p1', 3, 0, until + 20000, 4900);
    gp.afterTick();
    expect(room.retired).toEqual(['p1']);
    expect(gp.info.race[0]).toMatchObject({
      id: 'p1',
      status: 'finished',
      time: 20000,
      best: 4900,
    });
    expect(gp.info.phase).toBe('race');
    room.line('p2', 3, 0, until + 20300);
    gp.afterTick();
    expect(gp.info.phase).toBe('results');
    expect(gp.info.race.map((s) => [s.id, s.gap])).toEqual([
      ['p1', null],
      ['p2', 300],
    ]);
  });

  it('adds 25 s per mandatory stop missing: a finisher who never stopped can lose the win', () => {
    const { gp, room } = racing(5, 'p1', 'p2'); // 5 laps: one stop required
    const until = gp.info.hold!.until;
    room.state = { ...room.state, cars: [{ id: 'p2', pitStop: { until: 900 } }] as never };
    gp.afterTick(); // p2 stops once
    room.state = { ...room.state, cars: [] };
    room.line('p1', 5, 0, until + 20000);
    gp.afterTick();
    room.line('p2', 5, 0, until + 20300);
    gp.afterTick();
    expect(gp.info.phase).toBe('results');
    expect(gp.info.race.map((s) => [s.id, s.stops, s.penalty, s.time, s.gap])).toEqual([
      ['p2', 1, 0, 20300, null],
      ['p1', 0, 25 * 60, 21500, 1200],
    ]);
  });

  it('penalises whoever is still racing when the manager ends the race, on their laps', () => {
    const { gp, room } = racing(8, 'p1', 'p2');
    room.line('p1', 4, 0, 9000); // 4 laps done, no stop: 1 missing
    room.line('p2', 3, 2, 9000); // 3 laps done: none required yet
    gp.afterTick();
    expect(gp.info.race.map((s) => s.penalty)).toEqual([0, 0]); // live: not yet
    gp.command('p1', { action: 'endRace' });
    expect(gp.info.race.map((s) => [s.id, s.penalty])).toEqual([
      ['p1', 25 * 60],
      ['p2', 0],
    ]);
  });

  it('marks a driver who leaves DNF (kept, at the back, by name)', () => {
    const { gp, room } = racing(4, 'p1', 'p2', 'p3');
    room.line('p2', 0, 0, 500);
    gp.afterTick();
    gp.remove('p2');
    expect(gp.info.race.at(-1)).toMatchObject({ id: 'p2', name: 'P2', status: 'dnf' });
    expect(gp.info.phase).toBe('race');
  });

  it('lets the manager end the race: whoever is still racing is classified where they are', () => {
    const { gp, room } = racing(8, 'p1', 'p2');
    room.line('p2', 1, 1, 9000);
    gp.afterTick();
    expect(gp.command('p2', { action: 'endRace' })).toBe(false);
    expect(gp.command('p1', { action: 'endRace' })).toBe(true);
    expect(gp.info.phase).toBe('results');
    expect(gp.info.race.map((s) => [s.id, s.status, s.laps])).toEqual([
      ['p2', 'running', 1],
      ['p1', 'running', 0],
    ]);
  });
});

describe('GrandPrix — play again', () => {
  function finished(...ids: CarId[]): { gp: GrandPrix; room: FakeRoom } {
    const { gp, room } = racing(4, ...ids);
    gp.command(ids[0]!, { action: 'endRace' });
    return { gp, room };
  }

  it('is ignored before the results', () => {
    const { gp } = racing(4, 'p1', 'p2');
    expect(gp.command('p2', { action: 'playAgain' })).toBe(false);
    expect(gp.info.phase).toBe('race');
  });

  it('starts a new lobby with whoever asks first as its only driver and manager', () => {
    const { gp, room } = finished('p1', 'p2', 'p3');
    room.hold = { lightsFrom: 1, until: 2 };
    expect(gp.isOpen).toBe(false);
    expect(gp.command('p2', { action: 'playAgain' })).toBe(true);
    expect(gp.info).toEqual({
      phase: 'lobby',
      manager: 'p2',
      drivers: ['p2'],
      qualifying: [],
      race: [],
      raceLaps: null,
      hold: null,
      boxes: { p2: 0 },
      weather: 'dry',
      forecast: [{ tick: 0, wetness: 0 }],
      sectorBests: [null, null, null],
      yellowFlags: [],
    });
    expect(room.restarts.at(-1)).toEqual(['p2']);
    expect(gp.isOpen).toBe(true);
  });

  it('lets the others join that lobby with a car, once each, until it starts', () => {
    const { gp, room } = finished('p1', 'p2', 'p3');
    gp.command('p2', { action: 'playAgain' });
    expect(gp.command('p2', { action: 'playAgain' })).toBe(false);
    expect(gp.command('p3', { action: 'playAgain' })).toBe(true);
    expect(gp.info.drivers).toEqual(['p2', 'p3']);
    expect(room.spawned).toEqual(['p3']);
    gp.command('p2', { action: 'start' });
    expect(gp.command('p1', { action: 'playAgain' })).toBe(false);
    expect(room.restarts.at(-1)).toEqual(['p2', 'p3']);
  });

  it('has no manager when the new lobby empties, until someone else asks', () => {
    const { gp } = finished('p1', 'p2');
    gp.command('p1', { action: 'playAgain' });
    gp.remove('p1');
    expect(gp.info.manager).toBeNull();
    gp.command('p2', { action: 'playAgain' });
    expect(gp.info.manager).toBe('p2');
  });
});

describe('GrandPrix — weather', () => {
  it('is dry until the manager chooses the rain in the lobby, for the room too', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    expect(gp.info.weather).toBe('dry');
    expect(gp.command('p1', { action: 'weather', weather: 'rain' })).toBe(true);
    expect(gp.info.weather).toBe('rain');
    expect(room.weather).toBe('rain');
    expect(gp.command('p1', { action: 'weather', weather: 'dry' })).toBe(true);
    expect(room.weather).toBe('dry');
  });

  it('ignores anyone but the manager, and a choice that changes nothing', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    expect(gp.command('p2', { action: 'weather', weather: 'rain' })).toBe(false);
    expect(gp.command('p1', { action: 'weather', weather: 'dry' })).toBe(false);
    expect(room.weather).toBe('dry');
  });

  it('never rains on a track that does not offer it', () => {
    const room = new FakeRoom('Monza');
    const gp = new GrandPrix(room, () => 0.5);
    gp.add('p1', 'P1');
    expect(gp.command('p1', { action: 'weather', weather: 'rain' })).toBe(false);
    expect(gp.info.weather).toBe('dry');
    expect(room.weather).toBe('dry');
  });

  it('keeps it through qualifying and the race, fixed once the GP has started', () => {
    const { gp, room } = grandPrix('p1');
    gp.command('p1', { action: 'weather', weather: 'rain' });
    gp.command('p1', { action: 'start' });
    expect(gp.command('p1', { action: 'weather', weather: 'dry' })).toBe(false);
    gp.command('p1', { action: 'endQualifying' });
    gp.command('p1', { action: 'startRace', laps: 4 });
    expect(gp.info).toMatchObject({ phase: 'race', weather: 'rain' });
    expect(room.weather).toBe('rain');
  });

  it('keeps it after play again, where the new manager may change it', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'weather', weather: 'rain' });
    gp.command('p1', { action: 'start' });
    gp.command('p1', { action: 'endQualifying' });
    gp.command('p1', { action: 'startRace', laps: 4 });
    gp.command('p1', { action: 'endRace' });
    gp.command('p2', { action: 'playAgain' });
    expect(gp.info).toMatchObject({ phase: 'lobby', manager: 'p2', weather: 'rain' });
    expect(gp.command('p2', { action: 'weather', weather: 'dry' })).toBe(true);
    expect(room.weather).toBe('dry');
  });
});

describe('GrandPrix — session best sectors', () => {
  it('keeps the best of every driver, sector by sector, and tells when one improves', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    expect(gp.info.sectorBests).toEqual([null, null, null]);
    room.bests('p1', [1800, 1900, null]);
    room.bests('p2', [1850, 1700, null]);
    expect(gp.afterTick()).toBe(true);
    expect(gp.info.sectorBests).toEqual([1800, 1700, null]);
    expect(gp.afterTick()).toBe(false); // nothing new
    room.bests('p2', [1750, 1700, 2000]);
    expect(gp.afterTick()).toBe(true);
    expect(gp.info.sectorBests).toEqual([1750, 1700, 2000]);
  });

  it('times the lobby too, and starts over with every session', () => {
    const { gp, room } = grandPrix('p1');
    room.restart(['p1']);
    room.bests('p1', [1800, 1900, 2000]);
    expect(gp.afterTick()).toBe(true);
    expect(gp.info.sectorBests).toEqual([1800, 1900, 2000]);
    gp.command('p1', { action: 'start' });
    expect(gp.info.sectorBests).toEqual([null, null, null]);
    room.bests('p1', [1810, 1910, 2010]);
    gp.afterTick();
    expect(gp.info.sectorBests).toEqual([1810, 1910, 2010]);
    gp.command('p1', { action: 'endQualifying' });
    expect(gp.info).toMatchObject({ phase: 'grid', sectorBests: [null, null, null] });
  });

  it('takes each sector as soon as it is done, on a valid lap only', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    room.sectors('p1', [1800]);
    expect(gp.afterTick()).toBe(true);
    expect(gp.info.sectorBests).toEqual([1800, null, null]);
    room.sectors('p1', [1800, 1700]);
    expect(gp.afterTick()).toBe(true);
    expect(gp.info.sectorBests).toEqual([1800, 1700, null]);
    room.sectors('p2', [1500], false); // a reset voided p2's lap: not timed
    expect(gp.afterTick()).toBe(false);
    room.sectors('p1', [1800, 1700], false); // voided later: what was taken stays
    gp.afterTick();
    expect(gp.info.sectorBests).toEqual([1800, 1700, null]);
  });

  it('keeps a best after its driver leaves the track', () => {
    const { gp, room } = grandPrix('p1', 'p2');
    gp.command('p1', { action: 'start' });
    room.bests('p2', [1700, 1600, 1500]);
    room.lap('p2', 3, 4800, 9000); // p2's last timed lap: off the track
    gp.afterTick();
    expect(room.retired).toContain('p2');
    expect(gp.afterTick()).toBe(false);
    expect(gp.info.sectorBests).toEqual([1700, 1600, 1500]);
  });
});

describe('GrandPrix — variable weather (2.8)', () => {
  it('starts as drawn in the lobby and turns once the race starts', () => {
    const room = new FakeRoom();
    // Lights out and the weather drawn from one fixed sequence: a dry start, rain coming.
    const gp = new GrandPrix(room, () => 0.75);
    gp.add('p1', 'Enea');
    expect(gp.command('p1', { action: 'weather', weather: 'variable' })).toBe(true);
    expect(gp.info.weather).toBe('variable');
    expect(gp.info.forecast).toEqual([{ tick: 0, wetness: 0 }]);
    expect(room.forecast).toBe(gp.info.forecast);
    gp.command('p1', { action: 'start' });
    gp.command('p1', { action: 'endQualifying' });
    gp.command('p1', { action: 'startRace', laps: 8 });
    const [before, after] = gp.info.forecast;
    expect(before!.wetness).toBe(0);
    expect(after!.wetness).toBeGreaterThan(0.5);
    expect(before!.tick).toBeGreaterThan(room.hold!.until);
    expect(room.forecast).toBe(gp.info.forecast);
  });

  it('is offered only where the rain is', () => {
    const room = new FakeRoom('Monza');
    const gp = new GrandPrix(room);
    gp.add('p1', 'Enea');
    expect(gp.command('p1', { action: 'weather', weather: 'variable' })).toBe(false);
    expect(gp.info.forecast).toEqual([{ tick: 0, wetness: 0 }]);
  });
});

describe('GrandPrix — driving penalties (players only, in the race)', () => {
  const track = buildTrack(MONZA, { pitLane: true });
  const sample = track.samples[50]!;
  const halfWidth = locateOnTrack(track, sample.position).halfWidth;
  /** A car on the main straight `lateral` m off the centreline, facing the driving direction. */
  const carAt = (id: CarId, lateral: number) =>
    createCar({
      id,
      position: add(sample.position, scale(sample.normal, lateral)),
      heading: headingOf(sample.tangent),
    });
  const FIVE = 5 * TICK_RATE;

  /** The player and a bot racing on Monza, lights out. */
  function race(): { gp: GrandPrix; room: FakeRoom } {
    const room = new FakeRoom('Monza');
    room.track = track;
    const gp = new GrandPrix(room, () => 0.5);
    gp.add('player', 'You');
    gp.addSimulated('bot', 'Bot', 5300);
    gp.command('player', { action: 'start' });
    gp.command('player', { action: 'endQualifying' });
    gp.command('player', { action: 'startRace', laps: 8 });
    room.state = { ...room.state, tick: room.hold!.until };
    return { gp, room };
  }
  const own = (gp: GrandPrix, id: CarId) => gp.info.race.find((s) => s.id === id)!;
  /** One race tick with the player and the bot `lateral` m off the centreline. */
  function drive(gp: GrandPrix, room: FakeRoom, lateral: number, resets: CarId[] = []): void {
    room.resets = resets;
    const cars = [carAt('bot', lateral), carAt('player', lateral)];
    room.state = { ...room.state, tick: room.state.tick + 1, cars };
    gp.afterTick();
  }

  it('costs a player 5 s each time R puts the car back, never a bot', () => {
    const { gp, room } = race();
    drive(gp, room, 0, ['player', 'bot']);
    drive(gp, room, 0);
    drive(gp, room, 0, ['player']);
    expect(own(gp, 'player').timePenalty).toBe(2 * FIVE);
    expect(own(gp, 'bot').timePenalty).toBeUndefined();
  });

  it('gives no penalty before lights out, nor outside the race', () => {
    const { gp, room } = race();
    room.state = { ...room.state, tick: room.hold!.until - 5 };
    drive(gp, room, 0, ['player']);
    drive(gp, room, halfWidth + 10);
    expect(own(gp, 'player').timePenalty).toBeUndefined();
    expect(own(gp, 'player').trackLimits).toBeUndefined();
  });

  it('counts each time all four wheels leave the track: 3 free, then 5 s each', () => {
    const { gp, room } = race();
    const off = -(halfWidth + 10); // to the left: the pit lane is on the right
    for (let i = 0; i < 5; i++) {
      drive(gp, room, off);
      drive(gp, room, off); // still out: the same time
      drive(gp, room, 0);
    }
    expect(own(gp, 'player').trackLimits).toBe(5);
    expect(own(gp, 'player').timePenalty).toBe(2 * FIVE);
    expect(own(gp, 'bot').trackLimits).toBeUndefined();
  });

  it('keeps a car partly on the track (or on a kerb) inside the limits', () => {
    const { gp, room } = race();
    drive(gp, room, halfWidth); // the outer wheels off, the inner ones on
    drive(gp, room, 0);
    expect(own(gp, 'player').trackLimits).toBeUndefined();
  });
});
