import AltF1Core

/// What the driver holds down, whatever the device: the Mac's keys (`Keyboard`) or the iPhone's
/// touch zones (`TouchControls`, I.1).
enum DriveControl: Hashable {
    case throttle
    /// Held longer = harder braking.
    case brake
    /// Brakes while rolling forward, then drives backwards.
    case reverse
    case steerLeft
    case steerRight
    /// Look behind the car while held (view only).
    case lookBack
}

/// One-shot actions; they never reach the simulation.
enum RaceAction {
    case toggleCamera, toggleDebug, cycleBot, backToMenu
    /// M: the sound on or off (A.2).
    case toggleSound
    /// The Grand Prix's keys: Enter moves it on; 1–3 a race distance, 4 any other (then ←/→).
    case confirm, choice(Int), lapsDown, lapsUp
}

/// The race's controls (the web's `KeyboardController`): the held controls become one
/// `InputCommand` per tick, the held view controls are read per frame, actions go to `onAction`.
/// Fed by the Mac's keyboard, or on iOS by the touch zones and the tilt of the device. Lives while
/// the race is on screen.
@MainActor
final class RaceControls {
    /// Below this forward speed (m/s) a fresh press of the touch brake drives backwards.
    private static let touchReverseBelow = 0.5

    var onAction: (RaceAction) -> Void = { _ in }
    /// Held on the touch screen (iOS).
    var touched: Set<DriveControl> = []
    /// The single-player race stands still (iOS's pause): no ticks, no sound.
    var paused = false

    #if os(macOS)
        private lazy var keyboard = Keyboard(controls: self)
    #else
        /// Steering by tilting the device like a wheel (I.1), when chosen and the device has one.
        let tilt = TiltSteering()
    #endif

    private var resetPending = false
    /// A tyre compound chosen since the last sample (in the box, Grand Prix): sent for one tick.
    private var compoundPending: TyreCompound?
    /// The touch brake: held last tick, and whether this press drives backwards.
    private var touchBrakeHeld = false
    private var touchReversing = false

    func start() {
        #if os(macOS)
            keyboard.start()
        #else
            tilt.start()
        #endif
    }

    func stop() {
        #if os(macOS)
            keyboard.stop()
        #else
            tilt.stop()
        #endif
        touched.removeAll()
    }

    /// Put back on the track: delivered to the simulation for exactly one tick.
    func requestReset() {
        resetPending = true
    }

    /// The tyres to fit if stopped in the box (Grand Prix: keys 1 / 2), with the next tick's input.
    func chooseCompound(_ compound: TyreCompound) {
        compoundPending = compound
    }

    var lookBack: Bool { isHeld(.lookBack) }

    /// The player's intent for the next tick, for the player's `car` as it is now; the reset trigger
    /// is delivered once, then cleared.
    func sample(_ car: CarState?) -> InputCommand {
        let forwardSpeed = car.map { $0.velocity.dot(.forward($0.heading)) } ?? 0
        var steer = Double((isHeld(.steerRight) ? 1 : 0) - (isHeld(.steerLeft) ? 1 : 0))
        #if os(iOS)
            if steer == 0, let tilted = tilt.steer() { steer = tilted }
        #endif
        // The touch brake has no reverse beside it: pressed again once stopped, it backs up (as S does).
        let touchBrake = touched.contains(.brake)
        if touchBrake && !touchBrakeHeld { touchReversing = forwardSpeed < Self.touchReverseBelow }
        if !touchBrake { touchReversing = false }
        touchBrakeHeld = touchBrake
        let input = InputCommand(
            throttle: isHeld(.throttle) ? 1 : 0,
            brake: isHeldByKey(.brake) || (touchBrake && !touchReversing) ? 1 : 0,
            reverse: isHeld(.reverse) || touchReversing ? 1 : 0,
            steer: steer,
            reset: resetPending,
            compound: compoundPending)
        resetPending = false
        compoundPending = nil
        return input
    }

    private func isHeld(_ control: DriveControl) -> Bool {
        isHeldByKey(control) || touched.contains(control)
    }

    private func isHeldByKey(_ control: DriveControl) -> Bool {
        #if os(macOS)
            keyboard.held.contains(control)
        #else
            false
        #endif
    }
}

/// A hint naming the Mac's keys; on iOS the touch controls' own words (empty: the buttons say it).
func keyHint(_ mac: String, touch: String = "") -> String {
    #if os(iOS)
        touch
    #else
        mac
    #endif
}
