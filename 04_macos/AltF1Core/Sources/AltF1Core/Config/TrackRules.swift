/// Rules used when compiling a `TrackDefinition` (`config/track.ts`, 01_docs/track.md).
public enum TrackRules {
    /// Narrowest allowed asphalt (m).
    public static let minWidth: Double = 24
    /// Narrowest allowed asphalt on a branch (m).
    public static let minShortcutWidth: Double = 14
    /// Distance between centreline samples (m).
    public static let sampleSpacing: Double = 2
    /// Corners tighter than this curvature (1/radius) get low kerbs on both sides.
    public static let kerbMinCurvature: Double = 1.0 / 110
    /// Kerbs are extended this far before and after the corner (m).
    public static let kerbExtension: Double = 8
    /// Corners tighter than this get a gravel trap on the outside instead of grass.
    public static let gravelMinCurvature: Double = 1.0 / 45
    /// Gravel starts this far before the corner and runs this far after it (m).
    public static let gravelBefore: Double = 6
    public static let gravelAfter: Double = 36
    /// Kerb band: from `inset` inside the track edge to `outset` outside it (m).
    public static let kerbInset: Double = 0.6
    public static let kerbOutset: Double = 1.0
    /// High kerbs are placed on samples curving more than this (1/m).
    public static let highKerbMinCurvature: Double = 1.0 / 300
    /// Real run-offs (`TrackDefinition.runoffs`): the barrier moves from one stretch's distance to the
    /// next one's over `runoffEase` m; on a corner's inside it stays within `insideRunoffShare` of the
    /// radius from the centreline (it never folds), but never below `insideRunoffMin` m, opening
    /// again at 45°.
    public static let runoffEase: Double = 16
    /// With `gradedRunoffs`, that limit is evened out over this much (m).
    public static let insideRunoffEase: Double = 24
    public static let insideRunoffShare: Double = 0.75
    public static let insideRunoffMin: Double = 1
    /// Where a circuit crosses over itself (`TrackDefinition.crossing`, Suzuka): cars within
    /// `crossingRadius` m of it are on one of the two roads (`CarState.level`). The run-off narrows
    /// to `crossingRunoff` m there, eased over `crossingRamp`; each road is left out of the
    /// other's view `crossingReach` m beyond the radius too.
    public static let crossingRadius: Double = 40
    public static let crossingRunoff: Double = 2.5
    public static let crossingRamp: Double = 30
    public static let crossingReach: Double = 40
    /// A banked corner (`TrackDefinition.banking`, Zandvoort) tilts and levels out over `bankRamp` m
    /// at its ends; past the road's edges the tilt fades to level ground over `bankFade` m.
    public static let bankRamp: Double = 45
    public static let bankFade: Double = 3
    /// A pit lane is level with the road where it crosses its run-off, then its own height again (m).
    public static let laneLevelFade: Double = 40
    /// The steepest a pit lane gets, unless the road it runs in is steeper: a step between two
    /// stretches of road beside it becomes a ramp.
    public static let laneMaxGrade: Double = 0.15
    /// Timing sectors per lap; they double as checkpoints.
    public static let sectorCount = 3
}
