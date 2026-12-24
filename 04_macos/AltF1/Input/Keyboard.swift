#if os(macOS)
    import AltF1Core
    import AppKit

    /// The race's keys (the web's `controller/bindings.ts`), physical so WASD works on any layout.
    enum DriveKeys {
        static let controls: [UInt16: DriveControl] = [
            KeyCode.w: .throttle,
            KeyCode.space: .brake,
            KeyCode.s: .reverse,
            KeyCode.a: .steerLeft,
            KeyCode.d: .steerRight,
            KeyCode.z: .lookBack,
        ]
        /// Put back on the track.
        static let reset: Set<UInt16> = [KeyCode.r]
    }

    extension RaceAction {
        static func of(_ code: UInt16) -> RaceAction? {
            switch code {
            case KeyCode.v: .toggleCamera
            case KeyCode.f3: .toggleDebug
            case KeyCode.b: .cycleBot
            case KeyCode.m: .toggleSound
            case KeyCode.returnKey, KeyCode.keypadEnter: .confirm
            case KeyCode.digit1, KeyCode.keypad1: .choice(1)
            case KeyCode.digit2, KeyCode.keypad2: .choice(2)
            case KeyCode.digit3, KeyCode.keypad3: .choice(3)
            case KeyCode.digit4, KeyCode.keypad4: .choice(4)
            case KeyCode.arrowLeft, KeyCode.minus, KeyCode.keypadMinus: .lapsDown
            case KeyCode.arrowRight, KeyCode.equal, KeyCode.keypadPlus: .lapsUp
            case KeyCode.escape: .backToMenu
            default: nil
            }
        }
    }

    /// The Mac's keyboard feeding the race's controls: held keys, R, and the actions' keys.
    @MainActor
    final class Keyboard {
        private unowned let controls: RaceControls
        private var heldKeys: Set<UInt16> = []
        private var monitor: Any?
        private var resignObserver: NSObjectProtocol?

        init(controls: RaceControls) {
            self.controls = controls
        }

        /// The controls whose keys are down.
        var held: Set<DriveControl> { Set(heldKeys.compactMap { DriveKeys.controls[$0] }) }

        func start() {
            guard monitor == nil else { return }
            monitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp]) { [weak self] event in
                guard let self else { return event }
                return self.handle(event) ? nil : event
            }
            // A key held while the window loses focus would stay down for ever.
            resignObserver = NotificationCenter.default.addObserver(
                forName: NSApplication.didResignActiveNotification, object: nil, queue: .main
            ) { [weak self] _ in
                MainActor.assumeIsolated { self?.heldKeys.removeAll() }
            }
        }

        func stop() {
            if let monitor { NSEvent.removeMonitor(monitor) }
            if let resignObserver { NotificationCenter.default.removeObserver(resignObserver) }
            monitor = nil
            resignObserver = nil
            heldKeys.removeAll()
        }

        private func handle(_ event: NSEvent) -> Bool {
            let code = event.keyCode
            if event.type == .keyUp {
                heldKeys.remove(code)
                return DriveKeys.controls[code] != nil
            }
            if DriveKeys.controls[code] != nil {
                heldKeys.insert(code)
                return true
            }
            if DriveKeys.reset.contains(code) {
                if !event.isARepeat { controls.requestReset() }
                return true
            }
            if let action = RaceAction.of(code) {
                if !event.isARepeat { controls.onAction(action) }
                return true
            }
            return false
        }
    }
#endif
