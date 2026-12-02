import AltF1Core
import Foundation
import AppKit
import Metal
import RealityKit

/// A real circuit's surroundings as entities, and how its walls are drawn (01_docs/macos.md#scenery-x5).
struct CircuitSceneryResult {
    let entity: Entity
    let wallStyles: [WallStyle]
    /// The circuit's own look (a night race, …).
    let look: CircuitLook
    /// Whether the land replaces the plain ground plane.
    let hasGround: Bool
    /// The run-off's surface beside the road (the circuit's ground).
    let runoff: (any RealityKit.Material)?
    /// A painted run-off (`CircuitLook.runoffPaint`: Lusail's, Spa's), once across it; only by
    /// the kerbs within `runoffPaintAtKerbs` m along the lap, when given.
    let runoffPaint: (any RealityKit.Material)?
    let runoffPaintAtKerbs: Double?
    /// The paint only this far across from the road's edge (`CircuitLook.runoffPaintAcross`).
    let runoffPaintAcross: Double?
    /// The ground plane at 0 under an elevated track without land (`CircuitLook.flatLand`).
    let flatLand: Bool
    /// Kerbs in the circuit's own colours along their stretches (`CircuitLook.kerbs`).
    let kerbs: [TrackMesh.KerbPaint]
}

@MainActor
enum CircuitSceneryBuilder {
    /// The scenery of circuit `id` on `track`; nil for a circuit not done yet (it keeps the plain look).
    static func build(_ track: Track, circuitId: String) async throws -> CircuitSceneryResult? {
        guard let look = CircuitLook.of(circuitId) else { return nil }
        let (scenery, land) = try CircuitCatalog.scenery(circuitId)
        async let materials = SceneryMaterials.load(look)
        // Baku: its town cleared off the real pit lane in every mode (`BakuPit`).
        let pitLane = look.landmarks == .baku
            ? (track.routes.contains(where: \.pit) ? track : try buildTrack(CircuitCatalog.definition(circuitId), pitLane: true))
            : nil
        let result = await Task.detached { SceneryGeometry.build(track, scenery, land, look, pitLane: pitLane) }.value
        let m = try await materials
        let root = Entity()
        root.name = "scenery"
        for (part, builder) in result.parts.meshes {
            guard let material = m.material(part), let entity = try builder.entity(material, name: "\(part)") else { continue }
            if [.tunnelLights, .hills, .sea, .lake, .floodLamp, .flyerRim, .skyParkEdge, .skylineNear, .skylineFar, .ledScreen,
                .volcanoRock, .volcanoSnow, .ridge(0), .ridge(1), .ridge(2), .ridge(3), .outfield, .towerGlass, .towerTop,
                .craneSteel, .aviationLight, .workLight, .fountainJet, .fountainSpray].contains(part)
            {
                // Lights, far hills and landmarks cast no shadow; nor does the sea.
                entity.components.set(DynamicLightShadowComponent(castsShadow: false))
            }
            root.addChild(entity)
        }
        var runoffPaint: (any RealityKit.Material)?
        if let paint = look.runoffPaint { runoffPaint = try await SceneryMaterials.runoffPaint(paint) }
        return CircuitSceneryResult(
            entity: root, wallStyles: result.parts.wallStyles, look: look, hasGround: result.ground != nil,
            runoff: m.material(.groundLow),
            runoffPaint: runoffPaint,
            runoffPaintAtKerbs: look.runoffPaintAtKerbs,
            runoffPaintAcross: look.runoffPaintAcross,
            flatLand: look.flatLand,
            kerbs: try await kerbs(look))
    }

    /// `look`'s painted kerbs: a kerb material per stretch, its colours in blocks in turn.
    private static func kerbs(_ look: CircuitLook) async throws -> [TrackMesh.KerbPaint] {
        var paints: [TrackMesh.KerbPaint] = []
        for paint in look.kerbs {
            let colors = paint.colors
            let maps = await Task.detached { ProceduralTextures.kerbStripes(colors) }.value
            paints.append(
                TrackMesh.KerbPaint(
                    from: paint.from, to: paint.to, blocks: colors.count, material: try await RaceMaterials.pbr(maps)))
        }
        return paints
    }
}

/// The scenery's PBR materials.
@MainActor
struct SceneryMaterials {
    private var byPart: [SceneryParts.Part: any RealityKit.Material] = [:]

    func material(_ part: SceneryParts.Part) -> (any RealityKit.Material)? { byPart[part] }

    static func load(_ look: CircuitLook) async throws -> SceneryMaterials {
        typealias S = SceneryTextures
        let palette = look.facades ?? SceneryGeometry.facades
        async let facadeMaps = Task.detached { palette.map { S.facade(wall: $0.0, shutter: $0.1) } }.value
        async let glass = Task.detached { S.glass() }.value
        async let stone = Task.detached { S.belleEpoque() }.value
        async let chapel = Task.detached { S.facade(wall: 0xE9C88E, shutter: 0x8A5A3A) }.value
        async let paving = Task.detached { S.paving() }.value
        async let grass = Task.detached { ProceduralTextures.grass() }.value
        async let water = Task.detached { S.waterNormal() }.value
        async let pool = Task.detached { S.pool() }.value
        async let planks = Task.detached { S.planks() }.value
        async let concrete = Task.detached { S.concrete() }.value
        async let crowd = Task.detached { S.crowd() }.value
        async let garage = Task.detached { S.garage() }.value

        var m = SceneryMaterials()
        for (i, maps) in await facadeMaps.enumerated() { m.byPart[.facade(i)] = try await pbr(maps) }
        var glassMaterial = try await pbr(glass)
        glassMaterial.metallic = 0.6
        m.byPart[.glass] = glassMaterial
        m.byPart[.belleEpoque] = try await pbr(stone)
        m.byPart[.chapel] = try await pbr(chapel)
        let ground: PhysicallyBasedMaterial
        switch look.ground {
        case .grass: ground = try await pbr(grass)
        case .paving: ground = try await pbr(paving)
        case .sand: ground = try await pbr(await Task.detached { S.sand() }.value)
        }
        m.byPart[.groundLow] = ground
        m.byPart[.groundHigh] = try await pbr(grass)
        m.byPart[.roofTiles] = plain(0xB4593B, roughness: 0.75)
        m.byPart[.roofFlat] = plain(0xC9C4B8, roughness: 0.85)
        m.byPart[.copper] = plain(0x6F9A8A, roughness: 0.45, metallic: 0.5)

        // The sea: deep blue-green, glossy, its ripples in the normal map: it mirrors the sky.
        var sea = PhysicallyBasedMaterial()
        sea.baseColor = .init(tint: .init(red: 0.03, green: 0.16, blue: 0.24, alpha: 1))
        sea.roughness = 0.05
        sea.metallic = 0.0
        sea.clearcoat = 1.0
        sea.clearcoatRoughness = 0.02
        sea.normal = .init(texture: try await texture(water, .normal))
        sea.faceCulling = .none
        m.byPart[.sea] = sea
        var poolMaterial = PhysicallyBasedMaterial()
        poolMaterial.baseColor = .init(texture: try await texture(pool, .color))
        poolMaterial.roughness = 0.08
        poolMaterial.clearcoat = 1.0
        poolMaterial.faceCulling = .none
        m.byPart[.pool] = poolMaterial
        m.byPart[.piers] = try await pbr(planks)
        let concreteMaterial = try await pbr(concrete)
        for part in [SceneryParts.Part.standConcrete, .pitConcrete, .tunnelOutside] { m.byPart[part] = concreteMaterial }
        var tunnelInside = concreteMaterial
        tunnelInside.baseColor.tint = .init(white: 0.6, alpha: 1)
        m.byPart[.tunnelInside] = tunnelInside
        m.byPart[.pitLane] = plain(0x3A3A3E, roughness: 0.85)
        var crowdMaterial = PhysicallyBasedMaterial()
        crowdMaterial.baseColor = .init(texture: try await texture(crowd, .color))
        crowdMaterial.roughness = 0.9
        m.byPart[.standCrowd] = crowdMaterial
        m.byPart[.standRoof] = plain(0xE8E8E8, roughness: 0.5, metallic: 0.3)
        var garageMaterial = PhysicallyBasedMaterial()
        garageMaterial.baseColor = .init(texture: try await texture(garage, .color))
        garageMaterial.roughness = 0.6
        m.byPart[.pitGarage] = garageMaterial
        m.byPart[.hullWhite] = plain(0xF2F2EF, roughness: 0.25)
        m.byPart[.hullNavy] = plain(0x1F2C44, roughness: 0.25)
        m.byPart[.superstructure] = plain(0xF7F7F4, roughness: 0.3)
        var cabin = plain(0x1C2530, roughness: 0.05)
        cabin.metallic = 0.5
        m.byPart[.cabinGlass] = cabin
        m.byPart[.palmTrunk] = plain(0x8A6A4A, roughness: 0.9)
        m.byPart[.palmFronds] = plain(0x4F8A3A, roughness: 0.7)
        m.byPart[.treeTrunk] = plain(0x5A4030, roughness: 0.9)
        m.byPart[.treeCrown] = plain(look.trees == .pines ? 0x2F5230 : 0x3C6A2E, roughness: 0.85)
        var lights = PhysicallyBasedMaterial()
        lights.baseColor = .init(tint: .init(red: 1, green: 0.85, blue: 0.63, alpha: 1))
        lights.emissiveColor = .init(color: .init(red: 1, green: 0.85, blue: 0.63, alpha: 1))
        lights.emissiveIntensity = 3
        m.byPart[.tunnelLights] = lights
        m.byPart[.hills] = plain(0x7D8A6A, roughness: 0.95)
        if look.flatRoofs > 0 {
            // Weathered concrete slabs (São Paulo's houses), darker than a tower's flat roof.
            var slab = concreteMaterial
            slab.baseColor.tint = .init(white: 0.62, alpha: 1)
            m.byPart[.roofSlab] = slab
        }
        if let lake = look.lake {
            // A park's lake: the sea's gloss and ripples, its own green-brown water.
            var water = sea
            let c = SceneryTextures.rgb(lake)
            water.baseColor = .init(tint: .init(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1))
            water.roughness = 0.12
            m.byPart[.lake] = water
        }
        if look.skyline {
            // Far towers fade into the haze: pale blue-grey, flat lit, the farther the paler.
            for (part, hex) in [(SceneryParts.Part.skylineNear, UInt32(0x8E9AA6)), (.skylineFar, 0xAEB9C3)] {
                var haze = plain(hex, roughness: 1)
                haze.faceCulling = .none
                m.byPart[part] = haze
            }
        }
        if let tint = look.seaTint {
            // Its own sea's colour (Baku's Caspian: grey-green, shallow and silty).
            let c = SceneryTextures.rgb(tint)
            sea.baseColor = .init(tint: .init(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1))
            m.byPart[.sea] = sea
        }
        if look.landmarks == .baku { try await m.addBaku() }
        if look.landmarks == .mexico { try await m.addMexico() }
        if look.landmarks == .jeddah { try await m.addJeddah() }
        if look.landmarks == .silverstone { try await m.addSilverstone() }
        if look.landmarks == .miami { m.addMiami() }
        if look.trees == .real || look.trees == .datePalms || look.trees == .ardennes || look.trees == .miami {
            try await m.addRealTrees()
        }
        if look.trees == .ardennes { try await m.addSpruces() }
        if look.trees == .mexico { try await m.addMexicoTrees() }
        if look.trees == .english { try await m.addEnglishTrees() }
        if look.night { try await m.addNight(sand: look.ground == .sand) }
        return m
    }

    /// A painted run-off (paint on asphalt): Lusail's, Spa's, Silverstone's or Miami's.
    static func runoffPaint(_ paint: CircuitLook.RunoffPaint) async throws -> PhysicallyBasedMaterial {
        switch paint {
        case .lusail: try await pbr(await Task.detached { SceneryTextures.lusailRunoff() }.value)
        case .spa: try await pbr(await Task.detached { SceneryTextures.spaRunoff() }.value)
        case .silverstone: try await pbr(await Task.detached { SceneryTextures.silverstoneRunoff() }.value)
        case .miami: try await pbr(await Task.detached { SceneryTextures.miamiRunoff() }.value)
        }
    }

    /// A night race's materials: lit windows, dark roofs, floodlights, the landmarks' lights.
    /// `sand`: the desert's ground keeps its warm tone in the dark (Lusail's).
    private mutating func addNight(sand: Bool) async throws {
        typealias S = SceneryTextures
        let walls: [(UInt32, Float)] = [(0x2A2F3A, 0.45), (0x33302C, 0.4), (0x262B36, 0.55)]
        let facades = await Task.detached {
            walls.enumerated().map { S.nightFacade(wall: $0.element.0, lit: $0.element.1, seed: Int32(11 + $0.offset)) }
                + [S.nightFacade(wall: 0x1C2433, lit: 0.6, seed: 14)]
        }.value
        for (i, maps) in facades.enumerated() {
            var material = PhysicallyBasedMaterial()
            material.baseColor = .init(texture: try await Self.texture(maps.albedo, .color))
            material.emissiveColor = .init(texture: try await Self.texture(maps.emissive, .color))
            material.emissiveIntensity = 1.6
            material.roughness = 0.5
            material.faceCulling = .none
            byPart[i < 3 ? .nightWall(i) : .nightTower] = material
        }
        byPart[.roofNight] = Self.plain(0x2B2F38, roughness: 0.8)
        byPart[.floodPole] = Self.plain(0x59606B, roughness: 0.5, metallic: 0.6)
        byPart[.floodLamp] = Self.glow(0xFFF4D6, 4)
        byPart[.flyerRim] = Self.glow(0xBFE6FF, 3)
        byPart[.skyParkEdge] = Self.glow(0xD8F0FF, 2.5)
        byPart[.flyerSteel] = Self.plain(0xCFD6DC, roughness: 0.4, metallic: 0.7)
        byPart[.flyerCapsule] = Self.plain(0xE8EEF2, roughness: 0.2, metallic: 0.3)
        byPart[.skyParkDeck] = Self.plain(0x4A5560, roughness: 0.5, metallic: 0.4)
        byPart[.durian] = Self.plain(0x8D949B, roughness: 0.35, metallic: 0.8)
        // The ground away from the floodlights: darker (the web's night tint).
        if var grass = byPart[.groundLow] as? PhysicallyBasedMaterial {
            grass.baseColor.tint =
                sand ? .init(red: 0.5, green: 0.44, blue: 0.36, alpha: 1) : .init(red: 0.33, green: 0.37, blue: 0.42, alpha: 1)
            byPart[.groundLow] = grass
        }
        // The bay at night: darker water still mirroring the lights.
        if var sea = byPart[.sea] as? PhysicallyBasedMaterial {
            sea.baseColor.tint = .init(red: 0.02, green: 0.04, blue: 0.08, alpha: 1)
            byPart[.sea] = sea
        }
    }

    /// Baku's materials: the old town's limestone, the Flame Towers' blue glass (glossy, part
    /// mirror), the Carpet Museum's carpet and its wound ends.
    private mutating func addBaku() async throws {
        typealias S = SceneryTextures
        async let stone = Task.detached { S.limestone() }.value
        async let glass = Task.detached { S.flameGlass() }.value
        async let carpet = Task.detached { S.carpet() }.value
        async let ends = Task.detached { S.carpetEnd() }.value
        byPart[.limestone] = try await Self.pbr(stone)
        var flame = try await Self.pbr(glass)
        flame.metallic = 0.75
        flame.clearcoat = 0.6
        byPart[.flameGlass] = flame
        byPart[.carpet] = try await Self.pbr(carpet)
        byPart[.carpetEnd] = try await Self.pbr(ends)
        // The pit crews: each team's overalls and helmets (`Livery.team`), then a neutral kit.
        let kits = Teams.all.map { Livery.team($0.id) } + [Livery(0x30343C, 0xD8D8D8)]
        for (kit, livery) in kits.enumerated() {
            byPart[.crewSuit(kit)] = Self.plain(livery.body * 0.85, roughness: 0.8)
            var helmet = Self.plain(livery.accent, roughness: 0.25)
            helmet.clearcoat = 1.0
            byPart[.crewHelmet(kit)] = helmet
        }
        byPart[.pitBlack] = Self.plain(0x141416, roughness: 0.85)
        byPart[.pitSteel] = Self.plain(0x26282C, roughness: 0.45, metallic: 0.6)
        byPart[.pitLight] = Self.glow(0xFF2A1A, 3)
        byPart[.pitBand] = Self.plain(0xF2C200, roughness: 0.5)
    }

    /// Silverstone's Wing (`SilverstoneScenery.swift`): the glass floors (the towers' curtain wall),
    /// light grey cladding, the roof's dark metal on top and its white soffit under, red trusses
    /// and edge, the media tower's dark chequered panels.
    private mutating func addSilverstone() async throws {
        byPart[.wingGlass] = byPart[.glass]
        byPart[.wingCladding] = Self.plain(0xBFC3C8, roughness: 0.6)
        byPart[.wingRoof] = Self.plain(0x44484F, roughness: 0.35, metallic: 0.7)
        byPart[.wingSoffit] = Self.plain(0xECEDEE, roughness: 0.5, metallic: 0.2)
        byPart[.wingRed] = Self.plain(0xC8102E, roughness: 0.4, metallic: 0.3)
        byPart[.wingTower] = try await Self.pbr(await Task.detached { SceneryTextures.wingChequer() }.value)
    }

    /// Miami's Hard Rock Stadium (`MiamiScenery.swift`): its pale concrete wall, the Dolphins' aqua
    /// seats, the turf, the canopy's white membrane, white steel masts and dark cables.
    private mutating func addMiami() {
        byPart[.hardRockWall] = Self.plain(0xD6D9DC, roughness: 0.7)
        byPart[.hardRockSeats] = Self.plain(0x1F97A3, roughness: 0.6)
        byPart[.hardRockField] = Self.plain(0x3F8D3A, roughness: 0.9)
        var canopy = Self.plain(0xF5F6F7, roughness: 0.45)
        canopy.faceCulling = .none
        byPart[.hardRockCanopy] = canopy
        byPart[.hardRockMast] = Self.plain(0xF0F1F2, roughness: 0.35, metallic: 0.4)
        byPart[.hardRockCable] = Self.plain(0x5D6166, roughness: 0.4, metallic: 0.7)
        byPart[.roadLine] = Self.plain(0xEDEDE8, roughness: 0.6)
        // The royal palms' smooth pale grey trunks and green crownshafts (`Trees.addRoyalPalm`).
        byPart[.royalTrunk] = Self.plain(0xBDB8AE, roughness: 0.75)
        byPart[.crownshaft] = Self.plain(0x5E7F3A, roughness: 0.6)
        // The marina (`MiamiScenery.addMiamiMarina`): the sandy floor, the yacht club, the marquees.
        byPart[.marinaSand] = Self.plain(0xE2C892, roughness: 0.95)
        byPart[.clubWall] = Self.plain(0xF1F0EB, roughness: 0.6)
        byPart[.clubRoof] = Self.plain(0x2D5DA8, roughness: 0.45, metallic: 0.2)
        var dark = Self.plain(0x3A3D42, roughness: 0.8)
        dark.faceCulling = .none
        byPart[.tentDark] = dark
        var white = Self.plain(0xF4F4F1, roughness: 0.7)
        white.faceCulling = .none
        byPart[.tentWhite] = white
    }

    /// Jeddah's landmarks on the horizon (`JeddahScenery.swift`), lit by themselves at night: the
    /// tower's dark glass lit floor by floor, its floodlit concrete top and yellow cranes, red
    /// aviation lights and white work lights; the fountain's glowing jet and its translucent spray.
    private mutating func addJeddah() async throws {
        let glass = await Task.detached { SceneryTextures.nightFacade(wall: 0x3A4359, lit: 0.15, seed: 21) }.value
        var tower = PhysicallyBasedMaterial()
        tower.baseColor = .init(texture: try await Self.texture(glass.albedo, .color))
        tower.emissiveColor = .init(texture: try await Self.texture(glass.emissive, .color))
        tower.emissiveIntensity = 1.4
        tower.roughness = 0.3
        tower.metallic = 0.5
        tower.faceCulling = .none
        byPart[.towerGlass] = tower
        byPart[.towerTop] = Self.glow(0x9A9384, 0.9)
        byPart[.craneSteel] = Self.glow(0xD4A62A, 0.9)
        byPart[.aviationLight] = Self.glow(0xFF2A1F, 6)
        byPart[.workLight] = Self.glow(0xFFF4D6, 5)
        byPart[.fountainJet] = Self.glow(0xEAF4FF, 3)
        var spray = Self.glow(0xEAF4FF, 1.5)
        spray.blending = .transparent(opacity: 0.25)
        byPart[.fountainSpray] = spray
    }

    /// Mexico City's materials (`MexicoScenery.swift`): the stadiums' crowds (the Foro Sol's seats
    /// orange, the ballpark's red: the Diablos Rojos), boards, facades, steel, lights and screens,
    /// the ballpark's white roof, turf, the roofs' water tanks, the Palacio de los Deportes' copper,
    /// the volcanoes and the valley's hazy ridges.
    private mutating func addMexico() async throws {
        typealias S = SceneryTextures
        // Fans: Red Bull navy for Checo, Mexico's green, white and red, Ferrari red, black, orange.
        let fans: [UInt32] = [
            0x1E2A5A, 0x1E2A5A, 0x16161A, 0x16161A, 0x2A2A30, 0x00704A, 0xF2F2F0, 0xC8102E, 0xD40000, 0xF28C28, 0x2B6CB0,
            0xE8E2D0, 0xF2C200,
        ]
        async let foroSol = Task.detached { S.seatedCrowd(seat: 0xD9792B, shirts: fans) }.value
        async let ballpark = Task.detached { S.seatedCrowd(seat: 0xB3202A, shirts: fans + [0xB3202A, 0xB3202A]) }.value
        async let fascia = Task.detached { S.fascia() }.value
        async let facade = Task.detached { S.stadiumFacade() }.value
        async let turf = Task.detached { S.mownGrass() }.value
        async let screen = Task.detached { S.ledScreen() }.value
        async let paintGreen = Task.detached { S.paintedRunoff(blue: false) }.value
        async let paintBlue = Task.detached { S.paintedRunoff(blue: true) }.value
        async let band = Task.detached { S.greenFascia() }.value
        for (i, crowd) in [try await foroSol, try await ballpark].enumerated() {
            var material = PhysicallyBasedMaterial()
            material.baseColor = .init(texture: try await Self.texture(crowd, .color))
            material.roughness = 0.9
            material.faceCulling = .none
            byPart[.bowlCrowd(i)] = material
        }
        var boards = PhysicallyBasedMaterial()
        boards.baseColor = .init(texture: try await Self.texture(await fascia, .color))
        boards.roughness = 0.5
        boards.faceCulling = .none
        byPart[.fascia] = boards
        byPart[.stadiumFacade] = try await Self.pbr(facade)
        var greenBand = boards
        greenBand.baseColor = .init(texture: try await Self.texture(await band, .color))
        byPart[.fasciaGreen] = greenBand
        for (part, image) in [(SceneryParts.Part.paintGreen, try await paintGreen), (.paintBlue, try await paintBlue)] {
            var paint = PhysicallyBasedMaterial()
            paint.baseColor = .init(texture: try await Self.texture(image, .color))
            paint.roughness = 0.55
            paint.faceCulling = .none
            byPart[part] = paint
        }
        byPart[.roofSteel] = Self.plain(0xB8BCC0, roughness: 0.4, metallic: 0.6)
        byPart[.roofUnder] = Self.plain(0x7A4A2E, roughness: 0.7, metallic: 0.2)
        byPart[.parasol] = Self.plain(0xF5F5F2, roughness: 0.8)
        byPart[.outfield] = try await Self.pbr(turf)
        var led = PhysicallyBasedMaterial()
        let picture = try await Self.texture(await screen, .color)
        led.baseColor = .init(texture: picture)
        led.emissiveColor = .init(texture: picture)
        led.emissiveIntensity = 1.4
        led.roughness = 0.3
        led.faceCulling = .none
        byPart[.ledScreen] = led
        byPart[.ledFrame] = Self.plain(0x18191C, roughness: 0.6)
        byPart[.lightMast] = Self.plain(0x9AA0A6, roughness: 0.45, metallic: 0.7)
        byPart[.lightBank] = Self.plain(0xE9EDF0, roughness: 0.2, metallic: 0.2)
        var canopy = Self.plain(0xF4F5F2, roughness: 0.45, metallic: 0.15)
        canopy.clearcoat = 0.3
        byPart[.canopy] = canopy
        byPart[.podium] = Self.plain(0x1A1C22, roughness: 0.55)
        byPart[.podiumTop] = Self.plain(0xC8102E, roughness: 0.6)
        byPart[.waterTank] = Self.plain(0x1A1B1D, roughness: 0.5)
        byPart[.copper] = Self.plain(0x7E5A44, roughness: 0.55, metallic: 0.6)
        // The far mountains: hazy blue-grey, the snow a pale blue-white in the haze.
        // Lit flat and a little from within, so that the haze evens their light like the sky's.
        func haze(_ hex: UInt32, _ glow: Float) -> PhysicallyBasedMaterial {
            var material = Self.plain(hex, roughness: 1)
            let c = SceneryTextures.rgb(hex)
            material.emissiveColor = .init(color: .init(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1))
            material.emissiveIntensity = glow
            return material
        }
        byPart[.volcanoRock] = haze(0x8D9BAB, 0.35)
        byPart[.volcanoSnow] = haze(0xDCE5EF, 0.3)
        for (i, hex) in [UInt32(0x9DAABA), 0xA5B1C0, 0x98A5B5, 0xABB7C5].enumerated() {
            byPart[.ridge(i)] = haze(hex, 0.45)
        }
    }

    /// Mexico City's lifelike trees' materials: ash, eucalyptus, cypress and fan-palm leaves cut
    /// out of their cards, their crowns' cores, their barks.
    private mutating func addMexicoTrees() async throws {
        typealias T = TreeTextures
        async let ash = Task.detached { T.ashLeaves() }.value
        async let eucalyptus = Task.detached { T.eucalyptusLeaves() }.value
        async let cypress = Task.detached { T.cypressLeaves() }.value
        async let fans = Task.detached { T.fanLeaves() }.value
        async let ashBark = Task.detached { T.bark(.ash) }.value
        async let eucalyptusBark = Task.detached { T.bark(.eucalyptus) }.value
        async let pineBark = Task.detached { T.bark(.pine) }.value
        async let palmBark = Task.detached { T.bark(.fanPalm) }.value
        byPart[.ashLeaves] = try await Self.foliage(ash)
        byPart[.eucalyptusLeaves] = try await Self.foliage(eucalyptus)
        byPart[.cypressLeaves] = try await Self.foliage(cypress)
        byPart[.fanLeaf] = try await Self.foliage(fans)
        byPart[.ashCore] = Self.plain(0x25401A, roughness: 0.9)
        byPart[.eucalyptusCore] = Self.plain(0x58684A, roughness: 0.9)
        byPart[.cypressCore] = Self.plain(0x1B3020, roughness: 0.9)
        byPart[.palmSkirt] = Self.plain(0x6B5538, roughness: 1)
        byPart[.barkAsh] = try await Self.pbr(ashBark)
        byPart[.barkEucalyptus] = try await Self.pbr(eucalyptusBark)
        byPart[.barkPine] = try await Self.pbr(pineBark)
        byPart[.barkFanPalm] = try await Self.pbr(palmBark)
    }

    /// Silverstone's English trees' materials: the plane trees' and the ashes' leaves, cores and
    /// barks (`Trees.addEnglishTree`).
    private mutating func addEnglishTrees() async throws {
        typealias T = TreeTextures
        async let leaves = Task.detached { T.leaves() }.value
        async let ash = Task.detached { T.ashLeaves() }.value
        async let plane = Task.detached { T.bark(.plane) }.value
        async let ashBark = Task.detached { T.bark(.ash) }.value
        byPart[.leaves] = try await Self.foliage(leaves)
        byPart[.ashLeaves] = try await Self.foliage(ash)
        byPart[.leafCore] = Self.plain(0x34501C, roughness: 0.9)
        byPart[.ashCore] = Self.plain(0x25401A, roughness: 0.9)
        byPart[.barkPlane] = try await Self.pbr(plane)
        byPart[.barkAsh] = try await Self.pbr(ashBark)
    }

    /// The lifelike trees' materials (`Trees.swift`): leaves, needles and fronds cut out of their
    /// cards, the crowns' cores a shade darker, three barks.
    private mutating func addRealTrees() async throws {
        typealias T = TreeTextures
        async let leaves = Task.detached { T.leaves() }.value
        async let needles = Task.detached { T.needles() }.value
        async let frond = Task.detached { T.palmFrond(dry: false) }.value
        async let dry = Task.detached { T.palmFrond(dry: true) }.value
        async let plane = Task.detached { T.bark(.plane) }.value
        async let pine = Task.detached { T.bark(.pine) }.value
        async let palm = Task.detached { T.bark(.palm) }.value
        byPart[.leaves] = try await Self.foliage(leaves)
        byPart[.needles] = try await Self.foliage(needles)
        byPart[.palmLeaf] = try await Self.foliage(frond)
        byPart[.palmDry] = try await Self.foliage(dry)
        byPart[.leafCore] = Self.plain(0x34501C, roughness: 0.9)
        byPart[.needleCore] = Self.plain(0x263F22, roughness: 0.9)
        byPart[.barkPlane] = try await Self.pbr(plane)
        byPart[.barkPine] = try await Self.pbr(pine)
        byPart[.palmBark] = try await Self.pbr(palm)
    }

    /// Spa's Norway spruces (`Trees.addSpruce`): darker needles than the Eldar pine's, the tiers'
    /// dark green, the pine's bark.
    private mutating func addSpruces() async throws {
        let needles = await Task.detached { TreeTextures.needles(
                tone: SIMD3(0.10, 0.22, 0.13), background: SIMD3(0.09, 0.19, 0.11), seed: 49) }.value
        byPart[.spruceNeedles] = try await Self.foliage(needles)
        byPart[.spruceCore] = Self.plain(0x1F3A24, roughness: 0.95)
    }

    /// A cut-out surface: its colour, every pixel off its mask discarded (sharp leaf edges, shadows
    /// through the gaps).
    private static func foliage(_ maps: TreeTextures.Foliage) async throws -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(texture: try await texture(maps.albedo, .color))
        material.roughness = 0.75
        material.blending = .transparent(opacity: .init(texture: try await texture(maps.mask, .raw)))
        material.opacityThreshold = 0.5
        material.faceCulling = .none
        return material
    }

    /// An emissive light (a lamp, a lit rim) of `hex`, `intensity` times bright.
    private static func glow(_ hex: UInt32, _ intensity: Float) -> PhysicallyBasedMaterial {
        let c = SceneryTextures.rgb(hex)
        let color = NSColor(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1)
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: color)
        material.emissiveColor = .init(color: color)
        material.emissiveIntensity = intensity
        material.faceCulling = .none
        return material
    }

    private static func plain(_ hex: UInt32, roughness: Float, metallic: Float = 0) -> PhysicallyBasedMaterial {
        plain(SceneryTextures.rgb(hex), roughness: roughness, metallic: metallic)
    }

    private static func plain(_ c: SIMD3<Float>, roughness: Float, metallic: Float = 0) -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: .init(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1))
        material.roughness = .init(floatLiteral: roughness)
        material.metallic = .init(floatLiteral: metallic)
        material.faceCulling = .none
        return material
    }

    private static func pbr(_ maps: SurfaceMaps) async throws -> PhysicallyBasedMaterial {
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(texture: try await texture(maps.albedo, .color))
        material.roughness = .init(texture: try await texture(maps.roughness, .raw))
        material.normal = .init(texture: try await texture(maps.normal, .normal))
        material.faceCulling = .none
        return material
    }

    private static func texture(_ image: PixelImage, _ semantic: TextureResource.Semantic) async throws -> MaterialParameters.Texture {
        let resource = try await TextureResource(image: image.cgImage, options: .init(semantic: semantic))
        let descriptor = MTLSamplerDescriptor()
        descriptor.sAddressMode = .repeat
        descriptor.tAddressMode = .repeat
        descriptor.minFilter = .linear
        descriptor.magFilter = .linear
        descriptor.mipFilter = .linear
        descriptor.maxAnisotropy = 16
        return MaterialParameters.Texture(resource, sampler: .init(descriptor))
    }
}
