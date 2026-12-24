import AltF1Core
import simd

/// Where a car has been hit and how hard (01_docs/macos.md#damage): the rules only count how damaged its
/// wings and tyres are (`CarDamage`); this, only drawn, is on which side. Every number grows by a hit's own
/// damage; a repair clears them.
struct CarWounds: Equatable {
    /// Its nose, its flanks and its tail, the left side then the right.
    var front = SIMD2<Float>.zero
    var flank = SIMD2<Float>.zero
    var rear = SIMD2<Float>.zero
    /// Its wheels' own (order of `carWheels`): what bends them, unlike running off the road.
    var wheels = SIMD4<Float>.zero
    /// How scraped its paint is there: any touch counts.
    var scraped = (nose: Float(0), left: Float(0), right: Float(0), tail: Float(0))

    static func == (a: CarWounds, b: CarWounds) -> Bool {
        a.front == b.front && a.flank == b.flank && a.rear == b.rear && a.wheels == b.wheels && a.scraped == b.scraped
    }

    /// `impact` on `car`, as the rules weigh it (`impactDamage`).
    mutating func take(_ impact: ImpactEvent, on car: CarState, _ p: DamageParams = .baseline) {
        let amount = Float(max(0, impact.strength - p.impactThreshold) * p.impactDamage)
        let across = Float((impact.point - car.position).dot(.right(car.heading)))
        // Never both sides quite alike, as no crash is.
        let uneven = across + 0.22 * Float(sin(impact.strength * 97))
        let sides = SIMD2(min(1, max(0.2, 1 - uneven * 1.5)), min(1, max(0.2, 1 + uneven * 1.5)))
        let scrape = Float(min(0.35, max(0, impact.strength - 0.8) * 0.02))
        switch hitZone(car, impact.point, p) {
        case .front:
            front += sides * amount
            wheels += SIMD4(sides.x, sides.y, 0, 0) * amount * Float(p.endTyreShare)
            scraped.nose += scrape
        case .rear:
            rear += sides * amount
            wheels += SIMD4(0, 0, sides.x, sides.y) * amount * Float(p.endTyreShare)
            scraped.tail += scrape
        case .left:
            flank.x += amount
            wheels += SIMD4(1, 0, 1, 0) * amount * Float(p.sideTyreShare)
            scraped.left += scrape
        case .right:
            flank.y += amount
            wheels += SIMD4(0, 1, 0, 1) * amount * Float(p.sideTyreShare)
            scraped.right += scrape
        }
    }

    /// How much of the damage at one end each side took (1: the side hit); unknown hits (a car first seen
    /// damaged) go by its tyres there.
    static func shares(_ sides: SIMD2<Float>, tyres: (Double, Double)) -> SIMD2<Float> {
        let known = sides.max() > 0 ? sides : SIMD2(Float(tyres.0), Float(tyres.1) * 0.8)
        return known.max() > 0 ? known / known.max() : SIMD2(1, 0.8)
    }

    /// How worn off its paint is for the shader (`carPaint`): two bits each for its left, right, nose, tail.
    var marks: Int {
        func level(_ v: Float) -> Int { v < 0.03 ? 0 : v < 0.16 ? 1 : v < 0.42 ? 2 : 3 }
        return level(scraped.left + flank.x) + 4 * level(scraped.right + flank.y) + 16 * level(scraped.nose + front.max()) + 64 * level(scraped.tail + rear.max())
    }
}
