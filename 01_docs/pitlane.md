# Pit lane (Phase 4)

**Grand Prix only.** Every real circuit (`GP_TRACKS`) has its real pit lane in its data; only the
Grand Prix drives it (4f), every other mode keeps it as scenery behind the wall. Plan:
[roadmap.md](roadmap.md#phase-4--pit-lane-and-car-damage-grand-prix-only); damage, the reason to
come in: [damage.md](damage.md).

## Data (4e)

Generated, never written by hand: `01_tools/openf1/pitLane.ts` (`pitLaneOf`), run by `layout.ts`
when the circuit's OSM scenery is there, writes `pitLane` into the shared layout
(`track/layouts/<id>.ts`, a `PitLaneDefinition` in `track/types.ts`). `buildTrack` makes it a
road only when asked (4f).

| Field                    | What                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `side`                   | Side of the track it lies on (right on the clockwise circuits, left at Singapore, Las Vegas, São Paulo) |
| `fromPoint`, `toPoint`   | Main-loop control points it leaves after and rejoins before (`fromPoint` > `toPoint`: over the line)    |
| `points`                 | Its centreline between them, world x/z, the lane's width (and the road's height on Monaco)              |
| `limit.from`, `limit.to` | The speed-limited stretch, between the pit entry and exit lines: **metres along the lane**              |
| `speedLimit`             | m/s: the real 80 km/h (Monaco 60, `pitSpeedLimit` in `circuits.ts`) × the circuit's scale               |
| `boxes`                  | `MAX_PLAYERS` (8) boxes, metres along the lane, inside `limit`, in driving order                        |

Metres along the lane, from where it leaves the main loop (its polyline from `fromPoint` through
`points`), not lap fractions: Monaco's entry runs across the lap, so a lap fraction there would be
ambiguous.

### Method

1. **The real lane**: OSM's `pit_lane` ways of the circuit relation, joined and put in driving
   order (`realPitLane`, also the decorative lane's source in `scenery.ts`); each point located on
   the real circuit near the previous one (lap fraction, lateral offset, gap beyond the real
   asphalt: `locate.ts`, shared with the scenery).
2. **Along the lap** every point stays where the real one is: entry, lane and exit are where they
   really are.
3. **Across**, adapted to the wider game track: on the real asphalt it follows the real line over
   the game's width; fully beside the track (real gap ≥ 7 m: half the 12 m lane and a pit wall) it
   runs right behind the game's 1 m pit wall, keeping the real lane's shape beyond that; in between
   (entry and exit ramps) it blends smoothly. Where another stretch would then be too close (the
   lane's edge nearer than the pit wall + 0.5 m to its wall), it is squeezed back towards its own
   track, never past its pit wall: Monaco's, by the Piscine.
   The points are then smoothed along the lane, and its entry and exit drawn anew:
   [below](#entry-and-exit).
4. **Limit lines**: where the real lane is fully beside the track and the game's is behind its pit wall.
5. **Boxes**: spread evenly over the real pit buildings beside the lane (OSM, within 80 m, at least
   12 m long), else (a town circuit, or none mapped) over the limited stretch but 15% at each end.
6. **Width**: the real 12 m × scale, like the decorative lane.
7. **Heights** (elevated circuits): the track's height at each point's lap fraction. With
   `pitLaneMaxGrade` (São Paulo, 5%) instead: the height of the nearest sample of the point's own
   stretch (within 150 m along the lap, never the stretch on its other side), smoothed, then
   grade-limited from either end and the two averaged, ends at the main-loop points' heights.
8. **At the start line** (`pitBoxesAtLine`, São Paulo: `{ spacing: 20, margin: 50 }`): the boxes
   `spacing` m apart, centred where the lane passes the start line (found from the points'
   positions on the track), and the limit lines `margin` m before the first and after the last,
   instead of 4–5.
9. **Cut short** (`pitLaneEnd`, Spa-Francorchamps: 290 m): OSM's lane is cut where it reaches that
   far along the lap and rejoins the track there. Spa's real exit
   rounds La Source's inside to the run down to Eau Rouge: a U-turn tighter than the lane's own
   width inside the game's tighter hairpin (its walls folded), so it rejoins on the inside of La
   Source's braking zone instead.
10. **Across a loop** (`pitLaneFollow`, Silverstone: 400 m): each real lane point is searched that
    far along the lap round the previous one's place, instead of 60 m. Silverstone's real lane goes
    straight on at Vale and cuts across the inside of Club (one OSM segment, 130 m): with 60 m it
    stayed located at Vale and the lane was drawn folded back on itself.

Checks: the tool reports any lane point too close to another stretch (none now) and any of its
walls folding back (a turn tighter than its half-width: none now), and draws
`01_tools/openf1/preview/<id>-pitlane.png`: walls grey, lane blue, limit lines orange, boxes red,
where it leaves and rejoins green, the start line black. Tested in
`track/layouts/index.test.ts`: entry/exit points, limit and boxes in order, the lane clear of every
wall between its limit lines, no pit lane on the imaginary tracks.

<a id="entry-and-exit"></a>

### Entry and exit (2.4t)

Owner, 2026-12-27: "fix the pit lanes of every track, the entry and the exit". The lane used to leave from the
track's middle with a step sideways, bulged out and came back; its lines hung over the track, wedges of grass
and the kerbs lay across its mouths. Now every circuit's are drawn by `pitMouth` (`01_tools/openf1/pitMouth.ts`),
the exit as an entry driven backwards:

- **Peeling off the edge**: the lane's outer edge leaves the track's flush with it, the rest of its width still on
  the asphalt; before that it runs along the track, from its middle to the edge (progress and the bots' line stay
  smooth).
- **As gently as there is room**: of all the curves leaving the track within 90 m of the real place and
  joining the lane further on, the one bending least, never sharper than a car takes, not too long nor far from
  the real lane, not out of a corner, and clear of the other stretches and the pit wall.
- **Kerbs** stop at the mouths (`openKerbs` in `buildTrack`: only with the pit lane, so for the physics too).
- **Drawn from the track's edge out** (`laneBesideTrack`, web and Mac): the asphalt starts where the track's ends, the
  lane's lines where its own edges are off the track, whose white line runs on across the mouth; on a slope the
  lane lies on the track's own surface and run-off there (`laneSurfaceHeight`).

Tightest bends, before → after: Monza's entry 12 → 135 m, Zandvoort 31 → 125 and 24 → 74, Spa 5 → 26 and 44 → 93,
Yas Marina 5 → 23 and 33 → 99, Monaco 15 → 24 and 34 → 98, Montréal's exit 9 → 34. Still tight, for want of room:
Baku's exit (18 m), Hungaroring's (20 m) and Singapore's (24 m) entries. São Paulo's 9 m is mid-lane, round the Senna S.
The limited stretch is shorter where the lane now takes longer to get behind its wall (Melbourne 456 → 356 m, Barcelona
636 → 596, Jeddah 624 → 600, Monza 418 → 398, Mexico City 426 → 408).

### Results

| Circuit     | Lane   | Limited stretch (m along) | Limit (game) | Boxes along       | Notes                                                                                                                                    |
| ----------- | ------ | ------------------------- | ------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Monza       | 692 m  | 140–537                   | 71 km/h      | the pit buildings | Over the line, along the main straight                                                                                                   |
| Barcelona   | 986 m  | 119–716                   | 74 km/h      | the pit buildings | Exit up the inside of turn 1; last box there                                                                                             |
| Monaco      | 456 m  | 56–368                    | 64 km/h      | 20 m apart        | From La Rascasse, along the harbour, the garages between it and the start straight ([below](#monaco)), back just after the line          |
| Mexico City | 816 m  | 171–578                   | 76 km/h      | spread            | From the Peraltada, along the main straight; OSM maps only the paddock                                                                   |
| Singapore   | 794 m  | 211–701                   | 58 km/h      | spread            | Inside the start straight, from before the last corner to turns 1–2                                                                      |
| Las Vegas   | 564 m  | 125–483                   | 74 km/h      | spread            | Inside the pit straight, into the turn 1 hairpin                                                                                         |
| São Paulo   | 1292 m | 299–539                   | 75 km/h      | at the line, 20 m | From the Subida dos Boxes, along the start straight, round the inside of the Senna S and Curva do Sol, smoothed 16× (`pitLaneSmoothing`) |

(Today's, since 2.4t.) The twelve circuits of 2.4l: [circuits2026.md](circuits2026.md#pit-lanes). The tool
keeps the lane clear of the wall beside it, however wide the run-off is there
(`least` in `pitLane.ts`). Where the garages would stand against a corner's walls, `pitGarages` keeps them
along the start straight only (Las Vegas, São Paulo, Jeddah, Montréal).

The ramps cross the run-off and the wall where they leave and rejoin the track: the walls open
there (4f).

<a id="level-with-the-road-2-4m"></a>

**Level with the road (2.4m)**: where the lane runs through the road's asphalt or run-off, `buildTrack`
gives it the road's own height there (`levelWithRoad`; before, its interpolated heights stood up to
0.65 m over or under it), the difference fading out over `TRACK_RULES.laneLevelFade` (40 m), its slope
never over `laneMaxGrade` (15%, or 1.1 × the road's own where that is steeper). Only where two stretches
at different heights meet by the lane (Spa's last chicane, Spielberg) is it a short ramp. Spielberg's
lane is also `pitLaneMaxGrade: 0.11` (it plunged 64% at one point).

**São Paulo, after the owner's test (2026-11-18)**:

- **Heights**: the lane stepped up 7 m in 64 m and plunged 10 m in 33 m (30%). Its points' lap
  fractions lag behind on a lane smoothed 16 times, so they took the heights of the wrong spot;
  and round the Senna S the lane lies between the S's top and its bottom, 9 m lower. Now
  `pitLaneMaxGrade`: never steeper than 5%. It is level with the start straight and ramps down
  across the step, at most about 4 m below the straight's end and 2 m above the S beside it.
- **Boxes and limiter**: the 1350 m lane was limited for 1032 m, with boxes 90 m apart into the
  Senna S. Now `pitBoxesAtLine`: the 8 boxes 20 m apart along the start straight (390–530 m), and
  a limiter of 240 m (340–580 m). The rest of the lane is driven at full speed.
- **No grass through it**: the land rose up to 4 m through the lane. The ground was settled under
  the main loop only; São Paulo's theme now settles it under the routes too
  (`groundUnderRoutes`). Other circuits keep their ground (Monaco's would change by up to 2 m under
  its lane, unseen: left as it is, rule 5).

## Drivable (4f)

`buildTrack(def, { pitLane: true })` adds the pit lane as one more route of the track (after the
branches', `Track.pit` true), like a branch (01_docs/track.md#branches-forks-and-shortcuts) but:

- **Over the start line**: its route starts where the lane rejoins the track (`toPoint`), runs the
  main loop round to where it leaves (`fromPoint`), then the lane back to the start. Its
  `BranchSpan` carries that `start` and the main loop's length, so `routeProgress` wraps: progress
  on the lane goes forward over the line, and laps and sectors are timed there as on the track.
- **Its own walls**: no run-off, so its walls stand at its edges: the pit wall on the track's side
  (1 m beyond the track's own wall), the garages' on the other. The pit wall is solid from both
  sides: a wall only catches a car from behind if it started the tick in front of it, so scraping
  it never throws a car into or out of the lane
  ([collisions.md](collisions.md#walls--wallsts), owner 2026-11-18). The walls of every road are one
  outline, as with branches: the track's wall opens where the lane leaves and rejoins it.
- **The track stays the track**: on the main loop's asphalt the pit lane never wins
  (`locateOnTrack`), so where they meet the surface, timing and edge lines are the track's; the
  view draws only what of the lane lies beyond the track's edge
  ([entry and exit](#entry-and-exit)).
- **No kerbs**, nor the track's across its mouths; its width is the pit lane's (11–14 m: below the branches' minimum, checked apart).
- **Only the Grand Prix builds it**: the server's Grand Prix rooms
  (`new Room(definition, { pitLane: true })` in `GameServer`) and the client's `OnlineGame` in that
  mode. Free practice and single player build the track as before (tested: the main
  loop's samples are the same either way).
- **The bot never takes it** (`buildBotPlan` picks a shortcut that isn't the pit lane).
- **The view**: drawn with the track like a branch (asphalt, edge lines, its walls in concrete,
  heights on Monaco); the decorative lane behind the wall is left out, and a pit building that
  would stand on the drivable lane too. Monaco's lane, with a look of its own, is drawn in every mode.
- **Tried in single player (dev only)**: F2 → Pit lane (Grand Prix) → "drivable (reloads)", or
  `?pitlane` in the URL; the page goes back to the start screen, choose the circuit again.

Checks (tests): on every real circuit no wall crosses the lane or the main loop, the lane has its
own walls (never folding back) and no kerbs, the track's own centreline always belongs to the track, cars on it are located on it with progress going forward, a car driven
from the track through the lane back onto it at 15 m/s touches no wall, and the Hard bot never
enters it. Measured (that drive): Monza 43 s in the lane at 15 m/s, Barcelona 66 s, Monaco 27 s,
Mexico City 50 s.

The speed limit and the stop in the box: next section.

### Monaco

(2.4u, owner 2026-12-27: "look at how the real pit lane is made and make it the same: the red floor, and
towards the harbour".) After the
[FIA's plan of the 2024 pits](https://www.fia.com/sites/default/files/decision-document/2024%20Monaco%20Grand%20Prix%20-%20Event%20Notes%20-%20Circuit%20Map,%20Pit%20Lane%20Drawing%20and%20Red%20Zone.pdf)
and photographs:

- **The garages on the island** between the start straight and the lane, their backs to the straight, **open to
  the harbour**: `garagesInside` in the layout, so `pitRules.garageSide` (where the boxes and crews are) is
  the opposite of `pitRules.side` (where the lane is from the track). Every other circuit has them on the
  lane's far side.
- **The lane** runs along the Quai Albert 1er from La Rascasse, boxes 20 m apart in front of their garages
  (`pitBoxRow`), its mouths shorter (`pitMouthReach`), the garages starting soon after the entry.
- **The look** (`props/monacoPits.ts`, web and Mac): red tarmac (`CircuitProps.pitLane.floor`), a grey apron before the
  doors, yellow edges and two rows of dashes for the fast lane, guard rails (no wall before the garages), the
  red walkway and the quay's wall on the harbour's side, race control at the entry, eight garages with glass
  boxes over them, two gantries, a round tower. Drawn in every mode, not only in the Grand Prix.
- **Estimated**: the buildings' sizes and lettering, and the red's exact tone (photographs differ).

## Pit stop (4g)

Pure rules in `shared/src/sim/pit.ts`, numbers in `shared/src/config/pit.ts` (`PIT_PARAMS`,
provisional until 4i), run by `stepGame` only with `SimContext.pit` (a track with its pit lane:
the Grand Prix): the server's room and the client's prediction alike.

- **Rules on the route**: `buildTrack` turns the lane's limit lines and boxes (metres along its
  points) into the route's own distances: `Track.pitRules` on the pit lane's route (`limitFrom`,
  `limitTo`, `speedLimit`, `boxes`, `garageSide`).
- **Automatic limiter**: between the limit lines a car is never faster than the limit (its speed
  is cut after it moves, `limitedSpeed`); the driver brakes for the entry line, the car does the
  rest. Speed limits: Monza 71 km/h, Barcelona 74, Monaco 64, Mexico City 76 (the real one ×
  scale).
- **Boxes**: each Grand Prix driver gets the lowest free box on joining and keeps it until they
  leave (`GrandPrix`, sent in its info: `GrandPrixInfo.boxes`); the room and the prediction run
  with them (`Room.setPitBoxes`, `Predictor.setPitBoxes`). Box spots: half the lane's half-width
  from its centre, towards the garages.
- **The stop**: a car within 5 m of its own box along the lane, slower than 8 m/s (29 km/h),
  stops by itself: placed on its box's spot, facing along the lane, and held still whatever its
  controls (R too) for **2.5 s (the tyres, every time) + 6 s × front wing damage + 8 s × rear wing
  damage**; at its end it is released **as new** (no damage). One stop per pass: it is forgotten
  once the car has left the lane. `CarState.pitStop` (`until`) carries it (in the snapshots).
- **HUD**: a yellow chip under the timing strip: `PIT LIMITER 76` between the limit lines,
  `PIT STOP 3.4` counting down in the box (`pitStatus`, `Hud.usePitLane`).
- **On the lane**: every box painted as a white frame, the two limit lines across the lane, and the
  own box filled in yellow (`SceneView.markPitBox`; online from the GP's boxes).
- **Single player (dev)**: with F2 → Pit lane, the player has the first box and the same rules.
- **Protocol v12**: `CarState.pitStop` in the snapshots, `GrandPrixInfo.boxes`.

Tested (`sim/pit.test.ts`, `Predictor.test.ts`, `GrandPrix.test.ts`): the limiter, and nothing
without the pit rules; a slow car stopping in its own box for exactly the stop's time, held (R
too), released repaired, not stopping again on that pass; no stop when too fast, at another box
or without one; the stop forgotten once off the lane; the prediction running the stop exactly
like the server; the boxes handed out and kept.

## In the Grand Prix (4h)

- **Timing tower**: a yellow `PIT` beside a driver in the pit lane, `BOX` while stopped in the box,
  in qualifying and the race, live: the client reads it from its predicted world every frame
  (`pitStatus` per car, `OnlineGrandPrix.render`), no message needed. Not in the results.
- **Stops**: the server counts each driver's pit stops in the race, one when it begins
  (`RaceDriver.stops`, `RaceStanding.stops`; protocol v13); the classification card has a
  `STOPS` column. A car never stops in a box another car is still stopped in (S.5: single
  player's teammates share a box; online every player has their own). Since M.5 a stop is mandatory every 4 laps (at most 4), 25 s per one missing:
  [multiplayer.md](multiplayer.md#grand-prix).
- **Standings through the pits**: progress on the lane is the main loop's (`routeProgress`), so
  the timing lines are passed there as on the track; every real pit lane crosses the start line,
  and the lap is timed there (tested on every circuit). The timing tower orders at the timing
  lines, so a car in the pits drops back as the others pass them.
