import Foundation
import Testing

@testable import AltF1Core

@Suite struct CircuitCatalogTests {
    @Test func listsEveryCircuitInMenuOrder() throws {
        let names = try CircuitCatalog.entries().map(\.name)
        #expect(
            names == [
                "Monza", "Barcelona", "Monaco", "Mexico City", "Singapore", "Las Vegas",
                "São Paulo", "Baku", "Jeddah", "Lusail", "Spa-Francorchamps", "Silverstone", "Miami",
                "Melbourne", "Shanghai", "Suzuka", "Sakhir", "Sepang", "Montréal", "Spielberg", "Hungaroring",
                "Zandvoort", "Madrid", "Austin", "Yas Marina", "Piacenza", "Città Studi",
            ])
    }

    @Test func everyCircuitHasItsHeights() throws {
        #expect(try CircuitCatalog.entries().allSatisfy(\.elevated))
    }

    @Test func everyCircuitHasItsData() throws {
        for entry in try CircuitCatalog.entries() {
            let json = try JSONSerialization.jsonObject(with: CircuitCatalog.data(named: entry.id))
            let circuit = try #require(json as? [String: Any])
            #expect(circuit["id"] as? String == entry.id)
            #expect(circuit["definition"] != nil)
        }
    }
}
