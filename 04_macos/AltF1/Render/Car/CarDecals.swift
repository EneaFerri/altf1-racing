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
        regions.append(Region(finish: .body, u: -right, v: back, frame: box(-0.19...0.19, -2.88 ... -1.22), density: 1000, takes: { p, n in
            p.z < -1.2 && n.y > 0.55
        }, draw: { c in
            CarMark.ferrari.draw(c, at: at(0, -2.813), size: size(0.03, 0.04))
            CarMark.uniCreditBall.draw(c, at: at(0, -2.562), size: size(0.088, 0.088))
            CarMark.uniCreditWord.draw(c, at: at(0, -2.628), size: size(0.176, 0.05))
            CarMark.genesys.draw(c, at: at(0, -2.46), size: size(0.182, 0.03))
            CarMark.pirelli.draw(c, at: at(0, -2.375), size: size(0.2, 0.044))
            CarMark.whoop.draw(c, at: at(0, -2.287), size: size(0.193, 0.031))
            CarMark.bingX.draw(c, at: at(0, -2.198), size: size(0.186, 0.045))
            CarMark.ibm.draw(c, at: at(0, -2.093), size: size(0.156, 0.062))
            CarMark.shell.draw(c, at: at(0, -1.915), size: size(0.236, 0.208))
            CarMark.zyn.draw(c, at: at(0, -1.462), size: size(0.272, 0.092))
            CarMark.bitdefender.draw(c, at: at(0, -1.308), size: size(0.3, 0.047))
        }))
        // Ahead of the cockpit, read from inside it; the halo's pillar splits it.
        regions.append(Region(finish: .body, u: right, v: -back, frame: box(-0.2...0.2, 0.64...1.05), density: 1000, takes: { p, n in
            p.z < -0.7 && p.z > -1.05 && n.y > 0.55
        }, draw: { c in
            CarMark.peroniUpright.draw(c, at: at(0, 0.838), size: size(0.305, 0.05), ink: CarMark.black)
            CarMark.text("NASTRO  AZZURRO").draw(c, at: at(0, 0.79), size: size(0.28, 0.018), ink: CarMark.black)
            CarMark.zeroPercent.draw(c, at: at(0.003, 0.753), size: size(0.127, 0.034), ink: CarMark.black)
        }))
        // The small badge over the driver's head, seen from ahead.
        regions.append(Region(finish: .body, u: -right, v: up, frame: box(-0.05...0.05, 0.8...0.9), density: 1000, takes: { p, n in
            abs(p.x) < 0.06 && p.z > 0.02 && p.z < 0.14 && n.z < -0.3 && p.y < 0.9
        }, draw: { c in CarMark.hp.draw(c, at: at(0, 0.848), size: size(0.05, 0.05)) }))

        for side: Float in [-1, 1] {
            // Read from beside the car: its tail to the right on the left flank, to the left on the right one.
            let s = CGFloat(-side)
            let along = back * -side
            func span(_ from: CGFloat, _ to: CGFloat) -> ClosedRange<CGFloat> { s > 0 ? from...to : -to ... -from }
            /// A mark's middle, `z` along the car, `y` up the region.
            func spot(_ z: CGFloat, _ y: CGFloat) -> CGPoint { at(s * z, y) }
            func tricolour(_ c: CGContext, _ from: CGFloat, _ to: CGFloat, _ low: CGFloat, _ high: CGFloat) {
                let third = (to - from) / 3
                for (k, colour) in [CGColor(srgbRed: 0, green: 0.48, blue: 0.24, alpha: 1), CarMark.white, CarMark.red].enumerated() {
                    c.setFillColor(colour)
                    c.fill(box(span(from + third * CGFloat(k), from + third * CGFloat(k + 1)), low...high))
                }
            }

            // The rear haunch, sloping: laid flat at 45°.
            let slope = simd_normalize(SIMD3<Float>(-side, 1, 0))
            regions.append(Region(finish: .body, u: along, v: slope, frame: box(span(0.86, 1.55), 0.04...0.36), density: 900, takes: { p, n in
                p.x * side > 0.16 && p.z > 0.9 && p.z < 1.52 && p.y > 0.46 && p.y < 0.68 && n.y > 0.2
            }, draw: { c in
                CarMark.uniCredit.draw(c, at: spot(1.2, 0.198), size: size(0.49, 0.092), turn: s * 0.07)
            }))
            // The white deck beside the cockpit, read from inside it.
            regions.append(Region(finish: .body, u: along, v: right * -side, frame: box(span(-0.62, -0.22), -0.46 ... -0.18), density: 900, takes: { p, n in
                p.x * side > 0.19 && p.z > -0.6 && p.z < -0.24 && p.y > 0.63 && n.y > 0.6
            }, draw: { c in
                CarMark.ambipar.draw(c, at: spot(-0.42, -0.235), size: size(0.17, 0.034), turn: .pi, ink: CarMark.black)
            }))
            // The flank.
            regions.append(Region(finish: .body, u: along, v: up, frame: box(span(-2.46, 1.24), 0.2...1.05), density: 880, takes: { p, n in
                p.x * side > 0.01 && n.x * side > 0.1 && p.z < 1.22
            }, draw: { c in
                CarMark.uniCredit.draw(c, at: spot(-2.15, 0.437), size: size(0.3, 0.056), turn: s * 0.26)
                CarMark.richardMille.draw(c, at: spot(-1.137, 0.589), size: size(0.44, 0.04), turn: s * 0.01)
                CarMark.omr.draw(c, at: spot(-1.108, 0.483), size: size(0.172, 0.074))
                CarMark.ferrari.draw(c, at: spot(-0.803, 0.593), size: size(0.076, 0.098))
                // The cat leaps the way the car goes.
                c.saveGState()
                c.translateBy(x: s * -0.296, y: 0.577)
                c.scaleBy(x: -s, y: 1)
                CarMark.puma.draw(c, at: .zero, size: size(0.11, 0.085))
                c.restoreGState()
                CarMark.shell.draw(c, at: spot(0.032, 0.46), size: size(0.278, 0.232))
                CarMark.ceva.draw(c, at: spot(0.528, 0.374), size: size(0.35, 0.122))
                CarMark.fia.draw(c, at: spot(1.134, 0.296), size: size(0.095, 0.095))
                CarMark.zyn.draw(c, at: spot(0.009, 0.709), size: size(0.15, 0.05), ink: CarMark.black)
                CarMark.ibm.draw(c, at: spot(0.315, 0.706), size: size(0.2, 0.068), ink: CGColor(gray: 0.12, alpha: 1))
                CarMark.hp.draw(c, at: spot(0.693, 0.89), size: size(0.272, 0.272))
                CarMark.zcg.draw(c, at: spot(0.238, 0.993), size: size(0.128, 0.04), ink: CarMark.black)
                CarMark.ringedE.draw(c, at: spot(0.345, 0.897), size: size(0.09, 0.09), ink: CarMark.red)
                CarMark.shell.draw(c, at: spot(0.387, 0.814), size: size(0.054, 0.048))
            }))

            // The mirrors' housings from the cockpit and from ahead, their arms.
            regions.append(Region(finish: .trim, u: right, v: -back, frame: box(side < 0 ? -0.72 ... -0.24 : 0.24...0.72, 0.5...0.72), density: 900, takes: { p, n in
                p.x * side > 0 && n.y > 0.6
            }, draw: { c in
                CarMark.zyn.draw(c, at: at(CGFloat(side) * 0.585, 0.622), size: size(0.13, 0.036), turn: s * 0.42)
                CarMark.bingX.draw(c, at: at(CGFloat(side) * 0.315, 0.655), size: size(0.12, 0.03))
            }))
            regions.append(Region(finish: .trim, u: -right, v: up, frame: box(side < 0 ? 0.46...0.71 : -0.71 ... -0.46, 0.7...0.81), density: 900, takes: { p, n in
                p.x * side > 0 && n.z < -0.4
            }, draw: { c in CarMark.zyn.draw(c, at: at(s * 0.58, 0.745), size: size(0.1, 0.032)) }))

            // The halo's arms from beside and from inside.
            regions.append(Region(finish: .halo, u: along, v: up, frame: box(span(-0.75, 0.16), 0.74...0.94), density: 1200, takes: { p, n in
                p.x * side > 0.1 && n.x * side > 0.55
            }, draw: { c in
                CarMark.dxc.draw(c, at: spot(-0.373, 0.85), size: size(0.215, 0.031), turn: s * -0.21)
                CarMark.text(side < 0 ? "SCUDERIA" : "FERRARI HP").draw(c, at: spot(-0.05, 0.795), size: size(0.1, 0.014), turn: s * -0.21)
            }))

            // The endplates of the rear wing.
            regions.append(Region(finish: .wing, u: along, v: up, frame: box(span(1.95, 2.5), 0.6...0.98), density: 1000, takes: { p, n in
                p.x * side > 0.44 && n.x * side > 0.5 && p.y > 0.6
            }, draw: { c in
                CarMark.shell.draw(c, at: spot(s > 0 ? 2.073 : 2.392, 0.89), size: size(0.074, 0.067))
                CarMark.vPower.draw(c, at: spot(s > 0 ? 2.276 : 2.189, 0.888), size: size(0.311, 0.054))
                CarMark.peroni.draw(c, at: spot(2.286, 0.755), size: size(0.28, 0.049))
                CarMark.text("NASTRO AZZURRO").draw(c, at: spot(2.282, 0.71), size: size(0.28, 0.016))
                CarMark.zeroPercent.draw(c, at: spot(2.293, 0.672), size: size(0.114, 0.034))
            }))
            // The front ones.
            regions.append(Region(finish: .endplate, u: along, v: up, frame: box(span(-2.72, -2.1), 0.1...0.4), density: 900, takes: { p, n in
                p.x * side > 0.6 && n.x * side > 0.6
            }, draw: { c in CarMark.uniCredit.draw(c, at: spot(-2.378, 0.225), size: size(0.3, 0.056)) }))
            // The long board behind the front wheel.
            regions.append(Region(finish: .carbon, u: along, v: up, frame: box(span(-0.9, -0.28), 0.12...0.25), density: 900, takes: { p, n in
                p.x * side > 0.6 && p.z > -0.86 && p.z < -0.28 && n.x * side > 0.5 && p.y > 0.13 && p.y < 0.24
            }, draw: { c in CarMark.ambipar.draw(c, at: spot(-0.653, 0.187), size: size(0.265, 0.05)) }))
            // The horns beside the airbox.
            regions.append(Region(finish: .carbon, u: along, v: up, frame: box(span(0.3, 0.48), 0.93...1.06), density: 700, takes: { p, n in
                p.x * side > 0.15 && p.y > 0.94 && p.z > 0.31 && p.z < 0.47 && n.x * side > 0.5
            }, draw: { c in tricolour(c, 0.337, 0.437, 1.013, 1.031) }))
        }

        // The suspension's upper arm and its rod, from ahead.
        regions.append(Region(finish: .carbon, u: -right, v: back, frame: box(-0.7...0.7, -1.82 ... -1.54), density: 800, takes: { p, n in
            p.z < -1.55 && p.z > -1.81 && abs(p.x) > 0.16 && abs(p.x) < 0.6 && p.y > 0.42 && n.y > 0.3
        }, draw: { c in
            for s: CGFloat in [-1, 1] {
                CarMark.espacio.draw(c, at: at(s * 0.32, -1.609), size: size(0.2, 0.038), turn: s * -0.067)
                CarMark.vantage.draw(c, at: at(s * 0.4, -1.692), size: size(0.2, 0.042), turn: s * 0.2)
            }
        }))
        // The halo from the cockpit: a white band on its brow between two marks; more along its arms.
        /// `x` across the brow, `out` m ahead of its middle.
        func brow(_ x: CGFloat, _ out: CGFloat) -> CGPoint {
            let path: [CGPoint] = [at(0, 0.6), at(0.07, 0.587), at(0.14, 0.55), at(0.2, 0.488), at(0.243, 0.41)]
            let k = max(1, path.firstIndex { $0.x >= abs(x) } ?? path.count - 1)
            let z = path[k - 1].y + (path[k].y - path[k - 1].y) * (abs(x) - path[k - 1].x) / (path[k].x - path[k - 1].x)
            let far = hypot(x, z - 0.24)
            return at(x + x / far * out, z + (z - 0.24) / far * out)
        }
        regions.append(Region(finish: .halo, u: right, v: -back, frame: box(-0.3...0.3, 0.36...0.66), density: 1000, takes: { p, n in
            n.y > 0.45 && p.z < -0.38 && p.y > CarBody.hoop(p) + 0.004
        }, draw: { c in
            c.setFillColor(CarMark.white)
            c.addLines(between: (0...20).map { brow(-0.115 + 0.0115 * CGFloat($0), 0.04) } + (0...20).map { brow(0.115 - 0.0115 * CGFloat($0), -0.03) })
            c.fillPath()
            CarMark.hp.draw(c, at: brow(0, 0.004), size: size(0.062, 0.044))
            CarMark.shell.draw(c, at: brow(-0.165, 0.004), size: size(0.05, 0.042), turn: 0.6)
            CarMark.ibm.draw(c, at: brow(0.172, 0.004), size: size(0.08, 0.033), turn: -0.65)
        }))
        regions.append(Region(finish: .halo, u: right, v: -back, frame: box(-0.34...0.34, -0.16...0.66), density: 1000, takes: { p, n in
            n.y > 0.45 && p.y <= CarBody.hoop(p) + 0.004
        }, draw: { c in
            CarMark.richardMille.draw(c, at: at(0.27, 0.32), size: size(0.17, 0.018), turn: -1.27)
            CarMark.bitdefender.draw(c, at: at(0.29, 0.13), size: size(0.13, 0.023), turn: -1.55)
            CarMark.bitdefender.draw(c, at: at(-0.284, 0.24), size: size(0.15, 0.026), turn: 1.47)
        }))
        regions.append(Region(finish: .halo, u: -right, v: up, frame: box(-0.09...0.09, 0.84...0.93), density: 1200, takes: { p, n in
            abs(p.x) < 0.09 && n.z < -0.25 && p.z < -0.58 && p.y > 0.845
        }, draw: { c in CarMark.hp.draw(c, at: at(0, 0.888), size: size(0.075, 0.042)) }))

        // The front wing from ahead: a mark on each of its elements.
        regions.append(Region(finish: .frontWing, u: -right, v: back, frame: box(-0.65...0.65, -2.9 ... -2.1), density: 760, takes: { _, n in n.y > 0.2 }, draw: { c in
            for s: CGFloat in [-1, 1] {
                CarMark.rayBan.draw(c, at: at(s * 0.385, -2.66), size: size(0.33, 0.125), turn: s * 0.17)
                CarMark.hp.draw(c, at: at(s * 0.272, -2.311), size: size(0.098, 0.086), turn: s * 0.16)
                // The scallop on the reader's left of the words on both halves.
                CarMark.shell.draw(c, at: s > 0 ? at(0.159, -2.452) : at(-0.45, -2.36), size: size(0.078, 0.068), turn: s * 0.24)
                CarMark.vPower.draw(c, at: s > 0 ? at(0.348, -2.382) : at(-0.262, -2.4), size: size(0.27, 0.05), turn: s * 0.24)
            }
        }))
        // The rear wing: two badges on the top flap from ahead; from behind its underside is blue.
        regions.append(Region(finish: .wing, u: -right, v: back, frame: box(-0.55...0.55, 2.15...2.45), density: 760, takes: { p, n in
            abs(p.x) < 0.56 && p.y > 0.8 && n.y > 0.1
        }, draw: { c in
            for s: CGFloat in [-1, 1] { CarMark.hp.draw(c, at: at(s * 0.354, 2.343), size: size(0.143, 0.118)) }
        }))
        regions.append(Region(finish: .wing, u: right, v: up, frame: box(-0.57...0.57, 0.78...1.0), density: 900, takes: { p, n in
            abs(p.x) < 0.57 && p.z > 2.21 && n.y < -0.1
        }, draw: { c in
            c.setFillColor(CGColor(srgbRed: 0.03, green: 0.2, blue: 0.78, alpha: 1))
            c.fill(box(-0.57...0.57, 0.78...1.0))
            CarMark.ibm.draw(c, at: at(0, 0.91), size: size(0.283, 0.1))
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
