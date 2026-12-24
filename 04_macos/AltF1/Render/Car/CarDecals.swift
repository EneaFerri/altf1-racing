import CoreGraphics
import RealityKit
import simd

/// Everything printed on the Ferrari (01_docs/macos.md#livery): the marks of `CarMark` where the real
/// 2026 car carries them, measured on its photos (m, in the car). One sheet holds them all, cut in
/// regions: each lays a stretch of the bodywork flat, seen straight on from where it is read. The
/// meshes' texture coordinates point into it (`wrap`), the same for every car; only a sponsored
/// livery's materials show it (`Car.metal`).
@MainActor
enum CarDecals {
    /// A stretch of the car laid flat: `u` runs along what is written on it, `v` up it.
    private struct Region {
        let finish: CarBody.Finish
        let u: SIMD3<Float>
        let v: SIMD3<Float>
        /// What it covers, along `u` and `v` (m).
        let frame: CGRect
        /// Pixels per metre.
        let density: CGFloat
        /// Whether it takes a triangle, by its middle and the way it faces.
        let takes: (SIMD3<Float>, SIMD3<Float>) -> Bool
        let draw: (CGContext) -> Void

        /// Whether `points` lie on it, or so little outside that nothing of its neighbours shows.
        func holds(_ points: [SIMD3<Float>]) -> Bool {
            let grown = frame.insetBy(dx: -CarDecals.gap * 0.8 / density, dy: -CarDecals.gap * 0.8 / density)
            return points.allSatisfy { grown.contains(CGPoint(x: CGFloat(simd_dot($0, u)), y: CGFloat(simd_dot($0, v)))) }
        }

        var size: CGSize { CGSize(width: (frame.width * density).rounded(.up), height: (frame.height * density).rounded(.up)) }
    }

    /// The sheet: linear blending needs its colours as painted, multiplied by their cover.
    static let sheet: TextureResource? = {
        let (width, height) = (Int(layout.size.width), Int(layout.size.height))
        guard let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        for (region, corner) in zip(regions, layout.corners) {
            context.saveGState()
            context.translateBy(x: corner.x, y: corner.y)
            context.scaleBy(x: region.density, y: region.density)
            context.translateBy(x: -region.frame.minX, y: -region.frame.minY)
            context.clip(to: region.frame)
            region.draw(context)
            context.restoreGState()
        }
        return context.makeImage().flatMap { try? TextureResource(image: $0, options: .init(semantic: .raw)) }
    }()

    /// Clear pixels round each region.
    private static let gap: CGFloat = 32

    /// Each region's lower left corner on the sheet (px), in rows of falling height, and the sheet's size.
    private static let layout: (corners: [CGPoint], size: CGSize) = {
        let width: CGFloat = 4096
        var corners = [CGPoint](repeating: .zero, count: regions.count)
        var (x, y, row) = (gap, gap, CGFloat(0))
        for i in regions.indices.sorted(by: { regions[$0].size.height > regions[$1].size.height }) {
            let size = regions[i].size
            if x + size.width + gap > width { (x, y, row) = (gap, y + row + gap, 0) }
            corners[i] = CGPoint(x: x, y: y)
            x += size.width + gap
            row = max(row, size.height)
        }
        return (corners, CGSize(width: width, height: y + row + gap))
    }()

    /// `mesh` (in the car's own coordinates) with its texture coordinates on the sheet: each triangle
    /// in the first region that takes it, the rest on a clear corner.
    static func wrap(_ mesh: MeshBuilder, _ finish: CarBody.Finish) -> MeshBuilder {
        let mine = regions.indices.filter { regions[$0].finish == finish }
        guard !mine.isEmpty else { return mesh }
        struct Corner: Hashable {
            var vertex: UInt32
            var region: Int
        }
        var wrapped = MeshBuilder()
        var known: [Corner: UInt32] = [:]
        wrapped.indices.reserveCapacity(mesh.indices.count)
        for t in stride(from: 0, to: mesh.indices.count, by: 3) {
            let corners = mesh.indices[t..<(t + 3)]
            let middle = corners.reduce(SIMD3<Float>.zero) { $0 + mesh.positions[Int($1)] } / 3
            let facing = simd_normalize(corners.reduce(SIMD3<Float>(0, 1e-9, 0)) { $0 + mesh.normals[Int($1)] })
            let points = corners.map { mesh.positions[Int($0)] }
            let region = mine.first { regions[$0].takes(middle, facing) && regions[$0].holds(points) } ?? -1
            for vertex in corners {
                let corner = Corner(vertex: vertex, region: region)
                if let index = known[corner] {
                    wrapped.indices.append(index)
                    continue
                }
                let index = UInt32(wrapped.positions.count)
                known[corner] = index
                wrapped.positions.append(mesh.positions[Int(vertex)])
                wrapped.normals.append(mesh.normals[Int(vertex)])
                wrapped.uvs.append(region < 0 ? .zero : place(mesh.positions[Int(vertex)], region))
                wrapped.indices.append(index)
            }
        }
        return wrapped
    }

    /// A point of the car on the sheet (0…1, from its top left corner).
    private static func place(_ p: SIMD3<Float>, _ i: Int) -> SIMD2<Float> {
        let region = regions[i]
        let x = layout.corners[i].x + (CGFloat(simd_dot(p, region.u)) - region.frame.minX) * region.density
        let y = layout.corners[i].y + (CGFloat(simd_dot(p, region.v)) - region.frame.minY) * region.density
        return SIMD2(Float(x / layout.size.width), Float(1 - y / layout.size.height))
    }

    // MARK: Where everything goes

    private static let regions: [Region] = {
        let (right, up, back) = (SIMD3<Float>(1, 0, 0), SIMD3<Float>(0, 1, 0), SIMD3<Float>(0, 0, 1))
        func size(_ w: CGFloat, _ h: CGFloat) -> CGSize { CGSize(width: w, height: h) }
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        func box(_ x: ClosedRange<CGFloat>, _ y: ClosedRange<CGFloat>) -> CGRect {
            CGRect(x: x.lowerBound, y: y.lowerBound, width: x.upperBound - x.lowerBound, height: y.upperBound - y.lowerBound)
        }
        var regions: [Region] = []

        // The nose from above, read from ahead of the car.
        regions.append(Region(finish: .body, u: -right, v: back, frame: box(-0.18...0.18, -2.88 ... -1.22), density: 1000, takes: { p, n in
            p.z < -1.2 && n.y > 0.55
        }, draw: { c in
            CarMark.ferrari.draw(c, at: at(0, -2.8), size: size(0.03, 0.04))
            CarMark.uniCreditBall.draw(c, at: at(0, -2.55), size: size(0.088, 0.088))
            CarMark.uniCreditWord.draw(c, at: at(0, -2.625), size: size(0.176, 0.05))
            CarMark.genesys.draw(c, at: at(0, -2.46), size: size(0.185, 0.03))
            CarMark.pirelli.draw(c, at: at(0, -2.38), size: size(0.2, 0.044))
            CarMark.whoop.draw(c, at: at(0, -2.295), size: size(0.2, 0.031))
            CarMark.bingX.draw(c, at: at(0, -2.205), size: size(0.19, 0.045))
            CarMark.ibm.draw(c, at: at(0, -2.095), size: size(0.16, 0.066))
            CarMark.shell.draw(c, at: at(0, -1.91), size: size(0.235, 0.2))
            CarMark.zyn.draw(c, at: at(0, -1.462), size: size(0.27, 0.09))
            CarMark.bitdefender.draw(c, at: at(0, -1.3), size: size(0.3, 0.045))
        }))
        // Ahead of the cockpit, read from inside it; the halo's pillar splits it.
        regions.append(Region(finish: .body, u: right, v: -back, frame: box(-0.2...0.2, 0.64...1.05), density: 1000, takes: { p, n in
            p.z < -0.62 && p.z > -1.05 && n.y > 0.55
        }, draw: { c in
            CarMark.peroniUpright.draw(c, at: at(0, 0.848), size: size(0.31, 0.05), ink: CarMark.black)
            CarMark.text("NASTRO  AZZURRO").draw(c, at: at(0, 0.802), size: size(0.32, 0.018), ink: CarMark.black)
            CarMark.zeroPercent.draw(c, at: at(0.005, 0.763), size: size(0.14, 0.036), ink: CarMark.black)
        }))
        // The small badge over the driver's head, seen from ahead.
        regions.append(Region(finish: .body, u: -right, v: up, frame: box(-0.05...0.05, 0.7...0.84), density: 1000, takes: { p, n in
            abs(p.x) < 0.06 && p.z > -0.1 && p.z < 0.14 && n.z < -0.3 && p.y < 0.84
        }, draw: { c in CarMark.hp.draw(c, at: at(0, 0.775), size: size(0.045, 0.045)) }))

        for side: Float in [-1, 1] {
            // Read from beside the car: its tail to the right on the left flank, to the left on the right one.
            let s = CGFloat(-side)
            let along = back * -side
            func span(_ from: CGFloat, _ to: CGFloat) -> ClosedRange<CGFloat> { s > 0 ? from...to : -to ... -from }
            /// A mark's middle, `z` along the car, `y` up the region.
            func spot(_ z: CGFloat, _ y: CGFloat) -> CGPoint { at(s * z, y) }
            func tricolour(_ c: CGContext, _ from: CGFloat, _ to: CGFloat, _ low: CGFloat, _ high: CGFloat, white: Bool) {
                let third = (to - from) / 3
                for (k, colour) in [CGColor(srgbRed: 0, green: 0.48, blue: 0.24, alpha: 1), CarMark.white, CarMark.red].enumerated() where k != 1 || white {
                    c.setFillColor(colour)
                    c.fill(box(span(from + third * CGFloat(k), from + third * CGFloat(k + 1)), low...high))
                }
            }

            // The rear haunch, sloping: laid flat at 45°.
            let slope = simd_normalize(SIMD3<Float>(-side, 1, 0))
            regions.append(Region(finish: .body, u: along, v: slope, frame: box(span(0.8, 1.45), 0...0.36), density: 900, takes: { p, n in
                p.x * side > 0.12 && p.z > 0.84 && p.z < 1.45 && p.y > 0.4 && p.y < 0.66 && n.y > 0.2
            }, draw: { c in
                CarMark.uniCredit.draw(c, at: spot(1.13, 0.14), size: size(0.47, 0.088), turn: s * 0.07)
            }))
            // The white deck beside the cockpit, read from outside; along the cockpit, from inside.
            regions.append(Region(finish: .body, u: along, v: right * -side, frame: box(span(-0.62, 0.6), -0.46 ... -0.2), density: 900, takes: { p, n in
                p.x * side > 0.2 && p.z > -0.62 && p.z < 0.6 && p.y > 0.55 && n.y > 0.6
            }, draw: { c in
                CarMark.zyn.draw(c, at: spot(0.0, -0.352), size: size(0.145, 0.048), ink: CarMark.black)
                CarMark.ibm.draw(c, at: spot(0.33, -0.318), size: size(0.17, 0.064), ink: CGColor(gray: 0.3, alpha: 1))
                CarMark.ambipar.draw(c, at: spot(-0.36, -0.345), size: size(0.17, 0.034), turn: .pi, ink: CarMark.black)
            }))
            // The flank.
            regions.append(Region(finish: .body, u: along, v: up, frame: box(span(-2.46, 1.0), 0.24...1.02), density: 880, takes: { p, n in
                p.x * side > 0.01 && n.x * side > 0.1 && p.z < 1
            }, draw: { c in
                CarMark.uniCredit.draw(c, at: spot(-2.22, 0.424), size: size(0.29, 0.054), turn: s * 0.24)
                CarMark.fia.draw(c, at: spot(-2.02, 0.35), size: size(0.085, 0.085))
                CarMark.richardMille.draw(c, at: spot(-1.24, 0.583), size: size(0.44, 0.04), turn: s * 0.03)
                CarMark.omr.draw(c, at: spot(-1.17, 0.46), size: size(0.18, 0.076))
                CarMark.ferrari.draw(c, at: spot(-0.87, 0.587), size: size(0.082, 0.108))
                // The cat leaps the way the car goes.
                c.saveGState()
                c.translateBy(x: s * -0.3, y: 0.52)
                c.scaleBy(x: -s, y: 1)
                CarMark.puma.draw(c, at: .zero, size: size(0.105, 0.1))
                c.restoreGState()
                CarMark.shell.draw(c, at: spot(0.05, 0.425), size: size(0.27, 0.248))
                CarMark.ceva.draw(c, at: spot(0.58, 0.37), size: size(0.31, 0.12))
                CarMark.hp.draw(c, at: spot(0.565, 0.84), size: size(0.262, 0.262))
                CarMark.zcg.draw(c, at: spot(0.168, 0.962), size: size(0.115, 0.034), ink: CarMark.black)
                CarMark.ringedE.draw(c, at: spot(0.325, 0.895), size: size(0.075, 0.075), ink: CarMark.red)
                CarMark.shell.draw(c, at: spot(0.32, 0.812), size: size(0.052, 0.048))
            }))

            // The mirrors' housings from the cockpit and from ahead, their arms.
            regions.append(Region(finish: .trim, u: right, v: -back, frame: box(side < 0 ? -0.72 ... -0.24 : 0.24...0.72, 0.5...0.72), density: 900, takes: { p, n in
                p.x * side > 0 && n.y > 0.6
            }, draw: { c in
                CarMark.zyn.draw(c, at: at(CGFloat(side) * 0.585, 0.603), size: size(0.13, 0.04), turn: s * 0.18)
                CarMark.bingX.draw(c, at: at(CGFloat(side) * 0.375, 0.652), size: size(0.11, 0.026), turn: CGFloat(-side) * 0.1)
            }))
            regions.append(Region(finish: .trim, u: -right, v: up, frame: box(side < 0 ? 0.46...0.71 : -0.71 ... -0.46, 0.7...0.81), density: 900, takes: { p, n in
                p.x * side > 0 && n.z < -0.4
            }, draw: { c in CarMark.zyn.draw(c, at: at(s * 0.6, 0.756), size: size(0.1, 0.032)) }))

            // The halo's arms from beside and from inside.
            regions.append(Region(finish: .halo, u: along, v: up, frame: box(span(-0.75, 0.15), 0.74...0.97), density: 1200, takes: { p, n in
                p.x * side > 0.1 && n.x * side > 0.55
            }, draw: { c in
                CarMark.dxc.draw(c, at: spot(-0.43, 0.893), size: size(0.21, 0.03), turn: s * -0.13)
                CarMark.text(side < 0 ? "SCUDERIA" : "FERRARI HP").draw(c, at: spot(-0.14, 0.842), size: size(0.1, 0.014), turn: s * -0.2)
            }))

            // The endplates of the rear wing, a strip of the flag along their top.
            regions.append(Region(finish: .wing, u: along, v: up, frame: box(span(1.95, 2.5), 0.6...0.98), density: 1000, takes: { p, n in
                p.x * side > 0.44 && n.x * side > 0.5 && p.y > 0.6
            }, draw: { c in
                tricolour(c, 1.99, 2.47, 0.935, 0.957, white: true)
                CarMark.shell.draw(c, at: spot(s > 0 ? 2.055 : 2.395, 0.872), size: size(0.064, 0.058))
                CarMark.vPower.draw(c, at: spot(s > 0 ? 2.265 : 2.185, 0.87), size: size(0.31, 0.052))
                CarMark.peroni.draw(c, at: spot(2.225, 0.79), size: size(0.27, 0.046))
                CarMark.text("NASTRO AZZURRO").draw(c, at: spot(2.225, 0.752), size: size(0.26, 0.015))
                CarMark.zeroPercent.draw(c, at: spot(2.225, 0.717), size: size(0.105, 0.03))
            }))
            // The front ones, and the foot outside them.
            regions.append(Region(finish: .endplate, u: along, v: up, frame: box(span(-2.72, -2.1), 0.1...0.4), density: 900, takes: { p, n in
                p.x * side > 0.6 && n.x * side > 0.6
            }, draw: { c in CarMark.uniCredit.draw(c, at: spot(-2.345, 0.262), size: size(0.29, 0.054)) }))
            regions.append(Region(finish: .endplate, u: along, v: right * -side, frame: box(span(-2.62, -2.1), -0.9 ... -0.64), density: 500, takes: { p, n in
                p.x * side > 0.68 && n.y > 0.5
            }, draw: { c in tricolour(c, -2.57, -2.15, -0.83, -0.806, white: false) }))
            // The long board behind the front wheel.
            regions.append(Region(finish: .carbon, u: along, v: up, frame: box(span(-0.9, -0.3), 0.06...0.22), density: 900, takes: { p, n in
                p.x * side > 0.6 && p.z > -0.92 && p.z < -0.15 && n.x * side > 0.5 && p.y < 0.2
            }, draw: { c in CarMark.ambipar.draw(c, at: spot(-0.67, 0.128), size: size(0.26, 0.05)) }))
            // The horns beside the airbox.
            regions.append(Region(finish: .carbon, u: along, v: up, frame: box(span(0.18, 0.4), 0.9...1), density: 700, takes: { p, n in
                p.x * side > 0.06 && p.y > 0.92 && p.y < 0.99 && p.z > 0.2 && p.z < 0.36 && n.x * side > 0.5
            }, draw: { c in tricolour(c, 0.248, 0.332, 0.946, 0.962, white: true) }))
        }

        // The suspension's upper arms, from ahead.
        regions.append(Region(finish: .carbon, u: -right, v: back, frame: box(-0.7...0.7, -1.88 ... -1.6), density: 800, takes: { p, n in
            p.z < -1.58 && p.z > -1.9 && abs(p.x) > 0.16 && p.y > 0.49 && p.y < 0.57 && n.y > 0.5
        }, draw: { c in
            for s: CGFloat in [-1, 1] {
                CarMark.espacio.draw(c, at: at(s * 0.26, -1.777), size: size(0.13, 0.026), turn: s * 0.266)
                CarMark.vantage.draw(c, at: at(s * 0.45, -1.725), size: size(0.17, 0.036), turn: s * 0.266)
            }
        }))
        // The halo from the cockpit: a white band on its brow between two marks; more along the hoop.
        func brow(_ degrees: CGFloat, _ out: CGFloat) -> CGPoint {
            at((0.335 + out) * sin(degrees * .pi / 180), 0.3 + (0.42 + out) * cos(degrees * .pi / 180))
        }
        regions.append(Region(finish: .halo, u: right, v: -back, frame: box(-0.4...0.4, 0.4...0.8), density: 1000, takes: { p, n in
            n.y > 0.45 && p.y - CarBody.hoop(p) > 0.0265
        }, draw: { c in
            c.setFillColor(CarMark.white)
            c.addLines(between: (0...20).map { brow(-26 + 2.6 * CGFloat($0), 0.07) } + (0...20).map { brow(28 - 2.8 * CGFloat($0), -0.0125) })
            c.fillPath()
            CarMark.hp.draw(c, at: brow(0, 0.024), size: size(0.07, 0.05))
            CarMark.shell.draw(c, at: brow(-42, 0.024), size: size(0.06, 0.05), turn: 0.5)
            CarMark.ibm.draw(c, at: brow(42, 0.024), size: size(0.09, 0.036), turn: -0.55)
        }))
        regions.append(Region(finish: .halo, u: right, v: -back, frame: box(-0.42...0.42, 0...0.8), density: 1000, takes: { p, n in
            n.y > 0.45 && p.y - CarBody.hoop(p) < 0.0265
        }, draw: { c in
            CarMark.richardMille.draw(c, at: brow(84, 0.002), size: size(0.17, 0.02), turn: -1.42)
            CarMark.bitdefender.draw(c, at: brow(-88, 0.002), size: size(0.15, 0.027), turn: 1.52)
            CarMark.bitdefender.draw(c, at: brow(115, 0.002), size: size(0.12, 0.024), turn: -1.95)
        }))
        regions.append(Region(finish: .halo, u: -right, v: up, frame: box(-0.07...0.07, 0.86...0.99), density: 1200, takes: { p, n in
            abs(p.x) < 0.07 && n.z < -0.3 && p.z < -0.76
        }, draw: { c in CarMark.hp.draw(c, at: at(0, 0.928), size: size(0.08, 0.052)) }))

        // The front wing from ahead: a mark on each of its elements.
        regions.append(Region(finish: .frontWing, u: -right, v: back, frame: box(-0.65...0.65, -2.9 ... -2.1), density: 760, takes: { _, n in n.y > 0.2 }, draw: { c in
            for s: CGFloat in [-1, 1] {
                CarMark.rayBan.draw(c, at: at(s * 0.37, -2.64), size: size(0.33, 0.125), turn: s * 0.17)
                CarMark.hp.draw(c, at: at(s * 0.27, -2.258), size: size(0.095, 0.088), turn: s * 0.16)
                // The scallop on the reader's left of the words on both halves.
                let middle = s > 0 ? 0.395 : -0.33
                CarMark.shell.draw(c, at: at(middle - 0.19, s > 0 ? -2.435 : -2.35), size: size(0.075, 0.068), turn: s * 0.2)
                CarMark.vPower.draw(c, at: at(middle + 0.02, s > 0 ? -2.392 : -2.39), size: size(0.29, 0.052), turn: s * 0.2)
            }
        }))
        // The rear wing: two badges on the top flap from ahead; from behind its underside is blue.
        regions.append(Region(finish: .wing, u: -right, v: back, frame: box(-0.55...0.55, 2.15...2.45), density: 760, takes: { p, n in
            abs(p.x) < 0.56 && n.y > 0.1
        }, draw: { c in
            for s: CGFloat in [-1, 1] { CarMark.hp.draw(c, at: at(s * 0.36, 2.352), size: size(0.108, 0.078)) }
        }))
        regions.append(Region(finish: .wing, u: right, v: up, frame: box(-0.57...0.57, 0.78...1.0), density: 900, takes: { p, n in
            abs(p.x) < 0.56 && n.y < -0.1
        }, draw: { c in
            c.setFillColor(CGColor(srgbRed: 0.03, green: 0.2, blue: 0.78, alpha: 1))
            c.fill(box(-0.57...0.57, 0.78...1.0))
            CarMark.ibm.draw(c, at: at(0, 0.902), size: size(0.24, 0.092))
        }))
        return regions
    }()

    /// A small plate of its own with a mark on black (the steering wheel's).
    static func label(_ mark: CarMark, width: Float, height: Float) -> ModelEntity? {
        let size = CGSize(width: 512, height: (512 * CGFloat(height / width)).rounded())
        guard let context = CGContext(
            data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        context.setFillColor(CGColor(gray: 0.06, alpha: 1))
        context.fill(CGRect(origin: .zero, size: size))
        mark.draw(context, at: CGPoint(x: size.width / 2, y: size.height / 2), size: CGSize(width: size.width * 0.9, height: size.height * 0.84))
        guard let texture = context.makeImage().flatMap({ try? TextureResource(image: $0, options: .init(semantic: .color)) }) else { return nil }
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(texture: .init(texture))
        material.roughness = 0.4
        return ModelEntity(mesh: .generatePlane(width: width, height: height, cornerRadius: height * 0.2), materials: [material])
    }
}
