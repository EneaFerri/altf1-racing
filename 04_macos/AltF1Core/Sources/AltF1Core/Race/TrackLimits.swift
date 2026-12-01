/// Whether `car` is completely off the track: all four wheels beyond its edge (kerbs count as
/// track). The Grand Prix counts each time a player gets there (`race/trackLimits.ts`).
public func fullyOffTrack(_ track: Track, _ car: CarState) -> Bool {
    carWheels.allSatisfy { wheel in
        beyondTrackEdge(track, .toWorld(car.position, car.heading, ahead: wheel.ahead, side: wheel.side))
    }
}
