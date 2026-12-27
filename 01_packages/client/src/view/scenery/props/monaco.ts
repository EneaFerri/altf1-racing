import { buildTrack, locateOnTrack, MONACO, type Track } from '@altf1/shared';
import { MONACO_CITY, MONACO_TUNNELS } from '../../themes/monacoLayout';
import { COMMON, PropSet } from './kit';
import { addPits, GARAGES } from './monacoPits';
import { addTunnel } from './monacoTunnel';
import { prism, type CircuitProps } from './solids';

/** Monaco with its pit lane, built once: its garages stand along it in every mode. */
let pits: Track | null = null;
const withPits = (): Track => (pits ??= buildTrack(MONACO, { pitLane: true }));

const mean = (values: readonly number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * Monaco: the pits between the start straight and their red lane, facing the harbour
 * (`monacoPits.ts`), and the tunnel from under the Fairmont to the harbour (`monacoTunnel.ts`).
 */
export const MONACO_PROPS: CircuitProps = {
  finishes: {
    ...COMMON,
    // The pits.
    apron: { pattern: 'concrete', color: '#b3aaa0', roughness: 0.9 },
    yellow: { color: '#f2b01e', roughness: 0.7 },
    chequer: { color: '#101113', roughness: 0.7 },
    walkway: { pattern: 'concrete', color: '#8d665d', roughness: 0.9 },
    terrace: { pattern: 'concrete', color: '#d8d2c6', roughness: 0.9 },
    garageFloor: { color: '#c3c6c8', roughness: 0.35 },
    cabin: { pattern: 'panels', color: '#e9ebec', tile: 2.4, roughness: 0.55 },
    bandGrey: { color: '#4b535c', roughness: 0.5 },
    steelGrey: { color: '#8e959b', roughness: 0.45, metallic: 0.4 },
    board: { color: '#16181c', roughness: 0.5 },
    rail: { color: '#14254f', roughness: 0.5 },
    awning: { color: '#cf2430', roughness: 0.7 },
    roof: { pattern: 'panels', color: '#eef0f0', tile: 1.2, roughness: 0.6 },
    pitGlass: { pattern: 'glass', color: '#56707e', tile: 4.8, roughness: 0.08, metallic: 0.5 },
    stripLamp: { color: '#fdfdf6', glow: 1 },
    // The tunnel.
    tunnelTiles: { pattern: 'panels', color: '#d9d0ba', tile: 1.1, roughness: 0.35 },
    tunnelSkirt: { color: '#57534c', roughness: 0.8 },
    tunnelCeiling: { pattern: 'concrete', color: '#d9d3c8', roughness: 0.9 },
    tunnelStone: { pattern: 'concrete', color: '#d6cebd', roughness: 0.9 },
    lampWarm: { color: '#ffc163', glow: 1 },
    lampWhite: { color: '#f3f7ff', glow: 1 },
    doorway: { color: '#1d1e20', roughness: 0.6 },
    orange: { color: '#e4561b', roughness: 0.6 },
    fairmont: { pattern: 'panels', color: '#d3c7b0', tile: 7, roughness: 0.8 },
    hotelFront: { pattern: 'windows', color: '#ddd3bf', accent: '#ffffff', roughness: 0.6 },
    windowGlass: { pattern: 'glass', color: '#5b7f92', roughness: 0.08, metallic: 0.5 },
    terraceGlass: { color: '#a9ccd6', alpha: 0.45, roughness: 0.1 },
    hoarding: { color: '#7fa6c4', roughness: 0.6 },
    stone: { pattern: 'brick', color: '#b9a886', tile: 7, roughness: 0.95 },
  },
  kerbs: ['#e10600', '#f4f4f4'],
  pitLane: { floor: '#74554d', garages: GARAGES, track: withPits },
  build(track) {
    const set = new PropSet();
    addPits(set, withPits());
    const span = MONACO_TUNNELS.find((t) => t.gallery)!;
    addTunnel(set, track, span);

    // The hotel and the flats over it, on its roof.
    for (const { points, height, base } of MONACO_CITY.filter((b) => b.base > 0)) {
      const at = { x: mean(points.map((p) => p.x)), z: mean(points.map((p) => p.z)) };
      const road = locateOnTrack(track, at);
      if (road.distance < span.from * track.length) continue;
      const ring = points.map((p): [number, number] => [p.x - at.x, p.z - at.z]);
      const front = prism('hotelFront', ring, 0, height, 'white');
      set.put({ at, yaw: 0, level: road.height + base }, [front], [8, -4, 4]);
    }
    return set;
  },
};
