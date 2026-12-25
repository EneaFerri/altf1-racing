# Piacenza (2.4r)

Owner (2026-12-25): "a new circuit: PIACENZA. Look at the town's map and make a fine circuit through
the Corso, Piazza Cavalli, the Liceo Gioia, the walls, the hospital, the Facsal, and reproduce the
surroundings just as the real ones". The first circuit of our own: a lap that has never been raced, on
the town's real streets, in its real size (scale 1). Web, server, Mac and iOS.

Owner (2026-12-26): "put in significant things: on the Corso all the shops, before Piazza Cavalli the front
of Astrua and Bardini, the porticoes of Viale Risorgimento, the Osteria della Balera on the right in its
right place", and a lap through Via Taverna, Piazza Borgo, Via Croce and Via San Giovanni, back into
Via Garibaldi and out beside Astrua. This is that second lap; the first one (7671 m) is gone.

## The lap

8001 m, 8–11 m wide, 15.7 m between its lowest and highest points (EU-DEM).

| From (m) | Where                                                                                |
| -------- | ------------------------------------------------------------------------------------ |
| 0        | the Facsal (Pubblico Passeggio), on top of the southern walls: start, heading east   |
| 600      | a hairpin onto Stradone Farnese, Via Caccialupo, Via Scalabrini                      |
| 1475     | Sant'Antonino, Via Chiapponi, Piazza Duomo                                           |
| 1720     | Via XX Settembre and its shops, San Francesco                                        |
| 2080     | Piazza Cavalli: round the horses, between the Gotico and the Governatore             |
| 2200     | Via Cavour, Piazza Cittadella between Palazzo Farnese and the Liceo Gioia            |
| 2560     | Viale Risorgimento (sector 2 from 2590): the porticoes on the right; Piazzale Milano |
| 3110     | the Osteria della Balera on the right, then the northern walls                       |
| 3680     | Porta Borghetto, Via Tramello, the bastion                                           |
| 4555     | Via Campagna, Santa Maria di Campagna, the hospital                                  |
| 4945     | Piazzale Torino (sector 3 from 5020), Via Taverna                                    |
| 5930     | Piazza Borgo: Santa Brigida on the left                                              |
| 6050     | Via Croce, Via San Giovanni, Cantone dei Cavalli, Corso Garibaldi                    |
| 6540     | right at Astrua's palace onto Corso Vittorio Emanuele, its shops wall to wall        |
| 7180     | Sant'Antonino's statue: a hairpin back onto the Facsal                               |

Bots' flying laps, dry: **Hard 146.8 s** (51.8 / 39.5 / 55.5), Medium 148.8 s, Easy 186.1 s, with no wall
touched. Hard is flat out for 82% of the lap (the first lap: 87%).

## How it is made

There is no OpenF1 lap, so no pole to fit a scale to: `CircuitConfig.ownLap` (`01_tools/openf1/circuitsOwn.ts`).

1. `data/piacenza.trace.json`: the lap's middle, [lat, lon], traced on OSM's streets and centred between
   the house fronts; the corners in the squares and roundabouts drawn on real open ground (aerial
   photographs, only looked at: not in the repo).
2. `ownLap.ts piacenza`: the trace → the profile and centreline the other tools read.
3. `scenery.ts piacenza [--fetch]`, `layout.ts`, `terrain.ts`: as for every circuit. The heights are the
   land's under the road (`landRoad` in `elevation.ts`), smoothed: no car measured them.
4. The pit lane (`ownPitLane.ts`): 413 m on the left of the Facsal, 8 m beyond the asphalt, 60 km/h.

`calibrate.ts` and `difficulty.ts` need a pole and refuse this circuit.

## The surroundings

- **About 6450 buildings on their real footprints** (OSM), out to 380 m from the lap, under hipped roofs of
  clay tiles (`tiledRoofs`; `scenery/roofs.ts`, `TownRoofs.swift`), cut back along the street where it is
  narrower than the road (`cityTrims`).
- **374 shops by their own names** (OSM's 414 near the lap; the rest had no wall in sight of it), each on its
  building, side by side ([themes.md](themes.md#shop-fronts)). On the Corso, the end of Corso Garibaldi and Via
  XX Settembre the walls between them are windows without a name (159).
- **Everyday landmarks** (`props/piacenzaTown.ts`): Astrua's and Bardini's palace on the corner of the Corso and
  Corso Garibaldi; the three blocks over the porticoes of Viale Risorgimento, their shops inside; the Osteria
  della Balera with its glasshouse, yard, tables under the lights, kiosk, gazebo and old green American car;
  Santa Brigida.
- **Its monuments as props** (`scenery/props/piacenza.ts`, parts in `masonry.ts`), on their real
  footprints: Palazzo Gotico, Palazzo del Governatore, Mochi's two horses, San Francesco, the Duomo,
  Sant'Antonino, San Sisto, Santa Maria di Campagna, Palazzo Farnese, the Liceo Gioia, the hospital, Porta
  Borghetto and its tower, the Dolmen, Sant'Antonino's statue, the monument to the Pontoneers.
- **The Farnese walls** along their real lines (`ramparts`): brick scarp, stone cordon, parapet, over their
  dry moats (`moats`: `withMoats`).
- **Grass** on the paved town (`lawns`): the moats, OSM's parks and gardens, the fields to the north, cut
  along the ground's own triangles (`lawns.ts`, `Lawns.swift`).
- **Rows of planes** (`palmRows` drawn as `trees`: `createPlanes`; `.plane` on the Mac): the Facsal, Via
  Tramello, Viale Risorgimento and others.

New options, all opt-in (the other 25 circuits' files came out identical, byte for byte): `ownLap`, `lawns`, `fields`,
`moats`, `dry`, `treeGap`, `cityGap`, `cityTrims`, `townHeights`, `tightPlaces`, `shops` (tool); `tiledRoofs`, `ground.lawns`,
`ground.depth` (web); `tiledRoofs`, `wallTrees` (Mac); the finishes `brick`, `tiles` and
`vitrine`, the `sign` solid (both).

## What is not the real thing

- **Heights of houses**: OSM has them for few; the others are between 8.5 and 16 m, by footprint.
- **Fronts and heights of the monuments** are modelled by eye. Known: the Gotico's five arches by three, its
  marble and brick, the Duomo's 71 m bell tower. The others' heights are estimates.
- **The walls' height and the moats' depth** are estimates (the DEM's cells are too coarse).
- **House fronts** are the game's shared facades in Piacenza's colours.
- **Shops**: names, trades and places are OSM's, as old as its map (Astrua, there since December 2024, and the
  Osteria are ours). Their signs' colours and windows are by trade, not the real ones; a shop OSM gives
  no name has its trade's ("Abbigliamento").
- **Astrua's and Bardini's palace**: the right corner and footprint; its front is by eye (no photograph found).
- **The porticoes**: the middle block (the former Camuzzi site) follows its architects' pictures; that the
  blocks south and north of it stand on porticoes too, and how they look, is a guess.
- **The Osteria**: footprint, glasshouse, yard and garden from its own photographs and the aerial one; the board
  by the road and the number of tables are ours. **Santa Brigida**: from photographs, sizes by eye.
- **The streets are wider**: Via Croce and Cantone dei Cavalli are about 4 m wide, the road at least 8. The
  houses are cut back to 0.4 m behind the barrier; the few with no room left are left out.
- **Chicanes, run-offs, kerbs, pit lane, stands** are the game's. Some monuments nearest the road were
  moved a few metres back to clear it.
- **The Po** is left out: it can't be seen from the lap.

## Sources

OpenStreetMap (© contributors, ODbL); [Astrua](https://www.astrua.com/it/sedi-astrua-boutiques-piacenza) (address, opening);
[the Osteria](https://scopripiacenza.it/it/operatori/dove-mangiare-trattorie-osteria-della-balera);
[the former Camuzzi site](https://www.niiprogetti.it/un-comparto-residenziale-nellarea-ex-camuzzi-a-piacenza/);
Santa Brigida's photographs on Wikimedia Commons.
