// swift-tools-version: 6.2
import PackageDescription

/// The game's model in Swift: a 1:1 port of `01_packages/shared` (01_docs/macos.md), and its sound
/// (`AltF1Audio`): a 1:1 port of `01_packages/audio` (01_docs/audio.md). Pure: no RealityKit,
/// AppKit, SwiftUI or AVFoundation, so it is tested with `swift test` and runs headless; the Mac and
/// the iOS app (I.1) share it.
let package = Package(
    name: "AltF1Core",
    platforms: [.macOS(.v26), .iOS(.v26)],
    products: [
        .library(name: "AltF1Core", targets: ["AltF1Core", "AltF1Audio"])
    ],
    targets: [
        .target(
            name: "AltF1Core",
            resources: [.copy("Resources/Circuits")],
            // The model runs every tick for ten cars and their bots: optimised even in Debug builds,
            // or a debugging session drops frames (measured in a Grand Prix: 79 → 97 fps).
            swiftSettings: [.unsafeFlags(["-O"], .when(configuration: .debug))]
        ),
        .target(
            name: "AltF1Audio",
            dependencies: ["AltF1Core"],
            // The synthesizer renders 48 000 samples a second on the audio thread: optimised in Debug too.
            swiftSettings: [.unsafeFlags(["-O"], .when(configuration: .debug))]
        ),
        .testTarget(
            name: "AltF1CoreTests",
            dependencies: ["AltF1Core", "AltF1Audio"],
            resources: [.copy("Fixtures")]
        ),
    ]
)
