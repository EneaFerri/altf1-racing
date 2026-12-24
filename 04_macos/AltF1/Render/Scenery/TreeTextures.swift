import AltF1Core
import Foundation
import simd

/// The lifelike trees' surfaces (`Trees.swift`): leaf clusters, needle sprays and palm fronds drawn
/// leaf by leaf with their cut-out masks, and three barks. Seeded: the same trees every load.
nonisolated enum TreeTextures {
    typealias T = ProceduralTextures

    /// A cut-out surface: its colour (opaque) and its mask (white where there is a leaf).
    struct Foliage: Sendable {
        let albedo: PixelImage
        let mask: PixelImage
    }

    /// A canvas of straight colours and coverage, painted leaf by leaf.
    private struct Canvas {
        let width: Int
        let height: Int
        var color: [SIMD3<Float>]
        var alpha: [Float]

        init(_ width: Int, _ height: Int, background: SIMD3<Float>) {
            self.width = width
            self.height = height
            color = Array(repeating: background, count: width * height)
            alpha = Array(repeating: 0, count: width * height)
        }

        /// A pointed leaf centred on (x, y), `length` × `breadth` pixels, turned by `angle`; its
        /// colour lighter towards the tip, a pale midrib.
        mutating func leaf(_ x: Float, _ y: Float, length: Float, breadth: Float, angle: Float, _ c: SIMD3<Float>) {
            let (ca, sa) = (cos(angle), sin(angle))
            let half = length / 2
            let reach = Int(half.rounded(.up)) + 1
            let (top, bottom) = (max(0, Int(y) - reach), min(height - 1, Int(y) + reach))
            let (left, right) = (max(0, Int(x) - reach), min(width - 1, Int(x) + reach))
            guard top <= bottom, left <= right else { return }
            for py in top...bottom {
                for px in left...right {
                    let dx = Float(px) + 0.5 - x
                    let dy = Float(py) + 0.5 - y
                    let u = dx * ca + dy * sa
                    let v = -dx * sa + dy * ca
                    guard abs(u) < half else { continue }
                    let phase: Float = (u / half + 1) / 2 * .pi
                    let edge: Float = breadth / 2 * pow(sin(phase), 0.8)
                    guard abs(v) < edge else { continue }
                    let i = py * width + px
                    let rib: Float = abs(v) < 0.6 ? 1.18 : 1
                    let towardsTip: Float = 0.88 + 0.16 * (u / half)
                    let shade: Float = 1 - 0.18 * abs(v) / max(edge, 0.01)
                    color[i] = c * (towardsTip * rib * shade)
                    alpha[i] = 1
                }
            }
        }

        /// A stroke from a to b, `radius` pixels thick, in colour `c`.
        mutating func stroke(_ a: SIMD2<Float>, _ b: SIMD2<Float>, radius: Float, _ c: SIMD3<Float>) {
            let steps = max(1, Int(simd_distance(a, b) * 2))
            let r = Int(radius.rounded(.up))
            for k in 0...steps {
                let p = a + (b - a) * (Float(k) / Float(steps))
                let (top, bottom) = (max(0, Int(p.y) - r), min(height - 1, Int(p.y) + r))
                let (left, right) = (max(0, Int(p.x) - r), min(width - 1, Int(p.x) + r))
                guard top <= bottom, left <= right else { continue }
                for py in top...bottom {
                    for px in left...right {
                        let d = simd_distance(SIMD2(Float(px) + 0.5, Float(py) + 0.5), p)
                        guard d <= radius else { continue }
                        let i = py * width + px
                        color[i] = c
                        alpha[i] = 1
                    }
                }
            }
        }

        var foliage: Foliage {
            let (c, a, w) = (color, alpha, width)
            return Foliage(
                albedo: PixelImage.render(width, height) { x, y in SIMD4(c[y * w + x], 1) },
                mask: PixelImage.render(width, height) { x, y in T.gray(a[y * w + x]) })
        }
    }

    /// Plane-tree leaves: a 2 × 2 atlas of round clusters (fresh, deep, sunlit and blue-green),
    /// dense in the middle, ragged at the edge, the leaves on top lit, those underneath in shade.
    static func leaves(size: Int = 1024) -> Foliage {
        clusters(
            size: size,
            tones: [SIMD3(0.27, 0.42, 0.14), SIMD3(0.19, 0.33, 0.11), SIMD3(0.36, 0.46, 0.16), SIMD3(0.21, 0.37, 0.19)],
            background: SIMD3(0.24, 0.38, 0.14), seed: 41, count: 640, length: (7, 4), breadth: (4.2, 2))
    }

    /// A 2 × 2 atlas of round leaf clusters in `tones`, `count` leaves each, `length` and `breadth`
    /// (base, random extra) in pixels of a 256 cell.
    private static func clusters(
        size: Int, tones: [SIMD3<Float>], background: SIMD3<Float>, seed: Int, count: Int, length: (Float, Float),
        breadth: (Float, Float)
    ) -> Foliage {
        var canvas = Canvas(size, size, background: background)
        var random = SceneryRandom(seed)
        let cell = Float(size / 2)
        for (k, tone) in tones.enumerated() {
            let (ox, oy) = (Float(k % 2) * cell, Float(k / 2) * cell)
            var leaves: [(Float, Float, Float, Float, Float)] = []
            for _ in 0..<count {
                let r = Float(random.next()).squareRoot() * cell * 0.44
                let a = Float(random.next()) * 2 * .pi
                let x = cos(a) * r
                let y = sin(a) * r
                // Lit from above: brighter up top, darker underneath and inside.
                let light = 0.62 + 0.3 * (-y / (cell * 0.44) * 0.5 + 0.5) + 0.25 * Float(random.next()) + 0.1 * r / (cell * 0.44)
                leaves.append((x, y, a + Float(random.next() - 0.5) * 1.6, light, Float(random.next())))
            }
            for (x, y, angle, light, scale) in leaves.sorted(by: { $0.3 < $1.3 }) {
                canvas.leaf(
                    ox + cell / 2 + x, oy + cell / 2 + y, length: (length.0 + length.1 * scale) * cell / 256,
                    breadth: (breadth.0 + breadth.1 * scale) * cell / 256, angle: angle, tone * light)
            }
        }
        return canvas.foliage
    }

    // MARK: Mexico City's park

    /// A Mexican ash's leaves: small pointed leaflets packed into round clusters, deep green.
    static func ashLeaves(size: Int = 1024) -> Foliage {
        clusters(
            size: size,
            tones: [SIMD3(0.20, 0.34, 0.12), SIMD3(0.15, 0.28, 0.10), SIMD3(0.26, 0.40, 0.13), SIMD3(0.17, 0.31, 0.15)],
            background: SIMD3(0.18, 0.31, 0.11), seed: 51, count: 800, length: (6, 3), breadth: (3, 1.5))
    }

    /// Two whole cypresses side by side, crown first, seen from the side: an Italian one's slim flame,
    /// a Mexican one's broad cone; upright tufts of scale leaves, the ones behind darker.
    static func cypresses(size: Int = 1024) -> Foliage {
        let tone = SIMD3<Float>(0.13, 0.21, 0.11)
        var canvas = Canvas(size, size, background: tone * 0.7)
        var random = SceneryRandom(53)
        let (w, h) = (Float(size) / 2, Float(size))
        for tree in 0..<2 {
            let middle = w * (Float(tree) + 0.5)
            canvas.stroke(SIMD2(middle, h * 0.9), SIMD2(middle, h), radius: tree == 0 ? 22 : 9, SIMD3(0.24, 0.18, 0.13))
            /// Half the crown's width `t` of the way down.
            func reach(_ t: Float) -> Float {
                let shape: Float = tree == 0 ? pow(sin(min(1, t * 1.05 + 0.02) * .pi * 0.62), 0.8) : pow(t, 0.8)
                return w * 0.44 * shape * (t > 0.93 ? 1 - (t - 0.93) * 5 : 1)
            }
            var tufts: [(x: Float, y: Float, light: Float)] = []
            while tufts.count < 5200 {
                let t = Float(random.next())
                let across = Float(random.next() * 2 - 1)
                // As many as the crown is wide there.
                guard Float(random.next()) < 0.12 + reach(t) / (w * 0.44) else { continue }
                // Ragged at the edge, in clumps lit apart from one another.
                let clump = T.noise(across * 3 + 7, t * 22, period: 32, seed: Int32(151 + tree))
                let x = across * reach(t) * (0.9 + clump * 0.16)
                tufts.append((x, (0.015 + t * 0.94) * h, (0.42 + clump * 0.75) * Float(0.75 + random.next() * 0.5)))
            }
            for tuft in tufts.sorted(by: { $0.light < $1.light }) {
                let lean = tuft.x / w * 14
                for _ in 0..<4 {
                    let from = SIMD2(middle + tuft.x + Float(random.next() - 0.5) * 10, tuft.y)
                    let tip = from + SIMD2(lean + Float(random.next() - 0.5) * 7, -Float(9 + random.next() * 11))
                    canvas.stroke(from, tip, radius: 1.4, tone * tuft.light * Float(0.85 + random.next() * 0.4))
                }
            }
        }
        return canvas.foliage
    }

    /// Eucalyptus leaves: a 2 × 2 atlas of twigs, long narrow sickle leaves hanging from them,
    /// grey-green, the sky between them.
    static func eucalyptusLeaves(size: Int = 1024) -> Foliage {
        let tones: [SIMD3<Float>] = [SIMD3(0.36, 0.45, 0.33), SIMD3(0.30, 0.40, 0.30), SIMD3(0.42, 0.49, 0.36), SIMD3(0.33, 0.43, 0.35)]
        var canvas = Canvas(size, size, background: SIMD3(0.33, 0.42, 0.31))
        var random = SceneryRandom(55)
        let cell = Float(size / 2)
        let twig = SIMD3<Float>(0.42, 0.30, 0.22)
        for (k, tone) in tones.enumerated() {
            let (ox, oy) = (Float(k % 2) * cell, Float(k / 2) * cell)
            for _ in 0..<15 {
                // A twig across the cell, drooping; leaves hanging off it.
                let a = SIMD2(ox + cell * Float(0.08 + random.next() * 0.3), oy + cell * Float(0.08 + random.next() * 0.5))
                let b = a + SIMD2(cell * Float(0.35 + random.next() * 0.25), cell * Float(0.05 + random.next() * 0.2))
                canvas.stroke(a, b, radius: 1.2 * cell / 256, twig)
                for _ in 0..<34 {
                    let t = Float(random.next())
                    let p = a + (b - a) * t
                    let length = Float(13 + random.next() * 9) * cell / 256
                    let angle = Float.pi / 2 + Float(random.next() - 0.5) * 0.9
                    let light = Float(0.75 + random.next() * 0.4)
                    canvas.leaf(p.x + cos(angle) * length / 2, p.y + sin(angle) * length / 2, length: length,
                        breadth: Float(2.6 + random.next() * 1.2) * cell / 256, angle: angle, tone * light)
                }
            }
        }
        return canvas.foliage
    }

    /// A fan palm's leaves: a 2 × 2 atlas of round fans, the last one yellowing, stiff green segments radiating
    /// from the stalk's end, split and drooping at their tips.
    static func fanLeaves(size: Int = 1024) -> Foliage {
        var canvas = Canvas(size, size, background: SIMD3(0.28, 0.40, 0.16))
        var random = SceneryRandom(57)
        let cell = Float(size / 2)
        for k in 0..<4 {
            let centre = SIMD2(Float(k % 2) * cell + cell / 2, Float(k / 2) * cell + cell * 0.55)
            let green = k == 3 ? SIMD3<Float>(0.42, 0.42, 0.18) : SIMD3(0.27, 0.39, 0.16)
            let segments = 42
            for j in 0..<segments {
                // A fan of 260°, open upwards.
                let a = Float.pi * 0.5 + (Float(j) / Float(segments - 1) - 0.5) * Float.pi * 1.45
                let dir = SIMD2(cos(a), -sin(a))
                let reach = cell * Float(0.40 + random.next() * 0.07)
                let tone = green * Float(0.72 + random.next() * 0.45)
                canvas.stroke(centre + dir * cell * 0.04, centre + dir * reach * 0.82, radius: 2.9 * cell / 256, tone)
                // The split tips droop.
                let tip = centre + dir * reach * 0.82
                canvas.stroke(tip, tip + (dir + SIMD2(0, 0.6)) * reach * 0.2, radius: 1.3 * cell / 256, tone * 0.9)
            }
            canvas.stroke(centre, centre + SIMD2(0, cell * 0.36), radius: 2.5 * cell / 256, SIMD3(0.45, 0.42, 0.25))
        }
        return canvas.foliage
    }

    /// An Eldar pine's spray: a twig along the texture (left: the trunk, right: the tip), side
    /// twigs reaching forward, dense blue-green needles on them; `tone` and `background`: the
    /// needles' own shades (Spa's spruces, darker).
    static func needles(
        size: Int = 512, tone: SIMD3<Float> = SIMD3(0.19, 0.33, 0.19),
        background: SIMD3<Float> = SIMD3(0.19, 0.32, 0.18), seed: Int = 43
    ) -> Foliage {
        var canvas = Canvas(size, size, background: background)
        var random = SceneryRandom(seed)
        let s = Float(size)
        let wood = SIMD3<Float>(0.32, 0.22, 0.15)
        canvas.stroke(SIMD2(0, s / 2), SIMD2(s * 0.96, s / 2), radius: 2, wood)
        var x: Float = s * 0.04
        while x < s * 0.9 {
            for side: Float in [-1, 1] {
                let reach = s * 0.42 * (1 - x / s * 0.55) * Float(0.8 + random.next() * 0.3)
                let a = SIMD2(x, s / 2)
                let b = a + SIMD2(reach * 0.75, side * reach * 0.62)
                canvas.stroke(a, b, radius: 1, wood)
                var t: Float = 0
                while t < 1 {
                    let p = a + (b - a) * t
                    for flank: Float in [-1, 1] {
                        let tone = tone * Float(0.8 + random.next() * 0.5)
                        let l = Float(7 + random.next() * 5) * s / 256
                        let dir = simd_normalize(b - a)
                        let n = SIMD2(-dir.y, dir.x) * flank
                        canvas.stroke(p, p + (dir * 0.55 + n) * l, radius: 1.1 * s / 256, tone)
                    }
                    t += 0.05
                }
            }
            x += s * 0.085
        }
        return canvas.foliage
    }

    /// Two whole conifers side by side, crown first, seen from the side: branches in tiers sweeping
    /// down and up again at their tips, twigs of needles hanging from them, the ones behind darker.
    static func conifers(size: Int = 1024) -> Foliage {
        let tone = SIMD3<Float>(0.11, 0.19, 0.10)
        var canvas = Canvas(size, size, background: tone * 0.7)
        var random = SceneryRandom(71)
        let (w, h) = (Float(size) / 2, Float(size))
        for tree in 0..<2 {
            let middle = w * (Float(tree) + 0.5)
            canvas.stroke(SIMD2(middle, h * 0.02), SIMD2(middle, h), radius: 5, SIMD3(0.21, 0.15, 0.11))
            for layer in 0..<2 {
                var y = h * 0.01
                while y < h * 0.91 {
                    let t = y / h
                    let reach = w * 0.46 * pow(t / 0.91, 0.95) + 4
                    for side: Float in [-1, 1] {
                        let long = reach * (layer == 0 ? 0.6 : Float(0.55 + random.next() * 0.45))
                        let drop = long * Float(0.3 + random.next() * 0.25)
                        let shade = Float(0.7 + random.next() * 0.7) * (layer == 0 ? 0.5 : 1)
                        let twigs = max(3, Int(long / 5))
                        for k in 0...twigs {
                            let f = Float(k) / Float(twigs)
                            let p = SIMD2(middle + side * long * f, y + drop * (1.5 * f - 0.5 * f * f * f))
                            let hang = (4 + 22 * t) * (1 - 0.55 * f)
                            for _ in 0..<3 {
                                let spread = Float(random.next() - 0.5) * 8
                                let tip = SIMD2(p.x + spread + side * 4, p.y + hang * Float(0.4 + random.next() * 0.8))
                                canvas.stroke(p, tip, radius: 1.3, tone * shade * Float(0.8 + random.next() * 0.5))
                            }
                            canvas.stroke(p, p + SIMD2(side * 6, -2), radius: 1.5, tone * shade * 1.45)
                        }
                    }
                    y += (7 + 20 * t) * Float(0.75 + random.next() * 0.5)
                }
            }
        }
        return canvas.foliage
    }

    /// Two whole Eldar pines side by side, crown first: limbs rising from the trunk, round tufts of long
    /// needles along them, the sky between the limbs, those behind darker.
    static func eldarPines(size: Int = 1024) -> Foliage {
        let tone = SIMD3<Float>(0.17, 0.27, 0.15)
        var canvas = Canvas(size, size, background: tone * 0.7)
        var random = SceneryRandom(73)
        let (w, h) = (Float(size) / 2, Float(size))
        let bark = SIMD3<Float>(0.30, 0.20, 0.14)
        for tree in 0..<2 {
            let middle = w * (Float(tree) + 0.5)
            for layer in 0..<2 {
                var y = h * 0.05
                while y < h * 0.88 {
                    let t = y / h
                    let reach = w * 0.45 * pow(sin(min(1, t * 1.12) * .pi * 0.56), 0.9)
                    for side: Float in [-1, 1] {
                        let long = reach * Float(0.55 + random.next() * 0.45)
                        let rise = long * Float(0.25 + random.next() * 0.3)
                        let shade = Float(0.75 + random.next() * 0.45) * (layer == 0 ? 0.5 : 1)
                        let root = SIMD2(middle, y + rise * 0.4)
                        let tip = SIMD2(middle + side * long, y - rise * 0.6)
                        canvas.stroke(root, tip, radius: 1.8, bark * shade)
                        for _ in 0..<max(4, Int(long / 8)) {
                            let f = Float(0.22 + random.next() * 0.78)
                            let at = root + (tip - root) * f + SIMD2(Float(random.next() - 0.5), Float(random.next() - 0.5)) * 22
                            let light = shade * Float(0.75 + random.next() * 0.55)
                            for _ in 0..<15 {
                                // Needles all round the shoot, more of them upwards, lighter there.
                                let a = Float(random.next()) * 2 * .pi
                                let dir = simd_normalize(SIMD2(cos(a) + side * 0.35, sin(a) - 0.35))
                                canvas.stroke(
                                    at, at + dir * Float(9 + random.next() * 9), radius: 1.1,
                                    tone * light * (dir.y < 0 ? 1.15 : 0.8))
                            }
                        }
                    }
                    y += (10 + 12 * t) * Float(0.7 + random.next() * 0.6)
                }
                if layer == 0 { canvas.stroke(SIMD2(middle, h * 0.05), SIMD2(middle, h), radius: 7, bark) }
            }
        }
        return canvas.foliage
    }

    /// A palm's frond: the midrib down the middle (the texture's length: the frond's), narrow
    /// leaflets either side angled towards the tip, light between them; `dry`: the brown hanging ones.
    static func palmFrond(dry: Bool) -> Foliage {
        let (w, h) = (256, 1024)
        let green = dry ? SIMD3<Float>(0.46, 0.36, 0.21) : SIMD3<Float>(0.23, 0.33, 0.14)
        var canvas = Canvas(w, h, background: green)
        var random = SceneryRandom(dry ? 47 : 45)
        let rib = dry ? SIMD3<Float>(0.42, 0.33, 0.20) : SIMD3<Float>(0.44, 0.42, 0.22)
        let middle = Float(w) / 2
        // The leaflets underneath first, in their shade.
        for shade: Float in [0.62, 1] {
            var y = Float(h) * 0.03
            while y < Float(h) * 0.955 {
                for side: Float in [-1, 1] {
                    let long = Float(w) * 0.52 * Float(0.84 + random.next() * 0.16)
                    let angle = Float(dry ? 0.85 : 0.6) + Float(random.next() - 0.5) * 0.28
                    let reach = SIMD2(side * cos(angle), sin(angle)) * long / 2
                    let from = SIMD2(middle, y + Float(random.next()) * 6)
                    canvas.leaf(
                        from.x + reach.x, from.y + reach.y, length: long, breadth: Float(7.5 + random.next() * 2.5),
                        angle: atan2(reach.y, reach.x), green * shade * Float(0.78 + random.next() * 0.44))
                }
                y += 14
            }
        }
        canvas.stroke(SIMD2(middle, 0), SIMD2(middle, Float(h) * 0.6), radius: 4, rib)
        canvas.stroke(SIMD2(middle, Float(h) * 0.6), SIMD2(middle, Float(h) * 0.985), radius: 2.2, rib)
        return canvas.foliage
    }

    enum Bark: Sendable { case plane, pine, palm, ash, eucalyptus, fanPalm }

    /// Bark: the plane tree's peeling camouflage (cream, olive, grey patches), the pine's reddish
    /// plates between dark furrows, the palm's grey rings of old leaf bases.
    static func bark(_ kind: Bark, size: Int = 256) -> SurfaceMaps {
        let height = T.heightField(size) { s, t in
            switch kind {
            case .plane:
                return T.fbm(s, t, period: 4, octaves: 4, seed: 121)
            case .pine:
                let wobble = T.fbm(s, t, period: 4, octaves: 2, seed: 123) * 0.8
                let furrow = 0.5 + 0.5 * sin((s * 6 + wobble) * 2 * .pi)
                return (furrow > 0.78 ? 0 : 0.7) + T.fbm(s, t, period: 8, octaves: 3, seed: 124) * 0.3
            case .palm:
                let ring = (t * 6 + T.noise(s * 4, t * 4, period: 4, seed: 125) * 0.25).truncatingRemainder(dividingBy: 1)
                return (ring < 0.16 ? 0.1 : 0.7) + T.fbm(s, t, period: 16, octaves: 2, seed: 126) * 0.2
            case .ash:
                // Interlacing ridges, a diamond pattern of furrows.
                let wobble = T.fbm(s, t, period: 4, octaves: 2, seed: 131) * 0.6
                let a = abs(sin((s * 5 + t * 2 + wobble) * .pi))
                let b = abs(sin((s * 5 - t * 2 + wobble) * .pi))
                return min(a, b) * 0.8 + T.fbm(s, t, period: 16, octaves: 3, seed: 132) * 0.2
            case .eucalyptus:
                // Smooth, peeling in long vertical strips.
                return T.fbm(s * 4, t * 0.5, period: 8, octaves: 3, seed: 133)
            case .fanPalm:
                let ring = (t * 10 + T.noise(s * 4, t * 4, period: 4, seed: 135) * 0.2).truncatingRemainder(dividingBy: 1)
                return (ring < 0.1 ? 0.3 : 0.6) + T.fbm(s, t, period: 16, octaves: 2, seed: 136) * 0.15
            }
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let h = height[y * size + x]
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let grain = T.fbm(s, t, period: 32, octaves: 2, seed: 127)
            let c: SIMD3<Float>
            switch kind {
            case .plane:
                c = h < 0.44 ? SIMD3(0.46, 0.45, 0.37) : h < 0.56 ? SIMD3(0.78, 0.74, 0.60) : SIMD3(0.42, 0.38, 0.31)
            case .pine:
                c = h < 0.3 ? SIMD3(0.16, 0.11, 0.08) : SIMD3(0.44, 0.28, 0.19)
            case .palm:
                c = h < 0.3 ? SIMD3(0.30, 0.26, 0.20) : SIMD3(0.52, 0.46, 0.36)
            case .ash:
                c = T.mix(SIMD3(0.24, 0.22, 0.20), SIMD3(0.50, 0.48, 0.44), h)
            case .eucalyptus:
                c = h < 0.42 ? SIMD3(0.62, 0.56, 0.48) : h < 0.55 ? SIMD3(0.80, 0.78, 0.70) : SIMD3(0.70, 0.70, 0.66)
            case .fanPalm:
                c = h < 0.35 ? SIMD3(0.33, 0.29, 0.24) : SIMD3(0.50, 0.46, 0.40)
            }
            return SIMD4(c * (0.88 + grain * 0.24), 1)
        }
        let roughness = PixelImage.render(size, size) { _, _ in T.gray(0.9) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: kind == .plane || kind == .eucalyptus ? 2 : 4, height))
    }
}
