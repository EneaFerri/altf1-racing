import Foundation
import simd

/// The bodywork's shapes, modelled in Blender after the Ferrari SF-26 (01_tools/carModel, which writes
/// `car.mesh`; 01_docs/macos.md#car): each part's right half, in the car's own coordinates (m).
@MainActor
enum CarModel {
    /// What of a piece stands on each of `sides` (−1 left, 1 right), by finish.
    static func parts(_ piece: String, sides: [Float] = [-1, 1]) -> CarBody.Parts {
        var parts: CarBody.Parts = [:]
        for (finish, half) in halves[piece] ?? [:] {
            for side in sides { parts[finish, default: .init()].append(side > 0 ? half : half.mirrored) }
        }
        return parts
    }

    private static let halves: [String: CarBody.Parts] = {
        guard let url = Bundle.main.url(forResource: "car", withExtension: "mesh"), let data = try? Data(contentsOf: url) else {
            fatalError("car.mesh is missing from the app")
        }
        return read(data)
    }()

    /// The file: "CAR1", how many parts; for each the lengths of its name, points and triangles, its name
    /// (`<piece>.<finish>`), its points (1/8000 m), their normals (1/32767) and its triangles' corners.
    private static func read(_ data: Data) -> [String: CarBody.Parts] {
        data.withUnsafeBytes { bytes in
            var at = 4
            func next<T: FixedWidthInteger>(_: T.Type) -> T {
                defer { at += MemoryLayout<T>.size }
                return T(littleEndian: bytes.loadUnaligned(fromByteOffset: at, as: T.self))
            }
            func point(_ unit: Float) -> SIMD3<Float> { SIMD3(Float(next(Int16.self)), Float(next(Int16.self)), Float(next(Int16.self))) / unit }
            var halves: [String: CarBody.Parts] = [:]
            for _ in 0..<next(UInt32.self) {
                let (letters, points, triangles) = (Int(next(UInt32.self)), Int(next(UInt32.self)), Int(next(UInt32.self)))
                let name = String(decoding: bytes[at..<(at + letters)], as: UTF8.self).split(separator: ".").map(String.init)
                at += letters
                var part = MeshBuilder()
                part.positions = (0..<points).map { _ in point(8000) }
                part.normals = (0..<points).map { _ in simd_normalize(point(32767)) }
                part.uvs = [SIMD2<Float>](repeating: .zero, count: points)
                part.indices = (0..<(3 * triangles)).map { _ in UInt32(next(UInt16.self)) }
                guard let finish = CarBody.Finish(rawValue: name[1]) else { fatalError("car.mesh: no finish \(name[1])") }
                halves[name[0], default: [:]][finish] = part
            }
            return halves
        }
    }
}

nonisolated private extension MeshBuilder {
    /// The same on the car's other side.
    var mirrored: MeshBuilder {
        var other = self
        other.positions = positions.map { $0 * SIMD3(-1, 1, 1) }
        other.normals = normals.map { $0 * SIMD3(-1, 1, 1) }
        for t in stride(from: 0, to: indices.count, by: 3) { other.indices.swapAt(t + 1, t + 2) }
        return other
    }
}
