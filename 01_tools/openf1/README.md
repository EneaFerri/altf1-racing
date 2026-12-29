# Real-circuit tool (OpenF1 + OpenStreetMap)

Builds the game layouts of real circuits from open data. Method, sources and results:
[01_docs/circuits.md](../../01_docs/circuits.md). Plain Node (≥ 23.6, strips the TypeScript
types), no build step; run from the repo root, `<id>` = `monza`, `barcelona`, `monaco`, `mexico`, `singapore`, `lasVegas`, `saoPaulo`, `baku`, `jeddah`, `lusail`, `spa`, `silverstone`, `miami`, `melbourne`, `shanghai`, `suzuka`, `sakhir`, `sepang`, `montreal`, `spielberg`, `hungaroring`, `zandvoort`, `madrid`, `austin` or `yasMarina`.

```
node 01_tools/openf1/fetch.ts <id> [--no-osm]  # download: OpenF1 pole lap (with z) + OSM centreline → data/
node 01_tools/openf1/profile.ts <id>     # data/<id>.json: centreline, speed, corners, sectors
node --import ./01_tools/resolveTs.ts 01_tools/openf1/layout.ts <id>     # layout (+ pit lane once the scenery is there) + previews
node --import ./01_tools/resolveTs.ts 01_tools/openf1/calibrate.ts <id> [scale]
node --import ./01_tools/resolveTs.ts 01_tools/openf1/difficulty.ts <id>   # corners taken flat out?
node --import ./01_tools/resolveTs.ts 01_tools/openf1/scenery.ts <id> [--fetch]  # OSM scenery
node --import ./01_tools/resolveTs.ts 01_tools/openf1/terrain.ts <id> [--fetch]  # land (EU-DEM, or SRTM: `dem`), elevation report, an elevated circuit's land grid
```

`layout`, `calibrate` and `scenery` use the game's own code in `01_packages/shared`, whose imports have no
extension: `01_tools/resolveTs.ts` (shared with the multiplayer server) lets Node resolve them.

| File              | Role                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `circuits.ts`     | Every circuit: sources, real widths, adaptation (scale, sharp corners, pit lane)         |
| `circuits2026.ts` | The 2026 season's other twelve circuits (2.4l), part of `CIRCUITS`                       |
| `circuitsOwn.ts`  | Circuits of our own, on real streets (Piacenza, Città Studi), part of `CIRCUITS`         |
| `ownLap.ts`       | Their trace (`data/<id>.trace.json`) → the profile and centreline                        |
| `ownPitLane.ts`   | Their pit lane, laid beside the lap                                                      |
| `fetch.ts`        | Downloads `data/<id>.openf1.json` and `data/<id>.osm.json` (committed)                   |
| `profile.ts`      | Turns them into `data/<id>.json` (committed), incl. `osmFrame` (OSM → frame)             |
| `generate.ts`     | Profile + adaptation → `TrackDefinition` (used by layout and calibrate)                  |
| `layout.ts`       | Writes `01_packages/shared/src/track/layouts/<id>.ts` and `preview/<id>.png`             |
| `calibrate.ts`    | Finds the scale at which the Hard bot laps in the real pole time                         |
| `difficulty.ts`   | Which corners the pole lifts for can be taken flat in the game (`flatOut.ts` drives)     |
| `runoffs.ts`      | The first thirteen's real run-offs: bands and widths, side by side, in real metres       |
| `runoffs2026.ts`  | The 2026 season's other twelve's                                                         |
| `pitLane.ts`      | OSM's pit lane: the real one in order, and the drivable one in the layout (Phase 4)      |
| `pitMouth.ts`     | Its entry and exit: peeling off the track's edge, as gently as there is room             |
| `locate.ts`       | Real points on the real circuit: lap fraction, lateral offset, gap beyond the asphalt    |
| `scenery.ts`      | OSM scenery (+ town layers, stadium) → `data/<id>.scenery.json` → `<id>Layout.ts`        |
| `shops.ts`        | A town's shops (OSM) on the fronts of their buildings (our own), used by `scenery.ts`    |
| `terrain.ts`      | Land heights (EU-DEM/SRTM) → `data/<id>.terrain.json`; elevation report, preview (Ph. 3) |
| `elevation.ts`    | `landHeight`, `profileToOsm`, `alignHeights`: the track's heights onto the land          |
| `openf1.ts`       | Data shapes and paths · `geometry.ts` polyline helpers · `png.ts` previews               |

When the main Overpass server is down, `OVERPASS_URL=<another public server's /api/interpreter>`
before `fetch` or `scenery --fetch`.

## Options of the 2026 circuits

New since 2.4l, all optional but `runoffs`
([01_docs/circuits2026.md](../../01_docs/circuits2026.md)):

- `crossing: { under, over, rise }`: the circuit crosses over itself (Suzuka).
- `pitLaneWays`: the pit lane's OSM ways, where the relation gives them no pit lane role.
- `pitLaneStep`: splits a lane OSM draws with few points; `pitLaneStart`: where it leaves the track.
- `pitBoxesAtLine.shift`: the boxes centred that far past the line (Austin).
- `pitMouthReach`, `pitBoxRow`, `pitGaragesInside`: how far the mouths may bend, the boxes in a row before the real garages,
  the garages between the track and the lane (Monaco; [pitlane.md](../../01_docs/pitlane.md#monaco)).
- `runoffs` (every circuit): the real run-offs, from `runoffs.ts` or `runoffs2026.ts` ([track.md](../../01_docs/track.md#real-run-offs)).
- `sharpCorners[].push`: moves the corner's vertex out (m, game scale) where a tight arc needs room.
- `traced`: the shape from `data/<id>.trace.json` (committed: the road's middle traced on aerial photographs, `[lat, lon]`
  in driving order) instead of OSM's line, where that is off the road's middle (Jeddah, Barcelona, São Paulo, Silverstone, Singapore).
- `kerbBand`: where the kerbs lie across the road's edge, when not `KERB_BAND` (Jeddah's: the real ones' width).
- `kerbStretches`: the real kerbs of each side, from and to in real metres, instead of both sides of every corner
  (the same five; [track.md](../../01_docs/track.md#real-kerbs)).
- `gradedRunoffs`: the run-offs' edges move gradually from one mark to the next (the four of 2.4v;
  [track.md](../../01_docs/track.md#real-run-offs)).
- `tunnelsBuiltOver`: each tunnel where it lies on the game's lap, from its ends to what is built over it (Monaco).
- `tunnelGallery`: the stretch of the last one open to the sea, its side and metres past the way in (Monaco).
- `banking`: banked corners, in real metres (Zandvoort, Madrid).
- `townHeight`: a town building's height when OSM has none.
- `places`: where the circuit's own props stand (OSM way or `[lat, lon]`) → `<ID>_PLACES`.

Since 2.4x (Città Studi; [cittaStudi.md](../../01_docs/cittaStudi.md#how-it-is-made)):

- `dem: 'dtm5lombardia'`: the land from Regione Lombardia's 5 m terrain model.
- `dip: { marks, courts }`: the road under the streets, metres of the lap and metres down, and what is open to the sky there.
- `treeLines`: rows of trees OSM lacks; `withoutTrees`: single ones of OSM's left out.
- `roofs`: the buildings under clay tiles, in `data/<id>.roofs.json` (committed).
- `singleBuildings`: of two buildings mapped one on the other, only the taller.
