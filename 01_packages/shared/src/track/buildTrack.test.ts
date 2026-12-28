import { describe, expect, it } from 'vitest';
import { add, distance, dot, normalize, scale, sub } from '../math/vec2';
import { TRACK_RULES } from '../config/track';
import { buildTrack } from './buildTrack';
import { GP_TRACKS, TEST_TRACK } from './layouts';
import {
  bankSlope,
  laneBesideTrack,
  laneSurfaceHeight,
  levelAt,
  locateOnLoop,
  locateOnTrack,
  roadOf,
  roadOn,
  runoffAt,
  runoffBandSpan,
  surfaceAt,
  surfaceHeight,
} from './query';
import type { Track, WallSegment } from './types';
import type { Vec2 } from '../math/vec2';

/** Kerb sides on a sample that has high kerbs. */
function highKerbs(track: Track) {
  return track.samples.flatMap((s, i) =>
    (['left', 'right'] as const)
      .filter((side) => track.sides[side].kerb[i] === 'high')
      .map((side) => ({ s, side })),
  );
}

describe.each(
  [TEST_TRACK, ...GP_TRACKS].map((definition) => [definition.name, definition] as const),
)('buildTrack: every track (%s)', (_name, definition) => {
  const track = buildTrack(definition);
  const n = track.samples.length;

  it('is a closed loop', () => {
    expect(distance(track.samples[n - 1]!.position, track.samples[0]!.position)).toBeLessThan(2.5);
  });

  it('is never narrower than its minimum width, and the width varies', () => {
    const widths = track.samples.map((s) => s.halfWidth * 2);
    const minWidth = definition.minWidth ?? TRACK_RULES.minWidth;
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(minWidth - 1e-9);
    expect(Math.max(...widths)).toBeGreaterThan(Math.min(...widths) + 0.9);
  });

  it('has walls that never fold back on themselves', () => {
    for (const wall of track.walls) {
      const direction = normalize(sub(wall.b, wall.a));
      const road = roadOf(track, wall.route);
      expect(dot(direction, road.samples[wall.sample]!.tangent)).toBeGreaterThan(0);
    }
  });

  it('builds every route as a closed loop, at least as wide as its rules allow', () => {
    for (const route of track.routes) {
      const m = route.samples.length;
      expect(distance(route.samples[m - 1]!.position, route.samples[0]!.position)).toBeLessThan(
        2.5,
      );
      const narrowest = Math.min(...route.samples.map((s) => s.halfWidth * 2));
      expect(narrowest).toBeGreaterThanOrEqual(TRACK_RULES.minShortcutWidth - 1e-9);
    }
  });

  it('keeps distant parts of the circuit far enough apart that their run-offs never overlap', () => {
    for (let i = 0; i < n; i += 2) {
      for (let j = i + 1; j < n; j += 2) {
        const a = track.samples[i]!;
        const b = track.samples[j]!;
        const along = Math.abs(a.distance - b.distance);
        if (Math.min(along, track.length - along) < 120) continue;
        // Suzuka's two roads cross, one on a bridge (crossing.test.ts).
        if (track.crossing && nearCrossing(track, a.position) && nearCrossing(track, b.position)) {
          continue;
        }
        const clearance = a.halfWidth + b.halfWidth + 2 * track.runoffWidth;
        expect(distance(a.position, b.position)).toBeGreaterThan(clearance);
      }
    }
  });

  it('puts kerbs in corners, and on the main straight only where they are everywhere or real', () => {
    const straight = Math.round((60 * n) / track.length);
    const count = definition.points.length;
    for (const side of ['left', 'right'] as const) {
      // Silverstone's run on over the line, from Club's exit.
      const real = definition.kerbStretches?.[side].some(({ fromPoint, toPoint }) => {
        const [point, end] = [
          (straight / n) * count,
          toPoint < fromPoint ? toPoint + count : toPoint,
        ];
        return [point, point + count].some((p) => p >= fromPoint && p <= end);
      });
      const expected = definition.kerbs === 'everywhere' || real ? 'low' : 'none';
      expect(track.sides[side].kerb[straight]).toBe(expected);
    }

    if (definition.kerbStretches) {
      // The real kerbs only: about as long as they are, not on both sides of every corner.
      for (const side of ['left', 'right'] as const) {
        const real = definition.kerbStretches[side].reduce((sum, r) => {
          return sum + ((r.toPoint - r.fromPoint + count) % count) / count;
        }, 0);
        const built = track.sides[side].kerb.filter((k) => k !== 'none').length / n;
        expect(Math.abs(built - real)).toBeLessThan(0.02);
      }
      return;
    }
    const tightest = track.samples.reduce(
      (best, s, i) => (Math.abs(s.curvature) > Math.abs(track.samples[best]!.curvature) ? i : best),
      0,
    );
    expect(track.sides.left.kerb[tightest]).not.toBe('none');
    expect(track.sides.right.kerb[tightest]).not.toBe('none');
  });

  it('puts high kerbs only on the inside of corners', () => {
    for (const { s, side } of highKerbs(track)) {
      expect(side).toBe(s.curvature > 0 ? 'right' : 'left');
    }
  });

  // Real circuits (they declare their own minimum width): only normal kerbs, wider (owner's rule).
  it.runIf(definition.minWidth !== undefined)('has only normal, wide kerbs (real circuit)', () => {
    expect(highKerbs(track)).toHaveLength(0);
    // Jeddah's are the real ones, as wide as they are.
    if (definition.kerbStretches) return;
    expect(track.kerbInset + track.kerbOutset).toBeGreaterThan(
      TRACK_RULES.kerbInset + TRACK_RULES.kerbOutset,
    );
  });
});

describe('buildTrack (test track)', () => {
  const track = buildTrack(TEST_TRACK);

  it('is about 2 km long', () => {
    expect(track.length).toBeGreaterThan(1800);
    expect(track.length).toBeLessThan(2200);
  });

  it('rejects a definition narrower than the minimum width', () => {
    const narrow = { ...TEST_TRACK, points: TEST_TRACK.points.map((p) => ({ ...p, width: 12 })) };
    expect(() => buildTrack(narrow)).toThrow(/minimum/);
    // A real circuit declares its own minimum.
    expect(() => buildTrack({ ...narrow, minWidth: 12 })).not.toThrow();
  });

  it('splits the lap into equal sectors unless the track places them', () => {
    const third = track.length / TRACK_RULES.sectorCount;
    expect(track.sectorStarts).toEqual([0, third, 2 * third]);
    const placed = buildTrack({ ...TEST_TRACK, sectorPoints: [3, 16] });
    const at = (point: number) => locateOnTrack(placed, TEST_TRACK.points[point]!.at).distance;
    expect(placed.sectorStarts[0]).toBe(0);
    // Within one sample of the control point.
    expect(Math.abs(placed.sectorStarts[1]! - at(3))).toBeLessThan(TRACK_RULES.sampleSpacing);
    expect(Math.abs(placed.sectorStarts[2]! - at(16))).toBeLessThan(TRACK_RULES.sampleSpacing);
    expect(() => buildTrack({ ...TEST_TRACK, sectorPoints: [16, 3] })).toThrow(/sectorPoints/);
    expect(() => buildTrack({ ...TEST_TRACK, sectorPoints: [3] })).toThrow(/sectorPoints/);
  });

  it('places high kerbs only in the chicane', () => {
    const highs = highKerbs(track);
    expect(highs.length).toBeGreaterThan(5);
    for (const { s } of highs) {
      // Chicane: control points 8-11.
      expect(s.position.z).toBeGreaterThan(-175);
      expect(s.position.z).toBeLessThan(-20);
    }
  });
});

describe('buildTrack — heights (Phase 3)', () => {
  it('leaves a track without heights flat: no elevation, height and grade 0 everywhere', () => {
    for (const definition of [TEST_TRACK, ...GP_TRACKS].filter(
      (d) => d.points[0]!.height === undefined,
    )) {
      const track = buildTrack(definition);
      expect(track.elevated).toBe(false);
      expect(track.samples.every((s) => s.height === 0 && s.grade === 0)).toBe(true);
    }
  });

  it("passes through the points' heights, the grade + uphill and − downhill", () => {
    // The Test Ring climbing 20 m over its first half and back down over the second.
    const n = TEST_TRACK.points.length;
    const height = (i: number): number => 20 * Math.sin((Math.PI * i) / n) ** 2;
    const hilly = {
      ...TEST_TRACK,
      points: TEST_TRACK.points.map((p, i) => ({ ...p, height: height(i) })),
    };
    const track = buildTrack(hilly);
    expect(track.elevated).toBe(true);
    const near = (i: number) =>
      track.samples.reduce((a, b) =>
        distance(b.position, hilly.points[i]!.at) < distance(a.position, hilly.points[i]!.at)
          ? b
          : a,
      );
    for (const i of [0, Math.round(n / 4), Math.round(n / 2)]) {
      expect(near(i).height).toBeCloseTo(height(i), 0);
    }
    expect(near(Math.round(n / 4)).grade).toBeGreaterThan(0);
    expect(near(Math.round((3 * n) / 4)).grade).toBeLessThan(0);
    const loc = locateOnTrack(track, near(Math.round(n / 4)).position);
    expect(loc.height).toBeCloseTo(near(Math.round(n / 4)).height, 1);
    expect(loc.grade).toBeGreaterThan(0);
  });
});

/** Whether `p` is where the circuit's two roads close in on their crossing. */
function nearCrossing(track: Track, p: Vec2): boolean {
  return distance(p, track.crossing!.center) < 100;
}

/** Whether segments ab and cd cross. */
function crosses(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const side = (p: Vec2, q: Vec2, r: Vec2): number =>
    Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

describe('buildTrack: the pit lane (Phase 4)', () => {
  it('is built only when asked for, and only where the data has one', () => {
    expect(buildTrack(GP_TRACKS[0]!).routes.some((route) => route.pit)).toBe(false);
    expect(() => buildTrack(TEST_TRACK, { pitLane: true })).toThrow(/no pit lane/);
  });

  describe.each(GP_TRACKS.map((definition) => [definition.name, definition] as const))(
    '%s',
    (_name, definition) => {
      const plain = buildTrack(definition);
      const track = buildTrack(definition, { pitLane: true });
      const pit = track.routes.findIndex((route) => route.pit);
      const road = track.routes[pit]!;
      // The lane's centreline, from where it leaves the track to where it rejoins it.
      const lane = [
        ...road.samples.filter((s) => s.distance >= road.branch!.from).map((s) => s.position),
        road.samples[0]!.position,
      ];

      it('leaves the main loop as it was', () => {
        expect(track.samples).toEqual(plain.samples);
        expect(track.length).toBe(plain.length);
      });

      it("is level with the road through its run-off, nowhere steeper than a ramp or the road's own slope", () => {
        const inside: number[] = [];
        for (const s of road.samples.filter((s) => s.distance >= road.branch!.from)) {
          const loc = locateOnLoop(track, s.position);
          const edge =
            loc.halfWidth + runoffAt(track, loc.lateral >= 0 ? 'right' : 'left', loc.index);
          if (Math.abs(loc.lateral) - s.halfWidth <= edge)
            inside.push(Math.abs(s.height - loc.height));
          expect(Math.abs(s.grade)).toBeLessThanOrEqual(
            Math.max(TRACK_RULES.laneMaxGrade, Math.abs(loc.grade) * 1.1) + 0.01,
          );
        }
        // Only where two stretches of road meet at different heights (Spa's last chicane) is it a ramp.
        const level = inside.filter((d) => d < 0.02).length;
        expect(level / inside.length).toBeGreaterThan(0.75);
      });

      it('is open from the track to the track: no wall across the lane or the main loop', () => {
        const across = (path: readonly { p: Vec2; walls: readonly WallSegment[] }[]): number =>
          path
            .slice(1)
            .reduce(
              (n, b, i) => n + b.walls.filter((w) => crosses(path[i]!.p, b.p, w.a, w.b)).length,
              0,
            );
        expect(across(lane.map((p) => ({ p, walls: track.walls })))).toBe(0);
        // On a crossing: the walls of its own road (over or under the bridge).
        const loop = track.samples.map(({ position: p, distance: d }) => ({
          p,
          walls: roadOn(track, levelAt(track, p, d)).walls,
        }));
        expect(across(loop)).toBe(0);
        // It has walls of its own (the pit wall, the garages' side), without kerbs.
        expect(track.walls.some((w) => w.route === pit)).toBe(true);
        const kerbs = (['left', 'right'] as const).flatMap((side) =>
          road.sides[side].kerb.filter(
            (k, i) => k !== 'none' && road.samples[i]!.distance >= road.branch!.from,
          ),
        );
        expect(kerbs).toEqual([]);
      });

      it('has walls that never fold back (no turn tighter than its half-width)', () => {
        const folded = track.walls.filter((w) => {
          if (w.route !== pit) return false;
          const { tangent } = road.samples[w.sample]!;
          return (w.b.x - w.a.x) * tangent.x + (w.b.z - w.a.z) * tangent.z < 0;
        });
        expect(folded).toEqual([]);
      });

      it('never takes the asphalt of the track itself', () => {
        for (const s of track.samples) {
          expect(locateOnTrack(track, s.position).route).toBe(-1);
        }
      });

      it('opens onto the track at its edge: what shows of it is off the asphalt, at its height', () => {
        const own = road.samples.filter((s) => s.distance >= road.branch!.from);
        const shown = own.map((s) => laneBesideTrack(track, road, s));
        const beside = own.flatMap((s, i) => {
          const [from, to] = shown[i]!;
          if (to <= from) return [];
          return [from, to].map((lateral) => {
            const loc = locateOnLoop(track, add(s.position, scale(s.normal, lateral)));
            const height = laneSurfaceHeight(track, s, lateral);
            return { out: Math.abs(loc.lateral) - loc.halfWidth, step: height - loc.height };
          });
        });
        expect(Math.min(...beside.map(({ out }) => out))).toBeGreaterThan(-0.5);
        const seam = beside.filter(({ out }) => Math.abs(out) < 0.05).map(({ step }) => step);
        expect(Math.max(...seam.map(Math.abs))).toBeLessThan(0.02);
        // All on the track at its two ends, all beside it by the boxes.
        expect(shown.some(([from, to]) => to <= from)).toBe(true);
        for (const box of road.pitRules!.boxes) {
          const i = own.findIndex((s) => s.distance >= box);
          expect(shown[i]).toEqual([-own[i]!.halfWidth, own[i]!.halfWidth]);
        }
      });

      it('has no kerb across its mouths, and every other one of the track', () => {
        const side = road.pitRules!.side > 0 ? 'right' : 'left';
        const other = side === 'right' ? 'left' : 'right';
        expect(track.sides[other].kerb).toEqual(plain.sides[other].kerb);
        track.sides[side].kerb.forEach((kerb, i) => {
          const s = track.samples[i]!;
          const out = side === 'right' ? 1 : -1;
          const loc = locateOnLoop(road, add(s.position, scale(s.normal, out * s.halfWidth)));
          const open =
            loc.distance >= road.branch!.from && Math.abs(loc.lateral) < loc.halfWidth - 0.1;
          if (open) expect(kerb).toBe('none');
          else if (kerb !== plain.sides[side].kerb[i]) expect(kerb).toBe('none');
        });
      });

      it('locates cars on it, with progress going forward (over the line too)', () => {
        const located = lane.map((p) => locateOnTrack(track, p));
        // Off the track's asphalt every point of the lane is on it (on the asphalt: the track).
        const offTrack = lane.filter((p) => {
          const main = locateOnLoop(track, p);
          return Math.abs(main.lateral) > main.halfWidth;
        });
        expect(offTrack.length / lane.length).toBeGreaterThan(0.75);
        expect(offTrack.every((p) => locateOnTrack(track, p).route === pit)).toBe(true);
        located.slice(1).forEach((loc, i) => {
          const step = (loc.distance - located[i]!.distance + 1.5 * track.length) % track.length;
          expect(step - track.length / 2).toBeGreaterThan(-0.75);
        });
      });
    },
  );
});

describe('buildTrack: banked corners (Zandvoort)', () => {
  const zandvoort = GP_TRACKS.find((d) => d.name === 'Zandvoort')!;
  const track = buildTrack(zandvoort);
  const degrees = (slope: number): number => (Math.atan(slope) * 180) / Math.PI;
  /** The sample halfway round a banked corner. */
  const middle = ({ fromPoint, toPoint }: { fromPoint: number; toPoint: number }) => {
    const at = zandvoort.points[Math.round((fromPoint + toPoint) / 2)]!.at;
    return track.samples[locateOnLoop(track, at).index]!;
  };

  it('tilts Hugenholtz from 4.5° at the bottom to 19° at the top, Arie Luyendyk 15° to 18°', () => {
    const [hugenholtz, luyendyk] = zandvoort.banking!.map(middle);
    // A left-hander rises to the right, a right-hander to the left.
    expect(degrees(bankSlope(hugenholtz!, -hugenholtz!.halfWidth))).toBeCloseTo(4.5, 1);
    expect(degrees(bankSlope(hugenholtz!, hugenholtz!.halfWidth))).toBeCloseTo(19, 1);
    expect(degrees(bankSlope(luyendyk!, luyendyk!.halfWidth))).toBeCloseTo(-15, 1);
    expect(degrees(bankSlope(luyendyk!, -luyendyk!.halfWidth))).toBeCloseTo(-18, 1);
  });

  it('is one smooth surface: its height follows its slope across and never steps along', () => {
    track.samples.forEach((s, i) => {
      const next = track.samples[(i + 1) % track.samples.length]!;
      for (const share of [-1.6, -1, -0.5, 0, 0.5, 1, 1.6]) {
        const o = share * s.halfWidth;
        const rise = (surfaceHeight(s, o + 0.01) - surfaceHeight(s, o - 0.01)) / 0.02;
        expect(rise).toBeCloseTo(bankSlope(s, o), 2);
        const step = surfaceHeight(next, share * next.halfWidth) - surfaceHeight(s, o);
        expect(Math.abs(step)).toBeLessThan(0.45);
      }
    });
  });

  it('puts what stands on the road at its height, tilted with it', () => {
    const s = middle(zandvoort.banking![0]!);
    const p = { x: s.position.x + s.normal.x * 4, z: s.position.z + s.normal.z * 4 };
    const loc = locateOnTrack(track, p);
    expect(loc.height).toBeGreaterThan(s.height + 0.8);
    expect(loc.bank).toBeCloseTo(bankSlope(s, 4), 1);
  });

  it('is level everywhere else, on every other circuit and in the pit lane', () => {
    const banked = track.samples.filter((s) => s.bank !== 0).length / track.samples.length;
    expect(banked).toBeGreaterThan(0.1);
    expect(banked).toBeLessThan(0.16);
    for (const definition of GP_TRACKS) {
      if (definition === zandvoort || definition.name === 'Madrid') continue;
      expect(definition.banking).toBeUndefined();
      expect(buildTrack(definition).samples.every((s) => s.bank === 0)).toBe(true);
    }
    const lane = buildTrack(zandvoort, { pitLane: true }).routes.at(-1)!;
    const { from } = lane.branch!;
    expect(lane.samples.filter((s) => s.distance >= from).every((s) => s.bank === 0)).toBe(true);
    // Round the lap the lane's route is banked as the track is.
    expect(lane.samples.filter((s) => s.bank !== 0).length).toBeGreaterThan(100);
  });
});

describe('buildTrack: La Monumental (Madrid)', () => {
  const madrid = GP_TRACKS.find((d) => d.name === 'Madrid')!;
  const track = buildTrack(madrid);
  const banked = track.samples.flatMap((s, i) => (s.bank === 0 ? [] : [{ s, i }]));

  it('is one long right-hander tilted 13.5° from edge to edge, eased only at its ends', () => {
    const [first, last] = [banked[0]!.s, banked.at(-1)!.s];
    const length = last.distance - first.distance;
    expect(length).toBeGreaterThan(480);
    expect(length).toBeLessThan(560);
    const full = Math.tan((13.5 * Math.PI) / 180);
    const inner = banked.filter(
      ({ s }) =>
        s.distance > first.distance + TRACK_RULES.bankRamp + 5 &&
        s.distance < last.distance - TRACK_RULES.bankRamp - 5,
    );
    expect(inner.length).toBeGreaterThan(150);
    for (const { s } of inner) {
      expect(bankSlope(s, -s.halfWidth)).toBeCloseTo(-full, 3);
      expect(bankSlope(s, s.halfWidth)).toBeCloseTo(-full, 3);
      // The outside edge about 3 m above the inside one.
      expect(surfaceHeight(s, -s.halfWidth) - surfaceHeight(s, s.halfWidth)).toBeGreaterThan(2.7);
    }
  });

  it('has its wall close by on the outside, and kerbs all along', () => {
    const close = banked.filter(({ i }) => runoffAt(track, 'left', i) < 3.5);
    expect(close.length / banked.length).toBeGreaterThan(0.8);
    for (const { i } of banked) {
      expect(track.sides.left.runoff[i]).toBe('asphalt');
      expect(track.sides.left.kerb[i]).not.toBe('none');
      expect(track.sides.right.kerb[i]).not.toBe('none');
    }
  });
});

describe('buildTrack: real run-offs', () => {
  const both = ['left', 'right'] as const;

  it('are on every circuit', () => {
    expect(GP_TRACKS.filter((d) => !d.runoffs)).toEqual([]);
  });

  it('put the wall where the data has it, eased from one stretch to the next', () => {
    const bands = [
      { kind: 'asphalt', width: 3 },
      { kind: 'gravel', width: 9 },
    ] as const;
    const near = [{ fromPoint: 0, bands: [{ kind: 'grass', width: 2 }] }] as const;
    const track = buildTrack({
      ...TEST_TRACK,
      runoffs: {
        left: near,
        right: [near[0], { fromPoint: 4, bands }, { ...near[0], fromPoint: 8 }],
      },
    });
    const widths = track.samples.map((_, i) => runoffAt(track, 'right', i));
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(TRACK_RULES.insideRunoffMin - 1e-9);
    expect(Math.max(...widths)).toBeCloseTo(12, 6);
    widths.forEach((w, i) => {
      const next = widths[(i + 1) % widths.length]!;
      expect(Math.abs(next - w)).toBeLessThan(TRACK_RULES.sampleSpacing + 0.1);
    });
    const i = widths.indexOf(Math.max(...widths));
    expect(track.sides.right.runoff[i]).toBe('gravel');
    expect(runoffBandSpan(track, 'right', i, 0, i)).toEqual([0, 3]);
    expect(runoffBandSpan(track, 'right', i, 1, i)[1]).toBeCloseTo(12, 6);
    const s = track.samples[i]!;
    const beyond = (m: number): Vec2 => ({
      x: s.position.x + s.normal.x * (s.halfWidth + m),
      z: s.position.z + s.normal.z * (s.halfWidth + m),
    });
    expect(surfaceAt(track, beyond(2.5))).toBe('asphalt');
    expect(surfaceAt(track, beyond(3.5))).toBe('gravel');
    expect(surfaceAt(track, beyond(11))).toBe('gravel');
  });

  it('move their edges gradually when graded, step otherwise', () => {
    const bands = (width: number) => [
      { kind: 'asphalt', width } as const,
      { kind: 'gravel', width: 20 - width } as const,
    ];
    const side = [
      { fromPoint: 0, bands: bands(4) },
      { fromPoint: 3, bands: bands(10) },
    ];
    const steps = (gradedRunoffs: boolean): number[] => {
      const track = buildTrack({
        ...TEST_TRACK,
        runoffs: { left: side, right: side },
        gradedRunoffs,
      });
      return track.samples.map((_, i) => {
        const next = (i + 1) % track.samples.length;
        const edge = (index: number, at: number): number =>
          runoffBandSpan(track, 'left', index, 0, at)[1];
        // Along the strip beside segment i, and from its end to the next strip's start.
        return Math.max(
          Math.abs(edge(i, next) - edge(i, i)),
          Math.abs(edge(next, next) - edge(i, next)),
        );
      });
    };
    expect(Math.max(...steps(false))).toBeCloseTo(6, 6);
    expect(Math.max(...steps(true))).toBeLessThan(TRACK_RULES.sampleSpacing + 0.1);
  });

  it.each(GP_TRACKS.filter((d) => d.gradedRunoffs))(
    'have barriers that never turn back on themselves where graded: $name',
    (definition) => {
      const walls = buildTrack(definition).walls.filter((wall) => wall.route < 0);
      const back = walls.filter((wall, i) => {
        const before = walls[i - 1];
        if (!before || distance(before.b, wall.a) > 0.01) return false;
        const [u, v] = [sub(before.b, before.a), sub(wall.b, wall.a)];
        // Sharper than 120°: a fold, not a corner of the barrier.
        return dot(normalize(u), normalize(v)) < -0.5;
      });
      expect(back).toEqual([]);
    },
  );

  it.each(GP_TRACKS)('keep the walls from folding on a corner inside on $name', (definition) => {
    const track = buildTrack(definition);
    for (const side of both) {
      const sign = side === 'right' ? 1 : -1;
      track.samples.forEach((s, i) => {
        if (s.curvature * sign <= 0) return;
        const runoff = runoffAt(track, side, i);
        const room = TRACK_RULES.insideRunoffShare / Math.abs(s.curvature) - s.halfWidth;
        expect(runoff).toBeLessThanOrEqual(Math.max(TRACK_RULES.insideRunoffMin, room) + 1e-9);
      });
    }
  });

  it('have no grass nor gravel where the real circuit is paved to its walls (Madrid)', () => {
    const track = buildTrack(GP_TRACKS.find((d) => d.name === 'Madrid')!);
    for (const side of both) {
      expect(track.sides[side].runoff.every((kind) => kind === 'asphalt')).toBe(true);
    }
  });
});
