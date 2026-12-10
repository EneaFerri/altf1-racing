import { describe, expect, it } from 'vitest';
import { engineRpm, gearFor } from './engine';
import { AUDIO_PARAMS } from './params';

const box = AUDIO_PARAMS.gearbox;

describe('gearFor', () => {
  it('climbs through the gears as the car speeds up, and back down as it slows', () => {
    let gear = 1;
    const up: number[] = [];
    for (let speed = 0; speed <= 95; speed += 1) up.push((gear = gearFor(speed, gear, box)));
    expect(up[0]).toBe(1);
    expect(up.at(-1)).toBe(8);
    expect(up.every((g, i) => i === 0 || g >= up[i - 1]!)).toBe(true);
    for (let speed = 95; speed >= 0; speed -= 1) gear = gearFor(speed, gear, box);
    expect(gear).toBe(1);
  });

  it('never hunts between two gears at a steady speed', () => {
    const speed = box.gearTopSpeeds[2]! * box.upshiftAt + 0.1;
    const gear = gearFor(speed, 3, box);
    expect(gearFor(speed - 0.5, gear, box)).toBe(gear);
  });
});

describe('engineRpm', () => {
  it('idles at rest and revs up with the throttle on the clutch', () => {
    expect(engineRpm(0, 1, 0, box)).toBe(box.idleRpm);
    expect(engineRpm(0, 1, 1, box)).toBe(box.launchRpm);
  });

  it('drops after an upshift and peaks at the top of each gear', () => {
    const speed = box.gearTopSpeeds[0]!;
    expect(engineRpm(speed, 1, 1, box)).toBe(box.maxRpm);
    expect(engineRpm(speed, 2, 1, box)).toBeLessThan(box.maxRpm * 0.8);
  });
});
