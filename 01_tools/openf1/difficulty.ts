/**
 * Is a circuit as hard as the real one? Prints, for each corner where the real pole lap slows down,
 * its lowest speed in reality and in the game (the Hard bot's), and whether the game lets a car
 * through flat out (flatOut.ts): then sharpen it (`sharpCorners`, circuits.ts).
 * Usage: node --import ./01_tools/resolveTs.ts 01_tools/openf1/difficulty.ts <id>
 */
import { buildTrack, GP_TRACKS } from '../../01_packages/shared/src/index.ts';
import { circuitById } from './circuits.ts';
import { difficultyOf } from './flatOut.ts';
import { profilePath, readJson, type CircuitProfile } from './openf1.ts';

const circuit = circuitById(process.argv[2] ?? '');
const track = buildTrack(GP_TRACKS.find((t) => t.name === circuit.name)!);
const profile = readJson<CircuitProfile>(profilePath(circuit.id));
if (!profile.pole) throw new Error(`${circuit.name}: no pole lap to compare with (ownLap)`);
const report = difficultyOf(track, profile);

console.log(`${circuit.name}: the real pole lap slows down ${report.corners.length} times`);
const pad = (v: number, width: number): string => String(v).padStart(width);
for (const c of report.corners) {
  const flat = `flat out: ${c.flat} of ${c.ways} ways, ${c.gain.toFixed(2)} s to the bot`;
  console.log(
    `  ${pad(c.apex, 5)} m: real ${pad(c.speed, 3)} km/h, game ${pad(c.game, 3)} km/h` +
      (c.flat > 0 ? `   ${flat}` : ''),
  );
}
const { neverLifting } = report;
console.log(
  `  a whole lap never lifting: ` +
    (neverLifting === null
      ? 'off the road every time'
      : `${neverLifting.toFixed(1)} s to the real pole`),
);
