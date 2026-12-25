import Foundation

/// Where a circuit's painted boards (`CircuitProps.Solid.sign`: Piacenza's shop signs) are on the
/// sheets they are drawn on, `columns` × `rows` a sheet, the same board once (the web's `signSpots`,
/// `textures/signs.ts`).
public struct SignSheets: Sendable {
    public static let columns = 4
    public static let rows = 42
    /// The board's edge left out (shares of a sheet's side).
    private static let margin = 2.0 / 2048

    /// What a board looks like; its size to the decimetre.
    public struct Board: Hashable, Sendable {
        public let text: String
        public let ink: String
        public let board: String
        public let serif: Bool
        public let width: Double
        public let height: Double

        init(_ text: String, _ size: SIMD2<Double>, _ ink: String, _ board: String, _ serif: Bool) {
            (self.text, self.ink, self.board, self.serif) = (text, ink, board, serif)
            (width, height) = ((size.x * 10).rounded() / 10, (size.y * 10).rounded() / 10)
        }
    }

    /// A board's place: its sheet, and the part of it to draw (v up).
    public struct Spot: Sendable, Equatable {
        public let sheet: Int
        public let u: ClosedRange<Double>
        public let v: ClosedRange<Double>
    }

    /// Every board, in the order of their places.
    public private(set) var boards: [Board] = []
    private var places: [Board: Int] = [:]

    public init(_ props: CircuitProps) {
        for solid in props.props.flatMap(\.solids) {
            guard let board = Self.board(solid), places[board] == nil else { continue }
            places[board] = boards.count
            boards.append(board)
        }
    }

    public var count: Int { (boards.count + Self.columns * Self.rows - 1) / (Self.columns * Self.rows) }

    /// The boards of sheet `sheet`, first row first.
    public func boards(on sheet: Int) -> ArraySlice<Board> {
        boards.dropFirst(sheet * Self.columns * Self.rows).prefix(Self.columns * Self.rows)
    }

    /// The place of `solid`'s board; nil: it is no sign.
    public func spot(_ solid: CircuitProps.Solid) -> Spot? {
        guard let board = Self.board(solid), let place = places[board] else { return nil }
        let cell = place % (Self.columns * Self.rows)
        let (column, row) = (Double(cell % Self.columns), Double(cell / Self.columns))
        let (across, down) = (Double(Self.columns), Double(Self.rows))
        return Spot(
            sheet: place / (Self.columns * Self.rows),
            u: (column / across + Self.margin)...((column + 1) / across - Self.margin),
            v: (1 - (row + 1) / down + Self.margin)...(1 - row / down - Self.margin))
    }

    private static func board(_ solid: CircuitProps.Solid) -> Board? {
        guard case let .sign(_, size, _, text, ink, board, serif) = solid else { return nil }
        return Board(text, size, ink, board, serif)
    }
}
