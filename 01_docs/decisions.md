# Decision Log

## 2026-10-21 — Stack: TypeScript + Three.js + Vite

- Everything is plain code (no editor-only scene/binary files) → easy to generate and review.
- Three.js is what Krunker.io uses; the look we want is native to it.
- One language for client and future server → the simulation is shared 1:1.
- Rejected: Godot/Unity (editor-centric workflow, harder to review diffs, no shared server code).

## 2026-10-21 — Custom arcade physics, no physics engine

- Arcade feel needs direct control over grip and yaw; a rigid-body engine fights that.
- Deterministic and unit-testable. Rapier may be added later for collisions only.

## 2026-10-21 — Product choices (from owner)

- Platform: browser first, keep desktop packaging easy.
- Look: Krunker-faithful (low-poly, nearest-filtered textures, full-res render).
- Third-person camera: chase cam by default.
- Language: English everywhere.

## 2026-10-21 — SI units and ground-plane axes

- The Model uses metres, seconds and radians; km/h exists only in the View.
- 2D vectors are `{ x, z }` (Three.js ground axes) and `heading` 0 = −Z, so `rotation.y = heading`
  with no conversion layer — fewer sign bugs between Model and View.

## 2026-10-21 — Kinematic car model instead of a tyre model

- Velocity split into forward/lateral parts, lateral part damped by `lateralGrip`; yaw driven
  directly by steering and speed. Few, intuitive parameters (see physics.md), easy to tune for fun.
- A tyre/slip-curve model (Pacejka-style) would be more realistic but harder to tune for arcade fun.
- Steering smoothing lives in the Model, so the server reproduces it exactly.

## 2026-10-21 — Dev tools via dynamic import

- lil-gui is a devDependency, imported only inside `if (import.meta.env.DEV)` → zero cost in production.

## 2026-10-21 — Multi-car state from step 4

- `GameState.cars` (sorted by id) and `stepGame(state, { [carId]: input }, ctx)` before any opponent
  exists: collisions, AI and networking will all plug into the same shape without refactors.
- Static data (track, params) goes in `SimContext`, not in the state: cheap ticks, small snapshots.

## 2026-10-21 — Tracks compiled from a spline, kerbs and gravel automatic

- Hand-authoring only control points keeps layouts quick to edit; `buildTrack` derives samples,
  kerbs (by curvature), gravel (outside tight corners), walls and grids deterministically.
- Explicit data only where design intent matters: high kerbs (`highKerbs`).
- Surfaces sampled per wheel and averaged, so half a car on the grass feels like half a penalty.
- High kerbs kick via `CarState.spin`, the same channel impacts will use.

## 2026-10-21 — Wider track (≥ 24 m) and a new layout

- Owner feedback after 4a: the 12 m track was too narrow for the car. Asphalt is now **variable
  width, never below 24 m** (`TRACK_RULES.minWidth`, enforced by `buildTrack`); width is set per
  control point and eased along the spline.
- The old layout could not simply be widened (chicane/hairpin inner walls would fold, sections would
  overlap), so the owner chose a **new layout designed for the size** (~1.94 km, 24–32 m), keeping
  the same sequence of features: long straight, hairpin, chicane with high kerbs, sweeper,
  double-apex, kink, final corner.

## 2026-10-21 — Smoother steering, camera on V

- Owner feedback: A/D turning felt abrupt. `yawRate` now has **inertia** (`yawResponse`), so corners
  are fluid instead of a step on every key press.
- The camera toggle is V (owner's choice), the usual view key in racing games.

## 2026-10-22 — Audit cleanup

- Removed unused code (`cross()`, `GameLoop.stop()`, `KeyboardController.dispose()`, phase-0 texture
  defaults and smoke test, obsolete `.vite/` ignore). They come back only when something uses them.
- `Surface` moved to `track/types.ts` so `config/` no longer depends on query code.
- Vite `chunkSizeWarningLimit` raised to 700 kB: Three.js alone is ~530 kB and can't be split further,
  so the default warning was permanent noise. (Dropped on 2026-11-05: themes load on demand.)

## 2026-10-22 — Collisions: own circle solver, forgiving by design

- Owner requirement: crashes must be fun and must not end the race or wreck the handling. Owner choices:
  "F1 arcade" car-vs-car intensity, a parked dummy car for testing, no visual or sound effects yet.
- **Own deterministic solver, not Rapier**: 3 circles per car + one-sided wall segments are enough, it
  stays inside `shared` (server-ready, no WASM), and every rule can be bent for feel. Rapier stays an
  option only if we ever need real rigid-body stacks.
- Collisions change only position, velocity and spin, so `stepCar` keeps its handling untouched.
- **Wall alignment assist**: walls turn the nose parallel to themselves. Without it, grip keeps pulling
  the car back into the wall and every scrape becomes a speed sink.
- **Spin kicks don't stack, and gentle contacts give none**: measurements showed tangled cars winding
  each other up to 60–75° through repeated small hits. With max-instead-of-sum and a minimum impact
  speed, the worst case stays under 30°.
- No damage model: it would punish the player for the whole race, the opposite of the goal.

## 2026-10-22 — Cameras: params in the client, cockpit glued to the camera

- Camera values are view-only, so `CAMERA_PARAMS` lives in `client/src/view/cameras/params.ts`, not in
  `shared/config` (which is for the simulation the server will run). It is tuned live from F2 like the
  physics (owner's choice: panel sliders, not in-game keys).
- First person shows the real nose + front wing (owner's request: judging direction and distances needs
  real perspective, so it is world geometry, not an overlay), plus a steering wheel and thin cockpit
  sides (owner's choice). A slim front tub in the car's colour (world geometry, first person only)
  joins the nose to the wheel, which otherwise looked like it was floating. The wheel and sides are a camera child laid out in screen units, so they
  cover a fixed small part of the screen at any window size or FOV. They are drawn with no depth test, so walls never cut through them
  when scraping.

## 2026-10-22 — Lap timing: free practice, sectors as checkpoints

- Owner's choices: free practice (endless laps, no start lights), 3 sectors with F1 colours, a reset
  invalidates the lap (no track-limits rule), a slim F1-like HUD at the top centre.
- Timing is simulation state in `shared` so the server can time laps later; times are integer ticks
  (deterministic; 16.7 ms is plenty for practice).
- The sectors double as checkpoints: only the next expected boundary counts, crossed going forward.
  That is enough because walls already stop real shortcuts.
- HUD in a system sans-serif with tabular figures: no font dependency, works offline and in a desktop
  wrapper.

## 2026-10-22 — Tuning frozen as a versioned baseline

- Owner's choice: the values in the repo become the defaults, with a status and version
  (`TUNING_BASELINE` in `shared/config/tuning.ts`). v1 (provisional) at the end of step 7; **v2
  (final)** after step 9a.5, the owner's reference setup (git tag `baseline-v2`).
- The flag is data, not a mode switch: the defaults are always the config files, and re-tuning uses the
  existing dev panel (F2 → Copy as code → paste → bump the baseline). No second "dev" set of values to
  keep in sync.
- The label is shown only in dev tools (F2 title, F3 overlay); players never see it.

## 2026-10-22 — Bot and tracks before multiplayer

- Owner's choice: two more Phase 1 steps before Phase 2. Step 8, a local bot with Easy / Medium /
  Hard levels; step 9, Monza, Barcelona and Monaco inspired tracks plus one inspired by a Krunker.io
  custom map (the project's visual reference; which map is still to be named).
- The bot is a real car in `GameState` with collisions, not a ghost: a real opponent, and the same
  path the server will use for bots and remote players.
- The AI only produces `InputCommand`s and stays pure in `shared`, so the server can run it in Phase 2.
- No menus yet: the bot level and the track are switched with keys, the level shown on screen.
  (Track part superseded the same day: see "Track menu" below.)
- Bot lap and sector times are not displayed (owner's choice): the level sets its pace, the timing HUD
  stays the player's.

## 2026-10-22 — Bot: input source, relaxed racing line, yaw-based speeds

- The bot sits outside the simulation and only sends `InputCommand`s; `stepGame` is unchanged. Its
  only memory (stuck counter) is plain data kept by the caller, so client and server can both run it.
- Racing line by iterative relaxation (each point to the midpoint of its neighbours, clamped to the
  allowed width): simple, deterministic, ~4 ms per build. Shifting the line to the inside of corners
  was tried first and was slower the more it cut.
- Corner speeds come from the car's `CarParams` (yaw limit), not from hand-set numbers per corner, so
  any track and any re-tune of the car keep working. Levels are multipliers on that.
- Owner's choices: blue livery for the bot, Medium at start, no bot timing on screen.
- `placeCarAhead` became `placeCar` (signed distance, adds a missing car) plus `removeCar`, used both
  by the bot (B) and the dev dummy (F4).
- Owner's feedback after driving: Easy kept, the first Medium dropped, the first Hard became Medium.
  Hard gets a +3% car (`performance`, through the per-car `SimContext.carParamsById`) and, on
  Kruncar, the shortcut.

## 2026-10-22 — Track menu before step 9

- Owner's choice: the Test Ring stays playable next to the new tracks, and the track is picked in a
  small start menu instead of with a key. The first new track is "Kruncar", inspired by a
  Krunker.io map ("KrunCar" by Keybi), sized so the Hard bot laps it in 40–45 s.
- The track list (`TRACKS`) lives in `shared`, not in the client: the server will offer the same tracks.
- Esc goes back to the menu with a page reload rather than tearing `Game` down: the renderer, the
  listeners and the dev panel all go away for free, and there is no state worth keeping yet.
  Revisit when there is (settings, multiplayer session).

## 2026-10-22 — Kruncar: layout from screenshots

- No map file is available (the owner isn't the map's author, so the Krunker editor can't export it):
  the layout comes from the owner's description of the corner order and 14 in-game screenshots.
  The screenshots stay local (`02_screen_krunkerMap/`, git-ignored, ~22 MB).
- Layout drafted as straights + circular arcs, then closed by solving two straight lengths, and sized
  by measuring the Hard bot until it lapped in ~45 s (owner's target). Shape first (9a.1), scenery
  later (9a.2), so the geometry can be reviewed on its own.

## 2026-10-22 — Kruncar look: themes per track, kerbs everywhere

- A track's look is a `TrackTheme` in the client, picked by track name (`themeFor`): the simulation and
  the server never need it, so it stays out of `TrackDefinition`. The Test Ring keeps the original
  look as the "classic" theme.
- Owner's choice: Kruncar's pink/white kerbs run along every edge **in the physics too** (new
  `TrackDefinition.kerbs: 'everywhere'`), so what you see is what you drive; and the fence comes
  closer (run-off 10 → 6 m). Bot lap times didn't change (its line keeps 3 m from the edge).
- Bridge decks are drawn over the asphalt but stay asphalt in the physics: same grip, no new surface.
- Scenery positions are plain data tested against the track (nothing inside the walls, rivers only
  under bridges); trees are seeded so the map looks the same on every load.

## 2026-10-22 — Forks: branches as extra routes, one wall outline

- Owner's choice: a **real fork** (not a wide road with an island drawn on it), the narrow road 14 m
  wide as an exception to the 24 m rule, Hard bot on the shortcut.
- A branch is compiled as a whole alternative loop (`Track.routes`) with the existing `buildTrack`
  machinery, rather than a new "graph" track model: the simulation, laps, bot and view keep working
  on closed loops, and only `locateOnTrack` (which road am I on?) and the wall outline know about
  forks. Progress on a branch is mapped onto the main loop, so lap timing needs no change.
- Walls of overlapping roads are cut where they lie entirely inside another road's drivable area,
  and kept where only partly inside: no gaps at the island's tips, at worst a short stub.
- The shortcut is ~10% shorter but slower for the bot (−2 s for Hard): the owner may want it
  faster; tune the zigzag's angle (`±12.5°` now) to trade difficulty against time.

## 2026-10-22 — Brake with pressure, S reverse (step 9a.4)

- Owner feedback: forward/back and steering feel right, the on/off brake doesn't. Space is the brake,
  S reverses (braking first while rolling forward), C is unbound.
- **Brake pressure** lives in the Model (`CarState.brakePressure`), like the smoothed steering, so the
  server computes the same braking: 30% on a tap, full after 0.6 s held, gone 0.1 s after release.

## 2026-10-22 — Drift: three designs, then removed (steps 3–9a.5)

- Step 3: an easy arcade drift (Space + steer; locked side, bounded slip, speed kept on exit), later
  blended into the current turn. Step 9a.4: no drift key, braking too hard in a fast corner slid the
  car. 9a.5: a smaller drift started by fast corners alone. The owner rejected each after driving:
  **grip-only handling**, the brake only slows the car down.
- Removed everything drift-related (Model state and params, surface/collision drift rules, bot drift
  logic). Hard's narrower racing line, only there for the drift, went back to the full width. The
  code is in git history (before tag `baseline-v2`) if it ever comes back.
- With it, the owner's F2 values became the defaults (`maxYawRate` 1.8 → 2.7, `yawResponse` 7 → 9.5),
  and Easy's `cornerSpeed` 0.65 → 0.5 keeps it ~20% slower than Medium.

## 2026-10-23 — Real circuits from open data (step 9b)

- Owner's rules: real shape (the PNGs in `03_F1Circuits/` as reference), real widths (the 24 m minimum is for imaginary
  tracks only), **Hard bot = real 2025 pole time**, sectors where they really are; car untouched.
- **Scale per circuit** is the lever for the lap time: our car is slower on straights and much
  faster in corners than an F1, so no single scale fits all; changing the car was ruled out
  (baseline v2 is the owner's reference).
- **Shape from OpenStreetMap, not OpenF1**: OpenF1 positions are map-matched onto one racing line
  (no width information at all, < 10 cm spread over ~1000 laps) whose chicanes are 8–10 m off the
  road; built on it, Monza's Roggia was a 200 km/h kink and the bots ran off. OSM's centreline,
  registered onto the OpenF1 lap, keeps the real corners; OpenF1 still gives times, sectors, speed.
- **Widths from published figures** (owner's choice when the data had none): each circuit's range,
  per section by real corner, × 1.6 for the game (one factor for all, not scaled with the lap).
- Corners too tight for our walls are opened only where the compiled track's walls really fold:
  a margin-based rule alone either left a fold or distorted the chicanes.
- Owner's feedback after driving Monza: real circuits get **only normal kerbs** (no yellow high
  kerbs that kick the car), **wider** (`kerbBand`, 1.5× the default band). The kerb band became a
  per-track value, defaulting to `TRACK_RULES`.
- The tool runs on plain Node (type stripping): `shared` became erasable-syntax only (one parameter
  property in `SegmentGrid`), which also suits the future Node server. `@types/node` added.

## 2026-10-23 — Real circuits' scenery from OpenStreetMap (step 9b.2, Monza)

- **OSM for the surroundings too**, through the same registration as the shape (`osmFrame`): real
  grandstands, pit lane, pit buildings, woods and Monza's old oval end up where they really are,
  with no hand-placed props, and the next circuits reuse the tool.
- **Positions relative to the wall** (`TrackSpot`), not absolute: the game's asphalt is 1.6× wider
  than the real one, so absolute positions would put stands on the run-off.
- **Pit lane decorative for now** (behind the wall): a drivable pit lane needs branches into the
  pits and rules for them; left for later.
- **Old oval as scenery only**: it is not a track of the game; on bridges where it crosses the GP
  track, removed where it shares the GP straights.
- **Wall styles by place** (concrete by stands and pits, tyres at gravel, armco elsewhere): what
  the real circuit looks like; the physics wall is unchanged.

## 2026-10-23 — Barcelona (step 9c)

- Same pipeline as Monza, no tool change: only the width marks were moved onto the real corners
  (Campsa; turn 13 and New Holland split) and the scale calibrated (0.915).
- **Sector tolerance per circuit** in the bot test: Barcelona's S1 (main straight + Renault) is 9%
  slower than reality because our car tops out ~80 km/h below an F1. The lap still matches the
  pole; the car is frozen, so the test allows 10% there instead of 7%.
- Scenery (9c.2): **Mediterranean look** and **GP circuit only** (karting, motocross and old chicane
  left out), owner's choices. Monza's theme logic moved into `realCircuitTheme.ts` so every real
  circuit shares it and only its look differs. The OSM tool became general: pit lane from several
  ways, footprint points located near their centre, footprints dropped where the wider game track
  leaves no room (Monza's output unchanged).

## 2026-10-23 — Baseline v3: faster car, real circuits recalibrated

- Owner's F2 change: `maxSpeed` 80 → 95 (top speed ~250 → ~283 km/h), frozen as baseline v3. The
  owner's idea: a faster car at the end of the straights makes braking and corner entry matter more.
- The Hard bot then lapped ~8% under the real poles; at the owner's request the GP circuits'
  scales were recalibrated (~+10%) to keep Hard = real pole. Tight corners stay hard (bigger
  braking, corner minimums +0–15 km/h): numbers in circuits.md. The scenery rule became "as far
  from every wall as from its own" (a Barcelona pit building came back too close at the new scale).

## 2026-10-23 — Monaco (step 9d)

- **Width × 1.2 for Monaco only** (owner's choice over × 1.6 and × 1.0): the real car-to-road ratio
  (4.4–6.5 cars side by side), so overtaking is as hard as in reality. × 1.6 made it easy;
  × 1.0 had the bots touching the walls. (Every circuit at its real width since 2.4p.)
- **Hairpins in the generator**: the Grand Hotel's legs are ~24 m apart and smoothing (how corners
  were opened) tightens a U-turn, so the limits never converged. Now opposite-facing neighbours
  are spread to 1.25 × both minimum radii (exactly 2 × leaves room only for a perfect semicircle,
  which smoothing can't reach); pushes stop within 1 cm (they approach their target geometrically
  and stalled 4·10⁻¹³ m short). Monza and Barcelona come out byte-identical.
- `lineDirection` was a placeholder (260): the first preview was upside down against the owner's
  PNG; 80 matches it.
- The Piscine entry got 12 m (the published maximum, an estimate): at 9–10 m the Hard and Medium
  bots ran wide on its exit; the bots are frozen, so the circuit's adaptation was the lever.

## 2026-10-23 — Monaco scenery, the town and the sea (step 9d.2a)

- **Town layers from OSM, opt-in per circuit** (`town`): Monaco's identity is its town, and OSM has
  it (heights included), so nothing is hand-placed but three grandstands (temporary, not in OSM;
  the owner wanted few). Monza and Barcelona stay byte-identical.
- **Buildings pushed out, not dropped**, when too close to the wall: dropping them emptied the
  streets; the street canyon is what Monaco looks like. Over the tunnel they stand on its roof.
- **The pit lane follows one stretch** and keeps only the run that fits: at Monaco it lies between
  the start straight and the Piscine, and the wider game track leaves no room for its entry from
  La Rascasse. The garages are generated (temporary boxes on the quay), never OSM's apartments.
- **Ground split into 50 m cells** (all tracks): a single huge quad hid Monaco's asphalt (depth
  precision); a latent bug that the other tracks hadn't shown yet.

## 2026-10-23 — Monaco's icons (step 9d.2b)

- **Landmarks by OSM name or POI**: OSM maps the Casino as a POI on an unnamed building, so a POI
  inside a footprint marks it; each landmark kind has its own small model on the real footprint.
- **Yachts generated, not from data**: OSM has the pontoons, not the boats; they're moored
  stern-to (as in Port Hercule) by a pure, tested rule, seeded so every load is the same.
- **Hills on the land side only**: Kruncar's mountain ring, on an arc away from the sea.

## 2026-10-26 — Look back and slipstream (step 10)

- **Look back is a view key** (Z, held, read every frame): it never enters `InputCommand`, so it
  costs nothing on the network later. The chase camera keeps smoothing behind the car while the
  view is flipped, so releasing Z never swings the camera round.
- **Slipstream = less drag + a small tow push.** The owner knew drag already existed but wanted the
  effect clearly felt: with thrust fading to 0 near `maxSpeed`, a drag cut alone gives only
  283 → ~305 km/h, so 1 m/s² of push on throttle brings it to the owner's 283 → 320 km/h (−45% drag).
- **Wake strength from the leader's speed**: the wake is made by the car ahead, so "proportional to
  speed" and "none below a minimum speed" are properties of the wake itself.
- **The factor lives in `CarState`**: it is computed in the deterministic sim, so the HUD % and the
  wind lines show exactly the same value, and the server will send it with the state.
- **Visuals chosen by the owner**: light wind lines on the screen edges (opacity ∝ tow, max 0.5 after the owner asked for more visible ones) and
  a SLIP bar + % in the HUD; no wake drawn behind the cars, no FOV kick.

## 2026-10-26 — Phase 2.1 plan: mode menu, nickname lobby, shared Test Ring

- **Split into sub-steps 2.1a–g** (rule 3): menu and separation first, then protocol, server
  lobby, client lobby, server room, online game, two-machine test.
- **Singleplayer and multiplayer fully separate** (owner's rule): own folders, dynamic imports
  per mode, an ESLint boundary between them, mode switches only through a reload.
- **Nicknames unique among connected players**, case-insensitive, freed on disconnect; no
  accounts yet. Same pure check on client (feedback) and server (authority).
- **One origin via Vite's `/ws` proxy**: no second port or URL to configure on other machines.
- **No client prediction in 2.1**: the simplest correct netcode first (server-authoritative,
  interpolated snapshots); prediction + reconciliation is 2.2, once two players can meet.
- **Server runs TypeScript directly** (Node type stripping + the existing extensionless-import
  loader, shared with the OpenF1 tool): no build step and no extra runtime dependency.

## 2026-10-26 — Multiplayer server, lobby and room (steps 2.1c–e)

- **`GameServer` has no sockets and no timers**: `main.ts` adapts `ws` and real time to it, so the
  whole lobby/room/message logic is tested with fake connections, and the server could later move
  to another transport untouched.
- **Ids never reused** (`p1`, `p2`, …): a late message from a player who left can't hit a newcomer.
  **Livery = lowest free index**, so colours stay few and stable.
- **`reset` latched until the next tick**: inputs and ticks don't line up one-to-one over a
  network, and a one-tick R press must neither vanish nor repeat.
- **Hello timeout (10 s) + ping heartbeat (5 s)**: sockets that never join, or laptops that drop
  off Tailscale without closing, can't keep a nickname or a car forever.
- **`welcome` carries the track name**: the client builds the room's track itself in 2.1f, and
  rooms on other tracks need no protocol change.
- **The loader moved to `01_tools/resolveTs.ts`**: the OpenF1 tool and the server both run
  TypeScript with plain Node; one copy for both.
- **Network-free screens**: `NicknameScreen` and `LobbyScreen` live in `view/menu` and only get
  callbacks and rows, so `view` stays free of either game mode (the ESLint boundary).

## 2026-10-26 — Online race (step 2.1f)

- **Straight onto the track** (owner): no lobby list after the nickname; the other players are seen
  on track with their nickname tags. `LobbyScreen` removed.
- **Snapshots played back 4 ticks (~67 ms) behind the newest**: two snapshot gaps at 30 Hz, so a
  single late packet never freezes the picture; the cost is ~67 ms of extra input delay until
  prediction (2.2). A render clock in server ticks, eased towards its target, snaps after big gaps.
- **No extrapolation**: when snapshots stop, cars hold still rather than guess (the disconnect
  menu follows if the socket closes).
- **Livery known before the car**: `players` precedes the first snapshot with a new car on the same
  ordered socket, so `SceneView` never has to recolour a car.

## 2026-10-26 — A room per circuit (step 2.1f+)

- **Owner's addition**: after the nickname the player picks Monza, Barcelona or Monaco; everyone on
  the same circuit drives together. The Test Ring is no longer offered online.
- **Rooms open on the first player and close on the last**: no idle simulations, and an empty
  circuit always restarts fresh. One `Room` per track, fully apart (state, players, snapshots).
- **Nicknames stay unique over the whole server**, not per room: one identity per player, and a
  later "switch circuit" needs no rename.
- **Protocol v2**: `welcome` lists the rooms (with player counts) instead of a track; `enter` /
  `entered` pick one. Old clients are rejected with `version`.

## 2026-10-28 — Online game modes (step 2.3 plan)

- **Three modes, chosen after the nickname** (owner): Free practice (today's room), Time trial,
  Grand Prix; each on Monza, Barcelona or Monaco. Rooms are keyed by mode + circuit.
- **Time trial alone** (owner): a private room per player, so no tow and no contact from anyone;
  the ghost is the session's best valid lap, recorded and drawn by the client only (view data).
- **Per-mode rules beside the simulation**: `Room` stays the authoritative simulation. Free
  practice has no rules of its own and a time trial is only a private room key (2.3c), so the one
  rules class is `server/src/GrandPrix.ts` (2.3e), flat beside `Lobby.ts` and `Room.ts`: no
  `modes/` folder or interface for a single implementation. The pure race rules (qualifying
  order, race standings, start hold) go in `shared/src/race/`.
- **GP manager** = the first player in; handed over to the longest-present player if they leave.
  Only the manager's GP commands are applied.
- **Qualifying = 3 timed laps each (Q1/Q2/Q3, no elimination)**: best valid lap counts; a tie goes
  to whoever set it first; no time → back of the grid. Reuses `LapState` unchanged.
- **Finished cars leave the track and their players spectate** (owner): nobody who is done can get
  in the way of a car still on a lap.
- **The manager can end qualifying or the race early** (owner): no timeouts; a disconnected
  player is DNF.
- **F1 lights start** (owner): five red lights a second apart, lights out after a random 0.2–1 s
  drawn by the server. Inputs before lights out are neutral on the server _and_ in the client's
  prediction (same shared function), so the start is predicted without a correction.
- **Closing a GP resets the circuit's room** and sends everyone back to the start through a page
  reload, like every mode change. _Superseded in 2.3i: each player plays again or exits (below)._

## 2026-10-28 — Grand Prix qualifying, start and race (steps 2.3f–h)

- **No hold before qualifying** (planned at first): it starts with an out-lap, so nobody gains
  from leaving first.
- **A car that is done leaves the simulation, its player stays** (`Room.retire`): inputs are still
  queued and acked, so the client's prediction keeps running (without the own car) and spectates.
  A room is empty only when no player is left.
- **One shared start hold** (`heldInputs`): the server's `Room` and the client's `Predictor` apply
  the same function to the same `hold` sent in `grandPrix`, so lights out happens on the same tick
  everywhere. The grid waits with an open-ended hold (`HELD`, JSON-safe instead of Infinity).
- **Race order and gaps at the timing lines**, like an F1 timing tower: the server records the
  tick each car passes the start and sector lines; order = lines passed, then who got there first;
  gap = difference at the last line both passed. Simple, exact and the same for everyone; the
  price is that an overtake shows at the next line, not at once.
- **The client's GP logic in its own class** (`OnlineGrandPrix`): panel, lights, manager keys,
  hold and spectating, so `OnlineGame` stays the same for every mode.
- **No F3 telemetry overlay in a Grand Prix** (owner): its top-left corner belongs to the GP panel.

## 2026-11-01 — Grand Prix results and play again (step 2.3i)

- **Each player chooses, no manager close** (owner, replaces "the manager closes the GP"): after
  the podium and the classification every player picks **Play again** or **Exit**. The first Play
  again turns the circuit's GP into a new lobby (that player is its manager, newcomers welcome);
  the others join it with their own Play again until it starts. Nobody waits for an idle player.
- **Same room, no reload for Play again**: the server resets the `GrandPrix` and the cars, the
  client stays in its `OnlineGame`; `grandPrix` gains `drivers` because the room may now hold
  players who are not in the GP (still on the card). Exit stays a reload to the start screen, like
  every mode change.
- **Podium 20 s, Enter skips** (owner): swaying pixel drivers in the livery colours, the winner with
  the cup. Drawn as DOM over the scene (a canvas sprite scaled with `image-rendering: pixelated`),
  not in 3D: no camera work, same look as the menus.
- **The card is a `ListMenu`** (with a `content` slot and `setItem`) so it behaves like every menu.

## 2026-11-03 — More circuits (Phase 2.4): one list, every mode

- One circuit per step; each is offered in single player and in every online mode. The real F1
  circuits are one list, `GP_TRACKS` (shared `track/layouts/index.ts`), next to `TRACKS`: the
  server's rooms (formerly its own `ROOM_TRACKS`) and the tests follow it, so a new circuit is one
  line there.
- Mexico City (2.4a): real widths × 1.4 (owner's choice, not 1.6). With no published widths, they
  are measured on OSM's asphalt areas: traced from aerial imagery like the centreline, better than
  guesses. Run-off 6 m, the most its tight corners leave room for.
- A stadium the track runs through (Foro Sol) is an optional circuit feature (`stadium`: its OSM
  way, as its name changed), drawn as a bowl of stands along its outline: not a town landmark,
  which only town circuits have.

## 2026-11-03 — Mexico City after the owner's first test (2.4a)

- "You must brake for the 90° corners": width hardly changes how fast they go (× 1.0 to × 1.4,
  measured), the apex does. Our car turns far tighter than an F1, so a real round apex is nearly
  flat out on a wide line. The 90° corners are rebuilt sharp (`sharpCorners`: straight legs, the
  tightest arc the walls allow), run-off 4 m to let them be tight; the width stays × 1.4 (owner).
  A per-corner rule, not a car change: the car stays frozen.
- Stands "placed at random" were OSM's sports park ones (pitches, a ballpark, a gym). Rules, not
  hand edits of generated data: a stadium's own stands face its field (drawn as its bowl), a
  reach from the track per circuit, an explicit list of non-stands, and the GP's temporary
  grandstands placed by hand where they really are.
- The park around is drawn from OSM (buildings with heights, domes, lakes) like Monaco's town,
  but as its own layer (`surroundings`): no sea, garages or tunnel rules.

## 2026-11-03 — Elevation (Phase 3): single player, Monaco v2

- Scope (owner): single player only, on a test map, Monaco v2; online and every existing circuit
  stay flat and untouched. Phase 2.4 carries on in parallel.
- Track heights from OpenF1 `location.z`: F1's own positioning, the same feed as x/y, and it
  matches the published height difference (41.9 m vs 41.8 m). Land from EU-DEM 25 m
  (OpenTopoData), aligned to the track.
- Owner's choices: real physics but mild (a tunable factor on the slope force), real gradients
  (heights × scale), its own scale calibrated on the pole, the town on the real terrain.
- After trying it (3c): heights in real metres, not × scale. The real gradients felt too much; the
  height difference is the real 41.6 m, the gradients ~12% gentler (the track is 1.133 × longer).
- 3d, Monaco v2's land: the harbour front set at 2.5 m above the sea (owner), not the median fit.
  EU-DEM is a surface model, so it is made bare ground (an opening of 40 m) and only used from 40 m
  past the walls, blending to 200 m: nearer, the road's heights are the better ground. Buildings
  rise at least a floor above their uphill side, as Monaco's are built into the slopes.
- 3f (owner, after the 3e test): Monaco v2 online too, in every mode. No protocol change: the
  room list carries the name and both ends build the same track.

## 2026-11-04 — Lap records in SQLite (step 2.5a)

- Built-in `node:sqlite` (Node 26) rather than a JSON file or a database server: real queries and
  atomic writes, one local file, no new dependency, nothing to install on the server machine.
- Only the server's own valid laps count, never a time sent by a client: the simulation is
  authoritative, so the records are too.
- Time trial and Grand Prix (qualifying and race) have boards, Free practice doesn't: it has no
  rules (laps among others' cars, anyone can come and go). The two modes stay apart: a race lap
  with others on track is not a time-trial lap.
- One spot per player (by `nicknameKey`), top 10: a board of the fastest drivers, not of one
  player's ten laps. Nicknames aren't accounts, so whoever uses a nickname owns its record.
- Sent in the `welcome` (a few kilobytes at most) instead of a request/answer message: the track
  menu needs them right away and they change rarely.

## 2026-11-04 — Phase 4 plan: damage and pit lane, Grand Prix only

- Only the online Grand Prix gets damage and a drivable pit lane: the other modes (and their
  tuning, bots and lap records) stay untouched, and a race is where damage and strategy matter.
- Tyres take damage only, no wear: with races of 4–12 laps, wear would mostly add a forced stop;
  this way pitting is a choice caused by incidents.
- Damage never retires a car (a floor on its effects): arcade, and a damaged car can always reach
  the pits.
- The stop is automatic in the box (limiter, stop, repair time by damage): the skill is in driving
  in and out, not in a stopping minigame.
- Built on what exists: `ImpactEvent` and `wheelSurfaces` as damage sources, per-car params for the
  effects, `StartHold` for the stop, branches for the pit lane road, OSM's `pit_lane` already
  extracted for the scenery.

## 2026-11-05 — Track themes loaded on demand

- The real circuits' generated scenery (`<id>Layout.ts`, `monacoV2Land.ts`) had grown the main
  view chunk to ~1.2 MB. `themeFor` became `loadTheme`, one dynamic import per theme, awaited by
  each mode's `start.ts` once the track is chosen and handed to `SceneView`: only the chosen
  circuit's scenery is downloaded. The biggest chunk is now ~400 kB, so Vite's default 500 kB
  warning is back (the 700 kB `chunkSizeWarningLimit` is gone).

## 2026-11-07 — Inputs on a timeline of slots (2.6a)

- Over Tailscale, players on a weak connection found the game unplayable. Cause: the server ran
  "the next queued input" and, with none waiting, repeated the last one without using a `seq`.
  Every stall (jitter, a TCP retransmission) therefore gave the server's car extra ticks that the
  client's prediction learned of at once (the own car thrown forward by the stall), and the burst
  after it overflowed the 6-input cap (thrown back).
- Now one `seq` slot per tick, always: a missing input is guessed (the last one) and its late
  arrival thrown away. The guess is right while the keys don't change, so most stalls cost nothing.
  Standard approach of fast multiplayer racing games; no protocol change.
- The buffer adapts one tick at a time instead of a fixed size: a good connection keeps the
  shortest delay (what the others see of this car), a bad one gets up to 250 ms, and each change
  costs at most one tick of motion, glided by the prediction.
- TCP (WebSocket) stays: an unreliable WebRTC channel would remove head-of-line blocking but is a
  big job; only if 2.6a–c aren't enough.

## 2026-11-07 — Lighter snapshots: rounding + permessage-deflate (2.6b)

- The snapshot stays the whole `GameState` in JSON: no delta encoding or binary format to keep
  in step with every new field. Compression with each socket's history (`perMessageDeflate`)
  does most of the job by itself: successive snapshots repeat their keys and most values.
- Full doubles are noise to the compressor, so the numbers are rounded to 4 decimals. Rounding
  only what is sent would make the client predict from a state the server doesn't have: the
  server rounds its own room instead, before each snapshot, and goes on from exactly that.
- Cost: a little CPU on the server and ~tens of kB of zlib memory per socket, fine for 8 players.

## 2026-11-17 — One Monaco, and the next three circuits (2.4b–e plan)

- Owner: only the Monaco with real heights stays, named **Monaco** (files and constants
  `monacoV2` → `monaco`); the flat one removed (it had no lap records on the server); v2's moved
  under "Monaco". Protocol v14 although no message changed: the name now means another track.
- The tool's `data` field (a circuit built on another's data) only served Monaco v2: removed.
- Next circuits (owner): **Singapore** and **Las Vegas** flat, **São Paulo** (Interlagos) with its
  real heights. Order: Singapore, Las Vegas, São Paulo, one step each with the owner's test.
- Las Vegas's target is the **2024 pole** (Russell 1:32.312): the 2025 qualifying was wet (Norris
  1:47.934), a time far from the track's dry pace.
- Singapore and Las Vegas are night races: a **night look with lights** (owner), a new option of
  the real-circuit look (dark sky, low ambient light, emissive floodlights and windows; no dynamic
  lights per lamp, for speed). Built once in Singapore's step, reused by Las Vegas.
- EU-DEM covers Europe only: Interlagos's land comes from another OpenTopoData dataset (SRTM 30 m),
  chosen per circuit in `circuits.ts`.

## 2026-11-18 — Rain (2.7 plan)

- Owner: a **generic rain mode**, tried on São Paulo; the **Grand Prix's manager** chooses it in
  the **lobby**, for the whole GP. No raindrops (grey sky, haze, wet road, puddles); spray behind
  the cars as a last, separate step. Wet laps go into the **same lap records**. In single player
  the rain is a dev tool only (F2, `?rain`).
- Puddles are part of the **simulation**, not only drawn: placed once per track by a pure,
  seeded function in shared, so the server, the prediction and the view agree on every one
  without sending them over the network.
- The rain's look is derived from the theme (`rainLook`), not written per circuit: any track can
  have it later without touching its theme.

## 2026-11-18 — The rain's numbers (2.7 W.2)

- Owner (F2): a much harder wet than the first guess: `WET_PARAMS` grip 0.5, traction 0.95,
  brake 0.59, puddle grip 0.1, traction 0.3, drag 2.3. The rain is a real challenge (braking +61%,
  laps ~13% slower), a puddle nearly frictionless. Every other group unchanged: baseline v3 stays.

## 2026-11-18 — Falling rain after all, light (2.7 W.2b)

- Owner: the rain should show falling drops, light (no lag, the view stays clear), with **N** to
  switch them off on one's own screen; and every car on **wet tyres** (the blue band) in the rain.
- The drops are one `LineSegments` moved and wrapped round the camera in the vertex shader: the
  cost stays the same whatever the count (no CPU work per drop), one draw call. Rejected: a 2D
  screen overlay (reads as UI, not as weather) and CPU-animated particles (cost per drop).

## 2026-11-18 — Wetter still, and a heavier-looking rain (2.7 W.2b)

- Owner (F2): `WET_PARAMS.grip` 0.5 → **0.3** (Hard bot on São Paulo +24% instead of +13%), and the
  falling rain's look: `RAINDROP_PARAMS` 2 m long, 80% opacity, 22 m/s, slanted 0.3 / 0.1 (the
  count, box and clear space round the eye unchanged).

## 2026-11-18 — Protocol v15: the Grand Prix's weather (2.7 W.3)

- One more `gp` command (`weather`) and `GrandPrixInfo.weather`. The puddles are never sent:
  every machine places them from the track (`placePuddles`), so the message stays one word.
- The choice is the lobby's only: fixed from qualifying on, so nobody's qualifying and race run
  in different weather. Kept after play again (the same group usually wants the same race).
- Which tracks offer it: one list in shared (`RAIN_TRACKS`), checked by the server; the other
  circuits stay exactly as they were (rule 5).

## 2026-11-18 — Grand Prix sector colours, F1 style (2.3l)

- Owner: in the Grand Prix, purple = the best of every driver (not only one's own), green = own
  best, yellow = slower, with two rows (this lap, own bests) showing the times.
- Purple is **per session** (lobby, qualifying, race), like F1's, and computed by the **server**
  (`GrandPrixInfo.sectorBests`): the same for everyone, and a driver's best survives them leaving
  the track (a client could only see the cars still in the room). It rode on the unreleased v15.
- Other modes keep the old colours (purple = own record), for now.
- Live (owner): a sector counts the moment it is done on a lap still valid, not only once the lap
  is finished: the server reads `currentSectors` every tick, the HUD keeps the own live bests.

## 2026-11-18 — Walls catch only from the front (pit wall, 4i P.1)

- The bug: the pit wall is two one-sided walls back to back, ~1 m apart; the anti-tunnelling catch
  (2 m behind a wall) let the far one grab a car scraping the near one, and the deepest contact
  won: the car was thrown through.
- Fix in the solver, not the data (owner: for every circuit): a wall catches a circle from behind
  only if it started the tick in front of it. Exact and general (any thin wall, any gap), keeps
  the anti-tunnelling, changes nothing else (every measured test unchanged). Rejected: a smaller
  catch depth per wall (weaker anti-tunnelling) or moving the walls apart (regenerating every
  circuit).

## 2026-11-18 — São Paulo's pit lane: options of the tool, not hand edits (4i P.2)

- The layout is generated: the fixes are tool options set only in São Paulo's config
  (`pitLaneMaxGrade`, `pitBoxesAtLine`) and a theme option (`groundUnderRoutes`), so every other
  circuit's data and ground stay exactly as they were (rule 5); only `layouts/saoPaulo.ts`'s
  `pitLane` was regenerated.
- Boxes by the start line, 20 m apart (owner): like the real garages, and the limiter only round
  them. Most of the 1350 m lane is then driven at full speed.
- Heights: the lane can't be level with both the top and the bottom of the Senna S. The step is
  ramped at 5%, half above one and half below the other.

## 2026-11-19 — Only the F1 circuits; the Test Ring stays as a fixture (M.1)

- Owner: only the real F1 circuits in every mode; Kruncar and the Test Ring out of the game.
- The Test Ring stays in `shared` as the tests' fixture (owner's choice): dozens of sim, collision,
  bot, server and prediction tests drive on it, with measured numbers; moving them to a real
  circuit would change those numbers for nothing. It has no theme and is in no list.
- Kruncar is deleted completely, with what only it used (rivers, bridges, barn, hay, chevron boards,
  balloons, its textures, `cornerApexes`, `besideTrack`). The generic track features it was the
  only user of (`kerbs: 'everywhere'`, shortcut branches and the bot's `shortcuts`) stay: the pit
  lanes use the branch machinery, and removing the rest would touch the track compiler for every
  circuit.

## 2026-11-19 — Time trial moves to single player (M.2, M.3)

- Owner: single player = Free practice, Time trial, Test; multiplayer = Free practice, Grand Prix.
- Single player never touches the network, so its time trial records are this browser's own
  (`localStorage`, owner's choice), one best lap per circuit; the server's boards stay for the
  Grand Prix. Storage is never trusted to be there (private window, blocked): no records then.
- The ghost moved to `singleplayer/` (its only user) and lost the prediction's redo/skip handling:
  single player records every tick in order.
- F2 tuning stays dev-only (owner): the Test mode is in every build, its dev tools only under
  `npm run dev`.

## 2026-11-19 — Custom race distance and mandatory pit stops (M.4, M.5)

- Owner: the race over 4 / 8 / 12 laps or any number from 1 to 24; a mandatory stop every 4 laps
  (rounded down, at most 4), 25 s for each one missing, no limit on extra stops.
- Custom distance on the grid: 4, then ←/→ and Enter (owner's choice over a list menu): the race
  is started from the driving screen like the presets, no menu over the grid.
- The penalty counts for every classified driver (owner): at the flag for a finisher, and in the
  results for anyone still racing when the manager ends the race, on the laps they completed (so
  a race stopped after 3 laps asks no stop). A DNF never gets one. A driver still racing is never
  penalised live: they can still stop, and the tower would otherwise jump around.
- Every finisher drives the full distance (there is no "lapped cars finish with the leader"), so
  ordering finishers by race time + penalty is exact; a penalised finisher can drop behind one who
  finishes later.

## 2026-11-19 — Single-player Grand Prix: teams and bot classes (S.1)

- Owner: 5 teams with the real drivers (Polimi: IngConti, Margara), 5 Hard and 4 Medium bots,
  strength Mercedes > Ferrari = Red Bull > McLaren > Polimi with Red Bull taking the Medium in the
  tie; the player replaces a random driver of the chosen team.
- Classes are given by rank, not per team: the 9 bot seats in strength order, the first 5 Hard. So
  there are always 5 Hard and 4 Medium whichever seat the player takes (taking a Hard seat moves
  the Hard one down the order).
- Team colours are liveries with an optional stripe colour and sponsor letters: the multiplayer
  and Test liveries stay exactly as they were (white stripe, no sponsor).

## 2026-11-19 — Bots in traffic: simple rules, measured (S.2)

- Rules in the driver, not in the plan: the racing line and speed profile stay the same (every
  single-bot lap time unchanged); traffic only lowers the target speed and shifts the aim sideways.
- The first version (pull out early to pass, follow with a wide safety margin) cut the contacts
  but no Hard bot ever passed a Medium one: held behind with a margin the follower lost the tow and
  only had its +3%. Following close and pulling out from the tow (18 m) gives real overtakes; the
  contacts that came with it were removed by giving up passes before braking zones and keeping to
  one's side of a car alongside.
- Accepted: a few contacts per race on lap 1 and in the tightest hairpins (Mexico City), and no
  overtakes at Monaco, like the real ones.

## 2026-11-19 — Bots that pit: a second plan, not new driving (S.3)

- A stop is just another plan: the pit lane's route with its speed limit and a stop at the box as
  speed caps, so the driver, the traffic rules and the simulation's own pit stop work unchanged.
- The caller picks the plan (race or pit), and only outside the pit lane's stretch: switching
  there would locate the car on a road it isn't on.
- Stops spread evenly (owner's rule: the required number, no strategy yet); the first fixes came
  from queues in the lane: a car in its box was treated as a moving car in the way (bots waited
  behind it until reset), so it is now narrower, passed even into the braking for one's own box,
  and crept round.

## 2026-11-19 — One Grand Prix engine for both modes (S.4)

- The GP's rules move from the server to `shared` rather than being rewritten for single player:
  one set of rules, already tested, for both modes. They needed only nine things from their room,
  now an interface (`GrandPrixRoom`); the server's `Room` implements it unchanged.
- The bots' simulated qualifying is an option of the same engine (`addSimulated`: done, with their
  time, and kept off the track), so the grid, start, race and results stay shared too.
- The panel and results texts move to a new client folder for what both modes show (`race/`),
  like `view/` it imports neither mode; they take how a driver looks (`DriverLook`) instead of an
  online player.

## 2026-11-19 — Single-player Grand Prix (S.5)

- One engine: the online `GrandPrix` runs on an `OfflineRoom` (the server's `Room` without its
  network part), so qualifying, grid, lights, race, penalties and results are the same code.
- The bots' qualifying is measured, not invented: each class drives a flying lap on this circuit
  and weather at load (~0.4 s), then each bot gets it with up to 1% spread. So Hard bots qualify
  on the calibrated pole and the player knows what to beat.
- Boxes: 8 per circuit for 10 cars, so one per team as in F1 (plus the player's own, so they never
  queue behind their teammate). Teammates stop on different laps; and the simulation never starts
  a stop in a box still taken (it can't happen online: one box per player).
- The custom race distance (key 4) is a small shared helper (`race/customLaps.ts`) for both modes.

## 2026-11-19 — Points and constructors (S.6)

- F1's points (25 to 1 for the top ten) in `GRAND_PRIX.points`; no fastest-lap point (owner).
  Points are given on the final classification whatever the distance driven (a race ended early
  by the player still scores, like the classification itself).
- Constructors of one race only (owner): the sum of the two drivers, a tie to the better placed
  driver, as F1 breaks ties by results. A season (points saved across races) would be a later step.
- The results screen's classification card takes optional team and points columns (online keeps
  its card as it was) and a new constructors' card follows it in single player.

## 2026-11-22 — A native macOS app in Swift (X.0)

- Owner: the game also becomes a macOS app written entirely in Swift, with much better graphics
  and Apple's own tools (Liquid Glass), keeping every feature. It lives in `04_macos/` beside the
  web game, which stays as it is ([macos.md](macos.md)).
- Owner's choices: **online on the existing Node server** (protocol v17: web and Mac players
  race together), a **realistic PBR look** (no longer the Krunker pixel style), **RealityKit**
  for the 3D (SceneKit is deprecated; a hand-written Metal renderer would take far longer),
  SwiftUI with Liquid Glass for every menu and the HUD.
- The model is a 1:1 port of `01_packages/shared` (same names, fixed 60 Hz tick, immutable
  state), so the Mac's client-side prediction matches the server. Parity is checked by Swift tests
  replaying traces recorded with the TypeScript sim; last-bit float differences between V8 and
  Darwin's libm are accepted (the server is authoritative and the predictor corrects).
- The circuits' generated data is never ported by hand: `01_tools/swiftExport` exports it to
  JSON for the app, so the OpenF1 tool stays the one place that makes circuits.
- The Xcode project uses folder-synchronized groups: a new Swift file needs no project edit.

## 2026-11-22 — The Swift model's parity with the web (X.1)

- Parity is checked one tick at a time: the TypeScript records (state, inputs, next state) and
  Swift steps each recorded state once. Running whole races side by side would compare chaos:
  the last-bit differences of `sin`/`cos`/`exp` (Darwin's libm vs V8's fdlibm) grow through the
  contacts until the races part, which says nothing about the port.
- `Math.hypot` is ported as V8 computes it (normalised, Kahan-summed) instead of libm's `hypot`:
  libm's differs in the last bit, enough to break near-ties (which of two segments is closest)
  the other way. With it the compiled tracks and their queries are bit-identical.
- JavaScript's `Math.round` (halves up), `Math.sign(0) = 0`, `%` and `Math.imul` are kept as
  helpers rather than Swift's own, which differ on exactly the cases that matter.

## 2026-11-22 — The Mac's 3D view: ARView, procedural PBR (X.2)

- RealityKit through `ARView` (non-AR on the Mac) rather than `RealityView`: the same renderer,
  plus the skybox/environment setup and `snapshot`, which lets the look be checked from the
  command line (`DevOptions`) instead of only by eye.
- Every texture is drawn in code at launch (tileable noise → albedo, roughness, normal maps): no
  binary assets in the repo, as on the web, and any resolution.
- Shadows use the sun's fixed orthographic projection round the car: the automatic projection
  produced none in `ARView`. Bloom stays off until it stops drawing ghost blobs (X.8).

## 2026-11-22 — The Mac's car, and its Grand Prix (X.4)

- The car is lofted (sections swept along the car) instead of boxes: the owner's photos of a modern
  F1 car need its sculpted nose, sidepods and engine cover. One body for every car, built once; the
  livery (two colours) is the only difference, as the owner asked.
- The cockpit is open (its walls are their own bodies) and holds the driver (legs, torso, arms on
  the wheel): the owner saw the wheel vanish into a filled cockpit.
- `AltF1Core` is compiled with `-O` in Debug too: a Grand Prix (ten cars, nine bots) dropped to
  79 fps unoptimised; 97 with it. Debugging the model itself loses some variable inspection.
- The results' card on show lives in `GrandPrixSession`, not in the view: one source of truth for
  Enter (the race's keyboard) and the buttons.

## 2026-11-23 — The circuits' scenery on the Mac (X.5)

- The web's scenery data is reused as exported (no new OSM work); the geometry is merged into one
  mesh per material, built off the main thread: a town of 1 200 buildings stays at 120 fps.
- Night races light the track with one cool directional light from overhead (the floodlights) and
  emissive lamps and windows, as the web does: a light source per lamp would be too costly.
- Ear clipping resumes where it last cut and tests only reflex corners: Marina Bay's water (3 079
  points) went from minutes to milliseconds.

## 2026-12-01 — The web's surfaces drawn as the Mac's (G.1)

- The pixel look gives way to the macOS app's (owner): its procedural textures are ported to
  TypeScript rather than shipped as images, as on the Mac: no binary assets, any size.
- The materials stay Lambert with normal maps instead of PBR: the owner wants no lighting change,
  and Lambert keeps the web light (no environment map, no shadows). The Mac's colours are retuned
  for the web's brighter lights.
- The textures are drawn on the main thread at the race's start (High ~0.7 s, Balanced ~0.2 s for
  them all), once per page; a worker is not worth its complexity at that cost.
- Balanced draws at one pixel per CSS pixel without antialiasing, half-size textures and at most
  60 frames a second: the frames' cost, not the simulation, is what lags on a weak machine.

## 2026-12-01 — The web's car and onboard view as the Mac's (G.2)

- The car is the Mac's `CarEntity` ported part for part (the same stations and sizes), so both apps
  show the same car. Built from code, not a model file: no assets, any detail.
- Each car is a few merged meshes, one per finish (gloss paint and carbon in Phong for the shine,
  matte, lit displays, lamps, the tyres' band), the parts' colours baked into the vertices; the
  geometry is made once per livery and shared, so 20 cars cost little. Balanced halves the curves'
  segments.
- First person is the Mac's onboard view, the eye behind the helmet: the car itself is the
  cockpit. The screen-space cockpit overlay and the first-person hiding of the body are gone; the
  view is narrower (72° from 100°) and lower, as the owner approved on the Mac.
- The safety car keeps its look (owner: the car only).

## 2026-12-09 — The sound: synthesized, our own synthesizer, shared (A)

- Synthesized, not recorded (owner): no files to find, license or download, and any car or
  engine can be tuned with numbers, like the procedural surfaces.
- One synthesizer in plain arithmetic (`@altf1/audio`), not the platforms' nodes: Web Audio's
  oscillators and filters and AVAudioUnit differ, so web and Mac would not sound alike. Ported to
  Swift with parity fixtures, as the Model is.
- A package of its own beside `shared`: the server never needs it, and it stays pure (no DOM) so
  the port is 1:1. The cues are worked out per tick from the state and the own input, nothing new
  in the Model or the protocol: online, the own car's sound comes from the prediction.
- On the web it runs on the audio thread (AudioWorklet), never the page's, so it costs no frame;
  over plain http (no secure context) the same code runs in a ScriptProcessor.

## 2026-12-10 — The iOS app: a second target on the Mac's code (I.1)

- A second app target in the same project, compiling the same `AltF1/` sources and `AltF1Core`:
  the iOS game is the Mac's game, every fix lands on both. Rejected: a copy of the app (two code
  bases drifting apart), one multiplatform target (the Mac's settings and schemes would change).
- What differs is small and behind `#if os(...)`; iOS-only code lives in `04_macos/AltF1iOS/`.
  The folder keeps its name (`04_macos`): renaming it would touch the tools and every doc.
- The input became `RaceControls` (shared) fed by the Mac's keyboard or iOS's touch and tilt, so
  the sessions and the model never know the device.
- Tilt from gravity's angle in the screen's plane (Core Motion's fused device motion): it needs no
  calibration and works however far the device leans back. Touch steering stays for accessibility
  and devices without motion sensors (the HIG: never motion only).
- Pedals as the screen's halves rather than small buttons: thumbs need no target while the eyes
  are on the track. Ending qualifying or a race sits in the pause menu, away from a stray thumb.

## 2026-12-23 — The rest of the championship: twelve circuits at once (2.4l, X.5k)

- Twelve in one step, not one at a time (owner: "all the missing ones"). The thirteen existing
  circuits stay bit for bit the same: every tool, model and look change is an option off by default.
- Landmarks as **data shared by web and Mac** (`props`), not builders written twice in Three.js and
  Swift as before: one source, exported with the circuit's JSON. The older circuits keep theirs.
- Suzuka's bridge as a **level** on the car (`over` / `under`) with a view of the track for each,
  only near the crossing. Rejected: a full 3D surface query (every circuit's results and cost would
  change), and Suzuka flat with a crossroads.
- Sepang because the 2026 Bahrain Grand Prix is held there, and Sakhir because it is Bahrain's own
  circuit and the 2025 pole's: both, so nothing of the calendar is missing.
- The carbon images are formula1.com's; where none exists (Sepang, Madrid) a drawing in the same
  style, said so in the docs.
- What no source gives (temporary stands' sizes, some widths and colours) is estimated and listed in
  [circuits2026.md](circuits2026.md) as such.

## 2026-12-23 — The Mac's lifelike look (X.9)

- Behind a switch per circuit (`CircuitLook.lifelike`), on only for the twelve new ones: the owner
  asked to leave the older circuits as they are. What belongs to no circuit (the film pass, the car)
  changed everywhere.
- RealityKit kept, with `CustomMaterial` shaders and one post-process pass. Rejected: a renderer of
  our own in Metal (months of work to get back shadows, reflections and image-based light).
- Everything drawn by code, as before: no image files, no real sponsors on boards or cars.
- The rubber on the road, the braking marks and the distance boards come from the bot's own racing
  plan, so they sit where the cars really drive and brake, with nothing to place by hand.
- Motion blur from the camera's movement and the depth, with the cars' boxes left out, rather than
  per-object velocities, which RealityKit does not give.

## 2026-12-24 — Heights everywhere, one look, the 2026 car (2.4m, X.10)

- **Every circuit elevated**, even those within a few metres (Jeddah 2.3 m, Mexico City 2.7 m): one kind
  of circuit, and the owner asked for all of them. Real metres and unchanged scales: the lap times did
  not move. A new protocol version, since a client with the flat circuits would drive elsewhere.
- **The pit lane takes the road's height** wherever it overlaps it, in the model and not in the drawing: the
  car, the bots and both apps then agree. Rejected: hiding the step with a taller run-off.
- **The plain look deleted**, not kept behind a switch: two looks for every surface would have to be
  maintained, and none would use the old one.
- **The car after photographs, not after a model**: shapes and proportions of the 2026 Ferrari, the teams'
  own colours, no sponsors or logos. Its wheels stand where the real ones are; the simulation's stay
  where they were, so the handling is untouched.
- **The web keeps its car** (the owner stopped its port).
- **Spray, smoke and dust in a mesh of our own** (`Mist`) instead of RealityKit's particles, which write
  depth and broke the film pass.

## 2026-12-24 — Banking, a hard Monza, the car to measure (2.4n, X.11)

- **The banking is in the model**, not only drawn: height and slope across the road for every query, so the
  car, the bots, the server and both apps agree. It turns the car harder towards the low side instead of
  adding a vertical force: the simulation has no wheel loads, and the car's baseline stays frozen.
- **Monza by its layout, not by the car**: narrower, sharper, the walls closer. A driver who never brakes still
  gains without damage, as on other circuits: only the car's own scrub would change that, on every
  circuit, and the bots would need re-tuning: the owner's call.
- **Barriers behind the Roggia's inside kerbs** are the game's own (no source says how close the real ones stand): the owner wants only
  normal kerbs on real circuits, and nothing else kept the chicane from being cut.
- **The car's sizes from the regulations first**, photos second, and what is measured on a photo said so. The page
  the owner gave (ferrari.com) could not be read by the tools: it answered empty.

## 2026-12-24 — The Ferrari's marks, the wets' treads, damage in pieces (X.12)

- **Sponsors on the Ferrari**, at the owner's request (X.10 had left them out). Drawn by hand as vector shapes: no
  image files in the repo, sharp at any size. They stay in a private game: distributing the app would need the
  brands' permission, and one flag removes them.
- **One sheet of marks, looked up by the meshes' own texture coordinates**, instead of decal planes over the
  body: planes would float off curved panels, flicker and add a draw each.
- **The treads as relief in a texture**, not as geometry: grooves that catch the light, for the price of a slick.
- **Damage redone in the look only**: the rules, the thresholds and the protocol are the owner's tuned ones and
  shared with the web and the server. Where a car was hit comes from the impacts the simulation already reports.
- **The car in one piece until it breaks**: fourteen separate pieces for every car would multiply the draws of a
  full grid; an intact car costs what it did.
- **Shards made ready, not cut at the moment of the hit**: the breaks are the same on every car, and nothing is
  built while racing.

## 2026-12-24 — As hard as the real ones: corners and run-offs (2.4o)

- **The roads, not the car**: the car's baseline is frozen and shared by every circuit. Its grip lets it take
  the real radii of fast corners flat, so those corners are tighter than the real ones, and slower. Said so in the docs.
- **"Not flat out" is measured**: 36 steerings per corner with the throttle held, rather than one driver's
  opinion or the bot's line. A corner a few of them survive was accepted when the whole lap still can't be.
- **Run-offs as bands in the model**, not painted by the views: the car, the bots, the server and both apps
  agree on where the gravel starts. Rejected: more `runoffAreas`, one surface each and always on top of a
  common width.
- **Only for the twelve**: the older circuits kept their own run-offs, bit for bit (until 2.4p, below).

## 2026-12-24 — The first thirteen as the real ones too (2.4p)

- **One way to make a run-off**: with every circuit on real bands, the options they replace are gone
  (`runoffAreas`, `grassStrip`, `narrowInsideRunoff`, the tool's width factors). Only the Test Ring keeps
  the plain grass and the automatic gravel.
- **The real widths everywhere**, over the owner's earlier choices (Barcelona × 1.6, Mexico City and Las Vegas
  × 1.4, the street circuits × 1.2): "make everything match reality" is the later word.
- **Corners the pole barely lifts for stay fast** (Eau Rouge, Pouhon, Copse, two at Lusail): slowing them
  enough to need the brake would have made them another corner. The lap still can't be driven flat.
- **City streets from the race, not the photographs**: these show ordinary days, without the race's walls.
  Their walls stand at the road's edge, open only where the corners have their escape roads.
- **A bot queueing behind a car stopped in its box isn't stuck**: on the narrower lanes the second car of a
  team waited over 2 s and reset itself to the track.

## 2026-12-24 — Jeddah's real shape (2.4q)

- **The road traced, not OSM's line corrected**: OSM is up to 2–4 m off in the chicanes and the last
  corner, the very places the owner looks at. Both edges followed on photographs give the middle and the width at once. Only the resulting points
  are in the repo, not the photographs.
- **The real shape over the sharpened corners**: 2.4g and 2.4p had bent the corners so that all but one needed the
  brake. The owner's later word is precision, so the fast ones can now be taken flat on a good line; turns
  1–2 and 27 can't, nor can a whole lap.
- **The road out to the walls**, not the walls in to the road: from the driver's seat both close the gap, but the
  photographs show the walls where they were read and the white line at their foot. The kerbs moved inside the
  edge with it (an option of the circuit), as nothing lies behind a wall.
- **Real kerbs and murals, not a road wider than the real one**: the owner found the fast corners too narrow. The
  photographs, checked against the FIA's figure for turn 27, give ~12 m from wall to wall there, as the game had. What
  was wrong was the kerbs on both sides, which hid 1.6 m of asphalt, and the bare run-offs. So those were
  corrected (opt-in: `kerbStretches`, `murals`), not the width stretched past reality.

## 2026-12-25 — Piacenza, a circuit of our own (2.4r)

- **Real size, no fitted scale**: the scale matches a real pole on the other circuits. Here there is none, and
  the town's houses have to stand where they do.
- **Corners on real open ground**: the plain streets gave a lap 89% flat out. The chicanes use the squares
  (Cavalli, Cittadella), the bastion and the long way round the roundabouts, so no house is moved for them.
- **The heights are the land's, smoothed**: no car has measured them.
- **Grass over paving, not a second ground**: the lawns are cut along the ground's triangles, so both lie in
  the same planes at any height, without one showing through the other.
- **380 m of town**: at 180 m the squares looked out on empty paving. The circuit's web chunk is the
  largest (336 kB compressed); it loads only when Piacenza is chosen.
- **At the end of the menu**, after the season's circuits.

## 2026-12-26 — Piacenza's second lap and its shops (2.4r.2)

- **The Corso driven away from the square**: the owner's way (Via Taverna … Via Garibaldi, out beside Astrua, "then on
  with all the other shops") leaves Astrua's corner towards the Facsal. So the lap reaches Piazza Cavalli
  from the other side, by Stradone Farnese, the Duomo and Via XX Settembre; Via XXIV Maggio and Via IV
  Novembre are out.
- **Houses cut back, not left out** (`cityTrims`): Via Croce is 4 m wide. Leaving out what is too near would have
  emptied its two sides.
- **Shops are props, not textures of the houses**: one list from the map, one function (`props/shops.ts`), and the
  Mac gets the same solids in its JSON. A `sign` solid carries the text; both apps draw all of them on a
  few sheets, so hundreds of signs cost a few draw calls.
- **No invented names**: the gaps on the shopping streets are windows without a sign.

## 2026-12-27 — The car modelled in Blender (X.13)

- **A script, not a `.blend`**: every number of the car stands in `01_tools/carModel/body.py`, so a change is a diff to
  read and the model can be built again anywhere. Until now the car was drawn by the app's own code; smooth fillets
  between nose, sidepods and cover, and clean openings, need Blender's solids.
- **Measured, not copied**: teams publish no 3D model, and a downloaded one would carry somebody's licence. Six
  launch photos were solved together as cameras; the shapes are fitted to them (about a centimetre where two photos see
  the same point). What no photo shows (under the floor, inside the pods) is estimated.
- **One small file in the app** (`car.mesh`, 0.8 MB, committed): Blender is needed only to change the car, never to
  build or play the game. The marks and the paint stay in Swift and Metal, sharp at any distance.
- **One shape for every team**, for now: the other cars wear their colours on the Ferrari's body.

## 2026-12-27 — The grid in the middle of each half of the road

- The columns stood 4 m from the centreline, right for a 15 m road; since the circuits have their real widths (2.4n–r)
  the grids are 10 to 16 m wide. Now each slot stands a quarter of the road's width from the centreline, one rule for every
  circuit rather than a number for each. The cars start there too, so the protocol is v29.

## 2026-12-27 — The iOS app removed (I)

- The owner's decision. The target, its schemes, `AltF1iOS/` and every `#if os(...)` are gone, and the Mac's input is one
  `Keyboard` again. Git keeps it all (commit `2819beb`).

## 2026-12-27 — The pit lanes' entries and exits (2.4t)

- **Drawn, not traced**: OSM's few points and the wider game track gave steps and bulges. The real lane still says where
  the entry and exit are; the curve between is the gentlest that fits, by one rule for every circuit
  (`pitMouth`), so `pitLaneAtEdge`, a choice circuit by circuit, is gone.
- **The kerbs cut in `buildTrack`, not in the views**: what is drawn and what the car feels stay the same.
- **Bots slower in the lane's bends** rather than sharper mouths to slow them: a player keeps the gentle ones.

## 2026-12-27 — Monaco's pits and tunnel, a Light quality (2.4u, Q)

- **The garages' side apart from the lane's** (`pitRules.side`, `garageSide`): until now one number said both, true
  everywhere but Monaco, whose garages stand between the straight and the lane.
- **Monaco's pits and tunnel are props**, data both apps draw: one definition, no second one to keep in step in Swift. The
  generic pit buildings and tunnel stay for the other circuits, untouched.
- **A third quality, not a lighter Balanced**: the owner plays on Balanced, and its look must not change under them.
- **Fewer pixels and frames before fewer things**: a scene without its trees or shadows is seen at once; three quarters of
  a Retina screen's resolution hardly is.

## 2026-12-28 — Four circuits on the photographs (2.4v)

- **The real shape over corners fitted to the car**: `sharpCorners` made each corner need braking, but no longer the real
  one. The owner asked for the real circuits, so some corners the pole lifts for can now be taken flat, as at Jeddah.
- **Photographs under the FIA's maps**: the maps give the exact line and length but no widths, kerbs or barriers; only
  photographs show those. Each is checked against the other and against the pole lap, which must stay on the road.
- **`gradedRunoffs` opt-in**: evening out the run-offs' edges for every circuit would be better looking everywhere, but
  would change the 22 others, which the owner didn't ask for. Theirs to decide, circuit by circuit.
- **Paint as props**: one definition for web and Mac, as Jeddah's; Silverstone's own painted texture is gone.

## 2026-12-28 — Singapore's walls and paint (2.4w)

- **The organisers' drawings over the photographs**: the walls stand only for the race and no aerial photograph found was taken in
  that week. Where there is no drawing, the asphalt that is really there says how far a run-off can go.
- **Every run-off painted, also where the real paint is unknown**: the owner asked for coloured run-offs; the city corners take the
  circuit's own colours, and the docs say which are measured and which are not.
- **Bands that swoop as data** (`Mural.sweep`), not a drawing per corner: the same marks on web and Mac, none for the other
  circuits, whose murals keep their even bands.
- **Some corners flat out again** at Singapore: a car running a little wide no longer finds a wall that isn't there. The real
  walls come first, as the owner asked.

## 2026-12-29 — Città Studi, through the Politecnico (2.4x)

- **The tunnel at its real place, deeper than the real one**: it is a footway, 3.3 m under the street. At 5 m the car and the camera
  fit, with the street and its trams still on top at their own height. A tunnel elsewhere would not be the one asked for.
- **Buildings cut back, not the road narrowed**: the campus's passages are 6–8 m wide. The road is 8 m at its narrowest,
  so four buildings lose a slice (the Acquario 5 m, the others a metre at most); a narrower road leaves no room to pass.
- **Only pictures from 2023 on** (owner): the campus was rebuilt in 2021 and older photographs show what is gone. Where none was
  found (the tunnel's inside, the fronts of Buildings 25 and 26) the doc says so, instead of passing a guess off as real.
- **A terrain model, not a surface one**: EU-DEM's 25 m cells count roofs and trees; in a flat town they gave slopes that aren't there.
- **`fineRoad`, `singleBuildings`, `groundCell` opt-in**: they would do good elsewhere too, but would change the other 26 circuits.
