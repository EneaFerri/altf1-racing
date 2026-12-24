/**
 * Parity fixtures for the macOS app's model (01_docs/macos.md#parity): what the TypeScript code
 * computes, for the Swift tests to compare against.
 * - `tracks.json`: every circuit of `GP_TRACKS` compiled (with its pit lane), and where points
 *   round it are (`locateOnTrack`, `surfaceAt`).
 * - `puddles.json`: the puddles of a wet track.
 * - `sim-<scenario>.json`: ticks of a race (state, inputs, next state). Swift steps each recorded
 *   state once and compares: one tick at a time, so libm's last-bit differences between V8 and
 *   Darwin never pile up.
 * - `bot-plans.json`, `bot-driving.json`, `bot-laps.json`: the bots' plans, one tick of their
 *   driving in traffic (state and memory in, input and memory out), their qualifying laps.
 * - `protocol.json`: every message of the multiplayer protocol as the web sends it (`encodeMessage`),
 *   and nicknames as `checkNickname` and `nicknameKey` see them.
 * - `audio.json`: the own car's sound (A.2): the cues of a drive (state, input and memory in, cues
 *   and memory out) and the synthesizer's samples for a run of cues.
 *
 * Read only. Run from the repo root:
 * `node --import ./01_tools/resolveTs.ts 01_tools/swiftExport/fixtures.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOT_PARAMS,
  botCarParams,
  botInput,
  botLapTicks,
  buildBotPlan,
  buildPitPlan,
  findCar,
  NEW_BOT_MEMORY,
  type BotMemory,
  type BotPlan,
  buildTrack,
  checkNickname,
  COLLISION_PARAMS,
  CAR_PARAMS,
  createCar,
  createGame,
  createLapState,
  DAMAGE_PARAMS,
  encodeMessage,
  forward,
  GP_TRACKS,
  headingOf,
  locateOnLoop,
  locateOnTrack,
  NEUTRAL_INPUT,
  nicknameKey,
  onlineSimContext,
  placeCarAt,
  placeCarAtPose,
  pitExitSpot,
  SAFETY_CAR_ID,
  SAFETY_CAR_PARAMS,
  TICK_RATE,
  stepYellowFlags,
  debrisLayout,
  type YellowFlag,
  SafetyCarDelta,
  safetyCarPlans,
  withSafetyCar,
  type SafetyCarInfo,
  PIT_PARAMS,
  placePuddles,
  PROTOCOL_VERSION,
  TYRE_PARAMS,
  quantizeState,
  roadOf,
  roadOn,
  scale,
  SLIPSTREAM_PARAMS,
  stepGame,
  sub,
  surfaceAt,
  SURFACE_PARAMS,
  add,
  dot,
  WET_PARAMS,
  wrapAngle,
  type CarState,
  type ClientMessage,
  type GameState,
  type InputCommand,
  type InputMap,
  type ServerMessage,
  type SimContext,
  type Track,
  type TrackDefinition,
  type TrackSide,
  fitTyres,
  type Forecast,
  type TyreCompound,
} from '../../01_packages/shared/src/index.ts';
import {
  AUDIO_PARAMS,
  CarSynth,
  NEW_CUE_MEMORY,
  SILENT_CUES,
  soundCues,
  type CueMemory,
  type SoundCues,
} from '../../01_packages/audio/src/index.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, '04_macos/AltF1Core/Tests/AltF1CoreTests/Fixtures');
mkdirSync(OUT, { recursive: true });

const byName = (name: string): TrackDefinition => GP_TRACKS.find((d) => d.name === name)!;
const kerbCode = { none: 'n', low: 'l', high: 'h' } as const;
const runoffCode = { grass: 'g', gravel: 'v', asphalt: 'a' } as const;

/** One in this many samples and walls is kept: enough to catch any difference, small enough to commit. */
const STRIDE = 7;
const every = <T>(list: readonly T[]): T[] => list.filter((_, i) => i % STRIDE === 0);

/** The real run-offs of one side, every `STRIDE`th sample: each band's code and width (m). */
const bandsOf = (track: Track, side: TrackSide): string[] =>
  every(track.sides[side].bands!).map((bands) =>
    bands.map((b) => `${runoffCode[b.kind]}${b.width}`).join(' '),
  );

/** A compiled track: its counts, every `STRIDE`th sample and wall (exact doubles), all its kerbs. */
function trackSummary(track: Track): unknown {
  return {
    name: track.name,
    length: track.length,
    maxHalfWidth: track.maxHalfWidth,
    elevated: track.elevated,
    kerbInset: track.kerbInset,
    kerbOutset: track.kerbOutset,
    sectorStarts: track.sectorStarts,
    sampleCount: track.samples.length,
    samples: every(track.samples),
    kerbs: {
      left: track.sides.left.kerb.map((k) => kerbCode[k]).join(''),
      right: track.sides.right.kerb.map((k) => kerbCode[k]).join(''),
    },
    runoff: {
      left: track.sides.left.runoff.map((r) => runoffCode[r]).join(''),
      right: track.sides.right.runoff.map((r) => runoffCode[r]).join(''),
    },
    ...(track.sides.left.bands && {
      bands: { left: bandsOf(track, 'left'), right: bandsOf(track, 'right') },
    }),
    wallCount: track.walls.length,
    walls: every(track.walls).map((w) => [
      w.a.x,
      w.a.z,
      w.b.x,
      w.b.z,
      w.route,
      w.sample,
      w.progress,
    ]),
    branch: track.branch ?? null,
    pitRules: track.pitRules ?? null,
    routes: track.routes.map(trackSummary),
  };
}

/** Points round the track: on, beside and well off the asphalt, a fixed spread. */
function probes(track: Track, count: number): unknown[] {
  const out: unknown[] = [];
  for (let k = 0; k < count; k++) {
    const sample = track.samples[(k * 7919) % track.samples.length]!;
    const lateral = ((k * 37) % 81) - 40 + (k % 3) * 0.37;
    const p = add(sample.position, scale(sample.normal, lateral));
    const loc = locateOnTrack(track, p);
    out.push({
      p,
      route: loc.route,
      index: loc.index,
      distance: loc.distance,
      lateral: loc.lateral,
      halfWidth: loc.halfWidth,
      height: loc.height,
      grade: loc.grade,
      bank: loc.bank,
      surface: surfaceAt(track, p),
    });
  }
  return out;
}

const tracks = GP_TRACKS.map((def) => {
  const track = buildTrack(def, { pitLane: true });
  return { name: def.name, track: trackSummary(track), probes: probes(track, 200) };
});
writeFileSync(join(OUT, 'tracks.json'), JSON.stringify(tracks));

const puddles = ['Monza', 'São Paulo'].map((name) => ({
  name,
  puddles: placePuddles(buildTrack(byName(name))),
}));
writeFileSync(join(OUT, 'puddles.json'), JSON.stringify(puddles));

/** How one scripted driver drives: a line beside the centreline, a top speed, a weave. */
interface Style {
  readonly offset: number;
  readonly speed: number;
  readonly weave: number;
  /** Follow the pit lane to the first box, stop there, then drive on. */
  readonly pit?: boolean;
}

function driver(car: CarState, track: Track, style: Style, tick: number): InputCommand {
  const pitRoute = track.routes.findIndex((r) => r.pit);
  const onPit = style.pit && pitRoute >= 0;
  const road = onPit
    ? track.routes[pitRoute]!
    : track.crossing
      ? roadOn(track, car.level)
      : roadOf(track, locateOnTrack(track, car.position).route);
  const loc = locateOnLoop(road, car.position);
  const n = road.samples.length;
  const ahead = road.samples[(loc.index + 6) % n]!;
  const lateral = style.offset + style.weave * Math.sin(tick / 45);
  const target = add(ahead.position, scale(ahead.normal, lateral));
  const error = wrapAngle(headingOf(sub(target, car.position)) - car.heading);
  let bend = 0;
  for (let k = 0; k < 40; k++)
    bend = Math.max(bend, Math.abs(road.samples[(loc.index + k) % n]!.curvature));
  let wanted = Math.min(style.speed, Math.sqrt(22 / Math.max(bend, 1e-4)));
  if (onPit && road.pitRules) {
    const box = road.pitRules.boxes[0]!;
    const toBox = box - loc.distance;
    if (car.pitStop) wanted = 20;
    else if (toBox > -5 && toBox < 45) wanted = 3;
    else wanted = Math.min(wanted, 18);
  }
  const speed = dot(car.velocity, forward(car.heading));
  return {
    ...NEUTRAL_INPUT,
    steer: Math.max(-1, Math.min(1, -error * 2.5)),
    throttle: speed < wanted ? 1 : 0,
    brake: speed > wanted + 3 ? 1 : 0,
  };
}

interface Scenario {
  readonly name: string;
  readonly circuit: string;
  readonly pitLane: boolean;
  readonly damage: boolean;
  readonly rain: boolean;
  /** Tyre compounds and wear; the car stopped in its box fits softs. */
  readonly tyres?: boolean;
  /** With `rain`: how wet when (2.8); left out: soaked all along. */
  readonly forecast?: Forecast;
  /** Each car's tyres at the start (with `tyres`); left out: new mediums. */
  readonly compounds?: Readonly<Record<string, TyreCompound>>;
  readonly ticks: number;
  readonly styles: Readonly<Record<string, Style>>;
  /** Ticks at which a car asks for a reset. */
  readonly resets?: readonly (readonly [number, string])[];
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: 'monza',
    circuit: 'Monza',
    pitLane: false,
    damage: false,
    rain: false,
    ticks: 7800,
    styles: {
      // b follows a on its line, faster: it runs into a's tail.
      a: { offset: -2, speed: 80, weave: 0 },
      b: { offset: -2, speed: 88, weave: 1 },
      c: { offset: 0, speed: 90, weave: 6 },
      d: { offset: 0, speed: 70, weave: 16 },
    },
    resets: [[2400, 'd']],
  },
  {
    name: 'monaco',
    circuit: 'Monaco',
    pitLane: true,
    damage: true,
    rain: false,
    tyres: true,
    ticks: 1800,
    styles: {
      a: { offset: 0, speed: 60, weave: 3 },
      b: { offset: 1, speed: 70, weave: 9 },
      p: { offset: 0, speed: 20, weave: 0, pit: true },
    },
  },
  {
    name: 'saoPaulo',
    circuit: 'São Paulo',
    pitLane: true,
    damage: true,
    rain: true,
    tyres: true,
    // The weather turning (2.8), each car on other tyres (T.2).
    forecast: [
      { tick: 300, wetness: 0.1 },
      { tick: 1500, wetness: 0.95 },
    ],
    compounds: { a: 'intermediate', b: 'wet' },
    ticks: 2400,
    styles: {
      a: { offset: -1, speed: 75, weave: 2 },
      b: { offset: 1, speed: 80, weave: 7 },
      c: { offset: 0, speed: 85, weave: 12 },
    },
  },
  {
    // A figure of eight: the lap goes under its own bridge, then over it (`Track.crossing`).
    name: 'suzuka',
    circuit: 'Suzuka',
    pitLane: true,
    damage: false,
    rain: false,
    ticks: 8400,
    styles: {
      a: { offset: -1, speed: 62, weave: 1 },
      b: { offset: 1, speed: 50, weave: 2 },
    },
  },
  {
    // Banked corners (`TrackDefinition.banking`), driven low and high.
    name: 'zandvoort',
    circuit: 'Zandvoort',
    pitLane: true,
    damage: false,
    rain: false,
    ticks: 5400,
    styles: {
      a: { offset: -3, speed: 62, weave: 1 },
      b: { offset: 3, speed: 55, weave: 3 },
    },
  },
];

for (const scenario of SCENARIOS) {
  const track = buildTrack(byName(scenario.circuit), { pitLane: scenario.pitLane });
  const ids = Object.keys(scenario.styles);
  const gridIds = ids.filter((id) => !scenario.styles[id]!.pit);
  let state: GameState = createGame(track, gridIds);
  state = {
    ...state,
    cars: state.cars.map((car) => {
      const compound = scenario.compounds?.[car.id];
      return compound ? { ...car, tyres: fitTyres(compound) } : car;
    }),
  };
  const pitId = ids.find((id) => scenario.styles[id]!.pit);
  if (pitId) {
    // The pit car starts in the lane, 80 m before the first box.
    const lane = track.routes.find((r) => r.pit)!;
    const at = lane.pitRules!.boxes[0]! - 80;
    const sample = lane.samples.find((s) => s.distance >= at)!;
    const car = createCar({
      id: pitId,
      position: sample.position,
      heading: headingOf(sample.tangent),
    });
    const cars = [...state.cars, car].sort((a, b) => (a.id < b.id ? -1 : 1));
    const laps = cars.map(
      (c) =>
        state.laps.find((l) => l.carId === c.id) ??
        createLapState(c.id, locateOnTrack(track, c.position).distance),
    );
    state = { ...state, cars, laps };
  }
  const ctx: SimContext = {
    track,
    carParams: CAR_PARAMS,
    surfaceParams: SURFACE_PARAMS,
    collisionParams: COLLISION_PARAMS,
    slipstreamParams: SLIPSTREAM_PARAMS,
    ...(scenario.damage ? { damage: DAMAGE_PARAMS } : {}),
    ...(scenario.pitLane
      ? {
          // The pit car gets the first box (its driver aims there), the others the next ones.
          pit: {
            params: PIT_PARAMS,
            boxes: Object.fromEntries(
              [...ids]
                .sort((x, y) => Number(!scenario.styles[x]!.pit) - Number(!scenario.styles[y]!.pit))
                .map((id, i) => [id, i]),
            ),
          },
        }
      : {}),
    ...(scenario.rain
      ? {
          weather: {
            params: WET_PARAMS,
            puddles: placePuddles(track),
            ...(scenario.forecast && { forecast: scenario.forecast }),
          },
        }
      : {}),
    ...(scenario.tyres ? { tyres: TYRE_PARAMS } : {}),
  };
  const steps: unknown[] = [];
  let pitEvents = 0;
  let impactTicks = 0;
  for (let t = 0; t < scenario.ticks; t++) {
    const inputs: Record<string, InputCommand> = {};
    for (const car of state.cars) {
      const reset = scenario.resets?.some(([tick, id]) => tick === t && id === car.id) ?? false;
      // Stopped in its box: softs (the choice is the driver's, keys 1 / 2).
      const boxed =
        scenario.tyres && car.pitStop && t < car.pitStop.until && car.tyres?.compound !== 'soft';
      inputs[car.id] = {
        ...driver(car, track, scenario.styles[car.id]!, t),
        reset,
        ...(boxed && { compound: 'soft' as const }),
      };
    }
    const next = stepGame(state, inputs as InputMap, ctx);
    const lapEvent = next.laps.some(
      (lap, i) => lap.sector !== state.laps[i]!.sector || lap.laps !== state.laps[i]!.laps,
    );
    // A stop starting, ending (the car repaired) or forgotten (the car out of the lane).
    const pitEvent = next.cars.some(
      (car, i) =>
        (car.pitStop === undefined) !== (state.cars[i]!.pitStop === undefined) ||
        car.pitStop?.until === next.tick,
    );
    const reset = Object.values(inputs).some((i) => i.reset || i.compound !== undefined);
    if (pitEvent) pitEvents++;
    if (next.impacts.length > 0) impactTicks++;
    if (t % 30 === 0 || lapEvent || pitEvent || reset || (next.impacts.length > 0 && t % 4 === 0)) {
      steps.push({ state, inputs, next });
    }
    state = next;
  }
  const out = {
    circuit: scenario.circuit,
    pitLane: scenario.pitLane,
    damage: scenario.damage,
    rain: scenario.rain,
    tyres: scenario.tyres ?? false,
    forecast: scenario.forecast ?? null,
    boxes: ctx.pit?.boxes ?? null,
    steps,
  };
  writeFileSync(join(OUT, `sim-${scenario.name}.json`), JSON.stringify(out));
  const laps = state.laps.map((l) => `${l.carId}:${l.laps}/${l.sector}`).join(' ');
  console.log(
    `${scenario.name}: ${steps.length} steps kept, ${pitEvents} pit events, ${impactTicks} ticks with impacts, laps ${laps}`,
  );
}
console.log(`Fixtures written to ${OUT}`);

// ---- Bots (X.4): plans, one tick of driving in traffic, qualifying laps.

const LEVELS = ['easy', 'medium', 'hard'] as const;

/** Every circuit's plans: racing line and speeds (every `STRIDE`th sample), per level and the pit plan. */
const plans = ['Monza', 'Monaco'].map((name) => {
  const track = buildTrack(byName(name), { pitLane: true });
  const summary = (plan: BotPlan): unknown => ({
    road: plan.road.name,
    count: plan.lateral.length,
    lateral: every(plan.lateral),
    speed: every(plan.speed),
  });
  return {
    name,
    race: Object.fromEntries(
      LEVELS.map((level) => [level, summary(buildBotPlan(track, CAR_PARAMS, BOT_PARAMS[level]))]),
    ),
    pit: summary(buildPitPlan(track, CAR_PARAMS, BOT_PARAMS.medium, 2, PIT_PARAMS)),
  };
});
writeFileSync(join(OUT, 'bot-plans.json'), JSON.stringify(plans));

/**
 * Five bots racing in traffic on São Paulo (one on its pit plan): every 20th tick, each bot's
 * state, plan and memory in, input and memory out.
 */
{
  const track = buildTrack(byName('São Paulo'), { pitLane: true });
  const bots = [
    { id: 'a', level: 'hard', pit: false },
    { id: 'b', level: 'hard', pit: false },
    { id: 'c', level: 'medium', pit: true },
    { id: 'd', level: 'medium', pit: false },
    { id: 'e', level: 'easy', pit: false },
  ] as const;
  const planOf = (bot: (typeof bots)[number]): BotPlan =>
    bot.pit
      ? buildPitPlan(track, CAR_PARAMS, BOT_PARAMS[bot.level], 1, PIT_PARAMS)
      : buildBotPlan(track, CAR_PARAMS, BOT_PARAMS[bot.level]);
  const botPlans = bots.map(planOf);
  const ctx: SimContext = {
    track,
    carParams: CAR_PARAMS,
    carParamsById: Object.fromEntries(
      bots.map((b) => [b.id, botCarParams(CAR_PARAMS, BOT_PARAMS[b.level])]),
    ),
    surfaceParams: SURFACE_PARAMS,
    collisionParams: COLLISION_PARAMS,
    slipstreamParams: SLIPSTREAM_PARAMS,
    pit: { params: PIT_PARAMS, boxes: { c: 1 } },
  };
  let state = createGame(
    track,
    bots.map((b) => b.id),
  );
  const memories: Record<string, BotMemory> = Object.fromEntries(
    bots.map((b) => [b.id, NEW_BOT_MEMORY]),
  );
  const steps: unknown[] = [];
  for (let t = 0; t < 4200; t++) {
    const inputs: Record<string, InputCommand> = {};
    const record: unknown[] = [];
    bots.forEach((bot, i) => {
      const car = findCar(state, bot.id)!;
      const result = botInput(car, botPlans[i]!, memories[bot.id]!, state.cars);
      if (t % 20 === 0) {
        record.push({
          id: bot.id,
          level: bot.level,
          pit: bot.pit,
          memory: memories[bot.id],
          input: result.input,
          next: result.memory,
        });
      }
      memories[bot.id] = result.memory;
      inputs[bot.id] = result.input;
    });
    if (record.length > 0) steps.push({ state, bots: record });
    state = stepGame(state, inputs as InputMap, ctx);
  }
  writeFileSync(join(OUT, 'bot-driving.json'), JSON.stringify({ circuit: 'São Paulo', steps }));
  const stops = state.cars.filter((c) => c.pitStop).length;
  console.log(
    `bot driving: ${steps.length} steps, laps ${state.laps.map((l) => l.laps).join('/')}, in a stop ${stops}`,
  );
}

/** The bots' qualifying laps on Monza. */
{
  const track = buildTrack(byName('Monza'));
  const ctx: SimContext = {
    track,
    carParams: CAR_PARAMS,
    surfaceParams: SURFACE_PARAMS,
    collisionParams: COLLISION_PARAMS,
    slipstreamParams: SLIPSTREAM_PARAMS,
  };
  const laps = Object.fromEntries(LEVELS.map((level) => [level, botLapTicks(ctx, level)]));
  writeFileSync(join(OUT, 'bot-laps.json'), JSON.stringify({ circuit: 'Monza', laps }));
  console.log('bot laps', laps);
}

/** The multiplayer protocol: every message as the web encodes it, and the nickname rules. */
{
  const track = buildTrack(byName('Monza'));
  const ctx: SimContext = {
    track,
    carParams: CAR_PARAMS,
    surfaceParams: SURFACE_PARAMS,
    collisionParams: COLLISION_PARAMS,
    slipstreamParams: SLIPSTREAM_PARAMS,
  };
  const drive: InputCommand = { throttle: 1, brake: 0, reverse: 0, steer: 0.25, reset: false };
  let state = createGame(track, ['p1', 'p2']);
  for (let t = 0; t < 90; t++) state = stepGame(state, { p1: drive, p2: NEUTRAL_INPUT }, ctx);
  const client: ClientMessage[] = [
    { type: 'hello', protocol: PROTOCOL_VERSION, nickname: 'Enea' },
    { type: 'enter', mode: 'grandPrix', track: 'São Paulo' },
    { type: 'input', seq: 4321, input: drive },
    { type: 'input', seq: 4322, input: { ...NEUTRAL_INPUT, compound: 'soft' } },
    { type: 'input', seq: 4323, input: { ...NEUTRAL_INPUT, compound: 'intermediate' } },
    { type: 'input', seq: 4324, input: { ...NEUTRAL_INPUT, compound: 'wet' } },
    { type: 'ping', t: 1234.5 },
    { type: 'gp', action: 'start' },
    { type: 'gp', action: 'weather', weather: 'rain' },
    { type: 'gp', action: 'weather', weather: 'variable' },
    { type: 'gp', action: 'endQualifying' },
    { type: 'gp', action: 'startRace', laps: 12 },
    { type: 'gp', action: 'endRace' },
    { type: 'gp', action: 'playAgain' },
  ];
  const players = [
    { id: 'p1', nickname: 'Enea', livery: 0 },
    { id: 'p2', nickname: 'Zoë', livery: 3 },
  ];
  const server: ServerMessage[] = [
    {
      type: 'welcome',
      playerId: 'p1',
      rooms: [
        { mode: 'practice', track: 'Monza', players: 0, status: 'open' },
        { mode: 'grandPrix', track: 'São Paulo', players: 2, status: 'running' },
      ],
      records: [
        {
          mode: 'grandPrix',
          track: 'Monza',
          records: [{ nickname: 'Zoë', ticks: 4810, setAt: '2026-11-20T18:04:11.000Z' }],
        },
        { mode: 'grandPrix', track: 'Monaco', records: [] },
      ],
    },
    { type: 'rejected', reason: 'taken' },
    { type: 'refused', reason: 'inProgress' },
    { type: 'entered', track: 'Monza', players },
    { type: 'players', players },
    {
      type: 'snapshot',
      state: quantizeState(state),
      acks: { p1: 88 },
      inputs: { p1: drive },
    },
    { type: 'pong', t: 1234.5 },
    {
      type: 'grandPrix',
      phase: 'race',
      manager: 'p1',
      drivers: ['p1', 'p2'],
      qualifying: [
        { id: 'p1', best: 4800, setAt: 9000, laps: 3, done: true },
        { id: 'p2', best: null, setAt: null, laps: 1, done: true },
      ],
      race: [
        {
          id: 'p1',
          name: 'Enea',
          status: 'running',
          laps: 2,
          time: null,
          gap: null,
          lapsBehind: 0,
          best: 4790,
          stops: 1,
          penalty: 0,
        },
        {
          id: 'p2',
          name: 'Zoë',
          status: 'dnf',
          laps: 1,
          time: null,
          gap: null,
          lapsBehind: 1,
          best: null,
          stops: 0,
          penalty: 0,
        },
      ],
      raceLaps: 8,
      hold: { lightsFrom: 12000, until: 12276 },
      boxes: { p1: 0, p2: 1 },
      weather: 'variable',
      forecast: [
        { tick: 14000, wetness: 0 },
        { tick: 16500, wetness: 0.83 },
      ],
      sectorBests: [1500, null, 1620],
    },
    {
      type: 'grandPrix',
      phase: 'lobby',
      manager: null,
      drivers: [],
      qualifying: [],
      race: [],
      raceLaps: null,
      hold: null,
      boxes: {},
      weather: 'rain',
      forecast: [{ tick: 0, wetness: 1 }],
      sectorBests: [null, null, null],
    },
  ];
  const names = [
    'Enea',
    '  Max   Power  ',
    'ab',
    'Zoë_09-x',
    'Ünal',
    'e\u0301lise',
    'a!b',
    'abcdefghijklmnopq',
    'ENEA',
    '名前です',
  ];
  const nicknames = names.map((raw) => ({ raw, check: checkNickname(raw), key: nicknameKey(raw) }));
  writeFileSync(
    join(OUT, 'protocol.json'),
    JSON.stringify({
      version: PROTOCOL_VERSION,
      client: client.map(encodeMessage),
      server: server.map(encodeMessage),
      nicknames,
    }),
  );
  console.log(
    `protocol: ${client.length} client, ${server.length} server messages, ${nicknames.length} nicknames`,
  );
}

/**
 * The safety car (R.3): its plans and the delta's speeds on Monza (every `STRIDE`th sample); its car
 * driven out on the track then into the pit lane among two bots (every 20th tick: the state, the
 * period and its input); the delta after one step from each of those states.
 */
{
  const track = buildTrack(byName('Monza'), { pitLane: true });
  const plans = safetyCarPlans(track);
  const summary = (plan: BotPlan): unknown => ({
    count: plan.speed.length,
    speed: every(plan.speed),
  });
  const ctx = onlineSimContext(track, { damage: true, pitBoxes: { a: 0, b: 1 } });
  const botPlan = buildBotPlan(track, CAR_PARAMS, BOT_PARAMS.medium);
  let state = createGame(track, ['a', 'b']);
  state = placeCarAt(state, track, SAFETY_CAR_ID, 400, 25);
  const memories: Record<string, BotMemory> = { a: NEW_BOT_MEMORY, b: NEW_BOT_MEMORY };
  const steps: unknown[] = [];
  for (let t = 0; t < 3000; t++) {
    // Waiting for the first 300 ticks, out until 2000, then going in.
    const sc: SafetyCarInfo = {
      phase: t < 300 ? 'deployed' : t < 2000 ? 'out' : 'in',
      since: 0,
      inThisLap: t >= 1000,
      released: [],
    };
    const bots: Record<string, InputCommand> = {};
    for (const id of ['a', 'b']) {
      const result = botInput(findCar(state, id)!, botPlan, memories[id]!, state.cars);
      memories[id] = result.memory;
      bots[id] = result.input;
    }
    const inputs = withSafetyCar(bots, state, sc, track);
    const next = stepGame(state, inputs, ctx);
    if (t % 20 === 0) {
      const delta = new SafetyCarDelta();
      delta.update(state, sc, track, plans);
      delta.update(next, sc, track, plans);
      steps.push({
        state,
        next,
        sc,
        input: inputs[SAFETY_CAR_ID],
        delta: { a: delta.get('a'), b: delta.get('b') },
      });
    }
    state = next;
  }
  // Released from the pit exit, where it waits (every 10th tick of 15 s): out of the lane on the
  // lane's own road, never back into it (the circuits where it once turned round or stuck).
  const exits = ['Singapore', 'Las Vegas', 'São Paulo'].map((circuit) => {
    const road = buildTrack(byName(circuit), { pitLane: true });
    const exit = pitExitSpot(road)!;
    const roadCtx = onlineSimContext(road, { damage: true, pitBoxes: {} });
    const sc: SafetyCarInfo = { phase: 'out', since: 0, inThisLap: false, released: [] };
    let at = placeCarAtPose(
      createGame(road, []),
      road,
      SAFETY_CAR_ID,
      exit.position,
      exit.direction,
      0,
    );
    const recorded: unknown[] = [];
    for (let t = 0; t < 900; t++) {
      const inputs = withSafetyCar({}, at, sc, road);
      if (t % 10 === 0) recorded.push({ state: at, sc, input: inputs[SAFETY_CAR_ID] });
      at = stepGame(at, inputs, roadCtx);
    }
    return { circuit, steps: recorded };
  });
  // The delta's grace (owner, 2026-11-25): a car too fast for 8 s (beating its delta), then still
  // for 4 s (back above it), counted every 10th tick as a player's HUD skips ticks.
  const waiting: SafetyCarInfo = { phase: 'deployed', since: 0, inThisLap: false, released: [] };
  const graceDelta = new SafetyCarDelta();
  const grace: unknown[] = [];
  let progress = 1000;
  for (let t = 10; t <= 12 * TICK_RATE; t += 10) {
    for (let i = 0; i < 10 && t <= 8 * TICK_RATE; i++) {
      const sample = Math.round((progress / track.length) * track.samples.length);
      progress +=
        plans.delta[sample % plans.delta.length]! / SAFETY_CAR_PARAMS.deltaPace / TICK_RATE;
    }
    const at = { ...placeCarAt(createGame(track, []), track, 'a', progress, 0), tick: t };
    graceDelta.update(at, waiting, track, plans, t === 10 ? 1 : 10);
    grace.push({
      state: at,
      delta: graceDelta.get('a'),
      graceLeft: graceDelta.graceLeft('a', t),
    });
  }
  writeFileSync(
    join(OUT, 'safety-car.json'),
    JSON.stringify({
      circuit: 'Monza',
      plans: {
        race: summary(plans.race),
        pit: summary(plans.pit!),
        delta: { count: plans.delta.length, speed: every(plans.delta) },
      },
      steps,
      exits,
      grace,
    }),
  );
  console.log(
    `safety car: ${steps.length} steps, its car ${findCar(state, SAFETY_CAR_ID) ? 'on track' : 'gone'}; ` +
      `${exits.length} pit exits`,
  );
}

/**
 * Debris and yellow flags (R.2) on Monza: wall hits of every strength by two cars (and a car not in
 * the GP) over 20 s, the flags after each tick that had one, and every flag's debris.
 */
{
  const track = buildTrack(byName('Monza'), { pitLane: true });
  const hits = [
    { tick: 100, carId: 'a', strength: 30, sample: 600 },
    { tick: 105, carId: 'a', strength: 35, sample: 605 },
    { tick: 140, carId: 'b', strength: 21.9, sample: 1500 },
    { tick: 150, carId: 'b', strength: 22, sample: 1500 },
    { tick: 160, carId: 'x', strength: 40, sample: 900 },
    { tick: 400, carId: 'a', strength: 60, sample: 2500 },
    { tick: 1000, carId: 'b', strength: 25, sample: 200 },
  ];
  const steps: unknown[] = [];
  let flags: readonly YellowFlag[] = [];
  for (let tick = 0; tick <= 1300; tick++) {
    const impacts = hits
      .filter((h) => h.tick === tick)
      .map((h) => {
        const s = track.samples[h.sample]!;
        const point = {
          x: s.position.x + s.normal.x * (s.halfWidth + 2),
          z: s.position.z + s.normal.z * (s.halfWidth + 2),
        };
        return {
          carId: h.carId,
          other: 'wall',
          point,
          normal: { x: 0, z: 1 },
          strength: h.strength,
        };
      });
    const state: GameState = { tick, cars: [], impacts, laps: [] };
    const next = stepYellowFlags(flags, state, track, ['a', 'b']);
    if (next !== flags || impacts.length > 0) steps.push({ state, before: flags, after: next });
    flags = next;
  }
  const all = new Map<string, YellowFlag>();
  for (const step of steps as { after: YellowFlag[] }[])
    for (const f of step.after) all.set(`${f.carId}@${f.since}`, f);
  const debris = [...all.values()].map((flag) => ({ flag, pieces: debrisLayout(track, flag) }));
  writeFileSync(join(OUT, 'flags.json'), JSON.stringify({ circuit: 'Monza', steps, debris }));
  console.log(`flags: ${steps.length} steps, ${debris.length} crashes`);
}

/**
 * The own car's sound (A.2): the cues of two cars lapping Monza (a weaving one off the track and on
 * the kerbs, a faster one running into it), then the samples the synthesizer makes of a run of cues.
 */
{
  const track = buildTrack(byName('Monza'));
  const ctx: SimContext = {
    track,
    carParams: CAR_PARAMS,
    surfaceParams: SURFACE_PARAMS,
    collisionParams: COLLISION_PARAMS,
    slipstreamParams: SLIPSTREAM_PARAMS,
  };
  const styles: Record<string, Style> = {
    a: { offset: 0, speed: 92, weave: 13 },
    b: { offset: 0, speed: 95, weave: 2 },
  };
  let state = createGame(track, ['a', 'b']);
  const memories: Record<string, CueMemory> = { a: NEW_CUE_MEMORY, b: NEW_CUE_MEMORY };
  const cueSteps: unknown[] = [];
  const seen = { squeal: 0, scrub: 0, grass: 0, gravel: 0, kerb: 0, impacts: 0, shifts: 0 };
  for (let t = 0; t < 3600; t++) {
    const inputs: Record<string, InputCommand> = {};
    for (const car of state.cars) inputs[car.id] = driver(car, track, styles[car.id]!, t);
    state = stepGame(state, inputs as InputMap, ctx);
    for (const id of ['a', 'b']) {
      const before = memories[id]!;
      const { cues, memory } = soundCues(state, id, inputs[id]!, before, AUDIO_PARAMS);
      memories[id] = memory;
      const event = cues.impacts.length > 0 || memory.gear !== before.gear;
      const sounds = cues.squeal > 0 || cues.scrub > 0 || cues.grass + cues.gravel + cues.kerb > 0;
      if (t % 40 === 0 || event || (sounds && t % 7 === 0)) {
        cueSteps.push({ state, id, input: inputs[id], memory: before, cues, next: memory });
        if (cues.squeal > 0) seen.squeal++;
        if (cues.scrub > 0) seen.scrub++;
        if (cues.grass > 0) seen.grass++;
        if (cues.gravel > 0) seen.gravel++;
        if (cues.kerb > 0) seen.kerb++;
        seen.impacts += cues.impacts.length;
        if (memory.gear !== before.gear) seen.shifts++;
      }
    }
  }
  // A car gone (spectating): silence, the memory forgotten.
  cueSteps.push({
    state,
    id: 'gone',
    input: NEUTRAL_INPUT,
    memory: memories.a,
    cues: SILENT_CUES,
    next: NEW_CUE_MEMORY,
  });

  // The synthesizer: each scene's cues set once per tick (800 samples at 48 kHz), rendered in the
  // platforms' 128-sample blocks; every 4th sample kept.
  const scene = (ticks: number, cues: Partial<SoundCues>, volume = 1) => ({ ticks, volume, cues });
  const quiet: SoundCues = { ...SILENT_CUES, running: true, rpm: 4000 };
  const scenes = [
    scene(4, quiet),
    scene(8, { ...quiet, rpm: 11_500, load: 1 }),
    scene(6, { ...quiet, rpm: 9_000, load: 0 }),
    scene(5, { ...quiet, rpm: 8_000, squeal: 1, scrub: 0.4, speed: 60 }),
    scene(4, { ...quiet, rpm: 10_000, load: 1, scrub: 1, kerb: 0.8, speed: 55 }),
    scene(4, { ...quiet, rpm: 7_000, load: 0.5, grass: 0.6, gravel: 0.4, speed: 35 }),
    scene(1, {
      ...quiet,
      impacts: [
        { level: 0.9, wall: true },
        { level: 0.4, wall: false },
      ],
    }),
    scene(5, quiet),
    scene(4, SILENT_CUES, 0),
  ];
  const synth = new CarSynth(48_000);
  const block = new Float32Array(128);
  const samples: number[] = [];
  let left = 0;
  let index = 0;
  for (const { ticks, volume, cues } of scenes) {
    synth.setVolume(volume);
    for (let t = 0; t < ticks; t++) {
      synth.set({ ...SILENT_CUES, ...cues, impacts: t === 0 ? (cues.impacts ?? []) : [] });
      for (left += 800; left >= 128; left -= 128) {
        synth.render(block);
        for (const x of block) if (index++ % 4 === 0) samples.push(x);
      }
    }
  }
  writeFileSync(
    join(OUT, 'audio.json'),
    JSON.stringify({ circuit: 'Monza', cues: cueSteps, sampleRate: 48_000, scenes, samples }),
  );
  console.log(`audio: ${cueSteps.length} cue steps`, seen, `${samples.length} samples`);
}
