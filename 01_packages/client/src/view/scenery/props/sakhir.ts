import { SAKHIR_PLACES } from '../../themes/sakhirLayout';
import {
  across,
  beside,
  COMMON,
  flags,
  frameOf,
  PropSet,
  round,
  screen,
  standDepth,
  startGantry,
  stand,
  tents,
  umbrella,
  type StandShape,
} from './kit';
import { moved, prism, steps, tube, type CircuitProps, type Solid } from './solids';

const MAIN: StandShape = {
  length: 320,
  tiers: [16, 12],
  crowd: 'seats',
  structure: 'sandstone',
  glass: 'litGlass',
};

/** The VIP tower by turn 1: round decks widening upwards, lit glass between, white tents on top. */
function vipTower(radius: number): Solid[] {
  const floors = 8;
  const out: Solid[] = [prism('sandstone', round(radius * 0.5, 20), 0, 34)];
  for (let k = 0; k < floors; k++) {
    const y = 3 + k * 4;
    const r = radius * (0.62 + 0.38 * Math.sin(((k + 1) / floors) * Math.PI * 0.62));
    out.push(
      prism('litGlass', round(r * 0.9, 28), y, y + 3.2),
      prism('sandstone', round(r, 28), y + 3.2, y + 4),
      prism('edge', round(r + 0.06, 28), y + 3.5, y + 3.7),
    );
  }
  const top = 35;
  const tent = (r: number, h: number): Solid[] => [
    tube('canvas', [0, 0, 0], [0, h * 0.35, 0], r, r * 0.42, 16),
    tube('canvas', [0, h * 0.35, 0], [0, h, 0], r * 0.42, 0.1, 16),
    tube('steel', [0, h - 0.5, 0], [0, h + 2, 0], 0.12, 0.05, 6),
  ];
  out.push(...moved(tent(radius * 0.5, 10), [0, top + 1.5, 0]));
  for (const a of steps(7, 0, (7 / 8) * 2 * Math.PI)) {
    out.push(
      ...moved(tent(radius * 0.26, 5.5), [
        Math.cos(a) * radius * 0.6,
        top,
        Math.sin(a) * radius * 0.6,
      ]),
    );
  }
  return out;
}

/**
 * Sakhir at night: the VIP tower by turn 1, the main stand under its row of tents, white shades in
 * the paddock, the green strips beside the road, wide asphalt run-offs, the desert all round.
 */
export const SAKHIR_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    seats: {
      pattern: 'crowd',
      color: '#31507e',
      shirts: ['#f2f0ea', '#f2f0ea', '#c8202a', '#1c1e24', '#e0d8c4', '#8aa4c0'],
    },
    sandstone: { pattern: 'panels', color: '#cdbb98', roughness: 0.8 },
    canvas: { color: '#f6efdc', roughness: 0.6, glow: 0.55 },
    litGlass: { pattern: 'glass', color: '#8fa9bb', lit: 0.7 },
    edge: { color: '#ffd9a0', glow: 1.6 },
    bahrainRed: { color: '#c8102e', roughness: 0.6 },
  },
  kerbs: ['#d6211c', '#f4f4f2'],
  paint: {
    repeat: 12,
    atKerbs: 45,
    bands: [
      { to: 2.2, color: '#4d7a3a' },
      { to: 11, color: '#6d6f72' },
      { to: 12.4, color: '#2f6fb3', alt: '#eceeee', pattern: 'stripes', size: 3 },
      { to: 17, color: '#6d6f72' },
    ],
  },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'bahrainRed', 'startLamp'));
    const place = beside(track, 0.012, 'left', 6);
    const depth = standDepth(MAIN);
    set.put(
      place,
      [
        ...stand(MAIN),
        ...tents('canvas', 'steel', {
          length: MAIN.length + 8,
          back: -depth - 3,
          front: 3,
          eave: 22,
          peak: 31,
          bays: 13,
        }),
      ],
      [MAIN.length + 10, -depth - 6, 4],
    );
    const tower = frameOf(track, SAKHIR_PLACES.tower);
    set.put(tower, vipTower(Math.min(tower.length, tower.depth) / 2), [44, -22, 22]);
    // White shades between the pits and the paddock's offices.
    const paddock = beside(track, 0.03, 'right', 62);
    set.put(
      paddock,
      steps(9, -130, 130).flatMap((x) =>
        moved(umbrella('canvas', 'steel', { radius: 6, low: 5, high: 6.6 }), [x, 0, 0]),
      ),
    );
    set
      .put(beside(track, 0.105, 'left', 10), flags(11, 6, 'white', ['bahrainRed', 'white']))
      .put(beside(track, 0.15, 'left', 14), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.29, 'left', 10), screen('screen', 'darkSteel', 14))
      .put(beside(track, 0.77, 'left', 10), screen('screen', 'darkSteel', 14));
    return set;
  },
};
