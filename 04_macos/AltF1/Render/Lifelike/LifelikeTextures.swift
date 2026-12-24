import Foundation
import Metal
import RealityKit

/// The lifelike surfaces' maps, drawn once on the GPU (`Grain.metal`) with their mipmaps.
@MainActor
struct LifelikeTextures {
    /// A surface's grain: its tones and height, and its normals.
    struct Grain {
        let tones: TextureResource
        let normals: TextureResource
    }

    let asphalt: Grain
    let grass: Grain
    let gravel: Grain
    let concrete: Grain

    enum Failure: Error { case noGPU }

    static let library = MTLCreateSystemDefaultDevice()?.makeDefaultLibrary()

    static func load() async throws -> LifelikeTextures {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
            let function = library?.makeFunction(name: "surfaceGrain")
        else { throw Failure.noGPU }
        let pipeline = try await device.makeComputePipelineState(function: function)
        // How deep each one's relief is, in texels.
        func grain(_ kind: Float, relief: Float) async throws -> Grain {
            try await draw(SIMD2(kind, relief), device, queue, pipeline)
        }
        return LifelikeTextures(
            asphalt: try await grain(0, relief: 2.2), grass: try await grain(1, relief: 3), gravel: try await grain(2, relief: 7),
            concrete: try await grain(3, relief: 3))
    }

    private static func draw(
        _ what: SIMD2<Float>, _ device: any MTLDevice, _ queue: any MTLCommandQueue, _ pipeline: any MTLComputePipelineState
    ) async throws -> Grain {
        let size = 1024
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: size, height: size, mipmapped: true)
        descriptor.usage = [.shaderRead, .shaderWrite]
        descriptor.storageMode = .private
        guard let tones = device.makeTexture(descriptor: descriptor), let normals = device.makeTexture(descriptor: descriptor),
            let commands = queue.makeCommandBuffer(), let encoder = commands.makeComputeCommandEncoder()
        else { throw Failure.noGPU }
        encoder.setComputePipelineState(pipeline)
        encoder.setTextures([tones, normals], range: 0..<2)
        var what = what
        encoder.setBytes(&what, length: MemoryLayout<SIMD2<Float>>.stride, index: 0)
        let width = pipeline.threadExecutionWidth
        encoder.dispatchThreads(
            MTLSize(width: size, height: size, depth: 1),
            threadsPerThreadgroup: MTLSize(width: width, height: pipeline.maxTotalThreadsPerThreadgroup / width, depth: 1))
        encoder.endEncoding()
        guard let blit = commands.makeBlitCommandEncoder() else { throw Failure.noGPU }
        let targets = try [tones, normals].map { texture in
            blit.generateMipmaps(for: texture)
            let low = try LowLevelTexture(
                descriptor: .init(
                    pixelFormat: .rgba8Unorm, width: size, height: size, mipmapLevelCount: texture.mipmapLevelCount,
                    textureUsage: [.shaderRead]))
            blit.copy(from: texture, to: low.replace(using: commands))
            return low
        }
        blit.endEncoding()
        await finished(commands)
        return Grain(tones: try await TextureResource(from: targets[0]), normals: try await TextureResource(from: targets[1]))
    }

    /// A row of values along a lap, read between them (`Surfaces.metal`'s road).
    static func row(_ values: [SIMD4<Float>]) async throws -> TextureResource {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(), let commands = queue.makeCommandBuffer() else {
            throw Failure.noGPU
        }
        let halves = values.flatMap { [half($0.x), half($0.y), half($0.z), half($0.w)] }
        let low = try LowLevelTexture(
            descriptor: .init(pixelFormat: .rgba16Float, width: values.count, height: 1, textureUsage: [.shaderRead]))
        guard let buffer = device.makeBuffer(bytes: halves, length: halves.count * 2), let blit = commands.makeBlitCommandEncoder() else {
            throw Failure.noGPU
        }
        blit.copy(
            from: buffer, sourceOffset: 0, sourceBytesPerRow: halves.count * 2, sourceBytesPerImage: halves.count * 2,
            sourceSize: MTLSize(width: values.count, height: 1, depth: 1), to: low.replace(using: commands), destinationSlice: 0,
            destinationLevel: 0, destinationOrigin: MTLOrigin())
        blit.endEncoding()
        await finished(commands)
        return try await TextureResource(from: low)
    }

    /// A half-precision float's bits (Intel Macs have no `Float16`).
    private static func half(_ value: Float) -> UInt16 {
        let bits = value.bitPattern
        let sign = UInt16((bits >> 16) & 0x8000)
        let exponent = Int((bits >> 23) & 0xFF) - 112
        guard exponent > 0 else { return sign }
        guard exponent < 31 else { return sign | 0x7BFF }
        return sign | UInt16(exponent << 10) | UInt16((bits >> 13) & 0x3FF)
    }

    /// Hands `commands` to the GPU and waits for them.
    static func finished(_ commands: any MTLCommandBuffer) async {
        await withCheckedContinuation { continuation in
            commands.addCompletedHandler { _ in continuation.resume() }
            commands.commit()
        }
    }
}
