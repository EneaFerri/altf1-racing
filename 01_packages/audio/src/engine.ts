import type { GearboxParams } from './params';

/**
 * The gear for `speed` (m/s), from the one engaged (1-based): up past `upshiftAt` of its top
 * speed, down below `downshiftAt` of the lower gear's, so it never hunts between two.
 */
export function gearFor(speed: number, gear: number, params: GearboxParams): number {
  const tops = params.gearTopSpeeds;
  let g = Math.min(Math.max(gear, 1), tops.length);
  while (g < tops.length && speed > tops[g - 1]! * params.upshiftAt) g++;
  while (g > 1 && speed < tops[g - 2]! * params.downshiftAt) g--;
  return g;
}

/**
 * The engine's revs in `gear` at `speed` (m/s) with `throttle` (0..1): the wheels' revs, never
 * below idle; at walking speed the clutch lets the throttle rev it towards `launchRpm`.
 */
export function engineRpm(
  speed: number,
  gear: number,
  throttle: number,
  params: GearboxParams,
): number {
  const top = params.gearTopSpeeds[gear - 1] ?? params.gearTopSpeeds[0]!;
  const wheels = (params.maxRpm * speed) / top;
  const clutch = params.idleRpm + (params.launchRpm - params.idleRpm) * throttle;
  return Math.min(Math.max(wheels, gear === 1 ? clutch : params.idleRpm), params.maxRpm);
}
