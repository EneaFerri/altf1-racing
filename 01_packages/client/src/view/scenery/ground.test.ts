import { describe, expect, it } from 'vitest';
import { buildTrack, CITTA_STUDI, MONACO, runoffAt, SAO_PAULO, TEST_TRACK } from '@altf1/shared';
import { CITTA_STUDI_LAND } from '../themes/cittaStudiLand';
import { CITTA_STUDI_DIP } from '../themes/cittaStudiLayout';
import { SAO_PAULO_THEME } from '../themes/saoPaulo';
import {
  elevatedGround,
  gridHeightAt,
  GROUND_DROP,
  groundGrid,
  LAKE_DEPTH,
  lakeLevel,
  landGroundHeight,
  overSunken,
  settleUnderRoad,
  SHORE_BAND,
  trackGroundHeight,
  withLakes,
  withSunken,
  type GroundGrid,
} from './ground';
import { clearance, trackBounds } from './placement';

describe('trackGroundHeight', () => {
  it('is 0 everywhere around a flat track', () => {
    const height = trackGroundHeight(buildTrack(TEST_TRACK));
    expect(height({ x: 0, z: 0 })).toBe(0);
    expect(height({ x: 500, z: -300 })).toBe(0);
  });

  const track = buildTrack(MONACO);
  const height = trackGroundHeight(track);

  it('lies just under the road and its run-off on an elevated track', () => {
    for (const s of track.samples.filter((_, i) => i % 50 === 0)) {
      expect(height(s.position)).toBeCloseTo(s.height - GROUND_DROP, 5);
    }
  });

  it('meets the road by the walls and has no steps beyond them', () => {
    const bounds = trackBounds(track, 200);
    let checked = 0;
    for (let x = bounds.minX; x < bounds.maxX; x += 37) {
      for (let z = bounds.minZ; z < bounds.maxZ; z += 37) {
        const p = { x, z };
        if (clearance(track, p) <= 1) continue;
        const h = height(p);
        // Next to the wall: about the road's height there (between two stretches, between theirs).
        if (clearance(track, p) < 4) {
          const roads = track.samples
            .filter((s) => Math.hypot(s.position.x - x, s.position.z - z) < 50)
            .map((s) => s.height);
          expect(h + GROUND_DROP).toBeGreaterThan(Math.min(...roads) - 2);
          expect(h + GROUND_DROP).toBeLessThan(Math.max(...roads) + 2);
        }
        // Continuous, never a step: one metre further it moves less than a metre (Monaco is
        // steep: up to ~38° between the Casino and the stretches below it).
        expect(Math.abs(height({ x: x + 1, z }) - h)).toBeLessThan(1);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
  });
});

describe('settleUnderRoad', () => {
  it('leaves no ground above the road or its run-off (after the Grand Hotel hairpin it rose 4.5 m)', () => {
    const track = buildTrack(MONACO);
    const grid = groundGrid(trackBounds(track, 400), 8, trackGroundHeight(track));
    expect(settleUnderRoad(grid, track)).toBeGreaterThan(0);
    for (const [i, s] of track.samples.entries()) {
      const [left, right] = (['left', 'right'] as const).map((side) => runoffAt(track, side, i));
      for (let o = -s.halfWidth - left!; o <= s.halfWidth + right!; o += 0.7) {
        const h = gridHeightAt(grid, s.position.x + s.normal.x * o, s.position.z + s.normal.z * o)!;
        expect(h).toBeLessThan(s.height);
      }
    }
  });
});

describe('settleUnderRoad under the routes', () => {
  it("leaves no ground above São Paulo's pit lane (its land rose up to 4 m through it)", () => {
    const track = buildTrack(SAO_PAULO, { pitLane: true });
    const height = SAO_PAULO_THEME.groundHeight!(track);
    const lane = track.routes.find((road) => road.pit)!;
    const above = (grid: GroundGrid): number =>
      lane.samples
        .filter((s) => s.distance >= lane.branch!.from && s.distance <= lane.branch!.to)
        .flatMap((s) => [-1, -0.5, 0, 0.5, 1].map((o) => ({ s, o: o * s.halfWidth })))
        .filter(({ s, o }) => {
          const h = gridHeightAt(
            grid,
            s.position.x + s.normal.x * o,
            s.position.z + s.normal.z * o,
          );
          return h !== null && h >= s.height;
        }).length;
    expect(above(elevatedGround(track, height))).toBeGreaterThan(0);
    expect(above(elevatedGround(track, height, true))).toBe(0);
  });
});

describe('lakes on the land', () => {
  // A square lake on a slope rising 0.1 m per metre towards +x: its shore from 700 to 710 m.
  const dry = (p: { x: number; z: number }): number => 700 + p.x * 0.1;
  const lake = [
    { x: 0, z: 0 },
    { x: 100, z: 0 },
    { x: 100, z: 100 },
    { x: 0, z: 100 },
  ];
  const level = lakeLevel(dry, lake);
  const ground = withLakes(dry, [lake]);

  it('puts the water at the median of its shore, not at its lowest point', () => {
    expect(level).toBeGreaterThan(703);
    expect(level).toBeLessThan(707);
  });

  it('lays the bed under the water inside the lake', () => {
    for (const p of [
      { x: 10, z: 50 },
      { x: 90, z: 10 },
    ]) {
      expect(ground(p)).toBeCloseTo(level - LAKE_DEPTH, 5);
    }
  });

  it('eases the bank to the water level, and leaves the land alone past the band', () => {
    // At the shore, the water's level on either side (never above it, nor a pit under the bank).
    expect(ground({ x: -0.01, z: 50 })).toBeCloseTo(level, 1);
    expect(ground({ x: 100.01, z: 50 })).toBeCloseTo(level, 1);
    // Continuous outwards, then the land itself.
    for (let d = 0; d < SHORE_BAND + 10; d += 1) {
      const step = ground({ x: 100 + d + 1, z: 50 }) - ground({ x: 100 + d, z: 50 });
      expect(Math.abs(step)).toBeLessThan(1);
    }
    expect(ground({ x: 100 + SHORE_BAND + 5, z: 50 })).toBe(
      dry({ x: 100 + SHORE_BAND + 5, z: 50 }),
    );
  });
});

describe('withSunken', () => {
  // Città Studi: the ramp, the tunnel under Via Bonardi, the Trifoglio's court.
  const track = buildTrack(CITTA_STUDI);
  const { from, to } = CITTA_STUDI_DIP;
  const land = landGroundHeight(CITTA_STUDI_LAND, []);
  const streets = land(overSunken(track, CITTA_STUDI_DIP));
  const ground = withSunken(land, CITTA_STUDI_DIP)(track);
  const road = track.samples
    .filter((s) => s.distance >= from * track.length && s.distance <= to * track.length)
    .map((s) => s.height);

  it('levels the lap over its sunken stretch, and nothing else of it', () => {
    const over = overSunken(track, CITTA_STUDI_DIP).samples;
    const changed = over.filter((s, i) => s.height !== track.samples[i]!.height);
    expect(changed.every((s) => s.distance / track.length >= from)).toBe(true);
    expect(changed.every((s) => s.distance / track.length <= to)).toBe(true);
    expect(Math.max(...over.map((s, i) => s.height - track.samples[i]!.height))).toBeGreaterThan(4);
  });

  it('keeps the streets at their level over the tunnel, the courts at the road’s', () => {
    const bonardi = { x: -250, z: -263 };
    expect(ground(bonardi)).toBe(streets(bonardi));
    expect(ground(bonardi) - Math.min(...road)).toBeGreaterThan(4);
    expect(Math.abs(ground({ x: -262, z: -326 }) - Math.min(...road))).toBeLessThan(0.6);
  });
});
