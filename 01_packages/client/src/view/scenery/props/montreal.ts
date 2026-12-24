import { MONTREAL_NORTH, MONTREAL_PLACES } from '../../themes/montrealLayout';
import {
  across,
  alongWall,
  away,
  bearing,
  beside,
  centreOf,
  COMMON,
  flags,
  footbridge,
  frameOf,
  hills,
  PropSet,
  round,
  screen,
  skyline,
  startGantry,
} from './kit';
import { box, prism, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

/** The Biosphère: Fuller's geodesic sphere (62 m tall), three quarters of a ball on the ground. */
function biosphere(radius: number): Solid[] {
  const centre = radius * 0.72;
  const shell = (r: number): P3[][] =>
    steps(14, -Math.asin(0.72), Math.PI / 2).map((lat) =>
      steps(36, 0, 2 * Math.PI).map((a): P3 => [
        Math.cos(a) * Math.cos(lat) * r,
        centre + Math.sin(lat) * r,
        Math.sin(a) * Math.cos(lat) * r,
      ]),
    );
  return [
    sheet('lattice', shell(radius)),
    sheet('lattice', shell(radius * 0.965)),
    // The museum inside: platforms on columns.
    box('concrete', [0, 8, 0], [26, 6, 20]),
    box('glass', [4, 16, -2], [20, 9, 16]),
    box('concrete', [-4, 24, 2], [18, 1.2, 14]),
    tube('concrete', [-8, 0, 0], [-8, 34, 0], 2, 2, 12),
  ];
}

/** The Casino: the French pavilion's white fins round its glass, the Québec pavilion's gold box. */
function casino(): Solid[] {
  const out: Solid[] = [];
  for (let k = 0; k < 6; k++) {
    const r = 29 - k * 1.7 + (k % 2) * 1.5;
    out.push(
      prism('glass', round(r - 2, 32), k * 6, k * 6 + 5),
      prism('white', round(r, 32), k * 6 + 5, k * 6 + 6),
    );
  }
  for (const a of steps(43, 0, (43 / 44) * 2 * Math.PI)) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    out.push(tube('white', [c * 31, 2, s * 31], [c * 23, 40, s * 23], 0.45, 0.35, 4));
  }
  out.push(prism('white', round(20, 32), 36, 41));
  const [w, t] = [22, 17];
  out.push(
    sheet('goldGlass', [
      [
        [38, 0, w],
        [38 + 2 * w, 0, w],
        [38 + 2 * w, 0, -w],
        [38, 0, -w],
        [38, 0, w],
      ],
      [
        [38 + w - t, 26, t],
        [38 + w + t, 26, t],
        [38 + w + t, 26, -t],
        [38 + w - t, 26, -t],
        [38 + w - t, 26, t],
      ],
    ]),
    box('white', [38 + w, 26.3, 0], [2 * t, 0.6, 2 * t]),
    box('glass', [30, 5, 0], [14, 10, 14]),
  );
  return out;
}

/** The Jacques-Cartier bridge's cantilever truss: green steel, two peaks, stone piers. */
function bridge(): Solid[] {
  const out: Solid[] = [box('bridge', [0, 50, 0], [1300, 5, 20])];
  const top = (x: number): number =>
    60 + 42 * Math.max(0, 1 - Math.abs(Math.abs(x) - 170) / 150) ** 1.3;
  const xs = steps(40, -400, 400);
  for (const z of [-9, 9]) {
    xs.forEach((x, i) => {
      out.push(tube('bridge', [x, 50, z], [x, top(x), z], 1, 1, 4));
      const next = xs[i + 1];
      if (next === undefined) return;
      out.push(
        tube('bridge', [x, top(x), z], [next, top(next), z], 1.3, 1.3, 4),
        tube('bridge', [x, i % 2 ? 50 : top(x), z], [next, i % 2 ? top(next) : 50, z], 0.8, 0.8, 4),
      );
    });
  }
  for (const x of [-640, -400, -170, 170, 400, 640])
    out.push(box('concrete', [x, 24, 0], [16, 48, 26]));
  return out;
}

/**
 * Montréal on its island: the Biosphère and the Casino over the trees, the Jacques-Cartier bridge
 * to the north, the city's towers below Mount Royal across the river, the white wall after the last
 * chicane.
 */
export const MONTREAL_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    lattice: { pattern: 'lattice', color: '#a9b4bb', roughness: 0.4, metallic: 0.6 },
    goldGlass: { pattern: 'glass', color: '#c79a3c', roughness: 0.1, metallic: 0.8 },
    bridge: { color: '#5f7f74', roughness: 0.6, metallic: 0.3 },
    red: { color: '#d2202a', roughness: 0.6 },
    blue: { color: '#1f4f9e', roughness: 0.6 },
    champions: { pattern: 'panels', color: '#f4f4f2', roughness: 0.7 },
    cityGrey: { pattern: 'windows', color: '#a9aeb0', accent: '#c6cbce', tile: 12 },
    cityBlue: { pattern: 'glass', color: '#7d95a6', tile: 12, roughness: 0.2, metallic: 0.4 },
    cityStone: { pattern: 'windows', color: '#b5aa98', accent: '#cfc8bb', tile: 12 },
    crown: { color: '#7f9a8c', roughness: 0.5, metallic: 0.3 },
    mount: { color: '#5b7a5c', roughness: 1 },
  },
  kerbs: ['#d6211c', '#f4f4f2'],
  grass: { dark: '#355f22', light: '#68933a' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'red', 'startLamp'));
    for (const at of [0.255, 0.42, 0.72]) {
      const place = across(track, at);
      set.put(place, footbridge(place.half, { steel: 'steel', band: 'blue', deck: 'concrete' }));
    }
    const sphere = frameOf(track, MONTREAL_PLACES.biosphere);
    set.put(sphere, biosphere(sphere.length / 2), [
      sphere.length,
      -sphere.depth / 2,
      sphere.depth / 2,
    ]);
    // The Casino's point is its entrance: turned to the straight behind it.
    const [door] = MONTREAL_PLACES.casino;
    const toTrack = frameOf(track, [
      { x: door.x - 1, z: door.z - 1 },
      { x: door.x + 1, z: door.z - 1 },
      { x: door.x + 1, z: door.z + 1 },
      { x: door.x - 1, z: door.z + 1 },
    ]);
    set.put({ at: door, yaw: toTrack.yaw }, casino(), [130, -34, 34]);

    // The Wall of Champions: white panels on the concrete, right after the last chicane.
    const wall = (height: number): P3[] => alongWall(track, 0.912, 0.923, 'right', 0.06, height);
    set.put({ at: { x: 0, z: 0 }, yaw: 0, level: 0 }, [
      sheet('champions', [wall(0), wall(1.15)]),
      sheet('blue', [wall(1.15), wall(1.3)]),
    ]);
    set
      .put(beside(track, 0.036, 'right', 24), flags(9, 6, 'white', ['red', 'white', 'blue']))
      .put(beside(track, 0.09, 'right', 8), screen('screen', 'darkSteel'))
      .put(beside(track, 0.61, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.57, 'right', 8), screen('screen', 'darkSteel'));

    const centre = centreOf(track);
    set.far(
      away(centre, bearing(MONTREAL_NORTH, 292), 3000),
      skyline(
        [
          [-700, 50, 40, 90, 'cityStone'],
          [-560, 46, 40, 128, 'cityGrey'],
          [-450, 44, 44, 205, 'cityStone'],
          [-360, 40, 40, 146, 'cityBlue'],
          [-270, 46, 46, 195, 'cityGrey', 25],
          [-180, 60, 60, 188, 'cityGrey'],
          [-90, 44, 40, 158, 'cityBlue'],
          [0, 40, 40, 200, 'cityBlue'],
          [90, 46, 40, 152, 'cityStone'],
          [190, 44, 44, 190, 'cityGrey'],
          [300, 50, 40, 125, 'cityBlue'],
          [420, 44, 40, 104, 'cityGrey'],
          [560, 60, 40, 80, 'cityStone'],
        ],
        'crown',
      ),
    );
    set.far(
      away(centre, bearing(MONTREAL_NORTH, 296), 3900),
      hills(
        [
          [-500, 150, 1700],
          [150, 205, 1900],
          [900, 130, 1500],
        ],
        'mount',
      ),
    );
    set.far(away(centre, bearing(MONTREAL_NORTH, 12), 1900), bridge());
    return set;
  },
};
