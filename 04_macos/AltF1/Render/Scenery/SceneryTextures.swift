import CoreText
import Foundation
import simd

/// The scenery's surfaces (the web's `pixelTexture.ts` facades, paving, sea…), drawn at high
/// resolution with their roughness and normal maps. One texture repeat = one window bay and one
/// floor (3.2 m × 3.2 m) for facades; world metres / tile for the ground and the water.
nonisolated enum SceneryTextures {
    typealias T = ProceduralTextures

    static func rgb(_ hex: UInt32) -> SIMD3<Float> {
        SIMD3(Float((hex >> 16) & 0xFF), Float((hex >> 8) & 0xFF), Float(hex & 0xFF)) / 255
    }

    /// A Riviera facade bay: rendered wall, a tall window with its frame and sill, shutters either
    /// side, a cornice line under the next floor.
    static func facade(wall: UInt32, shutter: UInt32, size: Int = 256) -> SurfaceMaps {
        let wallColor = rgb(wall)
        let shutterColor = rgb(shutter)
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 16, octaves: 4, seed: 71) }
        @Sendable func region(_ s: Float, _ t: Float) -> Int {
            // 0 wall, 1 window glass, 2 frame, 3 shutter, 4 sill, 5 cornice
            if t > 0.94 { return 5 }
            if t > 0.70 && t < 0.75 && s > 0.26 && s < 0.74 { return 4 }
            if s > 0.12 && s < 0.26 && t > 0.2 && t < 0.72 { return 3 }
            if s > 0.74 && s < 0.88 && t > 0.2 && t < 0.72 { return 3 }
            if s > 0.30 && s < 0.70 && t > 0.2 && t < 0.70 { return (s < 0.33 || s > 0.67 || t < 0.23 || abs(s - 0.5) < 0.012) ? 2 : 1 }
            return 0
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let g = grain[y * size + x]
            switch region(s, t) {
            case 1: return SIMD4(SIMD3(0.10, 0.14, 0.18) + SIMD3(repeating: (1 - t) * 0.18), 1)
            case 2: return SIMD4(0.93, 0.92, 0.88, 1)
            case 3:
                let slat = Float(Int(t * 60) % 2) * 0.06
                return SIMD4(shutterColor * (0.85 + slat), 1)
            case 4, 5: return SIMD4(wallColor * 1.08 + 0.04, 1)
            default: return SIMD4(wallColor * (0.9 + (g - 0.5) * 0.18), 1)
            }
        }
        let roughness = PixelImage.render(size, size) { x, y in
            let r = region(Float(x) / Float(size), Float(y) / Float(size))
            return T.gray(r == 1 ? 0.08 : r == 2 ? 0.4 : 0.88)
        }
        let height = T.heightField(size) { s, t in
            switch region(s, t) {
            case 1: return 0.0
            case 2, 4, 5: return 0.9
            case 3: return 0.75 + 0.1 * Float(Int(t * 60) % 2)
            default: return 0.6 + T.fbm(s, t, period: 32, octaves: 2, seed: 72) * 0.15
            }
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 3, height))
    }

    /// A modern tower's curtain wall: blue-grey glass panels between slim mullions and spandrels.
    static func glass(size: Int = 256) -> SurfaceMaps {
        @Sendable func frame(_ s: Float, _ t: Float) -> Bool { s < 0.04 || abs(s - 0.5) < 0.02 || t > 0.86 }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            if frame(s, t) { return SIMD4(0.55, 0.58, 0.6, 1) }
            let tint = T.noise(s * 2, t * 2, period: 2, seed: 81) * 0.06
            return SIMD4(0.12 + tint, 0.2 + tint, 0.27 + tint, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            T.gray(frame(Float(x) / Float(size), Float(y) / Float(size)) ? 0.35 : 0.04)
        }
        let height = T.heightField(size) { s, t in frame(s, t) ? 1 : 0 }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, height))
    }

    /// The Casino's Belle Époque stone: cream ashlar, an arched window, a carved band.
    static func belleEpoque(size: Int = 256) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 8, octaves: 4, seed: 103) }
        @Sendable func window(_ s: Float, _ t: Float) -> Bool {
            let dx = s - 0.5
            let arch = t < 0.36 ? (dx * dx * 4 + (t - 0.36) * (t - 0.36) * 16 < 0.18) : true
            return abs(dx) < 0.19 && t > 0.2 && t < 0.86 && arch
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            if window(s, t) { return SIMD4(0.12, 0.15, 0.19, 1) }
            let joint: Float = (Int(t * 8) != Int((t - 0.006) * 8)) || t > 0.93 ? 0.85 : 1
            let c = SIMD3<Float>(0.93, 0.87, 0.74) * (0.94 + (grain[y * size + x] - 0.5) * 0.12) * joint
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            T.gray(window(Float(x) / Float(size), Float(y) / Float(size)) ? 0.06 : 0.82)
        }
        let height = T.heightField(size) { s, t in
            window(s, t) ? 0 : (t > 0.93 ? 1 : 0.7 + T.fbm(s, t, period: 16, octaves: 2, seed: 104) * 0.1)
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 3, height))
    }

    /// Stone paving (Monaco's streets and squares): rectangular slabs, joints, worn grey-beige.
    /// Lusail's painted run-off (after the owner's photo), once across (s: the road's edge → the
    /// barrier, 20 m) by 20 m along (t): Qatar's maroon by the kerb, an orange line, a band of Sadu
    /// diamonds (blue, green, purple, red, turquoise, a smaller one inside each) on pale
    /// sand-coloured paint, that paint out to the barrier; the asphalt's grain and wear through it.
    /// No lettering, no sponsor.
    static func lusailRunoff(size: Int = 1024) -> SurfaceMaps {
        let colors: [SIMD3<Float>] = [
            SIMD3(0.18, 0.37, 0.69), SIMD3(0.23, 0.65, 0.33), SIMD3(0.42, 0.25, 0.63), SIMD3(0.75, 0.22, 0.17),
            SIMD3(0.22, 0.71, 0.78),
        ]
        let maroon = SIMD3<Float>(0.40, 0.06, 0.19)
        let orange = SIMD3<Float>(0.91, 0.41, 0.16)
        let paint = SIMD3<Float>(0.74, 0.64, 0.49)
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 64, octaves: 5, seed: 191) }
        let wear = T.heightField(size) { s, t in T.fbm(s, t, period: 8, octaves: 4, seed: 192) }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = (Float(x) + 0.5) / Float(size)
            let t = (Float(y) + 0.5) / Float(size)
            var c = s < 0.45 ? maroon : s < 0.475 ? orange : s < 0.5 ? maroon : paint
            if s >= 0.5 && s < 0.78 {
                // Three diamonds a repeat, tip to tip, a smaller one inside each, a thin pale rim.
                let k = Int(t * 3)
                let d = abs(s - 0.64) / 0.13 + abs(t * 3 - Float(k) - 0.5) / 0.5
                if d < 1 { c = colors[(k * 2) % colors.count] }
                if d < 0.5 { c = colors[(k * 2 + 3) % colors.count] }
                if abs(d - 1) < 0.03 || abs(d - 0.5) < 0.03 { c = SIMD3(0.92, 0.9, 0.86) }
            }
            // The asphalt shows through where the paint is worn (the cars' lines, by the kerb).
            let g = grain[y * size + x]
            let worn = max(0, wear[y * size + x] - 0.62) * 2.5 * (s < 0.3 ? 1 : 0.4)
            c = c * (0.9 + g * 0.16)
            c = c + (SIMD3(0.22, 0.22, 0.23) - c) * min(0.6, worn)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.55 + grain[y * size + x] * 0.2) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.2, grain))
    }

    /// Spa's painted run-off (after the owner's photo of Eau Rouge), once across (s: the road's edge
    /// → the barrier) by 20 m along (t): Belgium's colours in bands, red, yellow and red again, thin
    /// white lines between them, then the run-off's dark asphalt; the asphalt's grain and wear
    /// through the paint, most by the kerb.
    static func spaRunoff(size: Int = 1024) -> SurfaceMaps {
        let red = SIMD3<Float>(0.78, 0.12, 0.09)
        let yellow = SIMD3<Float>(0.94, 0.75, 0.08)
        let white = SIMD3<Float>(0.92, 0.92, 0.9)
        let asphalt = SIMD3<Float>(0.24, 0.24, 0.25)
        let bands: [(Float, SIMD3<Float>)] = [(0.2, red), (0.23, white), (0.43, yellow), (0.46, white), (0.62, red), (1.01, asphalt)]
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 64, octaves: 5, seed: 193) }
        let wear = T.heightField(size) { s, t in T.fbm(s, t, period: 8, octaves: 4, seed: 194) }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = (Float(x) + 0.5) / Float(size)
            var c = bands.first { s < $0.0 }!.1
            let g = grain[y * size + x]
            let worn = max(0, wear[y * size + x] - 0.62) * 2.5 * (s < 0.3 ? 1 : 0.4)
            c = c * (0.9 + g * 0.16)
            c = c + (asphalt - c) * min(0.6, worn)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.55 + grain[y * size + x] * 0.2) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.2, grain))
    }

    /// Silverstone's painted strip by the kerb (after the owner's photos; the web's
    /// `createSilverstoneRunoffTexture`), once across its `runoffPaintAcross` m from the kerb (s = 0):
    /// a teal strip painted in paler stripes, a white line, a blue band, a white line at its outer
    /// edge; worn by the tyres nearest the kerb.
    static func silverstoneRunoff(size: Int = 1024) -> SurfaceMaps {
        let teal = SIMD3<Float>(0.08, 0.58, 0.5)
        let paleTeal = SIMD3<Float>(0.22, 0.7, 0.6)
        let blue = SIMD3<Float>(0.15, 0.34, 0.66)
        let white = SIMD3<Float>(0.92, 0.92, 0.9)
        let asphalt = SIMD3<Float>(0.3, 0.3, 0.31)
        let bands: [(Float, SIMD3<Float>)] = [(0.42, teal), (0.47, white), (0.92, blue), (1.01, white)]
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 64, octaves: 5, seed: 197) }
        let wear = T.heightField(size) { s, t in T.fbm(s, t, period: 8, octaves: 4, seed: 198) }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = (Float(x) + 0.5) / Float(size)
            let t = (Float(y) + 0.5) / Float(size)
            var c = bands.first { s < $0.0 }!.1
            if s < 0.42 && Int(t * 8) % 2 == 0 { c = paleTeal }
            let g = grain[y * size + x]
            let worn = max(0, wear[y * size + x] - 0.62) * 2.5 * (s < 0.3 ? 1 : 0.4)
            c = c * (0.9 + g * 0.16)
            c = c + (asphalt - c) * min(0.6, worn)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.55 + grain[y * size + x] * 0.2) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.2, grain))
    }

    /// Miami's painted run-off (the web's `drawMiamiRunoff`), once across its 6 m from the kerb (s = 0)
    /// by one 20 m repeat: the bright turquoise of the corners, palm fronds painted on it in a deeper
    /// teal as the shadows of a palm beyond the wall, one a repeat; worn by the tyres nearest the kerb.
    static func miamiRunoff(size: Int = 1024) -> SurfaceMaps {
        let turquoise = SIMD3<Float>(0.153, 0.765, 0.788)
        let shadow = SIMD3<Float>(0.075, 0.557, 0.62)
        let asphalt = SIMD3<Float>(0.28, 0.28, 0.29)
        let (across, along): (Float, Float) = (6, 20)
        let crown = (x: across + 1.5, y: along / 2, radius: Float(9))
        let fronds = 11
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 64, octaves: 5, seed: 199) }
        let wear = T.heightField(size) { s, t in T.fbm(s, t, period: 8, octaves: 4, seed: 200) }
        @Sendable func colour(_ s: Float, _ t: Float) -> SIMD3<Float> {
            let x = s * across - crown.x
            let y = (t * along - crown.y + along * 1.5).truncatingRemainder(dividingBy: along) - along / 2
            let r = hypot(x, y) / crown.radius
            if r > 1 || r < 0.04 { return turquoise }
            let angle = atan2(y, x)
            for k in 0..<fronds {
                // Each frond bends a little as it reaches out; leaflets along it.
                let direction = Float(k) / Float(fronds) * 2 * .pi + 0.3 * T.hash(Int32(k), 0, 198) + 0.25 * r
                let off = abs((angle - direction + 3 * .pi).truncatingRemainder(dividingBy: 2 * .pi) - .pi)
                let width = 0.2 * sin(.pi * min(1, r * 1.1)) * (0.55 + 0.45 * abs(sin(r * 22)))
                if off < width + 0.015 / r { return shadow }
            }
            return turquoise
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = (Float(x) + 0.5) / Float(size)
            let t = (Float(y) + 0.5) / Float(size)
            let g = grain[y * size + x]
            let worn = max(0, wear[y * size + x] - 0.62) * 2.5 * (s < 0.3 ? 1 : 0.4)
            var c = colour(s, t) * (0.9 + g * 0.16)
            c = c + (asphalt - c) * min(0.6, worn)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.55 + grain[y * size + x] * 0.2) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.2, grain))
    }

    /// The Wing's media tower (Silverstone): dark grey panels in a chequer of two tones, thin joints
    /// between them. One repeat: 4 × 4 panels.
    static func wingChequer(size: Int = 256) -> SurfaceMaps {
        let cell = size / 4
        @Sendable func joint(_ x: Int, _ y: Int) -> Bool { x % cell < 2 || y % cell < 2 }
        let albedo = PixelImage.render(size, size) { x, y in
            if joint(x, y) { return SIMD4(0.1, 0.1, 0.11, 1) }
            let dark = (x / cell + y / cell) % 2 == 0
            let c: Float = dark ? 0.08 : 0.2
            return SIMD4(c, c, c * 1.05, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(joint(x, y) ? 0.8 : 0.3) }
        let height = T.heightField(size) { s, t in joint(Int(s * Float(size)), Int(t * Float(size))) ? 0 : 1 }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.5, height))
    }

    /// The desert (Lusail): pale golden sand rippled by the wind, a few darker stones, soft and
    /// matt. One repeat: 8 m.
    static func sand(size: Int = 512) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 32, octaves: 5, seed: 181) }
        let ripples = T.heightField(size) { s, t in
            let wave = sin((t * 14 + T.fbm(s, t, period: 4, octaves: 2, seed: 182) * 1.5) * 2 * .pi)
            return 0.5 + 0.5 * wave
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let g = grain[y * size + x]
            let r = ripples[y * size + x]
            var c = SIMD3<Float>(0.84, 0.74, 0.55) * (0.9 + g * 0.18) * (0.96 + r * 0.06)
            if T.hash(Int32(x / 3), Int32(y / 3), 183) > 0.995 { c *= 0.6 }
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.9 + grain[y * size + x] * 0.08) }
        let height = T.heightField(size) { s, t in
            T.fbm(s, t, period: 32, octaves: 5, seed: 181) * 0.6 + 0.4 * (0.5 + 0.5 * sin((t * 14 + T.fbm(s, t, period: 4, octaves: 2, seed: 182) * 1.5) * 2 * .pi))
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.5, height))
    }

    static func paving(size: Int = 512) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 32, octaves: 4, seed: 111) }
        let slab = T.heightField(size) { s, t in
            let row = Int(t * 6)
            let shift: Float = row % 2 == 0 ? 0 : 0.5
            let u = (s * 4 + shift).truncatingRemainder(dividingBy: 1)
            let v = (t * 6).truncatingRemainder(dividingBy: 1)
            return (u < 0.03 || v < 0.05) ? 0 : 1
        }
        let tone = T.heightField(size) { s, t in
            let row = Int(t * 6)
            let col = Int(s * 4 + (row % 2 == 0 ? 0 : 0.5))
            return T.hash(Int32(col), Int32(row), 5)
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let i = y * size + x
            let c = SIMD3<Float>(0.62, 0.59, 0.53) * (0.85 + tone[i] * 0.2 + (grain[i] - 0.5) * 0.15) * (slab[i] < 0.5 ? 0.6 : 1)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.8 + grain[y * size + x] * 0.15) }
        let height = zip(slab, grain).map { $0 * 0.8 + $1 * 0.2 }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 4, height))
    }

    /// The sea's surface: small wind ripples on long swells (normal map only; the colour is the
    /// material's, the reflections the sky's).
    static func waterNormal(size: Int = 512) -> PixelImage {
        let waves = T.heightField(size) { s, t in
            T.fbm(s, t, period: 6, octaves: 5, seed: 121, gain: 0.55) * 0.7 + 0.3 * (0.5 + 0.5 * sin((s + t * 0.3) * .pi * 2 * 4))
        }
        return T.normalMap(size, strength: 2.5, waves)
    }

    /// Pool water: pale blue tiles under it, lane lines.
    static func pool(size: Int = 256) -> PixelImage {
        PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let joint = (s * 8).truncatingRemainder(dividingBy: 1) < 0.06 || (t * 8).truncatingRemainder(dividingBy: 1) < 0.06
            let lane = abs(s - 0.5) < 0.03
            let c: SIMD3<Float> = lane ? SIMD3(0.05, 0.2, 0.55) : joint ? SIMD3(0.45, 0.75, 0.85) : SIMD3(0.3, 0.68, 0.86)
            return SIMD4(c, 1)
        }
    }

    /// A pier's deck: weathered planks across it.
    static func planks(size: Int = 256) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s * 0.15, t * 4, period: 16, octaves: 3, seed: 131) }
        let albedo = PixelImage.render(size, size) { x, y in
            let t = Float(y) / Float(size)
            let board = Int(t * 8)
            let gap = (t * 8).truncatingRemainder(dividingBy: 1) < 0.07
            let tone = T.hash(Int32(board), 3, 9) * 0.15
            let c = SIMD3<Float>(0.55, 0.42, 0.3) * (0.85 + tone + (grain[y * size + x] - 0.5) * 0.3) * (gap ? 0.4 : 1)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { _, _ in T.gray(0.85) }
        let height = T.heightField(size) { s, t in (t * 8).truncatingRemainder(dividingBy: 1) < 0.07 ? 0 : 0.8 }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 3, height))
    }

    /// Weathered concrete (walls, the tunnel, pit buildings), with formwork lines.
    static func concrete(size: Int = 256) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 16, octaves: 5, seed: 141) }
        let albedo = PixelImage.render(size, size) { x, y in
            let t = Float(y) / Float(size)
            let line: Float = (t * 4).truncatingRemainder(dividingBy: 1) < 0.015 ? 0.8 : 1
            let c = 0.55 + (grain[y * size + x] - 0.5) * 0.16
            return SIMD4(SIMD3(c, c, c * 0.98) * line, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.82 + grain[y * size + x] * 0.12) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, grain))
    }

    /// A street circuit's concrete wall (Jeddah's): four 3 m blocks per repeat (u), its 1.15 m
    /// height (v, top down). Joints between the blocks, a pale chamfer along the top, grime at the
    /// foot, tyre rubber smeared low down; the blocks painted white, one with a green band, one
    /// with a navy panel (sponsor-free).
    static func streetBarrier(size: Int = 512) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 16, octaves: 5, seed: 171) }
        @Sendable func joint(_ s: Float) -> Bool {
            let u = (s * 4).truncatingRemainder(dividingBy: 1)
            return u < 0.006 || u > 0.994
        }
        @Sendable func rubber(_ s: Float, _ t: Float) -> Float {
            guard t > 0.5 && t < 0.86 else { return 0 }
            let h = T.hash(Int32(s * 40), Int32(t * 60), 173)
            return h > 0.82 ? (h - 0.82) / 0.18 : 0
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let g = grain[y * size + x]
            if joint(s) { return SIMD4(SIMD3(repeating: 0.22), 1) }
            let block = Int(s * 4)
            let u = (s * 4).truncatingRemainder(dividingBy: 1)
            var c = SIMD3<Float>(repeating: 0.86)
            if block == 1 && t > 0.15 && t < 0.55 { c = SIMD3(0.0, 0.42, 0.22) }
            if block == 3 && t > 0.12 && t < 0.62 {
                let border = u < 0.03 || u > 0.97 || t < 0.14 || t > 0.6
                c = border ? SIMD3(repeating: 0.9) : SIMD3(0.08, 0.12, 0.26)
            }
            if t < 0.05 { c = SIMD3(repeating: 0.93) }
            c *= 0.93 + (g - 0.5) * 0.14
            if t > 0.88 { c *= 0.62 + (1 - t) * 1.5 }
            c *= 1 - 0.55 * rubber(s, t)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            return T.gray(joint(s) ? 0.95 : 0.62 + grain[y * size + x] * 0.15 + rubber(s, t) * 0.2)
        }
        let height = T.heightField(size) { s, t in
            joint(s) ? 0 : (t < 0.05 ? 0.85 : 1) * (0.9 + T.fbm(s, t, period: 16, octaves: 5, seed: 171) * 0.1)
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, height))
    }

    /// A grandstand's seats full of spectators: rows of coloured shirts and faces.
    static func crowd(size: Int = 256) -> PixelImage {
        let shirts: [SIMD3<Float>] = [
            SIMD3(0.9, 0.3, 0.25), SIMD3(0.25, 0.6, 0.75), SIMD3(0.95, 0.8, 0.45), SIMD3(0.55, 0.35, 0.8),
            SIMD3(0.92, 0.92, 0.9), SIMD3(0.2, 0.4, 0.8), SIMD3(0.85, 0.1, 0.1), SIMD3(0.15, 0.15, 0.18),
        ]
        return PixelImage.render(size, size) { x, y in
            let col = x / 16
            let row = y / 32
            let lx = x % 16
            let ly = y % 32
            let h = T.hash(Int32(col), Int32(row), 37)
            if h < 0.15 || ly > 26 { return SIMD4(0.55, 0.12, 0.14, 1) }  // an empty red seat, the step
            let shirt = shirts[Int(h * 1000) % shirts.count]
            if ly < 9 && lx > 4 && lx < 11 { return SIMD4(0.88, 0.7, 0.55, 1) }  // a face
            if lx > 2 && lx < 14 && ly >= 9 { return SIMD4(shirt, 1) }
            return SIMD4(0.55, 0.12, 0.14, 1)
        }
    }

    // MARK: Mexico City's stadiums

    /// A stadium's seats full of fans, four rows per repeat (one row: the upper half its torsos
    /// and heads, standing on the riser behind them; the lower half their laps on the tread and
    /// the step's edge), 16 seats across: shirts and caps in `shirts`, an empty seat in `seat`
    /// now and then, a waved flag (green, white and red) here and there.
    static func seatedCrowd(seat: UInt32, shirts: [UInt32], size: Int = 512) -> PixelImage {
        let seatColor = rgb(seat)
        let tops = shirts.map(rgb)
        let skins: [SIMD3<Float>] = [SIMD3(0.80, 0.60, 0.46), SIMD3(0.66, 0.47, 0.34), SIMD3(0.55, 0.38, 0.27), SIMD3(0.86, 0.68, 0.55)]
        let trousers: [SIMD3<Float>] = [SIMD3(0.16, 0.22, 0.36), SIMD3(0.12, 0.12, 0.14), SIMD3(0.45, 0.40, 0.32), SIMD3(0.22, 0.30, 0.48)]
        let concrete = SIMD3<Float>(0.52, 0.51, 0.49)
        let cellW = size / 16
        let cellH = size / 4
        return PixelImage.render(size, size) { x, y in
            let (col, row) = (Int32(x / cellW), Int32(y / cellH))
            let lx = Float(x % cellW) / Float(cellW)
            let ly = Float(y % cellH) / Float(cellH)
            let h = T.hash(col, row, 91)
            let shade = 0.85 + T.hash(col, row, 92) * 0.3
            // An aisle every repeat: the stairs' concrete, a yellow nosing on each step.
            if col == 0 && lx < 0.7 {
                return ly > 0.5 && ly < 0.56 ? SIMD4(0.85, 0.72, 0.2, 1) : SIMD4(concrete * (ly < 0.5 ? 0.8 : 1), 1)
            }
            let empty = h < 0.08
            if ly >= 0.5 {
                // The tread: laps and knees, then the step's edge.
                let t = (ly - 0.5) * 2
                if t > 0.78 { return SIMD4(concrete * (t > 0.92 ? 0.7 : 1), 1) }
                if empty { return SIMD4(seatColor * (0.9 - t * 0.2), 1) }
                if abs(lx - 0.5) < 0.34 { return SIMD4(trousers[Int(T.hash(col, row, 93) * 4) % 4] * shade, 1) }
                return SIMD4(seatColor * 0.55, 1)
            }
            // The riser: the seat's back in shadow, a person sitting in front of it.
            let t = ly * 2
            let back = SIMD4(seatColor * 0.45, 1)
            if empty { return t > 0.45 ? SIMD4(seatColor * 0.8, 1) : back }
            let flag = T.hash(col, row, 94) < 0.04
            if flag && t < 0.3 {
                // A flag held up: green, white and red.
                return lx < 0.33 ? SIMD4(0.0, 0.41, 0.28, 1) : lx < 0.66 ? SIMD4(0.95, 0.95, 0.93, 1) : SIMD4(0.81, 0.07, 0.15, 1)
            }
            let skin = skins[Int(T.hash(col, row, 95) * 4) % 4]
            let shirt = tops[Int(T.hash(col, row, 96) * Float(tops.count)) % tops.count] * shade
            let headY: Float = 0.3
            let d = simd_length(SIMD2((lx - 0.5) * 1.1, (t - headY) * 0.55))
            if d < 0.14 {
                // A cap (one in three, the shirt's colour) or dark hair on top.
                if t < headY - 0.06 { return SIMD4(T.hash(col, row, 97) < 0.33 ? shirt : SIMD3(0.10, 0.08, 0.07), 1) }
                return SIMD4(skin, 1)
            }
            if t > headY + 0.2 && abs(lx - 0.5) < 0.38 - max(0, 0.6 - t) * 0.4 { return SIMD4(shirt, 1) }
            return back
        }
    }

    /// White lettering as coverage (1 = ink), `width` × `height`, rows top first: `text` in a heavy
    /// sans-serif `size` px tall, its baseline's left end at (`x`, `y` from the top).
    static func lettering(_ text: String, width: Int, height: Int, size: CGFloat, x: CGFloat, y: CGFloat) -> [Float] {
        let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
            space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
        context.setFillColor(gray: 0, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        context.setFillColor(gray: 1, alpha: 1)
        let font = CTFontCreateWithName("HelveticaNeue-CondensedBlack" as CFString, size, nil)
        let attributes = [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
        ] as [NSAttributedString.Key: Any]
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
        context.textPosition = CGPoint(x: x, y: CGFloat(height) - y)
        CTLineDraw(line, context)
        let bytes = context.data!.assumingMemoryBound(to: UInt8.self)
        return (0..<(width * height)).map { Float(bytes[$0]) / 255 }
    }

    /// True inside a five-pointed star of outer radius `r` on (`cx`, `cy`).
    private static func inStar(_ x: Float, _ y: Float, _ cx: Float, _ cy: Float, _ r: Float) -> Bool {
        let (dx, dy) = (x - cx, y - cy)
        let d = (dx * dx + dy * dy).squareRoot()
        guard d < r else { return false }
        // The star's edge between its tips (r) and its notches (0.38 r), by angle.
        let a = atan2(dx, -dy)
        let sector = (a / (2 * .pi / 5)).rounded() * (2 * .pi / 5)
        let off = abs(a - sector) / (.pi / 5)
        return d < r * (1 - off * (1 - 0.38)) / (1 + off * 0.35)
    }

    /// The Foro Sol's painted run-off, one repeat 48 m: green with the giant white word MÉXICO and a
    /// red star (`blue` false); blue with white racing numbers, speed stripes and a red star.
    static func paintedRunoff(blue: Bool, size: Int = 1024) -> PixelImage {
        let ink = blue
            ? lettering("00", width: size, height: size, size: CGFloat(size) * 0.34, x: CGFloat(size) * 0.3, y: CGFloat(size) * 0.62)
            : lettering("MÉXICO", width: size, height: size, size: CGFloat(size) * 0.2, x: CGFloat(size) * 0.08, y: CGFloat(size) * 0.42)
        let base: SIMD3<Float> = blue ? SIMD3(0.10, 0.27, 0.72) : SIMD3(0.12, 0.58, 0.24)
        let wear = T.heightField(size) { s, t in T.fbm(s, t, period: 32, octaves: 4, seed: 181) }
        return PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let g = 0.92 + (wear[y * size + x] - 0.5) * 0.16
            if inStar(s, t, blue ? 0.16 : 0.8, blue ? 0.78 : 0.75, 0.1) { return SIMD4(SIMD3(0.85, 0.1, 0.12) * g, 1) }
            let stripe = blue && t > 0.5 && t < 0.53 && (s < 0.26 || s > 0.82)
            let i = ink[y * size + x]
            let white = SIMD3<Float>(0.95, 0.95, 0.93)
            let c = base + (white - base) * max(i, stripe ? 1 : 0)
            return SIMD4(c * g, 1)
        }
    }

    /// A green band of boards (between the tiers, the roof's edge): dark green, a gold emblem and
    /// gold lettering on each 14 m board.
    static func greenFascia(width: Int = 1024, height: Int = 128) -> PixelImage {
        let green = SIMD3<Float>(0.0, 0.30, 0.20)
        let gold = SIMD3<Float>(0.86, 0.72, 0.36)
        return PixelImage.render(width, height) { x, y in
            let s = Float(x) / Float(width)
            let t = Float(y) / Float(height)
            if t < 0.05 || t > 0.95 { return SIMD4(0.05, 0.12, 0.09, 1) }
            // Four boards a repeat, each an emblem above a word.
            let local = (s * 4).truncatingRemainder(dividingBy: 1)
            let (ex, ey) = ((local - 0.5) * 4, (t - 0.34) * 1)
            if (ex * ex + ey * ey).squareRoot() < 0.12 && !(abs(ex) < 0.05 && ey > 0) { return SIMD4(gold, 1) }
            if t > 0.58 && t < 0.78 && abs(local - 0.5) < 0.14 {
                let glyph = Int((local - 0.36) / 0.28 * 5 * 3)
                if glyph % 3 != 2 { return SIMD4(gold, 1) }
            }
            return SIMD4(green, 1)
        }
    }

    /// Boards along a stand's front (the fascia): coloured panels with white lettering, 14 m a repeat.
    static func fascia(width: Int = 1024, height: Int = 128) -> PixelImage {
        let panels: [SIMD3<Float>] = [
            SIMD3(0.05, 0.20, 0.45), SIMD3(0.80, 0.08, 0.10), SIMD3(0.08, 0.08, 0.09), SIMD3(0.0, 0.42, 0.30),
            SIMD3(0.95, 0.55, 0.05), SIMD3(0.92, 0.92, 0.90), SIMD3(0.35, 0.10, 0.45),
        ]
        let count = 4
        return PixelImage.render(width, height) { x, y in
            let panel = x * count / width
            let s = Float(x * count % width) / Float(width)
            let t = Float(y) / Float(height)
            let c = panels[Int(T.hash(Int32(panel), 0, 101) * Float(panels.count)) % panels.count]
            if t < 0.06 || t > 0.94 || s < 0.006 { return SIMD4(0.12, 0.12, 0.13, 1) }
            // Lettering: blocky words in the middle band, light on dark, dark on white.
            let letters = c.x + c.y + c.z > 2.4 ? SIMD3<Float>(0.1, 0.12, 0.2) : SIMD3<Float>(0.96, 0.96, 0.96)
            if t > 0.32 && t < 0.68 && s > 0.12 && s < 0.88 {
                let glyph = Int((s - 0.12) / 0.76 * 22)
                let inGlyph = ((s - 0.12) / 0.76 * 22).truncatingRemainder(dividingBy: 1)
                let gap = T.hash(Int32(panel), Int32(glyph), 102) < 0.15
                if !gap && inGlyph > 0.15 && inGlyph < 0.85 && T.hash(Int32(panel * 40 + glyph), Int32(t * 6), 103) > 0.25 {
                    return SIMD4(letters, 1)
                }
            }
            return SIMD4(c, 1)
        }
    }

    /// A stadium's outer wall: weathered concrete between ribs every 6 m, a dark ramp opening and
    /// a band per 6 m storey. One repeat: 6 m × 6 m.
    static func stadiumFacade(size: Int = 256) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 16, octaves: 5, seed: 151) }
        @Sendable func region(_ s: Float, _ t: Float) -> Int {
            // 0 wall, 1 rib, 2 opening, 3 band
            if s < 0.08 { return 1 }
            if t > 0.9 { return 3 }
            if s > 0.4 && s < 0.68 && t > 0.36 && t < 0.6 { return 2 }
            return 0
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let g = grain[y * size + x]
            let c: Float
            switch region(s, t) {
            case 1: c = 0.66
            case 2: c = 0.22
            case 3: c = 0.5
            default: c = 0.58 + (g - 0.5) * 0.18 - (t > 0.62 && t < 0.7 ? 0.08 : 0)
            }
            return SIMD4(SIMD3(c, c * 0.99, c * 0.96), 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.85 + grain[y * size + x] * 0.1) }
        let height = T.heightField(size) { s, t in
            switch region(s, t) {
            case 1: return 0.95
            case 2: return 0.0
            case 3: return 0.75
            default: return 0.6 + T.fbm(s, t, period: 32, octaves: 2, seed: 152) * 0.1
            }
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 3, height))
    }

    /// A baseball field's mown turf: light and dark stripes (two per repeat), the blades' grain.
    static func mownGrass(size: Int = 512) -> SurfaceMaps {
        let blades = T.heightField(size) { s, t in T.fbm(s, t, period: 64, octaves: 3, seed: 161) }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let stripe: Float = s < 0.5 ? 1.12 : 0.88
            let c = SIMD3<Float>(0.15, 0.32, 0.07) * (stripe + (blades[y * size + x] - 0.5) * 0.25)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.8 + blades[y * size + x] * 0.12) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, blades))
    }

    /// A giant screen's picture (it glows): a race on screen, the timing tower down its left side.
    static func ledScreen(width: Int = 512, height: Int = 288) -> PixelImage {
        PixelImage.render(width, height) { x, y in
            let s = Float(x) / Float(width)
            let t = Float(y) / Float(height)
            // The LEDs' grid.
            if x % 4 == 0 || y % 4 == 0 { return SIMD4(0.02, 0.02, 0.03, 1) }
            if s < 0.2 {
                // Timing tower: ten rows, team colours down the edge.
                let row = Int(t * 12)
                if row == 0 { return SIMD4(0.85, 0.05, 0.1, 1) }
                if row > 10 { return SIMD4(0.05, 0.05, 0.08, 1) }
                if s < 0.025 { return SIMD4(SIMD3(T.hash(Int32(row), 1, 171), T.hash(Int32(row), 2, 171), T.hash(Int32(row), 3, 171)), 1) }
                let text = (s > 0.05 && s < 0.17) && Int(t * 120) % 10 > 2 && T.hash(Int32(s * 40), Int32(row), 172) > 0.3
                return text ? SIMD4(0.92, 0.92, 0.92, 1) : SIMD4(0.08, 0.08, 0.11, 1)
            }
            // The picture: sky, grandstands, track, a red car.
            if t < 0.35 { return SIMD4(SIMD3(0.45, 0.65, 0.9) * (0.8 + t), 1) }
            if t < 0.55 { return SIMD4(SIMD3(0.5, 0.4, 0.4) * (0.7 + T.hash(Int32(s * 60), Int32(t * 30), 173) * 0.5), 1) }
            let car = abs(s - 0.6) < 0.09 && t > 0.68 && t < 0.8
            if car { return SIMD4(0.85, 0.05, 0.05, 1) }
            return t < 0.62 ? SIMD4(0.25, 0.5, 0.2, 1) : SIMD4(0.35, 0.35, 0.37, 1)
        }
    }

    /// Pit garages: tall grey roller doors in a white frame.
    static func garage(size: Int = 256) -> PixelImage {
        PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            if s < 0.06 || s > 0.94 || t < 0.12 { return SIMD4(0.92, 0.92, 0.9, 1) }
            let slat: Float = Int(t * 40) % 2 == 0 ? 0.42 : 0.38
            return SIMD4(slat, slat, slat + 0.02, 1)
        }
    }

    /// A night facade: 8 × 8 windows per repeat on a dark wall, `lit` of them glowing warm or cool
    /// white (seeded): the colour map and the emission map.
    static func nightFacade(wall: UInt32, lit: Float, seed: Int32, size: Int = 512) -> (albedo: PixelImage, emissive: PixelImage) {
        let wallColor = rgb(wall)
        @Sendable func window(_ x: Int, _ y: Int) -> (inside: Bool, col: Int32, row: Int32) {
            let cell = size / 8
            let lx = x % cell
            let ly = y % cell
            let inside = lx > cell / 5 && lx < cell * 4 / 5 && ly > cell / 4 && ly < cell * 4 / 5
            return (inside, Int32(x / cell), Int32(y / cell))
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let w = window(x, y)
            return w.inside ? SIMD4(0.05, 0.06, 0.08, 1) : SIMD4(wallColor, 1)
        }
        let emissive = PixelImage.render(size, size) { x, y in
            let w = window(x, y)
            guard w.inside else { return SIMD4(0, 0, 0, 1) }
            let h = T.hash(w.col, w.row, seed)
            guard h < lit else { return SIMD4(0, 0, 0, 1) }
            let warm = T.hash(w.col, w.row, seed + 1) < 0.7
            let c: SIMD3<Float> = warm ? SIMD3(1, 0.78, 0.45) : SIMD3(0.75, 0.88, 1)
            return SIMD4(c * (0.6 + T.hash(w.col, w.row, seed + 2) * 0.4), 1)
        }
        return (albedo, emissive)
    }

    /// An image's alpha as grey (white = solid): an opacity mask.
    static func alphaMask(_ image: PixelImage) -> PixelImage {
        PixelImage.render(image.width, image.height) { x, y in
            let a = Float(image.data[(y * image.width + x) * 4 + 3]) / 255
            return SIMD4(a, a, a, 1)
        }
    }

    /// A catch fence: steel wire diamonds (alpha cut out between), a post every repeat.
    static func chainFence(size: Int = 256) -> PixelImage {
        PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let a = (s * 6 + t * 6).truncatingRemainder(dividingBy: 1)
            let b = (s * 6 - t * 6 + 12).truncatingRemainder(dividingBy: 1)
            let wire = a < 0.07 || b < 0.07
            let post = s < 0.025 || t > 0.97
            if post { return SIMD4(0.25, 0.26, 0.28, 1) }
            return wire ? SIMD4(0.42, 0.44, 0.46, 1) : SIMD4(0, 0, 0, 0)
        }
    }

    // MARK: Baku

    /// Baku's old town stone (the Maiden Tower, the Icherisheher walls): honey limestone in ashlar
    /// courses, each block its own shade, weathered and pitted, deep mortar joints. One repeat: a
    /// bay by a floor (3.2 m), four courses of blocks.
    static func limestone(size: Int = 512) -> SurfaceMaps {
        let grain = T.heightField(size) { s, t in T.fbm(s, t, period: 32, octaves: 5, seed: 151) }
        let pits = T.heightField(size) { s, t in T.fbm(s, t, period: 64, octaves: 2, seed: 152) }
        @Sendable func block(_ s: Float, _ t: Float) -> (joint: Bool, col: Int, row: Int) {
            let row = Int(t * 4)
            let shift: Float = row % 2 == 0 ? 0 : 0.5
            let u = (s * 3 + shift).truncatingRemainder(dividingBy: 1)
            let v = (t * 4).truncatingRemainder(dividingBy: 1)
            return (u < 0.025 || v < 0.035, Int(s * 3 + shift), row)
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            let b = block(s, t)
            let i = y * size + x
            if b.joint { return SIMD4(SIMD3<Float>(0.52, 0.44, 0.33) * (0.9 + grain[i] * 0.1), 1) }
            let tone = T.hash(Int32(b.col), Int32(b.row), 13)
            let honey = SIMD3<Float>(0.80, 0.68, 0.48) * (0.86 + tone * 0.18 + (grain[i] - 0.5) * 0.2)
            let worn: Float = pits[i] < 0.32 ? 0.86 : 1
            return SIMD4(honey * worn, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in T.gray(0.82 + grain[y * size + x] * 0.14) }
        let height = T.heightField(size) { s, t in
            let b = block(s, t)
            if b.joint { return 0 }
            return 0.75 + T.fbm(s, t, period: 32, octaves: 3, seed: 153) * 0.25
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 5, height))
    }

    /// The Flame Towers' curtain wall: deep blue glass panes between slim steel mullions and
    /// transoms, each pane its own faint tint (one repeat: a bay by a floor).
    static func flameGlass(size: Int = 256) -> SurfaceMaps {
        @Sendable func frame(_ s: Float, _ t: Float) -> Bool { s < 0.03 || abs(s - 0.5) < 0.015 || t < 0.04 }
        let albedo = PixelImage.render(size, size) { x, y in
            let s = Float(x) / Float(size)
            let t = Float(y) / Float(size)
            if frame(s, t) { return SIMD4(0.62, 0.66, 0.7, 1) }
            let pane = T.hash(s < 0.5 ? 1 : 2, Int32(t * 2), 17) * 0.05
            return SIMD4(0.10 + pane, 0.20 + pane, 0.36 + pane, 1)
        }
        let roughness = PixelImage.render(size, size) { x, y in
            T.gray(frame(Float(x) / Float(size), Float(y) / Float(size)) ? 0.3 : 0.03)
        }
        let height = T.heightField(size) { s, t in frame(s, t) ? 1 : 0 }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, height))
    }

    /// An Azerbaijani carpet (the Carpet Museum's walls): a deep red field, navy borders with a cream
    /// line, a gül medallion in navy, cream and saffron, the wool's weave in the normal map. One
    /// repeat: 8 m by 8 m of the roll.
    static func carpet(size: Int = 256) -> SurfaceMaps {
        let weave = T.heightField(size) { s, t in
            0.5 + 0.25 * sin(s * Float(size) * .pi) * sin(t * Float(size) * .pi)
        }
        @Sendable func colour(_ s: Float, _ t: Float) -> SIMD3<Float> {
            let red = SIMD3<Float>(0.55, 0.08, 0.10)
            let navy = SIMD3<Float>(0.09, 0.13, 0.30)
            let cream = SIMD3<Float>(0.90, 0.85, 0.72)
            let saffron = SIMD3<Float>(0.86, 0.60, 0.18)
            if t < 0.14 || t > 0.86 { return abs(t - 0.07) < 0.012 || abs(t - 0.93) < 0.012 ? cream : navy }
            if abs(t - 0.16) < 0.01 || abs(t - 0.84) < 0.01 { return cream }
            // The gül: nested diamonds round the middle of each half-repeat.
            let (cu, cv) = ((s * 2).truncatingRemainder(dividingBy: 1) - 0.5, t - 0.5)
            let d = abs(cu) * 1.6 + abs(cv) * 1.6
            if d < 0.12 { return saffron }
            if d < 0.24 { return cream }
            if d < 0.42 { return navy }
            if d < 0.46 { return cream }
            return red
        }
        let albedo = PixelImage.render(size, size) { x, y in
            let c = colour(Float(x) / Float(size), Float(y) / Float(size))
            return SIMD4(c * (0.92 + weave[y * size + x] * 0.12), 1)
        }
        let roughness = PixelImage.render(size, size) { _, _ in T.gray(0.92) }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 1.5, weave))
    }

    /// A rolled carpet's end: its layers wound round, red, cream and navy.
    static func carpetEnd(size: Int = 256) -> SurfaceMaps {
        let albedo = PixelImage.render(size, size) { x, y in
            let dx = Float(x) / Float(size) - 0.5
            let dy = Float(y) / Float(size) - 0.5
            let r = (dx * dx + dy * dy).squareRoot() * 2
            let turn = (r * 9 + atan2(dy, dx) / .pi).truncatingRemainder(dividingBy: 2)
            let c: SIMD3<Float> = r > 0.98 ? SIMD3(0.09, 0.13, 0.30) : turn < 0.8 ? SIMD3(0.55, 0.08, 0.10)
                : turn < 1.1 ? SIMD3(0.90, 0.85, 0.72) : SIMD3(0.09, 0.13, 0.30)
            return SIMD4(c, 1)
        }
        let roughness = PixelImage.render(size, size) { _, _ in T.gray(0.9) }
        let height = T.heightField(size) { s, t in
            let r = ((s - 0.5) * (s - 0.5) + (t - 0.5) * (t - 0.5)).squareRoot() * 2
            return 0.5 + 0.5 * sin(r * 9 * .pi)
        }
        return SurfaceMaps(albedo: albedo, roughness: roughness, normal: T.normalMap(size, strength: 2, height))
    }
}
