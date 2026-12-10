import {
  cross,
  dot,
  findCar,
  forward,
  length,
  type CarId,
  type GameState,
  type InputCommand,
} from '@altf1/shared';
import { engineRpm, gearFor } from './engine';
import type { AudioParams } from './params';

/** One crash of the own car, as loud as it was hard. */
export interface ImpactCue {
  /** 0..1. */
  readonly level: number;
  /** A wall (steel and concrete ring a little), else another car. */
  readonly wall: boolean;
}

/**
 * What the own car sounds like after one tick: the synthesizer's input (`CarSynth.set`). Plain
 * data, worked out from the simulation's state and the player's own input only.
 */
export interface SoundCues {
  /** False with no own car on the track (spectating, the results): everything falls silent. */
  readonly running: boolean;
  readonly rpm: number;
  /** The throttle the engine works against (0..1); 0 while a shift cuts the power. */
  readonly load: number;
  /** The tyres squealing (0..1): a hard stop from a very high speed. */
  readonly squeal: number;
  /** The tyres scrubbing through a fast corner (0..1): a light scrape. */
  readonly scrub: number;
  /** Wheels off the asphalt, times the speed (0..1 each). */
  readonly grass: number;
  readonly gravel: number;
  /** Wheels on a kerb, times the speed (0..1). */
  readonly kerb: number;
  /** m/s: the kerb's bumps come faster with it. */
  readonly speed: number;
  /** The crashes of this tick. */
  readonly impacts: readonly ImpactCue[];
}

/** What the cues remember from one tick to the next. */
export interface CueMemory {
  readonly gear: number;
  /** Ticks of power still cut by the last shift. */
  readonly cut: number;
}

export const NEW_CUE_MEMORY: CueMemory = { gear: 1, cut: 0 };

export const SILENT_CUES: SoundCues = {
  running: false,
  rpm: 0,
  load: 0,
  squeal: 0,
  scrub: 0,
  grass: 0,
  gravel: 0,
  kerb: 0,
  speed: 0,
  impacts: [],
};

/**
 * The cues of car `id` in `state` (the tick just simulated), driven with `input`. Pure: one call
 * per tick, the memory handed back to the next one.
 */
export function soundCues(
  state: GameState,
  id: CarId,
  input: InputCommand,
  memory: CueMemory,
  params: AudioParams,
): { readonly cues: SoundCues; readonly memory: CueMemory } {
  const car = findCar(state, id);
  if (!car) return { cues: SILENT_CUES, memory: NEW_CUE_MEMORY };
  const c = params.cues;
  const speed = length(car.velocity);

  const gear = gearFor(speed, memory.gear, params.gearbox);
  const cut = gear !== memory.gear ? params.gearbox.shiftCutTicks : Math.max(memory.cut - 1, 0);
  const throttle = Math.max(input.throttle, input.reverse);
  const rpm = engineRpm(speed, gear, throttle, params.gearbox);

  const wheels = car.wheelSurfaces;
  const share = (match: (s: string) => boolean): number =>
    wheels.filter(match).length / Math.max(wheels.length, 1);
  const pace = clamp01(speed / c.rumbleFullSpeed);
  const onRoad = share((s) => s === 'asphalt' || s === 'kerb' || s === 'highKerb');

  const rolling = dot(car.velocity, forward(car.heading)) > 0 ? 1 : 0;
  const brake =
    ramp(car.brakePressure, c.brakeSquealFrom, c.brakeSquealFull) *
    ramp(speed, c.brakeSquealSpeed, c.brakeSquealSpeedFull) *
    rolling;
  const sideways = Math.abs(cross(forward(car.heading), car.velocity));
  const scrub =
    ramp(sideways, c.scrubFrom, c.scrubFull) * ramp(speed, c.scrubSpeed, c.scrubSpeedFull);

  const impacts = state.impacts
    .filter((hit) => hit.carId === id && hit.strength >= c.impactFrom)
    .map((hit) => ({ level: clamp01(hit.strength / c.impactFull), wall: hit.other === 'wall' }));

  return {
    cues: {
      running: true,
      rpm,
      load: cut > 0 ? 0 : throttle,
      squeal: brake * onRoad,
      scrub: scrub * onRoad,
      grass: share((s) => s === 'grass') * pace,
      gravel: share((s) => s === 'gravel') * pace,
      kerb: share((s) => s === 'kerb' || s === 'highKerb') * pace,
      speed,
      impacts,
    },
    memory: { gear, cut },
  };
}

function clamp01(x: number): number {
  return Math.min(Math.max(x, 0), 1);
}

/** 0 at `from`, 1 at `to`, straight between. */
function ramp(x: number, from: number, to: number): number {
  return clamp01((x - from) / (to - from));
}
