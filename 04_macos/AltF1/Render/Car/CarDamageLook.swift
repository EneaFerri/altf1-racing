import AltF1Core
import Foundation
import simd

/// How a damaged car looks (01_docs/macos.md#damage): purely cosmetic, from `CarDamage` and where it was
/// hit (`CarWounds`). Its wings and tyres break at the same damage as on the web
/// (`view/carDamageLook.ts`), here in more steps. `CarShell` draws it.
struct CarDamageLook: Equatable {
    /// One half of the front wing.
    struct WingHalf: Equatable {
        /// How far its outer end hangs down and is pushed back (rad).
        var droop: Float = 0
        var sweep: Float = 0
        /// Its outer part with the endplate: how loose it is (0…1: hanging on the road), or gone.
        var tipLoose: Float = 0
        var tipMissing = false
        var missing = false
        /// How much of the outer part, and of the rest once that is gone, has broken off in bits (0…1).
        var tipWorn: Float = 0
        var worn: Float = 0
    }

    /// The front wing's halves, left then right; whether the nose's tip went with them.
    var front = [WingHalf(), WingHalf()]
    var noseMissing = false
    /// The rear wing: tilted, its trailing edge down, and leaning to its hit side (right side down: +; rad).
    var rearTilt: Float = 0
    var rearLean: Float = 0
    var rearMissing = false
    /// Its top flap: how loose (0…1), from which end it hangs (−1 left, 1 right), or gone.
    var flapLoose: Float = 0
    var flapHeld: Float = 1
    var flapMissing = false
    /// Its endplates, left then right: how far bent out (rad), how much of them broken off (0…1), or gone.
    var plateBent = SIMD2<Float>.zero
    var plateWorn = SIMD2<Float>.zero
    var plateMissing = [false, false]
    /// Its flanks, left then right: the mirror and the floor's boards, bent (rad), broken off in bits or gone.
    var mirrorMissing = [false, false]
    var boardBent = SIMD2<Float>.zero
    var boardWorn = SIMD2<Float>.zero
    var boardMissing = [false, false]
    /// How thick the steam from its radiators (0…1).
    var steam = SIMD2<Float>.zero
    /// Its paint's scrapes and dents (`CarWounds.marks`).
    var marks = 0
    /// Per wheel (order of `carWheels`): 0 = round, 1 = fully flat.
    var flat: [Float] = [0, 0, 0, 0]
    /// Per wheel: how bent its suspension and rim are (0…1).
    var bent = SIMD4<Float>.zero
    /// Per wheel: punctured (`puncturedTyres`): the rim down near the road, the tread come loose
    /// and flapping round it (`looseTread`), whatever `flat` says.
    var punctured = [false, false, false, false]

    static let intact = CarDamageLook()

    /// Whether any of its bodywork is bent, loose or gone.
    var broken: Bool {
        var (wheels, body) = (CarDamageLook(), self)
        (wheels.flat, wheels.bent, wheels.punctured, wheels.marks, wheels.steam, wheels.flapHeld) = (flat, bent, punctured, marks, steam, flapHeld)
        body.steam = steam
        return body != wheels
    }

    /// How a punctured wheel's loose tread sits this frame, relative to its wheel.
    struct LooseTread {
        /// Its centre above the rim's (m): resting on the road at rest, flung up by the speed.
        var lift: Float
        /// Roll round the axle (rad): it slips round the rim slower than the wheel turns.
        var roll: Float
        /// Yaw out of the wheel's plane (rad): the tread flapping sideways.
        var flap: Float
        /// Its shape: stretched up (> 1) and squeezed along the car (< 1), then back.
        var stretch: Float
        var squeeze: Float
    }

    /// A punctured wheel's centre this high above the road, as a share of the wheel's radius: the
    /// bare rim (70% of the wheel, no tyre on it) on the road.
    static let puncturedHeight: Float = 0.7
    /// The loose tread's radius, as a share of the wheel's: a little wider than the rim, round it.
    static let looseTreadRadius: Float = 0.86
    /// From this speed (m/s) the loose tread flaps in full.
    static let flapSpeed: Float = 25

    /// The loose tread of a punctured wheel (the web's `looseTread`, the same numbers) at `seconds`
    /// into its flapping, the car at `speed` (m/s), its wheels turned `spin` (rad); `wheel` puts
    /// each one out of step. At rest it hangs round the rim, its bottom on the road; at speed it is
    /// flung up and flaps.
    static func looseTread(seconds: Float, speed: Float, spin: Float, wheel: Int, radius: Float) -> LooseTread {
        let pace = min(1, abs(speed) / flapSpeed)
        let t = seconds + Float(wheel) * 0.37
        let rest = looseTreadRadius - puncturedHeight
        return LooseTread(
            lift: radius * (rest + 0.06 * pace) + pace * 0.012 * sin(t * 19),
            roll: spin * 0.55,
            flap: pace * 0.14 * sin(t * 13) * sin(t * 5.3),
            stretch: 1 + pace * 0.07 * sin(t * 23),
            squeeze: 1 - pace * 0.06 * sin(t * 23 + 1.3))
    }

    /// A wing (half) breaks off from this damage on.
    static let breaksAt: Float = 0.8
    /// Wings and boards start losing bits from this damage on; an outer part and an endplate hold on by
    /// their last one from these on, until they go (a crash that brings out the yellow flag: 0.25 or more).
    static let wornFrom: Float = 0.05
    static let tipWornBy: Float = 0.36
    static let plateWornBy: Float = 0.33
    /// Half a front wing loses its outer part, the rear one its endplate and its top flap, from these on.
    static let tipBreaksAt: Float = 0.5
    static let plateBreaksAt: Float = 0.45
    static let flapBreaksAt: Float = 0.62
    /// A flank loses its mirror and its boards from these on; its radiator leaks.
    static let mirrorBreaksAt: Float = 0.13
    static let boardBreaksAt: Float = 0.3
    static let leaksAt: Float = 0.4
    /// Rear wing tilt at full damage (rad, ~29°).
    static let maxTilt: Float = 0.5
    /// A tyre starts going flat from this damage on, fully flat at 1.
    static let flatFrom = 0.5

    init() {}

    init(_ damage: CarDamage, wounds: CarWounds = .init(), punctures: [Bool] = []) {
        func rise(_ v: Float, _ from: Float, _ to: Float) -> Float { min(1, max(0, (v - from) / (to - from))) }
        let t = damage.tyres
        let (fw, rw) = (Float(damage.frontWing), Float(damage.rearWing))

        // The front wing bends back and down most on the side hit, drags its outer part, loses it, then goes.
        let ahead = CarWounds.shares(wounds.front, tyres: (t[0], t[1])) * fw
        for side in 0...1 {
            let hurt = ahead[side]
            front[side] = WingHalf(
                droop: 0.055 * rise(hurt, 0.03, 0.7), sweep: 0.075 * rise(hurt, 0.1, 0.75), tipLoose: rise(hurt, 0.12, 0.45), tipMissing: hurt >= Self.tipBreaksAt,
                missing: fw >= 1 || hurt >= Self.breaksAt, tipWorn: rise(hurt, Self.wornFrom, Self.tipWornBy), worn: rise(hurt, Self.tipBreaksAt, Self.breaksAt))
        }
        noseMissing = fw >= 1

        let behind = CarWounds.shares(wounds.rear, tyres: (t[2], t[3])) * rw
        rearTilt = rw * Self.maxTilt
        rearLean = (behind.y - behind.x) * 0.22
        rearMissing = rw >= Self.breaksAt
        flapLoose = rise(rw, 0.2, 0.55)
        flapHeld = behind.x > behind.y ? 1 : -1
        flapMissing = rw >= Self.flapBreaksAt
        for side in 0...1 {
            plateBent[side] = 0.3 * rise(behind[side], 0.08, Self.plateBreaksAt)
            plateWorn[side] = rise(behind[side], Self.wornFrom, Self.plateWornBy)
            plateMissing[side] = behind[side] >= Self.plateBreaksAt
            let hurt = wounds.flank[side]
            mirrorMissing[side] = hurt >= Self.mirrorBreaksAt
            boardBent[side] = 0.16 * rise(hurt, 0.03, Self.boardBreaksAt)
            boardWorn[side] = rise(hurt, Self.wornFrom, Self.boardBreaksAt)
            boardMissing[side] = hurt >= Self.boardBreaksAt
            steam[side] = rise(hurt, Self.leaksAt, 0.9)
        }
        marks = wounds.marks
        flat = t.map { Float(max(0, ($0 - Self.flatFrom) / (1 - Self.flatFrom))) }
        for i in 0..<4 { bent[i] = rise(min(Float(t[i]), wounds.wheels[i]), 0.12, 0.7) }
        punctured = (0..<4).map { $0 < punctures.count && punctures[$0] }
    }
}
