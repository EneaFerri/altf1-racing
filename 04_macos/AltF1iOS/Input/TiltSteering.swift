import CoreMotion
import UIKit

/// Steering by tilting the device like a wheel held in landscape (I.1): the angle of gravity in
/// the screen's plane, so it works held upright or leaning back, and needs no calibration (level
/// is straight ahead). Polled once per tick; Core Motion fuses the gyroscope and accelerometer.
@MainActor
final class TiltSteering {
    /// Turned less than this (degrees) is straight ahead: hands are never perfectly still.
    private static let deadZoneDegrees = 2.0
    /// Gravity this little in the screen's plane (in g) means the device lies flat: no steering.
    private static let flatBelow = 0.2

    /// One motion manager for the app, as Core Motion asks.
    private static let manager = CMMotionManager()

    /// Whether the device can tell its tilt (no: the Simulator).
    static var available: Bool { manager.isDeviceMotionAvailable }

    private var running = false
    private var fullLockDegrees = TiltSensitivity.medium.fullLockDegrees

    /// Starts reading the tilt when the player steers by tilting.
    func start() {
        guard !running, ControlSettings.steering == .tilt, Self.available else { return }
        fullLockDegrees = ControlSettings.sensitivity.fullLockDegrees
        Self.manager.deviceMotionUpdateInterval = 1.0 / 120
        Self.manager.startDeviceMotionUpdates()
        running = true
    }

    func stop() {
        guard running else { return }
        Self.manager.stopDeviceMotionUpdates()
        running = false
    }

    /// −1 (full left) … 1 (full right); nil when not steering by tilt.
    func steer() -> Double? {
        guard running else { return nil }
        guard let g = Self.manager.deviceMotion?.gravity else { return 0 }
        guard (g.x * g.x + g.y * g.y).squareRoot() >= Self.flatBelow else { return 0 }
        // Gravity seen from the screen: its right is the device's +y with the Dynamic Island on the
        // right (landscape left), −y the other way round. Turning right lowers the right edge.
        let angle =
            Self.interfaceOrientation == .landscapeRight
            ? atan2(-g.y, -g.x) : atan2(g.y, g.x)
        let degrees = angle * 180 / .pi
        let past = max(abs(degrees) - Self.deadZoneDegrees, 0) / (fullLockDegrees - Self.deadZoneDegrees)
        return min(past, 1) * (degrees < 0 ? -1 : 1)
    }

    private static var interfaceOrientation: UIInterfaceOrientation {
        let scene = UIApplication.shared.connectedScenes.first { $0 is UIWindowScene } as? UIWindowScene
        return scene?.effectiveGeometry.interfaceOrientation ?? .landscapeLeft
    }
}
