import { vec2, type Track, type Vec2 } from '@altf1/shared';
import { CITTA_STUDI_PLACES, CITTA_STUDI_SHOPS } from '../../themes/cittaStudiLayout';
import { clearance } from '../placement';
import {
  acquario,
  building11,
  building12,
  building16B,
  cittaStudiGround,
  cittaStudiStreets,
  courtFloor,
  courtWalls,
  labora,
  levels,
  nave,
  onTheStreet,
  street,
  trifoglio,
  tunnel,
} from './cittaStudiBonardi';
import { CAMPUS } from './cittaStudiCampus';
import { EAST, tram } from './cittaStudiEast';
import { across, beside, COMMON, parked, PropSet, startGantry } from './kit';
import { SHOP_FINISHES, shopFront } from './shops';
import { moved, pipe, sheet, steps, tube, type CircuitProps, type P3, type Solid } from './solids';

/** The outer tram line of Via Bassini, beside the lap ([x, z], OSM). */
const BASSINI: readonly (readonly [number, number])[] = [
  [-5, -263],
  [8, -264],
  [69, -298],
  [110, -321],
  [215, -381],
  [280, -419.5],
];
/** Half the rails' gauge, the wire's height, a mast every this far (m). */
const HALF_GAUGE = 0.7225;
const WIRE = 5.6;
const MAST_EVERY = 30;
/** On the Acquario's terrace, against Building 4 (OSM: on the level over the ramp). */
const KIOSK = { name: 'Milk&Cream', at: vec2(-265.1, -227.8) } as const;

/** The tram line's points about `every` m apart, with the way it runs. */
function alongLine(every: number): { readonly at: Vec2; readonly yaw: number }[] {
  return BASSINI.slice(1).flatMap(([bx, bz], i) => {
    const [ax, az] = BASSINI[i]!;
    const length = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(-(bz - az), bx - ax);
    const count = Math.max(1, Math.round(length / every));
    const points = steps(count).map((f) => ({
      at: vec2(ax + (bx - ax) * f, az + (bz - az) * f),
      yaw,
    }));
    return i === BASSINI.length - 2 ? points : points.slice(0, -1);
  });
}

/** Via Bassini's trams beside the lap: rails in their bed, masts and the wire over them, y absolute. */
function bassini(ground: (p: Vec2) => number): Solid[] {
  const line = alongLine(4);
  const lay = (finish: string, a: number, b: number, up: number): Solid =>
    sheet(
      finish,
      [a, b].map((out) =>
        line.map(({ at, yaw }): P3 => {
          const [x, z] = [at.x + Math.sin(yaw) * out, at.z + Math.cos(yaw) * out];
          return [x, ground(vec2(x, z)) + up, z];
        }),
      ),
    );
  return [
    lay('tramBed', -1.1, 1.5, 0.05),
    ...[-HALF_GAUGE, HALF_GAUGE].map((k) => lay('rail', k - 0.05, k + 0.05, 0.1)),
    ...pipe(
      'steelBlack',
      line.map(({ at }): P3 => [at.x, ground(at) + WIRE, at.z]),
      0.02,
      4,
    ),
    ...alongLine(MAST_EVERY).flatMap(({ at, yaw }) =>
      moved(
        [
          tube('steelGrey', [0, 0, 2.2], [0, 7.4, 2.2], 0.12, 0.08),
          tube('steelGrey', [0, 6.5, 2.2], [0, 6.1, -0.6], 0.04),
          tube('steelGrey', [0, 7.2, 2.2], [0, 6.1, -0.6], 0.02),
        ],
        [at.x, ground(at), at.z],
        yaw,
      ),
    ),
  ];
}

/** The streets where cars are parked: metres of the lap, side, one every so many metres. */
const PARKING: readonly (readonly [
  from: number,
  to: number,
  side: 'left' | 'right',
  every: number,
])[] = [
  [40, 330, 'left', 9.5],
  [1000, 1040, 'right', 7],
  [1200, 1410, 'left', 11],
  [1490, 1740, 'left', 8.5],
  [1490, 1740, 'right', 9.5],
  [1800, 1880, 'left', 8],
  [2290, 2345, 'left', 7],
  [2400, 2700, 'left', 8.5],
  [2840, 2890, 'right', 6.5],
  [2840, 2890, 'left', 6.5],
];
const PAINTS = ['carWhite', 'carGrey', 'carBlack', 'carBlue', 'carRed', 'carGrey', 'carWhite'];

/** Parked cars beside the streets, where there is room: some places left free. */
function parkedCars(track: Track, set: PropSet): void {
  let k = 0;
  for (const [from, to, side, every] of PARKING) {
    for (let d = from; d <= to; d += every) {
      k++;
      if ((k * 7) % 10 < 3) continue;
      const { at, yaw } = beside(track, d / track.length, side, 1.35);
      const free = [...set.covers].every(
        (ring) => Math.min(...ring.map((p) => Math.hypot(p.x - at.x, p.z - at.z))) > 3.2,
      );
      if (!free || clearance(track, at) < 1.2) continue;
      set.put({ at, yaw: yaw + (k % 2 ? 0 : Math.PI) }, parked(PAINTS[k % PAINTS.length]!));
    }
  }
}

/**
 * Città Studi (owner, 2026-12-28: "among the Politecnico's buildings, through the tunnel from
 * Building 2 to the Trifoglio, out to Buildings 25 and 26"): Milan's university town on its real
 * footprints, after photographs and an aerial view of 2023–2026. What is estimated:
 * 01_docs/cittaStudi.md.
 */
export const CITTA_STUDI_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    ...SHOP_FINISHES,
    // The old campus: stone, stucco, clay tiles.
    stone: { color: '#c6bca6', roughness: 0.85 },
    stucco: { color: '#c0b196', roughness: 0.92 },
    stuccoPale: { color: '#c9c1b0', roughness: 0.92 },
    plinth: { color: '#a59f94', roughness: 0.9 },
    plinthDark: { color: '#85837d', roughness: 0.85 },
    tiles: { pattern: 'tiles', color: '#b9694c', roughness: 0.85 },
    brick: { pattern: 'brick', color: '#a5583c', roughness: 0.9 },
    brickRed: { pattern: 'brick', color: '#8f3f33', roughness: 0.9 },
    bronze: { color: '#4d5a4a', roughness: 0.45, metallic: 0.7 },
    iron: { color: '#2b2d2f', roughness: 0.6, metallic: 0.6 },
    ironLight: { color: '#5c6064', roughness: 0.5, metallic: 0.6 },
    shadow: { color: '#26241f', roughness: 0.9 },
    frame: { color: '#c3cbcc', roughness: 0.6 },
    pane: { color: '#39495a', roughness: 0.15, metallic: 0.3 },
    hedge: { color: '#3f5f2c', roughness: 1 },
    glassRoof: { color: '#9fb4bb', roughness: 0.12, alpha: 0.45 },
    solar: { pattern: 'panels', color: '#2b3c56', tile: 3.2, roughness: 0.25, metallic: 0.3 },
    solarGlass: { color: '#4b5a68', roughness: 0.15, alpha: 0.72 },
    roofGrey: { color: '#9a9992', roughness: 0.95 },
    roofPale: { color: '#c9c6bd', roughness: 0.9 },
    roofMetal: { color: '#b9bdbf', roughness: 0.35, metallic: 0.5 },
    // The tunnel, the court, the street.
    concretePale: { color: '#bfbcb3', roughness: 0.9 },
    tunnelWhite: { color: '#e9e7e0', roughness: 0.75 },
    tunnelPillar: { color: '#d9d6cd', roughness: 0.8 },
    neon: { color: '#f4f8ff', glow: 1 },
    courtStone: { pattern: 'panels', color: '#cbc5b8', tile: 5, roughness: 0.9 },
    stonePale: { color: '#c7c1b4', roughness: 0.9 },
    pavement: { color: '#8f8d88', roughness: 0.95 },
    streetAsphalt: { color: '#55565a', roughness: 0.95 },
    tramBed: { color: '#77775f', roughness: 1 },
    rail: { color: '#8d8f92', roughness: 0.35, metallic: 0.8 },
    railGlass: { color: '#b7c6c9', roughness: 0.1, alpha: 0.35 },
    steelGrey: { color: '#8f969b', roughness: 0.45, metallic: 0.6 },
    steelBlack: { color: '#24262a', roughness: 0.5, metallic: 0.5 },
    board: { color: '#8d99a3', roughness: 0.5 },
    // Ponti's and the newer buildings.
    clinkerDark: { pattern: 'brick', color: '#3b3f47', tile: 1.6, roughness: 0.6 },
    clinkerRed: { pattern: 'brick', color: '#5d3a34', tile: 1.6, roughness: 0.65 },
    clinkerBrown: { pattern: 'brick', color: '#77604f', tile: 1.6, roughness: 0.7 },
    clinkerPale: { pattern: 'brick', color: '#a5a39d', tile: 1.6, roughness: 0.7 },
    plasterPale: { color: '#c4c1b8', roughness: 1 },
    eavesPale: { color: '#d8d6cd', roughness: 0.85 },
    atrium: { pattern: 'glass', color: '#8199a6', accent: '#f1f2f0', roughness: 0.1 },
    labGlass: { pattern: 'glass', color: '#5e7a80', roughness: 0.08, metallic: 0.4 },
    labFloor: { color: '#4fae4a', roughness: 0.5 },
    ribbon: { color: '#3c4853', roughness: 0.2, metallic: 0.4 },
    panelWhite: { pattern: 'panels', color: '#e6e5e0', roughness: 0.6 },
    panelGrey: { pattern: 'panels', color: '#b9b5aa', roughness: 0.7 },
    ebony: { pattern: 'panels', color: '#2c2f35', tile: 5, roughness: 0.35, metallic: 0.5 },
    ebonyFin: { color: '#1f2126', roughness: 0.4, metallic: 0.5 },
    ebonyGlass: { color: '#1d2a35', roughness: 0.08, metallic: 0.5 },
    // The town.
    stoneGrey: { color: '#a9a59b', roughness: 0.9 },
    stoneDark: { color: '#6f6a62', roughness: 0.85 },
    marbleOchre: { color: '#b98d3f', roughness: 0.4 },
    copper: { color: '#7fa593', roughness: 0.7 },
    copperDark: { color: '#2f5c4c', roughness: 0.6 },
    mosaicGreen: { pattern: 'panels', color: '#3f8a72', tile: 0.8, roughness: 0.35 },
    orangePlaster: { color: '#c9803f', roughness: 0.9 },
    yellow: { color: '#e0b04a', roughness: 0.9 },
    sail: { color: '#f3f2ec', roughness: 0.8, membrane: true },
    tartan: { color: '#b0533c', roughness: 0.95 },
    pitch: { color: '#5a8a3a', roughness: 1 },
    lineWhite: { color: '#f2f0ea', roughness: 0.9 },
    tramYellow: { color: '#e2a72e', roughness: 0.35 },
    tramCream: { color: '#f0e6c8', roughness: 0.4 },
    lampWarm: { color: '#fff1c8', roughness: 0.2 },
    carWhite: { color: '#e4e5e6', roughness: 0.25, metallic: 0.2 },
    carGrey: { color: '#8b9096', roughness: 0.25, metallic: 0.4 },
    carBlack: { color: '#24262a', roughness: 0.2, metallic: 0.4 },
    carBlue: { color: '#31507a', roughness: 0.25, metallic: 0.4 },
    carRed: { color: '#8c2320', roughness: 0.25, metallic: 0.3 },
    // The Politecnico's blue, the flags.
    polimi: { color: '#102c53', roughness: 0.5 },
    flagBlue: { color: '#1f3f8f', roughness: 0.8 },
    green: { color: '#1c8a4a', roughness: 0.8 },
    red: { color: '#c4161c', roughness: 0.8 },
    orange: { color: '#d9692b', roughness: 0.7 },
  },
  kerbs: ['#c4161c', '#f4f4f2'],
  fineRoad: true,
  grass: { dark: '#486a2c', light: '#75964a' },
  build(track) {
    const set = new PropSet();
    const line = across(track, 0);
    set.put(line, startGantry(line.half, 'darkSteel', 'polimi', 'startLamp'));

    const ground = cittaStudiGround(track);
    const streets = cittaStudiStreets(track);
    /** Solids in world coordinates as a prop standing at `at`, their y from `level`. */
    const put = (
      [x, z]: readonly [number, number],
      level: number,
      solids: readonly Solid[],
    ): void => {
      set.put({ at: vec2(x, z), yaw: 0, level }, moved(solids, [-x, 0, -z]));
    };
    for (const ring of Object.values(CITTA_STUDI_PLACES)) {
      if (ring.length > 2) set.covers.push([...ring]);
    }
    for (const { at, solids } of [...CAMPUS, ...EAST]) put(at, streets(vec2(...at)), solids);

    const { street: over, court } = levels(track);
    const up = over - court;
    put([-283, -263], court, tunnel(track, up));
    put([-220, -263], 0, street(track));
    put([-258, -330], 0, courtFloor(track));
    put([-258, -330], court, courtWalls(up));
    put([-272, -202], court, acquario(up));
    put([-258, -290], court, labora(up));
    put([-303, -288], court, building12());
    put([-352, -320], over, building11());
    put([-268, -336], court, trifoglio());
    put([-307, -351], court, building16B());
    put([-190, -330], court, nave());
    put([-170, -300], over, onTheStreet());

    // Trams: one waiting on Via Bassini beside the lap, one on Via Bonardi.
    put([140, -340], 0, bassini(ground));
    const stop = alongLine(2).reduce((a, b) =>
      Math.abs(b.at.x - 165) < Math.abs(a.at.x - 165) ? b : a,
    );
    set.put(stop, tram());
    set.put({ at: vec2(-172, -264.9), yaw: 0 }, tram());

    // On the ground they face: the campus's canteens on the ramp (OSM: level -1), but not the ice
    // cream kiosk above it.
    for (const shop of CITTA_STUDI_SHOPS) {
      const place = shop.name === KIOSK.name ? { at: KIOSK.at, level: over } : { at: shop.at };
      set.put({ ...place, yaw: shop.yaw }, shopFront(shop));
    }
    parkedCars(track, set);
    return set;
  },
};
