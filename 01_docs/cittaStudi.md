# Città Studi (2.4x)

Owner (2026-12-28): "study the map of Città Studi in Milan, the Politecnico di Milano's above all, and make me a new
circuit through Città Studi, among the Politecnico's buildings in its main campus, in the tunnel from Building 2 to the
Trifoglio, then out and on to Buildings 25 and 26, and back round. Work it out yourself. Recreate the surroundings
realistically, everything must be equal to reality", and "check that the photographs are from 2023 on". The second
circuit of our own, after [Piacenza](piacenza.md): real streets, real size (scale 1), never raced. Web, server and Mac.

## The lap

3122 m, 8–11 m wide, 16 corners; the streets between 115.9 and 118.8 m, the Trifoglio's court at 112.9 m.

| From (m) | Where                                                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------- |
| 0        | Via Celoria beside the Giuriati, heading west: start, the pits on the right                              |
| 380      | right onto Piazza Leonardo da Vinci, the Rettorato's front ahead                                         |
| 480      | right into Viale Franchi Maggi, between the Rettorato and Building 3                                     |
| 600      | left into Viale Fratelli Palli, left into Viale Tonolini (655)                                           |
| 680      | right, down the ramp between Building 2 and the Acquario                                                 |
| 755      | **the tunnel** under Via Bonardi, its street and trams above                                             |
| 790      | the court: left along the Trifoglio (820), a hairpin round Building 12 (850), up the ramp by Building 11 |
| 890      | right onto Via Bonardi (sector 2 from 948), right into Via Ampère                                        |
| 1160     | right into Via Pacini, right into Via Ponzio (1450): Santa Monica                                        |
| 1765     | left into Via Bassini beside its trams, Building 41                                                      |
| 2040     | sector 3; right into Via Clericetti (2215), past Buildings 22 and 23                                     |
| 2590     | **Building 25** on the right, the Besta institute                                                        |
| 2740     | right into the drive north of **Building 26**                                                            |
| 2820     | right into Via Golgi, left into Via Celoria (2910)                                                       |

Bots' flying laps, dry: **Hard 66.1 s** (21.7 / 22.4 / 22.1), Medium 67.0 s, Easy 84.5 s, no wall touched. Hard is flat
out for 79% of the lap, from 69 km/h (round Building 12) to 268 km/h.

## How it is made

As [Piacenza](piacenza.md#how-it-is-made): `ownLap` in `01_tools/openf1/circuitsOwn.ts`, traced in
`data/cittaStudi.trace.json`, then `ownLap.ts`, `scenery.ts`, `layout.ts`, `terrain.ts`. New, all opt-in:

- **`dem: 'dtm5lombardia'`**: the land from Regione Lombardia's terrain model (5 m cells, bare ground). EU-DEM counts
  the buildings and trees, metres off in a town as flat as this.
- **`dip`**: a stretch of the road under the streets (`marks`: metres of the lap, metres down) and its `courts`, open to the
  sky. The streets keep their level over it: `withSunken` (`scenery/ground.ts`), `Ground.withCourts` (Mac), on a ground
  grid of 4 m (`groundCell`), for the ramps run half a metre from the walls.
- **`treeLines`**: the avenues' trees in rows, where OSM has none; **`roofs`**: tiled or flat, building by building, read off
  the aerial photograph into `data/cittaStudi.roofs.json` (375 of 955 are tiled).
- **`facades`** (web; the Mac's look had it): the town's own walls and shutters. **`fineRoad`** (props, both): the road and
  kerbs cut finely across, or they cut through each other round Building 12, a tight bend on a ramp.

The pit lane is laid as Piacenza's: 395 m on the right of Via Celoria, 60 km/h. No other circuit changed: their exported files
came out identical, byte for byte.

## The surroundings

- **955 buildings on their real footprints**, 85 shops by their own names, 1293 trees (OSM's own and the rows).
- **The campus** (`props/cittaStudiCampus.ts`): the Rettorato's front of 1927 (doors, niches with their statues,
  pilasters, "1863 POLITECNICO DI MILANO", obelisks, the three flags), Buildings 2 to 9 with their arched windows, balustrades and
  tiled roofs, the long modern blocks under solar panels, Building 4's brick chimney and water tank, the Fantoli
  laboratory, the covered ways.
- **Under Via Bonardi and round the court** (`props/cittaStudiBonardi.ts`): the ramp with the Acquario's glass front, the footbridge
  and the PoliDistrict canteens at their real level (OSM: −1, checked in April 2026), the tunnel, the street with its trams on it,
  the Trifoglio, Building 16A "Labora" and its canopies, 11, 12, 14 (the Nave), 15, 16B, 16C.
- **The rest** (`props/cittaStudiEast.ts`): Buildings 19 to 26 and 41 ("Ebony"), the Giuriati's athletics track behind the
  pits, Santa Monica, San Pio X, the Romano pool, the Besta, Via Bassini's tram line with a yellow tram of 1928.
- **No grandstands**: these streets have none.

## What is not the real thing

- **The tunnel is a footway**. Its place, length and direction are the real ones. Its pillars stand along both sides, not in one row
  down the middle; the road and the court lie 5.0 m under the street (3.3 m in reality), or the cars and the camera would not fit. **No
  public photograph of its inside from 2023 on was found**: white walls, square pillars and lamps are as in
  photographs of September 2020; the boards over its mouths are ours.
- **The campus's drives are narrower** than the road: the Acquario is cut back about 5 m, Buildings 11, 12 and 13 by a metre at most.
  The kiosk on Via Ampère and three trees by the court's canopy are left out. The road covers one of the two tram tracks on Via Bonardi's west end and on Via
  Bassini, and the northern row of trees on parts of Via Celoria and Via Bassini.
- **Buildings 25 and 26**: footprints, floors and roofs are real (OSM, the 2025 aerial); **no dated photograph of
  their fronts was found**, so their walls are an estimate.
- **Heights**: OSM's floors where it has them; the others are estimates, 14 to 22 m. Monuments' heights are by eye. The Rettorato's
  statues, San Pio X's porch and the like are simplified.
- **House fronts** are the game's shared facades in the town's colours; shop signs' colours are by trade.
- **Barriers, kerbs, run-offs, pit lane and garages** are the game's; the trees where the garages stand were moved.

## Sources and their dates

Only pictures dated 2023 or later decided how things look (owner). They were only looked at: none is in the repo or the game.

| Source                                                                                                                                                                                                                                                                                                                   | Date                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| OpenStreetMap (© contributors, ODbL)                                                                                                                                                                                                                                                                                     | data of 28–29 December 2026                                  |
| Aerial photograph (Esri World Imagery, Vantor)                                                                                                                                                                                                                                                                           | 16 August 2025 (campus), 31 August 2025 (east)               |
| Wikimedia Commons: the Rettorato                                                                                                                                                                                                                                                                                         | 29 October 2025, 29 June 2026                                |
| … Building 3, its garden and covered way                                                                                                                                                                                                                                                                                 | 14 May and 8 July 2024, 8 July 2025                          |
| … the view over Città Studi (the houses' colours)                                                                                                                                                                                                                                                                        | 8 July 2025                                                  |
| … Building 41                                                                                                                                                                                                                                                                                                            | 5 December 2025                                              |
| … San Pio X; Santa Monica; the Romano pool                                                                                                                                                                                                                                                                               | 15 July 2026; February and September 2024; 21 September 2023 |
| Panoramax: Building 4 and its chimney                                                                                                                                                                                                                                                                                    | 4 March 2026                                                 |
| Politecnico: [study spaces](https://dynamicpoli.polimi.it/fileadmin/user_upload/Il-Politecnico/architettura/commissioni-spazi/Commissione_Spazi_Studio_compressed.pdf), [work spaces](https://www.polimi.it/fileadmin/user_upload/Il-Politecnico/architettura/commissioni-spazi/Commissione_Spazi_Lavoro_compressed.pdf) | March 2026                                                   |

Without a certain date, used only where they agree with those: the architects' pages on the Bonardi campus
([Mateng](https://mateng.it/work/campus-bonardi-milan/),
[Politecnico](https://www.polimi.it/en/the-politecnico/architectures-at-politecnico-di-milano/bonardi-campus)). Older than 2023, for the
tunnel's inside alone: [Urbanfile, September 2020](https://blog.urbanfile.org/2020/09/28/milano-citta-studi-cantiere-politecnico-fine-settembre-2020/). Not
photographs: Regione Lombardia's terrain model, 5 m cells (2015 edition).
