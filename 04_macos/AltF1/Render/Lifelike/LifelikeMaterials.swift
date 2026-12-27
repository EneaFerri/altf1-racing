import AltF1Core
import AppKit
import Metal
import RealityKit

/// The lifelike surfaces' materials (`Surfaces.metal`, 01_docs/macos.md#lifelike):
/// a road worn by the racing line, painted lines and kerbs under tyre marks, grass, gravel, concrete,
/// steel and leaves up close as well as far off.
@MainActor
struct LifelikeMaterials {
    private let textures: LifelikeTextures
    private let look: CircuitLook
    private let grassTones: (dark: SIMD3<Float>, light: SIMD3<Float>)
    /// What the lap does to its road, sample by sample (`lap`).
    private let lap: TextureResource
    private let lapLength: Float
    /// The barriers' boards, in the circuit's own colours.
    private let boards: TextureResource

    static func load(_ track: Track, _ look: CircuitLook, _ props: CircuitProps?) async throws -> LifelikeMaterials {
        async let textures = LifelikeTextures.load()
        let values = await Task.detached { lapValues(track) }.value
        let tones = props?.grass.map { (PropsTextures.rgb($0.dark), PropsTextures.rgb($0.light)) }
            ?? look.grass.map { (SceneryTextures.rgb($0.dark), SceneryTextures.rgb($0.light)) }
            ?? (SIMD3(0.23, 0.33, 0.12), SIMD3(0.42, 0.52, 0.2))
        // The kerbs' colours, but white and black.
        let kerbs = (props?.kerbs.map { PropsTextures.rgb($0) } ?? look.kerbs.flatMap(\.colors)).filter { $0.min() < 0.7 && $0.max() > 0.12 }
        let colors = (kerbs.first ?? SIMD3(0.7, 0.06, 0.08), kerbs.last ?? SIMD3(0.1, 0.2, 0.5))
        let boards = await Task.detached { LifelikeSigns.barrierBoards(track.name, colors) }.value
        return LifelikeMaterials(
            textures: try await textures, look: look, grassTones: (turf(tones.0) * 0.5, turf(tones.1) * 0.55),
            lap: try await LifelikeTextures.row(values), lapLength: Float(track.length),
            boards: try await TextureResource(image: boards.cgImage, options: .init(semantic: .color)))
    }

    /// The racing line's offset (m), how hard the cars brake (0…1), how hard they corner (−1…1, +
    /// right) and the road's half width (m), evenly along the lap: from the fastest bot's own plan.
    private nonisolated static func lapValues(_ track: Track) -> [SIMD4<Float>] {
        let plan = buildBotPlan(track, .baseline, .baseline(.medium))
        let n = track.samples.count
        let step = track.length / Double(n)
        var values = (0..<n).map { i -> SIMD4<Float> in
            let (v, next) = (plan.speed[i], plan.speed[(i + 1) % n])
            let slowing = max(0, (v * v - next * next) / (2 * step))
            let (a, b, c) = (plan.line[(i + n - 3) % n], plan.line[i], plan.line[(i + 3) % n])
            let turn = remainder((c - b).heading - (b - a).heading, 2 * .pi)
            let bend = turn / max(1, a.distance(to: b) + b.distance(to: c)) * 2
            // The sample's own bend tells which way it turns.
            let push = abs(bend) * v * v * (track.samples[i].curvature < 0 ? -1 : 1)
            return SIMD4(
                Float(plan.lateral[i]), Float(min(1, slowing / 30)), Float(max(-1, min(1, push / 30))), Float(track.samples[i].halfWidth))
        }
        // Rubber goes down before and after: spread along the lap.
        for _ in 0..<2 {
            let before = values
            let reach = max(1, Int(12 / step))
            for i in 0..<n {
                var sum = SIMD4<Float>.zero
                for d in -reach...reach { sum += before[((i + d) % n + n) % n] }
                sum /= Float(2 * reach + 1)
                values[i] = SIMD4(before[i].x, sum.y, sum.z, before[i].w)
            }
        }
        return values
    }

    nonisolated static func linear(_ c: SIMD3<Float>) -> SIMD3<Float> {
        SIMD3(powf(c.x, 2.2), powf(c.y, 2.2), powf(c.z, 2.2))
    }

    /// A lawn's tone in linear light, less lush than on the web: straw and shade among the blades.
    private nonisolated static func turf(_ c: SIMD3<Float>) -> SIMD3<Float> {
        let l = linear(c)
        return l + (SIMD3(1.05, 1, 0.62) * simd_dot(l, SIMD3(0.21, 0.72, 0.07)) - l) * 0.3
    }

    /// A colour given in linear light.
    private static func tint(_ c: SIMD3<Float>) -> NSColor {
        let s = SIMD3(powf(c.x, 1 / 2.2), powf(c.y, 1 / 2.2), powf(c.z, 1 / 2.2))
        return NSColor(red: CGFloat(s.x), green: CGFloat(s.y), blue: CGFloat(s.z), alpha: 1)
    }

    private static func surface(_ shader: String, sway: String? = nil) throws -> CustomMaterial {
        guard let library = LifelikeTextures.library else { throw LifelikeTextures.Failure.noGPU }
        var material = try CustomMaterial(
            surfaceShader: .init(named: shader, in: library), geometryModifier: sway.map { .init(named: $0, in: library) },
            lightingModel: .lit)
        material.faceCulling = .none
        return material
    }

    private static func surface(
        _ shader: String, _ grain: LifelikeTextures.Grain, tint: SIMD3<Float>, _ value: SIMD4<Float> = .zero, custom: TextureResource? = nil
    ) throws -> CustomMaterial {
        var material = try surface(shader)
        material.baseColor = .init(.init(tint: Self.tint(tint), texture: .init(grain.tones)))
        material.normal = .init(texture: .init(grain.normals))
        material.custom = .init(value: value, texture: custom.map { .init($0) })
        return material
    }

    /// Dust: the desert's sand, or the soil's.
    private var dust: SIMD3<Float> { look.ground == .sand ? SIMD3(0.42, 0.31, 0.18) : SIMD3(0.2, 0.17, 0.125) }

    /// How much of the floodlights reaches the ground beyond the walls.
    private var dark: Float { look.dusk ? 0.55 : look.night ? 0.32 : 1 }

    /// The track's own materials.
    func track(laneFloor: String? = nil) async throws -> RaceMaterials {
        var verge = try Self.surface("vergeSurface", textures.asphalt, tint: dust * dark)
        verge.blending = .transparent(opacity: 1.0)
        return try await RaceMaterials(
            asphalt: Self.surface("roadSurface", textures.asphalt, tint: dust, SIMD4(lapLength, look.asphalt, 0, 0), custom: lap),
            laneAsphalt: lane(laneFloor),
            line: Self.surface("paintSurface", textures.asphalt, tint: SIMD3(repeating: 0.48)),
            gravel: Self.surface("looseSurface", textures.gravel, tint: SIMD3(0.5, 0.42, 0.31) * (look.night ? 0.55 : 1), SIMD4(1.9, 1, 0, 0)),
            verge: verge,
            steel: Self.surface("steelSurface", textures.concrete, tint: SIMD3(0.56, 0.58, 0.6)),
            concrete: Self.surface("barrierSurface", textures.concrete, tint: SIMD3(0.42, 0.41, 0.385), SIMD4(4, 0, 1.1, 0)),
            board: Self.surface("boardSurface", textures.concrete, tint: .one, SIMD4(look.night ? 0.45 : 0, 0, 0, 0), custom: boards))
    }

    /// The pit lane's asphalt: worn evenly, no racing line; or its own tarmac (Monaco's red `floor`).
    func lane(_ floor: String? = nil) throws -> CustomMaterial {
        guard let floor else { return try Self.surface("roadSurface", textures.asphalt, tint: .one, SIMD4(0, 0.085, 0, 0)) }
        return try Self.surface("roadSurface", textures.asphalt, tint: Self.linear(PropsTextures.rgb(floor)), SIMD4(0, 1, 0, 0))
    }

    /// The circuit's ground, on the world's own grid: grass in its own tones, or sand.
    func grass(shade: Float = 1) throws -> CustomMaterial {
        try Self.surface(
            "grassSurface", textures.grass, tint: grassTones.light * dark * shade, SIMD4(grassTones.dark * dark * shade, 0))
    }

    func ground() throws -> CustomMaterial {
        switch look.ground {
        case .grass: try grass()
        case .sand: try Self.surface("looseSurface", textures.asphalt, tint: SIMD3(0.55, 0.42, 0.26) * dark * 1.3, SIMD4(2.3, 1.6, 0, 0))
        case .paving: try Self.surface("pavingSurface", textures.concrete, tint: SIMD3(0.36, 0.33, 0.285) * (look.night ? dark * 1.2 : 1), SIMD4(0.8, 0, 0, 0))
        }
    }

    /// Beside the road: the ground, or a street circuit's asphalt.
    func runoff() throws -> CustomMaterial {
        guard look.ground == .paving else { return try ground() }
        return try Self.surface("pavingSurface", textures.asphalt, tint: SIMD3(repeating: 0.1) * (look.night ? 0.9 : 1.1))
    }

    /// A kerb painted in `colors` (sRGB), a block of `block` m each in turn.
    func kerb(_ colors: [SIMD3<Float>]) async throws -> CustomMaterial {
        let blocks = PixelImage.render(4, colors.count * 32) { _, y in SIMD4(colors[y / 32], 1) }
        return try Self.surface(
            "kerbSurface", textures.asphalt, tint: .one, custom: try await TextureResource(image: blocks.cgImage, options: .init(semantic: .color)))
    }

    /// A painted run-off, its colours once across `image`.
    func bands(_ image: PixelImage) async throws -> CustomMaterial {
        try Self.surface(
            "bandsSurface", textures.asphalt, tint: .one, SIMD4(0.8, 0, 0, 0),
            custom: try await TextureResource(image: image.cgImage, options: .init(semantic: .color)))
    }

    /// Poured concrete of a tone (linear light).
    func concrete(_ tone: SIMD3<Float> = SIMD3(0.36, 0.355, 0.335)) throws -> CustomMaterial {
        try Self.surface("concreteSurface", textures.concrete, tint: tone)
    }

    /// Open water, seen from above of the colour `tint` (nil: `depths`, in linear light).
    func water(_ tint: UInt32?, or depths: SIMD3<Float>) throws -> CustomMaterial {
        let seen = tint.map { Self.linear(SceneryTextures.rgb($0)) * 0.36 } ?? depths
        return try Self.surface("waterSurface", textures.concrete, tint: seen * dark)
    }

    /// Far mountains: scrub and limestone.
    func hills() throws -> CustomMaterial {
        try Self.surface("hillSurface", textures.concrete, tint: SIMD3(0.075, 0.1, 0.045) * dark)
    }

    /// A fountain's lit water, `thick` of it hiding what is behind.
    func spray(_ thick: Float) throws -> CustomMaterial {
        var material = try Self.surface("spraySurface", textures.concrete, tint: .one, SIMD4(thick, 0, 0, 0))
        material.blending = .transparent(opacity: 1.0)
        return material
    }

    /// The puffs in the air (`Mist`): coloured by their vertices, `shape` how thick each is.
    static func mist(_ shape: TextureResource) throws -> CustomMaterial {
        guard let library = LifelikeTextures.library else { throw LifelikeTextures.Failure.noGPU }
        var material = try CustomMaterial(surfaceShader: .init(named: "mistSurface", in: library), lightingModel: .unlit)
        material.baseColor = .init(texture: .init(shape))
        material.blending = .transparent(opacity: 1.0)
        material.faceCulling = .none
        material.writesDepth = false
        return material
    }

    /// Las Vegas' Sphere, its picture moving.
    func ledSphere() throws -> CustomMaterial {
        try Self.surface("sphereSurface", textures.concrete, tint: .one)
    }

    /// Grass blades standing by the road.
    func blades() throws -> CustomMaterial {
        var material = try Self.surface("bladeSurface", sway: "bladeSway")
        material.baseColor = .init(.init(tint: Self.tint(grassTones.light * dark)))
        material.custom = .init(value: SIMD4(grassTones.dark * dark, 0))
        return material
    }

    /// The spectators and their seats (`Crowd`): `seat` and `shirts` in sRGB.
    func fans(seat: SIMD3<Float>, shirts: [SIMD3<Float>]) async throws -> CustomMaterial {
        let palette = Crowd.palette(seat: seat, shirts: shirts)
        var material = try Self.surface("fanSurface", sway: "fanSway")
        material.baseColor = .init(
            .init(texture: .init(try await TextureResource(image: palette.cgImage, options: .init(semantic: .color, mipmapsMode: .none)))))
        return material
    }

    /// Leaves cut out of their cards.
    func foliage(_ cut: PhysicallyBasedMaterial, _ mask: MaterialParameters.Texture) throws -> CustomMaterial {
        // Opaque, its shader dropping what is not leaf: blended, the empty parts of a card still shine.
        var material = try Self.surface("foliageSurface", sway: "foliageSway")
        material.baseColor = .init(.init(texture: cut.baseColor.texture))
        material.custom = .init(value: SIMD4(look.night ? .zero : look.air.sun, 0), texture: .init(mask))
        return material
    }

    /// The dense inside of a crown: the leaves of `albedo` in each other's shade.
    func thicket(_ albedo: MaterialParameters.Texture) throws -> CustomMaterial {
        var material = try Self.surface("thicketSurface", sway: "foliageSway")
        material.baseColor = .init(.init(texture: albedo))
        return material
    }
}
