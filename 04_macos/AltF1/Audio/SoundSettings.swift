import Foundation

/// The game's sound on or off (the web's `audio/soundSettings.ts`): chosen in the start menu or
/// with M in a race, kept in `UserDefaults`; the Mac's own volume sets the loudness.
enum SoundSettings {
    private static let defaultsKey = "altf1.sound"

    /// On unless switched off.
    static var on: Bool {
        get { UserDefaults.standard.string(forKey: defaultsKey) != "off" }
        set { UserDefaults.standard.set(newValue ? "on" : "off", forKey: defaultsKey) }
    }

    static func label(_ on: Bool) -> String { on ? "On" : "Off" }
}
