/**
 * Downloads a circuit's data, saved in `data/` (committed, a few tens of KB) so the profile can be
 * rebuilt offline:
 * - `<id>.openf1.json`: the pole lap of the qualifying from the OpenF1 API (lap and sector times,
 *   the car's positions and speed over the lap);
 * - `<id>.osm.json`: the circuit's road centreline from OpenStreetMap (Overpass API).
 * Usage: node 01_tools/openf1/fetch.ts <id> [--no-osm]
 * (`--no-osm`: only the OpenF1 lap, the committed OSM centreline left as it is, so the shape can't move.)
 */
import { writeFileSync } from 'node:fs';
import { circuitById } from './circuits.ts';
import {
  osmPath,
  PIT_LANE_ROLES,
  rawPath,
  type RawLap,
  type RawOsmCircuit,
  type RawPoleLap,
} from './openf1.ts';

const API = 'https://api.openf1.org/v1';
/** Another public server with OVERPASS_URL, when the main one is down (README.md). */
const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
/** Relation members that are not the racing line. */
const NOT_THE_TRACK = new Set([...PIT_LANE_ROLES, 'penalty']);
/** Extra data either side of the lap, so its ends can be interpolated (ms). */
const MARGIN = 2000;

async function get<T>(query: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${API}/${query}`);
    if (response.ok) return (await response.json()) as T;
    if (response.status !== 429 || attempt >= 5) {
      throw new Error(`${query}: HTTP ${response.status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
  }
}

const circuit = circuitById(process.argv[2] ?? '');
const session = circuit.qualifying;
if (session === undefined) throw new Error(`${circuit.name}: no pole lap, use ownLap.ts`);
const laps = await get<RawLap[]>(`laps?session_key=${session}`);
const lap = laps
  .filter((l) => l.date_start && l.lap_duration)
  .sort((a, b) => a.lap_duration! - b.lap_duration!)[0]!;
const start = Date.parse(lap.date_start!);
const window = (from: number, to: number): string =>
  `session_key=${session}&driver_number=${lap.driver_number}` +
  `&date>=${new Date(from).toISOString()}&date<=${new Date(to).toISOString()}`;
const range = window(start - MARGIN, start + lap.lap_duration! * 1000 + MARGIN);

const location = await get<{ date: string; x: number; y: number; z: number }[]>(
  `location?${range}`,
);
const speed = await get<{ date: string; speed: number }[]>(`car_data?${range}`);
const raw: RawPoleLap = {
  session,
  lap,
  location: location.map((p) => [Date.parse(p.date), p.x, p.y, p.z]),
  speed: speed.map((s) => [Date.parse(s.date), s.speed]),
};
writeFileSync(rawPath(circuit.id), JSON.stringify(raw) + '\n');
console.log(
  `${circuit.name}: pole ${lap.lap_duration} s by #${lap.driver_number} (lap ${lap.lap_number}), ` +
    `${raw.location.length} positions, ${raw.speed.length} speeds`,
);

if (process.argv.includes('--no-osm')) process.exit(0);

interface OverpassMember {
  readonly type: string;
  readonly role: string;
  readonly ref: number;
  readonly geometry?: readonly { readonly lat: number; readonly lon: number }[];
}
interface OverpassElement {
  readonly type: string;
  readonly id: number;
  readonly tags?: Record<string, string>;
  readonly members?: readonly OverpassMember[];
  readonly geometry?: readonly { readonly lat: number; readonly lon: number }[];
}
// The circuit's relation, or (where OSM has none: Jeddah) its own track ways by id.
const ways = circuit.osmWays?.track;
const query = ways
  ? `[out:json][timeout:60];way(id:${ways.join(',')});out geom;`
  : `[out:json][timeout:60];relation(${circuit.osmRelation});out geom;`;
const response = await fetch(OVERPASS, {
  method: 'POST',
  // Overpass refuses requests without a user agent.
  headers: {
    'User-Agent': 'AltF1-Racing track tool',
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: `data=${encodeURIComponent(query)}`,
});
if (!response.ok) throw new Error(`Overpass: HTTP ${response.status}`);
const elements = ((await response.json()) as { elements: OverpassElement[] }).elements;
const toPoints = (g: readonly { lat: number; lon: number }[]): [number, number][] =>
  g.map((p): [number, number] => [p.lat, p.lon]);
const attribution = '© OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright)';
let osm: RawOsmCircuit;
if (ways) {
  // In the configured order, every one of them found.
  const byId = new Map(elements.map((e) => [e.id, e]));
  const missing = ways.filter((id) => !byId.get(id)?.geometry);
  if (missing.length > 0) throw new Error(`Overpass: ways ${missing.join(', ')} not found`);
  osm = {
    name: byId.get(ways[0]!)!.tags?.['name:en'] ?? circuit.name,
    attribution,
    ways: ways.map((id) => toPoints(byId.get(id)!.geometry!)),
  };
} else {
  const relation = elements[0]!;
  osm = {
    relation: circuit.osmRelation,
    name: relation.tags?.name ?? circuit.name,
    attribution,
    ways: (relation.members ?? [])
      .filter((m) => m.type === 'way' && m.geometry && !NOT_THE_TRACK.has(m.role))
      .filter((m) => !circuit.pitLaneWays?.includes(m.ref))
      .map((m) => toPoints(m.geometry!)),
  };
}
writeFileSync(osmPath(circuit.id), JSON.stringify(osm) + '\n');
console.log(`  OpenStreetMap: "${osm.name}", ${osm.ways.length} ways`);
