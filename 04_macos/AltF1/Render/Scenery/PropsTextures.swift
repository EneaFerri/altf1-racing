import AltF1Core
import Foundation
import simd

/// The surfaces of the circuits' props (`CircuitProps.Finish`) and of their run-offs painted in bands:
/// the web's `textures/props.ts`, with a roughness and a normal map each. Drawn foot first: the
/// meshes' v runs down a wall, RealityKit's up an image.
nonisolated enum PropsTextures {
    private typealias T = ProceduralTextures

    /// `#rrggbb`.
    static func hex(_ color: String) -> UInt32 { UInt32(color.dropFirst(), radix: 16) ?? 0xFF00FF }
    static func rgb(_ color: String) -> SIMD3<Float> { SceneryTextures.rgb(hex(color)) }

    /// Up the texture, 0 at its foot.
    private static func up(_ y: Int, _ size: Int) -> Float { (Float(y) + 0.5) / Float(size) }

    /// A picture drawn top first, for a wall.
    static func upright(_ image: PixelImage) -> PixelImage {
        PixelImage.render(image.width, image.height) { x, y in
            let i = ((image.height - 1 - y) * image.width + x) * 4
            return SIMD4(Float(image.data[i]), Float(image.data[i + 1]), Float(image.data[i + 2]), Float(image.data[i + 3])) / 255
        }
    }

    /// An open grid of diamonds, transparent between its bars.
    static func lattice(_ color: SIMD3<Float>, _ size: Int = 512) -> PixelImage {
        PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), up(y, size))
            let a = (s * 2 + t * 2).truncatingRemainder(dividingBy: 1)
            let b = (s * 2 - t * 2 + 4).truncatingRemainder(dividingBy: 1)
            return a < 0.1 || b < 0.1 ? SIMD4(color, 1) : .zero
        }
    }

    /// Cladding panels: thin joints, each panel a shade of its own.
    static func panels(_ color: SIMD3<Float>, roughness: Float, _ size: Int = 512) -> SurfaceMaps {
        @Sendable func joint(_ s: Float, _ t: Float) -> Bool {
            (s * 2).truncatingRemainder(dividingBy: 1) < 0.012 || (t * 2).truncatingRemainder(dividingBy: 1) < 0.012
        }
        let height = T.heightField(size) { s, t in joint(s, t) ? 0 : 1 }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), Float(y) / Float(size))
            if joint(s, t) { return SIMD4(color * 0.45, 1) }
            return SIMD4(color * (0.92 + T.hash(Int32(s * 2), Int32(t * 2), 251) * 0.12), 1)
        }
        return SurfaceMaps(albedo: albedo, roughness: flat(roughness), normal: T.normalMap(size, strength: 1.5, height))
    }

    /// A facade's bay and floor: a wall, a wide window in its frame, a string course.
    static func windows(wall: SIMD3<Float>, frame: SIMD3<Float>, _ size: Int = 256) -> SurfaceMaps {
        @Sendable func inWindow(_ s: Float, _ t: Float) -> Bool { s > 0.2 && s < 0.8 && t > 0.3 && t < 0.76 && abs(s - 0.5) > 0.015 }
        @Sendable func inFrame(_ s: Float, _ t: Float) -> Bool { s > 0.16 && s < 0.84 && t > 0.26 && t < 0.8 }
        let height = T.heightField(size) { s, t in
            inWindow(s, t) ? 0 : inFrame(s, t) ? 1 : 0.8
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), up(y, size))
            if t < 0.05 { return SIMD4(wall * 0.78, 1) }
            if inWindow(s, t) { return SIMD4(T.mix(SIMD3(0.06, 0.09, 0.12), SIMD3(0.22, 0.29, 0.35), (t - 0.3) * 1.6), 1) }
            if inFrame(s, t) { return SIMD4(frame, 1) }
            return SIMD4(wall * (0.93 + T.fbm(s, t, period: 16, octaves: 3, seed: 261) * 0.12), 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            T.gray(inWindow(Float(x) / Float(size), up(y, size)) ? 0.08 : 0.8)
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2.5, height))
    }

    /// A curtain wall: panes of `color` glass between slim mullions, a spandrel at each floor.
    static func glass(_ color: SIMD3<Float>, roughness: Float, _ size: Int = 256) -> SurfaceMaps {
        @Sendable func mullion(_ s: Float) -> Bool { s < 0.03 || abs(s - 0.5) < 0.015 }
        let height = T.heightField(size) { s, t in mullion(s) || t < 0.03 ? 1 : 0.3 }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), up(y, size))
            if mullion(s) { return SIMD4(color * 0.45, 1) }
            return SIMD4(t < 0.12 ? color * 0.6 : T.mix(color * 0.75, color, t), 1)
        }
        let rough = PixelImage.render(size, size) { x, y in
            T.gray(mullion(Float(x) / Float(size)) ? 0.4 : up(y, size) < 0.12 ? 0.35 : roughness)
        }
        return SurfaceMaps(albedo: albedo, roughness: rough, normal: T.normalMap(size, strength: 1.5, height))
    }

    /// An exhibition hall's side, once up it and 12 m along: ribbed metal sheets, a glazed band along
    /// its foot, a dark fascia on top.
    static func hall(_ size: Int = 512) -> SurfaceMaps {
        @Sendable func glazed(_ s: Float, _ t: Float) -> Bool { t > 0.02 && t < 0.24 && (s * 6).truncatingRemainder(dividingBy: 1) > 0.05 }
        let height = T.heightField(size) { s, t in
            t < 0.26 ? (glazed(s, t) ? 0.4 : 0.8) : 0.6 + 0.4 * abs(sin(s * 24 * .pi))
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), up(y, size))
            if t > 0.93 { return SIMD4(0.22, 0.25, 0.28, 1) }
            if glazed(s, t) { return SIMD4(0.1, 0.14, 0.18, 1) }
            if t < 0.26 { return SIMD4(0.42, 0.44, 0.46, 1) }
            return SIMD4(SIMD3(0.66, 0.68, 0.69) * (0.94 + T.hash(Int32(s * 6), 3, 271) * 0.1), 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            T.gray(glazed(Float(x) / Float(size), up(y, size)) ? 0.08 : 0.5)
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, height))
    }

    // MARK: Painted run-offs

    /// Whether (x, y), from a star's middle in its radii, is inside its five points.
    private static func inStar(_ x: Float, _ y: Float) -> Bool {
        let r = simd_length(SIMD2(x, y))
        if r > 1 { return false }
        let tip = 2 * Float.pi / 5
        let a = abs((atan2(x, y) + 10 * tip + tip / 2).truncatingRemainder(dividingBy: tip) - tip / 2)
        let (nx, ny) = (sin(tip / 2) * 0.382, cos(tip / 2) * 0.382)
        return r * sin(a) * (1 - ny) < (1 - r * cos(a)) * nx
    }

    private struct Band: Sendable {
        var from: Float
        var to: Float
        var color: SIMD3<Float>
        var alt: SIMD3<Float>
        var pattern: CircuitProps.Paint.Band.Pattern?
        var size: Float
        var slant: Float

        /// The colour `x` m from the road's edge, `y` m along the lap.
        func color(_ x: Float, _ y: Float) -> SIMD3<Float> {
            switch pattern {
            case nil:
                return color
            case .stripes:
                return Int(floor((y + (x - from) * slant) / size + 1000)) % 2 == 0 ? color : alt
            case .stars, .diamonds:
                let u = (y / size - floor(y / size) - 0.5) * size
                let v = x - (from + to) / 2
                let reach = min(size, to - from) / 2 * 0.82
                let inside = pattern == .stars ? inStar(u / reach, v / reach) : abs(u) + abs(v) < reach
                return inside ? alt : color
            }
        }
    }

    /// A run-off painted in bands on worn asphalt: U across its bands, V along `repeat` m of the lap.
    static func bands(_ paint: CircuitProps.Paint, _ size: Int = 1024) -> SurfaceMaps {
        var from: Float = 0
        let bands = paint.bands.map { band -> Band in
            defer { from = Float(band.to) }
            return Band(
                from: from, to: Float(band.to), color: rgb(band.color), alt: rgb(band.alt ?? band.color), pattern: band.pattern,
                size: Float(band.size ?? 1), slant: Float(band.slant ?? 0))
        }
        let width = from
        let along = Float(paint.repeat)
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 128, octaves: 3, seed: 231) }
        let wear = T.heightField(size) { s, t in T.fbm(s, t, period: 6, octaves: 5, seed: 233) }
        let albedo = PixelImage.render(size, size) { x, y in
            let i = y * size + x
            let across = Float(x) / Float(size) * width
            let band = bands.first { across < $0.to } ?? bands[bands.count - 1]
            let c = band.color(across, Float(y) / Float(size) * along)
            // The aggregate shows through where the paint has worn.
            let worn = simd_smoothstep(0.62, 0.8, wear[i] + (grain[i] - 0.5) * 0.35) * 0.35
            return SIMD4(T.mix(c * (0.86 + grain[i] * 0.16), SIMD3(0.24, 0.24, 0.25), worn), 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.5 + grain[y * size + x] * 0.3) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 3, grain))
    }

    private static func flat(_ value: Float) -> PixelImage {
        PixelImage.render(8, 8) { _, _ in T.gray(value) }
    }
}
