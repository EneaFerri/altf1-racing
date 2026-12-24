import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, BOT_PARAMS, type BotLevel } from '../config/bot';
import { CAR_PARAMS } from '../config/car';
import { COLLISION_PARAMS } from '../config/collision';
import { SLIPSTREAM_PARAMS } from '../config/slipstream';
import { TICK_RATE } from '../config/sim';
import { SURFACE_PARAMS } from '../config/surfaces';
import {
  createGame,
  findCar,
  findLap,
  placeCar,
  stepGame,
  type GameState,
  type SimContext,
} from '../sim/game';
import { buildTrack } from '../track/buildTrack';
import { locateOnTrack } from '../track/query';
import {
  BAKU,
  BARCELONA,
  JEDDAH,
  LAS_VEGAS,
  LUSAIL,
  MEXICO,
  MIAMI,
  MONACO,
  MONZA,
  SAO_PAULO,
  SINGAPORE,
  SILVERSTONE,
  SPA,
  TEST_TRACK,
  GP_TRACKS,
  MELBOURNE,
  SHANGHAI,
  SUZUKA,
  SAKHIR,
  SEPANG,
  MONTREAL,
  SPIELBERG,
  HUNGARORING,
  ZANDVOORT,
  MADRID,
  AUSTIN,
  YAS_MARINA,
} from '../track/layouts';
import type { Track, TrackDefinition } from '../track/types';
import { botInput, NEW_BOT_MEMORY } from './driver';
import { botCarParams, buildBotPlan } from './plan';

const track = buildTrack(TEST_TRACK);
const contextFor = (track: Track): SimContext => ({
  track,
  carParams: CAR_PARAMS,
  surfaceParams: SURFACE_PARAMS,
  collisionParams: COLLISION_PARAMS,
  slipstreamParams: SLIPSTREAM_PARAMS,
});

interface Run {
  readonly state: GameState;
  readonly resets: number;
  readonly wallHits: number;
  /** Ticks with a wheel on grass or gravel. */
  readonly offTicks: number;
  /** Ticks spent on a branch (e.g. a pit lane). */
  readonly branchTicks: number;
}

/** Drives car 'bot' at `level` for `seconds` on `on`; other cars in `start` stay parked. */
function drive(
  level: BotLevel,
  seconds: number,
  start = createGame(track, ['bot']),
  on: Track = track,
): Run {
  const plan = buildBotPlan(on, CAR_PARAMS, BOT_PARAMS[level]);
  const botCtx = {
    ...contextFor(on),
    carParamsById: { bot: botCarParams(CAR_PARAMS, BOT_PARAMS[level]) },
  };
  let state = start;
  let memory = NEW_BOT_MEMORY;
  let resets = 0;
  let wallHits = 0;
  let offTicks = 0;
  let branchTicks = 0;
  for (let tick = 0; tick < seconds * TICK_RATE; tick++) {
    const result = botInput(findCar(state, 'bot')!, plan, memory);
    memory = result.memory;
    if (result.input.reset) resets++;
    state = stepGame(state, { bot: result.input }, botCtx);
    wallHits += state.impacts.filter((i) => i.carId === 'bot' && i.other === 'wall').length;
    const bot = findCar(state, 'bot')!;
    if (bot.wheelSurfaces.some((s) => s === 'grass' || s === 'gravel')) offTicks++;
    if (locateOnTrack(on, bot.position).route >= 0) branchTicks++;
  }
  return { state, resets, wallHits, offTicks, branchTicks };
}

const bestLapSeconds = (run: Run): number => findLap(run.state, 'bot')!.bestLap!.ticks / TICK_RATE;

/** Every level on every track, long enough for at least two timed laps on Easy. */
const runsByTrack = [TEST_TRACK, ...GP_TRACKS].map((definition) => {
  const on = buildTrack(definition);
  const seconds = (on.length / track.length) * 130;
  const runs = Object.fromEntries(
    BOT_LEVELS.map((level) => [level, drive(level, seconds, createGame(on, ['bot']), on)]),
  ) as Record<BotLevel, Run>;
  return { name: definition.name, runs };
});
const monza = runsByTrack.find((t) => t.name === MONZA.name)!.runs;
const barcelona = runsByTrack.find((t) => t.name === BARCELONA.name)!.runs;
const monaco = runsByTrack.find((t) => t.name === MONACO.name)!.runs;
const mexico = runsByTrack.find((t) => t.name === MEXICO.name)!.runs;
const singapore = runsByTrack.find((t) => t.name === SINGAPORE.name)!.runs;
const lasVegas = runsByTrack.find((t) => t.name === LAS_VEGAS.name)!.runs;
const saoPaulo = runsByTrack.find((t) => t.name === SAO_PAULO.name)!.runs;
const baku = runsByTrack.find((t) => t.name === BAKU.name)!.runs;
const jeddah = runsByTrack.find((t) => t.name === JEDDAH.name)!.runs;
const lusail = runsByTrack.find((t) => t.name === LUSAIL.name)!.runs;
const spa = runsByTrack.find((t) => t.name === SPA.name)!.runs;
const silverstone = runsByTrack.find((t) => t.name === SILVERSTONE.name)!.runs;
const miami = runsByTrack.find((t) => t.name === MIAMI.name)!.runs;
const runsOf = ({ name }: TrackDefinition) => runsByTrack.find((t) => t.name === name)!.runs;

/**
 * Real pole laps (OpenF1, 2025; Las Vegas 2024; see 01_docs/circuits.md): the Hard bot's targets.
 * `sectorTolerance`: our car is slower on straights and faster in corners than an F1, so a sector
 * mostly flat out (Barcelona's S1: the main straight) drifts further from reality.
 */
const REAL_POLES = [
  {
    name: MONZA.name,
    runs: monza,
    lap: 78.792,
    sectors: [26.262, 26.483, 26.047],
    sectorTolerance: 0.07,
  },
  {
    name: BARCELONA.name,
    runs: barcelona,
    lap: 71.546,
    sectors: [21.259, 28.58, 21.707],
    sectorTolerance: 0.1,
  },
  {
    // With its real heights and slopes (Phase 3). S1 is its fast climb, slower than the real one so
    // that you must lift for Massenet and Casino; S2 its slow corners, where our car grips more.
    name: MONACO.name,
    runs: monaco,
    lap: 69.954,
    sectors: [18.216, 33.254, 18.484],
    sectorTolerance: 0.1,
  },
  {
    // S1 is the 1.2 km main straight, at up to 360 km/h in reality (our car: ~283).
    name: MEXICO.name,
    runs: mexico,
    lap: 75.586,
    sectors: [26.916, 29.114, 19.556],
    sectorTolerance: 0.1,
  },
  {
    name: SINGAPORE.name,
    runs: singapore,
    lap: 89.158,
    sectors: [26.475, 37.329, 25.354],
    sectorTolerance: 0.07,
  },
  {
    // The 2024 pole (2025's qualifying was wet). S3 is mostly the Strip, flat out (our car is
    // slower on straights).
    name: LAS_VEGAS.name,
    runs: lasVegas,
    lap: 92.312,
    sectors: [25.736, 30.916, 35.66],
    sectorTolerance: 0.07,
  },
  {
    // With its real heights. S3 is the long full-throttle climb to the line (our car: slower on
    // straights, and uphill), won back in S2's corners.
    name: SAO_PAULO.name,
    runs: saoPaulo,
    lap: 69.511,
    sectors: [18.036, 35.534, 15.941],
    sectorTolerance: 0.13,
  },
  {
    // The 2024 pole (OpenF1 has no laps of 2025's qualifying), with its real heights. S3 is the
    // 2.2 km flat-out run along the boulevard to the line (our car is slower on straights).
    name: BAKU.name,
    runs: baku,
    lap: 101.365,
    sectors: [35.702, 40.813, 24.85],
    sectorTolerance: 0.13,
  },
  {
    name: JEDDAH.name,
    runs: jeddah,
    lap: 87.294,
    sectors: [31.507, 27.756, 28.031],
    sectorTolerance: 0.07,
  },
  {
    // Its corners as slow as the real ones (`sharpCorners`): every sector
    // within 5%.
    name: LUSAIL.name,
    runs: lusail,
    lap: 79.387,
    sectors: [29.209, 26.919, 23.259],
    sectorTolerance: 0.07,
  },
  {
    // With its real heights; narrow, its slow corners sharper than the real ones (`sharpCorners`):
    // S2, the twisty middle, is slower, won back on the straights of S1 and S3.
    name: SPA.name,
    runs: spa,
    lap: 100.562,
    sectors: [30.005, 42.579, 27.978],
    sectorTolerance: 0.1,
  },
  {
    name: SILVERSTONE.name,
    runs: silverstone,
    lap: 84.892,
    sectors: [27.493, 33.973, 23.426],
    sectorTolerance: 0.07,
  },
  {
    name: MIAMI.name,
    runs: miami,
    lap: 86.204,
    sectors: [28.246, 33.079, 24.879],
    sectorTolerance: 0.07,
  },
  // The rest of the 2026 calendar: 2025's poles (Sepang's and Madrid's: 2026's).
  {
    name: MELBOURNE.name,
    runs: runsOf(MELBOURNE),
    lap: 75.096,
    sectors: [25.961, 16.997, 32.138],
    sectorTolerance: 0.1,
  },
  {
    name: SHANGHAI.name,
    runs: runsOf(SHANGHAI),
    lap: 90.641,
    sectors: [23.996, 27.227, 39.418],
    sectorTolerance: 0.07,
  },
  {
    // S1 is the S curves, taken at 230 km/h in reality: our car would take those flat out, so they
    // are tighter here, and slower.
    name: SUZUKA.name,
    runs: runsOf(SUZUKA),
    lap: 86.983,
    sectors: [30.387, 39.355, 17.241],
    sectorTolerance: 0.11,
  },
  {
    name: SAKHIR.name,
    runs: runsOf(SAKHIR),
    lap: 89.841,
    sectors: [28.784, 38.574, 22.483],
    sectorTolerance: 0.07,
  },
  {
    name: SEPANG.name,
    runs: runsOf(SEPANG),
    lap: 95.13,
    sectors: [24.609, 31.505, 39.016],
    sectorTolerance: 0.07,
  },
  {
    name: MONTREAL.name,
    runs: runsOf(MONTREAL),
    lap: 70.899,
    sectors: [19.781, 22.281, 28.837],
    sectorTolerance: 0.07,
  },
  {
    name: SPIELBERG.name,
    runs: runsOf(SPIELBERG),
    lap: 63.971,
    sectors: [16.285, 28.436, 19.25],
    sectorTolerance: 0.13,
  },
  {
    name: HUNGARORING.name,
    runs: runsOf(HUNGARORING),
    lap: 74.89,
    sectors: [27.443, 26.396, 21.051],
    sectorTolerance: 0.07,
  },
  {
    name: ZANDVOORT.name,
    runs: runsOf(ZANDVOORT),
    lap: 68.662,
    sectors: [23.367, 24.476, 20.819],
    sectorTolerance: 0.07,
  },
  {
    name: MADRID.name,
    runs: runsOf(MADRID),
    lap: 91.824,
    sectors: [28.226, 32.797, 30.801],
    sectorTolerance: 0.07,
  },
  {
    name: AUSTIN.name,
    runs: runsOf(AUSTIN),
    lap: 92.51,
    sectors: [24.914, 37.41, 30.186],
    sectorTolerance: 0.07,
  },
  {
    name: YAS_MARINA.name,
    runs: runsOf(YAS_MARINA),
    lap: 82.207,
    sectors: [16.858, 35.71, 29.639],
    sectorTolerance: 0.07,
  },
];

describe.each(runsByTrack.map((t) => [t.name, t.runs] as const))('bot on %s', (_name, runs) => {
  it.each(BOT_LEVELS)('laps cleanly on %s: no walls, no resets', (level) => {
    const run = runs[level];
    expect(findLap(run.state, 'bot')!.laps).toBeGreaterThanOrEqual(2);
    expect(run.wallHits).toBe(0);
    expect(run.resets).toBe(0);
  });

  it('never puts a wheel off the asphalt on hard', () => {
    expect(runs.hard.offTicks).toBe(0);
  });

  it('is slower on lower levels', () => {
    expect(bestLapSeconds(runs.hard)).toBeLessThan(bestLapSeconds(runs.medium));
    expect(bestLapSeconds(runs.medium)).toBeLessThan(bestLapSeconds(runs.easy));
  });
});

describe('bot', () => {
  it.each(REAL_POLES)(
    'laps $name on hard in the real pole time (±1.5%), each sector within $sectorTolerance',
    ({ runs, lap, sectors, sectorTolerance }) => {
      const best = findLap(runs.hard.state, 'bot')!.bestLap!;
      expect(Math.abs(best.ticks / TICK_RATE / lap - 1)).toBeLessThan(0.015);
      best.sectors.forEach((ticks, i) => {
        expect(Math.abs(ticks / TICK_RATE / sectors[i]! - 1)).toBeLessThan(sectorTolerance);
      });
    },
  );

  it('never takes the pit lane (Grand Prix track, Phase 4), and still laps cleanly', () => {
    const withPits = buildTrack(MONZA, { pitLane: true });
    const run = drive(
      'hard',
      (withPits.length / track.length) * 60,
      createGame(withPits, ['bot']),
      withPits,
    );
    expect(run.branchTicks).toBe(0);
    expect(run.wallHits).toBe(0);
    expect(findLap(run.state, 'bot')!.laps).toBeGreaterThanOrEqual(1);
  });

  it('keeps its racing line inside the asphalt', () => {
    const widest = (level: BotLevel): number =>
      Math.max(...buildBotPlan(track, CAR_PARAMS, BOT_PARAMS[level]).lateral.map(Math.abs));
    for (const level of BOT_LEVELS) {
      buildBotPlan(track, CAR_PARAMS, BOT_PARAMS[level]).lateral.forEach((offset, i) => {
        expect(Math.abs(offset)).toBeLessThanOrEqual(track.samples[i]!.halfWidth);
      });
    }
    expect(widest('easy')).toBeLessThan(widest('medium'));
  });

  it('gets going again after being stopped by a car parked on its line', () => {
    // A parked car 60 m ahead on the centreline, right where the bot accelerates off the grid.
    const start = placeCar(createGame(track, ['bot', 'player']), track, 'player', 'bot', 60);
    const run = drive('medium', 90, start);
    expect(findLap(run.state, 'bot')!.laps).toBeGreaterThanOrEqual(1);
  });

  it('resets like a player (R) after being stuck for a while', () => {
    const car = findCar(createGame(track, ['bot']), 'bot')!;
    const plan = buildBotPlan(track, CAR_PARAMS, BOT_PARAMS.medium);
    let memory = NEW_BOT_MEMORY;
    let reset = false;
    for (let tick = 0; tick < 3 * TICK_RATE && !reset; tick++) {
      const result = botInput(car, plan, memory);
      memory = result.memory;
      reset = result.input.reset;
    }
    expect(reset).toBe(true);
  });

  it('is deterministic', () => {
    expect(drive('hard', 20).state).toEqual(drive('hard', 20).state);
  });
});
