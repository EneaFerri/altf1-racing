import type { SegmentGrid } from '../math/SegmentGrid';
import type { Vec2 } from '../math/vec2';

export type TrackSide = 'left' | 'right';
export type KerbKind = 'none' | 'low' | 'high';
/** What lies between the asphalt and the wall. */
export type RunoffKind = 'grass' | 'gravel' | 'asphalt';
/** The two roads where a circuit crosses over itself: its bridge, and the road under it. */
export type CrossingLevel = 'over' | 'under';
/** What a wheel can be on. Effects per surface live in config/surfaces.ts. */
export type Surface = 'asphalt' | 'kerb' | 'highKerb' | 'grass' | 'gravel';

/** A spline control point with the asphalt width there; width is blended smoothly between points. */
export interface TrackPoint {
  readonly at: Vec2;
  /** Full asphalt width (m), at least the track's minimum width (minShortcutWidth on a branch). */
  readonly width: number;
  /**
   * Height of the road here (m). Left out on flat tracks: every track but Monaco (Phase 3,
   * 01_docs/elevation.md). Interpolated smoothly between points.
   */
  readonly height?: number;
}

/**
 * An alternative road between two control points of the main loop (e.g. a shortcut): the cars may
 * take either. `points` lie strictly between `fromPoint` and `toPoint` (fromPoint < toPoint).
 */
export interface TrackBranch {
  readonly fromPoint: number;
  readonly toPoint: number;
  readonly points: readonly TrackPoint[];
}

/**
 * A real circuit's pit lane (Phase 4: drivable in the Grand Prix only; generated from OSM by
 * 01_tools/openf1, see 01_docs/pitlane.md). A road leaving the main loop after `fromPoint` and
 * rejoining it before `toPoint`; it may cross the start line (then `fromPoint` > `toPoint`).
 * Positions along it are metres along its centreline (the polyline from `fromPoint` through
 * `points` to `toPoint`): unambiguous even where it runs across the lap (Monaco's entry).
 */
export interface PitLaneDefinition {
  /** The side of the track it lies on. */
  readonly side: TrackSide;
  /** Its garages stand between it and the track, facing away from it (Monaco's); left out: beyond it. */
  readonly garagesInside?: boolean;
  /** Main-loop control points it leaves after and rejoins before. */
  readonly fromPoint: number;
  readonly toPoint: number;
  /** Its centreline between them, in driving order; `width` = the lane's. */
  readonly points: readonly TrackPoint[];
  /** The speed-limited stretch, between the pit entry and exit lines (m along the lane). */
  readonly limit: { readonly from: number; readonly to: number };
  /** Speed limit there (m/s). */
  readonly speedLimit: number;
  /** Each player's box, in order (m along the lane, inside `limit`). */
  readonly boxes: readonly number[];
}

/** A stretch of the main loop, from one of its control points to another. */
export interface PointRange {
  readonly fromPoint: number;
  readonly toPoint: number;
}

/** Hand-authored track data. Compiled into a `Track` by `buildTrack`. See 01_docs/track.md. */
export interface TrackDefinition {
  readonly name: string;
  /** Control points of a closed spline, in driving order. */
  readonly points: readonly TrackPoint[];
  /** Distance from the asphalt edge to the wall (m), without `runoffs`. */
  readonly runoffWidth: number;
  /** Low kerbs only in corners (default), or along both edges of the whole track. */
  readonly kerbs?: 'corners' | 'everywhere';
  /** Ranges of control points whose corners get high kerbs on the inside. */
  readonly highKerbs: readonly PointRange[];
  /**
   * The real circuit's own low kerbs, side by side with it (Jeddah's), instead of on both sides of
   * every corner; a stretch may run over the line. See 01_docs/track.md#real-kerbs.
   */
  readonly kerbStretches?: Readonly<Record<TrackSide, readonly PointRange[]>>;
  /** Alternative roads; see 01_docs/track.md#branches. */
  readonly branches?: readonly TrackBranch[];
  /**
   * Narrowest allowed asphalt (m). Imaginary tracks leave it out (TRACK_RULES.minWidth); real
   * circuits declare their own, since their widths come from real data (see 01_docs/circuits.md).
   */
  readonly minWidth?: number;
  /**
   * Control points where each timing sector but the last ends, in order (TRACK_RULES.sectorCount − 1
   * of them). Left out: sectors of equal length. Real circuits use their real sector positions.
   */
  readonly sectorPoints?: readonly number[];
  /**
   * Where a kerb counts across the edge: from `inset` inside it to `outset` outside it (m).
   * Left out: TRACK_RULES.kerbInset / kerbOutset. Real circuits use wider kerbs.
   */
  readonly kerbBand?: { readonly inset: number; readonly outset: number };
  /** Real circuits: the pit lane (only the Grand Prix drives it; elsewhere it is scenery). */
  readonly pitLane?: PitLaneDefinition;
  /**
   * The real circuit's own run-offs, side by side with it: what they are made of and where the
   * barrier stands, stretch by stretch. Every real circuit has them; without, `runoffWidth` m of
   * grass all round, with gravel traps outside the tight corners. See 01_docs/track.md#real-run-offs.
   */
  readonly runoffs?: Readonly<Record<TrackSide, readonly RunoffStretch[]>>;
  /**
   * The edges between the run-offs' bands move from one stretch's to the next one's as gradually as
   * the barrier, where the surfaces are the same, and on a corner's inside the barrier follows the
   * bend evenly (São Paulo's, Barcelona's…). Left out: the bands step. See
   * 01_docs/track.md#real-run-offs.
   */
  readonly gradedRunoffs?: boolean;
  /** Banked corners (Zandvoort's, Madrid's); see 01_docs/track.md#banking. Left out: the road is level across. */
  readonly banking?: readonly BankedCorner[];
  /**
   * Where the circuit crosses over itself on a bridge (Suzuka's figure of eight): the point where
   * its two roads cross; the higher one is the bridge. See 01_docs/track.md#crossings.
   */
  readonly crossing?: Vec2;
}

/** A band of the run-off along the track: what it is made of, and how wide it is (m). */
export interface RunoffBand {
  readonly kind: RunoffKind;
  readonly width: number;
}

/**
 * One side's run-off from control point `fromPoint` to the side's next stretch (the last one runs
 * over the line to the first): its bands from the road's edge out to the barrier, which stands where
 * they end, eased from one stretch to the next over TRACK_RULES.runoffEase.
 */
export interface RunoffStretch {
  readonly fromPoint: number;
  readonly bands: readonly RunoffBand[];
}

/**
 * A corner whose road is tilted towards its inside, from control point `fromPoint` to `toPoint` (in
 * driving order), eased in and out over TRACK_RULES.bankRamp inside its ends. The tilt grows steadily
 * across the road, from `bottom` at the inside edge to `top` at the outside one (degrees); the
 * centreline keeps its height. Beyond the outside edge the run-off is paved, up to the barrier.
 */
export interface BankedCorner {
  readonly fromPoint: number;
  readonly toPoint: number;
  /** The corner's inside: the low side. */
  readonly inside: TrackSide;
  readonly bottom: number;
  readonly top: number;
}

export interface TrackSample {
  readonly position: Vec2;
  /** Unit vector in the driving direction. */
  readonly tangent: Vec2;
  /** Unit vector to the right of the driving direction. */
  readonly normal: Vec2;
  /** Distance from the start line along the centreline (m). */
  readonly distance: number;
  /** Signed curvature (1/radius): positive = turning right. */
  readonly curvature: number;
  /** Half of the asphalt width here (m). */
  readonly halfWidth: number;
  /** Height of the road (m; 0 on a flat track). */
  readonly height: number;
  /** Slope along the driving direction (rise / run: + = uphill; 0 on a flat track). */
  readonly grade: number;
  /** Slope across the road on the centreline (rise / run: + = rising to the right; 0: not banked). */
  readonly bank: number;
  /** How much that slope grows per metre to the right (1/m; 0: not banked). See `bankRise`. */
  readonly bankCurve: number;
}

/** What lies on one side of the track, per sample. */
export interface TrackSideInfo {
  readonly kerb: readonly KerbKind[];
  /** The run-off's surface; with `bands`, the widest one's. */
  readonly runoff: readonly RunoffKind[];
  /** The run-off's bands per sample, from the edge out: only with `TrackDefinition.runoffs`. */
  readonly bands?: readonly (readonly RunoffBand[])[];
  /**
   * Run-off beyond `Track.runoffWidth` per sample (m; negative where it is narrower): only with
   * `TrackDefinition.runoffs` or at a crossing. See `runoffAt`.
   */
  readonly extraRunoff?: readonly number[];
}

/** A one-sided wall: collisions push only towards `normal` (which points at the track). */
export interface WallSegment {
  readonly a: Vec2;
  readonly b: Vec2;
  readonly normal: Vec2;
  /** The road it belongs to: -1 = main loop, else the index in `Track.routes`. */
  readonly route: number;
  /** Index of that road's sample the segment runs beside. */
  readonly sample: number;
  /** Main-loop progress (m from the start line) at that sample, e.g. to style walls by stretch. */
  readonly progress: number;
}

/** Where a route's branch runs: its own distances, and the main-loop distances it replaces. */
export interface BranchSpan {
  readonly from: number;
  readonly to: number;
  readonly mainFrom: number;
  readonly mainTo: number;
  /**
   * Main-loop progress at the route's own distance 0: 0 for a branch (its route starts on the
   * line); the pit lane's route starts where it rejoins, so it can cross the line.
   */
  readonly start: number;
  /** The main loop's length, to wrap progress over the line. */
  readonly mainLength: number;
}

/** The pit lane's rules on its route, in that route's own distances (m). See `PitLaneDefinition`. */
export interface PitLaneRules {
  /** The speed-limited stretch. */
  readonly limitFrom: number;
  readonly limitTo: number;
  /** Speed limit there (m/s). */
  readonly speedLimit: number;
  /** Each box, in order. */
  readonly boxes: readonly number[];
  /** The side of the track the lane is on: 1 = right, −1 = left. */
  readonly side: 1 | -1;
  /** The garages' side of the lane: 1 = right of its driving direction, −1 = left. */
  readonly garageSide: 1 | -1;
}

/**
 * A crossing (`TrackDefinition.crossing`): the track as a car on each of the two roads meets it,
 * without the other one's asphalt and walls near `center`. Which of the two a car is on is its
 * `CarState.level`, kept while it is within `radius` m of it (`roadOn`, `levelOf`).
 */
export interface Crossing extends Readonly<Record<CrossingLevel, Track>> {
  readonly center: Vec2;
  readonly radius: number;
  /** Main-loop samples of each road near the crossing, first to last in driving order. */
  readonly spans: Readonly<Record<CrossingLevel, readonly [first: number, last: number]>>;
}

/** Compiled, immutable track used by both Model and View. Static: never part of GameState. */
export interface Track {
  readonly name: string;
  /** Widest half-width anywhere on the track (m), for search radii. */
  readonly maxHalfWidth: number;
  /** True when its points have heights (Monaco): only then does the slope act. */
  readonly elevated: boolean;
  /** Run-off all round (m), where the circuit has not its real ones (`runoffAt`). */
  readonly runoffWidth: number;
  /** Widest run-off anywhere (m), for search radii: only where it isn't `runoffWidth` all round. */
  readonly maxRunoffWidth?: number;
  /** Its run-offs' bands widen and narrow gradually (`TrackDefinition.gradedRunoffs`). */
  readonly gradedRunoffs?: boolean;
  /** Kerb band across the edge (m): from `kerbInset` inside it to `kerbOutset` outside it. */
  readonly kerbInset: number;
  readonly kerbOutset: number;
  readonly length: number;
  /**
   * Main-loop progress (m from the start line) where each timing sector starts; the first is 0.
   * On a route it is the main loop's, since lap timing always runs on main-loop progress.
   */
  readonly sectorStarts: readonly number[];
  /** Closed loop: segment i goes from sample i to sample (i + 1) % n. Sample 0 is the start line. */
  readonly samples: readonly TrackSample[];
  readonly sides: Readonly<Record<TrackSide, TrackSideInfo>>;
  /** All walls the cars hit: with branches, the outline of every road together (see buildTrack). */
  readonly walls: readonly WallSegment[];
  readonly centerGrid: SegmentGrid;
  readonly wallGrid: SegmentGrid;
  /**
   * One complete loop per branch (the main loop with that branch instead of the stretch it skips),
   * used to locate cars on the branch and to plan a bot's line through it. Empty without branches.
   */
  readonly routes: readonly Track[];
  /** Where it crosses over itself; absent on every track but Suzuka. */
  readonly crossing?: Crossing;
  /** On a route: where its branch runs. Absent on the main loop. */
  readonly branch?: BranchSpan;
  /** On a route: true for the pit lane's (Phase 4, `buildTrack(…, { pitLane: true })`). */
  readonly pit?: boolean;
  /** On the pit lane's route: its speed limit and boxes. */
  readonly pitRules?: PitLaneRules;
}
