import AltF1Core
import RealityKit
import SwiftUI

/// The interpolated car the view draws each frame (the web's `CarPose`).
struct CarPose {
    var position: Vec2
    /// Height of the road under the car (m; 0 on a flat track).
    var y: Double = 0
    var heading: Double
    var steer: Double
    /// Signed forward speed (m/s): spins the wheels, widens the view.
    var forwardSpeed: Double
    /// Slip angle (rad): leans the body outwards in slides.
    var slip: Double
    /// Nose-up angle from the slope along the heading (rad; 0 on a flat track).
    var pitch: Double = 0
    /// Lean from a banked corner's tilt, right side up (rad; 0 on a level road).
    var roll: Double = 0
    /// How much it is towed (0..1).
    var slipstream: Double = 0
    /// Its velocity (m/s, world): debris flies off with it.
    var velocity: Vec2 = .zero
    /// Its damage (Grand Prix only; nil = none drawn).
    var damage: CarDamage?
    /// Its flat tyres (Grand Prix only, `puncturedTyres`; order of `carWheels`); empty = none.
    var punctures: [Bool] = []
    /// Its tyres' compound (Grand Prix only): the sidewalls' band; nil = yellow, as mediums.
    var compound: TyreCompound?

    /// Between the last two ticks (`alpha` 0..1), lifted onto the road on an elevated track.
    init(_ prev: CarState, _ curr: CarState, alpha: Double, track: Track) {
        position = prev.position.lerp(to: curr.position, alpha)
        heading = lerpAngle(prev.heading, curr.heading, alpha)
        steer = prev.steer + (curr.steer - prev.steer) * alpha
        forwardSpeed = curr.velocity.dot(.forward(curr.heading))
        slip = slipAngle(prev) + (slipAngle(curr) - slipAngle(prev)) * alpha
        slipstream = curr.slipstream
        velocity = curr.velocity
        damage = curr.damage
        if curr.damage != nil {
            let flat = puncturedTyres(curr.damage, curr.tyres, .baseline)
            if flat.contains(true) { punctures = flat }
        }
        compound = curr.tyres?.compound
        if track.elevated {
            let loc = locateOnTrack(roadOn(track, curr.level), position)
            y = loc.height
            let facing = Vec2.forward(heading)
            let along = facing.dot(loc.tangent)
            pitch = atan(loc.grade * along)
            if loc.bank != 0 {
                // The road's right is the car's right as far as it faces along it.
                let across = facing.dot(.right(loc.tangent.heading))
                pitch = atan(loc.grade * along + loc.bank * across)
                roll = atan(loc.bank * along - loc.grade * across)
            }
        }
    }

    var worldPosition: SIMD3<Float> { SIMD3(Float(position.x), Float(y), Float(position.z)) }
}

/// A car's colours: every car has the same body, only these differ (the web's `pixelTexture.ts`).
struct Livery {
    /// The bodywork.
    var body: SIMD3<Float>
    /// The second colour: nose tip, wing flaps, the lines along the body.
    var accent: SIMD3<Float>
    /// The race number on its nose and flanks.
    var number = 1
    /// The camera over its airbox yellow, as a team's second car's; black on the first.
    var second = false
    /// Whether it carries the Ferrari's marks (`CarDecals`).
    var sponsored = false

    init(_ body: UInt32, _ accent: UInt32 = 0xF4F4F4) {
        func rgb(_ hex: UInt32) -> SIMD3<Float> {
            SIMD3(Float((hex >> 16) & 0xFF), Float((hex >> 8) & 0xFF), Float(hex & 0xFF)) / 255
        }
        self.body = rgb(body)
        self.accent = rgb(accent)
    }

    /// The 2026 Ferrari as it races (01_docs/macos.md#livery).
    static let ferrari: Livery = {
        var livery = Livery(0xCC0000)
        livery.sponsored = true
        livery.number = 16
        return livery
    }()

    /// The local player the Ferrari, the bot blue, anything else grey (`LIVERIES`).
    static let red = ferrari
    static let blue = Livery(0x1F5FE0)
    static let grey = Livery(0x8A8A8A)

    /// The single-player Grand Prix's team colours (`TEAM_LIVERIES`).
    static func team(_ id: TeamId) -> Livery {
        switch id {
        case .mercedes: Livery(0xC3C7CC, 0x00D2BE)
        case .ferrari: ferrari
        case .redBull: Livery(0x1B2A6B, 0xE10600)
        case .mclaren: Livery(0xFF8000, 0x151515)
        case .polimi: Livery(0x1D4F9C, 0xFFFFFF)
        }
    }

    /// Online: the server's livery index (the lowest free one at join), as the web paints it
    /// (`PLAYER_LIVERIES`): red, blue, green, yellow, orange, purple, cyan, pink.
    static func online(_ index: Int) -> Livery {
        let colours: [UInt32] = [0xE10600, 0x1F5FE0, 0x1FA84A, 0xF2C200, 0xFF7A00, 0x8A3FFC, 0x16C6D9, 0xFF4FA3]
        let colour = ((index % colours.count) + colours.count) % colours.count
        return colour == 0 ? ferrari : Livery(colours[colour])
    }

    /// As the car at `index` of its line-up wears it, teammates next to each other: its number (the
    /// Ferraris' own) and its camera's colour.
    func seated(_ index: Int) -> Livery {
        var livery = self
        livery.second = index % 2 == 1
        livery.number = !sponsored ? index + 1 : livery.second ? 44 : 16
        return livery
    }

    var color: Color { Color(red: Double(body.x), green: Double(body.y), blue: Double(body.z)) }
}

/// A 2026 F1 car in PBR (01_docs/macos.md#car): the bodywork and wings of `CarBody` in the livery's
/// paint and carbon, the driver in the open cockpit, 18-inch wheels. Local axes as the simulation's:
/// forward is −Z, right +X, up +Y, so the yaw is the heading itself.
@MainActor
final class CarEntity {
    let root = Entity()
    /// Where pieces that break off go (nil: a ghost's never do).
    var debris: Debris?
    /// Every wheel's pivot (order of `carWheels`): lowered and squashed when flat.
    private var wheelPivots: [Entity] = []
    private var spinners: [Entity] = []
    /// Per wheel: its tread come loose (shown only when punctured), flapping round the rim.
    private var treads: [Entity] = []
    /// Per wheel: its tyre (tread, sidewall band, the rubber lip) and the dark cover, hidden when
    /// punctured: the bare grey rim shows.
    private var tyreParts: [[Entity]] = []
    /// How long the loose treads have flapped (s).
    private var flapSeconds: Float = 0
    /// The bodywork and its wings, whole or in pieces.
    private let shell: CarShell
    /// Where it has been hit, the damage drawn now, and the last one seen (for the shards of a new hit).
    private var wounds = CarWounds()
    private var look = CarDamageLook.intact
    private var lastDamage: CarDamage?
    private var lastPunctures: [Bool] = []
    /// What the shards are made of: this car's paint and carbon.
    private var shardMaterials: [any RealityKit.Material] = []
    /// Every wheel's rubber and printed sidewalls, and what they show: the compound, turning fast or not.
    private var tyres: [(rubber: ModelEntity, print: ModelEntity, size: CarWheels.Size, left: Bool)] = []
    private var tyreLook = (TyreCompound.medium, false)
    /// How far each wheel's hub has come down (m), and what the body makes of it: lower, leaning over the
    /// flat corner; the shreds a burst tyre still sheds.
    private var sunk = SIMD4<Float>.zero
    private var sag = (lift: Float(0), roll: Float(0), pitch: Float(0))
    private var shreds = (seconds: Float(0), owed: Float(0))
    /// The rain light on the tail and the rear wing's, dim or lit (flashing in the wet, 2.8).
    private var rainLit = false
    private var rainSeconds: Double = 0
    /// The steering wheel's rim (turned with the steering).
    private let steeringWheel = Entity()
    /// Its live display, once someone looks (the onboard camera).
    private var display: WheelDisplay?
    private lazy var effects = CarEffects(root)
    private var spin: Float = 0

    /// Visual front-wheel angle at full lock (rad).
    private static let maxWheelSteer: Float = 0.4
    /// Steering-wheel turn at full lock (rad).
    private static let maxWheelTurn: Float = 1.2
    /// Body roll per radian of slip (~2° at full lock).
    private static let rollPerSlip: Float = 0.1

    init(livery: Livery) {
        let marked = livery.sponsored
        let paint = CarFinish.paint(livery.body, second: livery.accent)
        let accent = CarFinish.paint(livery.accent, second: livery.body)
        let (carbon, markedCarbon) = (CarFinish.carbon(), CarFinish.carbon(sponsored: marked))
        shardMaterials = [paint, carbon, carbon, accent]

        let finishes: [CarBody.Finish: any RealityKit.Material] = [
            .body: CarFinish.paint(livery.body, second: livery.accent, .body, number: livery.number, sponsored: marked),
            .trim: CarFinish.paint(livery.body, second: livery.accent, sponsored: marked), .carbon: markedCarbon, .halo: markedCarbon, .frontWing: markedCarbon,
            .camera: livery.second ? CarFinish.paint(SIMD3(0.85, 0.95, 0.05), second: livery.accent) : carbon,
            .floor: CarFinish.carbon(gloss: 0.15), .dark: Self.matt(0.01, roughness: 0.95), .metal: Self.metal(0.45, roughness: 0.3),
            .glass: Self.metal(0.75, roughness: 0.04), .wing: CarFinish.paint(livery.body, second: livery.accent, .rearWing, sponsored: marked),
            .endplate: CarFinish.paint(livery.body, second: livery.accent, .endplate, sponsored: marked), .lamp: Self.lamp(lit: false),
        ]
        shell = CarShell(finishes)
        root.addChild(shell.root)
        addCockpit(livery: livery, carbon: carbon)
        addWheels()
    }

    // MARK: Parts

    /// The driver in the open cockpit: helmet and visor, shoulders, arms to the wheel's grips; the
    /// headrest round the helmet, the belts, the wheel (display, shift lights) turned with the steering.
    private func addCockpit(livery: Livery, carbon: any RealityKit.Material) {
        // The race suit: the team's colour, darker and matte, so it reads apart from the bodywork.
        var suit = Self.matt(1, roughness: 0.8)
        suit.baseColor = .init(tint: CarFinish.color(livery.body * 0.6))
        let glove = Self.matt(0.06, roughness: 0.8)
        let foam = Self.matt(0.035, roughness: 0.9)
        func add(_ material: any RealityKit.Material, to parent: Entity, _ build: (inout MeshBuilder) -> Void) {
            var mesh = MeshBuilder()
            build(&mesh)
            guard let made = try? mesh.mesh(name: "cockpit") else { return }
            let part = ModelEntity(mesh: made, materials: [material])
            part.castNoShadow()
            parent.addChild(part)
        }
        let head = SIMD3<Float>(0, 0.795, -0.1)
        add(foam, to: root) { mesh in
            // The seat, and the headrest: a horseshoe round the back of the helmet.
            mesh.block(SIMD3(0.34, 0.1, 0.5), SIMD3(0, 0.4, -0.1))
            mesh.sweep(
                (0...16).map { k in
                    let a = Float.pi * Float(k) / 16
                    return SIMD3(-0.165 * cos(a), 0.745 + 0.02 * sin(a), -0.13 + 0.16 * sin(a))
                }, width: 0.05, height: 0.1)
        }
        add(suit, to: root) { mesh in
            mesh.block(SIMD3(0.37, 0.2, 0.2), SIMD3(0, 0.6, -0.05), round: 0.5)
            mesh.block(SIMD3(0.3, 0.2, 0.26), SIMD3(0, 0.51, -0.12), round: 0.5)
            for side: Float in [-1, 1] {
                mesh.sweep([SIMD3(side * 0.165, 0.635, -0.08), SIMD3(side * 0.18, 0.585, -0.2), SIMD3(side * 0.165, 0.585, -0.31), SIMD3(side * 0.135, 0.675, -0.415)], width: 0.075, height: 0.08)
                mesh.bar(SIMD3(side * 0.09, 0.46, -0.15), SIMD3(side * 0.1, 0.54, -0.6), 0.14, 0.13)
            }
        }
        add(glove, to: root) { mesh in
            for side: Float in [-1, 1] { mesh.block(SIMD3(0.05, 0.085, 0.07), SIMD3(side * 0.127, 0.7, -0.435), round: 0.6) }
        }
        // The belts over the shoulders and the collar that holds the helmet.
        add(Self.matt(0.5, roughness: 0.7), to: root) { mesh in
            for side: Float in [-1, 1] {
                mesh.sweep([SIMD3(side * 0.08, 0.715, 0.03), SIMD3(side * 0.085, 0.712, -0.08), SIMD3(side * 0.07, 0.64, -0.17), SIMD3(side * 0.03, 0.55, -0.255)], width: 0.048, height: 0.008)
            }
        }
        add(carbon, to: root) { mesh in mesh.block(SIMD3(0.2, 0.05, 0.2), SIMD3(0, 0.702, -0.08), round: 0.5) }

        let helmet = CarFinish.paint(SIMD3(0.95, 0.78, 0.05), second: livery.body, .helmet)
        let shell = ModelEntity(mesh: .generateSphere(radius: 0.125), materials: [helmet])
        shell.position = head
        shell.scale = SIMD3(0.94, 1.02, 1.14)
        root.addChild(shell)
        // The visor: a band wrapped round the front, mirrored, its tear-off's tabs at the sides.
        add(Self.metal(0.09, roughness: 0.08), to: root) { mesh in
            mesh.sheet((0...16).map { k in
                let a = -1.25 + 2.5 * Float(k) / 16
                return (0...5).map { j in
                    let e = -0.2 + 0.52 * Float(j) / 5
                    return head + SIMD3(sin(a) * cos(e) * 0.1195, sin(e) * 0.13, -cos(a) * cos(e) * 0.1445)
                }
            }, thick: 0.004)
        }

        // The wheel faces the driver, its top leaning away; the rim turns round the column.
        let mount = Entity()
        mount.position = SIMD3(0, 0.7, -0.45)
        mount.orientation = simd_quatf(angle: -0.35, axis: SIMD3(1, 0, 0))
        mount.addChild(steeringWheel)
        root.addChild(mount)
        add(carbon, to: steeringWheel) { mesh in
            mesh.block(SIMD3(0.2, 0.115, 0.034), .zero, round: 0.3)
            mesh.block(SIMD3(0.27, 0.022, 0.026), SIMD3(0, 0.048, 0), round: 0.5)
            mesh.bar(.zero, SIMD3(0, 0, -0.2), 0.05, 0.05)
            // The clutch and gear paddles behind it.
            for side: Float in [-1, 1] { mesh.block(SIMD3(0.07, 0.03, 0.004), SIMD3(side * 0.085, 0.02, -0.032), round: 0.3) }
        }
        add(glove, to: steeringWheel) { mesh in
            for side: Float in [-1, 1] {
                mesh.sweep([SIMD3(side * 0.118, 0.052, 0), SIMD3(side * 0.133, 0.02, 0), SIMD3(side * 0.13, -0.035, 0), SIMD3(side * 0.108, -0.062, 0)], width: 0.03, height: 0.036, up: SIMD3(0, 0, 1))
            }
        }
        if livery.sponsored, let label = CarDecals.label(.uniCredit, width: 0.068, height: 0.0135) {
            label.position = SIMD3(0, 0.0525, 0.0142)
            steeringWheel.addChild(label)
        }
        // Its buttons and dials round the display.
        for (x, y, colour) in [
            (-0.07, 0.03, SIMD3(0.9, 0.1, 0.1)), (0.07, 0.03, SIMD3(0.1, 0.7, 0.25)), (-0.07, 0.008, SIMD3(0.95, 0.8, 0.1)),
            (0.07, 0.008, SIMD3(0.15, 0.4, 0.95)), (-0.07, -0.014, SIMD3(0.9, 0.9, 0.9)), (0.07, -0.014, SIMD3(0.95, 0.45, 0.1)),
        ] as [(Float, Float, SIMD3<Float>)] {
            var cap = PhysicallyBasedMaterial()
            cap.baseColor = .init(tint: CarFinish.color(colour))
            cap.roughness = 0.45
            let button = ModelEntity(mesh: .generateCylinder(height: 0.008, radius: 0.0055), materials: [cap])
            button.position = SIMD3(x, y, 0.02)
            button.orientation = simd_quatf(angle: .pi / 2, axis: SIMD3(1, 0, 0))
            steeringWheel.addChild(button)
        }
        // The three rotary dials below the display, their pointers white.
        for (k, x) in [Float(-0.045), 0, 0.045].enumerated() {
            let dial = ModelEntity(mesh: .generateCylinder(height: 0.012, radius: 0.0105), materials: [Self.matt(0.03, roughness: 0.5)])
            dial.position = SIMD3(x, -0.044, 0.021)
            dial.orientation = simd_quatf(angle: .pi / 2, axis: SIMD3(1, 0, 0))
            let pointer = ModelEntity(mesh: .generateBox(size: SIMD3(0.002, 0.001, 0.009)), materials: [Self.matt(0.9, roughness: 0.5)])
            pointer.position = SIMD3(0, 0.0063, -0.004)
            pointer.orientation = simd_quatf(angle: Float(k) * 0.9 - 0.9, axis: SIMD3(0, 1, 0))
            dial.addChild(pointer)
            steeringWheel.addChild(dial)
        }
        // Down in the cockpit, of the driver only the helmet's shadow shows.
        steeringWheel.castNoShadow()
    }

    /// Four 18-inch wheels at `CarBody`'s axles (`CarWheels`): the tyre and its printed sidewalls, the
    /// rim, its cover, the nut, the brakes' drum; the fronts steer.
    private func addWheels() {
        var nut = Self.matt(1, roughness: 0.35)
        nut.baseColor = .init(tint: .init(red: 0.9, green: 0.78, blue: 0.08, alpha: 1))
        let rim = Self.metal(0.2, roughness: 0.38)
        let (cover, carbon) = (Self.matt(0.035, roughness: 0.42), CarFinish.carbon())
        // The loose tread of a puncture is seen from both sides.
        var looseRubber = Self.matt(0.028, roughness: 0.84)
        looseRubber.faceCulling = .none

        for place in carWheels {
            let steers = place.ahead > 0
            let size = steers ? CarWheels.front : CarWheels.rear
            guard let wheel = CarWheels.meshes(size) else { continue }
            let side: Float = place.side > 0 ? 1 : -1
            let pivot = Entity()
            pivot.position = SIMD3(side * (CarBody.trackHalf - size.width / 2), size.radius, steers ? CarBody.frontAxle : CarBody.rearAxle)
            let spinner = Entity()
            pivot.addChild(spinner)
            // Made with their outside to the right: the left ones turned about.
            let turned = simd_quatf(angle: side > 0 ? 0 : .pi, axis: SIMD3(0, 1, 0))
            func add(_ mesh: MeshResource, _ material: any RealityKit.Material, to parent: Entity) -> ModelEntity {
                let part = ModelEntity(mesh: mesh, materials: [material])
                part.orientation = turned
                parent.addChild(part)
                return part
            }
            _ = add(wheel.rim, rim, to: spinner)
            add(wheel.nut, nut, to: spinner).castNoShadow()
            let tyre = add(wheel.tyre, CarTyres.rubber(size, .medium, spinning: false, left: side < 0), to: spinner)
            let band = add(wheel.sidewall, CarTyres.sidewall(.medium, spinning: false), to: spinner)
            band.castNoShadow()
            tyres.append((tyre, band, size, side < 0))
            // Punctured: the tyre and the dark cover go, the grey rim shows.
            tyreParts.append([tyre, band, add(wheel.cover, cover, to: spinner)])
            // Its vanes face the air on both sides.
            let duct = add(wheel.duct, carbon, to: pivot)
            duct.castNoShadow()
            if side < 0 {
                duct.orientation = simd_quatf(angle: .pi, axis: SIMD3(0, 0, 1))
            }
            // The loose tread of a puncture: an open band wider than the rim, not turned by it.
            let tread = Entity()
            tread.addChild(ModelEntity(mesh: wheel.looseTread, materials: [looseRubber]))
            tread.isEnabled = false
            pivot.addChild(tread)
            treads.append(tread)
            root.addChild(pivot)
            wheelPivots.append(pivot)
            spinners.append(spinner)
        }
    }

    /// Time trial's ghost: see-through, casting no shadow.
    func makeGhost() {
        root.components.set(OpacityComponent(opacity: 0.32))
        root.castNoShadow()
    }

    func update(_ pose: CarPose, frameSeconds: Double) {
        settle(Float(frameSeconds))
        root.position = pose.worldPosition + SIMD3(0, sag.lift, 0)
        // Yaw, then pitch (nose up a climb), then roll (the road's banking, leaning out of a slide).
        root.orientation =
            simd_quatf(angle: Float(pose.heading), axis: SIMD3(0, 1, 0))
            * simd_quatf(angle: Float(pose.pitch) + sag.pitch, axis: SIMD3(1, 0, 0))
            * simd_quatf(angle: Float(pose.roll) + Float(pose.slip) * Self.rollPerSlip + sag.roll, axis: SIMD3(0, 0, 1))
        steeringWheel.orientation = simd_quatf(angle: -Float(pose.steer) * Self.maxWheelTurn, axis: SIMD3(0, 0, 1))
        spin -= Float(pose.forwardSpeed * frameSeconds) / CarWheels.front.radius
        spin = spin.truncatingRemainder(dividingBy: 2 * .pi)
        turnWheels(steer: Float(pose.steer))
        showDamage(pose)
        shell.shake(speed: Float(pose.forwardSpeed), seconds: Float(frameSeconds))
        flapTreads(pose, frameSeconds: Float(frameSeconds))
        // The tread and the sidewalls' print, smeared round once they turn too fast to read.
        let look = (pose.compound ?? .medium, abs(pose.forwardSpeed) > 9)
        if look != tyreLook {
            tyreLook = look
            for tyre in tyres {
                tyre.rubber.model?.materials = [CarTyres.rubber(tyre.size, look.0, spinning: look.1, left: tyre.left)]
                tyre.print.model?.materials = [CarTyres.sidewall(look.0, spinning: look.1)]
            }
        }
    }

    /// The steering wheel's display and shift lights, seen from on board.
    func showDisplay(_ pose: CarPose, frameSeconds: Double) {
        if display == nil {
            let made = WheelDisplay()
            steeringWheel.addChild(made.root)
            display = made
        }
        display?.update(speed: pose.forwardSpeed, seconds: frameSeconds)
    }

    /// Sparks, tyre smoke, dust and spray (`CarEffects`).
    func showEffects(_ pose: CarPose, ground: Surface, soil: SIMD3<Float>, wetness: Double, mist: Mist, frameSeconds: Double) {
        effects.update(pose, look: look, ground: ground, soil: soil, wetness: wetness, mist: mist, frameSeconds: frameSeconds)
    }

    // MARK: Damage

    /// It hit something, or was hit, as `car` stood: sparks and dust there; with damage in the race, its
    /// wounds too, drawn at the next `update`.
    func take(_ impact: ImpactEvent, _ pose: CarPose, as car: CarState, dust: SIMD3<Float>, wet: Bool, mist: Mist) {
        if car.damage != nil { wounds.take(impact, on: car) }
        let (forward, right) = (Vec2.forward(pose.heading), Vec2.right(pose.heading))
        func local(_ v: Vec2) -> SIMD2<Float> { SIMD2(Float(v.dot(right)), Float(-v.dot(forward))) }
        let at = local(impact.point - car.position)
        let along = car.velocity - impact.normal * car.velocity.dot(impact.normal)
        let (hard, sliding) = (Float(impact.strength), Float(along.length))
        // On its own skin, not on the circles the rules collide with.
        let place = SIMD3(min(1, max(-1, at.x)), 0.32, min(2.5, max(-2.9, at.y)))
        effects.touch(at: place, force: hard / 16 + (hard > 0.25 ? sliding / 130 : 0), speed: sliding)
        guard hard > 5 else { return }
        let world = root.convert(position: place, to: nil)
        let speed = SIMD3(Float(along.x), 0, Float(along.z))
        if !wet {
            mist.burst(.dust, min(22, Int(hard * 0.9)), at: world, velocity: speed * 0.25, spread: 1 + hard * 0.12, ground: Float(pose.y), colour: dust)
        }
        guard car.damage != nil, hard > 8 else { return }
        debris?.shards(
            min(26, Int(hard * 0.8) - 3), at: world, velocity: speed * 0.8, burst: 1.5 + hard * 0.16, size: 0.02...min(0.3, 0.06 + hard * 0.008),
            ground: Float(pose.y), materials: shardMaterials)
    }

    /// The wheels as steered, turning, bent on their broken arms: toed out, leaning in, pushed back, the
    /// rim no longer true.
    private func turnWheels(steer: Float) {
        for (i, pivot) in wheelPivots.enumerated() {
            let place = carWheels[i]
            let (side, front, bent): (Float, Bool, Float) = (place.side > 0 ? 1 : -1, place.ahead > 0, look.bent[i])
            // Steering right (+) turns the wheels clockwise seen from above (negative yaw).
            let yaw = (front ? -steer * Self.maxWheelSteer : 0) - side * 0.085 * bent
            pivot.orientation = simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0)) * simd_quatf(angle: side * 0.12 * bent, axis: SIMD3(0, 0, 1))
            pivot.position.z = (front ? CarBody.frontAxle : CarBody.rearAxle) + 0.045 * bent
            spinners[i].orientation = simd_quatf(angle: spin, axis: SIMD3(1, 0, 0)) * simd_quatf(angle: 0.035 * bent, axis: SIMD3(0, 1, 0))
        }
    }

    /// The body lowers and leans over the wheels that have come down; they stay on the road.
    private func settle(_ seconds: Float) {
        let reach = SIMD2(CarBody.trackHalf - CarWheels.rear.width / 2, (CarBody.rearAxle - CarBody.frontAxle) / 2)
        let middle = (CarBody.rearAxle + CarBody.frontAxle) / 2
        var wanted = (lift: Float(0), roll: Float(0), pitch: Float(0))
        for (i, place) in carWheels.enumerated() {
            let (side, back): (Float, Float) = (place.side > 0 ? 1 : -1, place.ahead > 0 ? -1 : 1)
            wanted.lift -= sunk[i] / 4
            wanted.roll -= side * sunk[i] / (4 * reach.x)
            wanted.pitch += back * sunk[i] / (4 * reach.y)
        }
        let share = 1 - exp(-9 * seconds)
        sag.lift += (wanted.lift - sag.lift) * share
        sag.roll += (wanted.roll - sag.roll) * share
        sag.pitch += (wanted.pitch - sag.pitch) * share
        for (i, pivot) in wheelPivots.enumerated() {
            let (x, z) = (pivot.position.x, pivot.position.z - middle)
            pivot.position.y = tyres[i].size.radius - sunk[i] - (sag.lift + sag.roll * x - sag.pitch * z)
        }
    }

    /// Draws `pose`'s damage (01_docs/macos.md#damage): the bodywork bends and breaks (`CarShell`), what comes
    /// off flies away, tyres go flat or burst. Only when the damage changes.
    private func showDamage(_ pose: CarPose) {
        let damage = pose.damage ?? .none
        guard damage != lastDamage || pose.punctures != lastPunctures || wounds.marks != look.marks else { return }
        let previous = lastDamage
        if damage == .none { wounds = CarWounds() }
        lastDamage = damage
        lastPunctures = pose.punctures
        let next = CarDamageLook(damage, wounds: wounds, punctures: pose.punctures)
        let velocity = SIMD3<Float>(Float(pose.velocity.x), 0, Float(pose.velocity.z))
        let ground = Float(pose.y)
        let right = root.convert(direction: SIMD3(1, 0, 0), to: nil)

        // A car seen for the first time is drawn as it is: nothing flies off.
        let flying = previous == nil ? nil : debris.map { debris in
            { (piece: Entity, side: Float) in
                // Up and away from the car.
                var away = piece.visualBounds(relativeTo: nil).center - self.root.position
                away = simd_normalize(SIMD3(away.x, 0, away.z) + right * side)
                let kick = away * Float.random(in: 2...5) + SIMD3(0, Float.random(in: 1.5...4.5), 0)
                debris.launch(piece, velocity: velocity * Float.random(in: 0.75...0.95) + kick, ground: ground)
                debris.shards(
                    7, at: piece.visualBounds(relativeTo: nil).center, velocity: velocity * 0.9, burst: 3, size: 0.02...0.12, ground: ground,
                    materials: self.shardMaterials)
            }
        }
        shell.show(next, flying: flying)
        if let previous, let debris {
            // Shards from a wing that took a hit nobody told of (at least 3% more).
            for (was, now, spot, told) in [
                (previous.frontWing, damage.frontWing, SIMD3<Float>(0, 0.15, -2.6), wounds.front), (previous.rearWing, damage.rearWing, SIMD3<Float>(0, 0.85, 2.1), wounds.rear),
            ] where now - was >= 0.03 && told == .zero {
                debris.shards(
                    min(14, max(4, Int((now - was) * 45))), at: root.convert(position: spot, to: nil), velocity: velocity, burst: 4, ground: ground,
                    materials: shardMaterials)
            }
            // A tyre bursts: strips of rubber fly off it.
            for i in 0..<4 where next.punctured[i] && !look.punctured[i] {
                debris.shards(
                    10, at: wheelPivots[i].position(relativeTo: nil), velocity: velocity * 0.8, burst: 4, size: 0.08...0.34, ground: ground,
                    materials: [Self.matt(0.02, roughness: 0.9)])
                shreds.seconds = 7
            }
        }
        look = next
        // A flat tyre: up to 35% lower, squashed onto the road. Punctured: the bare grey rim on the
        // road (the tyre hidden, the rim narrower), under its loose tread.
        for (i, pivot) in wheelPivots.enumerated() {
            let punctured = next.punctured[i]
            let squash = punctured ? 1 : 1 - 0.35 * next.flat[i]
            pivot.scale = SIMD3(1, squash, 1)
            sunk[i] = tyres[i].size.radius * (1 - (punctured ? CarDamageLook.puncturedHeight : squash))
            spinners[i].scale = SIMD3(punctured ? 0.8 : 1, 1, 1)
            for part in tyreParts[i] { part.isEnabled = !punctured }
            treads[i].isEnabled = punctured
        }
    }

    /// Each punctured wheel's loose tread, flapping at the car's speed (`CarDamageLook.looseTread`).
    private func flapTreads(_ pose: CarPose, frameSeconds: Float) {
        guard look.punctured.contains(true) else { return }
        flapSeconds += frameSeconds
        for (i, tread) in treads.enumerated() where look.punctured[i] {
            let tilt = CarDamageLook.looseTread(
                seconds: flapSeconds, speed: Float(pose.forwardSpeed), spin: spin, wheel: i, radius: tyres[i].size.radius)
            tread.position = SIMD3(0, tilt.lift, 0)
            tread.orientation =
                simd_quatf(angle: tilt.flap, axis: SIMD3(0, 1, 0)) * simd_quatf(angle: tilt.roll, axis: SIMD3(1, 0, 0))
            tread.scale = SIMD3(1, tilt.stretch, tilt.squeeze)
        }
        // For a few seconds the tread still comes apart, strip by strip.
        guard shreds.seconds > 0, abs(pose.forwardSpeed) > 12 else { return }
        shreds.seconds -= frameSeconds
        shreds.owed += frameSeconds * 3.5
        guard shreds.owed > 1, let wheel = look.punctured.firstIndex(of: true) else { return }
        shreds.owed = 0
        debris?.shards(
            1, at: wheelPivots[wheel].position(relativeTo: nil), velocity: SIMD3(Float(pose.velocity.x), 0, Float(pose.velocity.z)) * 0.6, burst: 4,
            size: 0.06...0.3, ground: Float(pose.y), materials: [Self.matt(0.02, roughness: 0.9)])
    }

    // MARK: Materials

    /// A lamp's red, glowing faintly or lit.
    private static func lamp(lit: Bool) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        let red = CarFinish.color(SIMD3(1, 0.08, 0.05))
        material.baseColor = .init(tint: red)
        material.emissiveColor = .init(color: red)
        material.emissiveIntensity = lit ? 6 : 0.6
        return material
    }

    private static func matt(_ white: CGFloat, roughness: Float) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: .init(white: white, alpha: 1))
        material.roughness = .init(floatLiteral: roughness)
        return material
    }

    private static func metal(_ white: CGFloat, roughness: Float) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: .init(white: white, alpha: 1))
        material.metallic = 1.0
        material.roughness = .init(floatLiteral: roughness)
        return material
    }

    /// Its rain light on a track `wetness` wet: flashing (F1's: 4 Hz) once the track is wet (2.8).
    func setWet(_ wetness: Double, frameSeconds: Double) {
        rainSeconds += frameSeconds
        let lit = wetness >= RainEffects.overcastFrom && Int(rainSeconds * 8) % 2 == 0
        guard lit != rainLit else { return }
        rainLit = lit
        shell.light(Self.lamp(lit: lit))
    }
}

extension Entity {
    /// Draws it without a shadow, and all its parts (the component is not inherited). Every caster is drawn
    /// again for each of the sun's shadow maps, ten cars' small parts too.
    func castNoShadow() {
        components.set(DynamicLightShadowComponent(castsShadow: false))
        for child in children { child.castNoShadow() }
    }
}
