import { createCar, NEUTRAL_INPUT, vec2, type CarState, type GameState } from '@altf1/shared';
import { describe, expect, it } from 'vitest';
import { NEW_CUE_MEMORY, SILENT_CUES, soundCues } from './cues';
import { AUDIO_PARAMS } from './params';

/** A state with one car, heading 0 (forward is −Z), changed by `car`. */
function stateWith(car: Partial<CarState>, impacts: GameState['impacts'] = []): GameState {
  return { tick: 1, cars: [{ ...createCar({ id: 'me' }), ...car }], impacts, laps: [] };
}

const cues = (state: GameState, input = NEUTRAL_INPUT) =>
  soundCues(state, 'me', input, NEW_CUE_MEMORY, AUDIO_PARAMS).cues;

describe('soundCues', () => {
  it('is silent with no own car on the track', () => {
    expect(cues(stateWith({ id: 'other' }))).toEqual(SILENT_CUES);
  });

  it('revs the engine with the throttle and the speed', () => {
    const fast = cues(stateWith({ velocity: vec2(0, -60) }), { ...NEUTRAL_INPUT, throttle: 1 });
    const slow = cues(stateWith({ velocity: vec2(0, -10) }), { ...NEUTRAL_INPUT, throttle: 1 });
    expect(slow.load).toBe(1);
    expect(slow.rpm).toBeGreaterThan(AUDIO_PARAMS.gearbox.idleRpm);
    expect(fast.rpm).toBeGreaterThan(AUDIO_PARAMS.gearbox.idleRpm);
    expect(cues(stateWith({}), { ...NEUTRAL_INPUT, throttle: 1 }).load).toBe(1);
  });

  it('cuts the power for a few ticks at a shift', () => {
    const input = { ...NEUTRAL_INPUT, throttle: 1 };
    const state = stateWith({ velocity: vec2(0, -40) });
    const shifted = soundCues(state, 'me', input, NEW_CUE_MEMORY, AUDIO_PARAMS);
    expect(shifted.memory.gear).toBeGreaterThan(1);
    expect(shifted.cues.load).toBe(0);
    let memory = shifted.memory;
    for (let i = 0; i < AUDIO_PARAMS.gearbox.shiftCutTicks; i++) {
      memory = soundCues(state, 'me', input, memory, AUDIO_PARAMS).memory;
    }
    expect(soundCues(state, 'me', input, memory, AUDIO_PARAMS).cues.load).toBe(1);
  });

  it('squeals only braking hard from a high speed', () => {
    expect(cues(stateWith({ velocity: vec2(0, -80), brakePressure: 1 })).squeal).toBe(1);
    expect(cues(stateWith({ velocity: vec2(0, -80), brakePressure: 0.5 })).squeal).toBe(0);
    expect(cues(stateWith({ velocity: vec2(0, -40), brakePressure: 1 })).squeal).toBe(0);
  });

  it('scrubs lightly through a fast corner, never a slow one, and never squeals there', () => {
    const fast = cues(stateWith({ velocity: vec2(12, -75) }));
    expect(fast.scrub).toBe(1);
    expect(fast.squeal).toBe(0);
    expect(cues(stateWith({ velocity: vec2(12, -35) })).scrub).toBe(0);
    expect(cues(stateWith({ velocity: vec2(1, -75) })).scrub).toBe(0);
  });

  it('rumbles off the track, by how many wheels and how fast', () => {
    const gravel = cues(
      stateWith({
        velocity: vec2(0, -30),
        wheelSurfaces: ['gravel', 'gravel', 'asphalt', 'asphalt'],
      }),
    );
    expect(gravel.gravel).toBeCloseTo(0.5);
    expect(gravel.grass).toBe(0);
    const kerb = cues(
      stateWith({ velocity: vec2(0, -15), wheelSurfaces: ['kerb', 'asphalt', 'kerb', 'asphalt'] }),
    );
    expect(kerb.kerb).toBeCloseTo(0.25);
  });

  it("sounds the own car's crashes, as hard as they were", () => {
    const hit = (carId: string, strength: number) => ({
      carId,
      other: 'wall' as const,
      point: vec2(0, 0),
      normal: vec2(1, 0),
      strength,
    });
    const crash = cues(stateWith({}, [hit('me', 50), hit('me', 0.2), hit('other', 30)]));
    expect(crash.impacts).toEqual([{ level: 1, wall: true }]);
  });
});
