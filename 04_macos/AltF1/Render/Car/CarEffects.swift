import AltF1Core
import AppKit
import Foundation
import RealityKit
import simd

/// What a car throws up: sparks where its floor's skids strike the road at speed, where it scrapes along
/// something and where broken parts drag; into the `Mist` smoke from tyres sliding, dust and torn grass
/// off the road, spray off a wet one, steam from a holed radiator.
@MainActor
final class CarEffects {
    private unowned let car: Entity
    /// Where sparks fly from.
    private enum Source: Hashable { case floor, contact, wheel(Int), tip(Int) }
    private var jets: [Source: SparkJet] = [:]
    private var seconds = 0.0
    private var lastPitch = 0.0
    private var strike = 0.0
    /// The last contact: how much of its shower is left (0…1), where (m, in the car), how fast it slid (m/s).
    private var contact = (left: Float(0), at: SIMD3<Float>.zero, speed: Float(0))
    /// The part of a puff each still owes (`Mist.throwUp`).
    private var owed = (smoke: Float(0), dust: Float(0), spray: Float(0), steam: SIMD2<Float>.zero)

    init(_ car: Entity) { self.car = car }

    /// It touched something at `at` (in its axes): `force` 0…1; `speed`: how fast it slides along it (m/s).
    func touch(at: SIMD3<Float>, force: Float, speed: Float) {
        contact = (max(contact.left, min(1, force)), at, speed)
    }

    /// `ground`: what its middle runs on; `soil`: the dust's colour there; `wetness`: the track's (wet:
    /// no smoke, no dust, few sparks, but spray, thicker the faster and the wetter); `look`: its damage.
    func update(
        _ pose: CarPose, look: CarDamageLook, ground: Surface, soil: SIMD3<Float>, wetness: Double, mist: Mist, frameSeconds: Double
    ) {
        seconds += frameSeconds
        let speed = abs(pose.forwardSpeed)
        let paved = ground != .grass && ground != .gravel
        let wet = wetness > 0.05
        // It strikes now and then flat out on the bumps, and where the road's slope changes under it.
        strike = max(0, strike - frameSeconds * 3.5)
        if frameSeconds > 0, abs(pose.pitch - lastPitch) / frameSeconds > 0.045, speed > 45 { strike = 1 }
        lastPitch = pose.pitch
        let bumps = sin(seconds * 7.3 + pose.position.x * 0.05) * sin(seconds * 2.9 + pose.position.z * 0.03)
        if speed > 74, bumps > 0.8 { strike = max(strike, 0.7) }
        let back = simd_normalize(SIMD3<Float>(0, 0.35, 1))
        spark(.floor, paved && !wet && speed > 45 ? Float(strike * strike) * 520 : 0, at: SIMD3(0, 0.05, 1.5), towards: back, size: SIMD3(0.7, 0.02, 0.3))

        // Metal on concrete, on a barrier, on another car.
        spark(
            .contact, contact.left > 0.02 ? contact.left * contact.left * (wet ? 900 : 2200) : 0, at: contact.at,
            towards: simd_normalize(SIMD3(0, 0.55, -min(1.3, contact.speed / 40))), size: SIMD3(0.12, 0.3, 0.7), speed: 5 + contact.speed * 0.32, spread: 0.9)
        contact.left *= exp(-Float(frameSeconds) * 9)
        // A punctured wheel runs on its rim; a loose wing end drags its foot.
        let rough = paved ? Float(min(1, max(0, speed - 6) / 45)) * (wet ? 0.35 : 1) : 0
        for (i, place) in carWheels.enumerated() where look.punctured[i] || jets[.wheel(i)] != nil {
            let side: Float = place.side > 0 ? 1 : -1
            let flicker = 0.55 + 0.45 * Float(sin(seconds * 23 + Double(i)))
            spark(
                .wheel(i), look.punctured[i] ? rough * flicker * 620 : 0,
                at: SIMD3(side * 0.78, 0.03, place.ahead > 0 ? CarBody.frontAxle : CarBody.rearAxle), towards: back, size: SIMD3(0.2, 0.02, 0.08))
        }
        for k in 0...1 where look.front[k].tipLoose > 0.5 || jets[.tip(k)] != nil {
            let wing = look.front[k]
            let hangs = wing.tipLoose > 0.5 && !wing.tipMissing && !wing.missing
            let drags = max(0, Float(sin(seconds * 17 + Double(k)) + sin(seconds * 6.1))) * 0.5
            spark(.tip(k), hangs ? rough * drags * 420 : 0, at: SIMD3(k == 0 ? -0.78 : 0.78, 0.02, -2.3), towards: back, size: SIMD3(0.16, 0.02, 0.2))
        }

        // Sideways only: in reverse the slip is ±π, and the tyres don't smoke.
        let slide = max(0, abs(sin(pose.slip)) - 0.13) / 0.2
        let time = Float(frameSeconds)
        mist.throwUp(
            .smoke, rate: paved && !wet && speed > 9 ? Float(min(1, slide)) * 60 : 0, behind: pose, colour: SIMD3(repeating: 0.8),
            seconds: time, owed: &owed.smoke)
        mist.throwUp(
            .dust, rate: !paved && !wet && speed > 6 ? Float(min(1, speed / 40)) * (ground == .gravel ? 90 : 45) : 0, behind: pose,
            colour: soil, seconds: time, owed: &owed.dust)
        mist.throwUp(
            .spray, rate: Float(wetness * min(1, max(0, speed - 4) / 60)) * 75, behind: pose, colour: SIMD3(0.86, 0.9, 0.94),
            seconds: time, owed: &owed.spray)
        for k in 0...1 where look.steam[k] > 0 {
            mist.throwUp(
                .steam, rate: look.steam[k] * 26, behind: pose, side: k == 0 ? -0.5 : 0.5, colour: SIMD3(repeating: 0.94), seconds: time,
                owed: &owed.steam[k])
        }
    }

    private func spark(
        _ source: Source, _ rate: Float, at: SIMD3<Float>, towards: SIMD3<Float>, size: SIMD3<Float>, speed: Float = 11, spread: Float = 0.42
    ) {
        if jets[source] == nil {
            guard rate > 1 else { return }
            jets[source] = SparkJet(on: car)
        }
        jets[source]?.set(rate, at: at, towards: towards, size: size, speed: speed, spread: spread)
    }
}

/// A shower of sparks from one place on a car.
@MainActor
private final class SparkJet {
    private let entity = Entity()
    private var running = false

    init(on car: Entity) {
        entity.components.set(Self.emitter())
        car.addChild(entity)
    }

    /// `rate` sparks a second from a box of `size` round `at`, `towards` there at about `speed` (m/s), up
    /// to `spread` (rad) off it, all in the car's axes.
    func set(_ rate: Float, at: SIMD3<Float>, towards: SIMD3<Float>, size: SIMD3<Float>, speed: Float, spread: Float) {
        guard running || rate > 1, var emitter = entity.components[ParticleEmitterComponent.self] else { return }
        running = rate > 1
        entity.position = at
        emitter.isEmitting = running
        emitter.mainEmitter.birthRate = rate
        emitter.emitterShapeSize = size
        emitter.emissionDirection = towards
        emitter.mainEmitter.spreadingAngle = spread
        emitter.mainEmitter.stretchFactor = min(7, 65 / speed)
        emitter.speed = speed
        emitter.speedVariation = speed * 0.65
        entity.components.set(emitter)
    }

    private static func emitter() -> ParticleEmitterComponent {
        var made = ParticleEmitterComponent()
        made.emitterShape = .box
        made.birthLocation = .volume
        made.birthDirection = .local
        made.fieldSimulationSpace = .global
        made.particlesInheritTransform = false
        made.isEmitting = false
        made.timing = .repeating(warmUp: 0, emit: .init(duration: 60))
        var p = made.mainEmitter
        p.birthRate = 0
        p.billboardMode = .billboard
        p.lifeSpan = 0.38
        p.lifeSpanVariation = 0.22
        p.size = 0.012
        p.sizeVariation = 0.006
        p.acceleration = SIMD3(0, -7, 0)
        p.color = .evolving(
            start: .single(NSColor(red: 1, green: 0.88, blue: 0.55, alpha: 1)), end: .single(NSColor(red: 1, green: 0.32, blue: 0.05, alpha: 0.8)))
        p.opacityCurve = .linearFadeOut
        p.blendMode = .additive
        p.isLightingEnabled = false
        made.mainEmitter = p
        return made
    }
}
