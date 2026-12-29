# AltF1 Racing — Project Memory

Arcade F1-style racing game, low-poly 3D with the macOS app's detailed procedural surfaces on the
web too (G, from 2026-12-01; the original Krunker.io-style pixel look is being replaced), grip handling (no drift), first/third-person cameras, WASD controls.
Browser-first; must stay easy to wrap as a desktop app later. Multiplayer (client-server) comes later.
Repository: https://github.com/EneaFerri/altf1-racing (private, branch `main`).

## Working rules (top priority)

1. **Keep the repo clean.** Every file has an obvious home (see map below). No stray files, no dead code.
2. **Keep this file and `01_docs/` updated** with every meaningful change. When a topic grows, move it
   to its own `01_docs/*.md` and leave only a link here — this file is the index.
3. **Small steps.** One feature per step, then stop for the owner's review.
4. **Everything in English** (code, comments, docs).
5. **One circuit at a time.** While generating or changing a circuit, never touch any other
   circuit (its layout, theme, generated files or data), not even to regenerate it with a
   shared tool change, unless the owner explicitly says so. A shared change that would alter
   another circuit is kept from doing so (an option, a default that keeps the old behaviour), or
   left for the owner to decide. (Owner, 2026-11-17.)
6. **Naming:** project-owned top-level folders get a numeric prefix (`01_docs`, `01_packages`, `01_tools`) so they
   sort above generated stuff. `CLAUDE.md` and `README.md` keep their exact names (tools rely on them).

## Stack

TypeScript (strict) · Three.js · Vite · Vitest · ESLint + Prettier · npm workspaces.
Server: Node.js + `ws`. Rationale in [01_docs/decisions.md](01_docs/decisions.md).

## Repo map

- `01_packages/shared/src/sim/` — **Model** — `game.ts` (`GameState` with all cars + impacts + laps, `stepGame`, `SimContext` incl. per-car params and the rain's `weather`, `placeCar`/`removeCar`), `car.ts` (`stepCar`: brake pressure, grip, surfaces, spin, slope, power oversteer in the wet), `surface.ts` (wheel sampling + effects), `slipstream.ts` (tow from a car's wake), `laps.ts` (sector/lap timing), `damage.ts` (`CarDamage`, `stepDamage`, `damagedParams`, `puncturedTyres`: Grand Prix only), `pit.ts` (limiter, boxes, stops, a busy box skipped: Grand Prix only), `weather.ts` (`placePuddles`, `puddleShare`, `wetSurfaceEffect`, `trackWetness`, `tyreWetParams`, `startingTyres`: a wet track, as wet as its forecast), `tyres.ts` (`TyreState`, `tyredParams`, `wearTyres`: soft, medium, intermediate, full wet, Grand Prix only) _(Pure, one fixed tick. No `three`/DOM (ESLint). The server runs it too.)_
- `01_packages/shared/src/ai/` — **Bot** — `plan.ts` (`buildBotPlan`: racing line + speed profile, `botCarParams`), `driver.ts` (`botInput` → `InputCommand`, `BotMemory`; in traffic: following, passing, side by side), `pitPlan.ts` (`pitSchedule`, `pitDue`, `canSwitchPlan`: the bots' mandatory stops; the pit plan is `buildPitPlan`), `squad.ts` (`BotSquad`: single player's GP bots, plans and stops, weather stops, `wetLift`), `lapTime.ts` (`botLapTicks`: a class's flying lap, the bots' qualifying) _(Pure; see `01_docs/bot.md`)_
- `01_packages/shared/src/sim/collision/` — `resolve.ts` (`resolveCollisions`: pairs then walls), `walls.ts`, `cars.ts`, `collider.ts` (3 circles, `applyHit`, `kickSpin`), `types.ts` (`ImpactEvent`) _(See `01_docs/collisions.md`)_
- `01_packages/shared/src/track/` — `TrackDefinition` → `buildTrack()` → `Track` (+ `routes` for branches, `sectorStarts`, heights and grades when `elevated`: every circuit; `crossing`: Suzuka's bridge; `banking`: Zandvoort's and Madrid's banked corners; `runoffs`: the real run-offs, every circuit's (`gradedRunoffs`: with even edges, the four of 2.4v); `pitLane` on the real circuits, driven as one more route with `buildTrack(def, { pitLane: true })`: Grand Prix only, Phase 4); `query.ts` (`locateOnTrack`, `surfaceAt`, `gridSlot`); `layouts/` (`GP_TRACKS` in `index.ts`: the game's circuits, the real F1 ones and our own, Piacenza and Città Studi, in every mode; their files are generated; `testTrack.ts`: the Test Ring, the tests' fixture only) _(See `01_docs/track.md`)_
- `01_packages/shared/src/config/` — `sim.ts` (`TICK_RATE`), `car.ts` (`CAR_PARAMS`, `CAR_WHEELS`), `surfaces.ts` (`SURFACE_PARAMS`), `track.ts` (`TRACK_RULES`), `collision.ts` (`COLLISION_PARAMS`, `CAR_COLLIDER`), `bot.ts` (`BOT_PARAMS`, `BOT_DRIVER`), `slipstream.ts` (`SLIPSTREAM_PARAMS`), `slope.ts` (`SLOPE_PARAMS`: elevated tracks only), `teams.ts` (`TEAMS`, `BOT_CLASS_COUNTS`: single player's GP teams and drivers), `grandPrix.ts` (`GRAND_PRIX`: qualifying laps, race distances 4/8/12 or 1–24 `isRaceLaps`, mandatory pit stops `pitRule`, driving `penalties` (R, track limits), F1 `points`, start lights), `damage.ts` (`DAMAGE_PARAMS`: Grand Prix only), `pit.ts` (`PIT_PARAMS`: stops), `tuning.ts` (`TUNING_BASELINE`: provisional/final), `weather.ts` (`Weather`: dry, rain, variable; `Forecast`/`wetnessAt`, `FORECAST_PARAMS`, `RAIN_TRACKS`/`offersRain`, `WET_PARAMS`, `PUDDLE_PARAMS`), `tyres.ts` (`TYRE_PARAMS`: compounds' grip, traction, life, wet curves, power oversteer; `weatherCompound`), `safetyCar.ts` (`SAFETY_CAR_PARAMS`), `flags.ts` (`FLAG_PARAMS`) _(All tunable numbers live here; see `01_docs/tuning.md`)_
- `01_packages/shared/src/math/` — `vec2.ts`, `angle.ts`, `geometry.ts`, `spline.ts` (closed Catmull-Rom), `SegmentGrid.ts` (spatial grid)
- `01_packages/shared/src/net/` — **Multiplayer language** — `protocol.ts` (messages, `PROTOCOL_VERSION`, `ONLINE_MODES`, `MAX_PLAYERS`, `RECORD_MODES` and record boards, `parseClientMessage` validates untrusted input), `nickname.ts` (`checkNickname`, `nicknameKey`), `simContext.ts` (`onlineSimContext`: server and prediction run the same params, the GP's weather too), `quantize.ts` (`quantizeState`: snapshots rounded, the server's state too) _(Pure, shared by client and server; see `01_docs/multiplayer.md`)_
- `01_packages/shared/src/race/` — **Race rules** — `GrandPrix.ts` (`GrandPrix`: manager, weather, session best sectors, phases: qualifying, grid, start, race, results, play again; drivers with a given qualifying time, `addSimulated`; runs on any `GrandPrixRoom`: the server's `Room`, single player's `OfflineRoom.ts`), `qualifying.ts` (`qualifyingOrder`), `hold.ts` (`StartHold`, `heldInputs`, `startHold`, `lightsOn`: the F1 start, applied by server and prediction alike), `standings.ts` (`raceStandings`: order and gaps at the timing lines, pit penalties), `pitRule.ts` (`requiredStops`, `pitPenaltyTicks`: a stop every 4 laps, 25 s each one missing), `trackLimits.ts` (`fullyOffTrack`: the race's track limits; R and track-limits penalties in `GrandPrix`), `points.ts` (`racePoints`, `constructorStandings`: single player's GP), `teams.ts` (`teamLineup`: single player's GP seats, the bots' classes; `teamBoxes`, `squadBots`), `damage.ts` (`damageInPhase`: qualifying and race), `forecast.ts` (`drawWeatherTurn`, `raceForecast`: a variable GP's weather; `weatherStage`: how it looks, the clouds and rain ahead of the wetness), `flags.ts` (`stepYellowFlags`, `debrisLayout`: crashes' debris and yellow flags, both modes, web and Mac), `safetyCar.ts` (`SafetyCarDirector`: the safety car's periods, delta, overtakes, penalties; `withSafetyCar` drives its car: multiplayer's GP only) _(Pure; see `01_docs/multiplayer.md`, `01_docs/safetycar.md`)_
- `01_packages/shared/src/types/` — `InputCommand`
- `01_packages/audio/` — **Sound** (`@altf1/audio`, A) — `params.ts` (`AUDIO_PARAMS`), `engine.ts` (`gearFor`, `engineRpm`), `cues.ts` (`soundCues`: state + own input → `SoundCues`, per tick), `dsp.ts` (noise, biquad), `synth.ts` (`CarSynth`: the samples; also `@altf1/audio/synth`) _(Pure: no DOM or Web Audio (ESLint); ported 1:1 to Swift (`AltF1Audio`, bit-identical); see `01_docs/audio.md`)_
- `01_packages/client/src/audio/` — the web's sound player: `CarAudio` (a mode's own-car sound, `tick` after each step; M switches it), `carSynth.worklet.ts` (`CarSynth` on the audio thread; a ScriptProcessor over plain http), `synthMessage.ts`, `soundSettings.ts` (on or off, `localStorage`) _(Imports neither mode (ESLint))_
- `01_packages/client/src/core/` — `GameLoop` (fixed-step accumulator; Balanced caps the frames at 60, `frameDue`), shared by both modes _(Only place using `requestAnimationFrame`)_
- `01_packages/client/src/singleplayer/` — **Single player** — `start.ts` (mode menu: Grand Prix / Time trial / Test → (GP: team) → track menu → (GP: weather) → race), `SinglePlayerGrandPrix` (the GP against 9 bots: `GrandPrix` on an `OfflineRoom`, `BotSquad`, panel, lights, results), `SinglePlayerGame` (Time trial and Test: wires M-V-C, builds the track, keeps prev/curr state, owns live params; in Test the bot: B), `ghost.ts` (time trial's ghost), `localRecords.ts` (time trial's best lap per circuit, `localStorage`) _(Never imports `multiplayer/` (ESLint); see `01_docs/multiplayer.md`)_
- `01_packages/client/src/multiplayer/` — **Multiplayer** — `start.ts` (nickname → join → mode: Free practice / Grand Prix → track → race), `OnlineGame` (sends numbered inputs, draws the predicted room), `Predictor` (client-side prediction + corrections, the other cars' scaled to their speed), `OnlineGrandPrix` (GP panel, lights, manager keys, spectating, results), `recordsText.ts` (lap-record rows), `NetClient` (typed WebSocket), `serverUrl.ts`, `lobbyText.ts` (texts, mode menu rows) _(Never imports `singleplayer/` (ESLint); see `01_docs/multiplayer.md`)_
- `01_packages/client/src/race/` — **Grand Prix texts, both modes** — `grandPrixText.ts` (GP panel texts, `DriverLook`: how a driver is shown), `resultsText.ts` (podium and classification texts), `customLaps.ts` (the grid's own race distance), `raceControlText.ts` (race control's texts: yellow flags, safety car) _(Imports neither mode (ESLint))_
- `01_packages/client/src/controller/` — **Controller** — `bindings.ts` (drive keys, view keys, tick triggers, actions), `KeyboardController` _(Uses `KeyboardEvent.code` (layout-independent))_
- `01_packages/client/src/view/` — **View** — `SceneView` (scene, one `CarView` per car id with its livery, interpolation), `TrackView` (meshes from `Track` + theme), `ribbon.ts` (strip geometry), `CarView` (the car from `car/`, also see-through, for the ghost; height and pitch on an elevated track; red rear lights in night races and the rain; the tyres' band; the steering wheel turning, seen in first person), `SafetyCarView` (the safety car: red GT, flashing light bar), `TrackDebris` (crashes' debris and yellow-flag marshals), `FlagMarshal` + `flagMarshalArt.ts` (the GP's chequered flag at the line), `carDamageLook.ts` (how damage looks: bent or missing wings, flat tyres), `WindLines` (slipstream streaks), `NameTag` (online nicknames), pixel textures + liveries (`pixelTexture.ts`: team colours `TEAM_LIVERIES`, body and second colour), renderer (at the graphics quality's resolution), `quality.ts` (`GraphicsQuality`: High / Balanced, chosen on the start screen, kept in `localStorage`) _(Reads state, never writes it)_
- `01_packages/client/src/view/textures/` — the macOS app's procedural surfaces on the web (G.1): `noise.ts` (pure: hash, tileable fbm, normal maps), `surface.ts` (`surface`: drawn once per page at the quality's size, `surfaceMaterial`: colour + normal map on Lambert), `track.ts` (asphalt, gravel, kerbs, armco, tyre walls, concrete, catch fence, start chequer), `grounds.ts` (grass, mown grass, sand, paving, Lusail's, Spa's and Miami's painted run-offs) _(See `01_docs/themes.md#surfaces`)_
- `01_packages/client/src/view/car/` — the macOS app's car on the web (G.2): `loft.ts` (pure: superellipse sections swept with monotone cubics, tested), `carModel.ts` (`carModel`: the car's parts merged by finish, made once per livery and quality) _(See `01_docs/architecture.md`)_
- `01_packages/client/src/view/weather/` — `look.ts` (`rainLook`: the rain's look from any theme), `puddles.ts` (the puddles' mesh), `Raindrops.ts` (light falling rain moved in the vertex shader, `RAINDROP_PARAMS`; N switches it) _(Applied live by `SceneView.setWeather`; see `01_docs/weather.md`)_
- `01_packages/client/src/view/cameras/` — `CameraRig` (V toggle, Z look back, speed FOV), `ChaseCamera`, `FirstPersonCamera`, `params.ts` (`CAMERA_PARAMS`)
- `01_packages/client/src/view/hud/` — `Hud` + `hud.css` (F1-style timing strip; in the Grand Prix a sector table: this lap and own bests, purple = session best of all), `format.ts` (times, deltas, sector colours), `DebugOverlay` (F3: telemetry, last impact, damage), `DamagePanel` (bottom right, Grand Prix damage), `Minimap` + `minimapFit.ts` (bottom-left track map, dots and legend), `GrandPrixPanel` (top-left, online GP; purple stopwatch on the fastest lap), `StartLights` (F1 start gantry), `SoundBadge` (bottom centre: M · sound on/off), `RaceControlBoard` (top right: yellow flags, safety car, delta, give back, penalties), `ResultsScreen` + `results.css` + `pixelFigure.ts` (GP podium, classification card (single player: TEAM and PTS) and constructors' card)
- `01_packages/client/src/dev/` — Dev-only tools: `TuningPanel` (lil-gui, F2 in single player's Test: car, collision, camera, surface + bot params; damage on/off and params; rain on/off, wet params and the falling rain's look); the dummy car (F4) is wired in `singleplayer/SinglePlayerGame.ts` _(Dynamically imported under `import.meta.env.DEV`; absent from production builds)_
- `01_packages/client/src/view/themes/` — `theme.ts` (`TrackTheme`, `loadTheme`: one chunk per theme, loaded when the track is chosen), `realCircuitTheme.ts` (shared by real circuits), `monza.ts`/`barcelona.ts`/`monaco.ts`/`mexico.ts`/`singapore.ts`/`lasVegas.ts`/`saoPaulo.ts`/`baku.ts`/`jeddah.ts`/`lusail.ts`/`spa.ts`/`silverstone.ts`/`miami.ts` (the marina) and the 2026 season's other twelve (`melbourne.ts`…`yasMarina.ts`, their looks in `scenery/props/`), `piacenza.ts`, `cittaStudi.ts` + `<id>Layout.ts`, generated `<id>Land.ts` (every circuit's real land, Phase 3, 2.4m) (looks; layouts generated from OSM) _(See `01_docs/themes.md`)_
- `01_packages/client/src/view/scenery/props/` — a circuit's own landmarks, stands, kerbs and run-off paint as plain data both apps draw (every circuit from Melbourne on, Monza, Monaco, Barcelona, São Paulo, Silverstone and Singapore; Jeddah's kerbs and murals): `solids.ts` (`CircuitProps`: finishes, solids), `kit.ts` (stands, towers, wheel, bridges, flags… and placing them clear of the road; `paintOn`: kerbs and run-off paint in real metres), `masonry.ts` (old Italian buildings' parts: Piacenza's, Città Studi's), `shops.ts` (shop fronts, by trade), `<id>.ts`, `monacoPits.ts` and `monacoTunnel.ts` (Monaco's pits and tunnel), `piacenzaTown.ts` (Astrua's palace, the porticoes, the Osteria della Balera, Santa Brigida), `cittaStudi*.ts` (the Politecnico: its campus, Via Bonardi and the tunnel, the east), `props.test.ts`; drawn by `scenery/props.ts` with `textures/props.ts` and `textures/signs.ts` (painted boards) _(See `01_docs/themes.md#props`)_
- `01_packages/client/src/view/scenery/` — `placement.ts` (pure: clearance, scatter, track-relative spots, stands in pieces along bends, a stadium's bowl, moored boats, floodlight spots; tested), `ground.ts` (pure: the ground's height round an elevated track, on the real land, settled under the road; lakes at their own level; dry moats; a road sunk under the streets), `lawns.ts` (grass on a paved town, cut along the ground: Piacenza), `roofs.ts` (hipped tiled roofs: Piacenza), `shops.ts` (a town's shops, as generated: `ShopFront`), `onGround.ts` (props stood on it), `nature.ts` (incl. pines, Spa's spruces, volcanoes), `buildings.ts`, `realCircuit.ts` (pit lane, old oval), `town.ts` (city, sea, piers, pools, palms), `tunnel.ts`, `landmarks.ts` (Casino, chapel, domes, Singapore Flyer, SkyPark, durians, Sphere, Eiffel Tower, Bellagio fountains, Stratosphere, Flame Towers, Maiden Tower, Government House, Carpet Museum, Jeddah Tower, King Fahd's Fountain, Silverstone's Wing, Miami's Hard Rock Stadium; `onHorizon`: far landmarks on the horizon), `cityWalls.ts` (Baku's old town walls), `brakeBoards.ts` (Monza's distance boards), `night.ts` (night races: floodlights, stars), `yachts.ts`, `stadium.ts` (stadium bowls: Mexico City's Foro Sol and ballpark) _(See `01_docs/themes.md`)_
- `01_packages/client/src/view/menu/` — `ListMenu` (every list menu: mouse, W/S + Enter; optional `content`, live `setItem`), `ModeMenu` (start: Singleplayer / Multiplayer, Graphics: High / Balanced, Sound: On / Off), `TrackMenu` (single player's track), `NicknameScreen` (multiplayer, network-free), `RecordTable` (lap-record board), `dom.ts`, `menu.css` _(See `01_docs/architecture.md`, `01_docs/multiplayer.md`)_
- `01_packages/client/src/main.ts` — Bootstrap only: `ModeMenu` → dynamic import of the chosen mode
- `01_packages/server/` — **Multiplayer server** (Node + `ws`, TS run directly via `01_tools/resolveTs.ts`) — `Lobby` (nicknames, ids, liveries), `Room` (one circuit's authoritative race, input timeline with jitter buffer, damage on/off; a `GrandPrixRoom`), `GameServer` (with a shared `GrandPrix` per GP room) (rooms per mode and circuit of `GP_TRACKS`; messages; socket-free), `LapRecords` (lap records in SQLite, `node:sqlite`), `main.ts` (ws adapter with compression, timeouts, heartbeat, opens `data/records.db`), `netSim.ts` (dev: simulated bad network, `NET_DELAY_MS`…) _(`npm run server`; see `01_docs/multiplayer.md`)_
- `01_tools/openf1/` — Real-circuit tool (plain Node): OpenF1 + OpenStreetMap data in `data/` → generated `layouts/<id>.ts`; `circuits.ts` (+ `circuits2026.ts`: the twelve of 2.4l; `circuitsOwn.ts`: Piacenza, Città Studi) holds widths and adaptation; `ownLap.ts`, `ownPitLane.ts`: a circuit of our own, from its trace, with no pole; `runoffs.ts` (+ `runoffs2026.ts`) every circuit's real run-offs; `calibrate.ts` fits the scale to the real pole; `difficulty.ts` (+ `flatOut.ts`) checks that no corner the pole lifts for is taken flat; `pitLane.ts` (+ `locate.ts`; `pitMouth.ts`: its entry and exit) the real pit lane into the layout (Phase 4); `scenery.ts` → generated `themes/<id>Layout.ts` (`shops.ts`: a town's shops on their buildings); `terrain.ts` + `elevation.ts`: land heights (EU-DEM; SRTM outside Europe) and the track's elevation (Phase 3) _(See its `README.md` and `01_docs/circuits.md`)_
- `01_tools/carModel/` — the Mac's 2026 car, modelled in Blender by script (Python, run by Blender): `body.py` (every part, measured on photos), `driver.py` (the helmet), `shapes.py` (lofts, sweeps, aerofoils), `sculpt.py` (Blender: solids joined with fillets, the file), `build.py` → `04_macos/AltF1/Render/Car/car.mesh`; `SF-26.blend`, the finished car to look at in Blender _(See its `README.md`)_
- `01_tools/swiftExport/` — `export.ts`: the circuits' definitions, scenery and land → JSON for the macOS app; `fixtures.ts`: the TypeScript model's results for the Swift parity tests (both read only) _(See `01_docs/macos.md`)_
- `01_tools/resolveTs.ts` — Node loader: lets plain `node` run TypeScript importing `shared` (extensionless imports) _(Used by the OpenF1 tool, the Swift export and the server)_
- `04_macos/` — **macOS app** (Swift, Phase X) — `AltF1.xcodeproj` (folder-synced; schemes AltF1: Debug, to develop, and AltF1 Play: Release, to play), `AltF1Info.plist` (App Transport Security off: the server's plain ws://), `AltF1/` (app: SwiftUI + RealityKit: `App/`, `UI/` (Liquid Glass menus), `Input/` (`Keyboard`, `KeyCode`), `Audio/` (the own car's sound: `CarAudio`, `SoundOutput`: AVAudioEngine, `SoundSettings`), `Modes/` (`GameLoop`, `RaceSession`, `DriveSession`, `RaceScreen`, `GrandPrixSession`, `GrandPrixScreen`, `OnlineSession` + `OnlineScreen` (the online race), `Ghost`, `LocalRecords`), `UI/HUD/` (timing strip, minimap, F3 telemetry, `SoundBadge`: M · sound on/off), `UI/GrandPrix/` (GP panel, lights, damage, results, `RaceControl`: the safety car's board), `UI/Online/` (nickname and server address, record board), `Net/` (`NetClient`: the multiplayer socket, `Lobby`, `LobbyText`), `Render/` (ARView scene, `Rain.swift`: RealityKit rain, splashes, wet track, puddles with ripples, overcast sky; `Mist.swift`: spray, tyre smoke, dust; track meshes with the pit lane and wall styles, flying `Debris`, `SafetyCarEntity`, `YellowFlagPosts`, cameras, procedural PBR textures), `Render/Car/` (the 2026 PBR car, not on the web: `car.mesh` (generated by `01_tools/carModel`) + `CarModel`, `CarBody` the bodywork in its pieces, `CarWheels` the rims, `CarTyres` the treads and sidewalls, `CarMark` + `CarDecals` the Ferrari's sponsors, `CarEntity` the driver, what moves, liveries, its paint and carbon shaders, live wheel display, sparks, its damage: `CarWounds`, `CarDamageLook`, `CarShell`, `CarBreaks`), `Render/Film/` (the film pass over every frame: haze, grade, motion blur), `Render/Sky/` + `Render/Lifelike/` (the lifelike look, every circuit's: sky, surfaces, barriers, boards, marshals, grass blades, crowd), `Render/Scenery/` (each circuit's look and scenery: town, sea, yachts, landmarks, night lights; `Trees.swift` + `TreeTextures.swift`: lifelike trees by species; `PitCrew.swift`: Baku's pit lane cleared, garages, gantries, crews; `MexicoScenery.swift`: the Foro Sol, the ballpark, the volcanoes; `MonzaScenery.swift`: the old oval; `LasVegasScenery.swift`: the Sphere, the Eiffel Tower, the fountains, the Strat, neon; `JeddahScenery.swift`: the Jeddah Tower and King Fahd's Fountain on the horizon; `SilverstoneScenery.swift`: the Wing; `MiamiScenery.swift`: the Hard Rock Stadium, the marina; `PropsGeometry.swift` + `PropsTextures.swift`: the web's props in PBR; `PitScenery` in `PitCrew.swift`: the pit buildings), `Dev/` (Debug: autostart, autopilot, snapshots)), `AltF1Core/` (Swift package, optimised in Debug too: the model, a 1:1 port of `shared`: `Math/`, `Config/`, `Types/`, `Track/` (`buildTrack`, queries, `CircuitCatalog`), `Sim/` (`stepGame` and all of `sim/`, `Collision/`), `AI/` (bots), `Race/` (the Grand Prix engine, `OfflineRoom`), `Net/` (the protocol, nicknames, `ServerAddress`, `Predictor`), `Race/SafetyCar.swift` (the safety car online: plans, its driving, the delta), `Race/Flags.swift` (yellow flags and debris), `Scenery/` (placement, real land, triangulation, `CircuitProps`, `SignSheets`, `Lawns`, `TownRoofs`); `Resources/Circuits/` generated; `Sources/AltF1Audio/`: the sound, a 1:1 port of `01_packages/audio`, a second target of the same product; tests check parity with the TypeScript, bit-identical tracks, 1 ulp per tick) _(See `01_docs/macos.md`)_
- `01_docs/` — Topic docs _(See index below)_
- `03_F1Circuits/` — reference images of the real circuits (the "carbon" ones; shape and orientation of the layouts) _(See `01_docs/circuits.md`)_

Tests live next to the file they test (`*.test.ts`). Unused params must be prefixed with `_`.

## Commands

```
npm install        # once
npm run dev        # dev server (also reachable on LAN/Tailscale)
npm test           # Vitest
npm run typecheck  # tsc in every package, 01_tools/openf1 and 01_tools/swiftExport
npm run lint       # ESLint
npm run format     # Prettier
npm run build      # production build of the client
npm run server     # multiplayer server (port 8787, restarts on save); the client reaches it via Vite's /ws proxy
node --import ./01_tools/resolveTs.ts 01_tools/swiftExport/export.ts   # circuits → the macOS app's JSON
node --import ./01_tools/resolveTs.ts 01_tools/swiftExport/fixtures.ts # the macOS app's parity fixtures
cd 04_macos/AltF1Core && swift test                                    # the macOS app's model tests
xcodebuild -project 04_macos/AltF1.xcodeproj -scheme AltF1 build       # the macOS app
xcodebuild -project 04_macos/AltF1.xcodeproj -scheme "AltF1 Play" build # the macOS app, Release (to play)
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python 01_tools/carModel/build.py # the car's model → car.mesh (Blender 5.3+)
```

## Generated and local files (never edit, all git-ignored except the lockfile)

- `node_modules/` — installed libraries. Only one, at the root; Vite's cache lives in
  `node_modules/.vite` (`cacheDir` in `01_packages/client/vite.config.ts`). No package may get its own.
- `01_packages/*/dist/` — output of `npm run build`; safe to delete anytime.
- `package-lock.json` — exact dependency versions. **Committed**, never hand-edited.
- `.DS_Store` — macOS Finder metadata.
- `01_tools/openf1/preview/` — layout and elevation previews written by the real-circuit tool.
- `01_packages/server/data/` — the server's lap records (`records.db`, SQLite); delete to reset them.
- `04_macos/AltF1Core/.build/`, `.swiftpm/`, `xcuserdata/`, `DerivedData/` — Swift/Xcode build output and per-user state.
- `04_macos/AltF1Core/Sources/AltF1Core/Resources/Circuits/*.json` and `04_macos/AltF1Core/Tests/AltF1CoreTests/Fixtures/*.json` — **committed** but generated by `01_tools/swiftExport` (`export.ts`, `fixtures.ts`): never hand-edited.
- `04_macos/AltF1/Render/Car/car.mesh` — **committed** but generated by `01_tools/carModel`: never hand-edited.
- `02_screen_krunkerMap/` — local reference screenshots of the Krunker map the removed Kruncar track was based on (owner's, ~22 MB).

`.vscode/settings.json` hides `node_modules`, `dist` and `.DS_Store` from the VS Code file tree.

## Docs index

- [01_docs/architecture.md](01_docs/architecture.md) — MVC split, game loop, data flow
- [01_docs/track.md](01_docs/track.md) — track format & compilation, kerb/gravel rules, surfaces & grip, test track layout
- [01_docs/themes.md](01_docs/themes.md) — track looks: theme system, the real circuits' looks, OSM scenery of real circuits, placement rules
- [01_docs/circuits.md](01_docs/circuits.md) — real circuits: OpenF1 + OSM pipeline, widths, scale vs real pole time, results
- [01_docs/circuits2026.md](01_docs/circuits2026.md) — the 2026 season's other twelve circuits (2.4l, X.5k): data, lap times, pit lanes, looks, what is estimated
- [01_docs/piacenza.md](01_docs/piacenza.md) — Piacenza (2.4r), a circuit of our own on the town's real streets: lap, data, surroundings, what is estimated
- [01_docs/cittaStudi.md](01_docs/cittaStudi.md) — Città Studi (2.4x), a circuit of our own through the Politecnico di Milano: lap, data, surroundings, what is estimated, the sources' dates
- [01_docs/laps.md](01_docs/laps.md) — free-practice timing, sectors/checkpoints, validity, HUD
- [01_docs/collisions.md](01_docs/collisions.md) — walls, car-vs-car, solver, impact events, parameters, measured behaviour
- [01_docs/physics.md](01_docs/physics.md) — car model (grip, brake pressure), conventions (units, axes, heading), parameters, measured behaviour
- [01_docs/bot.md](01_docs/bot.md) — bot opponent: levels, racing line, speed profile, measured lap times
- [01_docs/tuning.md](01_docs/tuning.md) — tuning baseline (v3 final, the reference setup), status flag, re-tune workflow
- [01_docs/multiplayer.md](01_docs/multiplayer.md) — Phase 2: mode menu, singleplayer/multiplayer separation, lobby and nicknames, protocol, server room, dev setup
- [01_docs/elevation.md](01_docs/elevation.md) — Phase 3, 2.4m: every circuit's real heights (data, slope force, terrain, online)
- [01_docs/damage.md](01_docs/damage.md) — Phase 4: car damage (Grand Prix only): parts, impacts, off track, effects; R.1 punctures
- [01_docs/pitlane.md](01_docs/pitlane.md) — Phase 4: the real pit lanes (Grand Prix only): data, method, results
- [01_docs/weather.md](01_docs/weather.md) — 2.7: rain (puddles, wet look, wet physics, online)
- [01_docs/audio.md](01_docs/audio.md) — A: the own car's sound (cues, synthesizer, web player, parity with the Mac)
- [01_docs/tyres.md](01_docs/tyres.md) — T.1: soft and medium tyres (Grand Prix only): wear, stops, bots, online
- [01_docs/flags.md](01_docs/flags.md) — R.2: debris and yellow flags (the Grand Prix, both modes)
- [01_docs/safetycar.md](01_docs/safetycar.md) — R.3: the safety car (multiplayer's GP): rules, delta, overtakes, penalties, look
- [01_docs/macos.md](01_docs/macos.md) — Phase X: the native macOS app in Swift (layout, circuit JSON, conventions)
- [01_docs/roadmap.md](01_docs/roadmap.md) — phases and current status
- [01_docs/decisions.md](01_docs/decisions.md) — decision log (why we chose what we chose)

## Current status

- Phase 1 (single player, five tracks, bot): done.
- Phase 2 (multiplayer): lobby (2.1), client-side prediction and minimap (2.2), the online modes
  Free practice, Time trial with ghost (moved to single player in M.3) and the full Grand Prix incl. the chequered flag (2.3a–k),
  Mexico City (2.4a) and server lap records in SQLite (2.5a) done. More circuits (2.4) whenever
  the owner wants one. Protocol v34. **Next circuits** (plan in the roadmap): 2.4b one Monaco
  (with its heights) done; 2.4c Singapore (night race, town, landmarks) done; 2.4d Las Vegas (night race, the Strip, landmarks) done; 2.4e São Paulo
  (with heights): circuit, heights, pit lane and scenery (e.1–e.3) done, awaiting the owner's test. **2.4f Baku** (with its heights, above the Caspian): f.1 data, layout,
  pit lane and a first look and f.2 the web's landmarks and old town walls done, awaiting the
  owner's review; next f.3 the Mac's realistic scenery. **2.4g Jeddah** (owner 2026-11-29: night race; on the Mac
  realistic, concrete walls instead of guard rails, on the web too): g.1 data, layout, pit lane, web
  night look with concrete walls, Mac export, g.2 the web's Corniche (palms, marina, the Jeddah
  Tower and King Fahd's Fountain on the horizon) and g.3 the Mac's realistic scenery (concrete
  street walls with debris fences all round, date palms, the landmarks; X.5f) and g.4 corners you
  must brake for (turns 1–2, 4, 15–16, 27: `sharpCorners`, scale 0.8997) done, awaiting the
  owner's review. **2.4h Lusail** (owner 2026-11-29: night race, an open circuit with no guard
  rails: 20 m run-offs painted as the real one's (maroon, Sadu diamonds) on the desert's sand, the
  barrier far out; corners at the real speeds: `sharpCorners` radii; web and Mac,
  X.5g) done, awaiting the owner's review. **2.4i Spa-Francorchamps** (owner 2026-11-30: as
  realistic as possible, its real heights, coloured kerbs): data, layout with the real heights
  (EU-DEM, 102 m), corners at the real speeds, pit lane, the web's look (red and yellow kerbs, the
  run-off painted by the corners, the Ardennes' spruce forest) and the Mac's (X.5h) done; i.2 the
  stands stepped down to Eau Rouge, i.3 the track narrower (× 1.2) with sharper corners and the pit
  straight paved done, awaiting the owner's review (the car stays as it is: owner). **2.4j
  Silverstone** (owner 2026-12-01: "as realistic as possible", the SVG and four photos): data, layout
  (flat), slow corners at the real speeds (Brooklands, Luffield, Vale, Club), pit lane straight on at
  Vale across Club's inside (`pitLaneFollow`), the web's look (white and dark kerbs, the run-off
  painted teal and blue, mown lawns, OSM's 22 stands, the Wing) and the Mac's (X.5i: lifelike
  English trees, the Wing in PBR) done; j.2 (owner: "too wide, flat out, no walls where there are
  none") the real widths, an open circuit (20 m run-offs, gravel, a far tyre barrier), Village and
  the Loop sharp too: never braking now +5.9 s; awaiting the owner's review. **2.4k Miami** (owner
  2026-12-02: "as realistic as possible, brake hard where reality does", the SVG and three photos):
  data, layout, the slow corners at the real speeds (never braking +4.0 s), pit lane, the web's
  look (turquoise run-offs with palm shadows, the Hard Rock Stadium, the marina's yachts in turns
  7–8) and the Mac's (X.5j) done, awaiting the owner's review. **2.4l The rest of the 2026
  championship** (owner 2026-12-23: every missing circuit, web and Mac, as realistic as possible on the
  Mac; the existing ones untouched): Melbourne, Shanghai, Suzuka (its bridge), Sakhir, Sepang,
  Montréal, Spielberg, Hungaroring, Zandvoort, Madrid, Austin, Yas Marina, within 1.5% of the real
  poles, landmarks shared by web and Mac, the Mac's look (X.5k) done, awaiting the owner's review
  ([01_docs/circuits2026.md](01_docs/circuits2026.md)). **2.4m Real heights on every circuit** (owner
  2026-12-23), checked against Formula 1's figures, pit lanes level with the road, protocol v20 done,
  awaiting the owner's review ([01_docs/elevation.md](01_docs/elevation.md)). **2.4n Zandvoort's banking and
  a hard Monza** (owner 2026-12-24: nearly the real widths, corners at the real speeds, tricolour kerbs;
  every platform, protocol v21) done, awaiting the owner's review. **2.4o The twelve new circuits as
  hard as the real ones** (owner 2026-12-24: no corner flat out where reality isn't; the real run-offs and
  walls; Madrid's banked La Monumental; protocol v22) done, awaiting the owner's review
  ([01_docs/circuits2026.md](01_docs/circuits2026.md#as-hard-as-the-real-ones)). **2.4p The first thirteen
  as the real ones too** (owner 2026-12-24: real widths, run-offs, walls and corners that need lifting;
  protocol v23) done, awaiting the owner's review ([01_docs/circuits.md](01_docs/circuits.md#as-the-real-ones-24p)).
  **2.4q Jeddah's real shape** (owner 2026-12-24: the chicanes and the last corner as in reality; the road, its
  walls and its real kerbs traced on aerial photographs instead of OSM's line and `sharpCorners`, the road out to
  the walls, the run-offs' murals; protocol v26) done,
  awaiting the owner's review ([01_docs/circuits.md](01_docs/circuits.md#jeddah-as-the-real-one)). **2.4r Piacenza** (owner
  2026-12-25: a circuit of our own on the town's real streets, the surroundings just as the real ones; every platform,
  then, 2026-12-26, a new lap through Via Taverna, Piazza Borgo and Via Croce, the shops by their real names, Astrua's
  palace, the porticoes, the Osteria della Balera; protocol v28) done, awaiting the owner's review ([01_docs/piacenza.md](01_docs/piacenza.md)). **2.4s The starting grids centred** (owner 2026-12-27: each box
  in the middle of its half of the road, every circuit; protocol v29) done, awaiting the owner's review. **2.4t Every pit lane's entry and exit**
  (owner 2026-12-27: peeling off the track's edge, gently, no kerbs or grass across; all 26 circuits, web, server and Mac,
  protocol v30) done, awaiting the owner's review ([01_docs/pitlane.md](01_docs/pitlane.md#entry-and-exit)). **2.4u Monaco's pits and tunnel as the
  real ones** (owner 2026-12-27: the red lane, the garages open to the harbour, the tunnel's way in under the Fairmont past Portier;
  every platform, protocol v31; a car no longer leans in reverse) done, awaiting the owner's review ([01_docs/pitlane.md](01_docs/pitlane.md#monaco)). **2.4v Barcelona, São Paulo, Silverstone and Singapore
  as the real ones** (owner 2026-12-28: "everything must be equal to reality": the road traced on aerial photographs under the FIA's maps, widths,
  kerbs, run-offs and their paint, bridges; no `sharpCorners`; every platform, protocol v32) done, awaiting the owner's review ([01_docs/circuits.md](01_docs/circuits.md#four-on-the-photographs-24v)). **2.4w Singapore's walls and run-offs** (owner 2026-12-28: "the walls only where they are, colour the
  run-offs": the organisers' drawings, the streets' real asphalt, paint in swooping bands; every platform, protocol v33) done, awaiting the owner's review
  ([01_docs/circuits.md](01_docs/circuits.md#singapores-walls-and-run-offs-24w)). **2.4x Città Studi** (owner 2026-12-28: a new circuit of our own through the Politecnico di Milano's
  main campus, the tunnel from Building 2 to the Trifoglio, on to Buildings 25 and 26 and back; "everything must be equal to reality", photographs from
  2023 on; every platform, protocol v34) done, awaiting the owner's review ([01_docs/cittaStudi.md](01_docs/cittaStudi.md)). The Mac's list menus scroll past 6
  rows (a standard size) done, awaiting the owner's review. **The slipstream** felt
  from 2 s back (owner 2026-12-01, every circuit, web, server and Mac: `rangeTime`, `spread`), awaiting
  the owner's test. Jeddah's palms
  off the pit lane, and a variable GP's weather turning smoothly (`weatherStage`, web and Mac) done,
  awaiting the owner's review.
  **2.6 in progress** (netcode on weak
  connections): 2.6a input timeline with jitter buffer, 2.6b lighter snapshots (rounding +
  compression) and 2.6c smoother opponents and 2.6d a lighter replay on the web (owner 2026-12-01: the browser
  lagged on a poor connection; ~3× faster ticks, only the newest snapshot replayed) done; awaiting
  the owner's test over Tailscale.
  **2.8 (owner 2026-11-25) done, awaiting the owner's test**: variable weather on São Paulo
  (dry → rain or wet → dry during the race), intermediates and full wets (keys 3 / 4), wet grip by
  compound, power oversteer in the wet, bots changing tyres; the Mac's RealityKit rain (protocol
  v19; [01_docs/weather.md](01_docs/weather.md)).
  **2.7 in progress** (rain, chosen by the GP manager; São Paulo first): W.1 wet look
  (dev only, rear lights) done; W.2 wet physics (dev only, the owner's numbers) done; W.2b wet tyres and falling rain (N, the owner's look) done; W.3 rain in the online GP
  (protocol v15) done, awaiting the owner's test; next W.4 spray. 2.3l Grand Prix sector table
  (F1 colours, session bests from the server) done, awaiting the owner's test.
- Phase 3 (elevation on Monaco, online in every mode): done.
- Phase 4 (pit lane and car damage, Grand Prix only): 4a–4h done; **4i in progress**: the
  owner's test over Tailscale and tuning (cars made sturdier on 2026-11-04); P.1 solid pit wall
  (walls catch only from the front) and P.2 São Paulo's pit lane (gentle heights, boxes by the
  line, 240 m limiter, no grass) done, awaiting the owner's test.

- **M (menus and GP rules, owner 2026-11-19) in progress**: M.1 only the F1 circuits (Kruncar
  removed, Test Ring a test fixture), M.2 the singleplayer menu (Free practice, Time trial with
  local records, Test), M.3 multiplayer = Free practice + Grand Prix (protocol v16), M.4 custom
  GP laps (1–24, protocol v17) and M.5 mandatory pit stops (one per 4 laps, at most 4, 25 s each
  one missing) done, awaiting the owner's review.
- **S (single-player GP against 9 bots, owner 2026-11-19) in progress**: S.1 teams, drivers and
  liveries, S.2 bots in traffic and S.3 bots that pit, S.4 one GP engine for both modes and S.5 the single-player GP (Free practice
  replaced) and S.6 points and constructors done, awaiting the owner's review.

- **X (native macOS app in Swift, owner 2026-11-22) in progress**: RealityKit with a realistic PBR
  look, Liquid Glass UI, every feature, online on the same server. X.0 scaffolding (Xcode project,
  `AltF1Core` package, circuit JSON export, start menus) X.1 the model's port (track, sim,
  collisions, damage, pit, rain; parity tests against the TypeScript) and X.2 the first drivable lap
  (Test on any circuit: PBR track and car, sky, sun and shadows, chase and a real onboard view
  through the halo) and X.3 HUD and Time trial (timing strip, minimap, F3, ghost, local records), the
  car rebuilt after the owner's photos (lofted body, open cockpit with the driver) and X.4 bots and
  the single-player Grand Prix (parity tests, team liveries, the whole GP) done, awaiting the owner's
  review; X.5 scenery: a Monaco, b Singapore (night race) and c São Paulo (the lake, the town, the skyline, the Senna S's coloured kerbs) and d Baku (landmarks, lifelike trees and a line of them behind the walls; the pit lane cleared of buildings, garages, gantries and pit crews at every box) and e Mexico City (the Foro Sol's bowl with the GP's grandstand and podium, the ballpark, lifelike trees, the volcanoes; after the owner's photo the main stand's roof, painted run-off, parasols) done, awaiting the owner's review; the sun's shadows real everywhere in view on every circuit (owner 2026-11-29, approved); next
  the other circuits, one at a time. X.7 online (the web's server, Mac and browser together):
  X.7a protocol and socket, X.7b the lobby menus, X.7c online Free practice and X.7d the online
  Grand Prix done, awaiting the owner's test with friends (setup in the README). C.1 a more realistic car with its damage drawn and debris flying off done,
  awaiting the owner's review.
  **X.9** (owner 2026-12-23: "as realistic as possible, every small detail"; Mac): the
  film pass and the car's details everywhere, the lifelike look on the twelve circuits of 2.4l done,
  awaiting the owner's review ([01_docs/macos.md](01_docs/macos.md#lifelike)).
  **X.10** (owner 2026-12-23) the lifelike look on every circuit (the plain one removed), Monza's and
  Las Vegas' scenery, the rain on it, and the car rebuilt after the photos of Ferrari's 2026 car
  (Mac only: the web keeps its own, owner 2026-12-24) done, awaiting the owner's review.
  **X.11** (owner 2026-12-24) that car redrawn to measure (FIA sizes, photos: body, wings, wheels, tyres)
  done, awaiting the owner's review.
  **X.12** (owner 2026-12-24; Mac only) the Ferrari's sponsors, wider rear tyres, the wets' real
  treads, damage redone (the look only: the rules are the shared ones) done, awaiting the owner's review.
  **X.13** (owner 2026-12-27; Mac only) the car modelled in Blender after the SF-26 (`01_tools/carModel`), a real
  helmet with its visor done, awaiting the owner's review (else back to the previous car, in git).
  **X.14** (owner 2026-12-27; Mac only) what lies on the road after a crash is the car's own broken bits
  (no more blocks; the web keeps its own debris) done, awaiting the owner's review.
- **T.1 (tyres, owner 2026-11-23) done, awaiting the owner's test**: soft (red) or medium (yellow)
  at a stop (keys 1 / 2), wear, bots by their stint; web and Mac, online (protocol v18).
- **R (race incidents, owner 2026-11-24) in progress**: R.1 punctures (a red tyre or a set worn to
  95%: the car limps to the pits; web and Mac, no protocol change) done, awaiting the owner's test;
  R.3 the safety car (multiplayer's GP over 10 laps: delta, no overtaking, penalties; web) done,
  awaiting the owner's test; R.3b (owner 2026-11-25: the delta only while it waits for the leader,
  5 s to get back above it, a faster lap; web, server and Mac; the Mac's car rebuilt realistic after
  the photo) done, awaiting the owner's test; R.2 debris and yellow flags (the GP, both modes; web) done, awaiting
  the owner's test; the safety car on the Mac (online: model, prediction, delta, board; parity)
  done, awaiting the owner's test; R.2 on the Mac (both GP modes; parity) done, awaiting the
  owner's test; R.4 driving penalties (the GP's race, players only: +5 s per R, track limits 3
  free then +5 s each, `TL 2/3` on the tower; web, server and Mac) done, awaiting the owner's test.
- **G (the web's graphics like the Mac's, owner 2026-12-01; web only, every circuit at once, no
  lighting or tree changes) in progress**: G.1 the graphics quality (High / Balanced on the start
  screen) and the Mac's procedural surfaces (asphalt, kerbs, gravel, grounds, painted run-offs,
  barriers, with normal maps) and G.2 the car (the Mac's lofted car) and the onboard view (behind
  the helmet, through the halo; the safety car unchanged) done, awaiting the owner's review; next G.3 scenery,
  G.4 rain, G.5 glass menus and HUD ([01_docs/roadmap.md](01_docs/roadmap.md)).
- **A (audio, owner 2026-12-09) in progress**: each player hears their own car (engine, hard
  stops, off track and kerbs, crashes), synthesized, the same on web and Mac, Sound On / Off on the
  start screen and M in the race (the device sets the loudness). A.1 the web (`@altf1/audio`, the AudioWorklet player) and A.2 the Mac
  (`AltF1Audio`, bit-identical to the web; AVAudioEngine) done, awaiting the owner's ear
  ([01_docs/audio.md](01_docs/audio.md)).
- **Q (performance, owner 2026-11-30: the Mac runs hot) in progress**: Q.0 the **AltF1 Play**
  scheme (Release, no debugger or Metal checks) to play with done (owner: already cooler);
  Q.1–Q.4 **Light** (owner 2026-12-27: a third quality for less powerful Macs, nearly the same picture: 60 fps, 0.75 of the
  resolution) done, awaiting the owner's review ([01_docs/macos.md](01_docs/macos.md#performance-q-owner-2026-11-30-the-mac-runs-hot)).

Step by step history: [01_docs/roadmap.md](01_docs/roadmap.md).
