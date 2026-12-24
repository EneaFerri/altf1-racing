import CoreGraphics
import Foundation
import simd

/// An RGBA image drawn pixel by pixel, then handed to RealityKit as a `CGImage`.
nonisolated struct PixelImage: Sendable {
    let width: Int
    let height: Int
    var data: [UInt8]

    init(width: Int, height: Int) {
        self.width = width
        self.height = height
        data = [UInt8](repeating: 255, count: width * height * 4)
    }

    /// Fills every pixel from `shade(x, y)` (RGBA, 0..1), rows in parallel.
    static func render(_ width: Int, _ height: Int, _ shade: @Sendable (Int, Int) -> SIMD4<Float>) -> PixelImage {
        var image = PixelImage(width: width, height: height)
        image.data.withUnsafeMutableBufferPointer { buffer in
            let base = buffer.baseAddress!
            nonisolated(unsafe) let pixels = base
            DispatchQueue.concurrentPerform(iterations: height) { y in
                for x in 0..<width {
                    let c = simd_clamp(shade(x, y), .zero, .one) * 255
                    let i = (y * width + x) * 4
                    pixels[i] = UInt8(c.x.rounded())
                    pixels[i + 1] = UInt8(c.y.rounded())
                    pixels[i + 2] = UInt8(c.z.rounded())
                    pixels[i + 3] = UInt8(c.w.rounded())
                }
            }
        }
        return image
    }

    var cgImage: CGImage {
        let provider = CGDataProvider(data: Data(data) as CFData)!
        return CGImage(
            width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32,
            bytesPerRow: width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
            provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
    }
}

/// The three maps of a PBR surface.
nonisolated struct SurfaceMaps: Sendable {
    let albedo: PixelImage
    let roughness: PixelImage
    let normal: PixelImage
}

/// Tileable noise and the game's surfaces drawn from it (asphalt, grass, gravel, kerbs, walls) at
/// high resolution: the realistic look of the macOS app (01_docs/macos.md#rendering). Pure CPU
/// work, done off the main thread while the race loads.
nonisolated enum ProceduralTextures {
    // MARK: Noise

    /// Hash of a lattice point to 0..1 (stable: the same texture every run).
    @inline(__always) static func hash(_ x: Int32, _ y: Int32, _ seed: Int32) -> Float {
        var h = UInt32(bitPattern: x &* 374_761_393 &+ y &* 668_265_263 &+ seed &* 1_442_695_041)
        h = (h ^ (h >> 13)) &* 1_274_126_177
        h ^= h >> 16
        return Float(h & 0xFFFFFF) / Float(0xFFFFFF)
    }

    /// Value noise at (u, v) in lattice units, wrapping every `period` cells (tileable).
    @inline(__always) static func noise(_ u: Float, _ v: Float, period: Int32, seed: Int32) -> Float {
        let x0 = Int32(floor(u))
        let y0 = Int32(floor(v))
        let fx = u - Float(x0)
        let fy = v - Float(y0)
        let sx = fx * fx * (3 - 2 * fx)
        let sy = fy * fy * (3 - 2 * fy)
        func wrap(_ i: Int32) -> Int32 { ((i % period) + period) % period }
        let a = hash(wrap(x0), wrap(y0), seed)
        let b = hash(wrap(x0 + 1), wrap(y0), seed)
        let c = hash(wrap(x0), wrap(y0 + 1), seed)
        let d = hash(wrap(x0 + 1), wrap(y0 + 1), seed)
        return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy
    }

    /// Fractal noise in 0..1 at texture coordinates (s, t) in 0..1: `octaves` layers from `period`
    /// cells across the texture, each twice as fine and half as strong.
    static func fbm(_ s: Float, _ t: Float, period: Int32, octaves: Int, seed: Int32, gain: Float = 0.5) -> Float {
        var sum: Float = 0
        var amplitude: Float = 1
        var total: Float = 0
        var p = period
        for octave in 0..<octaves {
            sum += noise(s * Float(p), t * Float(p), period: p, seed: seed &+ Int32(octave) &* 31) * amplitude
            total += amplitude
            amplitude *= gain
            p *= 2
        }
        return sum / total
    }

    /// A tangent-space normal map from a tileable height field (`height(x, y)` in 0..1).
    static func normalMap(_ size: Int, strength: Float, _ height: [Float]) -> PixelImage {
        PixelImage.render(size, size) { x, y in
            func h(_ dx: Int, _ dy: Int) -> Float {
                height[((y + dy + size) % size) * size + (x + dx + size) % size]
            }
            let gx = (h(1, 0) - h(-1, 0)) * strength
            let gy = (h(0, 1) - h(0, -1)) * strength
            let n = simd_normalize(SIMD3<Float>(-gx, -gy, 1))
            return SIMD4(n * 0.5 + 0.5, 1)
        }
    }

    /// A height field of `size`², rows in parallel.
    static func heightField(_ size: Int, _ value: @Sendable (Float, Float) -> Float) -> [Float] {
        var field = [Float](repeating: 0, count: size * size)
        field.withUnsafeMutableBufferPointer { buffer in
            nonisolated(unsafe) let out = buffer.baseAddress!
            DispatchQueue.concurrentPerform(iterations: size) { y in
                for x in 0..<size {
                    out[y * size + x] = value(Float(x) / Float(size), Float(y) / Float(size))
                }
            }
        }
        return field
    }

    static func gray(_ value: Float) -> SIMD4<Float> { SIMD4(value, value, value, 1) }

    static func mix(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ t: Float) -> SIMD3<Float> {
        a + (b - a) * simd_clamp(t, 0, 1)
    }

    // MARK: Surfaces

    /// The start line: a two-row chequer (16 squares across one repeat).
    static func checker(_ size: Int = 256) -> PixelImage {
        PixelImage.render(size, size) { x, y in
            let dark = (x * 16 / size + y * 2 / size) % 2 == 0
            return dark ? gray(0.03) : gray(0.85)
        }
    }

    // MARK: Sky

    /// A rainy day's sky (2.8): low, heavy grey cloud all over, darker overhead, a brighter hazy
    /// band at the horizon, no sun. Lights the scene flat and cool (image-based lighting).
    static func overcastSky(width: Int = 2048) -> PixelImage {
        let height = width / 2
        let zenith = SIMD3<Float>(0.34, 0.36, 0.39)
        let horizon = SIMD3<Float>(0.62, 0.64, 0.66)
        let ground = SIMD3<Float>(0.2, 0.21, 0.21)
        return PixelImage.render(width, height) { x, y in
            let u = (Float(x) + 0.5) / Float(width)
            let v = (Float(y) + 0.5) / Float(height)
            let elevation = (0.5 - v) * .pi
            var c: SIMD3<Float>
            if elevation >= 0 {
                c = mix(horizon, zenith, pow(sin(elevation), 0.6))
                // The cloud's own folds: darker and lighter patches, rain curtains far off.
                let folds = fbm(u * 1.5, v * 3, period: 6, octaves: 5, seed: 83)
                c *= 0.82 + folds * 0.3
            } else {
                c = mix(horizon * 0.75, ground, min(1, -elevation * 5))
            }
            return SIMD4(c, 1)
        }
    }
}
