import SwiftUI

#if os(macOS)
    import AppKit

    /// RealityKit's colours: `NSColor` on the Mac, `UIColor` on iOS (I.1).
    typealias PlatformColor = NSColor
#else
    import UIKit

    /// RealityKit's colours: `NSColor` on the Mac, `UIColor` on iOS (I.1).
    typealias PlatformColor = UIColor
#endif

/// An iPhone: a landscape screen ~400 pt tall, so the HUD is condensed (I.1).
@MainActor var onPhone: Bool {
    #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .phone
    #else
        false
    #endif
}

extension View {
    /// The timing strip's column in a Grand Prix: centred on the Mac; on iOS, whose screens are
    /// narrower, to the right of the GP's panel and left of the touch buttons (I.1).
    func besideGrandPrixPanel() -> some View {
        #if os(iOS)
            frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 40)
        #else
            self
        #endif
    }
}
