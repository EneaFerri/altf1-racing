/**
 * Elevation helpers (Phase 3, 01_docs/elevation.md): the land's height from the DEM grid that
 * terrain.ts downloads, and the track's OpenF1 heights aligned onto it. Pure but `elevationOf`.
 */
import { smoothClosed, type Point } from './geometry.ts';
import type { CircuitConfig } from './circuits.ts';
import { osmMetres, readJson, terrainPath, type CircuitProfile, type OsmFrame } from './openf1.ts';

/** What terrain.ts saves (`data/<id>.terrain.json`): land heights on a regular lat/lon grid. */
export interface RawTerrain {
  readonly dataset: string;
  readonly attribution: string;
  /** South-west corner of the grid (degrees) and its step (degrees). */
  readonly lat0: number;
  readonly lon0: number;
  readonly dLat: number;
  readonly dLon: number;
  readonly rows: number;
  readonly cols: number;
  /** Row by row from the south, west to east (m above sea level); null: no land (the sea). */
  readonly heights: readonly (number | null)[];
}

/** The land's height at [lat, lon] (bilinear; the sea counts as 0); null outside the grid. */
export function landHeight(
  terrain: RawTerrain,
  [lat, lon]: readonly [number, number],
): number | null {
  const r = (lat - terrain.lat0) / terrain.dLat;
  const c = (lon - terrain.lon0) / terrain.dLon;
  if (r < 0 || c < 0 || r > terrain.rows - 1 || c > terrain.cols - 1) return null;
  const r0 = Math.min(Math.floor(r), terrain.rows - 2);
  const c0 = Math.min(Math.floor(c), terrain.cols - 2);
  const at = (i: number, j: number): number => terrain.heights[i * terrain.cols + j] ?? 0;
  const fr = r - r0;
  const fc = c - c0;
  const south = at(r0, c0) * (1 - fc) + at(r0, c0 + 1) * fc;
  const north = at(r0 + 1, c0) * (1 - fc) + at(r0 + 1, c0 + 1) * fc;
  return south * (1 - fr) + north * fr;
}

/** The profile's frame (m, y north) → [lat, lon]: the inverse of `osmToProfile`. */
export function profileToOsm(frame: OsmFrame): (p: Point) => [number, number] {
  const cos = Math.cos(frame.angle);
  const sin = Math.sin(frame.angle);
  const perLon = osmMetres(frame.lat0)([0, 1])[0];
  return ([x, y]) => {
    const dx = x - frame.tx;
    const dy = y - frame.ty;
    const mx = dx * cos + dy * sin;
    const my = -dx * sin + dy * cos;
    return [my / 110574, mx / perLon];
  };
}

export interface AlignedHeights {
  /** Each station's height above sea level (m, real scale). */
  readonly heights: readonly number[];
  /** What was added to OpenF1's heights (m). */
  readonly offset: number;
  /** The land's height under each station (m; the tunnel's roof where the road runs under it). */
  readonly land: readonly number[];
}

/**
 * The profile's heights moved onto the land: OpenF1's z has its own zero, so it is shifted by the
 * median gap to the DEM under the stations (a median: the tunnel, under the town, doesn't count),
 * or, given `lowest`, so that the lowest point is that high (m above sea level: Monaco's harbour
 * front on its quay, where the DEM's 25 m cells mix road and sea). On a circuit of our own (`ownLap`:
 * no pole lap, no z) they are the land's own (`landRoad`).
 */
export function alignHeights(
  profile: CircuitProfile,
  terrain: RawTerrain,
  { lowestHeight: lowest, dip }: Pick<CircuitConfig, 'lowestHeight' | 'dip'>,
): AlignedHeights {
  const toOsm = profileToOsm(profile.osmFrame);
  const land = profile.stations.map((p) => landHeight(terrain, toOsm(p as Point)) ?? 0);
  if (!profile.pole) {
    const streets = dip ? streetOver(dip, profile, land) : land;
    return { heights: landRoad(streets, profile.spacing), offset: 0, land };
  }
  if (!profile.heights)
    throw new Error(`${profile.name}: no heights in the profile (fetch, profile)`);
  const gaps = land.map((h, i) => h - profile.heights![i]!).sort((a, b) => a - b);
  const offset =
    lowest === undefined
      ? gaps[Math.floor(gaps.length / 2)]!
      : lowest - Math.min(...profile.heights);
  return { heights: profile.heights.map((h) => h + offset), offset, land };
}

/** Without a pole lap: roofs shorter than this along the road are taken away, then this smoothed (m). */
const ROOF_REACH = 60;
const ROAD_SMOOTHING = 55;

/**
 * A road's heights from the land under its stations: the DEM is a surface model, so the houses
 * along a narrow street count in it. The lowest height within ROOF_REACH either way, then the
 * highest of those, smoothed twice (the DEM's own steps would be bumps).
 */
function landRoad(land: readonly number[], spacing: number): number[] {
  const n = land.length;
  const reach = Math.round(ROOF_REACH / spacing);
  const pass = (h: readonly number[], pick: (...v: number[]) => number): number[] =>
    h.map((_, i) =>
      pick(...Array.from({ length: 2 * reach + 1 }, (_, k) => h[(i + k - reach + n) % n]!)),
    );
  const bare = pass(pass(land, Math.min), Math.max);
  const radius = Math.round(ROAD_SMOOTHING / spacing);
  return smoothClosed(
    smoothClosed(
      bare.map((h): Point => [h, 0]),
      radius,
    ),
    radius,
  ).map(([h]) => h);
}

/**
 * A circuit's land (`data/<id>.terrain.json`), its heights above its own sea: with `seaLevel`
 * (Baku's Caspian, 29 m under the oceans) every height is moved up by it and the sea's cells (at
 * or under it) become no land, as the sea on the oceans' coasts. With `datum` (Mexico City, 2.2 km
 * up) they are measured from it. Without either, the file as it is.
 */
export function terrainOf(circuit: CircuitConfig): RawTerrain {
  const terrain = readJson<RawTerrain>(terrainPath(circuit.id));
  const { seaLevel: sea, datum } = circuit;
  const from = sea ?? datum;
  if (from === undefined) return terrain;
  return {
    ...terrain,
    heights: terrain.heights.map((h) =>
      h === null || (sea !== undefined && h <= sea) ? null : Math.round((h - from) * 10) / 10,
    ),
  };
}

/**
 * A circuit's station heights for its layout (real m above sea level, or its `datum`), when it has
 * elevation (`CircuitConfig.elevation`): the profile's aligned onto its land (`terrainOf`).
 */
export function elevationOf(
  circuit: CircuitConfig,
  profile: CircuitProfile,
): readonly number[] | undefined {
  if (!circuit.elevation) return undefined;
  const { heights } = alignHeights(profile, terrainOf(circuit), circuit);
  if (circuit.crest) return crestHeights(circuit.crest, profile, heights);
  if (circuit.dip) return dippedHeights(circuit.dip, profile, heights);
  return circuit.crossing ? bridgeHeights(circuit.crossing, profile, heights) : heights;
}

/** `land` level from one end of the `dip` to the other: the streets over it, its court not in them. */
function streetOver(
  { marks }: NonNullable<CircuitConfig['dip']>,
  profile: CircuitProfile,
  land: readonly number[],
): readonly number[] {
  const from = Math.round(marks[0]![0] / profile.spacing);
  const to = Math.round(marks[marks.length - 1]![0] / profile.spacing);
  return land.map((h, i) =>
    i > from && i < to ? land[from]! + ((land[to]! - land[from]!) * (i - from)) / (to - from) : h,
  );
}

/** `heights` less the depth of the `dip` (`CircuitConfig.dip`), eased (smoothstep) between its marks. */
export function dippedHeights(
  { marks }: NonNullable<CircuitConfig['dip']>,
  profile: CircuitProfile,
  heights: readonly number[],
): readonly number[] {
  return heights.map((h, i) => {
    const at = i * profile.spacing;
    const next = marks.findIndex(([m]) => m > at);
    if (next <= 0) return h;
    const [[a, from], [b, to]] = [marks[next - 1]!, marks[next]!];
    const f = (at - a) / (b - a);
    return h - from - (to - from) * f * f * (3 - 2 * f);
  });
}

/** The bridge's ramps, and the dip under it: this long either side of the crossing (real m). */
const BRIDGE_RAMP = 140;

/**
 * `heights` with the crossing's upper road `rise` m above its lower one: what the pole lap's
 * heights miss, half added to the upper road and half taken off the lower, eased out (cosine)
 * over `BRIDGE_RAMP` m either side.
 */
export function bridgeHeights(
  crossing: NonNullable<CircuitConfig['crossing']>,
  profile: CircuitProfile,
  heights: readonly number[],
): readonly number[] {
  const n = heights.length;
  const at = (metres: number): number => heights[Math.round(metres / profile.spacing) % n]!;
  const missing = (crossing.rise - (at(crossing.over) - at(crossing.under))) / 2;
  const share = (i: number, centre: number): number => {
    const gap = Math.abs(i * profile.spacing - centre) % profile.length;
    const away = Math.min(gap, profile.length - gap) / BRIDGE_RAMP;
    return away >= 1 ? 0 : (1 + Math.cos(Math.PI * away)) / 2;
  };
  return heights.map((h, i) => h + missing * (share(i, crossing.over) - share(i, crossing.under)));
}

/** Stations either side over which a crest's heights are smoothed (moving average). */
const CREST_SMOOTHING = 2;

/**
 * `heights` with one rise the pole lap is too coarse for (`CircuitConfig.crest`): over its stretch
 * the road level between its two ends, and on it the stretch's own rise above its start, never
 * under it, smoothed so the grade has no step, then scaled so the highest is `rise`.
 */
export function crestHeights(
  crest: NonNullable<CircuitConfig['crest']>,
  profile: CircuitProfile,
  heights: readonly number[],
): readonly number[] {
  const from = Math.round(crest.from / profile.spacing);
  const to = Math.round(crest.to / profile.spacing);
  const base = heights[from]!;
  const raw = heights.map((h, i) => (i > from && i < to ? Math.max(0, h - base) : 0));
  const top = Math.max(...raw);
  if (top <= 0) throw new Error(`${profile.name}: the crest's stretch never rises`);
  let rise = raw.map((h) => (h * crest.rise) / top);
  for (let pass = 0; pass < 2; pass++) {
    rise = rise.map((_, i) => {
      let sum = 0;
      for (let k = -CREST_SMOOTHING; k <= CREST_SMOOTHING; k++) {
        sum += rise[(i + k + rise.length) % rise.length]!;
      }
      return sum / (2 * CREST_SMOOTHING + 1);
    });
  }
  const smoothedTop = Math.max(...rise);
  const level = (i: number): number =>
    i > from && i < to ? base + ((heights[to]! - base) * (i - from)) / (to - from) : heights[i]!;
  return rise.map((h, i) => level(i) + (h * crest.rise) / smoothedTop);
}

/** The land's datasets, by `CircuitConfig.dem`: step = how far apart their heights are read (m). */
const DEMS = {
  eudem25m: {
    step: 25,
    label: 'EU-DEM 25 m',
    name: 'EU-DEM 25 m (Copernicus, via OpenTopoData)',
    dataset: 'EU-DEM v1.1, 25 m (via OpenTopoData)',
    attribution:
      'Produced using Copernicus data and information funded by the European Union - EU-DEM layers',
    short: 'EU-DEM',
  },
  srtm30m: {
    step: 30,
    label: 'SRTM 30 m',
    name: 'SRTM 30 m (NASA, via OpenTopoData)',
    dataset: 'SRTM GL1, 30 m (via OpenTopoData)',
    attribution: 'NASA Shuttle Radar Topography Mission (SRTM GL1), public domain',
    short: 'SRTM',
  },
  dtm5lombardia: {
    step: 10,
    label: 'DTM 5 m',
    name: 'the DTM 5×5 of Regione Lombardia',
    dataset: 'DTM 5×5 (Regione Lombardia), read every 10 m',
    attribution: 'Regione Lombardia, Geoportale: Modello Digitale del Terreno 5×5',
    short: 'DTM',
  },
} as const;

/** The dataset a circuit's land comes from (`CircuitConfig.dem`, EU-DEM by default). */
export function demOf(circuit: CircuitConfig): (typeof DEMS)[keyof typeof DEMS] {
  return DEMS[circuit.dem ?? 'eudem25m'];
}
