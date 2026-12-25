# macOS app (Phase X)

The same sources also build the iOS app (Phase I, [ios.md](ios.md)).

The game as a native macOS app written entirely in Swift, beside the web game (which stays as it
is). Why and the owner's choices: [decisions.md](decisions.md) (2026-11-22). Steps: [roadmap.md](roadmap.md#x--native-macos-app-in-swift-owner-2026-11-22).

## Layout

```
04_macos/
  AltF1.xcodeproj        the app's project (folder-synced groups: new files need no project edit)
  AltF1Info.plist        merged into the generated Info.plist (`INFOPLIST_FILE`): App Transport
                         Security off, for the server's plain ws:// (X.7)
  AltF1/                 the app target (SwiftUI + RealityKit)
    App/                 `AltF1App` (@main, window), `StartView` (the start menus' flow → the race)
    UI/                  `ListMenu` (every list menu, Liquid Glass, a standard size: past 6 rows it scrolls; `MenuHeader`), `MenuBackdrop`
    UI/Online/           `NicknameView` (server address + nickname), `RecordTableView` (lap
                         records)
    UI/HUD/              `TimingHud` + `TimingStrip` (lap, time, sector bars or the GP's sector
                         table, last/best, slip, the gap chip), `Minimap`, `DebugOverlay` (F3),
                         `Format` (times, sector colours)
    UI/GrandPrix/        `GrandPrixText` (the panel's rows by phase), `GrandPrixPanel`, `StartLights`,
                         `DamagePanel`, `ResultsView` (podium → classification → constructors)
    Input/               `RaceControls` (shared with iOS: held controls → `InputCommand` per tick,
                         actions, pause; `keyHint`), `KeyCode` (physical keys, layout independent;
                         `onKeyDown`), `Keyboard` (the Mac's: WASD, Space, R, V, Z, Esc; M sound)
    Audio/               the own car's sound (A.2, [audio.md](audio.md)): `CarAudio`, `SoundOutput`
                         (AVAudioEngine), `SoundSettings` (On / Off on the start screen)
    Modes/               `GameLoop` (fixed 60 Hz + interpolation), `RaceSession` (what the view
                         reads, any mode), `DriveSession` (Time trial and Test, its bot),
                         `RaceScreen`, `GrandPrixSession` + `GrandPrixScreen` (single player's GP),
                         `Ghost` (time trial's best lap), `LocalRecords` (best lap per circuit)
                         `OnlineSession` + `OnlineScreen` (the online race, X.7c–d)
    Render/              `RaceRenderer` (`RaceViewport`: RealityKit's ARView in SwiftUI; scene,
                         sun, sky, one car entity per car, per-frame update), `TrackMesh` (road,
                         kerbs, lines, gravel, walls, start line, grid, the pit lane and its boxes,
                         ground), `CameraRig` (chase, onboard), `Materials`, `ProceduralTextures`
    Render/Mist.swift    spray, tyre smoke, dust and steam: soft puffs that write no depth
    Render/Debris.swift  what flies off damaged cars
    Render/Car/          `CarBody` (the 2026 bodywork, whole and in its pieces), `CarWings`, `CarWheels`
                         (tyres, rims, dishes, ducts), `CarTyres` (treads, printed sidewalls),
                         `CarMark` + `CarDecals` (the Ferrari's marks and where they go), `CarShapes`
                         (skins, aerofoils, sheets…), `CarBreaks` (torn edges, shards),
                         `CarEntity` (+ `Livery`: the driver, the wheels, what moves), `Loft` (the
                         safety car's bodies, `MonotoneCubic`), `CarFinish` + `Car.metal` (paint, carbon, numbers,
                         rubber, dents and scrapes), `WheelDisplay`, `CarEffects` (sparks; throws up the
                         mist), `CarWounds` (where it was hit), `CarDamageLook`, `CarShell` (the bodywork
                         as drawn: whole, bent, broken)
    Render/Film/         `RaceFilm` + `Film.metal`: the film pass over every frame (below)
    Render/Sky/          `LifelikeSky` + `Sky.metal`: every circuit's sky
    Render/Lifelike/     every circuit's surfaces, barriers, boards, trackside, grass, crowd
    Net/                 `NetClient` (the multiplayer socket: `URLSessionWebSocketTask`, typed
                         messages; X.7), `Lobby` (joined, rooms, records, the room's players),
                         `LobbyText` (the online menus' texts and rows)
    Dev/                 `DevOptions` (Debug builds only: autostart, autopilot, snapshots)
  AltF1Core/             Swift package: the model, a 1:1 port of `01_packages/shared` (pure: no
                         RealityKit/AppKit/SwiftUI), tested with `swift test`
    Sources/AltF1Core/
      Math/        Vec2, Angle (+ the JavaScript helpers below), Geometry, Spline, SegmentGrid
      Config/      every tunable number, the web's values: `CarParams.baseline`, `SurfaceTable`,
                   `TrackRules`, `CollisionParams`/`CarCollider`, `SlipstreamParams`, `SlopeParams`,
                   `DamageParams`, `PitParams`, `Weather`/`WetParams`/`PuddleParams`, `tickRate`
      Types/       `InputCommand`
      Track/       `TrackTypes`, `BuildTrack` (`buildTrack(def, pitLane:)`), `Query`
                   (`locateOnTrack`, `surfaceAt`, `gridSlot`…), `CircuitCatalog` (the bundled circuits)
      Sim/         `Game` (`GameState`, `SimContext`, `stepGame`, `placeCar`…), `Car`, `Surface`,
                   `Slipstream`, `Laps`, `Damage`, `Pit`, `Weather` (puddles)
      Sim/Collision/  `Resolve`, `Walls`, `Cars`, `Collider`, `ImpactEvent`
      AI/          `Plan` (`buildBotPlan`, `buildPitPlan`), `Driver` (`botInput`), `PitPlan`,
                   `Squad` (`BotSquad`), `LapTime` (`botLapTicks`)
      Race/        `Rules` (phases, commands, start lights, qualifying order), `Standings` (race
                   order, points, constructors), `Lineup` (teams' seats, boxes, squad),
                   `GrandPrix` (the engine), `OfflineRoom` (+ `onlineSimContext`)
      Net/         `Protocol` (`NetProtocol.version`, `ClientMessage`, `ServerMessage`, rooms,
                   records), `Nickname` (the rules), `ServerAddress` (typed address → socket URL)
      Config/      … `BotParams` (levels, `BotDriver`), `GrandPrixConfig` (`Teams`, `GrandPrixRules`,
                   `requiredStops`, `pitPenaltyTicks`)
      Resources/Circuits/   generated JSON (below), never edited by hand
    Sources/AltF1Audio/  the sound, a 1:1 port of `01_packages/audio` (A.2): a second target of the
                         `AltF1Core` product, so the app needs no project change
    Tests/AltF1CoreTests/   Swift Testing (the sound's parity too); `Fixtures/` generated by
                            01_tools/swiftExport/fixtures.ts
```

Coming folders (see the roadmap): `AltF1/Render/Weather`.

`AltF1Core` is compiled optimised (`-O`) in Debug builds too (`Package.swift`): ten cars and their
bots every tick are too slow unoptimised (a Grand Prix: 79 → 97 fps; the headless GP test 26 → 2 s).

## Rendering (X.2)

RealityKit, physically based, in an `ARView` (non-AR on the Mac) wrapped for SwiftUI: it has the
skybox, image-based lighting and `snapshot` the dev options need; `SceneEvents.Update` drives the
frame (`DriveSession.advance` → interpolated `CarPose` → car, camera, sun).

- **Surfaces and sky**: drawn by code, no image files ([Lifelike](#lifelike) below);
  `ProceduralTextures` holds the noise, normal maps, the start line's chequer and the rain's overcast sky.
- **Light**: the sky is both the skybox and the environment light; a directional sun, placed where it
  really stands, casts real shadows everywhere in view (owner 2026-11-29: no more patch of shadows
  following the car): `.automatic` projection out to 300 m from the camera in cascades, and the
  ground to the horizon casts none (the shadows fit their casters: 6 km of ground left them a blur);
  `ToneMappingComponent` on macOS 27. Bloom is the film pass's (`BloomComponent` drew ghost blobs).
- **Geometry**: `TrackMesh` follows the web's `TrackView.ts` (same layers and heights above the
  road) from the same compiled `Track`; every quad is wound counter-clockwise round its own normal
  (RealityKit's front face), else it is lit from behind and turns black.
- **Car**: [below](#car).
- **Cameras**: the web's `CAMERA_PARAMS` (`CameraParams`): chase with yaw smoothing, Z looks back,
  the field of view widens with speed. First person is a **real onboard shot** (owner, 2026-11-22,
  after a TV onboard): low, just behind and above the helmet (0.08 m behind the centre, 1.12 m up,
  72° FOV, near plane 3 cm), looking through the halo at the whole car: both front tyres, mirrors,
  the steering wheel, the helmet's top. The web's is the same since G.2.

Elevated circuits (Monaco, São Paulo) drive on their heights; their land comes with the scenery
(X.5), so until then the ground is a flat plane below the lowest road.

## Performance (Q, owner 2026-11-30: the Mac runs hot)

Two shared schemes: **AltF1** (Debug: the app unoptimised, LLDB attached, Xcode's Metal API
validation and GPU frame capture on by default; `DevOptions` work) for development, and
**AltF1 Play** (Release, no debugger, Metal API validation and GPU frame capture off) to play.
Measured with Activity Monitor's GPU History and
`sudo powermetrics --samplers gpu_power,cpu_power -i 1000` on the same lap.

What still costs the most in any build (the next steps, Q.1–Q.4 in the roadmap): the frame is
drawn at the display's rate (120 Hz on ProMotion) at full Retina resolution, the sun's shadows in
four cascades out to 300 m, and the minimap (`TimelineView(.animation)`) and the Liquid Glass
panels redrawn every frame.

## Film

(X.9) `RaceFilm` finishes every frame RealityKit draws, on every circuit, like a camera would
(`ARView.renderCallbacks.postProcess`, compute shaders on the scene's colour and depth, before the
HUD). Balanced: haze that thickens with distance (warmer towards the sun) and the grade. High adds
contact shade where surfaces meet, bloom and **motion blur** (from the camera's own movement between
two frames; whatever is inside a car's box keeps still, the box leaning with the road's slope, so the
cars stay sharp and the road runs under them).

## Lifelike

(X.9; X.10: owner 2026-12-23, "apply the new graphics to all the other circuits") The look of
**every circuit's** surfaces, sky and trackside: the only one, the plainer one of X.2 is gone.

- **Surfaces** (`Surfaces.metal`, `LifelikeMaterials`; grain drawn on the GPU at load by
  `Grain.metal`): asphalt with aggregate, seams, patches and a racing line of rubber laid where the
  fastest bot's own plan runs, darker where it brakes, skid marks into the corners; worn kerb and line
  paint; grass with mowing bands and dry patches; gravel, concrete with stains and joints, water.
- **Sky** (`Sky.metal`): scattering by the sun's real height and bearing (the circuit's true north),
  volumetric clouds, dusk and night; a cube map drawn once at load, and a softer one that lights the
  scene.
- **Barriers** (`Barriers.swift`): W-beam rails on posts, concrete blocks, tyre stacks with their
  belt, debris fences with cables; lettered boards (the circuit's name, GRAND PRIX, ALTF1 RACING: no
  real sponsors) outside the bends and at the start.
- **Trackside** (`Trackside.swift`): distance boards (200, 150, 100, 50) before every hard braking of
  the bot's plan, marshal posts every 330 m with two marshals, light panel and extinguishers, eight
  camera towers. Decoration only: the physics never sees them.
- **Grass blades** (`Turf.swift`) beside the road up to 62 m from the camera, and a **crowd**
  (`Crowd.swift`): spectators on every row of every stand, instanced in benches of 8, some cheering
  or waving a flag, with limbs within 65 m and plain up to 420 m.
- Heavy meshes (the woods) are cut in 220 m tiles, so only those in view are drawn; the shadows use
  three cascades at most. What lies flat (the pit lane, painted ground) casts none: it striped itself.
- **Rain** (`soak` in `Surfaces.metal`, `custom.value.w`: the wetness): a film of water darkens and
  smooths each surface; its mirror is kept low, so kerbs and lines still show far away.
- **The far land** (`SceneryGeometry.addFarLand`): the ground runs on to the horizon past its grid. The
  mountains on it (`hills` in `props/kit.ts`, shared with the web) are ranges with crests and spurs.
- **Real run-offs** ([track.md](track.md#real-run-offs)): each band drawn in its own surface where the physics
  has it (`TrackMesh.realRunoff`), the paint only on asphalt, grass blades only on grass, tyres beyond 12 m.
- **Painted run-off** follows the road in 12 strips across; painted stretches a few metres apart are
  joined (the web's too).

Measured on an M5 Pro, High, a Debug build driving itself: 112 fps at the Hungaroring (Test). GPU in
use (`ioreg`, mean of 6 s; it scales with the GPU's clock, so only compare within the table):

| Circuit                 | High | Balanced |
| ----------------------- | ---- | -------- |
| Austin                  | 85%  | 74%      |
| Sepang                  | 82%  | –        |
| Hungaroring, Grand Prix | 51%  | 46%      |
| Monza (the older look)  | 61%  | –        |

Measured again for X.10, a second read every half second (median; the Mac itself read 58% between two
runs, so take these as an upper bound): Austin 75% High and 76% Balanced, Jeddah 80% / 77%, Monza
75% Balanced, a ten-car Grand Prix at Monza 75% High and in the rain at São Paulo 61% High. The film pass
alone: 1.3–2.1 ms a frame on High, 0.2–0.3 ms on Balanced.

Loading, optimised build: Monza 1.4 s, Hungaroring 3.5 s, Austin 3.7 s, Sepang 3.8 s (13.3 s before
`SceneryParts` changed its meshes in place).

## HUD and Time trial (X.3)

The web's HUD in SwiftUI over the 3D view, every panel in Liquid Glass: the timing strip top centre
(`TimingHud` ports `Hud.ts`: sector colours purple/green/yellow, grey when the lap is void, the
chip with the gap to the best lap for 3 s), the circuit and mode top left with the F3 telemetry
under it (open from the start in Test), the minimap bottom left, keys and speed at the bottom.
Models assign only changed values, so SwiftUI redraws little at 120 Hz.

Time trial: the own best lap of the session comes back as a see-through car with no shadow
(`Ghost`, `CarEntity.makeGhost`); every valid lap goes to this Mac's records (`LocalRecords`: the
user defaults under the web's key `altf1.timeTrial.best`, circuit name → ticks), shown in the track
menu (`best 1:23.456`; the other modes show the lap's length from `index.json`). Test's bot (B)
comes with the bots (X.4).

## Car

(X.3 onwards, after the owner's photos)

Every car has the same body, only its `Livery` (body and second colour, number) differs. **The 2026
car** (X.10, owner 2026-12-23: "even more realistic", with formula1.com's gallery of Ferrari's 2026
car): the shapes and proportions after its launch photos; the Ferrari carries
[its marks](#livery). The web keeps its own car
(owner, 2026-12-24). **Redrawn to measure** (owner, 2026-12-24: "study the sizes and proportions down to
the smallest detail"): sizes from the FIA's 2026 technical regulations and, where they leave the teams free,
from photos of the car scaled on its wheelbase (±2 cm).

- **Real size**: a 3.4 m wheelbase (the FIA's longest), 1.9 m wide, the airbox 1.02 m high, the tail ending
  2.5 m behind the middle. Tyres 705 and 710 mm tall. The front ones are 340 mm wide (owner, 2026-12-24, with an
  onboard photo: "wider than our game's"): the FIA's front rim is 334 mm over its lips, the tyre just past
  them, the tread about 280 mm. The rear ones are 430 mm wide (owner, 2026-12-24: "widen the rear ones
  too"), by the same rule: their rim is 420 mm. The simulation's wheels (`carWheels`) stand 15–30 cm away: only the physics feels them.
- **The bodywork** (`CarBody`) is skinned over drawn cross-sections (`Section`: outlines joined by
  monotone cubics along the car, `MeshBuilder.skin`): the flat-topped nose on its dark chin, the
  cockpit's surround, a tall open airbox and a cover of its own that thins to a high fin with a stepped
  edge, sidepods with a raked mouth over a deep undercut, boards and slats ahead of them, the floor with
  its plank, edge winglets and diffuser, the exhaust, a squared crash structure with its ring of rain
  lights, shaped wishbones and rods, mirrors, cameras, pitot and aerials, the halo with its brow.
- **Wings** (`CarWings`) of real aerofoils (`Aerofoil`): three elements in front, quarter-circle endplates
  with their foot and vane; behind, three elements between folded endplates, twin pylons and the actuator's
  pod.
- **The driver** (`CarEntity.addCockpit`): suit, belts, gloves, collar, headrest, a patterned helmet with
  a mirrored visor; the wheel with its live display, buttons, dials and paddles.
- **Wheels** (`CarWheels`), as raced: a smooth dark dish over each rim down to its spokes, ten pairs in
  front, eight slim ones deep inside behind; the hub's notched yellow ring and nut, the ducts.
- **Tyres** (`CarTyres`, `tyreRubber` in `Car.metal`): the slick's tread worn in bands; the
  **intermediate's** and the **full wet's real treads**, traced from the owner's photos (one pitch of the
  design, 20 and 50 round the tyre, in relief: slopes and depth in a texture, dark down in the grooves), turned
  the way they roll on either side. Sidewalls printed as the real ones: PIRELLI and P ZERO between chequered
  arcs on slicks, PIRELLI and Cinturato between solid ones on wets, on both faces (the inner line stays:
  owner). Turning fast the print smears into the compound's line and the tread into its bands.
- **The paint** (`Car.metal`): the second colour round the cockpit and up the cover to a diagonal with a double
  line, the lower body bare carbon, the number on nose and fin. The meshes are built once, shared by every
  car: about 150 000 triangles. Only the parts whose shadow shows cast one (`Finish.casts`,
  `Entity.castNoShadow`). Measured on 2026-12-24, High, Debug: 61–78 fps on Monza's full grid (60–70 when every
  part cast one), 81–94 there with no cars at all; Test at Monza ~79, on Balanced 116.
- **On a bank** (Zandvoort) the car rolls with the road (`CarPose.roll`), its contact shade too.

**Every small detail** (X.9, every circuit): paint with panel gaps, bolts, louvres, the car's number
and road dirt, woven carbon (`Car.metal`); printed tyre sidewalls that smear as the wheel spins. The
steering wheel's display is live (`WheelDisplay`: gear and rpm from the sound's own gearbox, speed, 15
shift lights). `CarEffects`: sparks from the floor at speed, smoke from sliding tyres, dust off the track. The onboard camera shakes a little with speed.
Numbers (`Livery.seated`): the seat's in the Grand Prix, the livery's online, the Ferraris 16 and 44; a team's
second car has its camera over the airbox in yellow, the first in black.

### Livery

(X.12, owner 2026-12-24: "add the Ferrari's sponsors, look at every detail"; Mac and iOS)

The Ferrari (the player's red car, the team in the Grand Prix, online's first livery) wears the SF-26's race
livery: red, the white zone round the cockpit and over the airbox, bare-carbon wings, a blue flap behind.

- **The marks** (`CarMark`) are drawn by hand in CoreGraphics, no image files: HP, Shell, IBM, UniCredit,
  Pirelli, Ray-Ban, Puma, ZYN, BingX, Whoop, Genesys, Bitdefender, Richard Mille, Peroni 0.0%, CEVA, DXC, ZCG,
  ambipar, Vantage, V-Power, the prancing horse's shield, the Italian flag.
- **Where they go** (`CarDecals`): a list of regions, each a flat frame (m, in the car) on one side of one finish.
  They are packed on one sheet 4096 px wide, made once; every triangle of the bodywork gets its place on it when
  the meshes are built (`wrap`), so the marks cost no geometry and no extra draw. A region takes only the
  triangles that lie wholly in its frame.
- **Sources**: launch photos and photos from the races. ferrari.com, the page the owner gave, answers the tools with an
  empty page. Small marks nobody could read on a photo are left out.
- The marks belong to their owners: fine in a private game among friends, **not to be distributed** without
  their permission. `Livery.sponsored = false` in `Livery.ferrari` removes them all.

### Damage

(C.1, 2026-11-23: "when there is damage I want to see it"; redone in X.12, owner 2026-12-24: "make it
very realistic"; Mac and iOS)

Only how it looks and feels: the rules, the thresholds and the lap time a damage costs are the shared ones
([damage.md](damage.md)), so web, server and Mac still race together.

- **Where it was hit** (`CarWounds`): the rules count wings and tyres; the view also reads each impact's place and
  force (`RaceSession.impacts`, every tick's), so the side that hit is the side that breaks. A pit stop clears it.
- **In pieces** (`CarBody.Piece`, `CarShell`): an intact car is drawn whole, at no extra cost. Its first
  break swaps it for its pieces, cut along ragged lines (`MeshBuilder.broken`), with splinters and the dark inside
  showing at every break.

| Part       | As the damage grows                                                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Front wing | the hit half bends back and down, its outer part hangs and drags its foot in sparks; from 50% that part breaks off, from 80% the half, at 100% both and the nose's tip      |
| Rear wing  | tilts and leans to the hit side; the top flap swings from one end (gone from 62%), the endplates bend out (gone from 45% on the hit side), from 80% the wing, its feet stay |
| Flank      | the mirror goes, then the floor's boards; a badly holed radiator steams                                                                                                     |
| Bodywork   | dents (`carDents`, a geometry modifier) and scrapes down to the primer and the carbon, in three steps for each flank, the nose and the tail                                 |
| Wheels     | bent arms: toed out, leaning, pushed back, the rim untrue; a flat tyre lowers its corner and the car leans over it; a puncture bursts, sheds strips and sparks on its rim   |

- **Loose parts shake** with the speed (`CarShell.shake`).
- **Debris** (`Debris`): the very pieces that broke off, shards of the car's paint and carbon, strips of rubber.
  Air drag by how they face (they sail and flutter), the road's real height and slope, bounces, barriers; they
  topple flat, are thrown up again by cars that run over them, last 10–28 s; at most 130.
- **The hit itself**: sparks along whatever it scrapes, dust off the wall, shards by force, a jolt of the camera
  (`CameraRig.jolt`), stronger on board. Sparks and jolts in every mode; damage in the Grand Prix only.
- A car first seen already damaged is drawn broken, throwing nothing; without known hits its sides go by its tyres.
- Dev: `ALTF1_HIT=<frame>:<m/s>:<right>:<ahead>,…` hits the followed car; `ALTF1_AUTOPILOT=<m/s>` drives into the
  barriers once that fast; `ALTF1_DAMAGE=<fw>,<rw>,<fl>,<fr>,<rl>,<rr>` draws every car with that damage from frame
  `ALTF1_DAMAGE_AT`.

## Bots and the Grand Prix (X.4)

The bots (`AI/`) and the race rules (`Race/`) are ports like the model, checked against the
TypeScript (`bot-plans.json`, `bot-driving.json`: state and memory in, input and memory out, one
tick at a time, `bot-laps.json`: the qualifying laps within 2 ticks), and `GrandPrixTests` runs a
whole GP headless (ten bots, one lap of Monza, the classification, the points).

- Test has its bot again (B: Off → Easy → Medium → Hard), blue; the player red.
- The Grand Prix (`GrandPrixSession`): Singleplayer → Grand Prix → team → circuit → (São Paulo)
  weather. The team's colours (`Livery.team`), the bots' qualifying measured for their class while
  the race loads, qualifying alone (Q1–Q3; Enter ends it), the grid (1/2/3: 4, 8, 12 laps; 4 then
  ←/→ any 1–24, Enter), the F1 lights, the race with damage and mandatory stops through the drawn
  pit lane (boxes framed, the own one yellow), the results (podium, classification with team and
  points, constructors; Enter steps through, Race again, Esc). Off the track (qualifying or the race
  done) the camera follows the best placed car still on it.
- HUD in the GP: the panel (order, gaps, PIT/BOX, stops x/y, the purple stopwatch), the sector
  table (purple = the session's best of every driver), the lap as `Q2` or `P3/10 · LAP 2/8`, the
  start lights, the damage panel.
- Not yet: the cars' name tags and the flag marshal at the line (the web has both).

## Scenery (X.5)

Every circuit has its `CircuitLook`. The OSM scenery exported with the circuit (`CircuitScenery`: stands, pit lane and
buildings, woods, and on a town circuit every building, the sea, piers, pools, palms, the tunnel)
is placed by `AltF1Core/Scenery/` (`Placement`: the web's `placement.ts`; `Ground`: the real land of
an elevated circuit, settled under the road; `Triangulate`: ear clipping fast enough for Marina
Bay's 3 000-point water), built off the main thread by `SceneryGeometry` into one mesh per
material (`SceneryParts`), drawn with `SceneryMaterials` (PBR facades, glass, Belle Époque stone,
paving, water that mirrors the sky, planks, concrete, crowds) and `CircuitSceneryBuilder`. Walls take
their style by place (concrete by stands and pits, tyres by gravel, the circuit's barrier); a street
circuit's walls (`WallStyle.streetWall`, Jeddah's) go all round the lap.

- **Monaco** (X.5a): the town on the real land (EU-DEM), 301 buildings at their real heights in
  Riviera pastels, glass towers, the Casino (copper mansard, towers) and the Sainte-Dévote chapel,
  Port Hercule with its piers and yachts moored stern-to, the Rainier III pool, palms, umbrella
  pines, the tunnel under the Fairmont (portals, lights), green slopes above the town and the
  hills behind it, guard rails with catch fences, paved run-off.
- **Singapore** (X.5b), a night race: a navy sky with stars and the city's glow, the floodlights'
  cool white from overhead, poles every 30 m behind the walls with glowing lamps, 1 190 buildings lit
  window by window (8 × 8 windows per texture repeat, seeded), the Singapore Flyer (lit rim, 28
  capsules), Marina Bay Sands with its SkyPark, the Esplanade's durians, the bay, palms and the
  park, darker grass, catch fences.

- **São Paulo** (X.5c, 2026-11-24), Interlagos on its real land (SRTM): the park's lake by the
  Descida do Lago sunk into the ground at its own level (`Ground.withLakes`, `lakeLevel`: the web's)
  with green-brown water, broadleaf woods and 700 trees in the open, guard rails, the town round the
  park (OSM's 2 971 `surroundings` buildings on the slopes) in Brazil's colours (eight facades),
  terracotta roofs and four in ten grey concrete slabs, domed roofs, the city's skyline 2.6–4.4 km
  to the north in two hazy tones (220 towers), the grandstands and the pit buildings. **Kerbs**: the
  Senna S's (245–600 m from the line) in yellow, green and blue blocks (the tribute to Ayrton Senna
  painted there), red and white elsewhere (`CircuitLook.kerbs`, `TrackMesh.KerbPaint`,
  every other circuit keeps its kerbs).

- **Baku** (X.5d, 2026-11-25): the town in honey sandstone (flat roofs), the grey-green Caspian,
  the Flame Towers, the Maiden Tower, Government House, the Carpet Museum and the old town's walls
  (`BakuScenery.swift`). **Lifelike trees** (`Trees.swift`; owner
  2026-11-25): plane trees (a forked trunk, a crown of nine leaf clumps: alpha-cut cards round a
  solid core, lit as one rounded volume), Eldar pines in tiers of needle sprays, date palms with
  arching fronds (`Trees.swift`; leaves, needles, fronds and barks drawn leaf by leaf in
  `TreeTextures.swift`). **Trees behind the walls** (`wallTreeSpots`): two rows along the main loop
  (4–6.5 m and 10–14 m past the wall, every 7 m), only on free ground (no building, water, stand,
  pit or the old town's walls within a crown's reach), none where the town reaches the wall.
  **The pit lane** (`PitCrew.swift`, `BakuPit`, Baku only; owner 2026-11-25): no town building
  within 3 m of the real drivable lane, its entry and exit (the 17 m block at the entry and two
  small ones), in every mode (the lane built from the definition when the session has none). In
  the Grand Prix (both modes) the generated garages overlap the lane and are skipped, so each of
  the 8 boxes gets its own: a concrete garage 1.5 m past the lane's edge, its open door and a
  yellow band; over the box a gantry (two posts, arms, a boom with the team's stripe, the hoses,
  the red light over the nose); round the car's spot 18 mechanics (three per wheel, two jacks, two
  steadying the car, two at the front wing), static, in the box's team kit (boxes 0–4: `Teams.all`
  order as `teamBoxes`; the player's and the spare boxes neutral, online too). Visual only.

- **Mexico City** (X.5e, 2026-11-29; owner: "as realistic as possible, with the trees, and take
  particular care over the stadium"): `MexicoScenery.swift` (`CircuitLook.Landmarks.mexico`).
  **The Foro Sol** (OSM outline, `CircuitScenery.stadiums`, straightened: Douglas–Peucker 9 m):
  `bowlPieces` (the web's) where they fit beside the track and clear of stands and pits, joined into
  runs and lofted as one stand each (mitred at the joints): a 2.4 m wall of boards, a lower tier of
  15 rows, a concourse, a fascia of boards, an upper tier of 13 rows, the parapet, the outer facade
  (concrete, ribs, ramp openings), the ends closed. Every row's riser shows the seated fans' torsos,
  its tread their laps (`SceneryTextures.seatedCrowd`: four rows a repeat, Red Bull navy, Mexico's
  colours, Ferrari red…, a waved flag here and there, empty orange seats). 50 m floodlight masts
  every 80 m behind the stands, two giant screens on the longest runs' rims, mown turf in stripes
  wherever the field is clear of the road. **The GP's own build**: a 24-row grandstand on
  scaffolding (white canopy) inside the hairpin before turn 13, the podium (stage, three steps,
  a 16 × 9 m screen on trusses) between the track and the old stands, facing them (spots in
  `MexicoScenery`, checked against the track). A run with the track close behind it (the last
  corner, along the stadium's west side) is turned round to face the track: no stand shows its
  back to the road. **After the owner's photo** (the stadium from the stands): the main stand (the
  longest run) under a cantilevered steel roof (rust-brown underneath, trusses, columns behind),
  green bands of boards between the tiers and along the roof's edge, the hospitality's white
  parasols and tables on the turf in front of it, the run-off within 24 m of the road painted
  asphalt (green on one side, blue on the other, the giant word MÉXICO, racing numbers, red stars;
  `SceneryTextures.paintedRunoff`, no real sponsor), aisles in the crowd, a screen tower by the
  GP's grandstand. **The ballpark** (Alfredo Harp Helú): one tier of
  18 rows, red seats (the Diablos Rojos), its white folded-plate roof on columns. **Trees**
  (`CircuitLook.Trees.mexico`, `Trees.swift`): Mexican ash (half), eucalyptus (tall, pale trunk,
  drooping grey-green leaves), Mexican cypress (dark cones) and, in the open, fan palms (skirt of
  dead fronds); 17 woods, 900 in the open, two rows behind the walls (`wallTreeSpots`); none in the
  stadiums. **Town**: Mexico City's colours (whitewash, ochre, terracotta, Mexican pink and blue),
  85 % flat concrete roofs, six in ten with a black water tank; the Palacio de los Deportes' and
  the velodrome's smooth copper domes; the park's lakes. **Horizon** (the web's
  `valleyOfMexico`, farther): Popocatépetl (crater, gullies) and Iztaccíhuatl's three summits,
  snow-capped, 4.1–4.3 km to the south-east by compass, hazy ridges round the rest of the valley.
- **Jeddah** (X.5f, 2026-11-29; owner: "as realistic as possible, with walls instead of guard
  rails, as in reality"): `JeddahScenery.swift` (`CircuitLook.Landmarks.jeddah`), a night race
  (Singapore's sky and floodlights). **The walls**: `WallStyle.streetWall` all round the lap, by
  the stands, the pits and the gravel too: solid concrete blocks 1.15 m
  high and 0.6 m deep (since X.10 `Barriers.swift`'s, with its boards); a debris fence above to 4.2 m, its top leaning 0.5 m towards the track, a steel
  post every 3 m. Since 2.4p Baku, Las Vegas and Singapore have it too, as the real ones. **Trees**: lifelike date palms only where the layout plants them (the Corniche's rows, `palmRows`).
  **Horizon**: the camera's far plane at 9 km (`CircuitLook.farPlane`; 5 km elsewhere) and
  `SceneryGeometry.Horizon` (the web's `onHorizon`): the Jeddah Tower (three tapering wings, dark
  glass lit floor by floor, its unclad top floors and core floodlit, three yellow tower cranes, red
  aviation lights drawn 10 m wide so they shine from afar, work lights) to the north and King
  Fahd's Fountain (a glowing jet, its translucent crown, veil and spray) to the south, both pulled
  in to the horizon and scaled with it. The town (OSM's towers along the shore, lit window by
  window, among them the 432 m Diamond Tower and the Sail Tower), the Red Sea, the lagoon and the
  Yacht Club's marina with its yachts are the town circuit's layers. **Kerbs and murals** (2.4q): the web's
  `props/jeddah.ts` (`CircuitLook.props`), white and black kerbs and the painted run-offs
  (`CircuitProps.Mural`, `TrackMesh.Mural`), each a mesh with its own small image.
- **Lusail** (X.5g, 2026-11-29; owner: "very realistic, no guard rails: in Qatar there are no walls,
  the track is open"): no `JeddahScenery`-like file needed; `CircuitLook` "lusail": a night race,
  the desert's sand as the ground (`GroundKind.sand`), the wide run-offs (the real ones, up to 36 m) painted as the real one's (after the
  owner's photo: maroon by the kerbs, an orange line, Sadu diamonds on pale paint, the asphalt's
  grain and wear through it; `SceneryTextures.lusailRunoff`) drawn once across as their own strip
  on the flat track (`CircuitLook.runoffPaint` → `TrackMesh.build(runoffPaint:)`),
  the far barrier tyres, guard rails where it is near (concrete by the stands and the pits), lifelike date palms
  scattered round the complex (`parkTrees` 160), the complex's buildings lit
  window by window, the stands.
- **Spa-Francorchamps** (X.5h, 2026-11-30; owner: "as realistic as possible", photos of the
  satellite view and of Eau Rouge): `CircuitLook` "spa", on the real land (EU-DEM): the grass,
  Belgium's red and yellow kerbs all round (`kerbs`), the run-off painted by the corners in bands of
  red and yellow with the asphalt's grain and wear through them (`SceneryTextures.spaRunoff`;
  `runoffPaint: .spa` with `runoffPaintAtKerbs` 25 m: drawn where the real run-off is asphalt,
  only within 25 m of a kerb, as the web's `atKerbs`), guard rails, OSM's stands and pits; **the
  Ardennes' forest** (`TreeKind.spruce`): Norway spruces 18–25 m tall,
  dense in the woods (`CircuitLook.forest`: 5000 trees, 1000 a wood; `parkTrees` 2500) as five
  overlapping dark tiers (few triangles, no cut-outs: with needle cards on all of them the frame
  rate fell to 14 fps on the Kemmel straight; now ~120), and a line of them behind the walls drawn
  with their branches (drooping needle sprays round each tier, `TreeTextures.needles` in a darker
  tone; Baku's unchanged), one in six there a broadleaf tree. The stands stepped down the slopes
  (`CircuitLook.steppedStands`, `standPieces(…, stepped:)`), as the web's.

- **Silverstone** (X.5i, 2026-12-01; owner: "as realistic as possible", four photos):
  `CircuitLook` "silverstone": the grass, **lifelike English broadleaf trees** (plane trees standing for its oaks and sycamores, one in three an ash; in
  OSM's woods and 900 in the open), white and dark kerbs all round (`kerbs`), by the corners a strip
  painted by the kerb in striped teal and blue with the asphalt's grain and wear
  (`SceneryTextures.silverstoneRunoff`, `runoffPaint: .silverstone`, `runoffPaintAtKerbs` 25), 8 m
  across (`runoffPaintAcross`, the web's `runoff.across`: `TrackMesh.build(runoffPaintAcross:)`), the
  lawn beyond; an open circuit, tyres where the run-offs are wide, OSM's stands; **the Wing** (`SilverstoneScenery.swift`, the web's
  `createSilverstoneWing`; `landmarks: .silverstone`): garages, glass floors (the towers' curtain
  wall), the wing-shaped roof (dark metal on top, white soffit, red edge and trusses) sweeping up to
  the media tower's dark chequered panels (`SceneryTextures.wingChequer`).

- **Miami** (X.5j, 2026-12-02; owner: "as realistic as possible", three photos): `CircuitLook`
  "miami": the grass, lifelike palms (700 in the open), red and white kerbs,
  concrete walls (`.concrete`), the run-off painted turquoise all round with palm shadows on it
  (`SceneryTextures.miamiRunoff`, `runoffPaint: .miami`); **the Hard Rock Stadium**
  (`MiamiScenery.swift`, the web's `createHardRockStadium`; `landmarks: .miami` draws the stadiums
  with it instead of Mexico City's bowls): its outer wall, aqua seats in tiers, the field, the white
  canopy on columns, four masts and their cables; **the marina** inside turns 7–8 (the web's
  `marina`), no tree there.
  k.2 (owner, 2026-12-02: "make the Mac app much more real", the aerial photo of the marina, a
  photo of the chicane): **palms** all round (three in five a royal palm, Florida's,
  `Trees.addRoyalPalm`: a tall smooth pale trunk, a green crownshaft, arching fronds; the others
  date palms; 1400 in the open and a line of them behind the walls all round); **the marina** as
  the photo: the dry dock's floor painted as a sandy beach, a wooden boardwalk round it, **luxury
  yachts** (`addLuxuryYacht`: a hull rising to the bow with a dark band of windows, a swim
  platform, the saloon's raked windscreen and tinted windows, an upper deck on the bigger ones, a
  radar arch; `Mooring` gained a public init), the yacht club's two glass floors under a blue roof,
  a dark grey marquee and white pagoda tents where the hairpin leaves room; **the chicane's
  bridge** over the access road (`addMiamiBridge`, `CircuitLook.bridge`:
  [elevation.md](elevation.md#miamis-chicane-24k)).

- **The 2026 season's other twelve** (X.5k, 2026-12-23; [circuits2026.md](circuits2026.md#look)):
  Melbourne, Shanghai, Suzuka, Sakhir, Sepang, Montréal, Spielberg, Hungaroring, Zandvoort, Madrid,
  Austin, Yas Marina. Their looks are `CircuitLook.season(…)`; what is new:
  - **Props** (`CircuitProps` in the package, decoded from the circuit's JSON; `PropsGeometry`,
    `PropsTextures`): the web's landmarks, stands, kerb and run-off paint from the same data
    ([themes.md](themes.md#props)), in PBR with a normal map and a roughness per finish.
  - **Trees by mix** (`Trees.mix`: each circuit's species and shares): eucalyptus in Melbourne,
    spruces at Spielberg and Suzuka, date and royal palms at Sepang and Yas Marina, stone pines in
    Madrid, scrub in the dunes. `addConifer`: crossed cards from a drawn conifer
    (`TreeTextures.conifers`); `addStonePine`: a domed crown.
  - **Pit buildings** (`PitScenery.addBuilding`, `CircuitLook.pitBuilding`: floors, cladding, band):
    garage doors with the teams' colours, glazed floors with balconies, in every mode; the crews and
    gantries in the Grand Prix. Baku keeps its own garages.
  - **Dusk** (`dusk`, Yas Marina): a violet sky over the floodlights. Suzuka's bridge is one of its
    props; trees keep off the pit lane in every mode.

- **Every circuit alike** (X.10, 2026-12-24): the thirteen older ones on the [lifelike look](#lifelike),
  their trees by mix (`CircuitLook.trees`, `planted` along the streets; Spa's spruces and the others by
  the same `TreeKind`s), the pit buildings, crowds and boards. New: **Monza**'s park (3 200 trees) and
  its old oval (`MonzaScenery.swift`: the weathered banking, on a bridge over the lap; since 2026-12-24 also
  the web's props, tricolour kerbs and one long pit building, `PitBuilding.continuous`), **Las Vegas**
  (`LasVegasScenery.swift`: the Sphere's LED ball, its picture moving, Paris's Eiffel Tower bar by
  bar, the Bellagio's fountains, the Strat, the hotels' neon), Barcelona's and Mexico City's hazier
  mountains, the stands' steelwork and lamps, windows lit at night one by one, garages fitted to
  the free ground beside each lane.

- **Piacenza** (2.4r, 2026-12-25; [piacenza.md](piacenza.md)): its props, as the web's; what is new, all opt-in: hipped
  roofs of clay tiles (`tiledRoofs`, `HipRoof`), grass on the paved town (`Lawns`), dry moats (`Ground.withMoats`),
  the `brick` and `tiles` finishes, no line of trees behind the walls (`wallTrees` false: the layout plants its own),
  the shops' windows (`vitrine`) and their signs, written with Core Text on shared sheets (`SignSheets`).

## Online (X.7)

The app is one more client of the web's server (`npm run server`, protocol v28): Mac and browser
players share the same rooms, nothing changes on the server. Sub-steps: **X.7a** protocol and
socket, X.7b the lobby menus (nickname → mode → circuit), X.7c online Free practice (prediction)
and X.7d the online Grand Prix done, awaiting the owner's test with friends. How friends set it up
(the project sent as it is, the host runs the server): [README](../README.md#play-together-on-your-macs).

- **Protocol** (`AltF1Core/Net/Protocol.swift`): the web's `net/protocol.ts` message for message,
  the same JSON keys; `ClientMessage.encoded()` writes what `encodeMessage` writes,
  `ServerMessage.parse` reads what the server sends (trusted, like `parseServerMessage`: unknown
  types give nil). `GameState`, `GrandPrixInfo` and the race types decode from the server's JSON
  as they are (absent and null alike). Nicknames (`Nickname`) follow `net/nickname.ts`: NFC,
  trimmed, 3–16 code points, letters of any language, digits, space, `_`, `-`; `key` for
  uniqueness.
- **Address** (`ServerAddress.url`): empty → `ws://localhost:8787/ws`; a host (LAN, Tailscale IP
  or name) → its port 8787; `host:port` → that port; the page's URL friends open in the browser
  (`http://100.64.0.7:5173`) → `ws://…:5173/ws` through Vite's proxy; `https` → `wss`.
- **Socket** (`AltF1/Net/NetClient.swift`, the web's `NetClient`): `URLSessionWebSocketTask`; open
  once the server answers a WebSocket ping (5 s timeout: `timeout`, else `unreachable`); messages
  arrive on the main actor in order; `onClose` when an open connection ends, not on `close()`.
  The app's sandbox already allows outgoing connections. **App Transport Security** refuses plain
  `ws://` to anything but localhost (`NSURLErrorDomain -1022`, found on the owner's first game over
  Tailscale): `AltF1Info.plist` sets `NSAllowsArbitraryLoads` (the server is plain ws:// on a
  private address). A failed connection shows the system's reason after "Server unreachable", and
  Debug builds log it (`NSLog`).
- **Parity**: `protocol.json` (from `fixtures.ts`) holds every client and server message as the web
  encodes them (a real Monza snapshot, both Grand Prix shapes) and ten nicknames with
  `checkNickname`/`nicknameKey`'s answers; `ProtocolTests` compares (snapshot and GP exactly).
- **Lobby** (X.7b; the web's `multiplayer/start.ts`, `lobbyText.ts`, `recordsText.ts`): Start →
  Multiplayer → **nickname screen**: the server's address (empty = this Mac; else the host's LAN or
  Tailscale IP, or the page's URL) and the nickname with the web's live hint; both remembered
  (`altf1.online.address`, `altf1.online.nickname` in the user defaults); Enter joins
  ("Connecting…", then the server's reason in red: taken, full, out of date, unreachable). Then
  **mode** (players online per mode) → **circuit** (the circuits this app knows; "GP in progress"
  disabled; in the Grand Prix the selected circuit's TOP 10 above the rows, the own one in red) →
  `enter` → the **online race** (X.7c–d, below). Esc from the
  mode or circuit menu or the room leaves the server, back to the start; a refused room (its GP just
  started) or a lost connection shows its card, Enter/Esc back to the start. `Lobby` turns the
  socket's messages into what the menus show (`@Observable`); a rejected join is shown under the
  field, never as a disconnection.
- **Prediction** (X.7c, `AltF1Core/Net/Predictor.swift`): the web's `Predictor` line for line
  (the same constants: 4 m snap, 0.35 s for the others, fade rates 10 and 6 /s, 120 inputs kept),
  its rules rebuilt with `onlineSimContext` (damage by phase, boxes, weather; tyres with the pit
  lane); `PredictorTests`: replays to the server's own state, the start hold, glide and snap.
- **The race** (`Modes/OnlineSession.swift`, `Modes/OnlineScreen.swift`; the web's `OnlineGame`
  and `OnlineGrandPrix`): every tick the numbered input goes out and moves the prediction, a ping
  once a second (F3 shows the round trip); the room's players give the liveries (the web's
  `PLAYER_LIVERIES`, `Livery.online`) and the minimap's names. `RaceSession.playerId` (the
  server's id online, "player" on this Mac) tells the renderer, the HUD and the minimap which car
  is the player's. `Lobby` keeps the room's `grandPrix` (it comes before the race is on screen) and
  hands the race's messages on (`onRaceMessage`).
- **Grand Prix online** (X.7d): `GrandPrixText.online` (the web's `grandPrixContent`: the
  manager's keys only for the manager, whom the others wait for, the rain's 1/2 in the lobby, a GP
  that started without the player); start lights from the hold; damage, tyres (1/2 in the box) and
  speed panels; off the track the camera follows the best placed car on it; the race's
  classification when it ends (`OnlineResultsView`: Enter plays again, Esc leaves). The own pit
  box's yellow follows the server's boxes live (`RaceRenderer.markOwnBox`, the web's
  `markPitBox`): the server gives a box when the player joins and may move it (play again, a
  driver leaving); painted once with the track it showed a stale box where the car never stopped
  (fixed 2026-11-24).
- **The safety car** (R.3, 2026-11-24; the rules: [safetycar.md](safetycar.md)): the server runs
  it; the Mac follows it. `AltF1Core/Race/SafetyCar.swift` ports what a client needs:
  `SafetyCarInfo`, `GiveBack`, `RaceIncident` (decoded from `GrandPrixInfo`, optional fields),
  `safetyCarPlans`, `withSafetyCar` (the `Predictor` drives its car like the server) and
  `SafetyCarDelta` (the player's delta, counted on the predicted world); `RaceStanding.timePenalty`;
  `stepGame` never damages it (`safetyCarId`); `SafetyCarDelta.graceLeft` (R.3b). The app:
  `Render/SafetyCarEntity.swift` (rebuilt after the owner's photo, R.3b 2026-11-25, the Mac only:
  a red chrome GT under a deep clear coat, lofted: long bonnet, fastback glasshouse under a red
  roof, haunches flared over the wheels; black splitter, grille with chrome slats, skirts, diffuser
  with fins, four tailpipes, a full-width tail-light strip; a swan-neck carbon wing carrying the
  amber LED bar, a slim roof bar with its aerial; black ten-spoke wheels with red calipers; the white
  and black flames and `SAFETY CAR` on the doors, yellow `SAFETY CAR` plates; no maker's badge or
  sponsor. Its LED and roof lamps flash left and right from the call (waiting at the pit exit) while
  it leads,
  `OnlineSession.safetyCarLights`), `UI/GrandPrix/RaceControl.swift` (race control's board, top
  right: the blinking `SAFETY CAR` title, the rule, the delta green or red (only while it waits for
  the leader) and `BACK ABOVE YOUR DELTA · 4 s`, the place to give back,
  a penalty for 5 s), the panel's `· SAFETY CAR` and `+5s PEN`, an orange dot on the minimap.
- **Debris and yellow flags** (R.2), online and in single player's Grand Prix:
  [flags.md](flags.md#mac).
- **Dev**: `ALTF1_ONLINE=<address>,<nickname>,<practice|grandPrix>,<circuit name>` joins and
  enters at launch (with `ALTF1_AUTOPILOT`, `ALTF1_SNAPSHOTS`); `ALTF1_SAFETY_CAR=<m>` draws the
  safety car that far ahead of the followed car (behind if negative), lights flashing;
  `ALTF1_YELLOW_FLAG=<m>` a crash's debris and yellow flag post that far ahead.
- **Measured** (2026-11-23, a local server and a second player from a script): practice on Monza
  with both cars; a Grand Prix on Monza and Monaco with the other player as manager: lobby
  (waiting for the manager), qualifying, grid, the start lights, the race (stops required), the
  classification with Play again.
- **Measured** (2026-11-23, local server): connect, `hello` → `welcome` (14 rooms, 7 record
  boards), `ping` → `pong`, `enter` Monza's Grand Prix → `entered`, `grandPrix` (lobby, the probe
  as manager), snapshots at 30 Hz with the inputs acknowledged (tick 60: seq 56); an address with
  no server → `unreachable`.

## Rain (2.8)

`Render/Rain.swift`, only where it may rain (São Paulo), following the simulation's wetness live
(`RaceSession.wetness`):

- **Falling rain**: RealityKit particles (`ParticleEmitterComponent`, from its rain preset) in two
  layers carried with the camera (ahead of it by its speed): fine streaks close by, all falling the
  same height so each dies on the road and throws a splash (particles spawned at its death), and a
  curtain of fainter streaks further off that greys the distance.
- **A wet track**: every road, kerb and wall material (and the ground, the pit lane, the stands'
  concrete) darker, smoother and under a clear coat that mirrors the sky.
- **Standing water** from wetness 0.45, full from 0.75: the simulation's puddles, each a quad cut
  into an irregular pool with a soft edge (`RainTextures.puddleShapes`, four shapes), mirror-smooth
  and nearly black, the drops' rings spreading on it (`RainTextures.ripples`: 8 normal-map frames
  at 14 fps).
- **The turn, smoothly** (owner, 2026-11-30; `weatherStage`, as the web's: [weather.md](weather.md#the-turn-smoothly-owner-2026-11-30)):
  `RaceSession.weatherStage` reads the forecast ahead (the Grand Prix's, online the server's). The
  sky: the overcast sky (`ProceduralTextures.overcastSky`) on a dome round the camera (4.6 km, inside
  the far plane, beyond São Paulo's skyline), as opaque as it is cloudy, over the clear skybox; the
  scene lit by the overcast sky from half cloud on; once the dome is all but opaque (0.97) the
  overcast skybox takes its place behind it, unseen, and the dome goes when fully overcast (the
  rain GP's look as before; the dome a shade darker, 96%, to match it: measured). The sun dims with
  the cloud. The drops by `rain` (from a drizzle), the wet track and the puddles by `wet`.
- **Cars**: spray from the rear tyres by speed and wetness (`Mist`), the rain light flashing.
- **`Mist`**, not particles, for spray, smoke and dust: RealityKit's particles write their depth as whole
  squares, which the film pass took for solid plates (dark rectangles behind the cars). Its cards
  face the camera, are sorted back to front in one mesh and write none; at most 1 200.
- **Tyres**: the sidewall bands of all four compounds; the tyre panel offers 1–4 in the box.
- Dev: `ALTF1_WEATHER=rain|variable`, `ALTF1_WETNESS=<0…1>` (the look at that wetness).

## Dev options

Debug builds read environment variables (`Dev/DevOptions.swift`) to check the look without a
person at the keys: `ALTF1_START=<id>` (straight into that circuit's Test), `ALTF1_AUTOPILOT=1`,
`ALTF1_CAMERA=pov`, `ALTF1_SNAPSHOTS=120,900` (frames to save as PNG in the app's temporary folder,
`~/Library/Containers/com.altf1.racing/Data/tmp/`), `ALTF1_MODE=timeTrial|grandPrix` (with
`ALTF1_TEAM=<id>`, `ALTF1_WEATHER=rain|variable`, `ALTF1_WETNESS=<0…1>`, `ALTF1_GP=200:confirm,260:start1,…`: the GP's keys at those
frames), `ALTF1_CAMERA=orbit:<deg>:<m>:<m>` (look at the car from round it), `ALTF1_TELEMETRY=1`,
`ALTF1_TYRES=soft|medium|intermediate|wet`, `ALTF1_HUD=0`, the [damage's](#damage),
`ALTF1_QUALITY=high|balanced`, `ALTF1_GPU=1` (the GPU's milliseconds for the film pass, printed), `ALTF1_QUIT=1`, `ALTF1_TOUR=<lap>[:<m>[:<m>]],…` (snapshots without the HUD round the circuit: the
share of the lap, the height, and to look across the road the distance to its right, − left). A
snapshot is the 3D view with the HUD drawn over it by `ImageRenderer` (true layout and numbers,
flatter glass). Run the built binary directly:

```
ALTF1_START=monza ALTF1_AUTOPILOT=1 ALTF1_SNAPSHOTS=600 ALTF1_QUIT=1 \
  "<DerivedData>/Build/Products/Debug/AltF1 Racing.app/Contents/MacOS/AltF1 Racing"
```

## The model (X.1)

A 1:1 port of `01_packages/shared/src/{math,config,types,track,sim}`: the same functions under the
same names (`stepGame`, `buildTrack`, `locateOnTrack`, `resolveCollisions`, `placePuddles`…), the
same order of operations. Values are `struct`s (`Codable`, `Sendable`), so `GameState` copies like
the web's spread objects and encodes to the same JSON keys (the protocol, X.7). The web's
`CAR_PARAMS`-style constants are `CarParams.baseline` etc.; `Record<Surface, …>` is `SurfaceTable`.

JavaScript semantics kept on purpose (`Math/Angle.swift`): `jsSign` (sign of 0 is 0), `jsRound`
(halves round up), `jsMod` (`%` on numbers), `jsHypot` (**V8's `Math.hypot`**: normalised by the
larger value and Kahan-summed, not libm's `hypot`); ids sorted by UTF-16 code units; the impacts in
first-met order; the puddles' PRNG on wrapping 32-bit integers (`Math.imul`).

## Parity

`01_tools/swiftExport/fixtures.ts` records what the TypeScript computes and the Swift tests compare:

- `tracks.json`: every circuit compiled with its pit lane (every 7th sample and wall, every kerb
  and run-off) and 200 points round it (`locateOnTrack`, `surfaceAt`);
- `puddles.json`: Monza's and São Paulo's puddles;
- `protocol.json`: the multiplayer messages and nicknames ([Online](#online-x7));
- `audio.json`: the own car's sound: cues of a drive and the synthesizer's samples (A.2,
  [audio.md](audio.md#same-sound-on-web-and-mac));
- `flags.json`: the yellow flags tick by tick and every crash's debris on Monza (R.2);
- `safety-car.json`: the safety car's plans and the delta's speeds on Monza, its input every 20th
  tick out on the track and into the pit lane among two bots, the delta after each of those steps,
  a car beating its delta then back above it (the delta and its grace every 10th tick) (identical
  to the web's);
- `sim-<scenario>.json`: ticks of four races (state, inputs, next state; one in 30 plus every lap,
  sector, stop, reset and contact tick): **Monza** (4 cars in traffic, contacts, a reset, a full
  lap), **Monaco** (heights, damage, pit lane, limiter, a stop and its repair), **São Paulo**
  (rain and puddles, damage, pit lane), **Suzuka** (two cars over and under the bridge). Swift steps each recorded state once and compares: one tick
  at a time, so differences never pile up.

Results (2026-11-22): the compiled tracks, their locations and surfaces and the puddles are
**bit-identical**; a tick of `stepGame` differs at most by 1 ulp (≈1e-16, from `sin`/`cos`/`exp`:
Darwin's libm vs V8's fdlibm). The tests allow 1e-9 relative. Re-run the tool when the web's model
changes; the tests then show what the Swift port must follow.

## Circuit data

`01_tools/swiftExport/export.ts` imports `GP_TRACKS`, the generated scenery (`<id>Layout.ts`) and
land (`<id>Land.ts`) and writes per circuit `Circuits/<id>.json`:

- `id`, `definition` (the `TrackDefinition` as is: `points` of `{ at: { x, z }, width, height? }`,
  `pitLane`, `sectorPoints`, …),
- `scenery`: the layout's exports without their prefix, in camelCase (`MONACO_PIT_BUILDINGS` →
  `pitBuildings`); `TrackSpot`s stay `[t, offset]` pairs, `Vec2`s `{ x, z }`,
- `land`: the height grid of an elevated circuit (`minX`, `minZ`, `cell`, `cols`, `rows`,
  `heights`), else `null`;
- `props`: the circuit's own landmarks and paint (from Melbourne on), else absent;

and `Circuits/index.json`: `{ id, name, elevated, length }` in `GP_TRACKS` order (length: the
compiled lap's, m, for the menus). Re-run it whenever a
circuit or its scenery is regenerated. It only reads the web code and needs no `npm install`.

## Conventions

- Same units and axes as the web (metres, seconds, radians; ground `{ x, z }`, heading 0 = −Z):
  RealityKit is Y-up like Three.js, so no conversion layer.
- Keys are physical (`NSEvent.keyCode`), as the web's `KeyboardEvent.code`.
- Swift 6 with main-actor default isolation in the app; `AltF1Core` stays free of actors (plain
  value types, `Sendable`).
- Deployment target macOS 26 (Liquid Glass).

## Commands

```
node --import ./01_tools/resolveTs.ts 01_tools/swiftExport/export.ts   # circuits → JSON
node --import ./01_tools/resolveTs.ts 01_tools/swiftExport/fixtures.ts # parity fixtures
cd 04_macos/AltF1Core && swift test                                    # the model's tests
xcodebuild -project 04_macos/AltF1.xcodeproj -scheme AltF1 build       # the app
xcodebuild -project 04_macos/AltF1.xcodeproj -scheme "AltF1 Play" build # the app, Release (to play)
open 04_macos/AltF1.xcodeproj                                          # Xcode: ⌘R runs it
```
