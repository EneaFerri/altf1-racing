import SwiftUI

/// AltF1 Racing for macOS and iOS: the web game ported to Swift (01_docs/macos.md, 01_docs/ios.md).
@main
struct AltF1App: App {
    var body: some Scene {
        #if os(macOS)
            WindowGroup {
                StartView()
                    .frame(minWidth: 1024, minHeight: 640)
                    .preferredColorScheme(.dark)
            }
            .windowStyle(.hiddenTitleBar)
            .defaultSize(width: 1440, height: 900)
        #else
            // Full screen in landscape (the Info.plist), no status bar: the game is the whole screen.
            WindowGroup {
                StartView()
                    .preferredColorScheme(.dark)
                    .statusBarHidden()
            }
        #endif
    }
}
