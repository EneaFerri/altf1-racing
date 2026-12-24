import AltF1Audio
import CoreGraphics
import CoreText
import Foundation
import RealityKit
import simd

/// The steering wheel's live display (gear, speed, revs) and its shift lights, as the onboard camera
/// sees them: the gear and revs the engine is heard in (`AltF1Audio`).
@MainActor
final class WheelDisplay {
    let root = Entity()
    private let texture: TextureResource?
    private var lights: [ModelEntity] = []
    private var gear = 1
    private var shown = (gear: -1, speed: -1, lit: -1)
    private var wait = 0.0

    private static let size = (width: 256, height: 144)
    private static let count = 15

    init() {
        texture = Self.image(gear: 0, speed: 0, revs: 0).flatMap { try? TextureResource(image: $0, options: .init(semantic: .color, mipmapsMode: .none)) }
        var screen = PhysicallyBasedMaterial()
        screen.baseColor = .init(tint: .black)
        screen.roughness = 0.25
        if let texture {
            screen.emissiveColor = .init(texture: .init(texture))
            screen.emissiveIntensity = 1.6
        }
        let panel = ModelEntity(mesh: .generatePlane(width: 0.104, height: 0.0585, cornerRadius: 0.003), materials: [screen])
        panel.position = SIMD3(0, -0.004, 0.0205)
        root.addChild(panel)
        for i in 0..<Self.count {
            let light = ModelEntity(mesh: .generateSphere(radius: 0.0026), materials: [Self.light(i, lit: false)])
            light.position = SIMD3((Float(i) - Float(Self.count - 1) / 2) * 0.0072, 0.0385, 0.0195)
            root.addChild(light)
            lights.append(light)
        }
    }

    /// Green, red, then blue: change up.
    private static func light(_ i: Int, lit: Bool) -> PhysicallyBasedMaterial {
        let colour: SIMD3<Float> = i < 5 ? SIMD3(0.1, 1, 0.2) : i < 10 ? SIMD3(1, 0.08, 0.05) : SIMD3(0.2, 0.35, 1)
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: CarFinish.color(colour * (lit ? 1 : 0.12)))
        material.emissiveColor = .init(color: CarFinish.color(colour))
        material.emissiveIntensity = lit ? 5 : 0
        return material
    }

    /// The car at `speed` (m/s, forward).
    func update(speed: Double, seconds: Double) {
        let box = AudioParams.baseline.gearbox
        let pace = max(0, speed)
        gear = gearFor(pace, gear, box)
        let revs = engineRpm(pace, gear, 0, box) / box.maxRpm
        let lit = Int(max(0, min(1, (revs - 0.72) / 0.24)) * Double(Self.count))
        if lit != shown.lit {
            for (i, light) in lights.enumerated() where (i < lit) != (i < shown.lit) || shown.lit < 0 {
                light.model?.materials = [Self.light(i, lit: i < lit)]
            }
            shown.lit = lit
        }
        // The screen a dozen times a second: as fast as it can be read.
        wait -= seconds
        let kmh = Int((pace * 3.6).rounded())
        guard wait <= 0, gear != shown.gear || kmh != shown.speed, let texture else { return }
        wait = 0.08
        (shown.gear, shown.speed) = (gear, kmh)
        if let image = Self.image(gear: gear, speed: kmh, revs: revs) {
            try? texture.replace(withImage: image, options: .init(semantic: .color, mipmapsMode: .none))
        }
    }

    private static func image(gear: Int, speed: Int, revs: Double) -> CGImage? {
        let (w, h) = (CGFloat(size.width), CGFloat(size.height))
        guard let context = CGContext(
            data: nil, width: size.width, height: size.height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        context.setFillColor(CGColor(red: 0.01, green: 0.015, blue: 0.03, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: w, height: h))
        // The revs along the top, turning red.
        let part = CGFloat(max(0, min(1, (revs - 0.3) / 0.7)))
        context.setFillColor(part > 0.86 ? CGColor(red: 1, green: 0.15, blue: 0.1, alpha: 1) : CGColor(red: 0.1, green: 0.85, blue: 0.45, alpha: 1))
        context.fill(CGRect(x: 8, y: h - 20, width: (w - 16) * part, height: 12))
        context.setStrokeColor(CGColor(gray: 0.35, alpha: 1))
        context.stroke(CGRect(x: 8, y: h - 20, width: w - 16, height: 12))
        context.stroke(CGRect(x: 90, y: 8, width: 76, height: h - 36))
        func write(_ text: String, _ size: CGFloat, middle: CGFloat, y: CGFloat, _ colour: CGColor) {
            let line = CTLineCreateWithAttributedString(
                NSAttributedString(
                    string: text,
                    attributes: [
                        NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName("HelveticaNeue-CondensedBold" as CFString, size, nil),
                        NSAttributedString.Key(kCTForegroundColorAttributeName as String): colour,
                    ]))
            context.textPosition = CGPoint(x: middle - CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)) / 2, y: y)
            CTLineDraw(line, context)
        }
        write(speed == 0 ? "N" : "\(gear)", 104, middle: w / 2, y: 26, CGColor(red: 1, green: 0.85, blue: 0.1, alpha: 1))
        write("\(speed)", 40, middle: 45, y: 62, CGColor(gray: 0.95, alpha: 1))
        write("km/h", 18, middle: 45, y: 38, CGColor(gray: 0.6, alpha: 1))
        write("\(Int(revs * 125) * 100)", 32, middle: w - 45, y: 64, CGColor(red: 0.35, green: 0.8, blue: 1, alpha: 1))
        write("rpm", 18, middle: w - 45, y: 38, CGColor(gray: 0.6, alpha: 1))
        return context.makeImage()
    }
}
