# The 2026 season's other twelve circuits (2.4l, X.5k)

Owner (2026-12-23): "every circuit of the Formula 1 championship, the missing ones, on the Mac and on
the web; the carbon image of each; the most realistic look possible on the Mac, with the circuit's
real details", and "leave the ones already there". Thirteen were in the game; these twelve complete
the 2026 calendar: **Melbourne, Shanghai, Suzuka, Sakhir, Sepang, Montréal, Spielberg, Hungaroring,
Zandvoort, Madrid, Austin, Yas Marina**. Same pipeline and rules as the others
([circuits.md](circuits.md)); their configurations are in `01_tools/openf1/circuits2026.ts`. The
thirteen older circuits' generated files, JSON and looks were left unchanged by this step (2.4m and
X.10 later gave them their heights and the same look).

Sepang holds the 2026 Bahrain Grand Prix (moved to Malaysia); Sakhir is Bahrain's own circuit. Not
here: Imola (left the calendar after 2025), Istanbul and Portimão (back in 2027).

## Images

`03_F1Circuits/<country> carbon.png`: formula1.com's own circuit images. Two circuits have none:
`Malaysia carbon.svg` and `Madrid carbon.svg` are drawings in the same style. The layouts' direction
(`lineDirection`) and shape were checked against them.

## Data and lap times

Target: the 2025 pole; Sepang's and Madrid's are 2026's (`year: 2026`). Times in seconds, the bots'
flying laps on a dry track.

| Circuit     | OpenF1 session | Real length | Scale  | Game length | Game width (m) | Pole   | Hard  | Medium | Easy   |
| ----------- | -------------- | ----------- | ------ | ----------- | -------------- | ------ | ----- | ------ | ------ |
| Melbourne   | 9689           | 5273 m      | 0.8188 | 4.35 km     | 12–15          | 75.096 | 74.95 | 76.17  | 94.12  |
| Shanghai    | 9994           | 5428 m      | 0.9378 | 5.16 km     | 13–15          | 90.641 | 90.60 | 92.00  | 109.97 |
| Suzuka      | 10002          | 5788 m      | 0.8972 | 5.25 km     | 9.8–16         | 86.983 | 86.93 | 88.47  | 107.18 |
| Sakhir      | 10010          | 5387 m      | 0.9783 | 5.30 km     | 12–17          | 89.841 | 89.80 | 91.25  | 108.75 |
| Sepang      | 11730          | 5530 m      | 0.9314 | 5.24 km     | 15–17.4        | 95.130 | 95.30 | 96.73  | 116.18 |
| Montréal    | 9959           | 4334 m      | 0.9481 | 4.13 km     | 11–15          | 70.899 | 70.87 | 72.05  | 87.43  |
| Spielberg   | 9951           | 4292 m      | 0.8411 | 3.64 km     | 12–15          | 63.971 | 63.95 | 64.95  | 77.55  |
| Hungaroring | 9924           | 4348 m      | 0.8831 | 3.95 km     | 10–15          | 74.890 | 74.85 | 75.88  | 97.18  |
| Zandvoort   | 9916           | 4237 m      | 0.8575 | 3.72 km     | 9.3–13.4       | 68.662 | 68.62 | 69.60  | 88.87  |
| Madrid      | 11365          | 5400 m      | 0.9541 | 5.16 km     | 12–15          | 91.824 | 91.82 | 93.13  | 115.35 |
| Austin      | 9884           | 5476 m      | 0.9106 | 5.04 km     | 13.5–18        | 92.510 | 92.48 | 93.93  | 115.08 |
| Yas Marina  | 9835           | 5266 m      | 0.9072 | 4.83 km     | 12–16          | 82.207 | 82.05 | 83.40  | 101.60 |

The tests hold every circuit to ±1.5% of its pole and each sector to 7% (Melbourne 10%, Suzuka 11%,
Spielberg 13%: its first sector is one straight and a corner, and our car is slower on straights).
Widths are the real ones (before 2.4o, up to × 1.25).

**Widths.** Published: Shanghai 13–15 m and Sakhir 14–22 m (tilke.de), Sepang 16 m, Austin 15 m,
Spielberg 12 m (motogp.com). OpenStreetMap's own `width`: Suzuka 11–15 m, Zandvoort 10 m, the
Hungaroring's pit straight 15 m. **Estimated**: Melbourne, Montréal, Madrid and Yas Marina within the
FIA's 12 m minimum (Montréal's narrowest 11 m) and 15–16 m on the grids; every grid not published.

## As hard as the real ones

(owner, 2026-12-24: "the corners aren't taken flat out in reality, so they mustn't be in the game".)
The car stays as it is; the roads changed: the real widths, and `sharpCorners` at every corner the
pole lap lifts or brakes for (102 in all), their vertex moved out where the tight arc needs it
(`push`, at most ~15 m off the real line).

`01_tools/openf1/difficulty.ts` checks it. It finds the pole lap's corners in the telemetry, then
drives the player's car through each one without ever lifting, with 36 different steerings:

- **No circuit can be lapped without lifting**: the car leaves the road every time, on all twelve.
- 77 of the 102 corners can't be taken flat by any of the 36 ways. The other 25 can by a few of them,
  mostly 1 to 8; the most are Shanghai's (21) and Suzuka's last chicane (17), the second parts of
  complexes the car reaches slowly.
- **Fast corners are slower than the real ones** (Suzuka's S curves ~135 km/h against 199–230, Austin's
  esses 100–134 against 147–233). Our car grips more than its speed needs: at the real radius it would take
  them flat. Slow corners are mostly within 20 km/h of the pole's
  speed; the furthest is 28 km/h faster (the Hungaroring's, 2374 m).
- La Monumental is flat out in reality too: the pole lap doesn't lift for it.

## Real run-offs

(owner, 2026-12-24: "check how the real run-offs are made and copy them; no grass or sand where there
is none, the walls close where they are close".) `01_tools/openf1/runoffs2026.ts` holds, for each side of
each circuit, what lies between the road and the barrier and how wide each band is, in real metres.
How the model uses it: [track.md](track.md#real-run-offs).

| Circuit     | Wall within 4 m | Mostly asphalt | Mostly gravel | Mostly grass | Widest |
| ----------- | --------------- | -------------- | ------------- | ------------ | ------ |
| Melbourne   | 56%             | 10%            | 8%            | 82%          | 24 m   |
| Shanghai    | 4%              | 19%            | 23%           | 58%          | 36 m   |
| Suzuka      | 22%             | 13%            | 26%           | 62%          | 33 m   |
| Sakhir      | 7%              | 37%            | 17%           | 46%          | 34 m   |
| Sepang      | 23%             | 10%            | 18%           | 72%          | 34 m   |
| Montréal    | 79%             | 18%            | 0%            | 82%          | 24 m   |
| Spielberg   | 13%             | 16%            | 24%           | 60%          | 34 m   |
| Hungaroring | 17%             | 25%            | 4%            | 71%          | 31 m   |
| Zandvoort   | 36%             | 13%            | 16%           | 71%          | 33 m   |
| Madrid      | 66%             | 100%           | 0%            | 0%           | 22 m   |
| Austin      | 9%              | 35%            | 11%           | 54%          | 34 m   |
| Yas Marina  | 30%             | 86%            | 5%            | 9%           | 30 m   |

(Shares of both sides of the lap. At Sakhir the "grass" is the desert's sand.)

**Measured** on aerial photographs (PDOK, IGN's PNOA, basemap.at, Japan's GSI, Esri World Imagery) and
checked against what is published (the FIA's circuit changes, the press). The photographs were only
looked at: none is in the game or the repo. **Estimated**: part of Madrid's (the photographs are older than the circuit; its walls
nearly everywhere and no gravel are from the press) and Melbourne's temporary barriers. A run-off wider
than 12 m ends in tyres, a narrower one in the circuit's own barrier.

## Heights

All twelve have their real heights ([elevation.md](elevation.md#every-circuit-2-4m)): Suzuka 40 m,
Sakhir 17 m, Sepang 22 m, Spielberg 63 m, Hungaroring 35 m, Zandvoort 9 m, Madrid 25 m, Austin 30 m,
and since 2.4m Melbourne 2 m, Shanghai 7 m, Montréal 5 m and Yas Marina 11 m.

## Zandvoort's banking

(owner, 2026-12-24.) The two corners rebuilt by Dromo in 2020, tilted as published
([Motorsport.com](https://www.motorsport.com/f1/news/turn-3-fibonacci-angles-zandvoort-standout/6659050/)):

| Corner                      | Low side | Inside edge | Outside edge | Real stretch |
| --------------------------- | -------- | ----------- | ------------ | ------------ |
| Hugenholtz (turn 3)         | left     | 4.5°        | 19°          | 214 m        |
| Arie Luyendyk (turns 13–14) | right    | 15°         | 18°          | 350 m        |

Where the tilt starts and ends is **estimated** from the corners. How it works:
[track.md](track.md#banking).

## Madrid's La Monumental

(owner, 2026-12-24.) Turn 12: a right-hander 547 m long, tilted 24% (13.5°) evenly from edge to edge, 12 m
wide, its outside wall ~3 m from the road and the stands right behind it ([madring.com](https://www.madring.com/en/press-releases/monumental-asfaltada),
[formula1.com](https://www.formula1.com/en/latest/article/why-madrids-la-monumental-corner-lives-up-to-its-name.2tbqkIagDDXxFRR48YH4Ih)).
The outside edge is ~2.9 m above the inside one; kerbs all along.

## Suzuka's bridge

The only circuit that crosses over itself: [track.md](track.md#crossings).

## Pit lanes

Every one drivable (the Grand Prix), eight boxes by the line 20 m apart (Melbourne's 31 m), peeling
off the road's edge ([pitlane.md](pitlane.md#entry-and-exit)). The new options of the tool are in its
[README](../01_tools/openf1/README.md#options-of-the-2026-circuits).

| Circuit     | Side  | Lane   | Limited (m along) | Limit (game) |
| ----------- | ----- | ------ | ----------------- | ------------ |
| Melbourne   | right | 626 m  | 157–513           | 66 km/h      |
| Shanghai    | right | 822 m  | 230–490           | 75 km/h      |
| Suzuka      | right | 780 m  | 145–405           | 72 km/h      |
| Sakhir      | right | 860 m  | 180–440           | 78 km/h      |
| Sepang      | right | 1014 m | 351–611           | 75 km/h      |
| Montréal    | left  | 830 m  | 346–606           | 76 km/h      |
| Spielberg   | right | 858 m  | 280–540           | 67 km/h      |
| Hungaroring | right | 874 m  | 274–534           | 71 km/h      |
| Zandvoort   | right | 534 m  | 133–393           | 69 km/h      |
| Madrid      | right | 656 m  | 125–385           | 76 km/h      |
| Austin      | left  | 648 m  | 122–382           | 73 km/h      |
| Yas Marina  | right | 556 m  | 97–357            | 73 km/h      |

## Look

Both apps draw the same landmarks and paint from one source, the circuit's **props**
([themes.md](themes.md#props)); the Mac adds PBR materials, lifelike trees and pit buildings
([macos.md](macos.md#scenery-x5)). Stands, buildings, woods and water are OpenStreetMap's.

| Circuit     | Landmarks and details                                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Melbourne   | The aquatic centre's wave roof, dinghies on Albert Park Lake, the city's towers (Eureka, Australia 108), river red gums, green and gold paint |
| Shanghai    | The main stand between its two wings over the straight, the lotus leaves over the back straight's stands                                      |
| Suzuka      | The big wheel and the coaster, the main stand, the white arch, the timing tower, the green strip behind the kerbs, the bridge                 |
| Sakhir      | At night: the VIP tower, the main stand under its tents, the paddock's shades, wide run-offs on the desert                                    |
| Sepang      | The double stand between the two straights under its hibiscus leaves, the control tower, rainforest and palms                                 |
| Montréal    | The Biosphère, the Casino, the Jacques-Cartier bridge, the city below Mount Royal, the Wall of Champions, the river                           |
| Spielberg   | The steel bull with its golden horns and arch, navy run-offs with white triangles, orange stands, the Alps                                    |
| Hungaroring | The new main stand, race control, the water tower, green and navy run-offs, the dry hills                                                     |
| Zandvoort   | Orange stands, the dunes, the beach and the North Sea with its wind farm, the water tower, the look-out                                       |
| Madrid      | La Monumental's ring of stands, the two tunnels, the congress palace, the Cuatro Torres, the Sierra de Guadarrama, Spain's colours            |
| Austin      | The red-veiled observation tower and its amphitheatre, stars and stripes across the run-offs, the main stand, the city's towers               |
| Yas Marina  | At dusk: the W hotel's glowing shell over the track, the marina's yachts, Ferrari World's roof, the control tower, turquoise run-offs         |

No real sponsor or logo appears anywhere.

**Estimated, not measured**: the hand-placed stands' sizes (temporary ones OSM doesn't map); town
buildings' heights where OSM has none (`townHeight`); the run-off colours of Melbourne, Sakhir,
Sepang, Zandvoort and Madrid; the Mac's pit buildings' floors and colours.

## Tests

`ai/bot.test.ts` (`REAL_POLES`), `track/crossing.test.ts`, `layouts/index.test.ts`,
`themes/realCircuitLayouts.test.ts` (stands, pit buildings, woods clear of road and lane),
`scenery/props/props.test.ts` (props clear of the road, finishes defined); in Swift the parity of
all 25 tracks, a Suzuka race over and under the bridge (`sim-suzuka.json`) and every circuit's
scenery and props decoding.
