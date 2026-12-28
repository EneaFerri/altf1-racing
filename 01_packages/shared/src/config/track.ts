/** Rules used when compiling a TrackDefinition. Documented in 01_docs/track.md. */
export const TRACK_RULES = {
  /** Narrowest allowed asphalt (m): twice the original 12 m, so cars always have room. */
  minWidth: 24,
  /** Narrowest allowed asphalt on a branch (m): shortcuts may be tight, the main loop may not. */
  minShortcutWidth: 14,
  /** Distance between centreline samples (m). */
  sampleSpacing: 2,
  /** Corners tighter than this curvature (1/radius) get low kerbs on both sides. */
  kerbMinCurvature: 1 / 110,
  /** Kerbs are extended this far before and after the corner (m). */
  kerbExtension: 8,
  /** Corners tighter than this get a gravel trap on the outside instead of grass. */
  gravelMinCurvature: 1 / 45,
  /** Gravel starts this far before the corner and runs this far after it (m). */
  gravelBefore: 6,
  gravelAfter: 36,
  /** Kerb band: from `inset` inside the track edge to `outset` outside it (m). */
  kerbInset: 0.6,
  kerbOutset: 1.0,
  /** High kerbs are placed on samples curving more than this (1/m). */
  highKerbMinCurvature: 1 / 300,
  /**
   * Real run-offs (`TrackDefinition.runoffs`): the barrier moves from one stretch's distance to the
   * next one's over `runoffEase` m; on a corner's inside it stays within `insideRunoffShare` of the
   * radius from the centreline (it never folds), but never below `insideRunoffMin` m, opening again
   * at 45°. With `gradedRunoffs` that limit is evened out over `insideRunoffEase` m.
   */
  runoffEase: 16,
  insideRunoffEase: 24,
  insideRunoffShare: 0.75,
  insideRunoffMin: 1,
  /**
   * Where a circuit crosses over itself (`TrackDefinition.crossing`, Suzuka): cars within
   * `crossingRadius` m of it are on one of the two roads, its bridge or the one under it
   * (`CarState.level`). The run-off narrows to `crossingRunoff` m there, between the bridge's
   * walls, eased in and out over `crossingRamp` m; `crossingReach` m beyond the radius each road
   * is still left out of the other's view (its own surfaces and walls: the longest search).
   */
  crossingRadius: 40,
  crossingRunoff: 2.5,
  crossingRamp: 30,
  crossingReach: 40,
  /**
   * A banked corner (`TrackDefinition.banking`, Zandvoort) tilts and levels out over `bankRamp` m at
   * its ends; past the road's edges the tilt fades to level ground over `bankFade` m.
   */
  bankRamp: 45,
  bankFade: 3,
  /** A pit lane is level with the road where it crosses its run-off, then its own height again (m). */
  laneLevelFade: 40,
  /**
   * The steepest a pit lane gets, unless the road it runs in is steeper: a step between two
   * stretches of road beside it becomes a ramp.
   */
  laneMaxGrade: 0.15,
  /** Timing sectors per lap, of equal length along the centreline; they double as checkpoints. */
  sectorCount: 3,
} as const;
