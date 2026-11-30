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
            return UserDefaults.standard.string(forKey: defaultsKey).flatMap(GraphicsQuality.init) ?? .high
        }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: defaultsKey) }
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
        case .balanced: "shadows to 150 m: a cooler Mac"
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
        case .high: 4
        case .balanced: 2
        }
    }
}
