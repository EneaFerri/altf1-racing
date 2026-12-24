import type { Vec2 } from '@altf1/shared';
import { MELBOURNE_NORTH, MELBOURNE_PLACES, MELBOURNE_SEA } from '../../themes/melbourneLayout';
import { distanceToRing } from '../ground';
import { clearance, insidePolygon, polygonBounds } from '../placement';
import {
  across,
  away,
  bearing,
  beside,
  centreOf,
  COMMON,
  flags,
  footbridge,
  frameOf,
  inFrame,
  offRoad,
  PropSet,
  sailBoats,
  screen,
  skyline,
  startGantry,
} from './kit';
import { prism, sheet, steps, type CircuitProps, type P3 } from './solids';

/**
 * Melbourne (Albert Park): the aquatic centre under its white wave roof by the lake's south end,
 * dinghies on the lake, the city's towers north of it (the Eureka Tower with its gold crown,
 * Australia 108), green and gold behind the corners' kerbs.
 */
export const MELBOURNE_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    green: { color: '#00694a', roughness: 0.6 },
    gold: { color: '#f2b90f', roughness: 0.5 },
    roof: { color: '#e9edef', roughness: 0.35, metallic: 0.3 },
    sailRed: { color: '#c8322d', roughness: 0.7 },
    cityBlue: { pattern: 'glass', color: '#7f96a8', tile: 12, roughness: 0.2, metallic: 0.4 },
    cityGrey: { pattern: 'windows', color: '#a3a9ad', accent: '#c2c8cc', tile: 12 },
    cityDark: { pattern: 'glass', color: '#566a7b', tile: 12, roughness: 0.2, metallic: 0.4 },
    crown: { color: '#c9a64b', roughness: 0.3, metallic: 0.8 },
  },
  kerbs: ['#d9201c', '#f3f3f1'],
  paint: {
    repeat: 12,
    atKerbs: 25,
    bands: [
      { to: 1.8, color: '#0a6a48' },
      { to: 2.4, color: '#efb810' },
    ],
  },
  grass: { dark: '#3d5f24', light: '#6f8f3c' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'green', 'startLamp'));
    for (const at of [0.165, 0.555]) {
      const place = across(track, at);
      set.put(place, footbridge(place.half, { steel: 'steel', band: 'green', deck: 'concrete' }));
    }
    set
      .put(beside(track, 0.05, 'left', 12), screen('screen', 'darkSteel'))
      .put(beside(track, 0.24, 'left', 8), screen('screen', 'darkSteel'))
      .put(beside(track, 0.8, 'left', 8), screen('screen', 'darkSteel'))
      .put(beside(track, 0.1, 'left', 6), flags(9, 6, 'white', ['green', 'gold']));

    // The aquatic centre: walls on its footprint, a roof in long waves over them, to its edges.
    const pool = frameOf(track, MELBOURNE_PLACES.aquaticCentre);
    const walls = offRoad(track, MELBOURNE_PLACES.aquaticCentre, 3);
    const ring = inFrame(pool, walls);
    const xs = ring.map(([x]) => x);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    /** The footprint's depth at `x`: the nearest of its points either side. */
    const depth = (x: number): [number, number] => {
      const zs = ring.filter(([u]) => Math.abs(u - x) < 8).map(([, z]) => z);
      return [Math.min(...zs), Math.max(...zs)];
    };
    const waves = steps(48, left + 1, right - 1).map((x): P3[] => {
      const [back, front] = depth(x);
      return steps(6, back, front).map((z) => [
        x,
        10.5 + 2.2 * Math.sin(x / 11) - ((2 * (z - back)) / (front - back) - 1) ** 2 * 2,
        z,
      ]);
    });
    set.put(pool, [prism('glass', ring, 0, 7.6), sheet('roof', waves)]);
    set.covers.push(walls);

    // Dinghies on Albert Park's lake, well off the shore and the walls.
    const lake = largest(MELBOURNE_SEA);
    const water = polygonBounds(lake);
    const open = steps(60, water.minX, water.maxX)
      .flatMap((x) => steps(60, water.minZ, water.maxZ).map((z) => ({ x, z })))
      .filter((p) => insidePolygon(p, lake) && clearance(track, p) > 40)
      .filter((p) => distanceToRing(p, lake) > 30);
    set.put(
      { at: { x: 0, z: 0 }, yaw: 0, level: 0.15 },
      sailBoats(
        open.filter((_, i) => i % Math.ceil(open.length / 9) === 0).map((p) => [p.x, p.z]),
        'white',
        ['white', 'white', 'sailRed'],
      ),
    );

    const city = away(centreOf(track), bearing(MELBOURNE_NORTH, 8), 3000);
    set.far(
      city,
      skyline(
        [
          [-760, 44, 40, 130, 'cityGrey'],
          [-640, 40, 40, 190, 'cityDark'],
          [-540, 46, 40, 150, 'cityBlue'],
          [-450, 38, 38, 230, 'cityGrey'],
          [-360, 44, 40, 170, 'cityBlue'],
          [-270, 42, 42, 251, 'cityDark', 9],
          [-190, 46, 40, 260, 'cityGrey', 5],
          [-110, 40, 40, 200, 'cityBlue'],
          [-30, 44, 44, 180, 'cityDark'],
          [70, 40, 36, 297, 'cityBlue'],
          [150, 36, 36, 317, 'cityDark'],
          [240, 42, 40, 210, 'cityGrey'],
          [330, 40, 40, 165, 'cityBlue'],
          [430, 44, 40, 140, 'cityGrey'],
          [560, 40, 40, 110, 'cityBlue'],
        ],
        'crown',
      ),
    );
    return set;
  },
};

/** The ring with the widest bounds. */
const largest = (rings: readonly (readonly Vec2[])[]): readonly Vec2[] => {
  const size = (r: readonly Vec2[]): number => {
    const [xs, zs] = [r.map((p) => p.x), r.map((p) => p.z)];
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs));
  };
  return [...rings].sort((a, b) => size(b) - size(a))[0]!;
};
