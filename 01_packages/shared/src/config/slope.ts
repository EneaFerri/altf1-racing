/**
 * Slopes (Phase 3, elevation: every circuit has its real heights; 01_docs/elevation.md). Along the car's
 * heading, a slope pushes it back uphill and on downhill by gravity × `factor` × grade. Owner's
 * choice: real, but not too strong. Editable live in the dev tuning panel (F2 → Slope).
 */
export interface SlopeParams {
  /** Gravity (m/s²). */
  gravity: number;
  /** Share of the real pull felt (0 = none, 1 = full gravity along the slope). */
  factor: number;
  /**
   * Banked corners (Zandvoort): how much harder the car turns towards the low side, per unit of slope
   * across the road (0.34 at 19°), and how much less towards the high one. The banking pushes the
   * tyres into the road and pulls the car in, so it corners faster.
   */
  bankTurn: number;
}

export const SLOPE_PARAMS: SlopeParams = {
  gravity: 9.81,
  factor: 0.5,
  bankTurn: 0.6,
};
