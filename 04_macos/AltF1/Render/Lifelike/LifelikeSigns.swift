import Foundation
import simd

/// The lettering on a circuit's boards.
nonisolated enum LifelikeSigns {
    /// The distance boards, one under the other: 200, 150, 100, 50, black on white.
    static func brakeBoards() -> PixelImage {
        let (width, height) = (320, 230)
        let inks = ["200", "150", "100", "50"].map { text in
            SceneryTextures.lettering(text, width: width, height: height, size: 190, x: text == "50" ? 68 : 22, y: 183)
        }
        return PixelImage.render(width, height * inks.count) { x, y in
            let ink = inks[y / height][(y % height) * width + x]
            let edge = min(min(x, width - 1 - x), min(y % height, height - 1 - y % height)) < 9
            return SIMD4(edge ? SIMD3(0.75, 0.05, 0.05) : SIMD3(repeating: 0.9 * (1 - ink) + 0.03 * ink), 1)
        }
    }

    /// Boards for the barriers, four under each other in the circuit's two colours: its name, the
    /// race, the game. Each eight times as long as it is tall.
    static func barrierBoards(_ name: String, _ colors: (SIMD3<Float>, SIMD3<Float>)) -> PixelImage {
        let (width, height) = (2048, 256)
        let texts = [name.uppercased(), "GRAND PRIX", name.uppercased(), "ALTF1 RACING"]
        let white = SIMD3<Float>(repeating: 0.88)
        let looks: [(SIMD3<Float>, SIMD3<Float>)] = [(colors.0, white), (SIMD3(0.05, 0.05, 0.06), white), (white, colors.1), (SIMD3(0.05, 0.05, 0.06), white)]
        // Twice along each board.
        let inks = texts.map { SceneryTextures.lettering($0, width: width / 2, height: height, size: min(165, 1600 / CGFloat($0.count)), x: 70, y: 186) }
        return PixelImage.render(width, height * texts.count) { x, y in
            let row = y / height
            let ink = inks[row][(y % height) * (width / 2) + x % (width / 2)]
            let (back, front) = looks[row]
            return SIMD4(back * (1 - ink) + front * ink, 1)
        }
    }
}
