# Real circuits

Monza (step 9b), Barcelona (9c), Monaco (9d), Mexico City (2.4a), Singapore (2.4c), Las Vegas (2.4d), São Paulo (2.4e), Baku (2.4f), Jeddah (2.4g), Lusail (2.4h), Spa-Francorchamps (2.4i), Silverstone (2.4j) and Miami (2.4k) are the real circuits, built from open data by the
tool in `01_tools/openf1/` (how to run it: its [README](../01_tools/openf1/README.md)). Owner's
rules: **shape** faithful to the real track (the PNGs in `03_F1Circuits/` are the visual
reference), **real widths** (Monza wide, Monaco narrow, varying along the lap), and **lap times
close to reality**: the **Hard bot laps in the real 2025 pole time**, with the frozen car
(baseline v3, see [tuning.md](tuning.md)). The 24 m minimum width applies to imaginary tracks only.

## As the real ones (2.4p)

(owner, 2026-12-24: "fix the run-offs and the walls on all the old tracks too; make everything match
reality".) What 2.4o did for the 2026 season's other twelve
([circuits2026.md](circuits2026.md#as-hard-as-the-real-ones)), done for these thirteen: the **real
widths**, the **real run-offs and walls** ([below](#real-run-offs)), every corner the pole lap lifts for
tight enough to need it, and the scale found again. The car stays as it is.

**This section is how they are today.** The sections of the single circuits further down tell how each
was built, with the widths, scales and lap times of that day.

Flying laps on a dry track (s), no wall touched and no reset at any level:

| Circuit     | Pole   | Hard   | Medium | Easy   | Hard's sectors    | Pole's sectors    |
| ----------- | ------ | ------ | ------ | ------ | ----------------- | ----------------- |
| Monza       | 78.79  | 78.93  | 80.33  | 95.30  | 25.27 26.78 26.88 | 26.26 26.48 26.05 |
| Barcelona   | 71.55  | 71.45  | 72.80  | 82.37  | 23.02 27.73 20.70 | 21.26 28.58 21.71 |
| Monaco      | 69.95  | 69.78  | 70.78  | 91.55  | 19.98 31.32 18.48 | 18.22 33.25 18.48 |
| Mexico City | 75.59  | 75.52  | 76.78  | 92.30  | 27.17 29.25 19.10 | 26.92 29.11 19.56 |
| Singapore   | 89.16  | 89.22  | 90.50  | 108.47 | 26.78 35.63 26.80 | 26.48 37.33 25.35 |
| Las Vegas   | 92.31  | 92.35  | 93.90  | 112.92 | 25.87 29.93 36.55 | 25.74 30.92 35.66 |
| São Paulo   | 69.51  | 69.40  | 70.67  | 81.65  | 18.63 33.58 17.18 | 18.04 35.53 15.94 |
| Baku        | 101.36 | 101.18 | 102.93 | 123.67 | 36.03 38.33 26.82 | 35.70 40.81 24.85 |
| Jeddah      | 87.29  | 87.30  | 88.80  | 103.98 | 32.40 27.07 27.83 | 31.51 27.76 28.03 |
| Lusail      | 79.39  | 79.35  | 80.65  | 99.80  | 29.30 25.85 24.20 | 29.21 26.92 23.26 |
| Spa         | 100.56 | 100.38 | 102.12 | 122.72 | 29.78 44.22 26.38 | 30.00 42.58 27.98 |
| Silverstone | 84.89  | 85.08  | 86.58  | 103.98 | 27.40 35.03 22.65 | 27.49 33.97 23.43 |
| Miami       | 86.20  | 86.27  | 87.70  | 105.15 | 29.58 31.80 24.88 | 28.25 33.08 24.88 |

The tests hold each to ±1.5% of its pole.

**Not flat out**, checked by `difficulty.ts` (every corner the pole lap lifts for, 36 steerings with the
throttle held down; [how it works](circuits2026.md#as-hard-as-the-real-ones)):

- **None of the thirteen can be lapped without lifting**: the car leaves the road every time.
- On the eight circuits with corners fitted to the car, nearly every one is out of reach of all 36 ways. Left
  fast: Pouhon and Eau Rouge–Raidillon at Spa, two fast bends at Lusail (1859 and 4203 m), where the pole
  barely lifts; the second part of a chicane the car reaches slowly (Mexico City 1275 m); Miami 3259 m (12 of 36).
- The five at the road's real shape have more: Jeddah's turns 8 and 13 ([below](#jeddah-as-the-real-one)) (17
  and 16), and 17 corners of [the four of 2.4v](#four-on-the-photographs-24v).
- **Fast corners are slower than the real ones** (Pouhon 241 km/h against 294):
  our car grips more than its speed needs, so at the real radius it would take them flat.

### Real run-offs

`01_tools/openf1/runoffs.ts` holds, for each side of each circuit, what lies between the road and the
barrier and how wide each band is, in real metres. How the model uses it:
[track.md](track.md#real-run-offs).

| Circuit     | Wall within 4 m | Mostly asphalt | Mostly gravel | Mostly grass | Widest |
| ----------- | --------------- | -------------- | ------------- | ------------ | ------ |
| Monza       | 39%             | 12%            | 18%           | 70%          | 36 m   |
| Barcelona   | 8%              | 18%            | 40%           | 42%          | 35 m   |
| Monaco      | 97%             | 100%           | 0%            | 0%           | 16 m   |
| Mexico City | 39%             | 50%            | 0%            | 50%          | 32 m   |
| Singapore   | 86%             | 100%           | 0%            | 0%           | 32 m   |
| Las Vegas   | 95%             | 100%           | 0%            | 0%           | 26 m   |
| São Paulo   | 30%             | 50%            | 0%            | 50%          | 34 m   |
| Baku        | 96%             | 100%           | 0%            | 0%           | 30 m   |
| Jeddah      | 83%             | 100%           | 0%            | 0%           | 36 m   |
| Lusail      | 7%              | 100%           | 0%            | 0%           | 36 m   |
| Spa         | 14%             | 20%            | 22%           | 58%          | 34 m   |
| Silverstone | 8%              | 31%            | 16%           | 53%          | 36 m   |
| Miami       | 72%             | 100%           | 0%            | 0%           | 34 m   |

(Shares of both sides of the lap.)

**Measured** on aerial photographs unrolled along the lap, to about 3 m, and corrected where
OpenStreetMap's stands, Monza's old oval, São Paulo's lake or a pit lane showed the barrier nearer. The
photographs were only looked at: none is in the game or the repo. **Estimated**: Silverstone where clouds
hide it; the city streets (Monaco, Singapore, Las Vegas, Baku, Miami; not Jeddah, whose walls show on them), photographed on ordinary days: the
walls stand at the road's edge as in the race and only the corners' escape roads open up. A run-off
wider than 12 m ends in tyres, a narrower one in the circuit's own barrier: concrete in Baku, Las Vegas,
Singapore, Jeddah and Miami, guard rails elsewhere.

### Four on the photographs (2.4v)

Barcelona, São Paulo, Silverstone and Singapore (owner, 2026-12-28: "the tracks in the game must reproduce reality
faithfully: the surroundings, the kerbs, the width, the walls in the corners, the run-offs"), done again as
[Jeddah](#jeddah-as-the-real-one): the road's middle traced (`traced`, `data/<id>.trace.json`), widths, kerbs and
run-offs read every few metres off aerial photographs laid under the FIA's own circuit maps.

| Circuit     | Official length | In the game's data | Widths (mean)      | Scale  | Old line's error: mean, worst |
| ----------- | --------------- | ------------------ | ------------------ | ------ | ----------------------------- |
| Barcelona   | 4657 m          | 4640 m             | 11–13.7 m (12.1)   | 1.0148 | 0.3 m, 0.9 m                  |
| São Paulo   | 4309 m          | 4286 m             | 8.8–18.5 m (13.1)  | 1.0322 | 1.8 m, 6.3 m                  |
| Silverstone | 5891 m          | 5857 m             | 11.8–17.3 m (14.5) | 0.9336 | 1.3 m, 4.0 m                  |
| Singapore   | 4927 m          | 4909 m             | 8.8–16.9 m (12.5)  | 0.9806 | 2.6 m, 12.9 m                 |

(The middle of the road is up to 0.6% shorter than the official lengths.)

- **Sources**: the FIA's circuit maps for the 2026 season (São Paulo 4.309 km, Singapore 4.927 km; the lines are vectors in
  the PDFs), the FIA's media kit for São Paulo (width 10–18 m, 42 m between top and bottom: the game's has 43), the
  circuits' published widths as a check (Barcelona 12 m, Silverstone 15 m, motogp.com); photographs by ICGC
  (Barcelona), the city's GeoSampa 2020 (São Paulo) and Esri World Imagery (Silverstone June 2025, Singapore).
- **No `sharpCorners`**: every corner has its real shape. Our car, slower than the real one on the straights and
  grippier in slow corners, then takes some flat that the pole lifts for: Barcelona 1715 (14 of 36 ways) and 3755 m (34), São Paulo
  2115 (33) and 2445 m (31), Silverstone 1040 (9), 2016 (29), 2181 (28), 3141 (34, Copse), 4007 (28), 5057 (32) and
  5567 m (30), Singapore 555 (15), 950 (8), 2190 (21), 2639 (2), 2764 (2) and 4699 m (8; since 2.4w, its walls no longer
  catching a car that runs a little wide). A whole lap never lifting still ends off the road every time.
- **Run-offs with even edges** (`gradedRunoffs`, [track.md](track.md#real-run-offs)): these four only.
- **Kerbs and paint**: [themes.md](themes.md#four-circuits-real-paint).
- **Estimated**: Singapore's kerbs away from the permanent corners (its walls: [below](#singapores-walls-and-run-offs-24w)); the widths under flyovers and trees; the
  left wall of Silverstone's Wellington Straight, seen through cloud; the temporary grandstands of São Paulo and
  Singapore.

## Sources

| What                               | Source                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| Pole lap and sector times          | [OpenF1](https://openf1.org) `laps`, 2025 qualifying                         |
| Where the sectors start, lap speed | OpenF1 `location` (x/y in decimetres, ~3.7 Hz) and `car_data` (~4 Hz)        |
| Road shape (centreline)            | OpenStreetMap `type=circuit` relation (© OpenStreetMap contributors, ODbL)   |
| Widths                             | Published figures (below); where none exist, measured on OSM's asphalt areas |

Two findings shaped the method:

- **OpenF1 positions are map-matched**: every car is snapped onto one reference line (the lateral
  spread of ~1000 laps of qualifying and race at Monza is under 10 cm). So OpenF1 gives no width, and
  its line is a **racing line**: through chicanes it is 8–10 m off the road's centre, so a track
  built on it has chicanes far too smooth (Roggia taken at 200 km/h instead of 113).
- **OSM's centreline** is the road itself, traced from aerial imagery. Registered onto the OpenF1
  lap (the frames match: rotation 0) it differs by 2.1–2.4 m on average, up to 8–14 m in chicanes
  and hairpins: exactly the racing line cutting the corners.

So the **shape comes from OSM**, ordered and placed by the OpenF1 pole lap, and **times, sectors
and speed from OpenF1**.

## Pipeline

1. `fetch`: the pole lap of the qualifying (OpenF1) and the circuit's OSM relation, saved in
   `01_tools/openf1/data/<id>.openf1.json` / `<id>.osm.json` (committed, rebuilds work offline).
   Where OSM groups the circuit in no `type=circuit` relation (Jeddah), `osmWays` lists its own
   ways by id instead: the lap's (the F1 layout only, not the other series' variants) and the pit
   lane's; `fetch` and `scenery` read them as they would the relation's members. Where OSM's line is
   off the road's middle (Jeddah), `traced` takes the shape from `data/<id>.trace.json` instead: the middle of
   the road between its edges, traced on aerial photographs; OSM still places it and gives the scenery.
2. `profile` → `data/<id>.json`, real metres: the lap resampled every 5 m; the OSM ways registered
   onto it (iterative closest point) and each lap point moved onto the nearest OSM segment (within
   15 m); the lap's speed, its corners (speed minima) and the sector starts (where the car was at
   S1 and S1 + S2) carried over to the centreline's distances; and `osmFrame`, the rigid fit
   (rotation + shift) of the OSM centreline onto the lap, so any other OSM feature lands in the
   same frame (scenery).
3. `layout` → `01_packages/shared/src/track/layouts/<id>.ts` (generated: never edit by hand), plus
   a preview from above (`01_tools/openf1/preview/<id>.png`, git-ignored):
   - oriented like the owner's PNG (`lineDirection`), scaled by `scale`, start line at the origin;
     the real `(x, y north)` becomes the game's `(x, z = −y)`, so clockwise stays clockwise;
   - **widths**: the real width at each point (eased between the circuit's width marks), whatever the
     `scale`: the game's road is as wide as the real one (wider factors, up to 1.6, until 2.4p);
   - **game limits**, changing the real shape as little as possible: corners tighter than the
     half-width plus the run-off plus 2 m are opened a little (smoothing), then the compiled track
     is checked and only the corners whose wall really folds are opened further (a fold that lasts
     10 rounds widens the smoothing: in a hairpin it is reported on the other leg, Singapore's
     turn 13); distant sections
     closer than both half-widths plus both run-offs are pushed apart; **hairpins** (stations
     < 150 m apart along the lap facing opposite ways, e.g. Monaco's Grand Hotel) get their legs
     spread to 1.25 × both minimum radii instead of being smoothed (smoothing tightens a U-turn),
     so the turn between them can be round; pushes stop within 1 cm of their target;
   - **kerbs** (owner's rule): only normal kerbs (grip 0.85, a little slower), never the yellow
     high kerbs that kick the car; and wider than on imaginary tracks: `KERB_BAND` (edge − 0.9 m →
     edge + 1.5 m, 2.4 m instead of 1.6 m), written as the layout's `kerbBand`; a circuit may have its
     own (Jeddah's: its real kerbs, as wide and where they are,
     [track.md](track.md#real-kerbs));
   - control points every ~8–10 m (even spacing keeps the spline round), `sectorPoints` at the real
     sector starts.
4. `calibrate`: drives the Hard bot headless with the game's own simulation and corrects `scale` by
   the time ratio until the lap is within 0.2% of the pole; then prints every level's lap and
   sectors vs reality, wall hits and off-track moments (with where they happen, in real metres).
5. `scenery` (optional, per circuit): grandstands, pit lane and buildings, woods and old raceways
   from OSM (on a town circuit, `town: true`, also every building with its height, the sea, piers,
   pools, trees and the tunnel; `stands` places temporary grandstands by hand) → the client's
   generated `themes/<id>Layout.ts`. Rules in
   [themes.md](themes.md#real-circuits-scenery-from-openstreetmap).

## Adaptation to the game

`scale` is the only lever left with the car frozen: our car tops out at ~283 km/h (F1: ~350) but
corners much harder, so fast circuits shrink and slow ones grow. Widths and run-offs are not scaled:
they are the real metres.

| Circuit     | Real length | Scale  | Game length | Width (m) |
| ----------- | ----------- | ------ | ----------- | --------- |
| Monza       | 5766 m      | 0.8815 | 5.10 km     | 10–12     |
| Barcelona   | 4643 m      | 0.9229 | 4.32 km     | 12–13     |
| Monaco      | 3281 m      | 1.0695 | 3.54 km     | 8–12      |
| Mexico City | 4289 m      | 0.9482 | 4.13 km     | 10.8–15   |
| Singapore   | 4895 m      | 0.9588 | 4.72 km     | 10–15     |
| Las Vegas   | 6154 m      | 0.9257 | 5.72 km     | 10–15     |
| São Paulo   | 4288 m      | 0.9360 | 4.06 km     | 10.6–14.7 |
| Baku        | 5946 m      | 0.9801 | 5.84 km     | 7.6–15    |
| Jeddah      | 6164 m      | 0.9340 | 5.76 km     | 10.8–18.7 |
| Lusail      | 5408 m      | 0.8591 | 4.71 km     | 12–15     |
| Spa         | 6959 m      | 0.8869 | 6.21 km     | 10–15     |
| Silverstone | 5857 m      | 0.8690 | 5.16 km     | 12–16.5   |
| Miami       | 5394 m      | 0.9273 | 5.07 km     | 11–15     |

Real lengths are the OSM centreline's (Jeddah's the traced one's; official: Monza 5793 m, Barcelona 4657 m, Monaco 3337 m,
Mexico City 4304 m, Singapore 4927 m, Las Vegas 6201 m, São Paulo 4309 m, Baku 6003 m, Jeddah 6174 m, Lusail 5419 m, Spa-Francorchamps 7004 m, Silverstone 5891 m, Miami 5412 m).

### Widths (published, then per section)

Few per-section figures are published; each circuit has its published range, and per-section
values (`widths` in `01_tools/openf1/circuits.ts`, by real distance and corner name) are estimates
within that range unless marked with their own source there. In 2.4p they were checked between the white
lines on the aerial photographs, which moved some: what the photographs say wins over the notes below
(Barcelona's straights 13 m; São Paulo's start straight 13 m; Spa 10–12.5 m round the lap; Silverstone
12 m on the Wellington and Hangar straights to 16.5 m at Village; Miami 11 m on the back straight to 15 m).

- **Monza**: 10–12 m ([monzanet.it](https://www.monzanet.it/en/circuit/)). 12 m on the start
  straight, its braking zone and the Parabolica; 11 m in the Curva Grande, Serraglio and back
  straight; 10 m in the chicanes and the Lesmos.
- **Barcelona**: 12–14 m (motogp.com 12 m, gedlich-racing.com 12–14 m). 14 m on the main
  straight and its braking zone, 13 m through turns 1–2 and on the back straight, 12 m in every
  other corner (Renault, Repsol, Seat, 7–8, Campsa, La Caixa, Banc Sabadell, 13, New Holland).
- **Monaco**: 8–12 m (kymillman.com, with measured spots: start straight 12, Mirabeau Haute 9.45,
  Portier 8.87, Nouvelle Chicane 9.3 → 10.12). Estimates elsewhere: 9–10 m through the town, 8 m at
  La Rascasse (the published minimum), 12 m at the Piscine entry (turns 13–14: the fast left-right
  where the bots ran wide at 9–10 m).
- **Singapore**: nothing published, and no asphalt areas in OSM. Estimated from the lane counts OSM
  gives the public roads it runs on (`lanes` × 3.3 m, kept within 10–15 m): 15 m on the wide
  boulevards (Raffles Boulevard, Stamford Road, Raffles Avenue), 13.2 m on four-lane roads, 10 m by
  the Padang and over Anderson Bridge (the narrowest). By hand: 14 m on the purpose-built start
  straight, 13 m at turns 1–2, 11 m through the turn 13 hairpin and along the bay (wider, its walls
  folded).
- **Las Vegas**: nothing published, no asphalt areas in OSM: the same lane estimate. 10 m on Koval
  Lane, Westchester Drive and the west end of Sands Avenue (2–3 lanes), 13.2–15 m on the east of
  Sands Avenue, the Strip (Las Vegas Boulevard, 4–8 lanes a side) and Harmon Avenue; by hand: 15 m
  on the purpose-built pit straight, 13 m through turns 1–4, 12 m by the Sphere (turns 7–9).
- **São Paulo**: nothing published; measured on OSM's asphalt areas as Mexico City's: 15.7–16.3 m on
  the start straight, 13–14 m through the Senna S and Curva do Sol, 10.6–11.4 m along the Reta
  Oposta, 10.7–14.7 m in the infield (Descida do Lago to Junção), 13–15.7 m up the Subida dos
  Boxes. By hand: 12 m at the Reta Oposta's start (OSM's area cut short there, 5–9 m across) and
  11 m at the Ferradura.
- **Baku**: published only its narrowest point, 7.6 m at turn 8 by the castle walls
  (formula1.com). Estimated elsewhere from the city roads it runs on: 15 m on Neftchilar Avenue
  (the boulevard, start straight and the run to the line) and Azadliq Avenue, 12–13 m at turns 1–3
  and 16, 10–11 m through turns 4–7 and at the top of the old town, 8 m up the old town's climb
  (turns 9–10).
- **Jeddah**: measured since 2026-12-24 from edge to edge on aerial photographs, 123 marks round
  the lap ([below](#jeddah-as-the-real-one)). Until then nothing published, no asphalt areas in OSM and no
  public roads' lanes to count (a purpose-built street circuit), so estimated within 12–15 m: 12 m, the FIA's minimum for a new
  Grade 1 circuit (Appendix O), through the turn 1–2 chicane, the esses (turns 4–12), along the
  Corniche (turns 14–21, the turn 15–16 chicane included) and in turns 23–27; 13 m at the banked
  turn 13; 14 m braking for turns 1–2; 15 m on the start straight and in the fast esses of turns
  22–23 (where at 12 m the Hard and Medium bots put a wheel on the grass). Owner (2026-11-29):
  the chicanes and the last corner as narrow as the minimum, to make them tricky.
- **Lusail**: 12 m all round (motogp.com's circuit specs); the start straight estimated wider,
  15 m (the grid), 14 m braking for turn 1.
- **Spa-Francorchamps**: nothing published (searched: FIA, the circuit, F1 guides), no asphalt
  areas in OSM. Estimated as Jeddah's: 12 m (the FIA's minimum) in the tight corners (Les Combes,
  Malmedy, Speaker's Corner, Les Fagnes, Campus, Paul Frère) and on the Kemmel straight; 13 m at
  Eau Rouge and Raidillon, Bruxelles, Pouhon and Blanchimont; 14 m braking for La Source, Les
  Combes and the chicane; 15 m on the grid; La Source and the Bus Stop 11 m (owner's choice,
  2026-11-30: narrower, so that they can be tighter still).
- **Silverstone**: 15 m (motogp.com's circuit specs: MotoGP races the same Grand Prix layout; no
  asphalt areas in OSM); the grid on the Hamilton Straight estimated wider, 18 m.
- **Miami**: nothing published (searched: the F1, the designers, circuit guides; the 2023
  resurfacing widened it by up to 3 m, Tilke), no asphalt areas in OSM. Estimated as Jeddah's: 12 m
  (the FIA's minimum) at turns 1–3, round the marina (turns 7–8) and from turn 11 to 16 (the
  chicane under the overpass), 13 m on the run to turns 4–6, at turns 9–10, braking for turn 11 and
  at turn 17, 14 m on the straight to turn 11, the back straight and turns 18–19, 15 m on the grid.

### Monza (`layouts/monza.ts`, step 9b)

Shape from OSM relation 284565; target: the 2025 pole, 1:18.792 (car #1, OpenF1 session 9908).
The game's limits moved 59 stations (> 1 m), in the corners below.

**Rebuilt hard** (owner, 2026-12-24: "it must be far more complicated than now"). It was the easiest
circuit: roads × 1.6, 10 m of tarmac beside them, chicanes taken at 141 km/h and Lesmo and Ascari nearly
flat. Now nearly the real width (× 1.1: 11 m through the chicanes and Lesmo), the barriers 7 m away along
the straights, and nine apexes tightened to the pole's own speeds (`sharpCorners`). Scale 0.948 → 0.8995.
Hard bot, top speed before the corner → minimum (km/h):

| Corner                   | Game      | Real pole's minimum |
| ------------------------ | --------- | ------------------- |
| Variante del Rettifilo   | 289 → 87  | 73                  |
| Variante della Roggia    | 283 → 128 | 111                 |
| Lesmo 1                  | 272 → 177 | 209                 |
| Lesmo 2                  | 244 → 185 | 190                 |
| Variante Ascari          | 286 → 199 | 196                 |
| Curva Alboreto (turn 11) | 286 → 207 | 217                 |

**Run-offs**, before the real ones of 2.4p: tarmac escape roads straight on at the Rettifilo and the Roggia and all round
the Parabolica (tarmac since 2014), gravel behind a 3.5 m verge at the Curva Grande, Lesmo and
Ascari. Their sizes are estimated from photos. The barriers just behind the Roggia's inside kerbs are the
game's own: without them the chicane was cut flat out over the grass, at 240 km/h.

**Never braking, measured** (full throttle, steering at a point ahead; the best of 24 lookaheads and gains):

| Never braking       | Old Monza       | Now                                              |
| ------------------- | --------------- | ------------------------------------------------ |
| Grand Prix (damage) | 72.7 s (-5.8 s) | 102.0 s (+23.1 s); 23 of 24 never finish a lap   |
| Test, Time trial    | 72.6 s (-5.9 s) | 77.1 s (-1.8 s), into the walls at both chicanes |

(against the Hard bot; at most 200 s for two laps.) Without damage it still beats the bot, as at Barcelona
(3.2 s), Zandvoort (2.5 s) and Lusail (4.5 s): it is the frozen car, which scrubs speed by steering as well as
by braking ([Spa](#spa-francorchamps-layoutsspats-step-24i)). Tighter corners or more gravel did not change it.

| Lap (s)   | Lap   | S1    | S2    | S3    | Walls | Off |
| --------- | ----- | ----- | ----- | ----- | ----- | --- |
| Real pole | 78.79 | 26.26 | 26.48 | 26.05 |       |     |
| Hard      | 78.88 | 25.80 | 26.35 | 26.73 | 0     | 0   |
| Medium    | 80.38 | 26.33 | 26.82 | 27.23 | 0     | 0   |
| Easy      | 94.72 | 29.40 | 32.70 | 32.62 | 0     | 0   |

Every sector within 3% of the pole's (S3 was 5% slow, S1 5.5% fast). Tests
(`ai/bot.test.ts`): Hard within 1.5% of the pole, every sector within 7%.

### Barcelona (`layouts/barcelona.ts`, step 9c)

Shape from OSM relation 284540 (the current layout: no chicane before the last corner, as in the
owner's PNG); target: the 2025 pole, 1:11.546 (car #81, OpenF1 session 9967). The game's limits
moved no station: Barcelona's corners are all wider than our walls need.

| Lap (s)   | Lap   | S1    | S2    | S3    | Walls | Off |
| --------- | ----- | ----- | ----- | ----- | ----- | --- |
| Real pole | 71.55 | 21.26 | 28.58 | 21.71 |       |     |
| Hard      | 71.53 | 23.08 | 27.72 | 20.73 | 0     | 0   |
| Medium    | 72.77 | 23.53 | 28.20 | 21.03 | 0     | 0   |
| Easy      | 82.85 | 26.28 | 32.55 | 24.02 | 0     | 0   |

S1 is 8.5% slow: the ~1 km main straight at up to 328 km/h (our car: ~283) and the fast Renault
(T3); S2 (−3%) and S3 (−4.5%) win it back in the slower corners. Tests: Hard within 1.5% of the
pole, every sector within 10% (Monza's 7% would need a faster car on straights, and the car is
frozen).

### Baseline v3 recalibration (2026-10-23)

With `maxSpeed` 80 → 95 the Hard bot lapped ~8% under the poles, so both scales grew ~10%
(Monza 0.858 → 0.948, Barcelona 0.915 → 1.011). The owner asked that the tight corners stay hard:
radii grow 10% but corner speed only with its square root, while the straights end much faster, so
the braking gets bigger. Hard bot, top speed before the corner → minimum (km/h; Monza's before its rebuild of 2026-12-24):

| Corner               | v2 (old scale) | v3 (new scale) |
| -------------------- | -------------- | -------------- |
| Monza, Rettifilo     | 256 → 151      | 289 → 158      |
| Monza, Roggia        | 253 → 141      | 284 → 140      |
| Monza, Ascari        | 254 → 155      | 286 → 178      |
| Barcelona, turn 1    | 255 → 141      | 288 → 158      |
| Barcelona, Seat (T5) | 226 → 124      | 251 → 139      |
| Barcelona, La Caixa  | 248 → 121      | 278 → 132      |

### Monaco (`layouts/monaco.ts`, step 9d)

Shape from OSM relation 148194; target: the 2025 pole, 1:09.954 (car #4, OpenF1 session 9975).
With its real heights since 2.4b (Phase 3's "Monaco v2", the flat Monaco removed):
[elevation.md](elevation.md).
Oriented by the owner's PNG (`lineDirection` 80: up the start straight). The game's limits moved
30 stations (> 1 m), mostly the Grand Hotel hairpin's legs (spread so its walls don't fold).

| Lap (s)   | Lap   | S1    | S2    | S3    | Walls | Off |
| --------- | ----- | ----- | ----- | ----- | ----- | --- |
| Real pole | 69.95 | 18.22 | 33.25 | 18.48 |       |     |
| Hard      | 70.05 | 19.22 | 32.05 | 18.78 | 0     | 0   |
| Medium    | 71.05 | 19.53 | 32.48 | 19.03 | 0     | 0   |
| Easy      | 91.65 | 25.60 | 41.07 | 24.98 | 0     | 0   |

S1 is 5.5% slow (the start straight and the climb to Casino), S2 3.6% fast (the slow corners: our
car corners harder). Tests: Hard within 1.5% of the pole, every sector within 7%.

The tricky corners stay tricky (owner's request): Hard bot, top speed before → minimum (km/h):

| Corner              | Real F1 minimum | Hard bot  |
| ------------------- | --------------- | --------- |
| Sainte Dévote       | 121             | → 125     |
| Mirabeau Haute      | 84              | 233 → 106 |
| Grand Hotel hairpin | 47              | 233 → 72  |
| Portier             | 88              | 165 → 100 |
| Nouvelle Chicane    | 69              | 273 → 109 |
| La Rascasse         | 65              | 225 → 90  |

### Mexico City (`layouts/mexico.ts`, step 2.4a)

Autódromo Hermanos Rodríguez. Shape from OSM relation 16251935 ("Mexican Grand Prix"; not
10715575, the Formula E layout); target: the 2025 pole, 1:15.586 (car #4, OpenF1 session 9873).
Oriented by the owner's `Mexico carbon.png` (`lineDirection` 20: up-right along the main straight),
clockwise. Real widths × 1.4 (owner's choice). Run-off 4 m: with Monza's 10 m the walls fold in
the tight corners (real radii 14–20 m: turns 4–6 and the stadium), and the sharp corners (below)
are as tight as it lets them be. The game's limits moved 32 stations (> 1 m), around the sharp
corners.

**Sharp corners** (owner's request after the first test, "you must brake for the 90° corners"):
our car turns far tighter than an F1 (up to 2.7 rad/s; the slide scrubs speed by itself), so a
real 90° corner with a round 17–24 m apex could be taken lifting, on a wide line. Turns 1, 4, 5, 6,
12, 13 and 16 are rebuilt (`sharpCorners` in `circuits.ts`, `sharpen` in `generate.ts`) as their
two legs, straight on from `span` m either side of the apex, joined by the tightest arc the walls
allow (half-width + run-off + 3 m). The shape stays the real one; only the apexes are sharper.
Hard bot, top speed before → minimum (km/h):

| Corner      | Real F1 minimum | Before (round) | Sharp     |
| ----------- | --------------- | -------------- | --------- |
| Turn 1      | 108             | 289 → 129      | 289 → 85  |
| Turn 4      | 90              | 276 → 98       | 274 → 83  |
| Turn 5      | 74              | 276 → 97       | 274 → 84  |
| Turn 6      | 86              | 170 → 106      | 173 → 76  |
| Turn 12     | 137             | 276 → 111      | 273 → 104 |
| Turn 13     | 68              | 194 → 93       | 190 → 82  |
| Turns 16–17 | 105             | 181 → 98       | 176 → 86  |

Slower corners need a shorter track for the pole time: the scale went from 1.0325 to 0.9858.

**Widths, measured**: no figure is published (searched: FIA, organisers, circuit guides). OSM traces
the asphalt as `area:highway=raceway` polygons from aerial imagery. Across the centreline at every
station, the width between their edges, as the median of each ~100 m. Spots where the asphalt
widens into run-off at a corner are left out. Result: 14.7–15 m on the main straight, 11–12.6 m
from turn 1 to the stadium, 10.8 m on the straight to turn 4 (the narrowest), 14.6 m out of the
Peraltada (`widths` in `circuits.ts`, each marked with that source).

| Lap (s)   | Lap   | S1    | S2    | S3    | Walls | Off |
| --------- | ----- | ----- | ----- | ----- | ----- | --- |
| Real pole | 75.59 | 26.92 | 29.11 | 19.56 |       |     |
| Hard      | 75.48 | 28.90 | 27.77 | 18.82 | 0     | 0   |
| Medium    | 76.62 | 29.42 | 28.18 | 19.02 | 0     | 0   |
| Easy      | 91.23 | 33.58 | 34.27 | 23.38 | 0     | 0   |

S1 is 7.4% slow: the 1.2 km main straight at up to 360 km/h in reality (thin air at 2240 m; our
car: ~283). S2 (−4.6%) and S3 (−3.8%) win it back in the corners. Tests: Hard within 1.5% of the pole,
every sector within 10% (as Barcelona).

### Singapore (`layouts/singapore.ts`, step 2.4c)

Marina Bay Street Circuit, the 2023 layout (a straight where turns 16–19 were, as in the owner's
`Singapore carbon.png`). Shape from OSM relation 421263; target: the 2025 pole, 1:29.158 (car #63,
OpenF1 session 9892). Anticlockwise; `lineDirection` 95 (up the start straight). Run-off 3 m (a
street circuit, guard rails). OSM gives its pit lane the role `pitlane` (the tool read only
`pit_lane`, so it was taken for the track: both are accepted now). The pit lane peels off
the track's edge ([pitlane.md](pitlane.md#entry-and-exit)), limit 60 km/h as in reality. The game's limits moved 24 stations (> 1 m), mostly the turn 13 hairpin (real
radius ~13 m).

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 89.16  | 26.48 | 37.33 | 25.35 |       |     |
| Hard      | 89.20  | 26.38 | 36.73 | 26.08 | 0     | 0   |
| Medium    | 90.53  | 26.83 | 37.23 | 26.47 | 0     | 0   |
| Easy      | 110.83 | 32.85 | 46.18 | 31.80 | 0     | 0   |

Every sector within 3% of the real one. The scale is not monotonic near the pole (the game's
limits move a few stations as it changes): 1.048 measured 89.20 s, 1.049 89.57 s.

#### Singapore's walls and run-offs (2.4w)

Owner, 2026-12-28: "analyse Singapore again, put the walls only where they are, colour the run-offs". The walls hugged the
road where the real run-offs open; `RUNOFFS.singapore` is measured again, from the road's own edge:

- **From the organisers' drawings** in the FIA race director's notes for the 2026 Grand Prix, laid over the lap (to about
  0.5 m, 2 m at turn 1): turns 1–2 (the wall goes straight on along the start straight, 32 m from the road), turns 12–13
  (the road open beyond the hairpin, 22 m), turns 18–19 (22.5 m, closing over 100 m) and the start straight (4.2 m).
- **From aerial photographs of ordinary days**: the asphalt that goes on past turns 5 (25 m), 7 (19 m, then the lanes beside the
  road for 100 m), 8, 9, 10, 11, 14 and 16, at the corners where the FIA's map of refuges and openings has them.
  **Estimated**: how far down those side streets the race's wall stands. Turns 8 and 14 share a junction: each has 11.5 m
  of it, wall against wall.
- **Elsewhere** the wall stands a step (0.8 m) behind the white line, as before.
- The Hard bot's lap is unchanged (89.22 s), no walls hit; the paint: [themes.md](themes.md#four-circuits-real-paint).

### Las Vegas (`layouts/lasVegas.ts`, step 2.4d)

Las Vegas Strip Circuit. Shape from OSM relation 16696508; target: the **2024** pole, 1:32.312
(car #63, OpenF1 session 9640): the 2025 qualifying was wet (Norris 1:47.934, far from the dry
pace; owner's choice; `year: 2024` in `circuits.ts`). Anticlockwise; `lineDirection` 140 (the
start line on the pit straight's last stretch, up-left into the turn 1 hairpin, as in the owner's
`Las Vegas carbon.png`). Real widths × 1.4 (owner: the new default). Run-off 3 m (a street
circuit). The pit lane (on the left, 564 m) peels off the track's edge
([pitlane.md](pitlane.md#entry-and-exit)). The game's limits moved 8
stations.

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 92.31  | 25.74 | 30.92 | 35.66 |       |     |
| Hard      | 92.27  | 25.42 | 29.72 | 37.13 | 0     | 0   |
| Medium    | 93.83  | 25.82 | 30.08 | 37.93 | 0     | 0   |
| Easy      | 112.23 | 31.38 | 38.65 | 42.20 | 0     | 0   |

S3 is 4% slow: it is mostly the Strip, ~1.9 km flat out (our car tops out at ~283 km/h, an F1 at
~340 there); S1 and S2 win it back in the corners.

### São Paulo (`layouts/saoPaulo.ts`, step 2.4e)

Autódromo José Carlos Pace (Interlagos), **with its real heights** (the second elevated circuit
after Monaco: [elevation.md](elevation.md#são-paulo-24e)). Shape from OSM relation 6781071;
target: the 2025 pole, 1:09.511 (car #4, OpenF1 session 9865). Anticlockwise; `lineDirection` 210. Real widths × 1.4. Run-off 10 m (a permanent circuit). The pit lane (on the left, 1350 m)
runs on round the inside of the Senna S and Curva do Sol; its tight bend there folded the walls,
so it joins at the track's edge and is smoothed 16 times (`pitLaneSmoothing`). Its heights are
gentle (`pitLaneMaxGrade`, 5%), and its boxes sit 20 m apart by the start line, inside a 240 m
limiter (`pitBoxesAtLine`) ([pitlane.md](pitlane.md#results)). No station moved for the game's
limits.

| Lap (s)   | Lap   | S1    | S2    | S3    | Walls | Off |
| --------- | ----- | ----- | ----- | ----- | ----- | --- |
| Real pole | 69.51 | 18.04 | 35.53 | 15.94 |       |     |
| Hard      | 69.50 | 18.73 | 32.92 | 17.85 | 0     | 0   |
| Medium    | 70.72 | 19.07 | 33.52 | 18.13 | 0     | 0   |
| Easy      | 81.25 | 21.98 | 39.32 | 19.95 | 0     | 0   |

S3 is 12% slow: it is the long full-throttle climb from Junção to the line (our car slower on
straights, and uphill: the slope force); S2's corners win it back (7% fast). The test's sector
tolerance is 13% for this circuit.

### Baku (`layouts/baku.ts`, step 2.4f)

Shape from OSM relation 11266687; target: the **2024** pole, 1:41.365 (car #16, OpenF1 session
9594): OpenF1 has no laps of the 2025 qualifying (session 9900). Anticlockwise; `lineDirection` 17. Real widths × 1.2 (a narrow street circuit, as Monaco and Singapore). Run-off 3 m (a street
circuit). With its real heights (SRTM 30 m), above the Caspian, 29 m under the oceans
(`seaLevel`: [elevation.md](elevation.md#baku-24f)). The pit lane (on the left of Neftchilar
Avenue, 695 m, 60 km/h) is drawn in OSM 5–10 m from the track's middle, on the asphalt: taken as
10 m further out (`pitLaneOutset`), behind its wall, and joined at the edge; it exits inside turn 1,
as the real one. Owner's choice (2026-11-25): its nine 90° corners made sharp (turns 1–4, 6, 8,
11, 12 and 16: `sharpCorners`), so that you must brake for them (the Hard bot ~70 km/h in each,
from 320–350 km/h); the last corner before the long run to the line has an escape area on its
outside, as the real one: the run-off 18 m wider, paved, over 150 m round turn 16
(a real one since 2.4p: [real run-offs](#real-run-offs)). Scale
0.9517 with them (1.000 without).

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 101.37 | 35.70 | 40.81 | 24.85 |       |     |
| Hard      | 101.10 | 35.98 | 37.87 | 27.25 | 0     | 0   |
| Medium    | 102.62 | 36.43 | 38.38 | 27.80 | 0     | 0   |
| Easy      | 121.92 | 42.55 | 47.50 | 31.87 | 0     | 0   |

S3 is 12% slow: the 2.2 km flat-out run along the boulevard to the line (our car tops out at ~283
km/h, an F1 at ~350); the old town's corners in S1 and S2 win it back. The test's sector tolerance
is 13% for this circuit, as São Paulo's.

### Jeddah (`layouts/jeddah.ts`, step 2.4g)

Shape from OSM's own ways (no `type=circuit` relation maps the circuit: `osmWays`, the F1 layout's
nine ways, not the Formula E and WTCR variants nor the karting track); target: the 2025 pole,
1:27.294 (car #1, OpenF1 session 10018). Anticlockwise, flat (the Corniche, at the sea's level; the
banking of turn 13 is not modelled); `lineDirection` 215 (the owner's image: the start straight
runs down-left, away from the loop of turns 27–1). Real widths × 1.2 (owner's choice, as Baku and
Singapore). Run-off 3 m (a street circuit). The pit lane on the left of the start straight (811
m, 80 km/h), taken 3 m further out than OSM draws it (`pitLaneOutset`: where OSM's line steps
towards the track it came within the lane's wall) and joined at the edge; it rejoins inside turns
1–2. The garages
only along the start straight (`pitGarages`: round the lane's exit they stood against turn 1).
**Corners you must brake for** (owner, 2026-11-29: "I can do the whole lap without braking"):
OSM's smooth line let every corner be taken flat out. Rebuilt with `sharpCorners`: the turn 1–2
chicane and the last corner (turn 27) as tight as the walls allow, turn 4 a little (`radius` 30 m:
a new option of `sharpCorners`, the arc wider than the tightest), the turn 15–16 chicane in
between (radius 22 m); turn 1's apex 13 m before OSM's, so that the pit lane's exit stays clear of
its wall. The Hard bot now brakes to ~79 km/h at turns 1–2 (real 88), ~194 at turn 4 (184), ~132
at turns 15–16 (198) and ~69 at turn 27 (107). A driver who never brakes now hits the wall head on
at turns 1–2 (~48 m/s into it) and 27 (~60 m/s) and hard at turns 15–16 (~20 m/s): in the Grand
Prix that wrecks the car (damage from 8 m/s). In Test and Time trial the walls stay the game's
forgiving ones (they take away only the speed into them): such a lap is no slower
([collisions.md](collisions.md)). The game's limits moved 62 stations, round the new corners.
Scenery (g.2): the Corniche's palms in rows both sides of the
lap (`palmRows`, OSM maps no trees there); the Jeddah Tower and King Fahd's Fountain fetched by
their OSM id (`osmWay`, `osmNode`), drawn on the horizon ([themes.md](themes.md#jeddah-theme-themesjeddahts-step-24g)).

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 87.29  | 31.51 | 27.76 | 28.03 |       |     |
| Hard      | 87.38  | 31.37 | 28.23 | 27.78 | 0     | 0   |
| Medium    | 88.98  | 31.92 | 28.77 | 28.30 | 0     | 0   |
| Easy      | 104.77 | 39.30 | 33.42 | 32.05 | 0     | 0   |

Every sector within 2% of the pole's since the corners must be braked for (before: S1 4.6% slow,
the start straight at over 300 km/h in reality, won back in the Corniche's kinks taken flat out).

<a id="jeddah-as-the-real-one"></a>

**As the real one** (owner, 2026-12-24: "the chicanes and the last corner aren't as precise as in
reality"). All the above is how it was; today:

- **The shape traced on aerial photographs** (`traced`, `data/jeddah.trace.json`): both sides of the road
  followed all round the lap, their middle every 5 m. OSM's line was 1.2 m off the asphalt's middle on average,
  up to 2 m at turns 1–2, 4–5 and 15–16, 3.5 m at turn 27 and 4.4 m at 22–23, and the sharpened corners
  (`sharpCorners`, now gone here) bent it further: turn 27 was two elbows with a straight between. The
  straights are smoothed (the barriers step round a footbridge's pillars), the corners are as read.
- **The walls are the edge of the track** (owner, 2026-12-24: "widen the track a little as in reality, so that
  the walls mark it out"): the photographs show them 0–0.5 m past the white line, or right behind the kerb
  where there is one. So the road reaches them (`WALL`, 0.3 m, in `runoffs.ts`: 79% of both sides). Where a
  run-off opens the road ends about where the kerb does.
- **As wide as it looks** (owner, 2026-12-24: "Jeddah isn't that narrow, in the fast corners it is much
  wider"): two things made it look narrow. The game's rule put kerbs on both sides of every corner, 1.4 m
  into the road each, so where there were kerbs only 9.9 m of asphalt showed, against 11.5 m in reality; and the
  traced line had been smoothed too much, moving the edges by 0.35 m on average (0.9 m at worst). Now the kerbs
  are **the real ones** (`kerbStretches`, 34 of them read off the photographs, mostly on one side, 1.1 m wide), and
  the edges fall within 0.1 m of those read. The asphalt seen: 11.4 m on the photographs, 11.5 m in the game.
- **Widths** at 123 places: 12.5 m on average, from 10.8 m to 18.7 m (turn 27's way in), 14.2 m on the grid. **From
  wall to wall the fast corners (turns 4–12) are ~12 m in reality too**: what makes them look wide is the
  painted asphalt beside them. The scale of the photographs (25 January 2026, 0.31 m a pixel, after the changes of
  2022 and 2023) checked against a published figure: turn 27's way out reads 11.9 m, the FIA widened it to 12 m.
- **The painted run-offs**: 25 murals in their own colours, out to the wall
  ([themes.md](themes.md#jeddah-theme-themesjeddahts-step-24g)).
- **Turn 27 is one round curve**, wide on the way in, 11.5 m on the way out.
- **Walls and run-offs read again** at closer steps (every 5–10 m in the corners): the escape roads at turns 1,
  4, 6, 10, 13, 15, 16, 22 and 27, the island inside turn 2, the painted bays along the Corniche and before turn
  20, the side road before turn 27. **Not as the real ones**: the wall inside turns 1 and 2 stands up to 11 m
  nearer than there, since a wall that follows the road can't go so deep into so tight a bend.
- **Scale 0.8664 → 0.934**: the Hard bot laps in the pole's own time (87.30 s against 87.29), every level clean.

| Corner    | Hard bot (km/h) | Real pole | Flat out, of 36 ways |
| --------- | --------------- | --------- | -------------------- |
| Turns 1–2 | 87              | 89        | 0                    |
| Turn 4    | 140             | 184       | 2                    |
| Turn 8    | 224             | 241       | 17                   |
| Turn 13   | 200             | 159       | 16                   |
| Turn 15   | 230             | 198       | 6                    |
| Turn 22   | 191             | 195       | 2                    |
| Turn 27   | 146             | 107       | 0                    |

The price of the real shape: our car grips more than a real one, so at the real radius the fast corners (8 and
13 above all) can be taken flat on a good line. A whole lap can't: the car leaves the road every time. Making
turn 13 need the brake would take a road 7 m off the real one.

### Lusail (`layouts/lusail.ts`, step 2.4h)

Shape from OSM's own ways (`osmWays`: its relation, 21297662, holds the pit lane and MotoGP's long
lap penalty loop as track ways without roles; the F1 lap's two ways, the F1 pit entry and the pit
lane); target: the 2025 pole, 1:19.387 (car #81, OpenF1 session 9846). Clockwise, flat (4 m of
height difference: not modelled); `lineDirection` 180 (the owner's image). Real widths × 1.4 (the
default, owner's choice). **An open circuit** (owner, 2026-11-29: "in Qatar there are no walls, the
track is open"): run-off 20 m (Monza and Barcelona 10, street circuits 3), the barrier far out
([themes.md](themes.md#lusail-theme-themeslusailts-step-24h)).

**Corners at the real speeds** (owner, 2026-11-29, with the 2026 qualifying's telemetry: "we must
take the corners at the same speed; now I lap with the throttle always down, never braking"): the
OSM line let a driver who never brakes lap faster than the braking Hard bot (79.27 s vs 79.55 s).
Our car corners far harder than an F1, so each slow corner is rebuilt tighter than the real one
(`sharpCorners` with a `radius`: the Hard bot ~4.6 km/h per metre of it), the longest (turns 1, 6, 7) as two arcs so that their legs stay within the real corner; and so that the 20 m run-off doesn't
forbid such radii, its run-off narrows on each corner's inside (since 2.4p on every circuit:
[track.md](track.md#real-run-offs)).
The Hard bot's minimum speeds vs the pole's: turn 1 180 (175), 2 184 (189), 4 212 (222), 6 94 (99),
7 151–161 (154), 10 157 (159), 16 169 (174) km/h. A driver who never brakes now laps in 89.0 s
(+9.7 s): into the gravel at turns 1, 10 and 16, stopped at turn 6. Scale 0.9155. The pit lane on
the right (1028 m, 80 km/h), joined at the edge, 5 m further out than OSM draws it, smoothed 24
times (its entry rounds turn 16's inside), the boxes by the line and the limiter round them
(`pitBoxesAtLine`: its ends cross the far wall's line). Scenery: OSM's main grandstand, four by hand
at turns 1, 6, 10 and 16, the complex's buildings within 400 m (`surroundings`).

| Lap (s)   | Lap   | S1    | S2    | S3    | Walls | Off |
| --------- | ----- | ----- | ----- | ----- | ----- | --- |
| Real pole | 79.39 | 29.21 | 26.92 | 23.26 |       |     |
| Hard      | 79.35 | 28.85 | 26.28 | 24.22 | 0     | 0   |
| Medium    | 80.90 | 29.42 | 26.77 | 24.72 | 0     | 0   |
| Easy      | 96.43 | 34.73 | 32.93 | 28.77 | 0     | 0   |

Every sector within 5% of the pole's (before the corners were tightened: S2 7% fast, S3 7% slow).

### Spa-Francorchamps (`layouts/spa.ts`, step 2.4i)

Owner (2026-11-30): "as realistic as possible", with its real heights, a very realistic landscape
round it and coloured kerbs (two photos: the satellite view, the red and yellow run-offs of Eau
Rouge). Shape from OSM relation 284560; target: the 2025 pole, 1:40.562 (car #4, OpenF1 session
9935). Clockwise; `lineDirection` 225 (the owner's `spa carbon.tiff`: the start straight runs
down-left into La Source). **With its real heights** (EU-DEM 25 m: 102.3 m of height difference,
[elevation.md](elevation.md#spa-francorchamps-24i)). Real widths × 1.2 (owner, 2026-11-30: "narrow the
track", the real car-to-road ratio as Monaco, Baku and Jeddah; × 1.4 at first). Run-off 10 m
(a permanent circuit), narrowing on the inside of the tight corners (as
Lusail's), so that La Source and the Bus Stop can be as tight as the real ones are slow.

**Slow corners slow** (owner, 2026-11-30, after the first test: "I must brake very hard at turn 1,
at the chicane after…; now I can lap with the throttle always down"): OSM's round line let the Hard
bot take La Source at 133 km/h (real 84), the Bus Stop at 125 (76), Bruxelles at 181 (127), Les
Fagnes at 231 (192), Les Combes at 200 (174) and Campus at 197 (170). Rebuilt with `sharpCorners`,
each with its own radius: La Source and the Bus Stop as tight as the walls allow (and narrower, 11
m), the others at the real speed × 0.85 (our car tops out at ~283 km/h, an F1 at ~335 there: the
same braking from the straights, relatively): Les Combes's two corners 23 m, Bruxelles as two arcs
of 18 m, Les Fagnes 28 m, Campus 25 m. Hard bot, minimum speed (km/h), first build → now: La
Source 95 → 91, Les Combes 179 → 132, Bruxelles 132 → 93, Les Fagnes 199 → 158, Campus 169 → 136,
the Bus Stop 81 → 82. Then (owner, the same day: "don't change the car: narrow the track and make
the corners more acute") the road × 1.2, so the walls allow tighter arcs still: La Source, Bruxelles
and the Bus Stop as tight as they allow, Les Combes and Campus 16 m, Les Fagnes 19 m. Hard bot now:
La Source 90, Les Combes 87, Malmedy 100, Bruxelles 78, Les Fagnes 114, Campus 91, the Bus Stop
79 km/h. Eau Rouge and Raidillon, Pouhon and Blanchimont stay flat out, as in reality. The game's
limits moved 95 stations, round the new corners. The pit straight's run-off is paved from the
lane's entry to its exit (owner: no grass between the track and the pit lane; a paved
run-off).

**Never braking, measured**: a scripted driver who never brakes (full throttle, steering at the
centreline ahead, the best of 18 lookaheads and gains: a human's way, unlike the bot's line, on
which it stalls against La Source's wall) laps in 103.4 s, only **+2.8 s** on the braking Hard
bot. No layout changes that: with every slow corner as tight as the walls allow (Les Combes,
Fagnes and Campus at ~80 km/h) it is still +2–3 s, with a closer wall it gets faster (it rides the
wall round the corner), with wider gravel +3–6 s. The cause is the car (shared, the frozen baseline
v3): turning, it pitches sideways and its lateral speed fades at `lateralGrip` 6/s whatever the
speed, a deceleration of ~24 m/s² at 280 km/h, nearly the brakes' 30: steering scrubs speed as well
as braking does, on every circuit. A trial (not kept) capping the tyres' lateral force at 45 m/s²
(4.6 g) made the never-braking lap +7.9 s and La Source 71 km/h by itself, but the bots then
touched the walls (to be re-tuned) and every circuit would change: the owner's call.

The pit lane (on the right, between the start straight and the run down to Eau Rouge, 638 m):
the real one rounds La Source's inside, a U-turn tighter than its own width in the game's tighter
hairpin (its walls folded). So it is cut where it reaches La Source's braking zone
(`pitLaneEnd: 290`, a new opt-in option of the tool: [pitlane.md](pitlane.md)) and rejoins the
track's edge there, on the inside; the boxes by the
line and the limiter round them (`pitBoxesAtLine`: its last point would otherwise be its
limiter's end). Scenery: OSM's grandstands (the F1's main one, Raidillon's, …; not its "Tribune
RX", a 180 m deep outline of the rallycross's spectator bank: `notStands`), the pit buildings, 74
woods.

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 100.56 | 30.00 | 42.58 | 27.98 |       |     |
| Hard      | 100.60 | 28.63 | 45.42 | 26.55 | 0     | 0   |
| Medium    | 102.35 | 29.23 | 46.15 | 26.97 | 0     | 0   |
| Easy      | 120.10 | 32.87 | 56.70 | 30.53 | 0     | 0   |

S2, the twisty middle with its sharper corners, is 6.7% slow, won back on the straights of S1 and
S3; the test's sector tolerance is 10% for this circuit.

### Silverstone (`layouts/silverstone.ts`, step 2.4j)

Owner (2026-12-01): "as realistic as possible", with the `silverstone carbon.svg` and four photos
(the 2023 start, the Wing, the satellite view, Vale and Club). Shape from OSM relation 51160
("Silverstone Grand Prix"); target: the 2025 pole, 1:24.892 (car #1, OpenF1 session 9943). Clockwise,
flat (11 m of height difference on the old airfield: not modelled); `lineDirection` 140 (the SVG:
the Hamilton Straight runs up-left into Abbey).

**An open circuit you must brake for** (owner, the same day, after the first test: "the track is
too wide and lets me lap it flat out; I must brake hard where reality brakes hard; take away the
walls where there are none"). Measured with a scripted driver who never brakes (full throttle; the
best of the bot's line and 18 pursuits of the centreline): on the first build (× 1.2, run-off 10 m)
it lapped **1.6 s faster** than the braking Hard bot, riding the walls round the corners. Now:

- **The real widths** (× 1): 15 m, 18 m on the grid.
- **No walls by the track**: run-off 20 m (Lusail's), narrowing on the inside of the tight corners
  as well, the gravel traps outside the slow ones (radius under 45 m: every
  `sharpCorner` here); the barrier a low tyre wall far out. The Hamilton Straight's run-off is paved
  up to the pit wall (as Spa's pit straight; the owner's photo).
- **The slow corners at the real speeds**, rebuilt with `sharpCorners`: Village 20 m, the Loop 15 m,
  Brooklands 30 m, Luffield as two arcs of 21 m, Vale 17 m, Club 23 m. Hard bot, top speed before →
  minimum (km/h), the pole's minimum in brackets: Village 261 → 107 (110), the Loop 84 (89),
  Brooklands 279 → 166 (180), Luffield 117 (116), Stowe 285 → 232 (239), Vale 266 → 92 (106), Club
  109 (125); Abbey, Copse and Maggotts–Becketts stay fast (230, 241, 212: our car tops out at ~283
  km/h). The game's limits moved 84 stations, round the new corners.

The driver who never brakes now laps in 90.9 s, **+5.9 s** on the Hard bot, 7.5 s of the lap on
the grass or in the gravel (each slow corner run wide); Lusail's +9.7 s. Scale 0.8996.

**The pit lane** (on the right, 995 m): the real one goes straight on at Vale and cuts across the
inside of Club, then runs along the Hamilton Straight past the Wing and rejoins after Abbey. Each
lane point was searched only 60 m along the lap round the previous one's place, so across Club it
stayed at Vale (the lane drawn folded back on itself): `pitLaneFollow: 400`, a new opt-in option
([pitlane.md](pitlane.md)). Joined at the edge, the boxes by the line. The Wing (OSM's "Silverstone
Wing") was left out of the pit buildings, which had to stand beyond the lane's widest point (84 m
out, across Club): `pitBuildingsByLane`, a new opt-in option of `scenery`, measures the lane beside
each building only. The scenery's lane is checked clear of the walls every 4 m where it cuts across
a loop (one OSM segment there is 130 m long; the other circuits keep their quarter-point checks).

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 84.89  | 27.49 | 33.97 | 23.43 |       |     |
| Hard      | 85.00  | 27.80 | 34.65 | 22.55 | 0     | 0   |
| Medium    | 86.57  | 28.30 | 35.28 | 22.98 | 0     | 0   |
| Easy      | 104.20 | 34.02 | 42.63 | 27.55 | 0     | 0   |

Every sector within 4% of the pole's; the test's sector tolerance is 7% for this circuit.

### Miami (`layouts/miami.ts`, step 2.4k)

Owner (2026-12-02): "as realistic as possible", "you must brake hard where reality brakes hard",
with the `miami carbon.svg` and three photos (the aerial views of the marina and the stadium, the
canal's straight). Miami International Autodrome, round the Hard Rock Stadium. Shape from OSM's own
ways (`osmWays`: OSM has no `type=circuit` relation; the F1 lap's seven ways, not the club layout's
three short connections, and the pit lane); target: the 2025 pole, 1:26.204 (car #1, OpenF1 session
10029). Anticlockwise, flat (3.5 m of height difference: not modelled); `lineDirection` 151 (the
SVG: the start straight runs up-left into turn 1). Real widths × 1.2.

**Hard braking where reality brakes hard**: OSM's round line let the Hard bot take turn 1 at 117
km/h (real 101), turns 7–8 at 186 (139), turn 12 at 162 (102) and turn 17 at 84 (71), and a driver
who never brakes lapped only 1.3 s slower than the braking bot. Rebuilt with `sharpCorners`: turn 1
(17 m), turns 7 and 8 as two arcs (30 and 25 m), turn 11 (16 m), turn 12 (18 m), turns 16 and 17
as tight as the walls allow; the run-off 6 m (a street circuit's 3 m let a car that doesn't brake
slide along the walls), narrowing on the corners' inside, gravel outside the
slow ones. Hard bot, top speed before → minimum (km/h), the pole's in brackets: turn 1 276 → 95
(101), turns 4–6 229–251 (242–253, flat out as in reality), turns 7–8 235 → 148 (139), turn 11 287
→ 91 (94), turn 12 99 (102), turns 14–15 102 (94), turn 16 81 (76), turn 17 288 → 86 (71: our
car's tightest corner at this width). A driver who never brakes now laps in 90.2 s, **+4.0 s** on
the Hard bot, 7–13 s of the lap in the gravel or on the grass.

**The run-off's width** is a compromise: turn 19 runs ~20 m from the back straight (a single wall
between them in reality), so every metre of run-off pushes them apart (the game's separation). At 6
m they are pushed ~9 m (the back straight bends a little there), at 10 m 17 m and the top section
wobbled; at 5 m a driver who never brakes was as fast as the braking bot. The game's limits moved
119 stations, round the new corners and there. Scale 0.9698.

**The chicane's crest** (k.2, owner 2026-12-02: "the small rise at the chicane, over the bridge as
in reality"): turns 14–15 climb 3.35 m (11 ft) on a bridge over the access ramp, from the pole lap's
heights (`crest`): [elevation.md](elevation.md#miamis-chicane-24k). The lap time is unchanged.

**The pit lane** (on the right, 683 m): from after turn 18 along the start straight to the inside
of turn 2, joined at the edge, smoothed 16 times (`pitLaneSmoothing`: with 4 the Hard bot grazed
its wall leaving it at turn 2), the boxes by the line and the limiter round them
(`pitBoxesAtLine`: otherwise it ran to the lane's very end). Scenery: the Hard Rock Stadium
(`stadiums`, drawn with its own model), the campus's 535 buildings within 350 m (`surroundings`),
the Snake Creek canal and the lakes, five grandstands placed by hand (the main one opposite the
pits, turn 1, the marina's, turn 11, turn 17: OSM maps none).

| Lap (s)   | Lap    | S1    | S2    | S3    | Walls | Off |
| --------- | ------ | ----- | ----- | ----- | ----- | --- |
| Real pole | 86.20  | 28.25 | 33.08 | 24.88 |       |     |
| Hard      | 86.18  | 29.03 | 31.63 | 25.52 | 0     | 0   |
| Medium    | 87.60  | 29.48 | 32.12 | 26.00 | 0     | 0   |
| Easy      | 103.73 | 35.70 | 38.70 | 29.33 | 0     | 0   |

Every sector within 5% of the pole's; the test's sector tolerance is 7% for this circuit.

### The 2026 season's other twelve (step 2.4l)

Melbourne, Shanghai, Suzuka, Sakhir, Sepang, Montréal, Spielberg, Hungaroring, Zandvoort, Madrid,
Austin and Yas Marina: data, widths, difficulty, real run-offs, lap times, pit lanes and looks in
[circuits2026.md](circuits2026.md).

### Piacenza, a circuit of our own (`layouts/piacenza.ts`, step 2.4r)

No OpenF1 lap and no pole: traced on the town's real streets, scale 1, 8001 m ([piacenza.md](piacenza.md)).

### Città Studi, a circuit of our own (`layouts/cittaStudi.ts`, step 2.4x)

As Piacenza: Milan's real streets through the Politecnico, a tunnel under one of them, scale 1, 3122 m
([cittaStudi.md](cittaStudi.md)).

## Adding a circuit

One circuit per step (Phase 2.4, [roadmap.md](roadmap.md)). Every circuit is offered in every mode:

1. The owner's PNG in `03_F1Circuits/` (shape and orientation).
2. An entry in `CIRCUITS` (`01_tools/openf1/circuits.ts`; the last twelve in `circuits2026.ts`): OpenF1 qualifying session
   (`sessions?year=2025&country_name=…`; another year: `year`), the OSM `type=circuit` relation of the GP layout (none: its ways, `osmWays`), widths
   (published, else measured on photographs or OSM's asphalt), the real run-offs (`runoffs`),
   `lineDirection` from the PNG; sharp corners, stadiums, hand-placed grandstands, surroundings or
   town layers if it needs them; real heights with `elevation` (+ `dem: 'srtm30m'` outside Europe,
   then `terrain`: [elevation.md](elevation.md)).
3. `fetch` → `profile` → `layout` → `calibrate` (scale back into `circuits.ts`) → `layout` →
   `scenery --fetch` → `layout` once more, now with the pit lane (README); check `preview/<id>.png`
   against the PNG and `preview/<id>-pitlane.png` ([pitlane.md](pitlane.md)).
4. Shared: export the layout in `track/layouts/index.ts` and add it to `GP_TRACKS` (the game's one
   list of circuits: single player and online; the server's rooms follow).
5. Client: `themes/<id>.ts` (`realCircuitTheme`), mapped in `themes/theme.ts`; its landmarks and
   paint as props, shared with the Mac ([themes.md](themes.md#props)); then the Swift export.
6. Tests: the pole in `REAL_POLES` (`ai/bot.test.ts`), the scenery case in
   `themes/realCircuitLayouts.test.ts`; every-level bot laps, the grid fit and the room list follow
   `GP_TRACKS` on their own.
7. Docs: this file (table, section), [themes.md](themes.md), the tool's README, `CLAUDE.md`.

## Re-tuning a circuit

Change `01_tools/openf1/circuits.ts` (widths, `sharpCorners`, `KERB_BAND`) or `runoffs.ts`, then run
`layout` and `calibrate`, put the scale it finds back in `circuits.ts`, run `layout` again, then
`npm test`. Update the tables above.
