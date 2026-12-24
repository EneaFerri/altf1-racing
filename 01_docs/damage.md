# Car damage (Phase 4)

**Grand Prix only.** Free practice and single player never have damage (Test mode: F2 in dev). Plan and
steps: [roadmap.md](roadmap.md#phase-4--pit-lane-and-car-damage-grand-prix-only); choices:
[decisions.md](decisions.md#2026-11-04--phase-4-plan-damage-and-pit-lane-grand-prix-only).

## Model (4a)

`shared/src/sim/damage.ts` (pure, tested), numbers in `shared/src/config/damage.ts`
(`DAMAGE_PARAMS`, provisional until 4b/4i).

- **Parts**: `CarDamage` = `frontWing`, `rearWing` and `tyres` (four, in the order of `CAR_WHEELS`:
  front left, front right, rear left, rear right), each from 0 (as new) to 1 (fully damaged, the
  ceiling). Damage only grows; only the pits repair (4g). R (reset onto the track) keeps it.
- **Where it lives**: `CarState.damage`, **optional**: set only when the race has
  `SimContext.damage` (the Grand Prix, from 4d). Without it no car ever gets the field, so every
  other mode's state, snapshots and lap times are exactly as before. A car spawned or placed anew
  (`createCar`: the grid, the bot) starts without damage.
- **When**: in `stepGame`, after the collision pass and before lap timing: first the car's own
  impacts of the tick, then the wheels' surfaces.

### Impacts

`ImpactEvent`s (car or wall; the strongest per car and per thing hit, each tick), by closing speed
`strength`:

- Below `impactThreshold` (8 m/s) nothing: leaning on or nudging a car, scraping along a wall.
- Above it, `(strength − 8) × 0.018` to the part hit, chosen by the contact point in the car's
  frame (`hitZone`): more than `frontZone` (1 m) ahead of the centre = **front** (front wing,
  - half of it to each front tyre), more than `rearZone` (0.7 m) behind = **rear** (rear wing,
  - half to each rear tyre), in between = a **side** (60% to that side's two tyres, no wing).

Owner's tuning (2026-11-04, 4i: "the cars get damaged too easily"): threshold 4 → 8 m/s, 0.025 →
0.018 per m/s; grass 0.03 → 0.015, gravel 0.08 → 0.05 per second. Light contacts do nothing, a
hard hit still breaks the wing.

Measured (Monza, straight at the wall across 10 m of run-off, closing speed at the hit):

| Run at the wall         | Closing speed | Front wing | Front tyres |
| ----------------------- | ------------- | ---------- | ----------- |
| 20 m/s, head-on         | 16.4 m/s      | 0.15       | 0.08        |
| 30 m/s, head-on         | 27.6 m/s      | 0.35       | 0.18        |
| 50 m/s, head-on         | 48.3 m/s      | 0.73       | 0.37        |
| 60 m/s, at 30°          | 28.9 m/s      | 0.38       | 0.19        |
| 80 m/s, at 15° (glance) | 20.0 m/s      | 0.22       | 0.11        |

### Off track

Each wheel on **grass** wears its tyre by `grassDamage` (0.015) per second, on **gravel** by
`gravelDamage` (0.05), in full from `offTrackSpeed` (30 m/s) on, proportionally slower, none at
rest. So a short trip over the grass costs little and a long one adds up: 5 s with four wheels on
grass at speed = 0.075 per tyre, 3 s in the gravel = 0.15. Kerbs (low and high) do nothing.

## Effects (4b)

From the tick after it is damaged, a car drives the worse for it. Two pure functions in
`sim/damage.ts`, applied by `stepGame` only with `SimContext.damage` (the car itself, baseline v3,
is untouched):

- **`damagedParams`**: the car's `CarParams` with less **top speed** (`maxSpeed`, so also less
  pull near it), **turning** (`maxYawRate`: understeer) and **grip** (`lateralGrip`: it slides
  wider). Each part costs, at full damage, a share of each; less damage costs proportionally less;
  the costs add up, but never below a **floor** (80% of top speed, 60% of turning, 50% of grip):
  a car always stays drivable and never retires.

  | Part (fully damaged) | Top speed | Turning | Grip |
  | -------------------- | --------- | ------- | ---- |
  | Front wing           | −4%       | −25%    | —    |
  | Rear wing            | −4%       | —       | −30% |
  | Tyres (average)      | −8%       | −10%    | −30% |

- **`damagedInput`**: uneven tyres **pull** to the more damaged side: steering added =
  (right tyres − left tyres) / 2 × `tyrePull` (0.12), within the steering range. The player
  counter-steers; the bot's line following corrects it by itself.

Measured: the Hard bot, its plan built for the damaged car, best of two timed laps (no new damage
during the run). Undamaged: the real pole, as calibrated. (Monza measured on its layout before
2026-12-24.)

| Damage                         | Monza          | Monaco         |
| ------------------------------ | -------------- | -------------- |
| None                           | 78.50 s        | 70.05 s        |
| Front wing 50%                 | 80.62 (+2.7%)  | 72.65 (+3.7%)  |
| Front wing 100%                | 83.13 (+5.9%)  | 75.95 (+8.4%)  |
| Rear wing 100%                 | 81.52 (+3.8%)  | 73.25 (+4.6%)  |
| Tyres all 50%                  | 81.10 (+3.3%)  | 72.68 (+3.8%)  |
| Tyres all 100%                 | 84.13 (+7.2%)  | 75.68 (+8.0%)  |
| Right tyres 100% (pulls right) | 81.07 (+3.3%)  | 73.17 (+4.5%)  |
| Everything 50%                 | 85.03 (+8.3%)  | 77.28 (+10.3%) |
| Everything 100% (the floors)   | 94.13 (+19.9%) | 89.65 (+28.0%) |

Fully damaged the bot touches walls (22 at Monza, 111 at Monaco, light: it slides wide), but never
gets stuck or resets.

**Trying it (dev only)**: single player, F2 → Damage (Grand Prix) → "on in single player" turns
it on for every car (the bot too); "Player's car" sets each part by hand, Repair zeroes them; the
params are live and in "Copy as code". F3 shows the damage (`FW · RW · tyres FL FR RL RR`, %).
Turning it off repairs every car. Production builds have no panel, so no damage.

## View (4c)

Client only, purely cosmetic; drawn only for cars that have damage (so only in a race with it).

- **HUD damage panel** (`view/hud/DamagePanel.ts`, part of `Hud`, styles in `hud.css`): bottom
  right, `DAMAGE` over the car seen from above, front wing, four tyres and rear wing each coloured
  by `damageLevel` (`hud/format.ts`): white under 10%, yellow under 40%, orange under 75%, red
  beyond. Hidden while the own car has no damage field, i.e. in every mode but the Grand Prix.
- **On the car** (`CarView`, from `damageLook` in `view/carDamageLook.ts`, pure and tested):
  - front wing in two halves hinged at the nose: each hangs down with the damage (up to ~9°, to
    the road), most on the side whose front tyre is more damaged (where the hit was); from 80%
    that half breaks off, at 100% both do. Seen in first person too, past the nose;
  - rear wing (planes, endplates, DRS pod, round its axle) tilts trailing edge down (up to ~29°)
    and breaks off from 80% (the pylon and the beam wing stay);
  - tyres stay round up to 50% damage, then flatten (drawn up to 35% lower, onto the road).
- `CarPose.damage` carries it from the state (`SceneView`); a car redraws its damage only when
  it changes. Single player's time trial ghost never has any.

## Online (4d)

Only the Grand Prix, only in **qualifying and the race** (`damageInPhase` in
`shared/src/race/damage.ts`): never in its lobby, on the waiting grid or in the results.

- **Server**: `Room.setDamage(on)` switches the room's `SimContext` (`onlineSimContext(track,
damage)`); off also repairs every car (`repairCars`). `GrandPrix.setPhase`, the one way its phase
  changes, sets it from `damageInPhase`. Qualifying and the race start from a fresh grid, so
  every car starts them undamaged; the results repair everyone.
- **Client**: the `Predictor` runs the same context: `OnlineGrandPrix` calls
  `predictor.setDamage(damageInPhase(info.phase))` on every `grandPrix` message. Between the
  server's phase change and that message the prediction may differ for a moment: the next
  snapshot corrects it, like any other difference.
- **Protocol v11**: a car in a snapshot may carry `damage` (absent = undamaged, so Free practice
  and Time trial snapshots are exactly as before).
- The HUD damage panel and the damaged cars (4c) show by themselves: they read the cars'
  `damage`. Free practice rooms never have it (tested).

## Punctures (R.1)

Owner's request (2026-11-24): a tyre gone red, or worn out, punctures, as in reality, and the car
has to go very slowly. Grand Prix only (with `SimContext.damage`), web and Mac, single player and
online.

- **When** (`puncturedTyres` in `sim/damage.ts`, pure, tested): a tyre whose damage reaches
  `punctureDamage` (0.75: red in the HUD, from hits and walls), and, once its set (`CarState.tyres`,
  T.1) is worn to `punctureWear` (95%), the most damaged tyre too (on a tie the front left).
  Derived from the state alone: no new field, no protocol change, the server and the prediction
  agree by themselves.
- **Effect** (`puncturedParams`, `puncturedInput`, `limpSpeed`, applied by `stepGame` after the
  damage and the tyres): top speed `punctureTopSpeed` (190 km/h, the owner's number), grip ×
  `punctureGrip` (0.55), turning × `punctureTurn` (0.7); faster than that the car loses
  `punctureDecel` (12 m/s²) until it is down to it; the flat tyre's side pulls (`puncturePull`, 0.15 of the
  steering range).
- **Mended** by a pit stop: new tyres at the stop, the damage repaired at its end.
- **Bots** (`ai/squad.ts`): a punctured bot takes the pit lane at once (the stop counts like any
  other); softs only for a stint that ends before 95% of their life (3.8 laps), so a 4-lap stint
  now gets mediums.
- **Look** (the owner's photo: the tread torn off the carcass, floating over the rim), every car:
  the punctured wheel loses its tyre: the bare **grey rim** (`PUNCTURED_RIM`, 70% of the wheel,
  narrower) sits on the road, under the **loose tread**: an open band a little wider than the rim
  (`LOOSE_TREAD`, 86% of the wheel; owner, 2026-11-24: close to the rim), not turned by it. `looseTread` (`view/carDamageLook.ts`, tested) sets
  it each frame: at rest it hangs round the rim, its bottom on the road; with speed (in full from
  25 m/s) it lifts a little, slips round slower than the wheel, flaps sideways and wobbles in and out
  of shape, each wheel out of step. In the HUD damage panel the tyre blinks and `PUNCTURE` shows
  in red.
- **Tuning**: dev panel, F2 → Damage (the `puncture*` params).
- **Mac**: `puncturedTyres`, `puncturedParams`, `puncturedInput`, `limpSpeed` in
  `AltF1Core/Sim/Damage.swift` (parity: the Monaco sim fixture has a punctured car);
  `CarDamageLook(damage, punctures:)` with the same loose tread (`looseTread`, an open band mesh
  in `CarEntity`) and the blinking `DamagePanel`. The Mac and iOS draw far more of the damage than the web, with
  the same rules: [macos.md](macos.md#damage).

Note for players: softs last 4 laps, so a full 4-lap stint on softs now ends in a puncture just
before the stop (at 3.8 laps); mediums puncture after ~8.5 laps.
