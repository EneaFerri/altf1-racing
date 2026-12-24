import AltF1Core
import Combine
import RealityKit
import SwiftUI

/// A race's skies, ready before it is drawn.
struct RaceSkies {
    let sky: EnvironmentResource
    /// What lights the scene: the same sky without the sun's disc (the sun is its own light).
    let light: EnvironmentResource
    /// A rainy day's sky (2.8); nil where it never rains.
    var overcast: EnvironmentResource? = nil
    /// The same sky on the clouds' dome, fading in over the clear one as it clouds over.
    var overcastDome: TextureResource? = nil

    /// The sky of `look`; `rain`: the overcast one too (São Paulo).
    static func load(_ look: CircuitLook, rain: Bool = false) async throws -> RaceSkies {
        let (sky, light) = try await LifelikeSky.make(
            look.air, night: look.night, dusk: look.dusk, size: GraphicsQuality.current.skySize)
        guard rain else { return RaceSkies(sky: sky, light: light) }
        let image = await Task.detached { ProceduralTextures.overcastSky().cgImage }.value
        return RaceSkies(
            sky: sky, light: light, overcast: try await environment(image),
            overcastDome: try await TextureResource(image: image, options: .init(semantic: .color)))
    }

    private static func environment(_ image: CGImage) async throws -> EnvironmentResource {
        if #available(macOS 27.0, iOS 27.0, *) {
            #if os(macOS)
                let quality = EnvironmentResource.CreateOptions.SamplingQuality.high
            #else
                let quality = EnvironmentResource.CreateOptions.SamplingQuality.normal  // iOS has no .high
            #endif
            return try await EnvironmentResource(
                equirectangular: image, options: .init(samplingQuality: quality, specularCubeDimension: 512))
        }
        return try await EnvironmentResource(equirectangular: image)
    }
}

/// The 3D view of a race: RealityKit's `ARView` (never AR: no camera, no tracking), in SwiftUI.
struct RaceViewport {
    let session: any RaceSession
    let skies: RaceSkies
    let cameraRig: CameraRig
    let hud: TimingHud
    let debug: DebugOverlay
    let scenery: CircuitSceneryResult

    func makeCoordinator() -> RaceRenderer {
        RaceRenderer(session: session, cameraRig: cameraRig, hud: hud, debug: debug)
    }

    private func makeView(_ coordinator: RaceRenderer) -> ARView {
        #if os(macOS)
            let view = ARView(frame: .zero)
        #else
            // iOS (I.1): the scene alone, as on the Mac; no camera feed, no AR session.
            let view = ARView(frame: .zero, cameraMode: .nonAR, automaticallyConfigureSession: false)
        #endif
        coordinator.attach(to: view, skies: skies, scenery: scenery)
        return view
    }
}

#if os(macOS)
    extension RaceViewport: NSViewRepresentable {
        func makeNSView(context: Context) -> ARView { makeView(context.coordinator) }

        func updateNSView(_ view: ARView, context: Context) {}

        static func dismantleNSView(_ view: ARView, coordinator: RaceRenderer) {
            coordinator.detach()
        }
    }
#else
    extension RaceViewport: UIViewRepresentable {
        func makeUIView(context: Context) -> ARView { makeView(context.coordinator) }

        func updateUIView(_ view: ARView, context: Context) {}

        static func dismantleUIView(_ view: ARView, coordinator: RaceRenderer) {
            coordinator.detach()
        }
    }
#endif

/// Builds the scene (track, car, ghost, sun, sky, camera) and draws every frame: advances the
/// session's loop, poses the cars and the camera between the last two ticks, feeds the HUD.
@MainActor
final class RaceRenderer {
    private let session: any RaceSession
    private let cameraRig: CameraRig
    private let anchor = AnchorEntity(world: .zero)
    /// One car entity per car on track, created when it first appears.
    private var cars: [CarId: CarEntity] = [:]
    /// Crashes' debris and the yellow flags' posts (a Grand Prix, R.2).
    private let trackDebris = TrackDebrisEntity()
    /// The safety car, while it is on the track (an online Grand Prix).
    private var safetyCar: SafetyCarEntity?
    /// Time trial's ghost, made the first time there is one to show.
    private var ghost: CarEntity?
    /// Pieces broken off the cars.
    private let debris: Debris
    /// Spray, tyre smoke and dust in the air.
    private let mist = Mist()
    private let hud: TimingHud
    private let debug: DebugOverlay
    private let sun = DirectionalLight()
    /// The floodlights' light on what stands upright, from the camera's side at night.
    private var fill: DirectionalLight?
    private var update: (any Cancellable)?
    private weak var view: ARView?
    private var frames = 0
    /// Towards the sun, or a night race's floodlights.
    private var sunDirection = SIMD3<Float>(0, 1, 0)
    private var night = false
    /// A clear day's light: the sky's (`intensityExponent`) and the sun's (lux).
    private static let skyLight: Float = 1.15
    /// A rainy day's, from the overcast sky (`intensityExponent`).
    private static let overcastLight: Float = 1.5
    private static let sunLight: Float = 10500
    /// The own pit box painted yellow, and which box it is (it follows `session.ownPitBox`).
    private var ownBoxMark: ModelEntity?
    private var markedBox: Int?
    /// The film pass.
    private var film: RaceFilm?
    private var filmedMode: CameraMode?
    /// The dust's colour off the road: sand, or soil.
    private var soil = SIMD3<Float>(0.5, 0.43, 0.32)
    /// What the followed car runs on.
    private var followedGround = Surface.asphalt
    private var turf: Turf?
    private var crowd: Crowd?
    private var filmedBack = false
    /// The rain (2.8): only where it may rain.
    private var rain: RainEffects?
    /// The skies: clear and, where it may rain, overcast; which one is up, and which one lights.
    private var skies: RaceSkies?
    private var overcastShown = false
    private var overcastLighting = false
    /// The clouds coming over (2.8): the overcast sky on a dome round the camera, as opaque as it is
    /// cloudy (the cloud last drawn).
    private var cloudDome: ModelEntity?
    private var domeCloud = -1.0

    init(session: any RaceSession, cameraRig: CameraRig, hud: TimingHud, debug: DebugOverlay) {
        self.session = session
        debris = Debris(session.track)
        self.cameraRig = cameraRig
        self.hud = hud
        self.debug = debug
    }

    func attach(to view: ARView, skies: RaceSkies, scenery: CircuitSceneryResult) {
        self.view = view
        self.skies = skies
        let look = scenery.look
        // Before anything else: RealityKit refuses the callback once the scene has its sky.
        let film = RaceFilm(level: GraphicsQuality.current.film, look: Self.filmLook(look))
        view.renderCallbacks.postProcess = film.callback
        self.film = film
        #if DEBUG
            if DevOptions.measuresGPU { DevOptions.measureGPU(view) }
        #endif
        view.environment.background = .skybox(skies.sky)
        view.environment.lighting.resource = skies.light
        night = look.night
        // The floodlights stand overhead.
        sunDirection = night ? simd_normalize(SIMD3(0.15, 1, 0.1)) : look.air.sun
        if look.ground == .sand { soil = SIMD3(0.74, 0.62, 0.44) }
        // A circuit whose landmarks stand far off sees further (Jeddah's).
        cameraRig.camera.camera.far = look.farPlane ?? CircuitLook.defaultFarPlane
        // A night race: the dark sky lights little; the floodlights, a cool white from high above,
        // light the track.
        // By day the sky fills the shadows as it does outdoors.
        view.environment.lighting.intensityExponent = night ? 1.2 : Self.skyLight
        sun.light.intensity = night ? 9000 : Self.sunLight
        sun.light.color =
            night ? PlatformColor(red: 0.9, green: 0.94, blue: 1, alpha: 1) : PlatformColor(red: 1, green: 0.96, blue: 0.9, alpha: 1)
        // Shadows fitted to the camera: sharp near it, softer far off (cascades), so that buildings,
        // stands and trees shade the road wherever they stand. High: everywhere in view (300 m, four
        // cascades); Balanced: 150 m, two (each cascade draws the scene once more, from the sun).
        let quality = GraphicsQuality.current
        var shadow = DirectionalLightComponent.Shadow(
            shadowProjection: .automatic(maximumDistance: quality.shadowDistance), depthBias: 0.12)
        if #available(macOS 27.0, iOS 27.0, *) { shadow.cascades = .fixed(quality.shadowCascades, bias: 0.85) }
        sun.shadow = shadow
        if ProcessInfo.processInfo.environment["ALTF1_PROBE"] == "noshadow" { sun.shadow = nil }
        anchor.addChild(sun)
        if night {
            let light = DirectionalLight()
            light.light.intensity = 3000
            light.light.color = sun.light.color
            anchor.addChild(light)
            fill = light
        }

        if let track = try? TrackMesh.build(session.track, scenery) {
            anchor.addChild(track)
            if session.mayRain {
                let effects = RainEffects(track: session.track)
                effects.wets(track)
                anchor.addChild(effects.root)
                rain = effects
            }
        }
        markOwnBox()
        anchor.addChild(scenery.entity)
        if let turf = scenery.turf { anchor.addChild(turf.root) }
        anchor.addChild(scenery.crowd.root)
        turf = scenery.turf
        crowd = scenery.crowd
        // The ground round the track gets wet too (not the buildings, trees or water).
        for name in ["groundLow", "groundHigh", "pitLane", "pitConcrete", "standConcrete"] {
            if let part = scenery.entity.findEntity(named: name) { rain?.wets(part) }
        }
        anchor.addChild(debris.root)
        anchor.addChild(mist.entity)
        anchor.addChild(trackDebris.root)
        anchor.addChild(cameraRig.camera)
        if #available(macOS 27.0, iOS 27.0, *) {
            cameraRig.camera.components.set(ToneMappingComponent(exposure: 0.15))
        }
        view.scene.addAnchor(anchor)

        update = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] event in
            MainActor.assumeIsolated { self?.frame(event.deltaTime) }
        }
        frame(0)
    }

    /// Paints the own pit box yellow where the session has it now (the web's `markPitBox`): online the
    /// server gives it when this player joins the Grand Prix and may move it (play again, someone
    /// leaving), so a box painted once would show the wrong one and the car would never stop there.
    private func markOwnBox() {
        let box = session.ownPitBox
        guard box != markedBox else { return }
        ownBoxMark?.removeFromParent()
        ownBoxMark = nil
        markedBox = box
        guard let box, let mark = try? TrackMesh.ownBoxMark(session.track, box: box) else { return }
        anchor.addChild(mark)
        ownBoxMark = mark
    }

    /// The sky and the sun at `stage` (2.8, smoothly: owner 2026-11-30): the overcast sky fades in on
    /// a dome round the camera as it clouds over, the sun dims with it; the scene is lit by the
    /// overcast sky from half cloud on, and once the dome is all but opaque the overcast skybox takes
    /// its place behind it (unseen), the dome put away when fully overcast: the rain's look as before.
    private func showWeather(_ stage: WeatherStage, camera: SIMD3<Float>) {
        guard let view, let skies, let overcast = skies.overcast, !night else { return }
        let cloud = stage.cloud
        let lighting = overcastLighting ? cloud >= 0.45 : cloud >= 0.5
        if lighting != overcastLighting {
            overcastLighting = lighting
            view.environment.lighting.resource = lighting ? overcast : skies.light
            view.environment.lighting.intensityExponent = lighting ? Self.overcastLight : Self.skyLight
        }
        let behind = overcastShown ? cloud >= 0.95 : cloud >= 0.97
        if behind != overcastShown {
            overcastShown = behind
            view.environment.background = .skybox(behind ? overcast : skies.sky)
        }
        sun.light.intensity = Self.sunLight * Float(1 - 0.82 * cloud)
        // The dome: shown between clear and fully overcast, as opaque as it is cloudy.
        let showDome = cloud > 0.001 && cloud < 0.999
        if showDome, cloudDome == nil, let texture = skies.overcastDome {
            let dome = ModelEntity(mesh: .generateSphere(radius: Self.domeRadius))
            // Seen from inside: mirrored, so that its faces turn in.
            dome.scale = SIMD3(-1, 1, 1)
            dome.components.set(DynamicLightShadowComponent(castsShadow: false))
            dome.model?.materials = [Self.domeMaterial(texture, opacity: 0)]
            anchor.addChild(dome)
            cloudDome = dome
        }
        guard let dome = cloudDome, let texture = skies.overcastDome else { return }
        dome.isEnabled = showDome
        dome.position = camera
        if showDome, abs(cloud - domeCloud) > 0.004 {
            domeCloud = cloud
            dome.model?.materials = [Self.domeMaterial(texture, opacity: Float(cloud))]
        }
    }

    /// The clouds' dome: inside the camera's far plane, beyond the scenery (São Paulo's skyline).
    private static let domeRadius: Float = 4600

    private static func domeMaterial(_ texture: TextureResource, opacity: Float) -> UnlitMaterial {
        var material = UnlitMaterial(applyPostProcessToneMap: true)
        // A shade darker: drawn on the dome the overcast sky comes out a little brighter than as the
        // skybox that takes its place (measured: ~4%).
        material.color = .init(tint: PlatformColor(white: 0.96, alpha: 1), texture: .init(texture))
        material.blending = .transparent(opacity: .init(floatLiteral: opacity))
        return material
    }

    /// The air and the grade of a circuit's light: hazy blue by day, the floodlights' glow in the
    /// dark air at night, a dim rose at dusk.
    private static func filmLook(_ look: CircuitLook) -> RaceFilm.Look {
        if look.dusk {
            return RaceFilm.Look(haze: SIMD3(0.10, 0.075, 0.085), density: 1 / 6000, sun: SIMD3(0, 1, 0), glare: 0, bloom: 0.35)
        }
        if look.night {
            return RaceFilm.Look(haze: SIMD3(0.045, 0.04, 0.05), density: 1 / 5000, sun: SIMD3(0, 1, 0), glare: 0, bloom: 0.35)
        }
        return RaceFilm.Look(haze: SIMD3(0.5, 0.62, 0.78), density: 1 / 7000, sun: look.air.sun, glare: 0.3)
    }

    private func addSafetyCar() -> SafetyCarEntity {
        let entity = SafetyCarEntity()
        anchor.addChild(entity.root)
        safetyCar = entity
        return entity
    }

    private func addCar(_ id: CarId) -> CarEntity {
        let entity = CarEntity(livery: session.livery(id))
        entity.debris = debris
        anchor.addChild(entity.root)
        cars[id] = entity
        return entity
    }

    func detach() {
        update?.cancel()
        update = nil
        view?.scene.removeAnchor(anchor)
    }

    /// The impacts since the last frame: sparks, dust, wounds and shards on the cars, a jolt for the camera.
    private func strike(_ poses: [CarId: CarPose], wet: Bool) {
        let state = session.current
        var impacts = session.impacts
        #if DEBUG
            if let car = state.car(session.followed) { impacts += DevOptions.hits(frame: frames, on: car) }
        #endif
        for impact in impacts {
            guard var car = state.car(impact.carId), let pose = poses[impact.carId], let entity = cars[impact.carId] else { continue }
            #if DEBUG
                if DevOptions.hitsAnything { car.damage = car.damage ?? CarDamage.none }
            #endif
            let dust = impact.other == "wall" ? SIMD3<Float>(0.62, 0.6, 0.57) : SIMD3<Float>(0.3, 0.3, 0.3)
            entity.take(impact, pose, as: car, dust: dust, wet: wet, mist: mist)
            if impact.carId == session.followed { cameraRig.jolt(impact.strength) }
        }
    }

    private func frame(_ deltaTime: Double) {
        let (alpha, seconds) = session.advance(session.controls.paused ? 0 : deltaTime)
        markOwnBox()
        var stage = session.weatherStage
        #if DEBUG
            if let dev = DevOptions.wetness { stage = steadyWeatherStage(dev) }
        #endif
        let wetness = stage.wet
        var poses = session.poses(alpha: alpha)
        strike(poses, wet: wetness > 0.05)
        #if DEBUG
            if let ahead = DevOptions.safetyCarAhead, var shown = poses[session.followed] {
                shown.position = shown.position + Vec2.forward(shown.heading) * ahead
                poses[safetyCarId] = shown
            }
        #endif
        for (id, carPose) in poses {
            // The safety car (an online Grand Prix's, R.3): its own model, its light bar.
            if id == safetyCarId {
                let entity = safetyCar ?? addSafetyCar()
                var lights = session.safetyCarLights
                #if DEBUG
                    if DevOptions.safetyCarAhead != nil { lights = true }
                #endif
                entity.setLights(lights)
                entity.update(carPose, frameSeconds: seconds)
                continue
            }
            let entity = cars[id] ?? addCar(id)
            var carPose = carPose
            #if DEBUG
                if let compound = DevOptions.compound { carPose.compound = compound }
                if let damage = DevOptions.damage(frame: frames, followed: id == session.followed) {
                    carPose.damage = damage
                    // A tyre given as gone is drawn punctured, as the Grand Prix's rule would have it.
                    carPose.punctures = damage.tyres.map { $0 >= 1 }
                }
            #endif
            entity.update(carPose, frameSeconds: seconds)
            let ground = abs(carPose.forwardSpeed) > 5 ? surfaceAt(session.track, carPose.position) : .asphalt
            if id == session.followed { followedGround = ground }
            entity.showEffects(
                carPose, ground: ground,
                soil: soil, wetness: rain == nil ? 0 : wetness, mist: mist, frameSeconds: seconds)
            if id == session.followed, cameraRig.mode == .firstPerson { entity.showDisplay(carPose, frameSeconds: seconds) }
            if rain != nil { entity.setWet(wetness, frameSeconds: seconds) }
        }
        debris.update(seconds, cars: poses.values)
        var flags = session.yellowFlags
        #if DEBUG
            if flags.isEmpty, let start = session.current.car(session.followed)?.position,
                let dev = DevOptions.yellowFlag(session.track, from: start)
            {
                flags = [dev]
            }
        #endif
        trackDebris.show(flags, session.track) { [session] id in session.livery(id).body }
        trackDebris.update(seconds)
        for id in cars.keys where poses[id] == nil {
            cars.removeValue(forKey: id)?.root.removeFromParent()
        }
        if poses[safetyCarId] == nil, let gone = safetyCar {
            gone.root.removeFromParent()
            safetyCar = nil
        }
        guard let pose = poses[session.followed] ?? poses.values.first else { return }
        let ghostPose = session.ghostPose(alpha: alpha)
        if ghost == nil, ghostPose != nil {
            let made = CarEntity(livery: session.livery(session.playerId))
            made.makeGhost()
            anchor.addChild(made.root)
            ghost = made
        }
        ghost?.root.isEnabled = ghostPose != nil
        if let ghostPose { ghost?.update(ghostPose, frameSeconds: seconds) }
        let now = CACurrentMediaTime()
        let state = session.current
        hud.update(state, carId: session.playerId, now: now)
        if let player = state.car(session.playerId) {
            debug.update(state, car: player, input: session.lastInput, now: now)
        }
        cameraRig.update(pose, frameSeconds: seconds, lookBack: session.controls.lookBack, ground: followedGround)
        #if DEBUG
            DevOptions.moveOnTour(cameraRig.camera, session.track, frame: frames)
        #endif
        mist.update(
            camera: cameraRig.camera.transformMatrix(relativeTo: nil), light: night ? 0.3 : Float(0.85 - 0.45 * stage.cloud), seconds: Float(seconds))
        let eye = cameraRig.camera.position(relativeTo: nil)
        turf?.show(from: eye)
        crowd?.show(from: eye)
        if let film {
            // A change of camera, or looking back, is a cut: nothing smears across it.
            let cut = filmedMode != cameraRig.mode || filmedBack != session.controls.lookBack
            filmedMode = cameraRig.mode
            filmedBack = session.controls.lookBack
            film.aim(
                cameraRig.camera.transformMatrix(relativeTo: nil),
                cars: poses.values.map {
                    .init(
                        place: SIMD4($0.worldPosition, Float($0.heading)), slope: Float(tan($0.pitch)),
                        bank: Float(tan($0.roll)))
                }, ground: Float(pose.y), seconds: deltaTime, cut: cut)
        }
        // The sun's direction (its shadows are fitted to the camera's view, wherever it is).
        sun.look(at: pose.worldPosition, from: pose.worldPosition + sunDirection * 50, relativeTo: nil)
        fill?.orientation = cameraRig.camera.orientation(relativeTo: nil) * simd_quatf(angle: -0.3, axis: SIMD3(1, 0, 0))
        if let rain {
            let camera = cameraRig.camera.position(relativeTo: nil)
            rain.update(stage, camera: camera, road: Float(pose.y), seconds: seconds)
            showWeather(stage, camera: camera)
        }
        frames += 1
        #if os(macOS)
            if frames == 60, let view {
                func dump(_ l: CALayer, _ d: Int) {
                    NSLog("PROBE %@ %@ scale %f size %@", String(repeating: " ", count: d), String(describing: type(of: l)), l.contentsScale, NSStringFromSize(l.bounds.size))
                    if let m = l as? CAMetalLayer { NSLog("PROBE drawable %@", NSStringFromSize(m.drawableSize)) }
                    for c in l.sublayers ?? [] { dump(c, d + 1) }
                }
                if let l = view.layer { dump(l, 0) }
            }
            if frames == 90, let view, let f = ProcessInfo.processInfo.environment["ALTF1_PROBE_SCALE"].flatMap(Double.init) {
                func apply(_ l: CALayer) {
                    if let m = l as? CAMetalLayer {
                        m.contentsScale = f
                        m.drawableSize = CGSize(width: m.bounds.width * f, height: m.bounds.height * f)
                        NSLog("PROBE set drawable %@", NSStringFromSize(m.drawableSize))
                    }
                    for c in l.sublayers ?? [] { apply(c) }
                }
                if let l = view.layer { apply(l) }
            }
        #endif
        #if DEBUG
            DevOptions.pressKeys(frame: frames)
            if let view { DevOptions.snapshotIfDue(view, frame: frames) }
        #endif
    }
}
