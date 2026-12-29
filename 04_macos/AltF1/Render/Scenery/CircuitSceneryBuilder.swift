import AltF1Core
import AppKit
import Foundation
import Metal
import RealityKit

/// A real circuit's surroundings as entities, and what its track is made of (01_docs/macos.md#scenery-x5).
struct CircuitSceneryResult {
    let entity: Entity
    /// The circuit's own look (a night race, …).
    let look: CircuitLook
    /// The track's materials; how each of its walls is drawn.
    let materials: RaceMaterials
    let wallStyles: [WallStyle]
    /// Whether the pit lane's edges are painted white with the track; else its lines are the props'.
    let laneLines: Bool
    /// The run-off's surface beside the road, and how it is painted.
    let runoff: CustomMaterial
    let paint: TrackMesh.RunoffPaint?
    let murals: [TrackMesh.Mural]
    /// The kerbs all round, in their colours.
    let kerbs: [TrackMesh.KerbPaint]
    /// The road cut finely across (`CircuitProps.fineRoad`).
    let fineRoad: Bool
    /// The grass blades by the road, on a circuit with lawns.
    let turf: Turf?
    let crowd: Crowd
}

@MainActor
enum CircuitSceneryBuilder {
    /// Indices from which a part is split in tiles.
    private nonisolated static let heavyPart = 60_000

    enum Failure: Error { case unknownCircuit }

    /// The scenery of circuit `id` on `track`.
    static func build(_ track: Track, circuitId: String) async throws -> CircuitSceneryResult {
        guard let look = CircuitLook.of(circuitId), case let (scenery, land?) = try CircuitCatalog.scenery(circuitId) else {
            throw Failure.unknownCircuit
        }
        let props = look.props ? try CircuitCatalog.props(circuitId) : nil
        let lifelike = try await LifelikeMaterials.load(track, look, props)
        async let materials = SceneryMaterials.load(look, props, lifelike)
        // Its town cleared off the real pit lane in every mode (`PitScenery`).
        let pitLane = track.routes.contains(where: \.pit) ? track : try buildTrack(CircuitCatalog.definition(circuitId), pitLane: true)
        let (result, tiles) = await Task.detached {
            let result = SceneryGeometry.build(track, scenery, land, look, pitLane: pitLane, props: props)
            // The heavy parts (the woods) in tiles: only those in view are drawn.
            let heavy = result.parts.meshes.filter { $0.value.indices.count > heavyPart && ![.groundLow, .groundHigh].contains($0.key) }
            return (result, heavy.mapValues { $0.tiles(side: 220) })
        }.value
        let m = try await materials
        let root = Entity()
        root.name = "scenery"
        for (part, builder) in result.parts.meshes {
            guard let material = m.material(part) else { continue }
            let entity: Entity
            if let tiled = tiles[part] {
                entity = Entity()
                entity.name = "\(part)"
                for tile in tiled { if let piece = try tile.entity(material, name: "tile") { entity.addChild(piece) } }
            } else {
                guard let whole = try builder.entity(material, name: "\(part)") else { continue }
                entity = whole
            }
            if [.tunnelLights, .hills, .sea, .lake, .floodLamp, .flyerRim, .skyParkEdge, .skylineNear, .skylineFar, .ledScreen,
                .volcanoRock, .volcanoSnow, .ridge(0), .ridge(1), .ridge(2), .ridge(3), .outfield, .paintGreen, .paintBlue, .pitLane, .towerGlass, .towerTop,
                .craneSteel, .aviationLight, .workLight, .fountainJet, .fountainSpray, .ledSphere, .goldSteel, .goldLight, .stratConcrete,
                .neon(0), .neon(1), .neon(2), .neon(3)].contains(part)
                || castsNoShadow(part, props) || [.groundLow, .groundHigh].contains(part)
            {
                // Lights, far hills and landmarks cast no shadow; nor do the sea and what lies flat.
                for piece in [entity] + entity.children { piece.components.set(DynamicLightShadowComponent(castsShadow: false)) }
            }
            root.addChild(entity)
        }
        let paint = try await paint(look, props, lifelike)
        var turf: Turf?
        if look.ground == .grass {
            turf = try await Turf(track, lifelike.blades())
        }
        let crowd = try await Crowd(result.parts.seats) { name in
            let finish = name.flatMap { props?.finishes[$0] }
            let seat = finish?.color ?? props?.crowd?.seat ?? "#3A4A66"
            return try await lifelike.fans(
                seat: PropsTextures.rgb(seat), shirts: (finish?.shirts ?? props?.crowd?.shirts ?? []).map(PropsTextures.rgb))
        }
        return CircuitSceneryResult(
            entity: root, look: look, materials: try await lifelike.track(laneFloor: props?.pitLane?.floor),
            wallStyles: result.parts.wallStyles, laneLines: props?.pitLane == nil,
            runoff: try lifelike.runoff(), paint: paint, murals: try await murals(props, lifelike), kerbs: try await kerbs(look, props, track.length, lifelike),
            fineRoad: props?.fineRoad ?? false, turf: turf, crowd: crowd)
    }

    /// The run-off's paint: the circuit's props', or its look's.
    private static func paint(_ look: CircuitLook, _ props: CircuitProps?, _ lifelike: LifelikeMaterials) async throws -> TrackMesh.RunoffPaint? {
        if let paint = props?.paint {
            let image = await Task.detached { PropsTextures.bands(paint, 2048).albedo }.value
            return TrackMesh.RunoffPaint(
                material: try await lifelike.bands(image), atKerbs: paint.atKerbs, across: paint.bands.last?.to ?? 1, toBarrier: false,
                repeat: Float(paint.repeat))
        }
        guard let paint = look.runoffPaint else { return nil }
        let image = await Task.detached {
            switch paint {
            case .lusail: SceneryTextures.lusailRunoff().albedo
            case .spa: SceneryTextures.spaRunoff().albedo
            case .miami: SceneryTextures.miamiRunoff().albedo
            }
        }.value
        return TrackMesh.RunoffPaint(
            material: try await lifelike.bands(image), atKerbs: look.runoffPaintAtKerbs, across: look.runoffPaintAcross,
            toBarrier: paint == .miami, repeat: 20)
    }

    /// The circuit's murals, each with its paint: many, of few colours, so small images.
    private static func murals(_ props: CircuitProps?, _ lifelike: LifelikeMaterials) async throws -> [TrackMesh.Mural] {
        var murals: [TrackMesh.Mural] = []
        for mural in props?.murals ?? [] {
            let image = await Task.detached { PropsTextures.bands(mural.paint, 512).albedo }.value
            murals.append(
                TrackMesh.Mural(
                    side: mural.side, from: mural.from, to: mural.to, material: try await lifelike.bands(image),
                    across: Float(mural.bands.last?.to ?? 1), repeat: Float(mural.repeat),
                    swept: mural.sweep.map { ($0, mural.bands.map(\.to)) }))
        }
        return murals
    }

    /// The kerbs: the circuit's own colours all round, or along their stretches; red and white elsewhere.
    private static func kerbs(
        _ look: CircuitLook, _ props: CircuitProps?, _ lap: Double, _ lifelike: LifelikeMaterials
    ) async throws -> [TrackMesh.KerbPaint] {
        let block = Float(props?.kerbBlock ?? 1.5)
        var stretches = props.map { [CircuitLook.KerbPaint(from: 0, to: .infinity, colors: $0.kerbs.map { PropsTextures.rgb($0) })] } ?? look.kerbs
        var from = 0.0
        for paint in stretches + [CircuitLook.KerbPaint(from: .infinity, to: .infinity, colors: [])] {
            if paint.from > from {
                stretches.append(CircuitLook.KerbPaint(from: from, to: paint.from, colors: [SIMD3(0.75, 0.05, 0.04), SIMD3(0.9, 0.9, 0.9)]))
            }
            from = paint.to
        }
        var kerbs: [TrackMesh.KerbPaint] = []
        for paint in stretches {
            kerbs.append(
                TrackMesh.KerbPaint(
                    side: nil, from: paint.from, to: paint.to, blocks: paint.colors.count, block: block,
                    material: try await lifelike.kerb(paint.colors)))
        }
        for stretch in props?.kerbStretches ?? [] {
            kerbs.append(
                TrackMesh.KerbPaint(
                    side: stretch.side, from: stretch.from * lap, to: stretch.to * lap, blocks: stretch.colors.count, block: block,
                    material: try await lifelike.kerb(stretch.colors.map { PropsTextures.rgb($0) })))
        }
        return kerbs
    }

    /// A lamp, a see-through veil or something on the horizon among the circuit's own props.
    private static func castsNoShadow(_ part: SceneryParts.Part, _ props: CircuitProps?) -> Bool {
        guard case let .prop(name, far) = part, let finish = props?.finishes[name] else { return false }
        return far || finish.glow != nil || finish.alpha != nil
    }
}

/// The scenery's PBR materials.
@MainActor
struct SceneryMaterials {
    private var byPart: [SceneryParts.Part: any RealityKit.Material] = [:]

    func material(_ part: SceneryParts.Part) -> (any RealityKit.Material)? { byPart[part] }

    static func load(_ look: CircuitLook, _ props: CircuitProps?, _ lifelike: LifelikeMaterials) async throws -> SceneryMaterials {
        typealias S = SceneryTextures
        let palette = look.facades ?? SceneryGeometry.facades
        async let facadeMaps = Task.detached { palette.map { S.facade(wall: $0.0, shutter: $0.1) } }.value
        async let glass = Task.detached { S.glass() }.value
        async let stone = Task.detached { S.belleEpoque() }.value
        async let chapel = Task.detached { S.facade(wall: 0xE9C88E, shutter: 0x8A5A3A) }.value
        async let pool = Task.detached { S.pool() }.value
        async let planks = Task.detached { S.planks() }.value
        async let concrete = Task.detached { S.concrete() }.value
        async let crowd = Task.detached {
            guard let own = props?.crowd else { return S.crowd() }
            return S.seatedCrowd(seat: PropsTextures.hex(own.seat), shirts: own.shirts.map(PropsTextures.hex))
        }.value
        async let garage = Task.detached { S.garage() }.value

        var m = SceneryMaterials()
        for (i, maps) in await facadeMaps.enumerated() { m.byPart[.facade(i)] = try await pbr(maps) }
        var glassMaterial = try await pbr(glass)
        glassMaterial.metallic = 0.6
        m.byPart[.glass] = glassMaterial
        m.byPart[.belleEpoque] = try await pbr(stone)
        m.byPart[.chapel] = try await pbr(chapel)
        m.byPart[.roofTiles] =
            look.tiledRoofs
            ? try await pbr(await Task.detached { PropsTextures.tiles(PropsTextures.rgb("#b4694a")) }.value) : plain(0xB4593B, roughness: 0.75)
        m.byPart[.roofFlat] = plain(0xC9C4B8, roughness: 0.85)
        m.byPart[.copper] = plain(0x6F9A8A, roughness: 0.45, metallic: 0.5)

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
        m.byPart[.standRoof] = plain(look.night ? 0x6E7074 : 0xC9CBCC, roughness: 0.5, metallic: 0.3)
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
        var lights = PhysicallyBasedMaterial()
        lights.baseColor = .init(tint: .init(red: 1, green: 0.85, blue: 0.63, alpha: 1))
        lights.emissiveColor = .init(color: .init(red: 1, green: 0.85, blue: 0.63, alpha: 1))
        lights.emissiveIntensity = 3
        m.byPart[.tunnelLights] = lights
        if look.flatRoofs > 0 {
            // Weathered concrete slabs (São Paulo's houses), darker than a tower's flat roof.
            var slab = concreteMaterial
            slab.baseColor.tint = .init(white: 0.62, alpha: 1)
            m.byPart[.roofSlab] = slab
        }
        if look.skyline {
            // Far towers fade into the haze: pale blue-grey, flat lit, the farther the paler.
            for (part, hex) in [(SceneryParts.Part.skylineNear, UInt32(0x8E9AA6)), (.skylineFar, 0xAEB9C3)] {
                var haze = plain(hex, roughness: 1)
                haze.faceCulling = .none
                m.byPart[part] = haze
            }
        }
        if look.landmarks == .baku { try await m.addBaku() }
        m.addPitCrews()
        if let building = look.pitBuilding { try await m.addPitBuilding(building, night: look.night) }
        if let props { try await m.addProps(props) }
        if look.landmarks == .mexico { try await m.addMexico() }
        if look.landmarks == .jeddah { try await m.addJeddah(lifelike) }
        if look.landmarks == .lasVegas { try m.addLasVegas(lifelike) }
        if look.landmarks == .silverstone { try await m.addSilverstone() }
        if look.landmarks == .miami { m.addMiami() }
        try await m.addTrees((look.trees + (look.planted ?? [])).map(\.kind))
        if look.night { try await m.addNight() }
        try await m.dress(look, lifelike, props)
        return m
    }

    /// The lifelike surfaces (`Surfaces.metal`): the ground, concrete, water, leaves.
    private mutating func dress(_ look: CircuitLook, _ lifelike: LifelikeMaterials, _ props: CircuitProps?) async throws {
        // The trackside's (`Trackside.swift`).
        var boards = PhysicallyBasedMaterial()
        boards.baseColor = .init(texture: try await Self.texture(await Task.detached { LifelikeSigns.brakeBoards() }.value, .color))
        boards.roughness = 0.55
        byPart[.brakeBoard] = boards
        byPart[.lightPanel] = Self.plain(0x17181A, roughness: 0.3)
        byPart[.marshalWhite] = Self.plain(0xE9E9E4, roughness: 0.7)
        byPart[.extinguisher] = Self.plain(0xB81414, roughness: 0.35)
        let plain = byPart
        byPart[.groundLow] = try lifelike.ground()
        byPart[.groundHigh] = try lifelike.grass()
        // The plain stands' steps too: their crowd sits on them (`Crowd`).
        for part in [SceneryParts.Part.standConcrete, .pitConcrete, .standCrowd, .tunnelOutside] { byPart[part] = try lifelike.concrete() }
        byPart[.tunnelInside] = try lifelike.concrete(SIMD3(repeating: 0.2))
        // Weathered slabs, darker than a tower's flat roof.
        byPart[.roofSlab] = try lifelike.concrete(SIMD3(0.2, 0.195, 0.185))
        byPart[.oldConcrete] = try lifelike.concrete(SIMD3(0.24, 0.235, 0.215))
        byPart[.hills] = try lifelike.hills()
        byPart[.pitLane] = try lifelike.lane(props?.pitLane?.floor)
        byPart[.lake] = try lifelike.water(look.lake, or: SIMD3(0.016, 0.034, 0.028))
        byPart[.sea] = try lifelike.water(look.seaTint, or: SIMD3(0.007, 0.034, 0.05))
        for (name, finish) in props?.finishes ?? [:] where finish.pattern == .concrete {
            let tone = LifelikeMaterials.linear(PropsTextures.rgb(finish.color)) * 0.5
            byPart[.prop(name, far: false)] = try lifelike.concrete(tone)
        }
        for part in [SceneryParts.Part.leaves, .needles, .palmLeaf, .palmDry, .ashLeaves, .eucalyptusLeaves, .cypresses, .eldarPines, .fanLeaf, .conifers] {
            guard let cut = byPart[part] as? PhysicallyBasedMaterial, case let .transparent(opacity) = cut.blending,
                let mask = opacity.texture
            else { continue }
            byPart[part] = try lifelike.foliage(cut, mask)
        }
        let cores: [(SceneryParts.Part, SceneryParts.Part)] = [
            (.leafCore, .leaves), (.ashCore, .ashLeaves), (.eucalyptusCore, .eucalyptusLeaves), (.needleCore, .needles),
        ]
        for (core, leaves) in cores where byPart[core] != nil {
            if let albedo = (plain[leaves] as? PhysicallyBasedMaterial)?.baseColor.texture { byPart[core] = try lifelike.thicket(albedo) }
        }
    }

    /// A night race's materials: lit windows, dark roofs, floodlights, the landmarks' lights.
    private mutating func addNight() async throws {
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
            material.emissiveIntensity = 1.5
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
    }

    /// The pit boxes' materials (`PitScenery`).
    private mutating func addPitCrews() {
        // The pit crews: each team's overalls and helmets (`Livery.team`), then a neutral kit.
        // The marshals' orange last (`PitScenery.marshals`).
        let kits = Teams.all.map { Livery.team($0.id) } + [Livery(0x30343C, 0xD8D8D8), Livery(0xF26A1B, 0xF4F4F2)]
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

    /// A pit building's cladding, its edges and its glazed floors, lit from inside at night.
    private mutating func addPitBuilding(_ building: CircuitLook.PitBuilding, night: Bool) async throws {
        byPart[.pitCladding] = try await Self.pbr(
            await Task.detached { PropsTextures.panels(SceneryTextures.rgb(building.cladding) * 0.82, roughness: 0.55) }.value)
        byPart[.pitBand] = Self.plain(building.band, roughness: 0.45)
        if night {
            let maps = await Task.detached { SceneryTextures.nightFacade(wall: 0x2A3A48, lit: 0.7, seed: 57) }.value
            var glass = Self.plain(0x737373, roughness: 0.25, metallic: 0.3)
            glass.baseColor = .init(tint: .init(white: 0.45, alpha: 1), texture: try await Self.texture(maps.albedo, .color))
            glass.emissiveColor = .init(texture: try await Self.texture(maps.emissive, .color))
            glass.emissiveIntensity = 1.6
            byPart[.pitGlass] = glass
        } else {
            byPart[.pitGlass] = try await Self.pbr(
                await Task.detached { PropsTextures.glass(PropsTextures.rgb("#5b7384"), roughness: 0.12) }.value)
        }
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
        addRoyalPalms()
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

    /// The royal palms' smooth pale grey trunks and green crownshafts (`Trees.addRoyalPalm`).
    private mutating func addRoyalPalms() {
        byPart[.royalTrunk] = Self.plain(0xA39E93, roughness: 0.75)
        byPart[.crownshaft] = Self.plain(0x5E7F3A, roughness: 0.6)
    }

    /// The materials of a circuit's own mix of trees (`CircuitLook.Trees.mix`), only those it grows.
    private mutating func addTrees(_ kinds: [CircuitLook.TreeKind]) async throws {
        let grown = Set(kinds)
        try await addRealTrees()
        if !grown.isDisjoint(with: [.ash, .eucalyptus, .fanPalm]) { try await addMoreTrees() }
        if !grown.isDisjoint(with: [.cypress, .italianCypress]) {
            byPart[.cypresses] = try await Self.foliage(await Task.detached { TreeTextures.cypresses() }.value)
        }
        if grown.contains(.eldarPine) {
            byPart[.eldarPines] = try await Self.foliage(await Task.detached { TreeTextures.eldarPines() }.value)
        }
        if grown.contains(.spruce) {
            byPart[.conifers] = try await Self.foliage(await Task.detached { TreeTextures.conifers() }.value)
        }
        if grown.contains(.royalPalm) { addRoyalPalms() }
        // Deeper in the shade than the leaves round them.
        byPart[.leafCore] = Self.plain(0x273A18, roughness: 1)
        byPart[.ashCore] = Self.plain(0x213415, roughness: 1)
    }

    /// The finishes of the circuit's own props (`CircuitProps.Finish`), near and on the horizon.
    private mutating func addProps(_ props: CircuitProps) async throws {
        let signs = SignSheets(props)
        for sheet in 0..<signs.count {
            let boards = Array(signs.boards(on: sheet))
            var material = PhysicallyBasedMaterial()
            material.baseColor = .init(texture: try await Self.texture(await Task.detached { PropsTextures.signs(boards) }.value, .color))
            material.roughness = 0.45
            byPart[.sign(sheet)] = material
        }
        let used = Set(props.props.flatMap { prop in prop.solids.flatMap { finishes($0) }.map { SceneryParts.Part.prop($0, far: prop.far ?? false) } })
        byPart[.hallWall] = try await Self.pbr(await Task.detached { PropsTextures.hall() }.value)
        for part in used {
            guard case let .prop(name, far) = part, let finish = props.finishes[name] else { continue }
            var material = try await Self.finish(finish)
            if far {
                // In the haze: flat, lit a little from within so that it evens out like the sky's light.
                material.roughness = 1.0
                material.metallic = 0.0
                if finish.glow == nil && finish.lit == nil {
                    let c = PropsTextures.rgb(finish.color)
                    material.emissiveColor = .init(color: .init(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1))
                    material.emissiveIntensity = 0.12
                    material.baseColor.tint = .init(red: CGFloat(c.x) * 0.6, green: CGFloat(c.y) * 0.6, blue: CGFloat(c.z) * 0.6, alpha: 1)
                }
            }
            byPart[part] = material
        }
    }

    /// The finishes `solid` is made of.
    private func finishes(_ solid: CircuitProps.Solid) -> [String] {
        switch solid {
        case let .box(finish, _, _, _, _, _), let .tube(finish, _, _, _, _, _), let .sheet(finish, _): [finish]
        case let .prism(finish, roof, _, _, _): [finish, roof ?? finish]
        case .sign: []
        }
    }

    /// A finish as a PBR material: its pattern's maps, or its plain colour. Solids are closed and
    /// sheets have both their sides: back faces are culled, but through see-through ones.
    private static func finish(_ f: CircuitProps.Finish) async throws -> PhysicallyBasedMaterial {
        typealias P = PropsTextures
        let color = P.rgb(f.color)
        let roughness = Float(f.roughness ?? 0.6)
        let metallic = Float(f.metallic ?? 0)
        var material: PhysicallyBasedMaterial
        if let glow = f.glow {
            // The web draws these unlit, in their own colour: here their light, so a little stronger.
            material = Self.glow(P.hex(f.color), Float(glow) * 1.6)
        } else if let lit = f.lit {
            let maps = await Task.detached { SceneryTextures.nightFacade(wall: P.hex(f.color), lit: Float(lit), seed: 31) }.value
            material = PhysicallyBasedMaterial()
            material.baseColor = .init(tint: .init(white: 0.45, alpha: 1), texture: try await texture(maps.albedo, .color))
            material.emissiveColor = .init(texture: try await texture(maps.emissive, .color))
            material.emissiveIntensity = 1.5
            material.roughness = 0.25
            material.metallic = 0.3
        } else {
            switch f.pattern ?? .plain {
            case .plain:
                material = plain(color, roughness: roughness, metallic: metallic)
            case .concrete:
                material = try await pbr(await Task.detached { SceneryTextures.concrete() }.value)
                material.baseColor.tint = .init(red: CGFloat(color.x), green: CGFloat(color.y), blue: CGFloat(color.z), alpha: 1)
            case .glass:
                material = try await pbr(await Task.detached { P.glass(color, roughness: roughness) }.value)
                material.metallic = .init(floatLiteral: metallic)
            case .windows:
                let frame = P.rgb(f.accent ?? "#ffffff")
                material = try await pbr(await Task.detached { P.windows(wall: color, frame: frame) }.value)
            case .panels:
                material = try await pbr(await Task.detached { P.panels(color, roughness: roughness) }.value)
                material.metallic = .init(floatLiteral: metallic)
            case .brick:
                material = try await pbr(await Task.detached { P.brick(color) }.value)
            case .tiles:
                material = try await pbr(await Task.detached { P.tiles(color) }.value)
            case .vitrine:
                let (frame, goods) = (P.rgb(f.accent ?? "#25262a"), (f.shirts ?? []).map(P.rgb))
                let maps = await Task.detached { P.vitrine(back: color, frame: frame, goods: goods) }.value
                material = try await pbr(maps)
                // Its lamps, by day too.
                material.emissiveColor = .init(texture: try await texture(maps.albedo, .color))
                material.emissiveIntensity = 0.22
                material.baseColor.tint = .init(white: 0.72, alpha: 1)
            case .crowd:
                let shirts = (f.shirts ?? ["#ffffff"]).map(P.hex)
                material = PhysicallyBasedMaterial()
                material.baseColor = .init(
                    texture: try await texture(await Task.detached { SceneryTextures.seatedCrowd(seat: P.hex(f.color), shirts: shirts) }.value, .color))
                material.roughness = 0.9
            case .lattice:
                material = plain(color, roughness: roughness, metallic: metallic)
            case .screen:
                let picture = try await texture(await Task.detached { P.upright(SceneryTextures.ledScreen()) }.value, .color)
                material = PhysicallyBasedMaterial()
                material.baseColor = .init(texture: picture)
                material.emissiveColor = .init(texture: picture)
                material.emissiveIntensity = 1.4
                material.roughness = 0.3
            }
        }
        material.faceCulling = .back
        if f.membrane ?? false {
            material.emissiveColor = .init(color: .init(red: CGFloat(color.x), green: CGFloat(color.y), blue: CGFloat(color.z), alpha: 1))
            material.emissiveIntensity = 0.35
        }
        if f.pattern == .lattice {
            let grid = await Task.detached { P.lattice(color) }.value
            material.blending = .transparent(opacity: .init(texture: try await texture(SceneryTextures.alphaMask(grid), .raw)))
            material.opacityThreshold = 0.5
        }
        if let alpha = f.alpha {
            material.blending = .transparent(opacity: .init(floatLiteral: Float(alpha)))
            material.faceCulling = .none
        }
        return material
    }

    /// Jeddah's landmarks on the horizon (`JeddahScenery.swift`), lit by themselves at night: the
    /// tower's dark glass lit floor by floor, its floodlit concrete top and yellow cranes, red
    /// aviation lights and white work lights; the fountain's glowing jet and its translucent spray.
    private mutating func addJeddah(_ lifelike: LifelikeMaterials) async throws {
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
        byPart[.workLight] = Self.glow(0xFFF4D6, 5)
        try addFountainLights(lifelike)
    }

    /// Las Vegas' (`LasVegasScenery.swift`), all lit by themselves.
    private mutating func addLasVegas(_ lifelike: LifelikeMaterials) throws {
        byPart[.ledSphere] = try lifelike.ledSphere()
        byPart[.goldSteel] = Self.glow(0xD9A24A, 0.8)
        byPart[.goldLight] = Self.glow(0xFFD890, 2.2)
        byPart[.stratConcrete] = Self.glow(0x8E8A86, 0.35)
        for (i, colour) in [UInt32(0xFFC24A), 0xFF3FA0, 0x4AD7FF, 0xFFF3DC].enumerated() { byPart[.neon(i)] = Self.glow(colour, 2.4) }
        try addFountainLights(lifelike)
    }

    /// A fountain's lit jet and its spray; the red lights on what stands tall.
    private mutating func addFountainLights(_ lifelike: LifelikeMaterials) throws {
        byPart[.aviationLight] = Self.glow(0xFF2A1F, 6)
        byPart[.fountainJet] = try lifelike.spray(0.9)
        byPart[.fountainSpray] = try lifelike.spray(0.32)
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
        for (i, crowd) in [await foroSol, await ballpark].enumerated() {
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
        for (part, image) in [(SceneryParts.Part.paintGreen, await paintGreen), (.paintBlue, await paintBlue)] {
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
        byPart[.volcanoRock] = haze(0x4C5A6C, 0.1)
        byPart[.volcanoSnow] = haze(0x93A3B7, 0.1)
        for (i, hex) in [UInt32(0x56657A), 0x5E6D82, 0x505F73, 0x64738A].enumerated() {
            byPart[.ridge(i)] = haze(hex, 0.1)
        }
    }

    /// More of the trees' materials: ash, eucalyptus and fan-palm leaves cut
    /// out of their cards, their crowns' cores, their barks.
    private mutating func addMoreTrees() async throws {
        typealias T = TreeTextures
        async let ash = Task.detached { T.ashLeaves() }.value
        async let eucalyptus = Task.detached { T.eucalyptusLeaves() }.value
        async let fans = Task.detached { T.fanLeaves() }.value
        async let ashBark = Task.detached { T.bark(.ash) }.value
        async let eucalyptusBark = Task.detached { T.bark(.eucalyptus) }.value
        async let palmBark = Task.detached { T.bark(.fanPalm) }.value
        byPart[.ashLeaves] = try await Self.foliage(ash)
        byPart[.eucalyptusLeaves] = try await Self.foliage(eucalyptus)
        byPart[.fanLeaf] = try await Self.foliage(fans)
        byPart[.ashCore] = Self.plain(0x25401A, roughness: 0.9)
        byPart[.eucalyptusCore] = Self.plain(0x58684A, roughness: 0.9)
        byPart[.palmSkirt] = Self.plain(0x6B5538, roughness: 1)
        byPart[.barkAsh] = try await Self.pbr(ashBark)
        byPart[.barkEucalyptus] = try await Self.pbr(eucalyptusBark)
        byPart[.barkFanPalm] = try await Self.pbr(palmBark)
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
