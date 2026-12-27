import Foundation

/// How hard the race's 3D view works the GPU (Q, owner 2026-11-30: the Mac runs hot). High is the
/// look as it was; Balanced has lighter shadows, for a cooler Mac; Light is nearly the same picture for
/// less powerful Macs (owner, 2026-12-27). Chosen in the start menu, kept in `UserDefaults`.
enum GraphicsQuality: String, CaseIterable, Hashable {
    case high
    case balanced
    case light

    private static let defaultsKey = "altf1.quality"

    /// The one chosen in the start menu (Debug: `ALTF1_QUALITY=high|balanced|light` wins).
    static var current: GraphicsQuality {
        get {
            #if DEBUG
                if let dev = DevOptions.quality { return dev }
            #endif
            return UserDefaults.standard.string(forKey: defaultsKey).flatMap(GraphicsQuality.init) ?? .high
        }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: defaultsKey) }
    }

    var name: String {
        switch self {
        case .high: "High"
        case .balanced: "Balanced"
        case .light: "Light"
        }
    }

    var detail: String {
        switch self {
        case .high: "shadows everywhere in view"
        case .balanced: "shadows to 150 m: a cooler Mac"
        case .light: "60 fps, a little softer: less powerful Macs"
        }
    }

    /// How much of the film pass is drawn (`RaceFilm`).
    var film: RaceFilm.Level {
        switch self {
        case .high: .full
        case .balanced, .light: .light
        }
    }

    /// Grass blades in each tuft beside the road (`Turf`).
    var blades: Int {
        switch self {
        case .high: 170
        case .balanced: 80
        case .light: 50
        }
    }

    /// The lifelike sky's cube map: pixels along each side of its faces.
    var skySize: Int {
        switch self {
        case .high: 2048
        case .balanced, .light: 1024
        }
    }

    /// How far from the camera the sun's shadows reach (m).
    var shadowDistance: Float {
        switch self {
        case .high: 300
        case .balanced, .light: 150
        }
    }

    /// The sun's shadow cascades (macOS 27): each one more pass drawing the scene from the sun.
    var shadowCascades: Int {
        switch self {
        case .high: 3
        case .balanced, .light: 2
        }
    }

    /// The scene's pixels per point of the screen; nil: the screen's own (2 on Retina). The HUD is
    /// always drawn at the screen's.
    var renderScale: CGFloat? {
        switch self {
        case .high, .balanced: nil
        case .light: 1.5
        }
    }

    /// Frames a second at most; nil: as many as the display shows (120 on ProMotion).
    var frameRate: Double? {
        switch self {
        case .high, .balanced: nil
        case .light: 60
        }
    }

    /// How near a block of the crowd has all its limbs, and how far it is drawn at all (m).
    var crowdReach: (closeUp: Float, sight: Float) {
        switch self {
        case .high, .balanced: (65, 420)
        case .light: (40, 300)
        }
    }
}
