import SwiftUI

/// "M · SOUND ON / OFF" at the bottom of a race (the web's `hud/SoundBadge.ts`): dim, red when off,
/// bright for a moment after M.
struct SoundBadge: View {
    let audio: CarAudio

    var body: some View {
        Text("M · SOUND \(audio.on ? "ON" : "OFF")")
            .font(.system(size: 11, weight: .heavy))
            .tracking(1)
            .foregroundStyle(audio.on ? Color.primary : Color.altF1Red)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .glassEffect(.regular, in: .capsule)
            .opacity(audio.lit ? 1 : 0.55)
            .scaleEffect(audio.lit ? 1.15 : 1)
            .animation(.smooth(duration: 0.2), value: audio.lit)
    }
}
