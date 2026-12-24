import SwiftUI

/// A button of the race's touch controls: what it shows and the action it sends.
struct TouchAction: Identifiable {
    let title: String
    var systemImage: String?
    /// A tint for a button that stands for something coloured (a tyre compound).
    var tint: Color?
    let action: () -> Void

    var id: String { title }
}

/// The race's controls on iOS (I.1), over the 3D view and the HUD:
///
/// - **Pedals and steering**: the screen's halves, full height, so no thumb has to find a small
///   target: tilting steers, the left half brakes (pressed again once stopped it backs up), the
///   right half is the throttle. Steering by touch, the left half is split into steer left and
///   steer right, and the right half into brake and throttle. A glass mark shows each zone, lit
///   while held.
/// - **Buttons**, a column at the top of the right edge, clear of the HUD: pause, camera, look back
///   (held), reset. Few on screen, as the HIG asks; the rest is in the pause menu.
/// - **The moment's actions**, bottom centre (the Grand Prix's race distance, tyres in the box).
/// - **Pause**: the race stands still (single player); Resume, the moment's rows (end qualifying,
///   the bot's level, telemetry), the sound, Leave.
struct TouchControls: View {
    let controls: RaceControls
    let audio: CarAudio
    /// Single player: pausing stops the race. Online the race goes on behind the menu.
    let pauses: Bool
    /// The buttons of this moment, bottom centre.
    var actions: [TouchAction] = []
    /// Rows of the pause menu above Leave (end qualifying, the bot's level, the telemetry).
    var menu: [TouchAction] = []
    var leaveTitle = "Leave the race"

    @State private var held: Set<DriveControl> = []
    @State private var paused = false
    @State private var steering = ControlSettings.steering

    var body: some View {
        ZStack {
            zones
                .ignoresSafeArea()
            buttons
            if !actions.isEmpty && !paused {
                VStack {
                    Spacer()
                    actionBar
                }
                .padding(.bottom, 12)
            }
            if paused { pauseMenu }
        }
        .onChange(of: held) { _, now in controls.touched = now }
        .animation(.smooth(duration: 0.2), value: paused)
        // Thumbs at the screen's edges drive, they do not open Control Centre; the screen stays on
        // (tilting touches nothing); a call or the Home gesture pauses.
        .defersSystemGestures(on: .all)
        .persistentSystemOverlays(.hidden)
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if !paused { pause(true) }
        }
    }

    // MARK: Pedals and steering

    private var zones: some View {
        HStack(spacing: 0) {
            if steering == .touch {
                zone(.steerLeft, "arrowtriangle.left.fill", "")
                zone(.steerRight, "arrowtriangle.right.fill", "")
            } else {
                zone(.brake, "minus", "BRAKE")
            }
            if steering == .touch { zone(.brake, "minus", "BRAKE") }
            zone(.throttle, "plus", "THROTTLE")
        }
        .allowsHitTesting(!paused)
    }

    /// A full-height zone holding `control` while touched, its mark a little below the middle.
    private func zone(_ control: DriveControl, _ symbol: String, _ label: String) -> some View {
        let on = held.contains(control)
        return Color.clear
            .contentShape(.rect)
            .overlay {
                VStack(spacing: 4) {
                    Image(systemName: symbol).font(.system(size: 22, weight: .heavy))
                    if !label.isEmpty { Text(label).font(.system(size: 9, weight: .heavy)).tracking(1) }
                }
                .frame(width: 76, height: 76)
                .glassEffect(on ? .regular.tint(.altF1Red.opacity(0.6)) : .regular, in: .circle)
                .opacity(on ? 0.95 : 0.4)
                .scaleEffect(on ? 0.92 : 1)
                // A little below the middle: under the buttons, above the speed.
                .offset(y: 50)
                .allowsHitTesting(false)
            }
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in held.insert(control) }
                    .onEnded { _ in held.remove(control) }
            )
            .animation(.smooth(duration: 0.12), value: on)
            .accessibilityLabel(label.isEmpty ? (control == .steerLeft ? "Steer left" : "Steer right") : label.capitalized)
    }

    // MARK: Buttons

    private var buttons: some View {
        HStack {
            Spacer()
            VStack(spacing: 10) {
                round("pause.fill", "Pause") { pause(true) }
                round("video", "Camera") { controls.onAction(.toggleCamera) }
                lookBackButton
                round("arrow.counterclockwise", "Reset onto the track") { controls.requestReset() }
                Spacer()
            }
        }
        .padding(.top, 8)
        .padding(.trailing, 4)
        .opacity(paused ? 0 : 1)
    }

    private func round(_ symbol: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 44, height: 44)
        }
        .buttonStyle(.glass)
        .buttonBorderShape(.circle)
        .accessibilityLabel(label)
    }

    /// Look back while held, like Z.
    private var lookBackButton: some View {
        let on = held.contains(.lookBack)
        return Image(systemName: "arrow.uturn.backward")
            .font(.system(size: 17, weight: .semibold))
            .frame(width: 44, height: 44)
            .glassEffect(on ? .regular.tint(.altF1Red.opacity(0.6)).interactive() : .regular.interactive(), in: .circle)
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in held.insert(.lookBack) }
                    .onEnded { _ in held.remove(.lookBack) }
            )
            .accessibilityLabel("Look back")
            .accessibilityAddTraits(.isButton)
    }

    private var actionBar: some View {
        HStack(spacing: 8) {
            ForEach(actions) { action in
                Button(action: action.action) {
                    if let symbol = action.systemImage {
                        Label(action.title, systemImage: symbol).labelStyle(.iconOnly)
                    } else {
                        Text(action.title).fontWeight(.semibold)
                    }
                }
                .buttonStyle(.glass)
                .tint(action.tint)
                .controlSize(.large)
            }
        }
    }

    // MARK: Pause

    private var pauseMenu: some View {
        ZStack {
            Color.black.opacity(0.35).ignoresSafeArea()
            VStack(spacing: 12) {
                Text(pauses ? "PAUSED" : "MENU")
                    .font(.system(size: 13, weight: .heavy)).tracking(1.6).foregroundStyle(.secondary)
                Button { pause(false) } label: { Text("Resume").frame(maxWidth: .infinity) }
                    .buttonStyle(.glassProminent)
                    .tint(.altF1Red)
                ForEach(menu) { row in
                    Button {
                        pause(false)
                        row.action()
                    } label: { Text(row.title).frame(maxWidth: .infinity) }
                    .buttonStyle(.glass)
                }
                // Switched in place: the menu stays.
                Button { controls.onAction(.toggleSound) } label: {
                    Label(audio.on ? "Sound on" : "Sound off", systemImage: audio.on ? "speaker.wave.2.fill" : "speaker.slash.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.glass)
                Button(role: .destructive) {
                    pause(false)
                    controls.onAction(.backToMenu)
                } label: { Text(leaveTitle).frame(maxWidth: .infinity) }
                .buttonStyle(.glass)
            }
            .controlSize(.large)
            .frame(width: 280)
            .padding(24)
            .glassEffect(.regular, in: .rect(cornerRadius: 28))
        }
        .transition(.opacity)
    }

    /// Opens or closes the pause menu; the pedals let go, the race stands still if it can.
    private func pause(_ on: Bool) {
        paused = on
        held.removeAll()
        guard pauses else { return }
        controls.paused = on
        if on { audio.silence() }
    }
}
