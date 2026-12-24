import Foundation
import Metal
import MetalPerformanceShaders
import RealityKit
import simd

/// The film pass: what a camera adds to the scene RealityKit draws (01_docs/macos.md#film). Shade
/// where surfaces meet, air that thickens with distance, motion blur at speed (never on the cars),
/// a glow round what is bright, a broadcast's grade. One per race view, on `ARView`'s post-process
/// callback, which runs on the renderer's own thread (`aim` on the main one: hence the lock); how much
/// of it is `GraphicsQuality.film`.
nonisolated final class RaceFilm: @unchecked Sendable {
    /// What of it is drawn.
    enum Level: Sendable {
        /// Haze and grade only: one light pass.
        case light
        case full
    }

    /// The scene's light, as the film needs it.
    struct Look: Sendable {
        /// The air's colour far off (linear), how thick it is per metre, its fall-off with height (1/m).
        var haze: SIMD3<Float>
        var density: Float
        var falloff: Float = 1 / 400
        /// Towards the sun; how much it warms the air in front of it.
        var sun: SIMD3<Float>
        var glare: Float
        var contrast: Float = 1.04
        var saturation: Float = 0.94
        var bloom: Float = 0.1
    }

    /// `FilmFrame` in Film.metal.
    private struct Frame {
        var clipToWorld = matrix_identity_float4x4
        var worldToClip = matrix_identity_float4x4
        var beforeToClip = matrix_identity_float4x4
        var eye = SIMD4<Float>.zero
        var sun = SIMD4<Float>.zero
        var haze = SIMD4<Float>.zero
        var grade = SIMD4<Float>.zero
        var look = SIMD4<Float>.zero
        var lens = SIMD4<Float>.zero
        var cars: UInt32 = 0
        var samples: UInt32 = 0
        var size = SIMD2<UInt32>.zero
    }

    private static let maxCars = 20
    /// How long the shutter stays open (s): a broadcast camera's at speed.
    private static let shutter: Float = 1 / 110
    private static let blurSamples: UInt32 = 9

    private let level: Level
    private let look: Look
    private let lock = NSLock()
    /// This frame's camera and cars (x, y, z, heading), set before it is drawn.
    private var camera = matrix_identity_float4x4
    private var cars: [Car] = []
    private var frameSeconds: Float = 1 / 60
    /// The road's height under the followed car: the haze thins above it.
    private var ground: Float = 0
    /// The last frame's camera, to know how the view moved; nil: a cut, nothing smears.
    private var before: simd_float4x4?

    private var gather: (any MTLComputePipelineState)?
    private var smooth: (any MTLComputePipelineState)?
    private var bright: (any MTLComputePipelineState)?
    private var finish: (any MTLComputePipelineState)?
    private var glowBlur: MPSImageGaussianBlur?
    private var wideBlur: MPSImageGaussianBlur?
    private var gathered: (any MTLTexture)?
    private var smoothed: (any MTLTexture)?
    private var glow: [any MTLTexture] = []

    init(level: Level, look: Look) {
        self.level = level
        self.look = look
    }

    /// `FilmCar` in Film.metal.
    struct Car {
        var place: SIMD4<Float>
        var lean: SIMD4<Float>

        /// On the road at `place` (x, y, z, heading), the road climbing by `slope` along its way and
        /// by `bank` towards its right.
        init(place: SIMD4<Float>, slope: Float = 0, bank: Float = 0) {
            self.place = place
            lean = SIMD4(slope, bank, 0, 0)
        }
    }

    /// The camera's transform and the cars for the frame about to be drawn; `cut`: the view jumped.
    func aim(_ camera: simd_float4x4, cars: [Car], ground: Float, seconds: Double, cut: Bool = false) {
        lock.lock()
        defer { lock.unlock() }
        self.ground = ground
        before = cut ? nil : self.camera
        self.camera = camera
        self.cars = Array(cars.prefix(Self.maxCars))
        frameSeconds = Float(max(seconds, 1.0 / 240))
    }

    /// The view's callback.
    var callback: @Sendable (ARView.PostProcessContext) -> Void { { self.draw($0) } }

    private func prepare(_ device: any MTLDevice) {
        guard let library = device.makeDefaultLibrary() else { return }
        func pipeline(_ name: String) -> (any MTLComputePipelineState)? {
            library.makeFunction(name: name).flatMap { try? device.makeComputePipelineState(function: $0) }
        }
        finish = pipeline("filmFinish")
        guard level == .full else { return }
        gather = pipeline("filmGather")
        smooth = pipeline("filmSmooth")
        bright = pipeline("filmBright")
        glowBlur = MPSImageGaussianBlur(device: device, sigma: 2.5)
        wideBlur = MPSImageGaussianBlur(device: device, sigma: 14)
        glowBlur?.edgeMode = .clamp
        wideBlur?.edgeMode = .clamp
    }

    private func draw(_ context: ARView.PostProcessContext) {
        let source = context.sourceColorTexture
        let target = context.targetColorTexture
        let commands = context.commandBuffer
        if finish == nil { prepare(context.device) }
        guard let finish else {
            // No shader (never expected): the frame as it was drawn.
            let blit = commands.makeBlitCommandEncoder()
            blit?.copy(from: source, to: target)
            blit?.endEncoding()
            return
        }
        let full = level == .full && gather != nil
        makeTextures(context.device, width: source.width, height: source.height, full: full)
        guard let gathered, let smoothed, glow.count == 3 else { return }
        lock.lock()
        var frame = self.frame(context, full: full)
        let cars = self.cars
        lock.unlock()
        var places = cars + Array(repeating: Car(place: .zero), count: Self.maxCars - cars.count)
        let room = Self.maxCars * MemoryLayout<Car>.stride
        var bytes = [UInt8](repeating: 0, count: MemoryLayout<Frame>.stride + room)
        bytes.withUnsafeMutableBytes { buffer in
            buffer.baseAddress!.copyMemory(from: &frame, byteCount: MemoryLayout<Frame>.stride)
            (buffer.baseAddress! + MemoryLayout<Frame>.stride).copyMemory(from: &places, byteCount: room)
        }

        func run(_ pipeline: any MTLComputePipelineState, _ textures: [any MTLTexture]) {
            guard let encoder = commands.makeComputeCommandEncoder() else { return }
            encoder.setComputePipelineState(pipeline)
            encoder.setTextures(textures, range: 0..<textures.count)
            encoder.setBytes(bytes, length: bytes.count, index: 0)
            let width = pipeline.threadExecutionWidth
            encoder.dispatchThreads(
                MTLSize(width: textures[0].width, height: textures[0].height, depth: 1),
                threadsPerThreadgroup: MTLSize(width: width, height: pipeline.maxTotalThreadsPerThreadgroup / width, depth: 1))
            encoder.endEncoding()
        }
        if full, let gather, let smooth, let bright {
            run(gather, [gathered, context.sourceDepthTexture])
            run(smooth, [smoothed, gathered])
            run(bright, [glow[0], source])
            glowBlur?.encode(commandBuffer: commands, sourceTexture: glow[0], destinationTexture: glow[1])
            wideBlur?.encode(commandBuffer: commands, sourceTexture: glow[0], destinationTexture: glow[2])
        }
        run(finish, [target, source, context.sourceDepthTexture, smoothed, glow[1], glow[2]])
    }

    private func frame(_ context: ARView.PostProcessContext, full: Bool) -> Frame {
        let projection = context.projection
        var f = Frame()
        f.worldToClip = projection * camera.inverse
        f.clipToWorld = f.worldToClip.inverse
        let eye = camera.columns.3
        f.eye = SIMD4(eye.x, eye.y, eye.z, Float(context.time.truncatingRemainder(dividingBy: 1000)))
        f.sun = SIMD4(look.sun, look.glare)
        f.haze = SIMD4(look.haze, look.density)
        f.grade = SIMD4(look.contrast, look.saturation, 0.22, full ? look.bloom : 0)
        f.look = SIMD4(full ? 0.75 : 0, 0, 0.012, look.falloff)
        f.lens = SIMD4(projection.columns.0.x, projection.columns.1.y, ground, 0)
        f.size = SIMD2(UInt32(context.sourceColorTexture.width), UInt32(context.sourceColorTexture.height))
        guard full else { return f }
        f.samples = Self.blurSamples
        f.cars = UInt32(cars.count)
        if let before {
            // Where the camera was one shutter ago, on the way from the last frame.
            f.look.y = 1
            let share = min(1, Self.shutter / frameSeconds)
            let turn = simd_slerp(simd_quatf(camera), simd_quatf(before), share)
            var was = simd_float4x4(turn)
            was.columns.3 = camera.columns.3 + (before.columns.3 - camera.columns.3) * share
            f.beforeToClip = projection * was.inverse
        }
        return f
    }

    private func makeTextures(_ device: any MTLDevice, width: Int, height: Int, full: Bool) {
        let half = full ? 2 : max(width, height)
        let (w, h) = (max(1, width / half), max(1, height / half))
        if let gathered, gathered.width == w, gathered.height == h { return }
        func texture(_ w: Int, _ h: Int) -> (any MTLTexture)? {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba16Float, width: max(1, w), height: max(1, h), mipmapped: false)
            d.usage = [.shaderRead, .shaderWrite]
            d.storageMode = .private
            return device.makeTexture(descriptor: d)
        }
        gathered = texture(w, h)
        smoothed = texture(w, h)
        glow = (0..<3).compactMap { _ in texture(w / 2, h / 2) }
    }
}
