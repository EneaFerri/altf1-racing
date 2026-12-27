import AppKit
import CoreGraphics
import Foundation
import RealityKit
import simd

/// What the car is finished in (01_docs/macos.md#car): lacquered paint with the livery's lines,
/// number and panel gaps, carbon fibre's weave, on a sponsored car the marks of `CarDecals`. The shaders
/// are in `Car.metal`; without them (no Metal library) plain materials stand in.
@MainActor
enum CarFinish {
    enum Painted: Float { case part = 0, body, helmet, rearWing, endplate }

    static func paint(_ colour: SIMD3<Float>, second: SIMD3<Float>, _ what: Painted = .part, number: Int = 0, sponsored: Bool = false) -> any RealityKit.Material {
        guard var material = custom("carPaint", dents: what == .body ? "carDents" : nil) else { return plain(colour, metallic: 0.35, roughness: 0.32) }
        let sheet = sponsored ? CarDecals.sheet : nil
        material.baseColor = .init(tint: color(colour), texture: sheet.map { .init($0) })
        let value = SIMD4(linear(second), what.rawValue + (sheet == nil ? 0 : 8))
        material.custom = .init(value: value, texture: what == .body ? numbered(number).map { .init($0) } : nil)
        return material
    }

    /// The body's paint, scraped and dented by `marks` (`CarWounds.marks`).
    static func scarred(_ paint: any RealityKit.Material, marks: Int) -> any RealityKit.Material {
        guard var material = paint as? CustomMaterial else { return paint }
        let value = material.custom.value
        material.custom.value.w = value.w.truncatingRemainder(dividingBy: 16) + Float(16 * marks)
        return material
    }

    /// Carbon fibre; `gloss`: how thick its lacquer.
    static func carbon(gloss: Float = 0.7, sponsored: Bool = false) -> any RealityKit.Material {
        guard var material = custom("carbonSurface") else { return plain(SIMD3(repeating: 0.2), metallic: 0.25, roughness: 0.38) }
        let sheet = sponsored ? CarDecals.sheet : nil
        material.baseColor = .init(tint: .white, texture: sheet.map { .init($0) })
        material.custom.value = SIMD4(gloss, sheet == nil ? 0 : 1, 0, 0)
        return material
    }

    static func custom(_ shader: String, dents: String? = nil, _ lighting: CustomMaterial.LightingModel = .clearcoat) -> CustomMaterial? {
        guard let library = LifelikeTextures.library else { return nil }
        let surface = CustomMaterial.SurfaceShader(named: shader, in: library)
        guard let dents else { return try? CustomMaterial(surfaceShader: surface, lightingModel: lighting) }
        return try? CustomMaterial(surfaceShader: surface, geometryModifier: .init(named: dents, in: library), lightingModel: lighting)
    }

    private static func plain(_ colour: SIMD3<Float>, metallic: Float, roughness: Float) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: color(colour))
        material.metallic = .init(floatLiteral: metallic)
        material.roughness = .init(floatLiteral: roughness)
        material.clearcoat = 1.0
        return material
    }

    static func color(_ c: SIMD3<Float>) -> NSColor {
        NSColor(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1)
    }

    private static func linear(_ c: SIMD3<Float>) -> SIMD3<Float> { SIMD3(powf(c.x, 2.2), powf(c.y, 2.2), powf(c.z, 2.2)) }

    // MARK: Numbers

    private static var numbers: [Int: TextureResource] = [:]

    /// A race number, white on black, filling its box but for a single digit (`carPaint` inks it).
    private static func numbered(_ number: Int) -> TextureResource? {
        if let made = numbers[number] { return made }
        let (width, height) = (384, 256)
        guard let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        context.setFillColor(CGColor(gray: 0, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        let size = CGSize(width: number > 9 ? 368 : 210, height: 240)
        CarMark.number(number).draw(context, at: CGPoint(x: width / 2, y: height / 2), size: size, ink: CGColor(gray: 1, alpha: 1))
        let texture = context.makeImage().flatMap { try? TextureResource(image: $0, options: .init(semantic: .raw)) }
        numbers[number] = texture
        return texture
    }
}
