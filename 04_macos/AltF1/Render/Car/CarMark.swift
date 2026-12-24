import CoreGraphics
import CoreText
import Foundation

/// The marks painted on the Ferrari and its tyres (01_docs/macos.md#livery), drawn here line by line
/// after photos of the car: no image files. Each is drawn in its own box, `aspect` wide and 1 high, y up.
nonisolated enum CarMark {
    case hp, shell, ibm, uniCredit, uniCreditBall, uniCreditWord, pirelli, rayBan, ferrari, puma, omr, dxc, zcg, ringedE, ceva
    case bingX, zyn, whoop, genesys, bitdefender, richardMille, vPower, peroni, peroniUpright, zeroPercent, ambipar, vantage, espacio
    case fia, pZero, cinturato
    /// The race number, leaning forward.
    case number(Int)
    case text(String)

    static let white = CGColor(srgbRed: 0.96, green: 0.96, blue: 0.95, alpha: 1)
    static let black = CGColor(srgbRed: 0.05, green: 0.05, blue: 0.055, alpha: 1)
    static let red = CGColor(srgbRed: 0.86, green: 0.02, blue: 0.03, alpha: 1)
    private static let blue = CGColor(srgbRed: 0.05, green: 0.3, blue: 0.8, alpha: 1)
    private static let shellRed = CGColor(srgbRed: 0.87, green: 0.11, blue: 0.12, alpha: 1)
    private static let shellYellow = CGColor(srgbRed: 0.99, green: 0.79, blue: 0.05, alpha: 1)

    /// Draws it `size` big, its middle at `at`, turned by `turn` (rad, counter-clockwise), in `ink` where
    /// it has no colours of its own.
    func draw(_ c: CGContext, at: CGPoint, size: CGSize, turn: CGFloat = 0, ink: CGColor = CarMark.white) {
        c.saveGState()
        c.translateBy(x: at.x, y: at.y)
        c.rotate(by: turn)
        c.scaleBy(x: size.width / aspect, y: size.height)
        c.translateBy(x: -aspect / 2, y: -0.5)
        c.setFillColor(ink)
        c.setStrokeColor(ink)
        paint(c, ink)
        c.restoreGState()
    }

    /// Its width over its height, as drawn.
    var aspect: CGFloat {
        switch self {
        case .hp, .uniCreditBall, .fia, .ringedE, .puma: 1
        case .shell: 1.09
        case .ibm: 2.5
        case .uniCredit: 5.4
        case .uniCreditWord: 4.4
        case .pirelli: 4
        case .rayBan: 3.77
        case .ferrari: 0.76
        case .omr: 2.35
        case .dxc: 5
        case .ceva: 2.2
        case .number(let n): n > 9 ? 1.9 : 1
        default: 4
        }
    }

    private func paint(_ c: CGContext, _ ink: CGColor) {
        let box = CGRect(x: 0, y: 0, width: aspect, height: 1)
        switch self {
        case .hp: Self.hp(c)
        case .shell: Self.shell(c)
        case .ibm: Self.ibm(c)
        case .uniCredit:
            Self.ball(c, CGRect(x: 0, y: 0, width: 1, height: 1))
            Self.outlined(c, "UniCredit", CGRect(x: 1.08, y: 0.1, width: 4.26, height: 0.76))
        case .uniCreditBall: Self.ball(c, box)
        case .uniCreditWord: Self.outlined(c, "UniCredit", box.insetBy(dx: 0.08, dy: 0.08))
        case .pirelli: Self.pirelli(c)
        case .rayBan: Self.rayBan(c)
        case .ferrari: Self.shield(c)
        case .puma: Self.fill(c, Self.cat, box)
        case .omr: Self.omr(c)
        case .dxc: Self.dxc(c)
        case .zcg:
            Self.fill(c, "ZCG", "AvenirNext-DemiBold", box)
            c.fill(CGRect(x: 0.1, y: 0.44, width: 0.85, height: 0.1))
        case .ringedE:
            c.setLineWidth(0.07)
            c.strokeEllipse(in: box.insetBy(dx: 0.04, dy: 0.04))
            Self.fill(c, "E", "AvenirNext-DemiBold", CGRect(x: 0.36, y: 0.26, width: 0.29, height: 0.48))
        case .ceva: Self.ceva(c)
        case .bingX: Self.fill(c, "BingX", "ArialRoundedMTBold", box)
        case .zyn: Self.fill(c, "ZYN", "AvenirNext-Heavy", box)
        case .whoop: Self.fill(c, "WHOOP", "AvenirNext-Medium", box, gap: 0.12)
        case .genesys:
            for (x, y, r) in [(0.12, 0.82, 0.1), (0.12, 0.45, 0.12), (0.12, 0.1, 0.1), (0.34, 0.24, 0.1)] as [(CGFloat, CGFloat, CGFloat)] {
                c.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
            }
            Self.fill(c, "GENESYS", "AvenirNext-DemiBold", CGRect(x: 0.55, y: 0.05, width: 3.45, height: 0.9))
        case .bitdefender: Self.fill(c, "Bitdefender", "AvenirNext-DemiBold", box)
        case .richardMille: Self.fill(c, "RICHARD MILLE", "DINAlternate-Bold", box, gap: 0.1)
        case .vPower: Self.fill(c, "V-Power", "Futura-Bold", box)
        case .peroni: Self.fill(c, "PERONI", "Optima-ExtraBlack", box, lean: 0.24)
        case .peroniUpright: Self.fill(c, "PERONI", "Optima-ExtraBlack", box, gap: 0.04)
        case .zeroPercent:
            Self.fill(c, "0.0", "Futura-Bold", CGRect(x: 0, y: 0, width: 2.9, height: 1))
            Self.fill(c, "%", "Futura-Bold", CGRect(x: 3.1, y: 0.42, width: 0.9, height: 0.58))
        case .ambipar:
            Self.fill(c, "ambipar", "AvenirNext-DemiBold", CGRect(x: 0, y: 0, width: 3.6, height: 0.92))
            c.setLineWidth(0.05)
            c.strokeEllipse(in: CGRect(x: 3.68, y: 0.66, width: 0.3, height: 0.3))
        case .vantage:
            Self.fill(c, [CGPoint(x: 0, y: 0.92), CGPoint(x: 0.56, y: 0.92), CGPoint(x: 0.28, y: 0.1)])
            Self.fill(c, "vantage", "AvenirNext-DemiBold", CGRect(x: 0.74, y: 0, width: 3.26, height: 1))
        case .espacio: Self.fill(c, "ESPACIO", "Optima-Bold", box, gap: 0.05)
        case .fia:
            c.setLineWidth(0.05)
            c.strokeEllipse(in: box.insetBy(dx: 0.03, dy: 0.03))
            c.strokeEllipse(in: box.insetBy(dx: 0.24, dy: 0.03))
            for y in [0.24, 0.76] as [CGFloat] { c.fill(CGRect(x: 0.1, y: y - 0.02, width: 0.8, height: 0.04)) }
            Self.fill(c, "FIA", "AvenirNext-Heavy", CGRect(x: 0.1, y: 0.34, width: 0.8, height: 0.32))
        case .pZero: Self.fill(c, "P ZERO", "AvenirNext-HeavyItalic", box)
        case .cinturato: Self.fill(c, "Cinturato", "ArialRoundedMTBold", box, lean: 0.2)
        case .number(let n): Self.fill(c, "\(n)", "AvenirNext-Heavy", box, lean: 0.3)
        case .text(let words): Self.fill(c, words, "AvenirNext-DemiBold", box, gap: 0.08)
        }
    }

    // MARK: Letters

    /// `text`'s outlines filling `box`, leaning forward by `lean`, its letters `gap` of their height further apart.
    static func letters(_ text: String, _ font: String, _ box: CGRect, lean: CGFloat = 0, gap: CGFloat = 0) -> CGPath {
        let size: CGFloat = 100
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(
                string: text,
                attributes: [
                    NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName(font as CFString, size, nil),
                    NSAttributedString.Key(kCTKernAttributeName as String): gap * size,
                ]))
        let path = CGMutablePath()
        for run in CTLineGetGlyphRuns(line) as! [CTRun] {
            let count = CTRunGetGlyphCount(run)
            var glyphs = [CGGlyph](repeating: 0, count: count)
            var places = [CGPoint](repeating: .zero, count: count)
            CTRunGetGlyphs(run, CFRange(), &glyphs)
            CTRunGetPositions(run, CFRange(), &places)
            // The run's own font: another one stands in for a letter `font` lacks.
            let drawn = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName as String] as! CTFont
            for (glyph, place) in zip(glyphs, places) {
                var shift = CGAffineTransform(a: 1, b: 0, c: lean, d: 1, tx: place.x, ty: place.y)
                if let outline = CTFontCreatePathForGlyph(drawn, glyph, &shift) { path.addPath(outline) }
            }
        }
        let bounds = path.boundingBoxOfPath
        guard bounds.width > 0, bounds.height > 0 else { return path }
        var fit = CGAffineTransform(translationX: box.minX, y: box.minY)
            .scaledBy(x: box.width / bounds.width, y: box.height / bounds.height)
            .translatedBy(x: -bounds.minX, y: -bounds.minY)
        return path.copy(using: &fit) ?? path
    }

    private static func fill(_ c: CGContext, _ text: String, _ font: String, _ box: CGRect, lean: CGFloat = 0, gap: CGFloat = 0) {
        c.addPath(letters(text, font, box, lean: lean, gap: gap))
        c.fillPath()
    }

    private static func fill(_ c: CGContext, _ points: [CGPoint]) {
        c.addLines(between: points)
        c.fillPath()
    }

    /// Black letters with a white edge, as on red.
    private static func outlined(_ c: CGContext, _ text: String, _ box: CGRect) {
        let path = letters(text, "GillSans-Bold", box)
        c.addPath(path)
        c.setStrokeColor(white)
        c.setLineJoin(.round)
        c.setLineWidth(0.2)
        c.strokePath()
        c.addPath(path)
        c.setFillColor(black)
        c.fillPath()
    }

    // MARK: Shapes

    /// A smooth closed shape through `points` (0…100 each way), filling `box`.
    private static func fill(_ c: CGContext, _ points: [(CGFloat, CGFloat)], _ box: CGRect) {
        trace(c, points.map { CGPoint(x: box.minX + $0.0 / 100 * box.width, y: box.minY + $0.1 / 100 * box.height) }, closed: true)
        c.fillPath()
    }

    /// A smooth line through every one of `p`.
    private static func trace(_ c: CGContext, _ p: [CGPoint], closed: Bool) {
        let n = p.count
        func at(_ i: Int) -> CGPoint { closed ? p[(i + n) % n] : p[min(max(i, 0), n - 1)] }
        c.move(to: p[0])
        for i in 0..<(closed ? n : n - 1) {
            let (a, b, d, e) = (at(i - 1), at(i), at(i + 1), at(i + 2))
            c.addCurve(
                to: d, control1: CGPoint(x: b.x + (d.x - a.x) / 7, y: b.y + (d.y - a.y) / 7),
                control2: CGPoint(x: d.x - (e.x - b.x) / 7, y: d.y - (e.y - b.y) / 7))
        }
        if closed { c.closePath() }
    }

    /// The blue disc, its two letters' stems running out over its edge.
    private static func hp(_ c: CGContext) {
        let disc = CGRect(x: 0, y: 0, width: 1, height: 1)
        c.setFillColor(blue)
        c.fillEllipse(in: disc)
        c.addEllipse(in: disc)
        c.clip()
        c.concatenate(CGAffineTransform(a: 0.5, b: 0, c: 0.17, d: 0.5, tx: 0.5, ty: 0.5))
        c.setStrokeColor(white)
        c.setLineWidth(0.17)
        c.setLineCap(.butt)
        c.setLineJoin(.round)
        c.move(to: CGPoint(x: -0.52, y: -0.42))
        c.addLine(to: CGPoint(x: -0.52, y: 1.2))
        c.move(to: CGPoint(x: -0.52, y: 0.33))
        c.addLine(to: CGPoint(x: -0.26, y: 0.33))
        c.addQuadCurve(to: CGPoint(x: -0.1, y: 0.16), control: CGPoint(x: -0.1, y: 0.33))
        c.addLine(to: CGPoint(x: -0.1, y: -0.42))
        c.move(to: CGPoint(x: 0.2, y: -1.2))
        c.addLine(to: CGPoint(x: 0.2, y: 0.33))
        c.addLine(to: CGPoint(x: 0.46, y: 0.33))
        c.addQuadCurve(to: CGPoint(x: 0.62, y: 0.16), control: CGPoint(x: 0.62, y: 0.33))
        c.addLine(to: CGPoint(x: 0.62, y: -0.17))
        c.addQuadCurve(to: CGPoint(x: 0.46, y: -0.34), control: CGPoint(x: 0.62, y: -0.34))
        c.addLine(to: CGPoint(x: 0.2, y: -0.34))
        c.strokePath()
    }

    /// The scallop: white edge, red, yellow between red ribs that fan out from its foot.
    private static func shell(_ c: CGContext) {
        func outline(_ grown: CGFloat) -> CGPath {
            let path = CGMutablePath()
            let foot: [CGPoint] = [CGPoint(x: 0.36, y: 0.17), CGPoint(x: 0.21, y: 0.155), CGPoint(x: 0.185, y: 0.03)]
            var points: [CGPoint] = []
            for k in 0...96 {
                let a = (-1 + 2 * CGFloat(k) / 96) * 2.12
                let bump = 1 + 0.016 * abs(sin(a / 2.12 * 7.5 * .pi)) * (abs(a) < 1.8 ? 1 : 0)
                points.append(CGPoint(x: sin(a) * 0.485 * bump, y: 0.49 + cos(a) * 0.455 * bump))
            }
            points += foot + foot.reversed().map { CGPoint(x: -$0.x, y: $0.y) }
            path.addLines(between: points.map { CGPoint(x: 0.545 + $0.x * grown, y: 0.48 + ($0.y - 0.48) * grown) })
            path.closeSubpath()
            return path
        }
        c.addPath(outline(1.06))
        c.setFillColor(white)
        c.fillPath()
        c.addPath(outline(0.98))
        c.setFillColor(shellRed)
        c.fillPath()
        c.addPath(outline(0.83))
        c.setFillColor(shellYellow)
        c.fillPath()
        c.addPath(outline(0.84))
        c.clip()
        c.setStrokeColor(shellRed)
        for k in -3...3 {
            let a = CGFloat(k) * 0.36
            let root = CGPoint(x: 0.545 + CGFloat(k) * 0.034, y: 0.15)
            c.setLineWidth(0.034)
            c.move(to: root)
            c.addQuadCurve(
                to: CGPoint(x: 0.545 + sin(a) * 0.62, y: 0.3 + cos(a) * 0.62), control: CGPoint(x: root.x + sin(a) * 0.2, y: 0.42))
            c.strokePath()
        }
    }

    /// Eight stripes, as the real letters are built: each letter's runs in every one of them.
    private static func ibm(_ c: CGContext) {
        let rows: [[(CGFloat, CGFloat)]] = [
            [(0, 0.56), (0.62, 1.28), (1.46, 1.86), (2.1, 2.5)],
            [(0, 0.56), (0.62, 1.36), (1.46, 1.9), (2.06, 2.5)],
            [(0.16, 0.4), (0.78, 1), (1.18, 1.4), (1.62, 1.95), (2.01, 2.34)],
            [(0.16, 0.4), (0.78, 1.32), (1.62, 2.34)],
            [(0.16, 0.4), (0.78, 1.32), (1.62, 1.83), (1.88, 2.08), (2.13, 2.34)],
            [(0.16, 0.4), (0.78, 1), (1.18, 1.4), (1.62, 1.83), (1.91, 2.05), (2.13, 2.34)],
            [(0, 0.56), (0.62, 1.36), (1.46, 1.83), (1.94, 2.02), (2.13, 2.5)],
            [(0, 0.56), (0.62, 1.28), (1.46, 1.83), (1.965, 1.995), (2.13, 2.5)],
        ]
        for (i, runs) in rows.enumerated() {
            for (from, to) in runs { c.fill(CGRect(x: from, y: 1 - (CGFloat(i) + 0.82) / 7.82, width: to - from, height: 0.62 / 7.82)) }
        }
    }

    /// UniCredit's red ball with its slanted 1.
    private static func ball(_ c: CGContext, _ box: CGRect) {
        c.saveGState()
        c.translateBy(x: box.minX, y: box.minY)
        c.scaleBy(x: box.width, y: box.height)
        c.setFillColor(white)
        c.fillEllipse(in: CGRect(x: 0, y: 0, width: 1, height: 1))
        c.setFillColor(red)
        c.fillEllipse(in: CGRect(x: 0.08, y: 0.08, width: 0.84, height: 0.84))
        c.setFillColor(white)
        c.move(to: CGPoint(x: 0.3, y: 0.1))
        c.addLine(to: CGPoint(x: 0.42, y: 0.08))
        c.addLine(to: CGPoint(x: 0.8, y: 0.82))
        c.addQuadCurve(to: CGPoint(x: 0.24, y: 0.62), control: CGPoint(x: 0.52, y: 0.8))
        c.addQuadCurve(to: CGPoint(x: 0.56, y: 0.62), control: CGPoint(x: 0.42, y: 0.66))
        c.closePath()
        c.fillPath()
        c.restoreGState()
    }

    /// The P whose bowl runs out over all the other letters.
    private static func pirelli(_ c: CGContext) {
        c.move(to: CGPoint(x: 0.02, y: 1))
        c.addLine(to: CGPoint(x: 3.7, y: 1))
        c.addQuadCurve(to: CGPoint(x: 3.98, y: 0.79), control: CGPoint(x: 3.98, y: 1))
        c.addQuadCurve(to: CGPoint(x: 3.7, y: 0.58), control: CGPoint(x: 3.98, y: 0.58))
        c.addLine(to: CGPoint(x: 0.44, y: 0.58))
        c.addLine(to: CGPoint(x: 0.44, y: 0))
        c.addLine(to: CGPoint(x: 0.1, y: 0))
        c.addLine(to: CGPoint(x: 0.1, y: 0.82))
        c.addLine(to: CGPoint(x: 0.02, y: 0.82))
        c.closePath()
        c.addRect(CGRect(x: 0.44, y: 0.7, width: 3.12, height: 0.13))
        c.fillPath(using: .evenOdd)
        fill(c, "IRELLI", "AvenirNext-Heavy", CGRect(x: 0.56, y: 0, width: 3.38, height: 0.5))
    }

    private static func shield(_ c: CGContext) {
        func outline(_ inset: CGFloat) -> CGPath {
            let (l, r, t, b) = (inset, 0.76 - inset, 1 - inset, inset)
            let path = CGMutablePath()
            path.move(to: CGPoint(x: l, y: t))
            path.addQuadCurve(to: CGPoint(x: r, y: t), control: CGPoint(x: 0.38, y: t - 0.05))
            path.addCurve(to: CGPoint(x: 0.38, y: b), control1: CGPoint(x: r + 0.02, y: 0.5), control2: CGPoint(x: r - 0.06, y: 0.16))
            path.addCurve(to: CGPoint(x: l, y: t), control1: CGPoint(x: l + 0.06, y: 0.16), control2: CGPoint(x: l - 0.02, y: 0.5))
            return path
        }
        c.addPath(outline(0))
        c.setFillColor(black)
        c.fillPath()
        c.saveGState()
        c.addPath(outline(0.025))
        c.clip()
        c.setFillColor(CGColor(srgbRed: 1, green: 0.86, blue: 0.05, alpha: 1))
        c.fill(CGRect(x: 0, y: 0, width: 1, height: 1))
        for (y, colour) in [(0.95, CGColor(srgbRed: 0, green: 0.5, blue: 0.25, alpha: 1)), (0.905, white), (0.86, red)] as [(CGFloat, CGColor)] {
            c.setFillColor(colour)
            c.fill(CGRect(x: 0, y: y, width: 1, height: 0.045))
        }
        c.restoreGState()
        c.setFillColor(black)
        fill(c, horse, CGRect(x: 0.13, y: 0.14, width: 0.5, height: 0.68))
        fill(c, "S", "TimesNewRomanPS-BoldMT", CGRect(x: 0.14, y: 0.13, width: 0.08, height: 0.13))
        fill(c, "F", "TimesNewRomanPS-BoldMT", CGRect(x: 0.54, y: 0.13, width: 0.08, height: 0.13))
    }

    private static let horse: [(CGFloat, CGFloat)] = [
        (22, 80), (30, 88), (35, 97), (38, 90), (47, 87), (55, 77), (59, 68), (67, 60), (75, 54), (80, 53), (86, 63), (87, 74), (80, 86), (91, 83), (97, 69),
        (92, 55), (84, 47), (79, 42), (77, 34), (82, 26), (78, 15), (75, 4), (66, 3), (69, 11), (71, 20), (68, 28), (61, 34), (59, 28), (62, 20), (57, 9), (51, 0),
        (44, 4), (51, 13), (53, 22), (48, 32), (46, 41), (40, 45), (34, 38), (28, 29), (20, 25), (20, 32), (26, 38), (31, 47), (29, 51), (21, 51), (12, 45), (6, 49),
        (15, 57), (27, 59), (37, 62), (37, 68), (34, 74), (28, 73), (22, 75),
    ]

    private static let cat: [(CGFloat, CGFloat)] = [
        (5, 100), (10, 98), (15, 82), (17, 65), (22, 54), (33, 52), (45, 56), (63, 66), (75, 70), (88, 72), (95, 69), (98, 62), (100, 54), (95, 51), (86, 51), (88, 49),
        (95, 46), (98, 41), (95, 35), (91, 36), (90, 39), (78, 39), (73, 43), (69, 45), (58, 37), (43, 39), (33, 38), (27, 29), (20, 19), (14, 15), (12, 4), (8, 0),
        (4, 3), (4, 9), (7, 19), (12, 23), (14, 34), (18, 49), (15, 59), (10, 75), (5, 86), (0, 94), (1, 99),
    ]

    /// The brush's strokes, each as wide as given.
    private static func rayBan(_ c: CGContext) {
        let strokes: [(CGFloat, [(CGFloat, CGFloat)])] = [
            (0.088, [(0.04, 0.82), (0.25, 0.91), (0.59, 0.95), (0.94, 0.96), (1.24, 0.95), (1.45, 0.88), (1.42, 0.75), (1.28, 0.64), (1.04, 0.57), (0.83, 0.54)]),
            (0.088, [(0.93, 0.86), (0.80, 0.72), (0.65, 0.55), (0.40, 0.36), (0.15, 0.26)]), (0.083, [(0.20, 0.49), (0.38, 0.43), (0.56, 0.31), (0.74, 0.19)]),
            (0.06, [(1.02, 0.52), (0.86, 0.50), (0.74, 0.41), (0.71, 0.35), (0.82, 0.36), (0.96, 0.46), (1.03, 0.51), (1.01, 0.41), (1.09, 0.38), (1.18, 0.49), (1.21, 0.52), (1.20, 0.42), (1.29, 0.40), (1.48, 0.54)]),
            (0.06, [(1.49, 0.55), (1.35, 0.35), (1.09, 0.04)]), (0.097, [(1.79, 0.39), (1.98, 0.39)]),
            (0.088, [(2.67, 0.76), (2.49, 0.55), (2.27, 0.33), (2.00, 0.17), (2.48, 0.28), (2.69, 0.36), (2.70, 0.44), (2.59, 0.49), (2.71, 0.55), (2.97, 0.64), (3.19, 0.76), (3.20, 0.85), (2.95, 0.87), (2.70, 0.78), (2.50, 0.61)]),
            (0.06, [(3.03, 0.39), (2.86, 0.37), (2.72, 0.29), (2.71, 0.22), (2.82, 0.24), (2.97, 0.33), (3.06, 0.39), (3.02, 0.29), (3.10, 0.27), (3.23, 0.35), (3.18, 0.21)]),
            (0.06, [(3.18, 0.23), (3.31, 0.36), (3.44, 0.38), (3.37, 0.22)]), (0.06, [(3.37, 0.23), (3.51, 0.37), (3.66, 0.38), (3.62, 0.25), (3.73, 0.24)]),
        ]
        c.setLineCap(.round)
        c.setLineJoin(.round)
        for (width, points) in strokes {
            c.setLineWidth(width)
            trace(c, points.map { CGPoint(x: $0.0, y: $0.1) }, closed: false)
            c.strokePath()
        }
    }

    private static func omr(_ c: CGContext) {
        c.setLineWidth(0.15)
        c.strokeEllipse(in: CGRect(x: 0.08, y: 0.08, width: 0.84, height: 0.84))
        c.setLineWidth(0.1)
        c.addLines(between: [CGPoint(x: 0.31, y: 0.33), CGPoint(x: 0.69, y: 0.33), CGPoint(x: 0.5, y: 0.68)])
        c.closePath()
        c.strokePath()
        for x in [1.04, 1.26, 1.48] as [CGFloat] { c.fill(CGRect(x: x, y: 0, width: 0.14, height: 1)) }
        c.fill(CGRect(x: 1.04, y: 0.86, width: 0.5, height: 0.14))
        fill(c, "R", "ArialRoundedMTBold", CGRect(x: 1.7, y: 0, width: 0.65, height: 1))
    }

    private static func dxc(_ c: CGContext) {
        c.setLineWidth(0.17)
        c.move(to: CGPoint(x: 0, y: 0.91))
        c.addLine(to: CGPoint(x: 0.95, y: 0.91))
        c.addCurve(to: CGPoint(x: 0.95, y: 0.09), control1: CGPoint(x: 1.6, y: 0.91), control2: CGPoint(x: 1.6, y: 0.09))
        c.addLine(to: CGPoint(x: 0, y: 0.09))
        c.move(to: CGPoint(x: 1.75, y: 1))
        c.addLine(to: CGPoint(x: 3.05, y: 0))
        c.move(to: CGPoint(x: 1.75, y: 0))
        c.addLine(to: CGPoint(x: 3.05, y: 1))
        c.move(to: CGPoint(x: 5, y: 0.91))
        c.addLine(to: CGPoint(x: 3.95, y: 0.91))
        c.addCurve(to: CGPoint(x: 3.95, y: 0.09), control1: CGPoint(x: 3.3, y: 0.91), control2: CGPoint(x: 3.3, y: 0.09))
        c.addLine(to: CGPoint(x: 5, y: 0.09))
        c.strokePath()
    }

    private static func ceva(_ c: CGContext) {
        c.setLineWidth(0.15)
        c.setLineCap(.round)
        c.setLineJoin(.round)
        c.addLines(between: [CGPoint(x: 0.5, y: 0.92), CGPoint(x: 0.22, y: 0.92), CGPoint(x: 0.08, y: 0.78), CGPoint(x: 0.08, y: 0.46), CGPoint(x: 0.22, y: 0.32), CGPoint(x: 0.5, y: 0.32)])
        c.strokePath()
        c.addLines(between: [CGPoint(x: 0.7, y: 0.61), CGPoint(x: 1.14, y: 0.61), CGPoint(x: 1.14, y: 0.8), CGPoint(x: 1.02, y: 0.92), CGPoint(x: 0.82, y: 0.92), CGPoint(x: 0.69, y: 0.78), CGPoint(x: 0.69, y: 0.46), CGPoint(x: 0.82, y: 0.32), CGPoint(x: 1.12, y: 0.32)])
        c.strokePath()
        c.addLines(between: [CGPoint(x: 1.28, y: 0.92), CGPoint(x: 1.5, y: 0.34), CGPoint(x: 1.74, y: 0.92)])
        c.strokePath()
        fill(c, [CGPoint(x: 1.62, y: 0.25), CGPoint(x: 1.93, y: 1), CGPoint(x: 2.02, y: 1), CGPoint(x: 2.18, y: 0.25)])
        fill(c, "LOGISTICS", "AvenirNext-Medium", CGRect(x: 1.0, y: 0, width: 1.18, height: 0.14), gap: 0.2)
    }
}
