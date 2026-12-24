import Foundation

/// How the player steers on iOS (I.1).
enum SteeringMode: String, CaseIterable {
    /// Tilting the device like a steering wheel (the gyroscope and accelerometer, fused).
    case tilt
    /// Two touch zones on the left: steer left, steer right (no motion needed: accessibility, or a
    /// device without motion sensors).
    case touch

    var name: String {
        switch self {
        case .tilt: "Tilt"
        case .touch: "Touch"
        }
    }

    var detail: String {
        switch self {
        case .tilt: "turn the device like a wheel"
        case .touch: "left side: steer · right side: pedals"
        }
    }
}

/// How far the device turns for full lock.
enum TiltSensitivity: String, CaseIterable {
    case low, medium, high

    var name: String { rawValue.capitalized }

    /// The device's turn for full lock (degrees).
    var fullLockDegrees: Double {
        switch self {
        case .low: 40
        case .medium: 30
        case .high: 22
        }
    }
}

/// The iOS controls chosen in the start menu's Controls (I.1), kept in `UserDefaults`.
enum ControlSettings {
    private static let steeringKey = "altf1.ios.steering"
    private static let sensitivityKey = "altf1.ios.tiltSensitivity"

    /// Tilt where the device can tell (never in the Simulator), else touch.
    static var steering: SteeringMode {
        get {
            guard TiltSteering.available else { return .touch }
            return UserDefaults.standard.string(forKey: steeringKey).flatMap(SteeringMode.init) ?? .tilt
        }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: steeringKey) }
    }

    static var sensitivity: TiltSensitivity {
        get { UserDefaults.standard.string(forKey: sensitivityKey).flatMap(TiltSensitivity.init) ?? .medium }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: sensitivityKey) }
    }
}
