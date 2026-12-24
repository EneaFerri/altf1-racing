import AltF1Core
import CoreGraphics
import RealityKit
import simd

/// The tyres' rubber and print (01_docs/macos.md#car). Slicks are smooth; the intermediate and the full
/// wet have the real Pirelli's grooves, traced from photos of them: one pitch of each design, drawn flat
/// and repeated round the tread (`tyreRubber` in `Car.metal` lights its relief). The sidewalls carry the
/// maker's name and the compound's in its colour, chequered arcs on the slicks, solid ones on the wets.
@MainActor
enum CarTyres {
    /// How many pitches of its design go round each grooved tyre.
    private static func pitches(_ compound: TyreCompound) -> Float { compound == .wet ? 50 : 20 }

    /// A tyre's rubber: the scrubbed tread or a wet tyre's grooves, the blacker walls. `left`: a wheel on
    /// the car's left, its mesh turned about, its grooves still clearing the water outwards.
    static func rubber(_ size: CarWheels.Size, _ compound: TyreCompound, spinning: Bool, left: Bool) -> any RealityKit.Material {
        guard var material = CarFinish.custom("tyreRubber", .lit) else {
            var plain = PhysicallyBasedMaterial()
            plain.baseColor = .init(tint: .init(white: 0.028, alpha: 1))
            plain.roughness = 0.84
            return plain
        }
        let design = tread(compound)
        let around: Float = design == nil ? 0 : pitches(compound) * (left ? 1 : -1)
        material.custom = .init(value: SIMD4(size.radius, size.width / 2, around, spinning ? 1 : 0), texture: design.map { .init($0) })
        return material
    }

    // MARK: Treads

    /// The design's own size: half the tread it was drawn on and that tyre's radius (m), the grooves' depth.
    private static let (half, radius, depth): (CGFloat, CGFloat, Float) = (0.17, 0.3525, 0.0042)
    /// The rubber's height on the design: the blocks', and the small pins' that stand on them.
    private static let (block, pin): (CGFloat, CGFloat) = (0.9, 1)

    private static var treads: [TyreCompound: TextureResource] = [:]

    /// One pitch of a grooved tyre's design (nil: a slick): red and green its slopes across and round the
    /// tyre, blue its height.
    private static func tread(_ compound: TyreCompound) -> TextureResource? {
        if let made = treads[compound] { return made }
        guard compound == .intermediate || compound == .wet else { return nil }
        let pitch = 2 * .pi * radius / CGFloat(pitches(compound))
        let width = 1536
        let scale = CGFloat(width) / (2 * half)
        let height = Int((pitch * scale).rounded())
        guard let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: CGImageAlphaInfo.none.rawValue)
        else { return nil }
        context.setFillColor(gray: block, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        // Each pitch reaches over its neighbours.
        for k in -3...3 {
            context.saveGState()
            context.scaleBy(x: scale, y: CGFloat(height) / pitch)
            context.translateBy(x: half, y: CGFloat(k) * pitch)
            if compound == .wet { fullWet(context, pitch) } else { intermediate(context, pitch) }
            context.restoreGState()
        }
        guard let data = context.data else { return nil }
        let row = context.bytesPerRow
        let heights = [UInt8](UnsafeRawBufferPointer(start: data, count: row * height))
        // Its slopes, as steep as the real grooves' walls, up to 1 in 1.25.
        let steep = depth * Float(scale) / 2 / 255
        let image = PixelImage.render(width, height) { x, y in
            func at(_ x: Int, _ y: Int) -> Float { Float(heights[((y + height) % height) * row + min(max(x, 0), width - 1)]) }
            let across = (at(x + 1, y) - at(x - 1, y)) * steep
            // The image's rows run down, the design up.
            let along = (at(x, y - 1) - at(x, y + 1)) * steep
            return SIMD4(0.5 + across / 2.5, 0.5 + along / 2.5, at(x, y) / 255, 1)
        }
        let texture = try? TextureResource(image: image.cgImage, options: .init(semantic: .raw))
        treads[compound] = texture
        return texture
    }

    /// A groove along `points` (how far to the shoulder 0…1, pitches round the tyre), `from` to `to` wide
    /// (m), its walls sloping in, `deep` 0…1.
    private static func groove(_ c: CGContext, _ pitch: CGFloat, _ points: [SIMD2<Float>], from: CGFloat, to: CGFloat, deep: CGFloat = 1) {
        let along = points.indices.map(Float.init)
        let (us, vs) = (MonotoneCubic(xs: along, ys: points.map(\.x)), MonotoneCubic(xs: along, ys: points.map(\.y)))
        let count = (points.count - 1) * 40
        c.saveGState()
        c.setBlendMode(.darken)
        for step in 0...4 {
            let wall = CGFloat(step) / 4
            c.setFillColor(gray: block * (1 - deep * wall), alpha: 1)
            for k in 0...count {
                let t = Float(k) / 40
                let wide = (from + (to - from) * CGFloat(k) / CGFloat(count)) * (1 - 0.45 * wall)
                c.fillEllipse(in: CGRect(x: CGFloat(us(t)) * half - wide / 2, y: CGFloat(vs(t)) * pitch - wide / 2, width: wide, height: wide))
            }
        }
        c.restoreGState()
    }

    private static func pins(_ c: CGContext, _ pitch: CGFloat, _ points: [SIMD2<Float>], _ size: CGFloat, _ height: CGFloat) {
        c.setFillColor(gray: height, alpha: 1)
        for p in points {
            c.fillEllipse(in: CGRect(x: CGFloat(p.x) * half - size / 2, y: CGFloat(p.y) * pitch - size / 2, width: size, height: size))
        }
    }

    /// The intermediate: long grooves from a hook over the middle, nearly along the tyre, bending out
    /// across the shoulders; a short one between each two; the other half set half a pitch on.
    private static func intermediate(_ c: CGContext, _ pitch: CGFloat) {
        for side: Float in [1, -1] {
            let on: Float = side > 0 ? 0 : 0.5
            func at(_ u: Float, _ v: Float) -> SIMD2<Float> { SIMD2(u * side, v + on) }
            groove(c, pitch, [
                at(0.005, 0), at(0.06, 0.24), at(0.13, 0.6), at(0.22, 1.07), at(0.31, 1.49), at(0.365, 1.66), at(0.43, 1.755), at(0.55, 1.82), at(0.8, 1.87), at(1.06, 1.92),
            ], from: 0.0085, to: 0.0145)
            groove(c, pitch, [at(0.005, 0), at(-0.032, 0.02), at(-0.058, 0.08), at(-0.062, 0.17)], from: 0.007, to: 0.006)
            groove(c, pitch, [at(0.3, 1.75), at(0.345, 1.9), at(0.4, 2.04), at(0.48, 2.25), at(0.56, 2.325), at(0.8, 2.37), at(1.06, 2.41)], from: 0.0075, to: 0.0135)
            // The moulding's marks: dimples along the ribs, lines at the shoulder.
            pins(c, pitch, [at(0.62, 2.09), at(0.76, 2.11), at(0.9, 2.13), at(0.5, 1.6 + 1), at(0.68, 2.6), at(0.84, 2.62), at(0.27, 0.78), at(0.17, 0.42), at(0.29, 1.68)], 0.0042, block * 0.72)
            pins(c, pitch, [at(0.62, 2.09), at(0.76, 2.11), at(0.9, 2.13), at(0.5, 1.6 + 1), at(0.68, 2.6), at(0.84, 2.62), at(0.27, 0.78), at(0.17, 0.42), at(0.29, 1.68)], 0.0026, block)
            groove(c, pitch, [at(0.945, 2.0), at(0.945, 2.3)], from: 0.0012, to: 0.0012, deep: 0.25)
        }
        groove(c, pitch, [SIMD2(0, -0.5), SIMD2(0, 0.5)], from: 0.0011, to: 0.0011, deep: 0.5)
    }

    /// The full wet: blocks. Wide grooves straight across the shoulders that sweep a pitch round on their
    /// way to a broad channel; narrower channels between the blocks, each leaning a little from block to
    /// block; slanted ones over the middle, where the blocks are cut by a sipe.
    private static func fullWet(_ c: CGContext, _ pitch: CGFloat) {
        for side: Float in [1, -1] {
            let on: Float = side > 0 ? 0 : 0.5
            func at(_ u: Float, _ v: Float) -> SIMD2<Float> { SIMD2(u * side, v + on) }
            groove(c, pitch, [at(1.06, 0), at(0.8, 0), at(0.6, 0), at(0.49, 0.14), at(0.433, 0.46), at(0.37, 0.79), at(0.32, 0.92), at(0.24, 1)], from: 0.0088, to: 0.0074)
            groove(c, pitch, [at(0.729, 0), at(0.705, 1)], from: 0.0068, to: 0.0068)
            groove(c, pitch, [at(0.568, 0.04), at(0.544, 1.04)], from: 0.006, to: 0.006)
            groove(c, pitch, [at(0.417, 0.5), at(0.441, 1.5)], from: 0.0042, to: 0.0042)
            groove(c, pitch, [at(0.247, 0), at(0.247, 1)], from: 0.0118, to: 0.0118)
            groove(c, pitch, [at(0.099, 0.2), at(0.077, 1.2)], from: 0.0058, to: 0.0058)
            groove(c, pitch, [at(0.247, 0.5), at(0.17, 0.32), at(0.087, 0.2)], from: 0.006, to: 0.0055)
            // Sipes and pins.
            groove(c, pitch, [at(0.21, 0.72), at(0.135, 0.98)], from: 0.0011, to: 0.0011, deep: 0.8)
            let columns: [(Float, Float, Float)] = [(0.86, 0.085, 0.5), (0.64, 0.045, 0.52), (0.5, 0.03, 0.72), (0.33, 0.035, 0.35), (0.167, 0.04, 0.85)]
            pins(c, pitch, columns.flatMap { u, reach, v in [at(u, v), at(u - reach, v - 0.24), at(u + reach, v - 0.24), at(u - reach, v + 0.24), at(u + reach, v + 0.24)] }, 0.0019, pin)
        }
        groove(c, pitch, [SIMD2(0.087, 0.42), SIMD2(0, 0.3), SIMD2(-0.087, 0.2)], from: 0.0055, to: 0.0055)
        groove(c, pitch, [SIMD2(0.03, 0.62), SIMD2(-0.03, 1)], from: 0.0011, to: 0.0011, deep: 0.8)
    }

    // MARK: Sidewalls

    private struct Wall: Hashable {
        var compound: TyreCompound
        var spinning: Bool
    }

    private static var walls: [Wall: PhysicallyBasedMaterial] = [:]

    /// A tyre's printed sidewall; `spinning`: as a fast wheel's looks, a line round the edge.
    static func sidewall(_ compound: TyreCompound, spinning: Bool) -> PhysicallyBasedMaterial {
        let wall = Wall(compound: compound, spinning: spinning)
        if let made = walls[wall] { return made }
        var material = PhysicallyBasedMaterial()
        material.roughness = 0.55
        if let image = sidewallImage(compound, spinning: spinning), let texture = try? TextureResource(image: image, options: .init(semantic: .color)) {
            material.baseColor = .init(texture: .init(texture))
        }
        walls[wall] = material
        return material
    }

    /// The inside and outside of the printed ring, in tyre radii.
    private static let ring: (inner: CGFloat, outer: CGFloat) = (0.715, 0.925)

    /// The compound's colour, F1's own.
    private static func colour(_ compound: TyreCompound) -> CGColor {
        switch compound {
        case .soft: CGColor(srgbRed: 0.9, green: 0.07, blue: 0.06, alpha: 1)
        case .medium: CGColor(srgbRed: 0.98, green: 0.84, blue: 0.08, alpha: 1)
        case .intermediate: CGColor(srgbRed: 0.18, green: 0.67, blue: 0.23, alpha: 1)
        case .wet: CGColor(srgbRed: 0.1, green: 0.56, blue: 0.95, alpha: 1)
        }
    }

    /// The ring unrolled: once round it from left to right, clockwise as seen from outside, its outside up.
    private static func sidewallImage(_ compound: TyreCompound, spinning: Bool) -> CGImage? {
        let (width, height) = (spinning ? 16 : 4096, 168)
        guard let c = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        let ink = colour(compound)
        /// A height on the image from a share of the tyre's radius.
        func y(_ share: CGFloat) -> CGFloat { (share - ring.inner) / (ring.outer - ring.inner) * CGFloat(height) }
        func band(_ from: CGFloat, _ to: CGFloat, _ fill: CGColor) {
            c.setFillColor(fill)
            c.fill(CGRect(x: 0, y: y(from), width: CGFloat(width), height: y(to) - y(from)))
        }
        band(ring.inner, ring.outer, CGColor(gray: 0.105, alpha: 1))
        // Fine moulded rings.
        for r in stride(from: ring.inner, to: ring.outer, by: 0.014) { band(r, r + 0.002, CGColor(gray: 0.15, alpha: 1)) }
        if spinning {
            // The rim's line stays sharp, the letters smear to a haze inside it.
            band(0.78, 0.881, ink.copy(alpha: 0.16)!)
            band(0.881, 0.903, ink.copy(alpha: 0.92)!)
            return c.makeImage()
        }
        // Pixels per metre round the middle of the ring, and up it.
        let (long, tall) = (CGFloat(width) / (2 * .pi * 0.815 * 0.355), CGFloat(height) / ((ring.outer - ring.inner) * 0.355))
        func mark(_ mark: CarMark, _ turn: CGFloat, _ share: CGFloat, _ size: CGSize, _ ink: CGColor) {
            mark.draw(c, at: CGPoint(x: turn * CGFloat(width), y: y(share)), size: CGSize(width: size.width * long, height: size.height * tall), ink: ink)
        }
        let grooved = compound == .intermediate || compound == .wet
        // The maker's name above, the tyre's below (over the image's ends), its arcs between them.
        mark(.pirelli, 0.5, 0.82, CGSize(width: 0.215, height: 0.05), ink)
        for turn in [CGFloat(0), 1] {
            mark(grooved ? .cinturato : .pZero, turn, 0.82, grooved ? CGSize(width: 0.25, height: 0.04) : CGSize(width: 0.235, height: 0.042), ink)
        }
        for turn in [0.12, 0.37, 0.63, 0.88] as [CGFloat] {
            mark(.text("RADIAL  TUBELESS  R18"), turn, 0.742, CGSize(width: 0.13, height: 0.0065), CGColor(gray: 0.24, alpha: 1))
        }
        c.setFillColor(ink)
        if grooved {
            for middle in [0.25, 0.75] as [CGFloat] {
                c.fill(CGRect(x: (middle - 0.135) * CGFloat(width), y: y(0.787), width: 0.27 * CGFloat(width), height: y(0.857) - y(0.787)))
            }
        } else {
            for from in [0.172, 0.585] as [CGFloat] { chequeredArc(c, from * CGFloat(width), 0.27 * CGFloat(width), y) }
        }
        return c.makeImage()
    }

    /// A slick's arc: a line that swells from a point, teeth growing under it, breaking up at its end into
    /// a leaning chequered flag.
    private static func chequeredArc(_ c: CGContext, _ x: CGFloat, _ long: CGFloat, _ y: (CGFloat) -> CGFloat) {
        let (low, high): (CGFloat, CGFloat) = (0.77, 0.868)
        let lean = (y(high) - y(low)) * 0.45
        /// A point `t` along it and `up` its height, leaning.
        func at(_ t: CGFloat, _ up: CGFloat) -> CGPoint { CGPoint(x: x + t * long + (up - 1) * lean, y: y(low + (high - low) * up)) }
        func fill(_ points: [CGPoint]) {
            c.addLines(between: points)
            c.closePath()
            c.fillPath()
        }
        fill([at(0, 0.99), at(0.3, 1), at(0.6, 1), at(0.6, 0.7), at(0.3, 0.78)])
        for k in 0..<9 {
            let (t, grown) = (0.12 + CGFloat(k) * 0.054, CGFloat(k + 1) / 9)
            fill([at(t, 0.86), at(t + 0.03, 0.86), at(t + 0.03, 0.8 - 0.45 * grown), at(t, 0.82 - 0.45 * grown)])
        }
        for column in 0..<7 {
            for row in 0..<3 where (column + row) % 2 == 0 {
                let (t, up) = (0.6 + CGFloat(column) * 0.0535, 1 - CGFloat(row) / 3)
                fill([at(t, up), at(t + 0.0535, up), at(t + 0.0535, up - 1.0 / 3), at(t, up - 1.0 / 3)])
            }
        }
    }

    /// How far out a tyre's sidewall bulges at `share` of its radius, on a tyre `half` wide each side.
    static func sidewallBulge(_ share: Float, half: Float) -> Float {
        let off = (share - 0.8) / 0.16
        return half - 0.014 * off * off - (share > 0.9 ? (share - 0.9) * 0.25 : 0)
    }

    /// Both faces' printed rings of a tyre `width` wide (its axle along x) and `radius` tall, a
    /// millimetre over its rubber.
    static func sidewallMesh(width: Float, radius: Float) -> MeshResource? {
        var mesh = MeshBuilder()
        let (around, rings) = (84, 8)
        let half = width / 2
        for side: Float in [-1, 1] {
            func corner(_ i: Int, _ ring: Int) -> (at: SIMD3<Float>, normal: SIMD3<Float>, uv: SIMD2<Float>) {
                let up = Float(ring) / Float(rings)
                let share = Float(Self.ring.inner) + Float(Self.ring.outer - Self.ring.inner) * up
                // Clockwise from the bottom, seen from outside on either face.
                let turn = Float(i) / Float(around)
                let (c, s) = (-sin(2 * .pi * turn), -cos(2 * .pi * turn))
                // How the wall leans there: its bulge falling away outwards.
                let lean = (sidewallBulge(share - 0.01, half: half) - sidewallBulge(share + 0.01, half: half)) / (0.02 * radius)
                return (
                    SIMD3(side * (sidewallBulge(share, half: half) + 0.001), s * share * radius, c * share * radius * -side),
                    simd_normalize(SIMD3(side, s * lean, c * lean * -side)), SIMD2(turn, up)
                )
            }
            for i in 0..<around {
                for ring in 0..<rings {
                    let (a, b, c, d) = (corner(i, ring), corner(i, ring + 1), corner(i + 1, ring), corner(i + 1, ring + 1))
                    mesh.quad(a.at, b.at, c.at, d.at, normals: a.normal, b.normal, c.normal, d.normal, uv: a.uv, b.uv, c.uv, d.uv)
                }
            }
        }
        return try? mesh.mesh(name: "sidewall")
    }
}
