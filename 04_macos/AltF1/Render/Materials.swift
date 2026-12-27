import Metal
import RealityKit

/// The track's materials: the lifelike ones (`LifelikeMaterials.track`) and a few plain finishes.
struct RaceMaterials {
    let asphalt: CustomMaterial
    /// The pit lane's: worn evenly, no racing line.
    let laneAsphalt: CustomMaterial
    let line: CustomMaterial
    let gravel: CustomMaterial
    /// The road's dusty shoulder.
    let verge: CustomMaterial
    let steel: CustomMaterial
    /// A guard rail painted white (Monaco's tunnel).
    let whiteSteel: PhysicallyBasedMaterial
    let concrete: CustomMaterial
    let board: CustomMaterial
    let checker: PhysicallyBasedMaterial
    let post: PhysicallyBasedMaterial
    /// The tyre walls' belt and tyres, and a debris fence's mesh that thins to a veil far off.
    let belt: PhysicallyBasedMaterial
    let rubber: PhysicallyBasedMaterial
    let wire: PhysicallyBasedMaterial

    init(
        asphalt: CustomMaterial, laneAsphalt: CustomMaterial, line: CustomMaterial, gravel: CustomMaterial, verge: CustomMaterial,
        steel: CustomMaterial, concrete: CustomMaterial, board: CustomMaterial
    ) async throws {
        (self.asphalt, self.laneAsphalt, self.line, self.gravel) = (asphalt, laneAsphalt, line, gravel)
        (self.verge, self.steel, self.concrete, self.board) = (verge, steel, concrete, board)
        async let checks = Task.detached { ProceduralTextures.checker() }.value
        async let fence = Task.detached { SceneryTextures.chainFence() }.value
        var checker = PhysicallyBasedMaterial()
        checker.baseColor = .init(texture: try await Self.texture(checks, .color))
        checker.roughness = 0.6
        checker.faceCulling = .none
        self.checker = checker

        // Blended, not cut: from afar its wires merge into a grey veil.
        let mesh = await fence
        var wire = PhysicallyBasedMaterial()
        wire.baseColor = .init(texture: try await Self.texture(mesh, .color))
        wire.metallic = 0.8
        wire.roughness = 0.45
        wire.blending = .transparent(opacity: .init(texture: try await Self.texture(SceneryTextures.alphaMask(mesh), .raw)))
        wire.faceCulling = .none
        self.wire = wire

        belt = Self.plain(0.2, roughness: 0.8)
        whiteSteel = Self.plain(0.86, roughness: 0.45)
        rubber = Self.plain(0.13, roughness: 0.85)
        post = Self.plain(0.42, roughness: 0.4, metallic: 0.8)
    }

    private static func plain(_ white: CGFloat, roughness: Float, metallic: Float = 0) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: .init(white: white, alpha: 1))
        material.roughness = .init(floatLiteral: roughness)
        material.metallic = .init(floatLiteral: metallic)
        material.faceCulling = .none
        return material
    }

    static func texture(_ image: PixelImage, _ semantic: TextureResource.Semantic) async throws
        -> MaterialParameters.Texture
    {
        let resource = try await TextureResource(image: image.cgImage, options: .init(semantic: semantic))
        return MaterialParameters.Texture(resource, sampler: tiling)
    }

    /// Repeats in both directions, trilinear with 16× anisotropy: crisp at grazing angles.
    private static var tiling: MaterialParameters.Texture.Sampler {
        let descriptor = MTLSamplerDescriptor()
        descriptor.sAddressMode = .repeat
        descriptor.tAddressMode = .repeat
        descriptor.minFilter = .linear
        descriptor.magFilter = .linear
        descriptor.mipFilter = .linear
        descriptor.maxAnisotropy = 16
        return MaterialParameters.Texture.Sampler(descriptor)
    }
}
