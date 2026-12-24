import AltF1Core
import SwiftUI

/// The Grand Prix's keys as touch buttons (I.1), both modes: what the Mac does with Enter, 1–4 and
/// ←/→, by phase. Ending qualifying or the race sits in the pause menu, away from a stray thumb.
enum GrandPrixTouch {
    /// The buttons at the bottom: in the lobby the manager's weather and start; on the grid the
    /// race distance (or the custom one: −, +, start); stopped in the box the four compounds.
    static func actions(
        phase: GrandPrixPhase, customLaps: Int?, manager: Bool, canRain: Bool, inBox: Bool,
        send: @escaping (RaceAction) -> Void
    ) -> [TouchAction] {
        switch phase {
        case .lobby where manager:
            let weather = canRain ? ["Dry", "Rain", "Variable"].enumerated().map { i, name in
                TouchAction(title: name) { send(.choice(i + 1)) }
            } : []
            return weather + [TouchAction(title: "Start the GP") { send(.confirm) }]
        case .grid where manager:
            if let laps = customLaps {
                return [
                    TouchAction(title: "Fewer laps", systemImage: "minus") { send(.lapsDown) },
                    TouchAction(title: "\(laps) laps · start") { send(.confirm) },
                    TouchAction(title: "More laps", systemImage: "plus") { send(.lapsUp) },
                ]
            }
            return GrandPrixRules.raceLaps.enumerated().map { i, laps in
                TouchAction(title: "\(laps) laps") { send(.choice(i + 1)) }
            } + [TouchAction(title: "Other") { send(.choice(4)) }]
        case .qualifying where inBox, .race where inBox:
            return TyreCompound.allCases.enumerated().map { i, compound in
                TouchAction(title: name(compound), tint: tint(compound)) { send(.choice(i + 1)) }
            }
        default:
            return []
        }
    }

    /// The pause menu's rows: the manager ends qualifying or the race.
    static func menu(phase: GrandPrixPhase, manager: Bool, send: @escaping (RaceAction) -> Void) -> [TouchAction] {
        guard manager else { return [] }
        switch phase {
        case .qualifying: return [TouchAction(title: "End qualifying") { send(.confirm) }]
        case .race: return [TouchAction(title: "End the race") { send(.confirm) }]
        default: return []
        }
    }

    private static func name(_ compound: TyreCompound) -> String {
        switch compound {
        case .soft: "Soft"
        case .medium: "Medium"
        case .intermediate: "Inter"
        case .wet: "Wet"
        }
    }

    /// The compounds' colours (the tyres' band).
    private static func tint(_ compound: TyreCompound) -> Color {
        switch compound {
        case .soft: .red
        case .medium: .yellow
        case .intermediate: .green
        case .wet: .blue
        }
    }
}
