# iOS app (Phase I)

The macOS app on iPhone and iPad (owner, 2026-12-10: "following Apple's Human Interface Guidelines
for iOS, steering with the gyroscope; reuse the Swift game for macOS"). Why it is built this way:
[decisions.md](decisions.md) (2026-12-10). Steps: [roadmap.md](roadmap.md#i--ios-app-owner-2026-12-10).

## Layout

One Xcode project (`04_macos/AltF1.xcodeproj`), a second app target **AltF1 iOS** beside the Mac's
**AltF1**. Both compile the same `AltF1/` folder and link the same `AltF1Core` package (the model,
the bots, the Grand Prix, the sound): the game is one code base. iOS adds:

```
04_macos/
  AltF1iOS/                 iOS only (a synchronized folder of the iOS target alone)
    Input/  `TiltSteering` (Core Motion: the device's tilt → steer), `ControlSettings` (steering
            Tilt / Touch, tilt sensitivity; `UserDefaults`)
    UI/     `TouchControls` (pedal and steering zones, the buttons, the pause menu),
            `GrandPrixTouch` (the Grand Prix's keys as buttons, by phase)
```

What differs inside `AltF1/` is behind `#if os(macOS)` / `#if os(iOS)`, kept small:

- `App/Platform.swift`: `PlatformColor` (`NSColor` / `UIColor`, RealityKit's colours), `onPhone`
  (the condensed HUD), `besideGrandPrixPanel()`.
- `Input/RaceControls.swift` (shared): the race's controls, whatever the device: held controls
  (`DriveControl`) → one `InputCommand` per tick, actions (`RaceAction`), reset, the tyre choice,
  pause. The Mac's `Keyboard` (Mac only) and iOS's touch zones and tilt feed it. Sessions own one
  (`session.controls`; was `session.keyboard`). `keyHint(mac, touch:)`: a hint naming keys on the
  Mac, the touch words (often none) on iOS.
- `RaceViewport`: `NSViewRepresentable` on the Mac, `UIViewRepresentable` on iOS (an `ARView` with
  `cameraMode: .nonAR`, no AR session: the same scene, no camera).
- `SoundOutput`: on iOS an **ambient** audio session (mixes with music, the silent switch mutes
  it), paused in the background and started again after an interruption.
- The safety car's lettering is drawn with UIKit on iOS (AppKit on the Mac).
- iOS 27's RealityKit has no `SamplingQuality.high` for the sky's light: `.normal`.

Settings: iPhone and iPad, iOS 26+, **landscape only** (left and right), full screen, no status
bar, dark; the Mac's `AltF1Info.plist` (plain `ws://`) plus a local-network usage text for the
multiplayer server. Same bundle id as the Mac (`com.altf1.racing`: one app on the store).

## Controls (I.1)

Following the HIG for games: big targets where the thumbs rest, few buttons on screen, no
keyboard words, a pause, motion with a touch alternative.

- **Steering by tilt** (default where the device has motion sensors): the device held in landscape
  is turned like a wheel. `TiltSteering` reads Core Motion's fused gravity once per tick and takes
  its angle **in the screen's plane**, so it works upright or leaning back and needs no
  calibration: level is straight ahead. 2° dead zone; full lock at 40° / 30° / 22° (sensitivity
  Low / Medium / High, Medium by default). Flat on a table (under 0.2 g in the screen's plane): no
  steering. Both landscape orientations (`effectiveGeometry.interfaceOrientation`).
- **Pedals**: the screen's halves, full height: left brakes, right is the throttle. The touch
  brake has no reverse beside it: pressed again once stopped (under 0.5 m/s) it backs up, as the
  Mac's S does. A glass mark shows each zone, lit while held.
- **Steering by touch** (Controls → Steering: Touch; the only one in the Simulator or without
  sensors): the left half is split into steer left / steer right, the right half into brake /
  throttle.
- **Buttons**, a column at the top of the right edge (44 pt, Liquid Glass): pause, camera (V), look
  back (held, Z), reset onto the track (R).
- **Pause** (single player: the race stands still and goes quiet; online the race goes on behind
  the menu): Resume, the moment's rows (Test: the bot's level, telemetry; online practice:
  telemetry; the Grand Prix's manager: end qualifying / end the race), Sound on/off, Leave.
  Leaving the app (Home, a call) opens it.
- **The Grand Prix's buttons**, bottom centre (`GrandPrixTouch`), what the Mac does with Enter,
  1–4, ←/→: online lobby (manager) Dry / Rain / Variable and Start the GP; the grid 4 / 8 / 12 laps
  and Other (then −, _N_ laps · start, +); stopped in the box Soft / Medium / Inter / Wet.
- During a race: edge gestures deferred (a thumb at the edge drives, it does not open Control
  Centre), the Home indicator hidden, the screen kept awake.

Menus: every list menu has a Back button in its title (the Mac's Esc); rows are tapped; on an
iPhone in landscape the card is smaller (4 rows before it scrolls, rows ≥ 44 pt). The nickname
screen has a Join button and plain address / nickname keyboards. **Controls** in the start menu:
Steering (Tilt / Touch) and Tilt sensitivity, switched in place. **Quality** defaults to Balanced
on iOS (battery and heat).

## The HUD on an iPhone

The landscape screen is ~400 pt tall, so (`onPhone`): the minimap 110 pt, no legend; the Grand
Prix's panel a TV-style tower (the leader and the two places either side of the player's); the
timing strip in two short lines (lap and time; last and best), no sector table and no slipstream;
in a Grand Prix the strip right of the panel. The iPad keeps the Mac's HUD (the strip right of the
panel too). Measured in the Simulator (iPhone 18 Pro, Monza, Test): 60 fps, 60 ticks a second.

## Building and running

```
xcodebuild -project 04_macos/AltF1.xcodeproj -scheme "AltF1 iOS" -destination 'platform=iOS Simulator,name=iPhone 18 Pro' build
```

Schemes: **AltF1 iOS** (Debug) and **AltF1 iOS Play** (Release, to play, as on the Mac). On a
real device: open the project, pick the AltF1 iOS target → Signing & Capabilities → your team
(the project sets none), then run on the iPhone. The dev options (`ALTF1_START`, `ALTF1_AUTOPILOT`,
`ALTF1_SNAPSHOTS`…, [macos.md](macos.md#dev-options)) work in the Simulator through
`SIMCTL_CHILD_ALTF1_…` with `xcrun simctl launch`; `ALTF1_QUIT` is the Mac's only.

## Not yet (next steps)

- I.2 game controllers (`GCController`: MFi, Xbox, PlayStation) and a hardware keyboard on iPad.
- I.3 haptics (crashes, kerbs, the lights going out).
- The [lifelike look](macos.md#lifelike), every circuit's since X.10, on a real device: in the Simulator the road and part of the
  car are missing for the first seconds of the first race, while its shaders compile.
- Performance on real iPhones (only the Simulator measured), the app icon, the online track menu's
  record board (on touch a tap enters the first-selected circuit's room at once).
