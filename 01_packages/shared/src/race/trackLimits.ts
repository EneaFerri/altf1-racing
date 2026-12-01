import { CAR_WHEELS } from '../config/car';
import { toWorld } from '../math/vec2';
import type { CarState } from '../sim/car';
import { beyondTrackEdge } from '../track/query';
import type { Track } from '../track/types';

/**
 * Whether `car` is completely off the track: all four wheels beyond its edge (kerbs count as
 * track). The Grand Prix counts each time a player gets there (`GRAND_PRIX.penalties`).
 */
export function fullyOffTrack(track: Track, car: CarState): boolean {
  return CAR_WHEELS.every(({ ahead, side }) =>
    beyondTrackEdge(track, toWorld(car.position, car.heading, ahead, side)),
  );
}
