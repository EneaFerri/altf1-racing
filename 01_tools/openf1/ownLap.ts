/**
 * A circuit of our own on real streets (`CircuitConfig.ownLap`: Piacenza), in place of fetch.ts and
 * profile.ts: its trace (`data/<id>.trace.json`) → `data/<id>.osm.json` (what scenery.ts and
 * terrain.ts look round) and the profile `data/<id>.json`, with no pole lap: no times and speeds;
 * its heights come from the land alone (elevation.ts).
 * Usage: node 01_tools/openf1/ownLap.ts <id>
 */
import { writeFileSync } from 'node:fs';
import { circuitById } from './circuits.ts';
import { closedLength, mean, resampleClosed, smoothClosed } from './geometry.ts';
import {
  osmMetres,
  osmPath,
  profilePath,
  readJson,
  tracePath,
  type CircuitProfile,
  type RawOsmCircuit,
  type RoadTrace,
} from './openf1.ts';

/** Station spacing (m), and the moving average that rounds the trace's corners (stations). */
const SPACING = 5;
const ROUNDING = 1;

const circuit = circuitById(process.argv[2] ?? '');
if (!circuit.ownLap)
  throw new Error(`${circuit.name}: a real circuit, use fetch.ts and profile.ts`);
const { points } = readJson<RoadTrace>(tracePath(circuit.id));

const osm: RawOsmCircuit = {
  name: circuit.name,
  attribution: '© OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright)',
  ways: [[...points, points[0]!]],
};
writeFileSync(osmPath(circuit.id), JSON.stringify(osm) + '\n');

const lat0 = mean(points.map(([lat]) => lat));
const metres = points.map(osmMetres(lat0));
const [mx, my] = [mean(metres.map((p) => p[0])), mean(metres.map((p) => p[1]))];
const centred = metres.map(([x, y]): [number, number] => [x - mx, y - my]);
const rounded = smoothClosed(
  resampleClosed(centred, Math.round(closedLength(centred) / SPACING)),
  ROUNDING,
);
const length = closedLength(rounded);
const stations = resampleClosed(rounded, Math.round(length / SPACING));
const round = (v: number, digits = 1): number => Math.round(v * 10 ** digits) / 10 ** digits;
const profile: CircuitProfile = {
  name: circuit.name,
  length: round(length),
  sectorStarts: circuit.ownLap.sectorStarts,
  spacing: round(length / stations.length, 3),
  stations: stations.map(([x, y]) => [round(x), round(y)]),
  speed: [],
  corners: [],
  osmFrame: { lat0, angle: 0, tx: -mx, ty: -my },
};
writeFileSync(profilePath(circuit.id), JSON.stringify(profile) + '\n');
console.log(`${circuit.name}: ${Math.round(length)} m, ${stations.length} stations`);
