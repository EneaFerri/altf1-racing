import RealityKit
import simd

/// The car's wings (`CarBody`), at their place in the car: the front one in halves, each with its
/// endplate and the foot outside it, the rear one between its endplates on twin pylons.
extension CarBody {
    /// Half of the front wing: three elements rising to the endplate; the endplate a quarter circle
    /// ahead, stepped behind its crest, hollowed round the tyre; on it a vane, at its foot a plate
    /// arched over the air it turns, a small fence at the plate's tail.
    static func frontWing(_ side: Float) -> Parts {
        var (wing, carbon) = (MeshBuilder(), MeshBuilder())
        /// Its stations from the nose out, in the order the loft wants (x growing).
        func element(_ stations: [Aerofoil]) {
            let turned = stations.map { s in
                var s = s
                s.x *= side
                return s
            }
            wing.aerofoil(side < 0 ? turned.reversed() : turned)
        }
        element([
            Aerofoil(x: 0, y: 0.1, z: -2.895, chord: 0.4, angle: 0.03, thick: 0.075), Aerofoil(x: 0.16, y: 0.1, z: -2.87, chord: 0.39, angle: 0.035, thick: 0.075),
            Aerofoil(x: 0.4, y: 0.09, z: -2.785, chord: 0.36, angle: 0.06, thick: 0.075), Aerofoil(x: 0.64, y: 0.088, z: -2.68, chord: 0.33, angle: 0.08, thick: 0.075),
        ])
        element([
            Aerofoil(x: 0.112, y: 0.135, z: -2.51, chord: 0.14, angle: 0.16, thick: 0.085), Aerofoil(x: 0.32, y: 0.138, z: -2.47, chord: 0.19, angle: 0.3, thick: 0.085),
            Aerofoil(x: 0.64, y: 0.135, z: -2.375, chord: 0.17, angle: 0.36, thick: 0.085),
        ])
        element([
            Aerofoil(x: 0.112, y: 0.168, z: -2.39, chord: 0.09, angle: 0.24, thick: 0.085), Aerofoil(x: 0.32, y: 0.208, z: -2.315, chord: 0.16, angle: 0.5, thick: 0.085),
            Aerofoil(x: 0.64, y: 0.208, z: -2.24, chord: 0.14, angle: 0.56, thick: 0.085),
        ])
        // The brackets that hold the flaps and the shroud of what turns them.
        for x: Float in [0.205, 0.59] {
            carbon.plate([P(-2.5, 0.12), P(-2.46, 0.165), P(-2.28, 0.25), P(-2.25, 0.24), P(-2.36, 0.15)], x: side * x, thick: 0.005)
        }
        carbon.block(SIMD3(0.045, 0.04, 0.2), SIMD3(side * 0.14, 0.2, -2.42), round: 0.5)

        // The endplate, turned outwards to its tail.
        var plate = MeshBuilder()
        plate.sheet((0...22).map { i in
            let t = Float(i) / 22
            // Finer along the round front.
            let u = t < 0.55 ? 1 - cos(t / 0.55 * .pi / 2) : 1
            let past = max(0, (t - 0.55) / 0.45)
            let crest = 0.1 + 0.283 * (1 - (1 - u) * (1 - u)).squareRoot()
            let top = crest - 0.022 * min(1, past * 4)
            let ahead = -2.695 + 0.285 * u + 0.23 * past
            return (0...8).map { k in
                let v = Float(k) / 8
                let hollow = 0.035 * past * past * (1 - v) * (1 - v) - 0.02 * past * past * sin(v * .pi)
                let out = 0.642 + 0.04 * past * (1 - v * 0.6) + 0.012 * sin(v * .pi)
                return SIMD3(side * out, 0.062 + (top - 0.062) * v, ahead + hollow)
            }
        }, thick: 0.009)
        // Its vane, wider and lower to the tail.
        plate.sheet((0...8).map { i in
            let t = Float(i) / 8
            return (0...3).map { k in
                let v = Float(k) / 3
                return SIMD3(side * (0.65 + 0.03 * t + 0.115 * t * v), 0.288 - 0.095 * t - 0.012 * v * t, -2.57 + 0.27 * t)
            }
        }, thick: 0.007)
        // The foot: arched at its front, flat behind, its rim turned down.
        plate.sheet((0...14).map { i in
            let t = Float(i) / 14
            return (0...10).map { k in
                let v = Float(k) / 10
                let arch = 0.05 * sin(v * .pi) * pow(1 - t, 2) * min(1, t * 6 + 0.35)
                let x = 0.642 + 0.035 * t * (1 - v) + (0.235 + 0.015 * t) * v
                return SIMD3(side * x, 0.066 + 0.022 * t + arch - 0.014 * pow(v, 6), -2.6 + 0.09 * v * (1 - t) + 0.46 * t)
            }
        }, thick: 0.008)
        plate.plate([P(-2.24, 0.08), P(-2.22, 0.155), P(-2.14, 0.165), P(-2.13, 0.085)], x: side * 0.878, thick: 0.007)
        plate.plate([P(-2.38, 0.075), P(-2.36, 0.2), P(-2.3, 0.195), P(-2.28, 0.08)], x: side * 0.742, thick: 0.006)
        return [.frontWing: wing, .carbon: carbon, .endplate: plate]
    }

    /// One of the rear wing's elements, a spoon across the car: lower in the middle by `dip`.
    private static func spoon(y: Float, z: Float, chord: Float, angle: Float, dip: Float, thick: Float) -> MeshBuilder {
        let half: Float = 0.565
        var mesh = MeshBuilder()
        mesh.aerofoil([-half, -0.42, -0.2, 0, 0.2, 0.42, half].map { x in
            let c = cos(x / half * .pi / 2)
            return Aerofoil(x: x, y: y - dip * c, z: z - 0.02 * c, chord: chord + 0.02 * c, angle: angle, thick: thick)
        }, rows: 32)
        return mesh
    }

    /// The rear wing's top flap.
    static func rearFlap() -> Parts { [.wing: spoon(y: 0.898, z: 2.31, chord: 0.108, angle: 0.62, dip: 0.006, thick: 0.095)] }

    /// One of its endplates, upright above and swept in below, its light on the tail.
    static func rearPlate(_ side: Float) -> Parts {
        // Down from its top: upright, a fold, then swept in to the diffuser.
        let line: [(x: Float, y: Float, from: Float, to: Float)] = [
            (0.566, 0.967, 1.985, 2.47), (0.572, 0.955, 1.968, 2.48), (0.576, 0.88, 1.962, 2.48), (0.576, 0.8, 1.964, 2.475), (0.572, 0.745, 1.975, 2.46),
            (0.552, 0.695, 2.0, 2.435), (0.51, 0.62, 2.04, 2.4), (0.46, 0.54, 2.08, 2.362), (0.415, 0.465, 2.11, 2.332), (0.39, 0.41, 2.13, 2.315),
            (0.384, 0.37, 2.145, 2.305),
        ]
        let down = line.map { -$0.y }
        let (x, from, to) = (MonotoneCubic(xs: down, ys: line.map(\.x)), MonotoneCubic(xs: down, ys: line.map(\.from)), MonotoneCubic(xs: down, ys: line.map(\.to)))
        var (plate, lamp) = (MeshBuilder(), MeshBuilder())
        plate.sheet((0...48).map { row in
            let d = down[0] + (down[down.count - 1] - down[0]) * Float(row) / 48
            return (0...6).map { k in SIMD3(side * x(d), -d, from(d) + (to(d) - from(d)) * Float(k) / 6) }
        }, thick: 0.01)
        lamp.block(SIMD3(0.012, 0.1, 0.007), SIMD3(side * 0.576, 0.88, 2.483), round: 0.3)
        return [.wing: plate, .lamp: lamp]
    }

    /// The rear wing between its endplates: the main plane and the lower flap, the pylons from the tail,
    /// the flaps' actuator.
    static func rearWing() -> Parts {
        var m: Parts = [:]
        m[.carbon] = spoon(y: 0.812, z: 1.99, chord: 0.23, angle: 0.1, dip: 0.035, thick: 0.1)
        m[.wing] = spoon(y: 0.846, z: 2.195, chord: 0.14, angle: 0.44, dip: 0.022, thick: 0.095)
        for side: Float in [-1, 1] {
            // A pylon: up from the gearbox to under the main plane, thick at its foot.
            m[.carbon, default: .init()].plate(
                [P(1.7, 0.44), P(1.78, 0.6), P(1.9, 0.74), P(2.02, 0.8), P(2.17, 0.81), P(2.16, 0.775), P(2.05, 0.72), P(1.96, 0.6), P(1.92, 0.44)], x: side * 0.1, thick: 0.014)
            // The flaps' brackets.
            m[.carbon, default: .init()].plate([P(2.12, 0.815), P(2.16, 0.865), P(2.33, 0.945), P(2.37, 0.93), P(2.22, 0.835)], x: side * 0.3, thick: 0.007)
        }
        // The actuator that opens the flaps, in its pod ahead of them.
        m[.carbon, default: .init()].skin([
            Section(z: 1.985, outline: [P(0, 0.893), P(0.012, 0.893), P(0.018, 0.915), P(0.012, 0.936), P(0, 0.938)]),
            Section(z: 2.03, outline: [P(0, 0.87), P(0.021, 0.87), P(0.029, 0.915), P(0.021, 0.958), P(0, 0.963)]),
            Section(z: 2.15, outline: [P(0, 0.868), P(0.021, 0.868), P(0.029, 0.915), P(0.021, 0.962), P(0, 0.968)]),
            Section(z: 2.25, outline: [P(0, 0.895), P(0.01, 0.895), P(0.015, 0.917), P(0.01, 0.94), P(0, 0.943)]),
        ], mirrored: true)
        m[.carbon, default: .init()].plate([P(2.02, 0.77), P(2.03, 0.9), P(2.14, 0.9), P(2.17, 0.79)], x: 0, thick: 0.022)
        m[.metal, default: .init()].bar(SIMD3(0, 0.91, 2.19), SIMD3(0, 0.95, 2.35), 0.014, 0.014)
        return m
    }
}
