import { CAR_WHEELS } from '../config/car';
import { toWorld } from '../math/vec2';
import type { CarState } from '../sim/car';
import { beyondTrackEdge, roadOn } from '../track/query';
import type { Track } from '../track/types';

/**
 * Whether `car` is completely off the track: all four wheels beyond its edge (kerbs count as
 * track). The Grand Prix counts each time a player gets there (`GRAND_PRIX.penalties`).
 */
export function fullyOffTrack(track: Track, car: CarState): boolean {
  const road = roadOn(track, car.level);
  return CAR_WHEELS.every(({ ahead, side }) =>
    beyondTrackEdge(road, toWorld(car.position, car.heading, ahead, side)),
  );
}
