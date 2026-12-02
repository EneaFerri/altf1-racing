import AltF1Core
import AppKit
import Combine
import RealityKit
import SwiftUI

/// What the race scene needs ready before it is drawn: the materials and the sky (and, where it
/// may rain, the overcast one).
struct RaceAssets {
    let materials: RaceMaterials
    let sky: EnvironmentResource
    /// A rainy day's sky (2.8); nil where it never rains.
    var overcast: EnvironmentResource? = nil
    /// The same sky on the clouds' dome, fading in over the clear one as it clouds over.
    var overcastDome: TextureResource? = nil

    /// `night`: a night race's dark sky (Singapore); `rain`: the overcast sky too (São Paulo).
    static func load(night: Bool = false, rain: Bool = false) async throws -> RaceAssets {
        async let materials = RaceMaterials.load()
        let skyImage = await Task.detached { (night ? ProceduralTextures.nightSky() : ProceduralTextures.sky()).cgImage }.value
        let sky = try await environment(skyImage)
        var overcast: EnvironmentResource?
        var dome: TextureResource?
        if rain {
            let image = await Task.detached { ProceduralTextures.overcastSky().cgImage }.value
            overcast = try await environment(image)
            dome = try await TextureResource(image: image, options: .init(semantic: .color))
        }
        return RaceAssets(materials: try await materials, sky: sky, overcast: overcast, overcastDome: dome)
    }

    private static func environment(_ image: CGImage) async throws -> EnvironmentResource {
        if #available(macOS 27.0, *) {
            return try await EnvironmentResource(
                equirectangular: image, options: .init(samplingQuality: .high, specularCubeDimension: 512))
        }
        return try await EnvironmentResource(equirectangular: image)
    }
}

/// The 3D view of a race: RealityKit's `ARView` (non-AR on the Mac), in SwiftUI.
struct RaceViewport: NSViewRepresentable {
    let session: any RaceSession
    let assets: RaceAssets
    let cameraRig: CameraRig
    let hud: TimingHud
    let debug: DebugOverlay
    /// The circuit's surroundings, when it has them (X.5).
    let scenery: CircuitSceneryResult?

    func makeCoordinator() -> RaceRenderer {
        RaceRenderer(session: session, cameraRig: cameraRig, hud: hud, debug: debug)
    }

    func makeNSView(context: Context) -> ARView {
        let view = ARView(frame: .zero)
        context.coordinator.attach(to: view, assets: assets, scenery: scenery)
        return view
    }

    func updateNSView(_ view: ARView, context: Context) {}

    static func dismantleNSView(_ view: ARView, coordinator: RaceRenderer) {
        coordinator.detach()
    }
}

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
    private let debris = Debris()
    private let hud: TimingHud
    private let debug: DebugOverlay
    private let sun = DirectionalLight()
    private var update: (any Cancellable)?
    private weak var view: ARView?
    private var frames = 0
    /// A night race: the light comes from overhead (the floodlights), not from the sun.
    private var night = false
    /// The own pit box painted yellow, and which box it is (it follows `session.ownPitBox`).
    private var ownBoxMark: ModelEntity?
    private var markedBox: Int?
    /// The rain (2.8): only where it may rain.
    private var rain: RainEffects?
    /// The skies: clear and, where it may rain, overcast; which one is up, and which one lights.
    private var assets: RaceAssets?
    private var overcastShown = false
    private var overcastLighting = false
    /// The clouds coming over (2.8): the overcast sky on a dome round the camera, as opaque as it is
    /// cloudy (the cloud last drawn).
    private var cloudDome: ModelEntity?
    private var domeCloud = -1.0

    init(session: any RaceSession, cameraRig: CameraRig, hud: TimingHud, debug: DebugOverlay) {
        self.session = session
        self.cameraRig = cameraRig
        self.hud = hud
        self.debug = debug
    }

    func attach(to view: ARView, assets: RaceAssets, scenery: CircuitSceneryResult?) {
        self.view = view
        self.assets = assets
        view.environment.background = .skybox(assets.sky)
        view.environment.lighting.resource = assets.sky
        night = scenery?.look.night ?? false
        // A circuit whose landmarks stand far off sees further (Jeddah's).
        cameraRig.camera.camera.far = scenery?.look.farPlane ?? CircuitLook.defaultFarPlane
        // A night race: the dark sky lights little; the floodlights, a cool white from high above,
        // light the track.
        view.environment.lighting.intensityExponent = night ? 1.2 : 0.15
        sun.light.intensity = night ? 9000 : 14000
        sun.light.color =
            night ? NSColor(red: 0.9, green: 0.94, blue: 1, alpha: 1) : NSColor(red: 1, green: 0.96, blue: 0.9, alpha: 1)
        // Shadows fitted to the camera: sharp near it, softer far off (cascades), so that buildings,
        // stands and trees shade the road wherever they stand. High: everywhere in view (300 m, four
        // cascades); Balanced: 150 m, two (each cascade draws the scene once more, from the sun).
        let quality = GraphicsQuality.current
        var shadow = DirectionalLightComponent.Shadow(
            shadowProjection: .automatic(maximumDistance: quality.shadowDistance), depthBias: 0.5)
        if #available(macOS 27.0, *) { shadow.cascades = .fixed(quality.shadowCascades, bias: 0.85) }
        sun.shadow = shadow
        if ProcessInfo.processInfo.environment["ALTF1_PROBE"] == "noshadow" { sun.shadow = nil }
        anchor.addChild(sun)

        if let track = try? TrackMesh.build(
            session.track, assets.materials, wallStyles: scenery?.wallStyles,
            groundPlane: !(scenery?.hasGround ?? false), runoff: scenery?.runoff, runoffPaint: scenery?.runoffPaint,
            runoffPaintAtKerbs: scenery?.runoffPaintAtKerbs, runoffPaintAcross: scenery?.runoffPaintAcross,
            kerbs: scenery?.kerbs ?? [], flatLand: scenery?.flatLand ?? false)
        {
            anchor.addChild(track)
            // The grass to the horizon casts no shadow: the sun's shadows fit what casts them, and
            // 6 km of flat ground would leave them a blur.
            track.findEntity(named: "ground")?.components.set(DynamicLightShadowComponent(castsShadow: false))
            if session.mayRain {
                let effects = RainEffects(track: session.track)
                effects.wets(track)
                anchor.addChild(effects.root)
                rain = effects
            }
        }
        markOwnBox()
        if let scenery {
            anchor.addChild(scenery.entity)
            // The ground round the track gets wet too (not the buildings, trees or water).
            for name in ["groundLow", "groundHigh", "pitLane", "pitConcrete", "standConcrete"] {
                if let part = scenery.entity.findEntity(named: name) { rain?.wets(part) }
            }
        }
        anchor.addChild(debris.root)
        anchor.addChild(trackDebris.root)
        anchor.addChild(cameraRig.camera)
        if #available(macOS 27.0, *) {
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
        guard let view, let assets, let overcast = assets.overcast, !night else { return }
        let cloud = stage.cloud
        let lighting = overcastLighting ? cloud >= 0.45 : cloud >= 0.5
        if lighting != overcastLighting {
            overcastLighting = lighting
            view.environment.lighting.resource = lighting ? overcast : assets.sky
            view.environment.lighting.intensityExponent = lighting ? 0.45 : 0.15
        }
        let behind = overcastShown ? cloud >= 0.95 : cloud >= 0.97
        if behind != overcastShown {
            overcastShown = behind
            view.environment.background = .skybox(behind ? overcast : assets.sky)
        }
        sun.light.intensity = Float(14000 * (1 - 0.82 * cloud))
        // The dome: shown between clear and fully overcast, as opaque as it is cloudy.
        let showDome = cloud > 0.001 && cloud < 0.999
        if showDome, cloudDome == nil, let texture = assets.overcastDome {
            let dome = ModelEntity(mesh: .generateSphere(radius: Self.domeRadius))
            // Seen from inside: mirrored, so that its faces turn in.
            dome.scale = SIMD3(-1, 1, 1)
            dome.components.set(DynamicLightShadowComponent(castsShadow: false))
            dome.model?.materials = [Self.domeMaterial(texture, opacity: 0)]
            anchor.addChild(dome)
            cloudDome = dome
        }
        guard let dome = cloudDome, let texture = assets.overcastDome else { return }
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
        material.color = .init(tint: NSColor(white: 0.96, alpha: 1), texture: .init(texture))
        material.blending = .transparent(opacity: .init(floatLiteral: opacity))
        return material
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

    private func frame(_ deltaTime: Double) {
        let (alpha, seconds) = session.advance(deltaTime)
        markOwnBox()
        var stage = session.weatherStage
        #if DEBUG
            if let dev = DevOptions.wetness { stage = steadyWeatherStage(dev) }
        #endif
        let wetness = stage.wet
        var poses = session.poses(alpha: alpha)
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
                if let damage = DevOptions.damage(frame: frames) { carPose.damage = damage }
            #endif
            entity.update(carPose, frameSeconds: seconds)
            if rain != nil { entity.setWet(wetness, speed: abs(carPose.forwardSpeed), frameSeconds: seconds) }
        }
        debris.update(seconds)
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
        cameraRig.update(pose, frameSeconds: seconds, lookBack: session.keyboard.lookBack)
        // The sun's direction (its shadows are fitted to the camera's view, wherever it is).
        let direction = night ? simd_normalize(SIMD3<Float>(0.15, 1, 0.1)) : ProceduralTextures.sunDirection
        sun.look(at: pose.worldPosition, from: pose.worldPosition + direction * 50, relativeTo: nil)
        if let rain {
            let camera = cameraRig.camera.position(relativeTo: nil)
            rain.update(stage, camera: camera, road: Float(pose.y), seconds: seconds)
            showWeather(stage, camera: camera)
        }
        frames += 1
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
        #if DEBUG
            DevOptions.pressKeys(frame: frames)
            if let view { DevOptions.snapshotIfDue(view, frame: frames) }
        #endif
    }
}
