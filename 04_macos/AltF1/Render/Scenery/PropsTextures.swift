import AltF1Core
import CoreGraphics
import CoreText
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

    /// Old brickwork: thin courses half a brick apart, pale mortar, bricks of many shades, weathered.
    static func brick(_ color: SIMD3<Float>, _ size: Int = 1024) -> SurfaceMaps {
        /// 12 bricks by 30 courses a repeat: 25 by 10 cm.
        @Sendable func laid(_ s: Float, _ t: Float) -> (joint: Bool, tone: Float) {
            let course = Int(t * 30)
            let along = s * 12 + Float(course % 2) * 0.5
            let joint = (t * 30).truncatingRemainder(dividingBy: 1) < 0.16 || along.truncatingRemainder(dividingBy: 1) < 0.06
            return (joint, T.hash(Int32(Int(along) % 12), Int32(course), 283))
        }
        let height = T.heightField(size) { s, t in
            let b = laid(s, t)
            return b.joint ? 0 : 0.8 + b.tone * 0.2
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), Float(y) / Float(size))
            let b = laid(s, t)
            let worn = 0.8 + T.fbm(s, t, period: 4, octaves: 5, seed: 281) * 0.4
            if b.joint { return SIMD4(T.mix(color, SIMD3(0.78, 0.72, 0.62), 0.55) * worn, 1) }
            return SIMD4(color * (0.78 + b.tone * 0.42) * worn, 1)
        }
        return SurfaceMaps(albedo: albedo, roughness: flat(0.9), normal: T.normalMap(size, strength: 2, height))
    }

    /// Clay pantiles, twelve rows of them down the roof a repeat: round, overlapping, sun-bleached.
    static func tiles(_ color: SIMD3<Float>, _ size: Int = 1024) -> SurfaceMaps {
        @Sendable func round(_ s: Float) -> Float { sin((s * 12).truncatingRemainder(dividingBy: 1) * .pi) }
        @Sendable func lap(_ t: Float) -> Float { (t * 8).truncatingRemainder(dividingBy: 1) }
        let height = T.heightField(size) { s, t in round(s) * 0.8 + (1 - lap(t)) * 0.2 }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = (Float(x) / Float(size), Float(y) / Float(size))
            let tone = 0.82 + T.hash(Int32(s * 12), Int32(t * 8), 293) * 0.34
            let moss = T.fbm(s, t, period: 5, octaves: 4, seed: 291) * 0.35
            let shade = (0.55 + round(s) * 0.45) * tone * (lap(t) < 0.1 ? 0.72 : 1)
            return SIMD4(T.mix(color, SIMD3(0.45, 0.4, 0.3), moss) * shade, 1)
        }
        return SurfaceMaps(albedo: albedo, roughness: flat(0.82), normal: T.normalMap(size, strength: 4, height))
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

    /// A shop's window, one bay by its height (the web's `drawVitrine`): its frame, goods standing on the
    /// floor and on a shelf and hung before a pale wall, brighter up by the lamps; the pane as a mirror.
    static func vitrine(back: SIMD3<Float>, frame: SIMD3<Float>, goods: [SIMD3<Float>], _ size: Int = 512) -> SurfaceMaps {
        @Sendable func bar(_ s: Float, _ t: Float) -> Bool {
            min(s, 1 - s) < 0.022 || t < 0.03 || t > 0.965 || abs(t - 0.8) < 0.01
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let (s, t) = ((Float(x) + 0.5) / Float(size), up(y, size))
            if bar(s, t) { return SIMD4(frame, 1) }
            let glow = 0.55 + 0.45 * t
            let row = t < 0.4 ? 0 : t < 0.62 ? 1 : 2
            let (low, high): (Float, Float) = [(0.03, 0.4), (0.42, 0.62), (0.64, 0.8)][row]
            let count: Float = [5, 8, 7][row]
            let k = Int32(s * count)
            let u = s * count - Float(k) - 0.5
            let v = (t - low) / (high - low)
            let tall = 0.45 + T.hash(k, Int32(row), 311) * 0.45
            let wide = 0.2 + T.hash(k, Int32(row), 312) * 0.2
            let inside = row == 2 ? v > 1 - tall && v < 1 : v < tall
            if inside, abs(u) < wide, !goods.isEmpty, T.hash(k, Int32(row), 313) > 0.18 {
                let c = goods[min(goods.count - 1, Int(T.hash(k, Int32(row), 314) * Float(goods.count)))]
                // Rounded, with folds: cloth, jars, boxes.
                let round = 0.72 + 0.38 * (1 - abs(u) / wide)
                let folds = 0.94 + 0.06 * sin((u + 0.5) * 60 + v * 5)
                return SIMD4(c * round * folds * glow, 1)
            }
            if row == 1, v < 0.05 { return SIMD4(frame * 1.2 * glow, 1) }
            return SIMD4(back * (0.86 + T.fbm(s, t, period: 6, octaves: 3, seed: 315) * 0.1) * glow, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            T.gray(bar((Float(x) + 0.5) / Float(size), up(y, size)) ? 0.4 : 0.12)
        }
        let height = T.heightField(size) { s, t in bar(s, t) ? 1 : 0.4 }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.5, height))
    }

    /// One sheet of painted boards (`SignSheets`): each name as big as it fits, in the board's own
    /// proportions.
    static func signs(_ boards: [SignSheets.Board], _ size: Int = 4096) -> PixelImage {
        var image = PixelImage(width: size, height: size)
        image.data.withUnsafeMutableBytes { bytes in
            guard let context = CGContext(
                data: bytes.baseAddress, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return }
            let (w, h) = (CGFloat(size) / CGFloat(SignSheets.columns), CGFloat(size) / CGFloat(SignSheets.rows))
            for (k, board) in boards.enumerated() {
                // Core Graphics' y runs up.
                let corner = CGPoint(x: CGFloat(k % SignSheets.columns) * w, y: CGFloat(size) - CGFloat(k / SignSheets.columns + 1) * h)
                draw(board, in: CGRect(origin: corner, size: CGSize(width: w, height: h)), context)
            }
        }
        return image
    }

    private static func draw(_ board: SignSheets.Board, in place: CGRect, _ context: CGContext) {
        func colour(_ name: String) -> CGColor {
            let c = rgb(name)
            return CGColor(srgbRed: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1)
        }
        context.saveGState()
        defer { context.restoreGState() }
        context.clip(to: place)
        context.setFillColor(colour(board.board))
        context.fill(place)
        // In centimetres of the real board.
        let (wide, high) = (CGFloat(board.width) * 100, CGFloat(board.height) * 100)
        context.translateBy(x: place.minX, y: place.minY)
        context.scaleBy(x: place.width / wide, y: place.height / high)
        func line(_ size: CGFloat) -> CTLine {
            let font = CTFontCreateWithName((board.serif ? "Georgia-BoldItalic" : "HelveticaNeue-Bold") as CFString, size, nil)
            return CTLineCreateWithAttributedString(
                NSAttributedString(
                    string: board.text,
                    attributes: [
                        NSAttributedString.Key(kCTFontAttributeName as String): font,
                        NSAttributedString.Key(kCTForegroundColorAttributeName as String): colour(board.ink),
                    ]))
        }
        let full = high * 0.7
        let length = CGFloat(CTLineGetTypographicBounds(line(full), nil, nil, nil))
        let size = full * min(1, wide * 0.92 / max(length, 1))
        let text = line(size)
        let across = CGFloat(CTLineGetTypographicBounds(text, nil, nil, nil))
        context.textPosition = CGPoint(x: (wide - across) / 2, y: high / 2 - size * 0.34)
        CTLineDraw(text, context)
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
