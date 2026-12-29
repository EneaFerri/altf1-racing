# Track themes & scenery

How a track _looks_: sky, light, ground, asphalt, kerbs, walls and the props around it. View only:
the simulation never sees a theme. Code in `01_packages/client/src/view/themes/` and
`01_packages/client/src/view/scenery/`.

## Theme system

- `themes/theme.ts`: the `TrackTheme` interface and `loadTheme(trackName)` (a dynamic import per
  theme: the generated scenery stays out of the first download). Every circuit of the game
  (`GP_TRACKS`: **Monza**, **Barcelona**, **Monaco**, **Mexico City**, **Singapore**, **Las Vegas**
  and **São Paulo**) has its own theme; `loadTheme` throws for any other name. Kruncar and the
  Test Ring's classic look were removed with those maps (step M.1).
- `SceneView` reads the theme for sky colour, fog, camera far plane (`viewDistance`), hemisphere light
  plus an optional directional "sun", the ground (texture, tile size, margin past the track; the
  ground is centred on the track's bounds) and adds the theme's scenery.
- `createTrackView` draws every road (main loop and branches). Kerbs, edge lines and gravel appear
  only where the physics puts them on that road (`locateOnTrack(...).route`), so no kerb crosses the
  mouth of the other road at a fork. It reads asphalt texture, kerb colours and block length, where the white edge line
  sits (`edgeLineInset`) and the wall style per wall segment:
  `tyres`, `fence` (wooden rails on posts, see-through), `concrete` (grey wall with a
  chain-link fence on top), `armco` (steel guard rail on posts, see-through), `armcoFence` (armco
  with a 3.3 m catch fence on top: the street circuit). The physics wall is the same whatever the
  style.
- **Starting grid** (`gridBoxes`, step 2.3a): real circuits (`realCircuitTheme`) paint `GRID_SLOTS`
  (20) F1-style boxes, one at each `gridSlot` where cars spawn: a white line across just in front of
  the nose and a short tick down each side, open at the back.
- The ground is split into 50 m cells: one huge quad loses depth precision near the camera and
  hid the track's surfaces just above it (seen first at Monaco).
- Props are built once per track by `theme.scenery(track)`.

## Real circuits: scenery from OpenStreetMap

The real circuits' surroundings come from OSM, like their shape ([circuits.md](circuits.md)).
`01_tools/openf1/scenery.ts <id> [--fetch]` downloads (Overpass) the circuit's grandstands
(`building=grandstand`), buildings within 250 m of the centreline, the relation's `pit_lane` way,
woods (`landuse=forest`, `natural=wood`) and old raceways (`highway=raceway`) into
`data/<id>.scenery.json` (committed, ODbL attribution inside), then writes the **generated**
`themes/<id>Layout.ts` (never edit by hand: change the tool and re-run it).

- **Same frame as the track**: `profile.ts` stores `osmFrame` (the rigid fit of the OSM centreline
  onto the OpenF1 lap) in `data/<id>.json`; every OSM feature goes through it, then through
  `toGame` (orientation and scale, shared with `generate.ts`).
- **Track-relative positions** (`TrackSpot` = lap fraction + metres beyond the wall, + right):
  the game's track is wider than the real one, so stands and buildings are stored relative to the
  wall, not in absolute metres. A footprint is moved out as a whole until its nearest point is
  ≥ 3 m beyond the wall. Its points are located within 200 m (along the lap) of its centre's, so a
  corner never jumps to another stretch passing behind it. Dropped: footprints straddling the
  track, and those that would land closer to another stretch's wall than to their own (3 m, or
  beyond the pit lane on its side): the wider game track can swallow the real room between two
  stretches (e.g. a pit building at Barcelona).
- **Filters**: grandstands shorter than 12 m (kiosks, camera towers) or further than 250 m from the
  real asphalt (a circuit's `standReach`: Mexico City 60 m, its sports park has many) are left
  out, and those a circuit lists in `notStands` (Mexico City: a gym tagged as one).
- **Pit lane** (12 m real, × scale): decorative behind a 1 m pit wall; in the Grand Prix the drivable one ([pitlane.md](pitlane.md)) replaces it. Its ways
  (entry, lane, exit) are joined into one line in the driving direction; each point is located
  near the previous one's station (within 60 m plus the step), so the lane follows one stretch even
  where another runs close on its other side, and points running back are dropped. Only the
  longest run (along the lap) that really is beyond the wall, points and the way between them, is
  kept: where the real lane cuts a corner the wider game track can leave it no room (Monaco's,
  from La Rascasse by the Piscine). Pit buildings are those within 80 m of it, moved out beyond
  its outer edge with the stands beside it; where OSM maps none (Mexico City: only the whole
  paddock) and on town circuits, a row of garages beside the lane instead.
- **Overpass** is often busy: the fetch retries with growing waits (5 s, 10 s, …).
- **Hand-placed grandstands** (`CircuitConfig.stands`: real distance, length, depth, side) where
  OSM has none (temporary stands): the same rules, an error if there's no room.
- **Woods**: absolute polygons in game coordinates, filled with seeded trees.
- **Stadiums** (`CircuitConfig.stadiums`: their OSM ways; Mexico City's Foro Sol and the
  Alfredo Harp Helú ballpark): the OSM grandstands inside a stadium face its field, not the track,
  so they are not trackside stands; a stadium with three or more of them is outlined by their
  convex hull (the ballpark), else by its OSM outline (the Foro Sol). Absolute in game
  coordinates. The client lines each with a **bowl** of tall stands (`bowlPieces` in
  `scenery/placement.ts`, `scenery/stadium.ts`: 18 rows, ~22 m deep, in pieces ≤ 15 m, back on the
  outline, facing in), left out where a piece would not fit beside the track (it runs through the
  Foro Sol) or where a stand or the pits are; no trees inside.
- **Surroundings** (`CircuitConfig.surroundings`, a park circuit: Mexico City, São Paulo): every building
  within `reach` (Mexico City 500 m, São Paulo 400 m) of the centreline, ways and multipolygons, with its OSM height (else
  8 m), and the lakes (`natural=water`), all ≥ 4 m beyond the walls and off the stands, pits and
  stadiums; buildings named in `domes` (Palacio de los Deportes, the velodrome) get a copper dome
  (`createDome` in `scenery/landmarks.ts`), the others `createCity`'s blocks, the lakes
  `createSea`'s water. `north` places the look's `backdrop` by compass. **On the land**
  the buildings stand on the land like Monaco's town (from the lowest ground under
  them, a floor above their uphill side), and each lake lies flat at its own level: the median of
  the land along its shore (`lakeLevel`), its bed 2 m under the water and the bank eased to that
  level over 30 m (`withLakes`, `scenery/ground.ts`, applied by `realCircuitTheme` to the look's
  ground): the DEM's shore is uneven by metres (SRTM counts the trees), its lowest point made a pit.
- **Old oval** (Monza's _sopraelevata_): kept as scenery. Dropped where it runs along the GP track,
  raised on a bridge (8 m deck, 70 m ramps, piers) where it crosses it, banked in its curves
  (≤ 0.45 rad), cut where its deck would touch the GP walls on the ground.

Builders: `scenery/realCircuit.ts` (`createPitLane`, `createOldRaceway`), `createPitBuilding` in
`scenery/buildings.ts`, `polylineRibbon`/`surfaceBetween` in `view/ribbon.ts`.

**`themes/realCircuitTheme.ts`** turns a generated layout (`RealCircuitScenery`) and a look
(`RealCircuitLook`: sky, fog, light, ground, kerbs, tree builder) into a `TrackTheme`, the same for
every real circuit:

- **Stands drawn clear of the track** (`standPieces`, `fitsBeside` in `scenery/placement.ts`): the
  model is a straight box (~10.4 m deep, roof 3 m over its front). Where a stand's box, aligned with
  the track at its middle, would cut into the run-off on a bend (body < 0.5 m beyond the wall, roof
  > 2.5 m over the run-off), it is drawn instead in ~15 m pieces following the track at the
  > footprint's nearest gap; pieces that still don't fit are left out. Today: Monaco's three stands,
  > Barcelona's G, N and T10, Monza's Prima Variante Esterna and Ascari Tre.
- **Props**: the stands, pit buildings, pit lane and old raceways (if any); trees dense in the real
  woods (≤ 400 per wood, 2400 in all) and sparse in the open (500), kept off all of them.
- **Walls**: `concrete` by the stands and the pit lane (15 m past each end), `tyres` where the
  run-off is gravel (with [real run-offs](track.md#real-run-offs): where it is wider than 12 m), the look's `barrier` everywhere else (`armco` by default; `concrete` where
  the real one has concrete walls all round: Singapore, Las Vegas, Baku, Jeddah, Miami, Madrid, Montréal).
- **Town** layers when the layout has them (see below); the look can turn the trees in the open
  off (`parkTrees`).

### Town circuits (`CircuitConfig.town`: Monaco, Singapore, Las Vegas)

Extra OSM layers, absolute in game coordinates (only for town circuits: Monza and Barcelona are
unchanged):

- **City**: every building (ways and multipolygon relations) within 200 m of the centreline
  (`townReach`: Singapore 700 m, its financial district across the bay; Las Vegas 500 m, the
  Strip's hotels), with
  its height (`height`, else `building:levels` × 3.2 m + 1, else by type: house 8, church 16, …,
  18 m), simplified to 0.5 m. Vertices closer than 1.5 m to the wall are pushed out along the
  track's normal (the street canyon stays); dropped where a wall still cuts inside the walls or
  the footprint covers the road with every corner beyond them (Singapore: a building bridging
  Raffles Boulevard; Monaco's committed layout predates the rule and is left as it is: one block
  on the Quai Kennedy would go if it were regenerated), dropped where it straddles the track,
  except **over the tunnel**, where it stands on the roof (`base` = 8 m: the Fairmont), and where
  it would stand on the stands, the pits or the pit lane.
- **Sea**: the coastline chained into lines; OSM draws it with the land on its left, the game's
  z = −y mirrors that, so the water is on the left of the line in game coordinates. Lines are cut
  by a box 700 m around the track and closed along its edges; closed loops are lakes or islands.
  Resampled every 5 m and kept 2 m beyond the wall. **Inland water** (`natural=water`: Singapore's
  Marina Bay, the river) is sea too; where the track crosses it on a bridge the ring is cut into
  one piece per side (`splitAtTrack`): the water is drawn above the asphalt, so it never reaches
  under the road.
- **Piers** (lines or areas) and **pools** at least 1 m beyond the wall; **palms** (OSM tree
  nodes) at least 4 m, never inside a building.
- **Tunnel**: the lap fractions of the relation's ways tagged `tunnel` (the street ways, not only
  `raceway`s); a `building_passage` (a road under a building's bridge: Singapore's Raffles
  Boulevard) is not a tunnel.
- **Landmarks** (`CircuitConfig.landmarks`: name → kind): the building of that name, or the one
  holding an OSM POI of it (else the nearest within 40 m), is marked (`landmark`) and drawn with
  its own model instead of a plain block. A landmark whose own building is left out passes to the
  nearest kept one within 40 m, else stands alone on its POI (a 20 m square base). Monaco: the
  Casino (POI "Casino de Monte Carlo") and the Chapelle Sainte-Dévote (the Hôtel de Paris's
  building is left out by grandstand B). Singapore: the Flyer (alone on its POI: its terminal
  straddles the pits), Marina Bay Sands' three towers (`sands`), the Esplanade's two `durian`s.
  A landmark is never left out for being far, and with `osmWay` it is fetched wherever it is (Las
  Vegas's Stratosphere, 2.5 km up the Strip); a water area may be one too, drawn alone on its
  middle (the Fountains of Bellagio). Las Vegas: the Sphere, Paris's Eiffel Tower, the Fountains
  of Bellagio, the Stratosphere. Baku: the three Flame Towers (`flame`, OSM's "Tower 1–3",
  fetched by `osmWay` 660 m from the track), the Maiden Tower (`maiden`), Government House
  (`government`) and the Carpet Museum (`carpet`).
- **Old town walls** (`CircuitConfig.cityWalls`, placed by hand: OSM maps few of them): a wall's
  centreline 0.5 m behind the game's barrier from `from` to `to` (real m) on its side, a spot
  every 5 m (`<ID>_CITY_WALLS`: name, height, thickness 3 m × scale, path); its footprint keeps
  the town's buildings off it. Baku: Icherisheher's, on the left of the castle section from turn 8
  up to turn 12, 9 m high.
- **Pit garages**: a row of temporary boxes (10 m real deep, ~60 m long) just beyond the pit lane
  where it runs, over its middle (15% at each end are entry and exit), shallower where another
  stretch is close behind, left out where none fits; OSM's apartments are never used as garages.

Builders: `scenery/town.ts` (`createCity`: walls and flat roofs merged into one mesh per material,
Riviera pastel facades (`createFacadeTexture`) picked per building, glass above 45 m, terracotta
roofs below 20 m; `extrude`; `createSea`, `createPiers`, `createPools`, `createPalms`),
`scenery/landmarks.ts` (`createCasino`: Belle Époque walls, a copper mansard and two towers on the
side facing the track; `createChapel`: ochre walls, tiled pyramid roof, bell tower),
`scenery/yachts.ts` (`createYachts`: instanced hulls with a pointed bow, white or navy, a white
superstructure with dark windows, a second deck above 26 m), `scenery/tunnel.ts`
(`createTunnel`: walls past the run-off, a 6.5 m ceiling with glowing strip lights every 6 m, the
roof's top at 8 m, portals). The sea sits 15 cm above the ground with a polygon offset: big flat
triangles fight with it far away. Behind the town, hills when the theme asks (`town.hills`:
Monaco; `createMountains` on an arc of 2.4 rad on the side away from the sea, green-grey). At night
(a night race) the city has dark walls with lit windows (`createNightFacadeTexture`: 8 × 8 bays
per repeat, a share lit at random, an unlit material so they glow), dark roofs and darker water.
Singapore's landmarks: `createFlyer` (a 150 m wheel on its hub 90 m up, facing the track, spokes,
28 capsules, a lit rim that shows through the fog, A-frame legs), `createSkyPark` (the deck across
Marina Bay Sands' towers, drawn as town buildings, running 35 m past the end ones, its edge lit),
`createDurian` (a tall steel-grey faceted shell over the footprint). Las Vegas's: `createSphere`
(a ball sunk to the building's height showing a pixel Earth, unlit, through the fog),
`createEiffel` (three tapering see-through lattice stages, two platforms and an antenna, lit
gold), `createFountains` (28 lit jets, 19–55 m, in a row along the lake through its middle),
`createStrat` (a concrete shaft, the lit pod at 75% of its 350 m, a mast with a red beacon: from
the track, lights high in the sky to the north). Baku's: `createFlame` (each Flame Tower on its
footprint and real height, 160–182 m: blue glass rings that keep their width most of the way up,
then curl in to a pointed tip leaning towards the footprint's far end), `createMaidenTower` (a
round limestone tower 16.5 m across and 29.5 m high, its buttress towards the track, battlements),
`createGovernmentHouse` (the U-shaped footprint in pale stone, a stepped tower on the middle of
the wing facing the track, corner turrets), `createCarpetMuseum` (a carpet rolled up along the
footprint's long side, its ends wound); `scenery/cityWalls.ts` (`createCityWalls`: limestone in
ashlar courses, a walkway, battlements on the side away from the track, a round tower every 34 m
standing out behind; every vertex on the ground).

`mooredBoats` (`scenery/placement.ts`, pure, tested) moors yachts stern-to, Monaco's way: along
both sides of pier lines and the outer side of each edge of pier areas (all of Port Hercule's are
areas), one every beam + 1.2 m, seeded 14–46 m long; kept only with every corner on the sea and
off the pontoons, the bow 1 m from any pier, 3 m beyond the walls, never overlapping another.

`themes/realCircuitLayouts.test.ts` checks every real circuit: stands beyond the walls and clear of
the pit lane, pit lane behind the wall on the inside of the main straight and running along the
lap, buildings behind it, trees in the woods off the track (Monza also: the oval never on the
track, on a bridge where it crosses; Monaco: hundreds of buildings, every vertex beyond the walls
except on the tunnel roof, the tunnel where it really is, sea, pools, piers and palms off the
track, the Casino and the chapel, hundreds of yachts on the water and off the track; Singapore: a
thousand buildings beyond the walls, towers over 150 m, the water never on the track even under
its bridges, its landmarks; Las Vegas: hundreds of buildings beyond the walls and none over the
road, the water off it, its four landmarks, the fountains in their lake; Baku: its landmarks on
their real buildings, the Flame Towers over 150 m, the old town's walls behind the barrier).

## Monza theme (`themes/monza.ts`)

The Parco di Monza: pale blue sky, fog 450–2200 m, striped green park grass, broadleaf trees. Props
from `themes/monzaLayout.ts` (generated): 42 real grandstands, pit lane and pit buildings on the inside of
the main straight, the old oval with its bridges, 41 woods. On top (owner, 2026-12-24: "colour the kerbs and
make it far more realistic"), in both apps:

- **Kerbs** in blocks of green, white and red 1.9 m long (`kerbBlock`, a new option of `CircuitProps`; 1.5 m
  elsewhere), a strip of green concrete behind them, the road the darker asphalt laid in 2024 (`asphalt`, a
  tint a theme may give; the Mac's `CircuitLook.asphalt`).
- **Props** (`scenery/props/monza.ts`): the main stand full of red with its tall fence, the podium over the pit
  lane, the start gantry, Italian flags, screens, lattice lamp masts, the green screens on the straight.
- **Distance boards** (`scenery/brakeBoards.ts`, `brakeBoards`; the Mac draws them everywhere): 200, 150, 100
  and 50 m before every bend the Hard bot brakes for, on its outside.

## Barcelona theme (`themes/barcelona.ts`)

Mediterranean (owner's choice): warm hazy sky, fog 450–2000 m, warmer and stronger sun, dry
straw-and-olive grass with bare ochre earth (`createDryGrassTexture`), umbrella pines
(`createPines`: tall bare trunk, wide flat crown), red/white kerbs. Props from
`themes/barcelonaLayout.ts` (generated): 17 real grandstands (Graderia principal, A–N, T1, T10), the
pit lane on the inside of the main straight (entry before the last corner, exit at turn 2) with 5
pit buildings, 8 woods. Only the GP circuit: the karting, motocross and old-chicane raceways around
it are left out (owner's choice).

## Monaco

(`themes/monaco.ts`, step 9d.2a.) On the real land since 2.4b (Phase 3's Monaco v2 theme folded in: `groundHeight` from the generated
`monacoLand.ts`, green-grey slopes above the town): [elevation.md](elevation.md#terrain-and-town-3d-).

A street circuit: bright Riviera sky, fog 500–2400 m, pale stone paving as the ground
(`createPavingTexture`), red/white kerbs, guard rails with tall catch fences (`armcoFence`),
tyres where there's gravel. From `themes/monacoLayout.ts` (generated): ~300 buildings with their
real heights (towers up to 80 m), Port Hercule and the sea with 27 pontoons, 34 pools (the Rainier
III stadium on the quay), ~150 palms, the tunnel (below), three grandstands placed by hand (B at the Casino, K at Tabac, T from the Piscine to
La Rascasse: the owner wanted few), the pits ([pitlane.md](pitlane.md#monaco)). Pines
in OSM's woods, no trees in the open. 9d.2b: yachts moored stern-to in Port Hercule, the Casino
and the Chapelle Sainte-Dévote on their footprints, green-grey hills behind the town.

**The tunnel** (2.4u, owner 2026-12-27: "correct the way in, on the real data"; `props/monacoTunnel.ts`, web and Mac).
It was one tube from before Portier, with a plain concrete mouth. OpenStreetMap has two covered stretches, and photographs
([Commons](https://commons.wikimedia.org/wiki/Category:Tunnel_Larvotto)) agree:

- a short **passage** under a building before Portier (13 m), then the open right-hander onto the sea front;
- the **tunnel**, its way in some 90 m past Portier, under the Fairmont's blank beige front with its terraces towards the sea and the
  white sail-shaped wall on the hill's side. Inside: pale tiles on the right, warm and white lamps along both edges of a low
  ceiling (5 m), white guard rails, and from 86 m in the left side open between columns to the harbour. Out under a
  beam with the Grand Prix's board, a stone wall on the right.

The generator puts each stretch where it lies on the game's lap (`tunnelsBuiltOver`: between its ends, under what is built over it),
`tunnelGallery` is the open stretch. A tunnel with a `gallery` is drawn by the props, any other by `scenery/tunnel.ts`.
Estimated: the ceiling's height, the lamps' spacing, the front's lettering.

## Mexico City theme (`themes/mexico.ts`, step 2.4a)

The Magdalena Mixiuhca sports park at 2240 m: hazy blue sky, fog 380–1900 m, green park grass
dense with broadleaf trees (1500 in the open), red/white kerbs. From `themes/mexicoLayout.ts`
(generated): the 3 real grandstands of the main straight and 7 temporary ones placed by hand on
the outside of turns 1, 3, 4, 5–6, the esses, 12 and the Peraltada (the owner found OSM's sports
park stands "placed at random": they belonged to pitches and the ballpark); the pit lane on the
inside of the main straight with a row of garages (OSM maps only the whole paddock); 17 woods;
the **Foro Sol's bowl** around turns 12–16 and the **ballpark's** in the infield by turn 1; the
park's ~1800 buildings and the neighbourhoods around, the copper domes of the Palacio de los
Deportes and the velodrome, its lakes. On the horizon (`backdrop`, by compass from `north`):
**Popocatépetl** and **Iztaccíhuatl**, snow-capped (`createVolcanoes`), to the south-east, low
hazy ridges round the rest of the valley.

## Placement rules (`scenery/placement.ts`, pure, tested)

- `clearance(track, p)`: metres outside the walls (negative = drivable area). Every prop keeps a
  positive clearance (checked for every real circuit's layout in `realCircuitLayouts.test.ts`).
- `scatter`: seeded random points in an area (optionally `inside` a polygon), with a margin from
  the walls, spacing between points and circles to avoid. Same result on every load. Points far
  from every road skip the wall check (fast enough for thousands of trees).
- `TrackSpot`, `fromTrack`, `alongTrack`: track-relative points and paths → ground points;
  `footprintBox`: the track-aligned box of a footprint (front centre, facing, length, depth).
- `insidePolygon`, `polygonBounds`: for woods.
- `bowlPieces`: a stadium outline split into stand pieces facing in (either winding).

## Theming a new track

1. Add `themes/<track>.ts` exporting a `TrackTheme`, and map the track's name in `loadTheme`'s `THEMES`
   (a dynamic import, so it gets its own chunk).
2. Put prop positions in a plain-data `themes/<track>Layout.ts` and generate it with
   `01_tools/openf1/scenery.ts`, like Monza's, and test it in `realCircuitLayouts.test.ts`.
3. Reuse the builders in `scenery/` (`nature.ts`, `buildings.ts`, `town.ts`, ...), the surfaces in
   `view/textures/` ([Surfaces](#surfaces)) and, for scenery not yet redrawn, the textures in
   `view/pixelTexture.ts`.

## Surfaces

G.1 (owner 2026-12-01): the track and the ground are drawn as the macOS app draws them
(`ProceduralTextures.swift`, `SceneryTextures.swift`), ported to `view/textures/`: tileable fractal
noise → a colour image and, for bumpy surfaces, a normal map; smooth filtering, mipmaps,
anisotropy. Materials stay `MeshLambertMaterial` (normal maps per pixel) under the themes' own
lights: no lighting change (owner). The Mac's PBR colours are too dark under the web's brighter
Lambert lights, so the colours are set for the web (grass keeps the web's greens).

- `surface(key, full, draw)` draws each once per page at the quality's size and shares it; a mesh
  sets its repeat in its UVs, never in the shared texture (`texture.repeat`).
- One repeat (as the Mac's `TrackMesh.swift`): asphalt 8 m (also across, world metres), gravel 5 m,
  kerb blocks as the theme's `kerb.block`, guard rail 2.5 m, tyre wall 3 m, concrete 3 m, catch
  fence 2 m, start line 1 m squares (two rows).
- Themes pick `ground.surface` (park or dry grass, mown grass, sand, paving) and `runoff.surface`
  (Lusail, Spa, Silverstone, Miami); the asphalt is the same everywhere. The kerbs take the theme's colours.
- The wet look still multiplies the materials' colours (`SceneView.setWeather`).

## Singapore theme (`themes/singapore.ts`, step 2.4c)

A night race (c.2, below) in its town (c.3): ~1200 OSM buildings within 700 m with their real
heights (the financial district's towers across the bay, up to 220 m) and lit windows, Marina Bay
and the river (dark water, cut at the bridges), 400 palms, the Singapore Flyer, Marina Bay Sands
with its SkyPark, the Esplanade's durians; six grandstands placed by hand (Pit, Turn 1, Stamford,
Padang, Esplanade Waterfront, Bay; on the side the city leaves free); park grass darkened, concrete
walls with catch fences, the real pit lane (on the left) and its garages (`singaporeLayout.ts`,
generated).

## Night races (`RealCircuitLook.night`, step 2.4c.2)

Singapore and Las Vegas. No light source per lamp (hundreds would cost too much): the look is
made of what the theme already has, plus emissive props.

- **Sky and fog** deep navy (`#0b1430`), fog from 250 to 1500 m: the distance fades into the dark.
- **Light**: the global light stays bright and a little cool (floodlights from above, `sky`
  `#eef1ff`, little from the ground), so the track and the cars read as lit.
- **Ground** darkened by `ground.tint` (multiplies its texture; the run-off grass too): away from
  the asphalt it is night.
- **Floodlights** (`scenery/night.ts`, instanced): a grey pole 1.5 m behind the wall, an arm out
  over it, a warm-white lamp that ignores the fog (so far lamps still glow), every
  `floodlightSpacing` m (Singapore 30) per side; `floodlightSpots` in `placement.ts` (pure, tested)
  leaves out spots nearer another stretch (behind a hairpin's other leg).
- **Stars**: 600 fixed-size pixels on a dome above the track, inside the camera's far plane.
- **Cars' rear lights** (`TrackTheme.carLights`, set by `night`): the red light on the rear crash
  structure and two on the rear wing's endplates, as on a real F1, unlit material through the fog
  with a soft additive glow (`CarView`); the ghost too.
- **Town**: dark walls with lit windows, dark roofs and water (above).

## Las Vegas theme (`themes/lasVegas.ts`, step 2.4d)

A night race from the start (the night look above) in the Strip's town (d.2): 600 OSM buildings
within 500 m with their real heights and lit windows (the hotels' towers up to ~200 m), the
Sphere, Paris's Eiffel Tower, the Fountains of Bellagio in their lake, the Stratosphere far to the
north; five grandstands placed by hand (Main Grandstand on the pit straight, Koval, Sphere,
Flamingo and East Harmon zones); dark paving as the ground (car parks and sidewalks), concrete
walls with catch fences, floodlights every 30 m, the real pit lane (on the left) and its garages
(`lasVegasLayout.ts`, generated).

## São Paulo theme (`themes/saoPaulo.ts`, step 2.4e)

A day race under a warm hazy sky, on the real land (the generated `saoPauloLand.ts`, SRTM:
[elevation.md](elevation.md#são-paulo-24e)): park grass, broadleaf trees in OSM's woods, OSM's
grandstands (OSM's three on the start straight; four placed by hand where OSM has none, since 2.4v:
the open terraces before the line, on the photographs; those of the Reta Oposta and of Laranjinha by
estimate), the real pit lane (on the left) and its buildings; the
town round the park (~3000 OSM buildings within 400 m: houses and blocks on the slopes) and the
lake beside the Descida do Lago at its own level, 747 m (`saoPauloLayout.ts`, generated; step
e.3). OSM maps only that one lake within reach.

## Baku theme (`themes/baku.ts`, step 2.4f)

A street circuit on the real land (the generated `bakuLand.ts`, SRTM, heights above the Caspian:
[elevation.md](elevation.md#baku-24f)): a hazy Caspian sky and warm afternoon light, stone paving,
broadleaf trees, concrete walls with catch fences. The town from OSM (~1340 buildings within 600 m,
with their heights), the Caspian from its coastline with the boulevard's piers and palms, the small
waters of its parks (Little Venice); four grandstands placed by hand (the main one on the sea side
of Neftchilar Avenue, turn 1, Azadliq Square, turn 16). OSM maps the whole Caspian as a lake too,
its outline 1,000 km long: water wider than 20 km is left out (`SEA_AS_LAKE` in `scenery.ts`), the
sea drawn from its coastline. Its landmarks (f.2): the Flame Towers on the hill above the old town
(660 m from the track, the skyline's tallest), the Maiden Tower, Government House behind the pits
and the Carpet Museum on the boulevard; the old town's walls (Icherisheher) along the castle
section, from turn 8 up the climb, with battlements and round towers. Not drawn: the Baku Eye
(the boulevard's Ferris wheel is not in OSM).

## Jeddah theme (`themes/jeddah.ts`, step 2.4g)

A night race (the night look above) on the Corniche: a deep navy sky with stars, floodlights every
30 m, the Corniche's pale paving darkened by the night, white and black kerbs (2 m blocks); **concrete walls with
catch fences all round the lap** (`barrier: 'concrete'`: the real circuit
has no guard rails). From OSM (`jeddahLayout.ts`, generated): its four grandstands (the main one,
270 m, along the start straight), the real pit lane (on the left) and its garages along the
straight, the towers along the shore within 600 m (among them the 432 m Diamond Tower, under
construction, and the 264 m Sail Tower), the Red Sea, the lagoon inside the loop and the Yacht
Club's marina with its yachts moored at its piers; the Corniche's palms in rows on both sides of
the lap (`palmRows`: OSM maps no trees there). On the horizon (g.2), both fetched by their OSM id
(`osmWay`, `osmNode`: OSM names them in Arabic): the **Jeddah Tower**, 10 km to the north, as high
as OSM has it while it is built (376 m: three tapering wings, dark glass lit floor by floor, the
unclad top floors floodlit, three cranes) and **King Fahd's Fountain**, 13 km to the south in the
sea (its jet 312 m: a column, its crown, a veil drifting downwind, spray). Both lie beyond the
camera's far plane: `onHorizon` pulls each in to a circle inside it (`viewDistance` 8000 for
Jeddah, the stars' dome), scaled with it, so that it stands in its real direction and looks as tall
as the real one from the track (~2°). Their lights (the tower's red aviation and white work lights,
the lit jet) are points a few pixels wide whatever their distance, as the stars.

**The run-offs' murals** (2.4q, owner: "it must be the same"; `props/jeddah.ts`, web and Mac): 25 stretches, each
painted out to the wall in the colours measured on the aerial photographs: turn 1's waves, turn 2's lilac and
pink, turn 4's purple, turn 6's sand, the purple with white shapes of turn 7, pink at 8–9, purple, yellow and
black at 10, the blue and pink waves of turn 13, the Corniche's turquoise, pink and yellow at 15, turn 22's
blue, turn 27's teal. Plain stripes and diamonds after the real drawings, not copies of them: no lettering, camel
or sponsor. The pale colours are a little darker than measured, or the floodlights burn them out to white.
`CircuitProps.murals` (`Mural`: side, `from`–`to` in shares of the lap, bands, repeat) becomes
`TrackTheme.murals`, drawn by `TrackView` on the run-off's first paved band.

## Spa-Francorchamps theme (`themes/spa.ts`, step 2.4i)

A day race in the Ardennes on the real land (`spaLand.ts`, EU-DEM; `groundUnderRoutes`, as São
Paulo's): a bright grey-blue sky, green grass, Belgium's **red and yellow kerbs**, and by the corners
the run-off **painted in bands of red and yellow** (after the owner's photo of Eau Rouge: red by the
kerb, yellow, red again, thin white lines between them, then the run-off's dark asphalt;
`createSpaRunoffTexture`): `TrackTheme.runoff` with `atKerbs` (painted only
within 25 m along the lap of a kerb; Lusail's stays
painted all round) and `across` (9 m), only where the real run-off is asphalt from the road's edge; the surface below is the real run-off's. **The forest**: Norway spruces (`createSpruces`: a trunk under three stacked dark cones),
one tree in four a broadleaf (`createTrees`), dense in OSM's 74 woods and all round up to the
barriers (`forest`, a new opt-in option of `RealCircuitLook`: up to 9000 trees in the woods, 1500 in
each, instead of 2400 and 400; `parkTrees` 7000). Guard rails, OSM's grandstands, the pit lane and
pit buildings (`spaLayout.ts`, generated). **Stepped stands** (owner, 2026-11-30: the stands after
La Source towards Eau Rouge): each stand drawn as one box on the lowest ground under it sank its
uphill end into the slope (Silver 1, 117 m long, 7 m; Raidillon's 10 m), so they are drawn in 15 m
pieces along the track, each on its own ground (`steppedStands`, a new opt-in option;
`standPieces(…, stepped)`): at most 1–2 m under one. OSM's "Tribune RX" left out (a 180 m deep
outline: a huge block on the hillside).

Jeddah's palms in rows keep off the Grand Prix's drivable pit lane too (owner, 2026-11-30: palms
stood in it along the start straight): the tool now also checks each row palm against the drivable
lane's centreline (`pitLaneOf`, as `layout` builds it) for the circuits with `palmRows` (Jeddah only):
23 of them gone, nothing else in its scenery or layout changed.

<a id="four-circuits-real-paint"></a>

## Barcelona, São Paulo, Silverstone and Singapore: the real paint (2.4v)

Read off the same aerial photographs as their [layouts](circuits.md#four-on-the-photographs-24v), as props
(`props/barcelona.ts`, `saoPaulo.ts`, `silverstone.ts`, `singapore.ts`, placed in metres of the real lap by the
kit's `paintOn`), drawn by web and Mac:

- **Barcelona**: red and white kerbs (1.7 m blocks), green and white on the outside of turns 5 and 7; 33 painted
  stretches: red to turn 1, green to turn 3, turn 7's navy panel, turn 10's red infield with the old corner beyond, the
  stadium's strips, the pit exit's yellow. Two footbridges and the red bridge before turn 10.
- **São Paulo**: kerbs in white, yellow and green blocks (0.9 m), plain yellow where a raised one stands; the turquoise
  run-offs of the Senna S, Descida do Lago, Ferradura and Junção, the pale strips of the start straight, the
  hatching up to the pits. (Until now red and white kerbs, on the Mac a tribute to Ayrton Senna in the Senna S.)
- **Silverstone**: white and black kerbs (2.35 m), red and white at five corners, green strips by Abbey, Aintree,
  Chapel and Club, dark panels. (Until now: a teal and blue strip at every corner, which isn't there.) The road bridges
  over the Wellington and the Hangar Straight (`roadBridge`), three footbridges.
- **Singapore** (its run-offs again in 2.4w): navy with white and yellow bands that swoop from the road to the walls at turns
  1–3 and 18–19, measured on the race director's photographs and the aerial ones; yellow by the white line and navy at
  the walls' feet along the start straight; turns 16 and 17's yellow island and strips. The run-offs of the city corners
  (turns 5, 7–11, 13, 14, 16) wear the same colours **by analogy**: those streets reopen after the race and no
  photograph shows them painted. No lettering or sponsors. The flyovers over the first corners, three footbridges,
  Anderson Bridge's white arches.

New for all this, unused elsewhere: `CircuitProps.kerbStretches` (one side's kerbs in other colours along a
stretch), murals beyond a strip of grass (on the first paved band, not only by the road's edge) and, since 2.4w,
murals whose bands **swoop** (`Mural.sweep`, the kit's `sweep`): where each band ends at each mark along the lap, evenly
from one to the next, cut off at the barrier. Each band is its own strip of the mural's image (`cutRibbon` on the web and in
`TrackMesh`), so its edges stay sharp however it bends.

## Silverstone theme (`themes/silverstone.ts`, step 2.4j)

A day race on the old airfield in the English countryside (owner: "as realistic as possible", after
four photos): a pale overcast sky and a soft light (a weak sun), lawns **mown in stripes**
(`createMownGrassTexture`), broadleaf trees in OSM's 66 woods and 900 in the open (`createTrees`),
its real kerbs and painted run-offs ([since 2.4v](#four-circuits-real-paint)). **An open circuit** (owner,
2026-12-01: "no walls where there are none"): its real run-offs, up to 34 m of grass, gravel and asphalt,
tyres where they are wide, guard rails where they are not, concrete by the stands and the pits; OSM's
grandstands (beyond the run-offs), named as the real ones (Hamilton Straight, Abbey, Village, Luffield, Woodcote,
Copse, Becketts, Chapel…).

**The Wing** (`createSilverstoneWing` in `scenery/landmarks.ts`), on OSM's footprint of the pit and
paddock building: garages on the ground floor, two glass floors above, under its wing-shaped roof
(dark on top, a white soffit lit by itself, a red line along its edge, red trusses), which sweeps up
from 17 m to the dark chequered media tower (32 m) at the Club end. A circuit draws its own pit
building through `pitBuilding`, a new opt-in option of `RealCircuitLook` (the others keep
`createPitBuilding`).

## Props

A circuit's own landmarks, main stands, bridges, kerb colours and painted run-offs as **plain data
both apps draw** (2.4l: every circuit from Melbourne on, and Monza). One file per circuit in
`view/scenery/props/<id>.ts`, a `CircuitProps`:

- `finishes`: named surfaces (colour, roughness, a `pattern`: concrete, glass, windows, crowd,
  panels, lattice, screen), `props`: solids in those finishes (`props/solids.ts`: box, prism, tube,
  sheet) at a place, a turn and a height (the ground's unless `level`), `far` for the horizon;
- kerbs, run-off bands (`PaintBand`), grass and spectators' colours;
- `kit.ts` builds the common ones (stands with tiers and roofs, big wheel, flags, towers, skylines,
  mountains, screens, boats) and places them: `inFrame`, `offRoad` (a footprint pushed clear of the
  road), `alongWall`. Places come from the tool (`places` → `<ID>_PLACES`: an OSM footprint or a
  point).

The web merges them into one mesh per finish (`scenery/props.ts`, textures in `textures/props.ts`);
the Swift export writes them in the circuit's JSON (`props`) for the Mac. A theme takes them with
`withProps(id, props, look)`. Tests: no prop over the road, every finish defined (`props.test.ts`).

One option came with them, off for the older circuits: `town.trees` (the town's planted trees in the look's
own species instead of palms).

The twelve looks: [circuits2026.md](circuits2026.md#look).

## Miami theme (`themes/miami.ts`, step 2.4k)

A day race round the Hard Rock Stadium (owner: "as realistic as possible", after three photos): a
bright Florida sky and a strong sun, lawns, palms scattered round it (`createPalms`, 700), red and
white kerbs, concrete walls all round (a temporary circuit in the stadium's car parks), and the
run-off **painted turquoise** out to the wall with **palm fronds painted on it** in a deeper teal,
as the shadows of a palm beyond the wall (`drawMiamiRunoff`: one palm every 20 m along, as the
Mac's `paintRepeat`), however wide the real run-off is there. The campus's buildings from OSM within 350 m,
the Snake Creek canal, five grandstands placed by hand (`miamiLayout.ts`, generated).

- **The Hard Rock Stadium** (`createHardRockStadium` in `scenery/landmarks.ts`), on its OSM outline
  (the smallest rectangle round it, `outlineRectangle`): its pale outer wall (30 m), the bowl's aqua
  seats in four tiers down to the green field, the white canopy over the seats (46 m up) on columns,
  its four white masts (100 m) at the corners with cables down to the canopy. A circuit draws its
  stadiums with its own model through `stadium`, a new opt-in option of `RealCircuitLook` (Mexico
  City keeps its bowls of stands).
- **The marina** inside the turn 7–8 hairpin (in `miami.ts`): "water" (in reality a painted vinyl
  floor) in a wooden deck, yachts moored side by side, their bows towards the apex; along the
  hairpin's axis (from the apex to the middle of its legs, 120 m back either side), where it is
  widest, grown as large as the walls round it allow (6 m clear of them). A circuit adds its own
  props through `extra`, a new opt-in option of `RealCircuitLook` (with the areas they cover: no
  tree grows there).

## Lusail theme (`themes/lusail.ts`, step 2.4h)

A night race in the desert (the night look above, floodlights every 30 m), **an open circuit**
(owner's choice): wide run-offs, the real ones (up to 36 m, all asphalt), **painted as the real one's**
(after the owner's aerial photo: Qatar's maroon by the kerbs, an orange line, a band of Sadu
diamonds in blue, green, purple, red and turquoise, each with a smaller one inside, on pale
sand-coloured paint, then plain asphalt out to the barrier; no lettering, no sponsor): `TrackTheme.runoff`, a new option
(`painted`: its texture once across the run-off, from the road's edge to the barrier, repeating
every 20 m along), `createLusailRunoffTexture`, drawn as its own strip beside the road; the run-off
still drives as grass (the physics unchanged); the desert's sand beyond (`createSandTexture`), the barrier far out a low tyre wall (`barrier: 'tyres'`; concrete by
the stands and the pits), date palms scattered round the complex (`createPalms`, 160), the
complex's buildings from OSM within 400 m lit window by window, OSM's main grandstand and the F1's
stands at turns 1, 6, 10 and 16 placed by hand (`lusailLayout.ts`, generated).

## Piacenza theme (`themes/piacenza.ts`, step 2.4r)

The old town's paving, tiled roofs, the Facsal's planes, guard rails with catch fences; the
monuments and walls are its props ([piacenza.md](piacenza.md#the-surroundings)).

## Città Studi theme (`themes/cittaStudi.ts`, step 2.4x)

Piacenza's pieces (paving, lawns, shops, guard rails with catch fences) with Milan's houses and the Politecnico as props
([cittaStudi.md](cittaStudi.md#the-surroundings)). New, each an option no other circuit uses:

- **Streets over a sunken road**: `withSunken` (`scenery/ground.ts`, tested) keeps the ground at the streets' height over the
  layout's `<ID>_DIP`, and lowers its `courts` to the road; `groundCell` makes the ground's grid finer (4 m, not 8).
- **`fineRoad`** (a props' or theme's flag): the road and the low kerbs are cut into pieces of 0.3 m across, so they don't cut through each
  other where a tight bend climbs.
- **`facades`**: the town's own walls and shutters; **`tiled`** on each building: a tiled roof or a flat one.

## The town's pieces

### Lawns

`ground.lawns` (an elevated ground only): outlines drawn in another surface over the ground, cut along its own
triangles (`scenery/lawns.ts`, pure, tested) and pulled towards the camera in depth. `withMoats`
(`scenery/ground.ts`) digs dry moats; `ground.depth` lowers the flat square under it all where they go deeper
than 3 m under the lap.

### Tiled roofs

`tiledRoofs`: the town's houses up to 20 m under hipped roofs (`scenery/roofs.ts`: the footprint moved in by the
same distance all round; flat where it can't be).

### Shop fronts

`CircuitConfig.shops` (a town circuit; Piacenza): `scenery.ts` asks OSM for shops, bars, banks and offices by the lap, and
`01_tools/openf1/shops.ts` (pure) sets each on the nearest wall that sees the road: a wall's edges that hardly turn are one
front, its shops side by side in their order (6 m wide, 3 m at least), narrower where the wall bends or the barrier is
near; `room` is the free ground before it. `extra`, `without` and `named` correct the map, `bare` buildings have
none (churches), `fill` puts windows without a name between them. The result is `<ID>_SHOPS` in `<id>Layout.ts`.

`props/shops.ts` (`shopFront`, pure, tested) makes the solids: a lit window (the `vitrine` finish, its goods by
trade), the door, the sign, an awning, tables or a pharmacy's cross where `room` allows. Its boards are `sign` solids,
drawn by name on shared sheets (`textures/signs.ts`; `SignSheets.swift` and `PropsTextures.signs` on the Mac).
