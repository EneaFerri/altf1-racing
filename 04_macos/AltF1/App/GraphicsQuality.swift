import Foundation

/// How hard the race's 3D view works the GPU (Q, owner 2026-11-30: the Mac runs hot). High is the
/// look as it was; Balanced has lighter shadows, for a cooler Mac. Chosen in the start menu, kept
/// in `UserDefaults`.
enum GraphicsQuality: String, CaseIterable, Hashable {
    case high
    case balanced

    private static let defaultsKey = "altf1.quality"

    /// The one chosen in the start menu (Debug: `ALTF1_QUALITY=high|balanced` wins).
    static var current: GraphicsQuality {
        get {
            #if DEBUG
                if let dev = DevOptions.quality { return dev }
            #endif
            return UserDefaults.standard.string(forKey: defaultsKey).flatMap(GraphicsQuality.init) ?? fallback
        }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: defaultsKey) }
    }

    /// Before any choice: High on the Mac; Balanced on iOS, where battery and heat matter more (I.1).
    private static var fallback: GraphicsQuality {
        #if os(iOS)
            .balanced
        #else
            .high
        #endif
    }

    var name: String {
        switch self {
        case .high: "High"
        case .balanced: "Balanced"
        }
    }

    var detail: String {
        switch self {
        case .high: "shadows everywhere in view"
        case .balanced:
            #if os(iOS)
                "shadows to 150 m: cooler, longer battery"
            #else
                "shadows to 150 m: a cooler Mac"
            #endif
        }
    }

    /// How much of the film pass is drawn (`RaceFilm`).
    var film: RaceFilm.Level {
        switch self {
        case .high: .full
        case .balanced: .light
        }
    }

    /// Grass blades in each tuft beside the road (`Turf`).
    var blades: Int {
        switch self {
        case .high: 170
        case .balanced: 80
        }
    }

    /// The lifelike sky's cube map: pixels along each side of its faces.
    var skySize: Int {
        switch self {
        case .high: 2048
        case .balanced: 1024
        }
    }

    /// How far from the camera the sun's shadows reach (m).
    var shadowDistance: Float {
        switch self {
        case .high: 300
        case .balanced: 150
        }
    }

    /// The sun's shadow cascades (macOS 27): each one more pass drawing the scene from the sun.
    var shadowCascades: Int {
        switch self {
        case .high: 3
        case .balanced: 2
        }
    }
}
