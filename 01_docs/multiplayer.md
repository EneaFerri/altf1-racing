# Multiplayer (Phase 2)

Phase 2 (sub-steps in [roadmap.md](roadmap.md)): a start screen with **Singleplayer /
Multiplayer**, a nickname lobby, then a choice of mode (2.3: Free practice or Grand Prix since M.3)
and circuit (the F1 circuits of `GP_TRACKS`): everyone who picks the same mode and circuit drives together on it, the own car predicted
by the client (2.2). Each
section says which sub-step built it.

## Flow

```
Start screen ── Singleplayer ──▶ Mode menu (Grand Prix / Time trial / Test) ──▶ (GP: Team) ──▶ Track menu
             │                    (the F1 circuits) ──▶ single-player game
             └─ Multiplayer ───▶ Nickname ──▶ connect ──▶ Mode menu (Free practice / Grand Prix)
                                  ──▶ Track menu (the F1 circuits) ──▶ that room, with everyone in it
```

- **Singleplayer** (M.2, S.5): **Grand Prix** against 9 bots in the team the player picks (the
  same GP rules as online, [bot.md](bot.md#single-player-grand-prix)); **Time trial** alone, racing the
  ghost of the session's best lap, with this browser's best lap per circuit shown in the track menu
  (`singleplayer/localRecords.ts`, `localStorage`); **Test**, the game as it was: the bot (B), F3
  telemetry open from the start, F2 tuning, F4 dummy, `?pitlane`, `?rain` (the last four in dev
  only). See [architecture.md](architecture.md#startup--01_packagesclientsrcmaints).
- **Multiplayer**: the player types a nickname; if the server accepts it they pick a mode (see
  [Modes](#modes-23)) and one of the F1 circuits (`GP_TRACKS`, each with how many players are on it) and
  are put in that room, where everyone else who picked it is already driving. Otherwise the reason
  shows under the nickname field.
- **Esc** in either mode reloads the page: back to the start screen (in multiplayer this closes the
  connection, which frees the nickname).

## Separation of the two modes (2.1a ✅)

The owner's rule: the two sections never mix. Enforced, not just by convention:

- **Folders**: `client/src/singleplayer/` (`SinglePlayerGame`, `start.ts`: mode menu → track menu → race, `ghost`, `localRecords`)
  and `client/src/multiplayer/` (`start.ts`, `NetClient`, `serverUrl`, `lobbyText`, `OnlineGame`,
  `Predictor`). The building blocks both use stay where they are: `GameLoop`, `SceneView`, `Hud`, `KeyboardController`, the menus' look, the Grand Prix texts (`race/`, S.4).
- **Loading**: `main.ts` imports a mode with a dynamic `import()` only once it is chosen. Choosing
  Singleplayer never loads or opens any network code; choosing Multiplayer never builds a bot.
- **Lint**: an ESLint `no-restricted-imports` rule (`eslint.config.js`) forbids `singleplayer/**` ↔
  `multiplayer/**` imports, and imports of either from `core`, `controller`, `dev` and `view`.
- No shared mutable state between the modes; switching mode always goes through a page reload.

## Nicknames (2.1b ✅, 2.1c ✅, 2.1d ✅)

- Rules in `shared/src/net/nickname.ts` (`checkNickname`, tested): Unicode-normalized, trimmed,
  inner spaces collapsed to one, then **3–16 characters** (an accented letter counts once): letters
  of any language, digits 0–9, space, `_`, `-`. Problems: `tooShort`, `tooLong`, `badChars`.
- **Unique among the players online**, case-insensitive (`Enea` and `enea` clash). A nickname is
  reserved while its player is connected and freed as soon as they disconnect. No accounts or
  passwords in 2.1.
- One pure function in `shared/src/net/nickname.ts`: the client uses it for instant feedback, the
  server applies it again and is the only authority on uniqueness.
- The last nickname used is prefilled from the browser's `localStorage` (convenience only).

## Protocol (2.1b ✅)

JSON over one WebSocket, typed unions in `shared/src/net/protocol.ts`, with a `PROTOCOL_VERSION`
(a client with another version is rejected with `version`). Version **34** since
Città Studi (2026-12-29: a new circuit, no message changed shape); v33 = Singapore's real walls and run-offs (2026-12-28: the circuit changed); v32 = Barcelona, São Paulo, Silverstone and Singapore on the photographs (2026-12-28: the circuits changed); v31 = Monaco has its real pit lane, the garages on the island (2026-12-27: the circuit changed); v30 = every pit lane has its entry and exit redrawn (2026-12-27: the circuits changed); v29 = the grid slots stand in the middle of each half of the road (2026-12-27: the cars start elsewhere); v28 = Piacenza's second lap (2026-12-26: the circuit changed); v27 = Piacenza (2026-12-25: a new circuit, no message changed shape); v26 = Jeddah has its real kerbs and edges (2026-12-24: the circuit changed, as in v25, its road
out to the walls, v24, its real shape, v23, the first thirteen
circuits' real widths and run-offs, v22, the other twelve's, and v21, Zandvoort's banking and the new Monza); v20 = every circuit has
its real heights (2026-12-24: no message changed shape, but the slope moves the cars, so an older
client must not enter; [elevation.md](elevation.md)); v18 = T.1 tyres, v19 = 2.8 variable weather; v17 = M.4/M.5
(`startRace` takes any `laps` from 1 to 24, `isRaceLaps`; a race standing carries its pit
`penalty`); v16 = M.3 online Time trial removed; v15 = 2.7 W.3 the GP's weather and 2.3l the
session's best sectors; v14 since 2.4b (no message changed shape: the circuit
named "Monaco" became the elevated one, so an older client must not enter); v13 = 4h a race
standing carries its pit `stops`; v12 = 4g a car in a snapshot may carry its `pitStop`, `grandPrix` carries
each driver's pit `boxes`; v11 = 4d a car in a
snapshot may carry its `damage`, Grand Prix only; v10 = 2.5a `welcome` carries the lap `records`;
v9 = 2.3i `playAgain`,
`grandPrix` carries `drivers`, `manager` may be null; v8 = 2.3h Grand Prix
race: `race` standings, `results` phase, `endRace`; v7 = 2.3f–g qualifying, grid and start; v6 = 2.3e room
`status`, `gp`, `refused`, `grandPrix`; v5 = 2.3b rooms and `enter` carry the mode; v4 = 2.2c
snapshots carry each car's last input; v3 = 2.2a input `seq`, acks, ping; v2 = 2.1f+ rooms).

| Direction       | Message     | Content                                                                                                                      |
| --------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| client → server | `hello`     | `protocol`, `nickname`                                                                                                       |
| client → server | `enter`     | `mode`, `track`: go into that room (once, after the welcome)                                                                 |
| client → server | `input`     | `seq` + `InputCommand`, once per client tick (only once in a room)                                                           |
| client → server | `ping`      | `t` (the client's clock), once a second in a room                                                                            |
| client → server | `gp`        | `action`: `start` / `endQualifying` / `startRace` + `laps` (1–24) / `endRace` (manager only); `playAgain` (anyone)           |
| server → client | `welcome`   | own `playerId`, the `rooms` offered (`mode`, `track`, `players`, `status`), the lap `records` (one board per mode × circuit) |
| server → client | `rejected`  | `reason`: `taken` / `invalid` / `full` / `version`                                                                           |
| server → client | `refused`   | `reason` `inProgress`: that circuit's Grand Prix has started                                                                 |
| server → client | `entered`   | the room's `track` and the players in it                                                                                     |
| server → client | `players`   | the players in the room, sent on every join and leave there                                                                  |
| server → client | `snapshot`  | whole `GameState`; per car `acks` (last `seq` run) + `inputs`; 30 Hz                                                         |
| server → client | `pong`      | the `ping`'s `t`, echoed: the client measures the round trip                                                                 |
| server → client | `grandPrix` | `phase`, `manager`, `drivers`, `qualifying`, `race`, `raceLaps`, `hold`: on entering and every change                        |

- **The server trusts nothing**: `parseClientMessage` returns `null` for bad JSON, unknown types,
  missing or wrong-typed fields, non-finite numbers, and nicknames or track names longer than 64
  characters; it
  clamps inputs (`throttle`/`brake`/`reverse` 0..1, `steer` −1..1) and keeps only the known fields.
  `parseServerMessage` (client side) only checks the JSON and the type: the server is trusted.
- `PlayerInfo` = `id`, `nickname`, `livery` (an index; the client picks the colours, `shared` has no
  view data). `RoomInfo` = `mode` (one of `ONLINE_MODES`), `track`, `players` (a count),
  `status` (`open`, or `running` for a Grand Prix that has started). An `enter`
  with an unknown mode is malformed (`null`). `MAX_PLAYERS` = 8 (online in total, all
  rooms) is shared too, so the client can explain `full`.

## Server (2.1c ✅, 2.1e ✅)

`01_packages/server` (Node 26 + `ws` 8). It runs its TypeScript directly (Node's type stripping) with
the extensionless-import loader `01_tools/resolveTs.ts`, shared with the OpenF1 tool: no build step.
Shared code comes in as `@altf1/shared` through the workspace link. Start with `npm run server`
(`node --watch`: restarts on save) on port **8787**, path `/ws` (`PORT` overrides the port). If the
port is taken (a server already running) it says so and exits.

| File            | Role                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------ |
| `Lobby.ts`      | Who is online: nickname registry, player ids, liveries. Pure, tested                       |
| `Room.ts`       | One circuit's race: authoritative simulation with each player's latest input. Pure, tested |
| `GameServer.ts` | Lobby + rooms + messages, with no sockets and no timers (tested with fake connections)     |
| `LapRecords.ts` | The lap records in SQLite (`node:sqlite`); `:memory:` in tests. Tested                     |
| `main.ts`       | Adapts `ws` sockets and real time to `GameServer`; hello timeout, heartbeat, logs          |

- **Joining** (`hello`, only before joining; later ones are ignored). `Lobby.join` checks, in this
  order: protocol version → `version`; `checkNickname` → `invalid`; 8 players online → `full`;
  `nicknameKey` already online → `taken`. A rejected client gets `rejected` and its socket is closed
  (code 1008). An accepted one gets `welcome` (its id and the rooms on offer, with how many players
  are in each). Nicknames are unique over the whole server, whichever room.
- **Ids** `p1`, `p2`, … are never reused, so a late message from someone who left can't reach a
  newcomer. **Livery** = lowest index nobody online uses (0 = first colour).
- **Entering a room** (`enter`, once, after the welcome): see Rooms below. A track not
  on offer, a second `enter` and inputs before entering are ignored, like garbage
  (`parseClientMessage` → `null`).
- **Leaving** (socket closed, or dropped by the heartbeat): nickname and livery are freed at once,
  the car is removed, the others in its room get `players`; an emptied room is closed.
- **Hello timeout**: a socket that hasn't joined within 10 s is closed. **Heartbeat**: every socket
  is pinged every 5 s; one that didn't answer the previous ping is terminated, so a laptop that
  drops off the network frees its nickname within ~10 s.
- **Time**: `setInterval` at 60 Hz measures real elapsed time and feeds `GameServer.advance`, a
  fixed-step accumulator like the client's `GameLoop` (at most 0.25 s simulated at once).
- **Logs**: one line per join, rejection and leave, and per room opened, entered and closed, e.g.
  `[lobby] Enea joined as p1 (2 online)`, `[rooms] practice/Monza is live`,
  `[rooms] Enea entered practice/Monza (1 there)`, `[rooms] practice/Monza closed (empty)`, and one
  per new lap record, `[records] grandPrix/Monza: Enea 81.000 s (P1)`.

## Rooms (2.1e ✅, 2.1f+ ✅)

- **One room per ready mode and circuit**: `READY_MODES` × `GP_TRACKS` (`GameServer.ts`), the
  real F1 circuits listed once in shared `track/layouts/index.ts` (2.1f+: Monza, Barcelona, Monaco,
  owner's choice; 2.1e had a single Test Ring room; 2.4 adds one circuit per step). Rooms are
  keyed `mode/track` (`roomKey`, e.g. `practice/Monza`); an `enter` for a mode not in
  `READY_MODES` is ignored.
- Online Time trial (2.3c–d: a private room per player, keyed `mode/track/player`) was removed in
  M.3: time trial is single player's now. A room is created the moment its first player
  enters (`[rooms] Monza is live`) and closed when its last one leaves, so the next player starts a
  fresh session. Rooms are fully apart: each has its own simulation, players list and snapshots.
- Up to 8 players online in total for now (`MAX_PLAYERS`), no bots. Default tuning
  (`CAR_PARAMS`, `SURFACE_PARAMS`, `COLLISION_PARAMS`, `SLIPSTREAM_PARAMS`): collisions, slipstream
  and lap timing work exactly as in single player, it is the same `stepGame`.
- **Spawn**: `spawnOnGrid` (`shared/src/sim/game.ts`, pure, tested) puts the new car at rest on the
  first grid slot with no car within 6 m, on an out-lap. A slot frees up as soon as its car drives
  away.
- **Inputs** (2.2a, timeline since 2.6a): each player's inputs are run on a **timeline of `seq`
  slots**, one slot per tick, whether its input arrived or not (`Room.queueInput`, `runSlot`). A
  slot whose input hasn't arrived repeats the last input (without its `reset`) and is still used up
  and acked; when that input arrives it is late and thrown away (its reset rides on the next input
  run, so R is never lost). Duplicates are ignored. So the server always runs exactly as many inputs
  as the client simulated: a late input only moves the own car if it differed from the repeated one
  (with the keys held, not at all). No input yet = neutral.
- **Jitter buffer** (2.6a): how far the slots run behind the client's newest input adapts by one
  tick at a time, per window of 0.5 s (`WINDOW_TICKS`): ≥ 2 missed slots → one tick longer (a tick
  that runs the last input without using a slot), up to 15 ticks (`MAX_DELAY_TICKS`, 250 ms);
  3 windows in a row with no miss and always ≥ 3 inputs waiting → one tick shorter (a slot
  skipped). Each change moves the own car by one tick of motion (≤ ~1.3 m at top speed), which the
  prediction's correction glide smooths. Arrivals more than 30 ticks off the timeline for 30 ticks
  in a row (a tab that stopped ticking, a server stall) restart it at the client's newest input.
  (Before 2.6a an empty queue repeated the last input _without_ using a slot and a queue past 6 was
  cut: every network stall then threw the own car forward by the stall's length and the burst
  after it back, which made the game unplayable on weak connections.)
- **Rates**: every live room is simulated at 60 Hz and sends a `snapshot` (its whole `GameState`)
  to its players every 2 ticks = **30 Hz** (`SNAPSHOT_EVERY_TICKS`). Players who joined but haven't
  picked a circuit yet get none.
- **Snapshot size** (2.6b): before each snapshot the room rounds its own state to 4 decimals
  (`Room.snapshotState`, `quantizeState` in `shared/src/net/quantize.ts`: 0.1 mm, 0.1 mrad), so the
  snapshot is exactly the state the server goes on from and the prediction stays identical to it.
  The socket compresses every message from 128 bytes up (`perMessageDeflate` in `main.ts`,
  negotiated with the browser through Vite's proxy, keeping each socket's history), so a snapshot
  costs little more than what changed since the last one. Measured: 8 cars in a Grand Prix,
  ~6.4 KB of JSON before → ~0.3 KB on the wire (~190 → ~9 KB/s per player, the host uploads that
  times the players); one car, 588 B → 61 B.

## Joining (2.1d ✅, 2.1f+ ✅)

```
Start ─ Multiplayer ─▶ NICKNAME ──Enter──▶ connect /ws ──hello──▶ welcome ─▶ MODE ─▶ TRACK ──enter──▶ entered ─▶ race
                          ▲                    │                    │
                          └── error under the field: unreachable / rejected ◀─┘
```

- **One origin**: the page connects to `ws(s)://<page host>/ws` (`multiplayer/serverUrl.ts`);
  Vite's dev server (and `vite preview`) proxies `/ws` to `localhost:8787`, so localhost, LAN and
  Tailscale all work with the URL the page came from.
- **Nickname screen** (`view/menu/NicknameScreen.ts`, knows nothing about the network): a text field
  prefilled with the last nickname used on this browser, a live hint (`checkNickname`), Enter to
  join ("Connecting…" while waiting), Esc back to the start screen. Errors stay under the field and
  the text stays in it, so one character can be fixed and Enter pressed again.
- **Messages** (`multiplayer/lobbyText.ts`): `taken` "Nickname already in use — pick another one",
  `invalid`, `full` "Server full (8 players)", `version` "This game is out of date — reload the
  page" (also when the server's track is unknown to this game), `unreachable` "Server unreachable —
  is it running? (npm run server)", `disconnected`.
- **Mode menu** (2.3b, a `ListMenu`): `MULTIPLAYER · MODE` lists every online mode
  (`modeItems` in `multiplayer/lobbyText.ts`): the ones with rooms in the `welcome` with how many
  are playing, the others dimmed as "Work in progress" (disabled `ListMenu` rows are skipped by
  W/S and can't be chosen).
- **Track menu** (2.1f+, a `ListMenu`): `<MODE> · TRACK` with that mode's rooms from the `welcome`
  (only tracks this game knows), each with "empty" or "N online" as it was at the welcome; Enter
  sends `enter`, the `entered` answer starts the race; Esc goes back to the start screen.
- `multiplayer/NetClient.ts`: the socket wrapper (typed messages, 5 s connect timeout);
  `multiplayer/start.ts` wires the nickname screen, the track menu and the race. From the track menu
  on, a lost connection shows the DISCONNECTED menu.
- Owner's choice (2.1f): no lobby list — once in a room, the player is on the track.

## Online race (2.1f ✅)

`multiplayer/OnlineGame.ts`, the online counterpart of `SinglePlayerGame`, built from the same
blocks (`GameLoop`, `KeyboardController`, `SceneView`, `Hud`, `DebugOverlay`). It runs **no
simulation**: the server is the only one.

- **Inputs**: every tick (60 Hz) the keyboard's `InputCommand` goes to the server as `input` with
  the next `seq` (0, 1, 2, …). R is sent as `reset` for one tick; the server runs it exactly once.
  A `ping` goes out once a second; F3 shows the last round trip (`rtt`).
- **Snapshots → picture** (2.2b–c): the client draws the room as **predicted** by
  `multiplayer/Predictor.ts` (see [Prediction](#prediction-22)), ticked by the same `GameLoop` as
  single player and drawn with its `alpha` (`SceneView.render(prev, curr, alpha)`). The own car
  responds on the frame the key is pressed. Until the first snapshot nothing is drawn; without its
  own car (a Grand Prix driver who is done) the client watches another one (see
  [Grand Prix](#grand-prix)). (2.1f played the snapshots back ~67 ms behind with a `SnapshotBuffer`: the own car reacted
  a round trip + 67 ms late, which the 2.1g test found too slow; removed in 2.2b.)
- **Liveries**: `PLAYER_LIVERIES` (`view/pixelTexture.ts`): red, blue, green, yellow, orange,
  purple, cyan, pink, by the server's livery index (`playerLivery`). `SceneView.setLivery` — the
  `players` message always arrives before the first snapshot with a new car (same socket), so a car
  is created in its colour.
- **Nickname tags** (`view/NameTag.ts`): over every other car, a sprite with the nickname (white on
  a dark pill, crisp pixels), depth-tested so walls hide it; it shrinks with distance up to 35 m,
  then keeps its size on screen so it stays readable. Never over the own car.
- **HUD**: laps, sectors, speed and SLIP from the predicted state (so the timing reacts at once,
  corrected by the server like the car); the bot item is hidden (`Hud.hideBot`). F3 shows the own
  car's telemetry, the last input sent, `rtt`, `ahead` (ticks predicted past the newest snapshot)
  and `corrected` (how far the last snapshot moved the own car, m); not in a Grand Prix (owner's
  choice, 2.3h), where the top-left corner belongs to the GP panel.
- **Keys**: WASD/Space drive, R reset, V camera, Z look back, F3 overlay (not in a Grand Prix), Enter, 1/2/3 and 4 + ←/→ the GP
  manager's commands (Grand Prix), Esc back to the start screen (the reload closes the socket, which frees the nickname and removes the car). B, F2 and F4
  are single-player only.
- **Disconnect** (server stopped, network lost): a DISCONNECTED menu over the race; Enter or Esc
  goes back to the start screen.
- The server keeps a cap of 8 players online for now (`MAX_PLAYERS`, over all rooms).

## Two machines (2.1g ✅)

Owner test with friends, each on their own machine over Tailscale: joining, choosing a circuit and
driving together all work. The problem: the own car's **lag and delay are too high** — it only
moves when the server's snapshot comes back (a round trip + the 67 ms playback delay), which
makes it feel heavy and late. Fixed by 2.2.

## Prediction (2.2)

Sub-steps in [roadmap.md](roadmap.md#22--client-side-prediction-the-own-car-responds-instantly).

- **Inputs are numbered** (2.2a ✅): every client tick sends `input` with a growing `seq`. The
  server keeps a **queue per player** and runs exactly one input per tick (the one the client
  simulated for that tick) (see Rooms above). Each `snapshot` carries `acks` (the last
  `seq` each car ran) and, since 2.2c, `inputs` (that input). `ping`/`pong` measures the round trip.
- **Same simulation everywhere**: `onlineSimContext` (`shared/src/net/simContext.ts`) gives the
  parameters both the server's `Room` and the client's `Predictor` run (default `CAR_PARAMS`,
  `SURFACE_PARAMS`, `COLLISION_PARAMS`, `SLIPSTREAM_PARAMS`), so a prediction with the right
  inputs matches the server exactly (tested). The F2 tuning panel stays single-player only.
- **The whole room is predicted** (`client/src/multiplayer/Predictor.ts`, pure, tested):
  - every client tick, `stepGame` moves the predicted world one tick: the **own car with its own
    input** (2.2b: walls, surfaces, reset, lap timing respond at once), the **other cars with the
    last input the server saw from them** (2.2c, without its reset), so contacts and slipstream
    with them are predicted too and they are drawn where the own car meets them;
  - on every snapshot it restarts from the server's state, drops the own inputs the server already
    ran (`seq` ≤ its ack) and replays the others (about half a round trip + the server's queue;
    F3 `ahead`). Kept for replay: at most 120 inputs (2 s). Cost (2.6d): ~0.07–0.1 ms per tick
    with 10 cars racing, so a snapshot's replay is a few ms at most. Only the **newest** snapshot
    is replayed, at the start of the next tick (`OnlineGame`): on a poor connection several arrive
    at once and each replay would re-run the same ticks;
  - **corrections**: every car stays where it was drawn and glides to its corrected place. The
    own car: the offset fades at 10/s (~90% gone in 0.25 s), one bigger than **4 m**
    (`SNAP_DISTANCE`: a crash the client didn't see, a reset) is shown at once. The other cars
    (2.6c): they are corrected on most snapshots and by more (their input changes reach the client
    late), so their offset fades at 6/s (~90% in 0.4 s) and is shown at once only past what the
    car covers in 0.35 s (`REMOTE_SNAP_SECONDS`: 28 m at 80 m/s), never under 4 m; a reset car is
    at rest, so its jump still shows at once. (The round trip was left out of the threshold: the
    speed already covers it and the `Predictor` stays clock-free.)
- **Where corrections come from**: the other players changing their input (their car was predicted
  with the old one: the bigger the round trip, the bigger the glide), contacts that depend on that,
  own inputs that arrived too late for their slot and differed from the repeated one, and the
  server's jitter buffer growing or shrinking by a tick (see Rooms). With one player alone on a
  steady network the correction is 0.
- (2.2c's first plan — keep the other cars on the ~67 ms playback with an adaptive delay — was
  dropped: they would be drawn behind where the own car can touch them.)

## Modes (2.3)

Chosen after the nickname, before the circuit; plan and sub-steps in
[roadmap.md](roadmap.md#23--online-game-modes-free-practice--time-trial--grand-prix), design
choices in [decisions.md](decisions.md#2026-10-28--online-game-modes-step-23-plan).

| Mode (`OnlineMode`)      | What it is                                                  | Status                                                                      |
| ------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| Free practice `practice` | Everyone in the room laps freely (the 2.1–2.2 room)         | ✅ 2.3b                                                                     |
| ~~Time trial~~           | Removed in M.3 (protocol v16): single player's mode now     | was 2.3c, ghost 2.3d                                                        |
| Grand Prix `grandPrix`   | Manager, qualifying Q1/Q2/Q3, grid, F1 lights, race, podium | ✅ lobby 2.3e, qualifying 2.3f, grid and start 2.3g, race 2.3h; podium 2.3i |

### Time trial ghost (2.3d; single player since M.2)

`singleplayer/ghost.ts` (`Ghost`, pure, tested also against a real lap driven by the bot).

- **Recording**: after every tick the own `CarState` is stored at its tick within the current lap.
  Nothing on the out-lap.
- **The ghost** = the recording of the fastest **valid** lap of the session: kept when a lap ends
  valid and faster than the ghost (or there is none yet). Slower or voided laps (R) never replace
  it. So the first timed lap has no ghost; from the second one on the player races it.
- **Replay**: the ghost runs on the current lap's clock (the same in-between tick the cars are
  drawn at), interpolated between two recorded ticks. Before the line it isn't shown; once its lap
  time has run out it disappears until the next lap starts.
- **Drawn** by `SceneView.setGhost` as a see-through `CarView` (opacity 0.35, no depth write) in the
  player's livery: no tag, not on the minimap, no collisions (it isn't in the simulation). The
  sector chip in the HUD already shows the gap to the best lap, i.e. to the ghost.

### Grand Prix

One shared room per circuit (`grandPrix/Monza`) with its rules in `shared/src/race/GrandPrix.ts`
(pure, tested; in shared since S.4, so single player's Grand Prix runs the same rules on its own
room, any `GrandPrixRoom`), kept by `GameServer` beside the room's `Room` and dropped with it.

- **Lobby** (2.3e ✅): the first player in is the **GP manager**; if they leave, whoever has been
  there longest takes over. While waiting everyone drives freely on the circuit. A top-left panel
  (`view/hud/GrandPrixPanel.ts`, texts from `race/grandPrixText.ts`) shows the phase, the
  drivers in arrival order with their livery colour (manager marked, own row highlighted) and
  what comes next: "Enter: start the GP" for the manager, "Waiting for <manager> to start the GP"
  for the others.
- **Commands**: the manager's keys send `gp` (Enter: `start` in the lobby, `endQualifying` in
  qualifying; 1/2/3 on the grid: `startRace` over 4/8/12 laps; 4 then ←/→ (or −/+) and Enter:
  any other distance, 1–24 laps, M.4). The server applies a command only
  from the manager and only in its phase, then sends the new `grandPrix` to the room (phase,
  manager, qualifying order, race laps, start hold). The rules' numbers are in
  `shared/src/config/grandPrix.ts` (`GRAND_PRIX`).
- **Weather** (2.7 W.3, protocol v15): in the lobby of a track that `offersRain` (São Paulo), the
  manager's 1/2 send `gp` `weather` (`dry`/`rain`) for the whole GP; `GrandPrixInfo.weather` tells
  the room, the server's room and every prediction run the wet track (`onlineSimContext`'s
  `weather`), the view switches to the rain. Kept after play again. Free practice
  always dry. See [weather.md](weather.md#online-w3).
- **Sector timing** (2.3l, protocol v15): `GrandPrixInfo.sectorBests`, each session's best time
  of every sector over all drivers, live at every sector done, sent whenever one improves; the HUD's sector table colours
  against it ([laps.md](laps.md#grand-prix-sector-table-23l)).
- **Fastest lap** (2.3l): in the panel top left, a purple pixel stopwatch and the lap's time beside
  the driver with the session's fastest valid lap (qualifying and the grid: the qualifying times;
  the race and the results: each racer's best lap, updated at every timing line; none in the
  lobby). `fastestLap` in `grandPrixText.ts`; a tie goes to the first in the order.
- **Qualifying** (2.3f ✅): everyone back on the grid in arrival order with fresh timing
  (`Room.restart`, the tick count goes on), free to go at once (an out-lap: no start needed).
  Out-lap, then three timed laps named **Q1, Q2, Q3** in the HUD; the best valid one counts (a
  reset voids that lap, which still counts as one of the three). After every tick `GrandPrix`
  reads the room's lap timing (`afterTick`) and keeps each driver's best and when it was set.
  Whoever has driven all three leaves the track (`Room.retire`: the car goes, the player stays,
  inputs still acked) and **spectates**. The panel is a live timing tower (`qualifyingOrder`,
  `shared/src/race/qualifying.ts`: fastest first, a tie to whoever set it first, no time at the
  back in arrival order) with each driver's best and lap (Q2, done). Qualifying ends when the last
  driver is done, leaves, or the manager presses Enter.
- **Spectating**: with its car off the track, the client still predicts the others (`Predictor`
  keeps the world without the own car); the camera follows the best-placed car still on track
  (`SceneView.follow`) and the timing strip is hidden. Client side of the GP:
  `multiplayer/OnlineGrandPrix.ts`.
- **Grid** (2.3g ✅): every car (back) on the grid in qualifying order (P1 = pole), **held**: the
  panel shows the grid with the times, the manager picks the distance with 1/2/3 (4/8/12 laps), or with 4 any other one from 1 to 24
  (`GRAND_PRIX.customLaps`: starts at 12, ←/→ change it, Enter starts; the choice stays on the
  manager's client until sent). The hint shows the mandatory pit stops of that distance.
- **Start lights** (2.3g ✅): the race starts with an F1 start (`shared/src/race/hold.ts`): the
  first red light 1 s after the manager's choice, one more every second, lights out a random
  0.2–1 s after the fifth (drawn by the server). The `hold` (`lightsFrom`, `until`) travels in
  `grandPrix`; `heldInputs` makes every input neutral while the tick is below `until`, in the
  server's `Room` **and** in the client's `Predictor`, so the cars leave on exactly the same tick
  everywhere and the start needs no correction. The grid waits with `HELD` (no lights, until
  further notice). `StartLights` (top centre) draws the lit lights at the predicted tick; at
  lights out they vanish and the cars go.
- **Race** (2.3h ✅): timed like an F1 timing tower, at every **timing line** (the start line and
  the sector lines, the same ones as the lap timing): after each tick `GrandPrix` records the tick
  every car passes each line (`timingLinesPassed`, from its `LapState`). `raceStandings`
  (`shared/src/race/standings.ts`): whoever has passed more lines is ahead, then whoever passed
  the last one first; DNFs at the back; before anyone reaches the start line, the grid order. The
  **gap** to the leader is taken at the last line both passed; a car a whole lap or more behind
  shows `+1 LAP`. So the order and gaps change at the lines, not between them. The lap counter
  starts at lights out from the grid (`LAP 1/8` already behind the line); resets are allowed.
- **Mandatory pit stops** (M.5, owner): one per 4 laps of the race, rounded down, at most 4
  (`requiredStops`, `shared/src/race/pitRule.ts`; numbers in `GRAND_PRIX.pitRule`): 4–7 laps 1,
  8–11 laps 2, 12–15 laps 3, 16–24 laps 4; no limit on extra stops. A stop counts when the car
  stops in its box (4h, `RaceDriver.stops`). Each one missing adds **25 s** to the driver's race
  time (`pitPenaltyTicks`, `RaceStanding.penalty`): counted for a finisher as soon as they finish,
  and in the results for everyone classified, on the laps they completed (a race ended early by
  the manager asks only the stops of the laps driven); never for a DNF, never live for a driver
  still racing (they can still stop). With the penalty in, finishers are ordered by their race
  time, so the penalty can cost places. The tower shows each driver's stops made / required
  (`1/2`, red while short), the hint the rule; the classification card has `STOPS` (`1/2`) and
  `PENALTY` (`+25 s`) columns.
- **Driving penalties** (R.4, owner 2026-12-01): in the race, after lights out, for players only
  (never single player's bots), both GP modes, web, server and Mac (`GRAND_PRIX.penalties`):
  - **R**: **+5 s** every time R puts the car back on the track (not in the box, where R does
    nothing). The rooms tell the Grand Prix which cars R moved in the last tick
    (`GrandPrixRoom.resets`, from `resetCars` in `sim/game.ts`).
  - **Track limits**: each time **all four wheels** go beyond the track's edge (kerbs count as
    track; grass, gravel or a paved run-off beyond the kerb don't: `beyondTrackEdge`,
    `fullyOffTrack` in `race/trackLimits.ts`) counts once, however long the car stays out. The
    first 3 are free, each one after costs **+5 s**.
    Both go into `RaceDriver.timePenalty` (with the safety car's), so the tower's `+10s PEN` is the
    total of every penalty; each row also shows its track limits out of the free ones (`TL 2/3`,
    `RaceStanding.trackLimits`). No protocol change (an optional field of the standings).
- **Finish**: completing the last lap = the flag. The finisher's race time (lights out to the
  flag) is kept, the car leaves the track and its player spectates (the camera on the best-placed
  car still racing). A player who disconnects is **DNF**, kept by name (grey) at the back. The race
  ends when nobody is racing any more, or when the manager presses Enter: whoever is still racing
  is classified where they are.
- **Results** (2.3i ✅, owner's design): phase `results`. Each driver's client freezes the
  classification and covers the screen (`view/hud/ResultsScreen.ts` + `results.css`, texts from
  `race/resultsText.ts`): first the **podium** for 20 s (Enter skips) — three steps (2–1–3),
  on each a pixel driver in the car's livery (`view/hud/pixelFigure.ts`) swaying, with nickname and
  race time or gap, the winner jumping with the cup raised; DNFs never on it, empty steps if fewer
  than three are classified. Then the **classification card**, a `ListMenu` with the table as its
  `content`: position, name, gap to the winner (the winner's race time, `+1 LAP`, `DNF`), each
  driver's fastest lap (the race's fastest in purple), own row highlighted; rows **Play again**
  and **Exit** (Exit and Esc = back to the start screen, a reload).
- **Play again**: any player may send `gp playAgain`. In `results` the GP starts over as a
  **lobby** on the same circuit with that player alone as its driver and manager (`drivers`); the
  other cars leave the track while their players are still on the card, and the room is open to
  newcomers again. In that lobby, `playAgain` from a player in the room joins it (`Room.spawn` puts
  their car back on the grid). The lobby panel lists `drivers`, not everyone in the room. The card's
  Play again row follows the GP live (`ListMenu.setItem`): "Opens a new lobby here", "Join the new
  lobby · n in", then disabled "The new GP has started" once the new manager starts it; a player
  who pressed it just too late gets a panel saying only Esc is left. If every driver of a new lobby
  leaves while others are still on the card, `manager` is null until the next player joins.
- **Race display**: the panel is the race tower (position, name, the leader's `LAP n/N` or race
  time, the others' gap, `+1 LAP` or `DNF`); the timing strip names the lap `P2/6 · LAP 3/8`; best
  lap of the race in each `RaceStanding`. The F3 overlay is off in a Grand Prix (its corner is the
  panel's).
- **Closed to newcomers once started**: the room's `status` becomes `running`; the track menu
  shows that circuit dimmed as "GP in progress", and an `enter` that raced the start gets
  `refused` → a GRAND PRIX menu ("A Grand Prix is in progress on this circuit — try another one")
  → back to the start. Joining as a spectator is out of scope.
- **Damage** (Phase 4, 4d ✅): cars take damage in qualifying and the race only
  (`damageInPhase`): every phase change goes through `GrandPrix.setPhase`, which turns the room's
  damage on or off (`Room.setDamage`; off repairs every car). The client's `Predictor` follows the
  phase of each `grandPrix` message (`setDamage`), and the snapshots carry each car's `damage`.
  Free practice never has it. Rules and numbers: [damage.md](damage.md).
- **Chequered flag** (2.3k): from the first driver on the last lap (`chequeredFlag`) until the
  results, a flag marshal waves it at the finish line (`view/FlagMarshal.ts`: a pixel-art sprite,
  two frames from `view/flagMarshalArt.ts`, 2.4 m on a 1.2 m podium, on the run-off of the side
  away from the pit lane).
- **Pit lane** (Phase 4, 4f ✅): a Grand Prix room's track has its drivable pit lane
  (`new Room(definition, { pitLane: true })`), and so does the client's in that mode; no protocol
  change (both build it from the same data). Pit stops (4g): each driver keeps a box from joining
  to leaving (`GrandPrixInfo.boxes`, `Room.setPitBoxes`, `Predictor.setPitBoxes`). Rules:
  [pitlane.md](pitlane.md).
- **Reset**: when the last player leaves, the room and its Grand Prix are dropped; the next player
  in opens a new one, in the lobby. After a race, Play again starts a new one in the same room.
- **Safety car** (R.3, online only): races over 10 laps, after a hard wall hit; the server's
  `GrandPrix` is built with its room (`GrandPrixOptions.safetyCar`), `GrandPrixInfo.safetyCar`
  drives its car in the `Predictor` too. Rules, delta and penalties: [safetycar.md](safetycar.md).

The server offers a room for every mode of `ONLINE_MODES` on every circuit of `GP_TRACKS` (its
`READY_MODES` list, used while the modes were being built, is gone now that all of them are). The
client still shows a mode the `welcome` has no rooms for as "Work in progress".

## Lap records (2.5a)

The server keeps the best laps for good: one **board per record mode and circuit**
(`RECORD_MODES` = the Grand Prix since M.3, × every circuit of `GP_TRACKS`; the old Time trial
rows stay in the database, unread), the
`RECORDS_PER_TRACK` = 10 fastest players, each with their best lap only.

- **Which laps count**: a lap the server's own simulation finished **valid** (`finishedLaps`: the
  car's lap count grew and `lastLap.valid`). Grand Prix: only in
  qualifying and in the race (`GrandPrix.isTimed`), not in its lobby or results; read before the
  GP handles the tick, so a car retired on its last lap still counts. Free practice: never.
  The server trusts no client time: it is its simulation's lap.
- **One spot per player**, by `nicknameKey` ("Enea" and "enea" are the same player): replaced only
  by a faster lap, which also takes the nickname as written then. Equal times: the earlier lap
  ranks first. A lap slower than the 10th is not kept.
- **Storage**: `server/src/LapRecords.ts`, one SQLite table `lap_records` (primary key mode +
  track + player; nickname, ticks, `set_at` ISO 8601 UTC), Node's built-in `node:sqlite`: no
  dependency, one file. Default `01_packages/server/data/records.db` (git-ignored, created on
  start), `RECORDS_DB=…` for another; deleting the file resets every board.
- **To the client**: the `welcome` carries every board (`RecordBoard`: `mode`, `track`, `records`
  of `nickname`, `ticks`, `setAt`), as they were at joining.
- **Shown** in the track menu of a record mode: above the circuits, `<CIRCUIT> · TOP 10` of the
  selected one (`ListMenu`'s `onSelect`), position, nickname, time and day (UTC), the player's own
  line marked in red; "No times yet — set the first one" when empty (`view/menu/RecordTable.ts`,
  texts in `multiplayer/recordsText.ts`).

## Dev setup

Two terminals at the repo root:

```
npm run server   # multiplayer server, port 8787 (restarts on save)
npm run dev      # the game (Vite), port 5173, also on LAN/Tailscale
```

Other machines open the dev URL (LAN or Tailscale IP, port 5173): their socket goes through the same
Vite server, nothing else to configure. Two browser tabs on one machine are two players.

**Bad network on purpose** (2.6a, `server/src/netSim.ts`): with any of these set, the server delays
every message both ways, keeping their order as TCP does:

```
NET_DELAY_MS=80 NET_JITTER_MS=40 NET_STALL_MS=250 npm run server
```

`NET_DELAY_MS` one-way delay, `NET_JITTER_MS` extra random delay up to it, `NET_STALL_MS` a stall
that holds everything back (what a lost packet's retransmission looks like), about every
`NET_STALL_EVERY_MS` (default 3000, ±50%). F3's `corrected` and `ahead` show how the game copes.
