# Tracks & Surfaces

Everything about the circuit lives in `01_packages/shared/src/track/`; it is static data that both
the simulation (surfaces, reset, grid, walls, lap timing) and the View (meshes) read.

## From definition to track

```
TrackDefinition (hand-written)  ──buildTrack()──►  Track (compiled, immutable)
  points { at, width },                             samples (every 2 m): position, tangent, normal,
  runoffWidth, highKerbs                            distance, curvature, halfWidth · kerbs & runoff
                                                    per side · walls (one-sided) · lookup grids
```

- **`TrackDefinition`** (`track/types.ts`): control points of a closed spline in driving order, each
  with its **full asphalt width** (`TrackPoint { at, width }`); the run-off width up to the wall; and
  ranges of control points that get high kerbs.
- **`buildTrack(def)`** (`track/buildTrack.ts`): samples a closed centripetal Catmull-Rom spline
  (`math/spline.ts`) every `sampleSpacing` m. For each sample it stores:
  - tangent and normal (right);
  - distance from the start line;
  - signed curvature (positive = right turn);
  - **half-width**, blended between control points with a cosine ease (`sampleClosedSpline` also
    returns each sample's spline parameter, e.g. 3.42 = 42% from point 3 to 4).

  Then it derives kerbs, run-off, walls and grids. Pure and deterministic.

- **Width is variable but never below the track's minimum**: `TRACK_RULES.minWidth` (24 m, twice
  the original 12 m) for imaginary tracks; a real circuit declares its own (`minWidth`), its widths
  coming from reality (see [circuits.md](circuits.md)). `buildTrack` throws on a narrower control
  point, so the rule can't be broken by accident.

- **Sample 0 is the start/finish line**, at control point 0. Segment `i` joins sample `i` to `i + 1`.
- The **`Track` is never part of `GameState`**: it is passed in `SimContext`, not cloned per tick
  and not sent over the network (clients will load it by name).

## Automatic rules (`config/track.ts` → `TRACK_RULES`)

| Rule         | Value                         | Effect                                                                                                 |
| ------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Low kerbs    | curvature > 1/110 m           | Both sides of every real corner (apex + exit), extended 8 m before/after; not with `kerbStretches`     |
| Gravel traps | curvature > 1/45 m            | Outside of tight corners, from 6 m before to 36 m after; not with the real run-offs (`runoffs`)        |
| High kerbs   | declared in `highKerbs`       | Inside of each curving sample in the range (replaces the low kerb there)                               |
| Kerb band    | edge − 0.6 m → edge + 1.0 m   | Lateral band where a kerb counts; a track may set its own (`kerbBand`, real circuits: wider)           |
| Walls        | local halfWidth + the run-off | One-sided polylines on both sides, `normal` pointing at the track (see [collisions.md](collisions.md)) |
| Min width    | 24 m (or the track's own)     | `buildTrack` rejects narrower control points                                                           |
| Sectors      | 3, equal or at `sectorPoints` | Timing sectors and anti-cut checkpoints (see [laps.md](laps.md)); `Track.sectorStarts`                 |

So a new track only needs a shape; kerbs and gravel follow the corners automatically.
A track can instead ask for low kerbs along **both edges everywhere** (`kerbs: 'everywhere'`; no
circuit of the game uses it since Kruncar was removed); high kerbs and gravel stay as above.

<a id="real-kerbs"></a>

**Real kerbs** (`kerbStretches`, optional; Jeddah, Barcelona, São Paulo, Silverstone, Singapore): the kerbs of each side as ranges of control points,
instead of the curvature rule, since a street circuit's are short and mostly on one side. A range may cross the
line (`fromPoint` > `toPoint`). Branches and the drivable pit lane, whose own loops number the points anew, get
them moved to theirs, cut where the lane leaves and rejoins. With them the circuit gives its kerbs' real width as
`kerbBand` (Jeddah: 1.1 m in, 0.2 m out). Tests: `buildTrack.test.ts`; Swift parity: `tracks.json`.

**Fixed rule for every track (owner's decision):** each track must show its **sector detection
points**. At the start of every timing sector there is a gantry visible from far away (posts behind
the walls, board across the track labelled `S1`/`S2`/`S3`, yellow line on the asphalt; S1 is the
start line). They are generated automatically from `Track.sectorStarts`, the same boundaries the
timing uses (see [laps.md](laps.md)), so on real circuits they stand where the real sectors start.
Never place them by hand.

## Queries (`track/query.ts`)

- `locateOnTrack(track, p)`: closest centreline point, segment index, tangent, **signed lateral
  offset** (+ = right), distance along the lap and the **local half-width**. Uses the centreline `SegmentGrid` near the track
  and a full scan when far away.
- `surfaceAt(track, p)`: lateral offset → band → surface:
  1. asphalt within the local `halfWidth − 0.6`;
  2. kerb or high kerb in the kerb band, if that side has one there;
  3. asphalt up to the edge;
  4. beyond the edge, the side's run-off (grass, gravel or asphalt: `runoffKindAt`).
- `gridSlot(track, slot)`: staggered starting grid, 10 m + 8 m per slot behind the line, each in the middle of its
  half of the road, however wide it is there (owner, 2026-12-27: with fixed 4 m columns the boxes ran over the edge of
  Piacenza and onto Monza's and Monaco's edge lines).
  The real circuits paint `GRID_SLOTS` (20) of them ([themes.md](themes.md#theme-system)); a test
  checks on every circuit that each box is centred, on asphalt and clear of the edge lines.

`math/SegmentGrid.ts` is a generic uniform grid over segments (10 m cells). Queries return sorted
indices, so results never depend on insertion order (determinism).

## Surfaces (`config/surfaces.ts` → `SURFACE_PARAMS`)

Each car samples the surface under its **four wheels** (`CAR_WHEELS` in `config/car.ts`) at the start
of every tick and **averages** their effects: two wheels on the grass give half the grass penalty.

| Surface      | grip | traction | drag (m/s²) | bumpSpin (rad/s) | Feel                                       |
| ------------ | ---- | -------- | ----------- | ---------------- | ------------------------------------------ |
| `asphalt`    | 1    | 1        | 0           | 0                | Reference                                  |
| `kerb` (low) | 0.85 | 0.95     | 0.5         | 0                | Usable: a small cost for a shorter line    |
| `highKerb`   | 0.45 | 0.7      | 4           | 0.9              | Sausage kerb: kicks the car — don't cut it |
| `grass`      | 0.5  | 0.6      | 5           | 0                | Slow and slippery, recoverable             |
| `gravel`     | 0.35 | 0.4      | 14          | 0                | Trap: kills speed fast                     |

- `grip` multiplies lateral grip, `traction` multiplies thrust and braking, `drag` is extra deceleration.
- **`bumpSpin`**: when a wheel _climbs onto_ that surface, the car gets a yaw kick (left wheel →
  nose kicked right, and vice versa), scaled by speed (×1 at 30 m/s, max ×1.5).
  Staying on the kerb doesn't kick again. The kick goes into `CarState.spin` (see physics.md).
- All values are live-tunable in the dev panel (F2 → Surfaces).

## The test track (`track/layouts/testTrack.ts`)

**A test fixture only** (step M.1): not in the game's menus, never offered online, no theme. The
tests (sim, collisions, bot, server, prediction) drive on it. "Test Ring", ~1.94 km, clockwise seen from above, **24–32 m wide**, 10 m run-off. Designed from
scratch for the wide asphalt: every corner radius stays above local half-width + run-off, and
distant sections keep ≥ 30 m of clearance beyond their walls.

| Points | Section                                                                   | Width   |
| ------ | ------------------------------------------------------------------------- | ------- |
| 0–2    | Main straight (~470 m), start line at point 0                             | 32 m    |
| 3–6    | Hairpin (radius ~45 m): wide entry for late-braking overtakes, gravel out | 30→28 m |
| 7–11   | Short run into the fast chicane, **high kerbs** on the inside             | 26→24 m |
| 12–15  | Fast left sweeper onto the back straight                                  | 28 m    |
| 16–21  | Long double-apex right                                                    | 28 m    |
| 22–24  | Fast kink, flat out                                                       | 26 m    |
| 25–27  | Medium right back onto the main straight, gravel outside                  | 28→30 m |

Tests (`track/buildTrack.test.ts`) guard the layout: closed loop of ~2 km, never narrower than 24 m
(and the width really varies), walls never fold back, distant sections keep their run-offs apart,
kerbs only in corners, high kerbs only in the chicane.

## Real run-offs

`TrackDefinition.runoffs` (2026-12-24; every circuit of the game): what really lies beside the road, side
by side. Each `RunoffStretch` runs from its control point to the side's next one (the last over the line)
and lists its **bands** from the road's edge out: grass, gravel or asphalt, each so many metres wide. The
barrier stands where they end. Only the Test Ring has none: `runoffWidth` m of grass all round, with the
automatic gravel traps.

- `buildTrack` keeps the bands per sample (`sides[side].bands`; `runoff` is the widest one's surface) and
  eases the wall from one stretch's distance to the next over `TRACK_RULES.runoffEase` (16 m). On a corner's
  inside it stays within `insideRunoffShare` (75%) of the corner's radius from the centreline, never nearer
  than `insideRunoffMin` (1 m), opening again at 45°, so it never folds, however tight the corner.
- With `gradedRunoffs` (Barcelona, São Paulo, Silverstone, Singapore) the edges between the bands are eased over the
  same 16 m where the surfaces stay the same (else they step at each stretch), and the limit on a corner's inside is
  evened out over `insideRunoffEase` (24 m): on a hand-traced line its curvature's noise bent the barrier back on itself.
- `sides[side].extraRunoff` is the run-off beyond `runoffWidth` per sample and `maxRunoffWidth` the widest
  (search radii). `runoffAt(road, side, index)` gives the run-off anywhere, `runoffKindAt` the surface so far
  past the edge (`surfaceAt` uses it), `runoffBandSpan` where a band lies, cut at the wall (both apps draw
  with it), `widestRunoffAt` the wider side.
- A car online must have the same ones: a change to them is a new protocol version.
- The data: [circuits.md](circuits.md#real-run-offs) and [circuits2026.md](circuits2026.md#real-run-offs).
- Tests: `buildTrack.test.ts`; Swift parity: `tracks.json` (`bands`).

## Banking

The banked corners of Zandvoort and Madrid (`TrackDefinition.banking`, 2026-12-24). Each `BankedCorner` tilts the road
from control point `fromPoint` to `toPoint`: its low side (`inside`), the angle at the inside edge
(`bottom`) and at the outside one (`top`), in degrees. The slope grows steadily across the road between
them, as Hugenholtz's does (La Monumental's is even: 13.5° at both), and eases in and out over `TRACK_RULES.bankRamp` (45 m) at its ends. The
centreline keeps its height.

- **Per sample**: `bank` (slope across on the centreline, + rising to the right) and `bankCurve` (how
  much it grows per metre). `bankRise` and `bankSlope` (`track/query.ts`) give height and slope anywhere
  across the road; past its edges the tilt fades to level over `bankFade` (3 m). `surfaceHeight` and a
  location's `height` and `bank` include it. Both are 0 on every other circuit, whose results are unchanged.
- **Driving**: [physics.md](physics.md#slope). **Outside**: paved up to the barrier, which stands at the
  top of the banking (with real run-offs, whatever they say). **Kerbs** all along, both sides.
- **Drawn** by both apps: road, kerbs and lines tilted, the ground filled in under the high side, the cars,
  the onboard camera and the safety car rolled with the road.
- Tests: `buildTrack.test.ts`; Swift parity: `sim-zandvoort.json`, the probes' `bank`.

## Crossings

Suzuka crosses over itself (`TrackDefinition.crossing`, step 2.4l). `crossing` is the point where its two roads cross (the higher one is the
bridge); on the ground plane they overlap, so "which road is here" needs one more fact, the car's
**level**:

- `buildTrack` compiles `Track.crossing`: the centre, a radius (`TRACK_RULES.crossingRadius`) and
  two views of the track, `over` and `under`, each without the other road's asphalt and walls there;
  the run-off narrows to `crossingRunoff` at the bridge.
- `CarState.level` (`over` | `under`) is set as a car comes within the radius, from the road it
  comes in on, and kept until it leaves (`levelOf`); absent everywhere else, so no other circuit's
  state changed. `roadOn(track, level)` gives the road to query: surfaces, walls, bots, flags, track
  limits and the safety car use it. Cars on different levels never touch.
- The tool's `crossing: { under, over, rise }` keeps the two roads from being pushed apart and sets
  the bridge's height (6.2 m: the pole lap's heights are too coarse for it).
- Drawn as one of the circuit's props (`crossingBridge` in `scenery/props/kit.ts`: deck, abutments).
- Tests: `crossing.test.ts`; Swift parity: `sim-suzuka.json`.

## Branches: forks and shortcuts

A track can offer **alternative roads**: `TrackDefinition.branches` lists, for each, the control
points it leaves and rejoins the main loop at (`fromPoint` < `toPoint`, not over the start line) and
its own points in between. Branch points may be as narrow as `minShortcutWidth` (14 m); the main
loop keeps the 24 m minimum.

- **Routes**: `buildTrack` compiles, per branch, a complete loop driving that branch instead of the
  stretch it skips (`Track.routes[r]`), with `branch` = where the branch runs on it (`from`/`to`) and
  the main-loop distances it replaces (`mainFrom`/`mainTo`).
- **Walls**: one outline for all roads: the main walls plus each route's walls along its branch,
  minus every segment lying entirely inside another road's asphalt + run-off. So the roads open into
  each other at the fork and the join, and the **island** between them is walled. Segments only
  partly inside stay, closing the island's tips without gaps. Each `WallSegment` keeps its `route`,
  `sample` and main-loop `progress`.
- **Locating** (`locateOnTrack`): the point belongs to the road it is most inside
  (`|lateral| − halfWidth` smallest): `route` says which, `index` is that road's sample, and
  `distance` is **main-loop progress** (`routeProgress`: linear across the branch, offset after
  it). Surfaces, lap timing, resets and `placeCar` all go through it, so they work on a branch
  unchanged. `locateOnLoop` ignores branches (one road only).
- The bot drives one road: see [bot.md](bot.md) (`shortcuts`). No circuit of the game has a
  shortcut branch since Kruncar was removed; the pit lanes use the same machinery.

The real circuits' pit lanes (Phase 4, Grand Prix only) are routes too, built on request and
allowed over the start line: [pitlane.md](pitlane.md#drivable-4f).

## Real circuits (`track/layouts/monza.ts`, `barcelona.ts`, `monaco.ts`)

Generated from open data (OpenF1 + OpenStreetMap) by `01_tools/openf1/`, never edited by hand: real
shape, real widths, real sector positions, scaled so the Hard bot laps in the real pole time. Only
normal kerbs (no high kerbs), with a wider band (`kerbBand`; Jeddah's are the [real ones](#real-kerbs)). All in [circuits.md](circuits.md). They pass the same layout tests as every track.

## Making a new track

The game offers only the real F1 circuits (owner, 2026-11-19): see [circuits.md](circuits.md).
For a new test fixture:

1. Copy `layouts/testTrack.ts`, change `name` and `points` (driving order, closed loop, no crossings),
   giving each point a `width` ≥ 24 m (wider where you want overtaking room).
2. Keep corner radii above the local half-width + `runoffWidth` (22–26 m here) plus a margin, or the
   inner wall folds back (the "walls never fold" test catches it). Keep distant sections apart by
   at least both half-widths + 2 × run-off.
3. Optionally `kerbs: 'everywhere'`.
4. List chicanes or corners that need high kerbs in `highKerbs` (control point index ranges).
5. Export it from `track/layouts/index.ts` (not in `GP_TRACKS`: that list is the game's circuits),
   then run the tests.

Real circuits (Phase 1 step 9, see [roadmap.md](roadmap.md)): Monza, Barcelona and Monaco done.
