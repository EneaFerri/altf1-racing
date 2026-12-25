import { describe, expect, it } from 'vitest';
import { sign } from '../scenery/props/solids';
import { signSpots, type Sign } from './signs';

const board = (text: string): Sign =>
  sign(text, [0, 3, 0], [5, 0.5], ['#ffffff', '#000000']) as Sign;

describe('signSpots', () => {
  it('draws the same board once', () => {
    const { spots, drawn } = signSpots([board('Coin'), board('Astrua 1860'), board('Coin')]);
    expect(drawn.map((s) => s.text)).toEqual(['Coin', 'Astrua 1860']);
    expect(spots[2]).toEqual(spots[0]);
    expect(spots[1]).not.toEqual(spots[0]);
  });

  it('gives every other board a place of its own, on as many sheets as they need', () => {
    const { spots } = signSpots(Array.from({ length: 400 }, (_, k) => board(`Shop ${k}`)));
    const places = new Set(spots.map((s) => `${s.sheet} ${s.u0.toFixed(4)} ${s.v0.toFixed(4)}`));
    expect(places.size).toBe(400);
    expect(Math.max(...spots.map((s) => s.sheet))).toBe(2);
    for (const s of spots) {
      expect(Math.min(s.u0, s.v0)).toBeGreaterThanOrEqual(0);
      expect(Math.max(s.u1, s.v1)).toBeLessThanOrEqual(1);
      expect(s.u1).toBeGreaterThan(s.u0);
      expect(s.v1).toBeGreaterThan(s.v0);
    }
  });
});
