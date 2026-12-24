import AltF1Core
import Foundation
import Metal
import RealityKit
import simd

/// A race's air: where the sun stands when the real race starts, how cloudy
/// and how hazy the day.
struct RaceAir: Sendable {
    /// The sun's compass bearing and height (degrees); at dusk, where it went down.
    var bearing: Double = 215
    var height: Double = 47
    /// Share of the sky under cumulus, 0…1.
    var cover: Float = 0.42
    /// 1: a clear day's air; more: whiter, softer far away.
    var haze: Float = 1

    /// Towards north on the circuit's ground: its layout is turned to run as its map is drawn.
    var north = Vec2(0, -1)

    /// Towards the sun, on the circuit's ground.
    var sun: SIMD3<Float> {
        let (b, h) = (bearing * .pi / 180, height * .pi / 180)
        let east = Vec2(-north.z, north.x)
        let flat = north * (cos(b) * cos(h)) + east * (sin(b) * cos(h))
        return SIMD3(Float(flat.x), Float(sin(h)), Float(flat.z))
    }
}

/// The lifelike sky: drawn once per race on the GPU (`Sky.metal`) into a cube map in high dynamic
/// range, as the background; and a smaller one without the sun's disc (the sun is its own light) to
/// light the scene.
@MainActor
enum LifelikeSky {
    /// `SkyFrame` in Sky.metal.
    private struct Frame {
        var sun: SIMD4<Float>
        var air: SIMD4<Float>
        var kind: SIMD4<Float>
        var face: UInt32 = 0
        var from: SIMD2<UInt32> = .zero
        var size: UInt32 = 0
    }

    enum Failure: Error { case noGPU }

    static func make(_ air: RaceAir, night: Bool, dusk: Bool, size: Int) async throws -> (sky: EnvironmentResource, light: EnvironmentResource) {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
            let library = device.makeDefaultLibrary(), let function = library.makeFunction(name: "skyCube"),
            let shaping = library.makeFunction(name: "cloudShapes")
        else { throw Failure.noGPU }
        let pipeline = try await device.makeComputePipelineState(function: function)
        let shapes = try await cloudShapes(device, queue, try await device.makeComputePipelineState(function: shaping))
        let sun = air.sun
        let west = simd_normalize(SIMD2(sun.x, sun.z))
        func frame(disc: Bool) -> Frame {
            Frame(
                sun: SIMD4(sun, disc ? 1 : 0), air: SIMD4(air.cover, air.haze, 1, Float(air.bearing) / 360),
                kind: SIMD4(night && !dusk ? 1 : 0, dusk ? 1 : 0, west.x, west.y))
        }
        let sky = try await environment(frame(disc: true), size: size, shapes, device, queue, pipeline, specular: 128)
        let light = try await environment(frame(disc: false), size: 512, shapes, device, queue, pipeline, specular: 512)
        return (sky, light)
    }

    /// The clouds' shapes, a block of tiling noise (`cloudShapes` in Sky.metal).
    private static func cloudShapes(
        _ device: any MTLDevice, _ queue: any MTLCommandQueue, _ pipeline: any MTLComputePipelineState
    ) async throws -> any MTLTexture {
        let side = 128
        let descriptor = MTLTextureDescriptor()
        descriptor.textureType = .type3D
        descriptor.pixelFormat = .rgba16Float
        (descriptor.width, descriptor.height, descriptor.depth) = (side, side, side)
        descriptor.usage = [.shaderWrite, .shaderRead]
        descriptor.storageMode = .private
        guard let texture = device.makeTexture(descriptor: descriptor), let commands = queue.makeCommandBuffer(),
            let encoder = commands.makeComputeCommandEncoder()
        else { throw Failure.noGPU }
        encoder.setComputePipelineState(pipeline)
        encoder.setTexture(texture, index: 0)
        encoder.dispatchThreads(
            MTLSize(width: side, height: side, depth: side), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 4))
        encoder.endEncoding()
        await LifelikeTextures.finished(commands)
        return texture
    }

    private static func environment(
        _ frame: Frame, size: Int, _ shapes: any MTLTexture, _ device: any MTLDevice, _ queue: any MTLCommandQueue,
        _ pipeline: any MTLComputePipelineState, specular: Int
    ) async throws -> EnvironmentResource {
        let descriptor = MTLTextureDescriptor.textureCubeDescriptor(pixelFormat: .rgba16Float, size: size, mipmapped: false)
        descriptor.usage = [.shaderWrite, .shaderRead]
        descriptor.storageMode = .private
        guard let cube = device.makeTexture(descriptor: descriptor) else { throw Failure.noGPU }
        // In tiles: no single piece of work holds the GPU for long.
        let tile = 256
        for face in 0..<6 {
            for y in stride(from: 0, to: size, by: tile) {
                guard let commands = queue.makeCommandBuffer(), let encoder = commands.makeComputeCommandEncoder() else { throw Failure.noGPU }
                encoder.setComputePipelineState(pipeline)
                encoder.setTexture(cube, index: 0)
                encoder.setTexture(shapes, index: 1)
                var f = frame
                f.face = UInt32(face)
                f.size = UInt32(size)
                for x in stride(from: 0, to: size, by: tile) {
                    f.from = SIMD2(UInt32(x), UInt32(y))
                    encoder.setBytes(&f, length: MemoryLayout<Frame>.stride, index: 0)
                    let width = pipeline.threadExecutionWidth
                    encoder.dispatchThreads(
                        MTLSize(width: tile, height: tile, depth: 1),
                        threadsPerThreadgroup: MTLSize(width: width, height: pipeline.maxTotalThreadsPerThreadgroup / width, depth: 1))
                }
                encoder.endEncoding()
                await LifelikeTextures.finished(commands)
            }
        }
        let low = try LowLevelTexture(
            descriptor: .init(textureType: .typeCube, pixelFormat: .rgba16Float, width: size, height: size, textureUsage: [.shaderRead]))
        guard let commands = queue.makeCommandBuffer(), let blit = commands.makeBlitCommandEncoder() else { throw Failure.noGPU }
        blit.copy(from: cube, to: low.replace(using: commands))
        blit.endEncoding()
        await LifelikeTextures.finished(commands)
        return try await EnvironmentResource(
            cube: try await TextureResource(from: low), options: .init(samplingQuality: .normal, specularCubeDimension: specular))
    }
}
