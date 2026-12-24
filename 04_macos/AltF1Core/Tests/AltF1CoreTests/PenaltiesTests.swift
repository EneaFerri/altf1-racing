import Foundation
import Testing

@testable import AltF1Core

/// A room whose cars the test places by hand (the web's `GrandPrix.test.ts` driving penalties).
private final class PenaltyRoom: GrandPrixRoom {
    let trackName = "Monza"
    let track: Track
    var state = GameState(tick: 0, cars: [], impacts: [], laps: [])
    var resets: [CarId] = []
    var hold: StartHold?
    init(_ track: Track) { self.track = track }
    func restart(_ order: [CarId]) {}
    func retire(_ id: CarId) {}
    func spawn(_ id: CarId) {}
    func setDamage(_ on: Bool) {}
    func setPitBoxes(_ boxes: [CarId: Int]) {}
    func setWeather(_ forecast: Forecast) {}
}

/// R and track limits: players only, in the race (`GrandPrixRules`).
@Suite struct PenaltiesTests {
    let track: Track
    let sample: TrackSample
    let halfWidth: Double
    init() throws {
        track = try buildTrack(try CircuitCatalog.definition("monza"), pitLane: true)
        sample = track.samples[50]
        halfWidth = locateOnTrack(track, sample.position).halfWidth
    }

    private func car(_ id: CarId, _ lateral: Double) -> CarState {
        CarState(id: id, position: sample.position + sample.normal * lateral, heading: sample.tangent.heading)
    }

    /// The player and a bot racing, lights out.
    private func race() -> (GrandPrix, PenaltyRoom) {
        let room = PenaltyRoom(track)
        let gp = GrandPrix(room: room, random: { 0.5 })
        gp.add("player", name: "You")
        gp.addSimulated("bot", name: "Bot", best: 5300)
        _ = gp.command("player", .start)
        _ = gp.command("player", .endQualifying)
        _ = gp.command("player", .startRace(laps: 8))
        room.state.tick = room.hold!.until
        return (gp, room)
    }

    private func drive(_ gp: GrandPrix, _ room: PenaltyRoom, _ lateral: Double, resets: [CarId] = []) {
        room.resets = resets
        room.state.tick += 1
        room.state.cars = [car("bot", lateral), car("player", lateral)]
        _ = gp.afterTick()
    }

    private func standing(_ gp: GrandPrix, _ id: CarId) -> RaceStanding { gp.info.race.first { $0.id == id }! }

    @Test func everyResetCostsAPlayerFiveSecondsNeverABot() {
        let (gp, room) = race()
        drive(gp, room, 0, resets: ["player", "bot"])
        drive(gp, room, 0)
        drive(gp, room, 0, resets: ["player"])
        #expect(standing(gp, "player").timePenalty == 2 * 5 * tickRate)
        #expect(standing(gp, "bot").timePenalty == nil)
    }

    @Test func threeTrackLimitsAreFreeThenFiveSecondsEach() {
        let (gp, room) = race()
        for _ in 0..<5 {
            // To the left: the pit lane is on the right.
            drive(gp, room, -halfWidth - 10)
            drive(gp, room, -halfWidth - 10)  // still out: the same time
            drive(gp, room, 0)
        }
        #expect(standing(gp, "player").trackLimits == 5)
        #expect(standing(gp, "player").timePenalty == 2 * 5 * tickRate)
        #expect(standing(gp, "bot").trackLimits == nil)
    }

    @Test func aCarPartlyOnTheTrackIsInsideTheLimits() {
        let (gp, room) = race()
        drive(gp, room, halfWidth)
        #expect(standing(gp, "player").trackLimits == nil)
        #expect(!fullyOffTrack(track, car("x", 0)))
        #expect(fullyOffTrack(track, car("x", -halfWidth - 10)))
    }
}
