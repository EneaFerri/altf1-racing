import { describe, expect, it } from 'vitest';
import {
  AUSTIN,
  BARCELONA,
  buildTrack,
  CITTA_STUDI,
  HUNGARORING,
  JEDDAH,
  locateOnTrack,
  MADRID,
  MELBOURNE,
  MONACO,
  MONTREAL,
  MONZA,
  PIACENZA,
  SAKHIR,
  SAO_PAULO,
  SEPANG,
  SHANGHAI,
  SILVERSTONE,
  SINGAPORE,
  SPIELBERG,
  SUZUKA,
  vec2,
  YAS_MARINA,
  ZANDVOORT,
  type Track,
  type TrackDefinition,
  type Vec2,
} from '@altf1/shared';
import { clearance } from '../placement';
import { AUSTIN_PROPS } from './austin';
import { BARCELONA_PROPS } from './barcelona';
import { CITTA_STUDI_PROPS } from './cittaStudi';
import { HUNGARORING_PROPS } from './hungaroring';
import { JEDDAH_PROPS } from './jeddah';
import { MADRID_PROPS } from './madrid';
import { MELBOURNE_PROPS } from './melbourne';
import { MONACO_PROPS } from './monaco';
import { MONTREAL_PROPS } from './montreal';
import { MONZA_PROPS } from './monza';
import { PIACENZA_PROPS } from './piacenza';
import { SAKHIR_PROPS } from './sakhir';
import { SAO_PAULO_PROPS } from './saoPaulo';
import { SEPANG_PROPS } from './sepang';
import { SHANGHAI_PROPS } from './shanghai';
import { SILVERSTONE_PROPS } from './silverstone';
import { SINGAPORE_PROPS } from './singapore';
import {
  moved,
  steps,
  sweptEdges,
  type CircuitProps,
  type P3,
  type Prop,
  type Solid,
} from './solids';
import { SPIELBERG_PROPS } from './spielberg';
import { SUZUKA_PROPS } from './suzuka';
import { YAS_MARINA_PROPS } from './yasMarina';
import { ZANDVOORT_PROPS } from './zandvoort';

const CIRCUITS: readonly (readonly [TrackDefinition, CircuitProps])[] = [
  [MONZA, MONZA_PROPS],
  [MONACO, MONACO_PROPS],
  [BARCELONA, BARCELONA_PROPS],
  [SINGAPORE, SINGAPORE_PROPS],
  [SAO_PAULO, SAO_PAULO_PROPS],
  [SILVERSTONE, SILVERSTONE_PROPS],
  [JEDDAH, JEDDAH_PROPS],
  [MELBOURNE, MELBOURNE_PROPS],
  [SHANGHAI, SHANGHAI_PROPS],
  [SUZUKA, SUZUKA_PROPS],
  [SAKHIR, SAKHIR_PROPS],
  [SEPANG, SEPANG_PROPS],
  [MONTREAL, MONTREAL_PROPS],
  [SPIELBERG, SPIELBERG_PROPS],
  [HUNGARORING, HUNGARORING_PROPS],
  [ZANDVOORT, ZANDVOORT_PROPS],
  [MADRID, MADRID_PROPS],
  [AUSTIN, AUSTIN_PROPS],
  [YAS_MARINA, YAS_MARINA_PROPS],
  [PIACENZA, PIACENZA_PROPS],
  [CITTA_STUDI, CITTA_STUDI_PROPS],
];

/** Room a car needs under what crosses the road (m). */
const HEADROOM = 4;
/** Paint on the road, not something standing on it (m). */
const PAINT = 0.05;
/** More than any circuit's run-off widens along the lap (m). */
const WIDEST_RUNOFF = 100;
/** More than it widens beside a single solid (m). */
const SLACK = 30;

/** Points all over a solid, in its prop's frame, close enough together to find a road under it. */
function pointsOf(solid: Solid): P3[] {
  switch (solid.kind) {
    case 'box': {
      const [w, h, d] = solid.size;
      const [pitch, roll] = [solid.pitch ?? 0, solid.roll ?? 0];
      const along = steps(Math.ceil(w / 4) + 1, -w / 2, w / 2);
      const deep = steps(Math.ceil(d / 4) + 1, -d / 2, d / 2);
      const corners = along.flatMap((x) =>
        [-h / 2, h / 2].flatMap((y) =>
          deep.map((z): P3 => {
            const [rx, ry] = [
              x * Math.cos(roll) - y * Math.sin(roll),
              x * Math.sin(roll) + y * Math.cos(roll),
            ];
            return [
              rx,
              ry * Math.cos(pitch) - z * Math.sin(pitch),
              ry * Math.sin(pitch) + z * Math.cos(pitch),
            ];
          }),
        ),
      );
      const [turned] = moved(
        [{ kind: 'sheet', finish: '', rows: [corners] }],
        solid.at,
        solid.yaw ?? 0,
      );
      return turned?.kind === 'sheet' ? turned.rows.flat() : [];
    }
    case 'tube':
      return steps(6).map((f): P3 => {
        const [a, b] = [solid.from, solid.to];
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      });
    case 'prism':
      return solid.ring.flatMap(([x, z], i): P3[] => {
        const [u, w] = solid.ring[(i + 1) % solid.ring.length]!;
        return steps(Math.ceil(Math.hypot(u - x, w - z) / 4)).map((f) => [
          x + (u - x) * f,
          solid.bottom,
          z + (w - z) * f,
        ]);
      });
    case 'sheet':
      return solid.rows.flat();
    case 'sign': {
      const [c, s] = [Math.cos(solid.yaw ?? 0), Math.sin(solid.yaw ?? 0)];
      const [[x, y, z], [w, h]] = [solid.at, solid.size];
      return [-w / 2, w / 2].map((u): P3 => [x + u * c, y - h / 2, z - u * s]);
    }
  }
}

/** The lowest height over the road of `prop`'s points within its walls, by finish. */
function overRoad(track: Track, prop: Prop): string[] {
  const roads = track.crossing ? [track.crossing.over, track.crossing.under] : [track];
  const [c, s] = [Math.cos(prop.yaw), Math.sin(prop.yaw)];
  const hits = new Map<string, number>();
  const solids = prop.solids.map((solid) => ({ solid, points: pointsOf(solid) }));
  const placed = ([x, , z]: P3): Vec2 => vec2(prop.at.x + x * c + z * s, prop.at.z - x * s + z * c);
  /** Whether any of `points` round `middle` can be on `road`, its run-off `slack` m wider at most. */
  const reaches = (road: Track, middle: Vec2, points: readonly P3[], slack: number): boolean => {
    const reach = points.reduce((most, at) => {
      const p = placed(at);
      return Math.max(most, Math.hypot(p.x - middle.x, p.z - middle.z));
    }, 0);
    return clearance(road, middle) < reach + slack;
  };
  // A road none of it can reach, and then none of a solid: no need to look at each point.
  const all = solids.flatMap(({ points }) => points);
  const near = roads.filter((road) => reaches(road, prop.at, all, WIDEST_RUNOFF));
  const top = Math.max(...near.flatMap((road) => road.samples.map((q) => q.height))) + HEADROOM;
  for (const { solid, points } of solids) {
    // An upper floor, over every road.
    if ((prop.level ?? -Infinity) + Math.min(...points.map(([, y]) => y)) > top) continue;
    for (const road of near) {
      if (points[0] && !reaches(road, placed(points[0]), points, SLACK)) continue;
      for (const at of points) {
        const y = at[1];
        // Without a level of its own its feet are on the ground, as high as the road beside it.
        if (prop.level === undefined && (y < 0 || y > HEADROOM)) continue;
        const p = placed(at);
        if (clearance(road, p) >= -0.01) continue;
        const height = locateOnTrack(road, p).height;
        const over = prop.level === undefined ? y : prop.level + y - height;
        if (over < PAINT || over > HEADROOM) continue;
        const what = solid.kind === 'sign' ? `sign ${solid.text}` : solid.finish;
        hits.set(what, Math.min(over, hits.get(what) ?? Infinity));
      }
    }
  }
  const at = (locateOnTrack(track, prop.at).distance / track.length).toFixed(3);
  return [...hits].map(([finish, over]) => `${finish} ${over.toFixed(1)} m over the road at ${at}`);
}

describe.each(CIRCUITS.map(([def, props]) => [def.name, def, props] as const))(
  '%s props',
  (_name, def, circuit) => {
    const track = buildTrack(def);
    const { props } = circuit.build(track);
    const near = props.filter((p) => !p.far);

    it('leave the road clear', () => {
      expect(near.flatMap((p) => overRoad(track, p))).toEqual([]);
    }, 20_000);

    it('are made of the finishes the circuit has', () => {
      const used = props.flatMap((p) =>
        p.solids.flatMap((s) => {
          if (s.kind === 'sign') return [];
          return s.kind === 'prism' && s.roof ? [s.finish, s.roof] : [s.finish];
        }),
      );
      expect([...new Set(used)].filter((name) => !circuit.finishes[name])).toEqual([]);
    });

    it('have murals along the lap, their bands from the road outwards', () => {
      const grows = (values: readonly number[]): boolean =>
        values.every((value, i) => i === 0 || value >= values[i - 1]!);
      for (const { from, to, bands, sweep = [] } of circuit.murals ?? []) {
        expect(0 <= from && from < to && to <= 1).toBe(true);
        expect(grows(bands.map((band) => band.to))).toBe(true);
        expect(grows(sweep.map(([at]) => at))).toBe(true);
        for (const [, ...edges] of sweep) {
          expect(edges).toHaveLength(bands.length);
          expect(grows(edges)).toBe(true);
        }
      }
    });
  },
);

describe('sweptEdges', () => {
  const sweep = [
    [0.2, 1, 4],
    [0.4, 3, 4],
    [0.5, 3, 10],
  ] as const;

  it('goes evenly from one mark to the next', () => {
    expect(sweptEdges(sweep, 0.2)).toEqual([1, 4]);
    expect(sweptEdges(sweep, 0.3)[0]).toBeCloseTo(2);
    expect(sweptEdges(sweep, 0.45)[1]).toBeCloseTo(7);
  });

  it('keeps the first and last marks beyond them', () => {
    expect(sweptEdges(sweep, 0)).toEqual([1, 4]);
    expect(sweptEdges(sweep, 0.9)).toEqual([3, 10]);
  });
});
