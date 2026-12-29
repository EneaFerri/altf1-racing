# Elevation (Phase 3)

**Every circuit has its real heights** (owner, 2026-12-23: [all 25](#every-circuit-2-4m)), in single
player and in every online mode. Built in Phase 3 as "Monaco v2" beside the flat Monaco; since step
2.4b it is the only Monaco (the flat one removed, v2 renamed: below). The Test Ring, the tests' own
track, stays flat. Plan and status: [roadmap.md](roadmap.md#phase-3--elevation-monaco-v2-).
Below, "Monaco v2" and "flat Monaco" are the names of the time.

## Data

| What            | Source                                                                                                               | Notes                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Track heights   | OpenF1 `location.z` (decimetres), the pole lap we already use for x/y                                                | F1's own positioning, map-matched like x/y. Its zero is arbitrary. Monaco 2025 pole lap: z 476–895 dm, **41.9 m** of height difference |
| Published check | 41.8 m of rise and fall over the lap ([lightsoutblog](https://www.lightsoutblog.com/the-jewel-in-the-crown-monaco/)) | Matches OpenF1                                                                                                                         |
| Land            | EU-DEM 25 m via [OpenTopoData](https://www.opentopodata.org) (`eudem25m`); outside Europe SRTM 30 m (`srtm30m`)      | Free: ≤ 100 points per call, 1 call/s. Null over the sea (→ 0). Casino square ~50 m                                                    |

**Alignment**: OpenF1's z has its own zero. By default it is shifted by the median difference to
the DEM along the track (that is what the 3a report below shows). Monaco v2 instead sets its lowest
point, the harbour front, at **2.5 m** above the sea, on its quay (`lowestHeight`, owner's choice:
the median put it at 8.5 m, 6 m above the pontoons, where the DEM's coast cells mix road and sea).
That gives Casino 44.0 m, the start line 5.1 m. The track keeps OpenF1's shape of heights: it is
the road the cars drive; the DEM's 25 m cells smooth the town's steep streets.

## Design

- **Real heights** (owner, after trying the real gradients in 3c: "too much"): the heights in real
  metres, 41.6 m of height difference, not × the circuit's `scale`. The track is 1.133 × longer
  than the real one, so its gradients are that much gentler (steepest 8.8% instead of 10%).
- **Model**: `TrackPoint.height` (optional) → each sample's `height` and `grade` (dh/ds), returned
  by `locateOnTrack`. The simulation stays 2D: the height only adds the slope force.
- **Slope force** (owner: "real, but it must not weigh too much"): along the car's heading,
  −g · `SLOPE_PARAMS.factor` · grade, the factor in `config/` (starts at 0.5) and in the F2 panel.
- **Flat tracks bit-identical**: no heights means grade 0 and no extra term at all; every existing
  test stays unchanged, and a test checks it.
- **Bot**: its speed profile includes the grade (longer braking downhill, slower acceleration
  uphill).
- **Monaco v2**: a `CIRCUITS` entry reusing Monaco's data, with elevation, its own scale calibrated
  on the pole (1:09.954, Hard bot), in `TRACKS` only (single player). Since 2.4b simply Monaco.
- **View**: every track part at its sample's height; the car's height and pitch from the slope; the
  cameras follow. The terrain mesh comes from the DEM, blended into the track's edges and run-off;
  props stand on `groundHeight(x, z)`; the sea, piers and yachts stay at 0; the tunnel follows the
  track.

## Pipeline (3a ✅)

In `01_tools/openf1/` (its [README](../01_tools/openf1/README.md)):

1. `fetch.ts <id> --no-osm`: the OpenF1 pole lap again, now with `z`. `--no-osm` leaves the
   committed OSM centreline as it is, so the shape can't move. For Monaco the lap, speed and x/y
   came back identical.
2. `profile.ts`: `heights` per station (the car's z at the moment it passed, averaged over ±15 m:
   positions come ~20 m apart). Only when the data has z. For Monaco the profile is identical
   otherwise, and flat Monaco's layout is unchanged.
3. `terrain.ts <id> [--fetch]` (with `--import ./01_tools/resolveTs.ts`): the land's grid at the DEM's own step (`CircuitConfig.dem`: EU-DEM 25 m by default, SRTM 30 m for São Paulo; `demOf` in `elevation.ts`), 400 m around the centreline (Monaco:
   72 × 63 points, 46 calls), in `data/<id>.terrain.json` (committed). Then `alignHeights`
   (`elevation.ts`): OpenF1's heights + the median gap to the land under the stations. It prints
   the report below and writes `preview/<id>-elevation.png`: black the track, grey the land above
   it, yellow the sector starts.

## Measured: Monaco (3a)

| What                    | Value                                              | Reference                                                                                        |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Height difference       | 41.5 m (raw OpenF1 z: 41.9 m)                      | 41.8 m published ([lightsoutblog](https://www.lightsoutblog.com/the-jewel-in-the-crown-monaco/)) |
| Highest point           | 50.1 m at 870 m, Casino                            | EU-DEM at Casino square: 50.4 m                                                                  |
| Lowest point            | 8.5 m at 2696 m, Piscine exit (turns 15–16)        | the harbour front                                                                                |
| Start line              | 11.1 m                                             |                                                                                                  |
| Steepest climb (50 m)   | +9.2 % from 340 m, Beau Rivage                     |                                                                                                  |
| Steepest descent (50 m) | −8.3 % from 1275 m, Mirabeau Bas (towards Portier) |                                                                                                  |
| Under the land          | 225 m from 1625 m, the tunnel                      |                                                                                                  |
| OpenF1 → sea level      | −39.2 m                                            |                                                                                                  |

The profile follows the real lap: the climb from Sainte Dévote to Casino, the descent through
Mirabeau and the hairpin to Portier, the tunnel and the harbour front nearly flat, the dip at the
Nouvelle Chicane, a small rise at La Rascasse. The DEM under the road is noisy (its 25 m cells mix
road, cliffs, buildings and sea), so **the track keeps OpenF1's heights**. The DEM only gives the
land around it, and 3d blends the two near the track.

## Model (3b ✅)

- **Track**: `TrackPoint.height` (optional) → `TrackSample.height` (Catmull-Rom through the
  points' heights, so the grade changes smoothly) and `grade` (rise over the samples either
  side); `Track.elevated` when the points have heights; `locateOnTrack` returns `height` and
  `grade`. Without heights everything is 0 and nothing changes.
- **Slope force**: [physics.md](physics.md#slope). `SLOPE_PARAMS`
  (`config/slope.ts`): gravity 9.81, `factor` 0.5; `SimContext.slopeParams` (left out:
  `SLOPE_PARAMS`), live in single player (F2 → Slope).
- **Bot**: its braking pass plans with `brakeUse · brakeDecel + g · factor · grade` (less
  downhill, more uphill, never under a quarter of it); `buildBotPlan(..., slope)`.
- **Tests**: flat tracks give exactly the same race whatever the slope settings, and so does a
  track whose heights are all 0; a climb slows the car and a descent speeds it up; a car pulls
  away from rest on a climb and the brake holds it there; the bot laps Monaco v2 cleanly on every
  level, Hard in the pole time.

### Monaco v2 (now `layouts/monaco.ts`, generated)

A `CIRCUITS` entry built on Monaco's data (`data: 'monaco'`, `elevation: true`): the same shape,
widths and limits, its heights from `elevationOf` (aligned profile) in real metres: 8.5–50.1 m,
steepest grade 8.8% (first built × scale: 9.7–56.7 m, 10%; the owner found it too much). Single
player only; `TRACKS` from 3c.

Calibration: the scale stays **1.133** (the Hard bot laps in 70.02 s, +0.1% on the pole; it was
70.03 s with the scaled heights; the speeds measured below are from those). Over a
closed lap the climb's loss comes back on the descents. Hard bot, flat Monaco vs Monaco v2:

| Measure                   | Monaco (flat)         | v2, factor 0.5        | v2, factor 1 |
| ------------------------- | --------------------- | --------------------- | ------------ |
| Lap (s)                   | 70.05                 | 70.03                 | 70.05        |
| Sectors (s)               | 19.22 / 32.05 / 18.78 | 19.30 / 31.97 / 18.77 |              |
| Top of the climb (km/h)   | 262                   | 259                   | 254          |
| Down to Mirabeau (km/h)   | 233                   | 234                   | 236          |
| Braking for Mirabeau from | 1017 m                | 1014 m                | 1013 m       |

So the slope is mild, as asked: a few km/h on the climb and a few metres of braking. The factor is
for the owner to try in 3c (F2).

## View (3c ✅)

- **Track**: every strip (`ribbon`: asphalt, lines, kerbs, gravel) at its sample's height + its
  layer offset; walls from each end's sample height; start line, grid boxes (each corner at the
  road's height) and sector gantries lifted, the painted lines raised by half their depth × the
  grade so the slope never hides them. On an elevated track a grass strip covers the run-off up
  to the walls (`Y_RUNOFF`), since the ground lies under the road there.
- **Ground** (`scenery/ground.ts`, pure, tested): `trackGroundHeight`: inside the walls the
  road's height − 0.5 m (`GROUND_DROP`); beyond them the lap's heights weighted by 1 / distance⁴,
  continuous everywhere (steep only where Monaco is: up to ~38° between the Casino and the
  stretches below). `SceneView` builds an 8 m grid of it 400 m round the track (~49 000 heights,
  ~50 ms) over a flat square 3 m below the lowest point. 3d replaces the far ground with the land.
- **Car**: `CarPose.y` and `pitch` (`onRoad` in `SceneView`: the road's height under the car and
  atan(grade · cos(heading vs. track))); `CarView` turns yaw, then pitch, then roll (`'YXZ'`: with
  no pitch the same as before). The ghost too.
- **Cameras**: the chase camera and the driver's eye at `y` + their usual heights; the driver's
  view tilts with the car (the other way looking back).
- **Monaco v2 in single player**: in `TRACKS` (the track menu); online since 3f (below). Theme
  then `themes/monacoV2.ts`: Monaco's look and walls, no scenery until 3d.
- **Flat tracks** draw exactly as before: every height is 0 and the ground is the flat square.

Fixed after the owner's 3c test: after the Grand Hotel hairpin (Mirabeau Bas) the ground rose up
to 4.5 m above the road (an 8 m ground triangle joining a point under the low stretch to one by a
higher stretch crosses the low one's edge), with smaller spots by the tunnel. `settleUnderRoad`
now checks the road and its run-off every ~1.5 m and lowers the ground's triangles wherever they
rise above it; the grid is built once (`elevatedGround`) and drawn with the same triangles.
With the theme's `groundUnderRoutes` (São Paulo) it settles under the routes too: the Grand Prix's
pit lane ([pitlane.md](pitlane.md#results)).

## Terrain and town (3d ✅)

- **Land** (`terrain.ts`, for a circuit with elevation): the EU-DEM grid resampled into game
  coordinates, 12.5 m cells, 500 m round the track, the sea (no land in the DEM) at −3 m, written
  as the generated `themes/<id>Land.ts` (`monacoLand.ts`). **EU-DEM is a surface model**: in a town its cells
  count the roofs (22–29 m along the start straight, where the road is at 5–15 m). So it is
  turned into bare ground by a **morphological opening** (the lowest height within 40 m, then the
  highest of those lows): blobs the size of buildings go, the hills stay. From the harbour to
  222 m on the slopes above the town.
- **Ground** (`landGroundHeight` in `scenery/ground.ts`): under the road and its run-off, the road
  less 0.5 m; past the walls the road's heights around up to 40 m, then blending into the land up
  to 200 m (near the track Monaco's streets run at its levels: a better ground than the DEM);
  inside OSM's sea polygons, −3 m: the coast becomes a quay wall. Settled under the road, drawn
  on an 8 m grid (~49 000 points, ~240 ms), paving tinted green-grey from 55 to 95 m up (the
  slopes of the Moyenne Corniche).
- **On the ground** (`scenery/onGround.ts`; flat tracks never pass there): grandstands and pit
  buildings on the lowest ground under their box; the pit lane and pools draped vertex by vertex;
  palms and pines each on the ground under it; every building from the lowest ground under its
  footprint and **at least a floor (3.2 m) above its uphill side**: Monaco's buildings are built
  into the slopes (without it 30 of 301, between two stretches at different heights, ended under
  the ground); those on the tunnel's roof from the road under them (+ 8 m, as on flat Monaco);
  the Casino and the chapel the same. The tunnel follows the road. The sea, pontoons and yachts
  stay at sea level.
- **Theme** (`themes/monaco.ts`): Monaco's scenery and look with `groundHeight` from the land.
- **Tests** (`themes/monaco.test.ts`): the land climbs from the sea to over 100 m; the ground
  stays under the road and its run-off; the sea floor lies under the water past the quays; no
  building floats or ends under the ground.

## Online (3f ✅)

After the owner's test (3e: approved, slope factor 0.5), Monaco v2 is in `GP_TRACKS`: the server
opens its rooms in every mode (Free practice, Time trial, Grand Prix) and the circuit menu lists
it. Nothing else changes online: the server's rooms and the client's prediction both build the
track from the same definition and step it with the same `stepGame` and `SLOPE_PARAMS` (the F2
panel exists in single player only), so the prediction stays exact. The view already follows the
heights (cars, ghost, cameras, ground, town); the nickname tags now float over the car's height
(`NameTag.update(x, y, z, …)`).

## One Monaco (2.4b ✅)

Owner's choice (2026-11-17): only the Monaco with heights stays, named **Monaco**. The flat
Monaco's layout and theme are gone; `CIRCUITS` has one `monaco` entry with `elevation: true` and
`lowestHeight: 2.5` (the `data` field, used only by v2 to borrow Monaco's data, removed). The
regenerated `layouts/monaco.ts` and `themes/monacoLand.ts` are identical to v2's but for the names;
scale 1.133. Online: protocol v14 (the name "Monaco" now means the elevated track), and the server's
lap records moved: v2's renamed Monaco (flat Monaco had none).

## São Paulo (2.4e)

The second elevated circuit, the same pipeline. **EU-DEM covers Europe only**: São Paulo's land
comes from **SRTM 30 m** (NASA, public domain, via OpenTopoData's `srtm30m`; `dem: 'srtm30m'` in
`circuits.ts`). Heights aligned by the median gap to the land (no `lowestHeight`): OpenF1 + 6.0 m.

| What                    | Value                                               | Reference                                          |
| ----------------------- | --------------------------------------------------- | -------------------------------------------------- |
| Height difference       | 43.0 m                                              | ~40–43 m, the figure commonly cited for Interlagos |
| Highest point           | 787.9 m at 265 m, braking for the Senna S           | the top of the start straight                      |
| Lowest point            | 744.9 m at 1544 m, turn 5                           | the bottom of the infield, by the lake             |
| Start line              | 783.3 m                                             |                                                    |
| Steepest climb (50 m)   | +10.1 % from 3393 m, Subida dos Boxes               |                                                    |
| Steepest descent (50 m) | −13.6 % from 355 m, Senna S                         |                                                    |
| Under the land          | 90 m from 560 m, Curva do Sol                       | the cutting on the outside of turn 3               |
| Land for the client     | 170 × 135 heights, 12.5 m apart (`saoPauloLand.ts`) |                                                    |

Real metres, like Monaco: the track is 1.048 × longer than the real one, so its gradients are that
much gentler in the game.

**Lakes on the land** (2.4e.3): the lake beside the Descida do Lago lies at **747.2 m**, the median
of the land along its shore, which SRTM gives from 738 to 753.5 m (its cells count the trees on the
bank): at the lowest point the water lay in a pit up to 15 m deep. Its bed is 2 m under the water
and the bank eases to its level over 30 m (`withLakes`); the lake is ≥ 19.6 m beyond the walls, so
the run-off is untouched. The town's buildings stand on the slopes as Monaco's
([themes.md](themes.md)).

## Baku (2.4f)

The third elevated circuit, on **SRTM 30 m** as São Paulo. Its land lies **under the oceans**: SRTM
gives the Caspian a flat −29 m, and the tool took anything at or under −3 m for sea. A circuit's
own sea level (`seaLevel: -29` in `circuits.ts`, `terrainOf` in `elevation.ts`) moves every height
up by it and turns the sea's cells into no land, so Baku's heights are **metres above the
Caspian**, where its water is drawn (0, as every sea). The other circuits have no `seaLevel`: their
land is as before. Heights aligned by the median gap to the land: OpenF1 + 36.0 m.

| What                    | Value                                           | Reference                      |
| ----------------------- | ----------------------------------------------- | ------------------------------ |
| Height difference       | 26.7 m                                          | the old town's climb           |
| Highest point           | 38.1 m at 3256 m, the top of the old town       | by the old town's upper walls  |
| Lowest point            | 11.3 m at 5841 m, Neftchilar Avenue             | the boulevard by the Caspian   |
| Start line              | 11.5 m                                          |                                |
| Steepest climb (50 m)   | +10.3 % from 2696 m, the old town climb         | turns 9–10, past the castle    |
| Steepest descent (50 m) | −9.5 % from 3731 m, turn 15                     | the drop back to the boulevard |
| Under the land          | 180 m from 855 m, Azadliq Avenue                | SRTM's roofs beside the avenue |
| Land for the client     | 253 × 188 heights, 12.5 m apart (`bakuLand.ts`) |                                |

## Miami's chicane (2.4k)

Miami is all but level (its land since 2.4m: 3.8 m over the lap) but for its turn 14–15 chicane: the
track climbs
11 ft (3.35 m, [Autosport](https://www.autosport.com/f1/news/why-miamis-necessary-evil-f1-chicane-wont-be-a-2023-easy-fix/10304178/))
to cross the southbound access ramp of the Florida Turnpike on a bridge, a blind crest, then dips
under the Turnpike's two overpasses onto the back straight. The pole lap's z shows it: +3 m at
3450–3460 m, a plateau to 3550 m, level again at 3600 m (and −0.5 m under the overpasses).

`CircuitConfig.crest` (an opt-in option of the tool, `crestHeights` in `elevation.ts`): over its
stretch (3340–3610 m) the road runs level between its two ends, the profile's own rise on top,
smoothed (two passes of a 5-station mean), then scaled so the highest is the published 3.35 m. The
land stays level under it: it is a bridge (the dip under the overpasses is left out, it would put the
road under the ground). Never steeper than 8% (`layouts/index.test.ts`).

- **Web**: the ground follows the road's heights there: the crest is a small bank.
- **Mac**: **the bridge** (`MiamiScenery.addMiamiBridge`): the raised stretch walled in concrete
  down to the ground on both sides behind its barriers, open where the access road passes under the
  crest (the deck's girders and underside, an abutment at either end of the opening), and the road,
  two lanes with their lines, square across under it as far as the other stretches allow.

## Spa-Francorchamps (2.4i)

The fourth elevated circuit, on **EU-DEM 25 m** (Europe) as Monaco. Heights aligned by the median
gap to the land: OpenF1 + 4.2 m.

| What                    | Value                                          | Reference                                           |
| ----------------------- | ---------------------------------------------- | --------------------------------------------------- |
| Height difference       | 102.3 m                                        | ~102 m, the figure commonly cited for Spa           |
| Highest point           | 472.0 m at 2584 m, past Les Combes             | the top of the lap, by Malmedy                      |
| Lowest point            | 369.8 m at 5094 m, Paul Frère                  | the bottom of the descent to Stavelot               |
| Start line              | 418.1 m                                        |                                                     |
| Steepest climb (50 m)   | +14.5 % from 1115 m, Raidillon                 | Eau Rouge and Raidillon, the lap's famous climb     |
| Steepest descent (50 m) | −8.7 % from 3319 m, from Speaker's Corner      | down to Pouhon                                      |
| Under the land          | 405 m from 6274 m, braking for the chicane     | EU-DEM counts the forest's canopy (a surface model) |
| Land for the client     | 225 × 188 heights, 12.5 m apart (`spaLand.ts`) |                                                     |

Real metres, like the others: the track is 0.858 × the real one, so its gradients are a little
steeper in the game (Raidillon ~17%).

<a id="every-circuit-2-4m"></a>

## Every circuit (2.4m)

Owner (2026-12-23): "check all the new circuits' altitude; verify and apply every height to every
circuit". The nine circuits left flat (Monza, Barcelona, Mexico City, Singapore, Las Vegas, Jeddah,
Lusail, Silverstone, Miami) and four of the 2026 ones (Melbourne, Shanghai, Montréal, Yas Marina) got
their heights with the same pipeline: the pole lap's z laid on the land, EU-DEM 25 m in Europe, SRTM
30 m elsewhere. All in real metres; places are game metres from the start line; grades over 50 m.

| Circuit           | Land   | Ours    | Published   | Steepest climb   | Steepest descent |
| ----------------- | ------ | ------- | ----------- | ---------------- | ---------------- |
| Monza             | EU-DEM | 12.4 m  | 12.8 m      | +1.9% at 3246 m  | -2.8% at 2994 m  |
| Barcelona         | EU-DEM | 29.9 m  | nearly 30 m | +7.1% at 2422 m  | -6.6% at 1994 m  |
| Monaco            | EU-DEM | 41.5 m  | 41.8 m      | +8.6% at 392 m   | -8.3% at 1420 m  |
| Mexico City       | SRTM   | 2.7 m   | –           | +0.9% at 3854 m  | -1.3% at 3474 m  |
| Singapore         | SRTM   | 5.3 m   | –           | +3.5% at 2886 m  | -2.6% at 3242 m  |
| Las Vegas         | SRTM   | 16.1 m  | –           | +1.6% at 2340 m  | -3.1% at 5610 m  |
| São Paulo         | SRTM   | 43.0 m  | 43 m        | +10.8% at 3249 m | -13.2% at 364 m  |
| Baku              | SRTM   | 26.7 m  | 26.8 m      | +10.3% at 2676 m | -9.7% at 3698 m  |
| Jeddah            | SRTM   | 2.3 m   | –           | +1.9% at 1335 m  | -1.7% at 1185 m  |
| Lusail            | SRTM   | 4.2 m   | ~5 m        | +1.1% at 1646 m  | -1.4% at 4547 m  |
| Spa-Francorchamps | EU-DEM | 102.3 m | 102.2 m     | +16.3% at 1008 m | -9.7% at 2986 m  |
| Silverstone       | EU-DEM | 11.3 m  | –           | +2.3% at 4296 m  | -4.1% at 4582 m  |
| Miami             | SRTM   | 3.8 m   | –           | +5.3% at 3212 m  | -3.3% at 3380 m  |
| Melbourne         | SRTM   | 2.4 m   | 2.6 m       | +1.1% at 1026 m  | -0.8% at 3539 m  |
| Shanghai          | SRTM   | 7.1 m   | 7.4 m       | +3.5% at 514 m   | -6.7% at 784 m   |
| Suzuka            | SRTM   | 40.2 m  | 40.4 m      | +8.0% at 1580 m  | -8.7% at 3708 m  |
| Sakhir            | SRTM   | 16.5 m  | –           | +3.7% at 3628 m  | -6.0% at 2032 m  |
| Sepang            | SRTM   | 21.6 m  | 22 m        | +5.6% at 3012 m  | -6.1% at 832 m   |
| Montréal          | SRTM   | 5.2 m   | 5.2 m       | +3.9% at 378 m   | -4.2% at 740 m   |
| Spielberg         | EU-DEM | 63.4 m  | 63.5 m      | +15.5% at 1100 m | -10.4% at 2374 m |
| Hungaroring       | EU-DEM | 34.8 m  | –           | +6.6% at 1524 m  | -8.1% at 1096 m  |
| Zandvoort         | EU-DEM | 8.9 m   | –           | +7.8% at 770 m   | -6.4% at 952 m   |
| Madrid            | EU-DEM | 24.5 m  | –           | +8.4% at 1716 m  | -5.8% at 1880 m  |
| Austin            | SRTM   | 30.1 m  | 30.9 m      | +14.8% at 500 m  | -12.9% at 646 m  |
| Yas Marina        | SRTM   | 11.0 m  | 10.7 m      | +5.0% at 604 m   | -4.1% at 904 m   |

**Published**: Formula 1's own list of the circuits' elevation changes (2016,
[formula1.com](https://www.formula1.com/en/latest/article/highs-and-lows-which-f1-track-has-the-most-elevation-changes-.7I9JEcBw3R2AqXbnJ6hyvc)),
"nearly 30 m" for Barcelona and ~5 m for Lusail from [flowracers.com](https://flowracers.com/blog/are-f1-tracks-flat/).
– : no figure found to check ours against (Mexico City, Singapore, Las Vegas, Jeddah, Silverstone, Miami,
Sakhir, Hungaroring, Zandvoort, Madrid).

- **By the sea** (Singapore, Jeddah, Yas Marina) the lowest point stands 2–2.5 m over the water
  (`lowestHeight`), clear of SRTM's metre of noise on the quays.
- **High up** (Mexico City, Las Vegas) heights are measured from the plain's own (`datum`), so what
  is drawn at 0 (the far mountains) stands on it.
- **Lap times** do not change: the Hard bot stays within 0.4% of the poles with the scales as they
  were ([circuits.md](circuits.md#as-the-real-ones-24p)).
- **Banking**: Zandvoort's two banked corners are tilted ([track.md](track.md#banking)); Madrid's and
  Jeddah's are still level across.
- Suzuka's bridge is set by hand (`crossing.rise`, 6.2 m): [track.md](track.md#crossings).
- The **pit lanes** lie level with the road beside them: [pitlane.md](pitlane.md#level-with-the-road-2-4m).
- Online: protocol v20, the same circuits with other heights (v21: Zandvoort's banking, the new Monza; v22: the twelve new circuits' corners and run-offs; v23: the first thirteen's; v24–v26: Jeddah's real shape, its road out to the walls, its real kerbs).

Piacenza (2.4r) has no lap to take z from: its road follows the land (EU-DEM), smoothed (`landRoad`), 15.7 m between
its ends, +2.4% / −5.3% at the steepest.

Città Studi (2.4x) follows the land too, from Regione Lombardia's 5 m terrain model (`dtm5lombardia`): 115.9–118.8 m. Its
`dip` takes the road 5 m under the streets, 11.7% at the steepest; the streets above keep their own height
([cittaStudi.md](cittaStudi.md#how-it-is-made)).
