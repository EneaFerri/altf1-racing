/**
 * A circuit's scenery from OpenStreetMap: grandstands, pit lane and pit buildings, woods and old
 * raceways (e.g. Monza's oval); on a town circuit also every building with its height, the sea,
 * piers, pools, trees and the tunnel (Monaco); stadiums, and a park's buildings and lakes
 * (Mexico City). Downloads them (`--fetch`) into `data/<id>.scenery.json`
 * (committed), then writes the game's plain-data layout
 * `01_packages/client/src/view/themes/<id>Layout.ts` (generated: never edit by hand).
 * Usage: node --import ./01_tools/resolveTs.ts 01_tools/openf1/scenery.ts <id> [--fetch]
 * Method and placement rules: 01_docs/themes.md.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTrack,
  locateOnTrack,
  runoffAt,
  vec2,
  type Track,
  type TrackLocation,
} from '../../01_packages/shared/src/index.ts';
import {
  circuitById,
  type CircuitConfig,
  type Landmark,
  type PalmRow,
  type TreeLine,
} from './circuits.ts';
import { elevationOf } from './elevation.ts';
import { generate, toGame } from './generate.ts';
import { realLocator, type RealLocation } from './locate.ts';
import { PIT_LANE_WIDTH, PIT_WALL, pitLaneOf, realPitLane, wrapped } from './pitLane.ts';
import { chain, insidePolygon, mean, type Point } from './geometry.ts';
import {
  osmPath,
  osmToProfile,
  PIT_LANE_ROLES,
  profilePath,
  readJson,
  roofsPath,
  sceneryPath,
  type CircuitProfile,
  type RawOsmCircuit,
  type RawScenery,
  type SceneryFeature,
  type ShopTrade,
} from './openf1.ts';
import { shopFronts, type Shop, type ShopFront } from './shops.ts';

/** Another public server with OVERPASS_URL, when the main one is down (README.md). */
const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
/** Area searched around the circuit (degrees). */
const MARGIN = 0.008;
/** Buildings further than this from the circuit are town, not circuit (m). */
const BUILDING_REACH = 250;
/** Town circuits: area searched for the town layers (degrees), metres per building level. */
const TOWN_MARGIN = 0.003;
const LEVEL_HEIGHT = 3.2;
/**
 * Water wider than this (degrees, about 20 km) is a whole sea mapped as a lake (Baku's Caspian, its
 * outline 1,000 km long): left out, the sea is drawn from its coastline.
 */
const SEA_AS_LAKE = 0.2;
/** Town building height by type when OSM has none (m). */
const TYPE_HEIGHT: Readonly<Record<string, number>> = {
  house: 8,
  detached: 8,
  roof: 4,
  garage: 4,
  kiosk: 3,
  chapel: 10,
  church: 16,
  cathedral: 25,
};
const TOWN_HEIGHT = 18;
/** With `townHeights`: up to this area a building is a shed, up to the next one a small house (m²). */
const SHED_AREA = 45;
const SMALL_AREA = 110;
const SHED_HEIGHT = 3.2;
/** Surroundings: a park building's height when OSM has none (m): sports halls, stands, sheds. */
const PARK_HEIGHT = 8;
/** Surroundings: buildings and lakes at least this far beyond the wall (m). */
const PARK_GAP = 4;

/** Grandstands and buildings further than this beyond the real asphalt are left out (m, real). */
const MAX_REACH = 250;
/** Grandstands shorter than this are left out (m, real): kiosks, camera towers. */
const MIN_STAND = 12;
/** Props never stand closer than this beyond the game's wall (m). */
const MIN_GAP = 3;
/** Pit buildings: within this distance of the pit lane (m, real). */
const PIT_REACH = 80;
/** A lane cutting across a loop is checked clear of the walls this often between its points (m, game). */
const LANE_CHECK = 4;
/** A footprint's points are located within this distance along the lap of its centre (m, real). */
const FOOTPRINT_REACH = 200;
/** Old raceways kept as scenery, by name (Monza's high-speed oval). */
const OVAL = /sopraelevata|anello alta velocit/i;
/** Oval: deck height over the GP track (m), length of the ramps either side (m), max bank (rad). */
const BRIDGE_HEIGHT = 8;
/** Oval: deck width (m, real). */
const OVAL_WIDTH = 12;
const RAMP = 70;
const MAX_BANK = 0.45;
/** Town: buildings within this of the centreline (m, game), and their least gap beyond the wall. */
const CITY_REACH = 200;
const CITY_GAP = 1.5;
/** Town: footprints simplified to this tolerance (m). */
const SIMPLIFY = 0.5;
/** `cityTrims`: the cut's points this far apart, simplified this much (m), the least ground left (m²). */
const TRIM_STEP = 1;
const TRIM_TOLERANCE = 0.12;
const TRIM_AREA = 6;
/**
 * Old town walls (`cityWalls`): their thickness (m, real), their gap behind the game's wall (m) and
 * a spot every this many metres along them (real).
 */
const WALL_THICKNESS = 3;
const WALL_GAP = 0.5;
const WALL_STEP = 5;
/** Town: a landmark's POI outside every footprint goes to the nearest building within this (m). */
const LANDMARK_REACH = 40;
/** Tunnel: height of its roof's top, where the buildings over it stand (m). */
const TUNNEL_TOP = 8;
/** Tunnel ways whose ends are this near are one tunnel (m, real). */
const TUNNEL_JOIN = 5;
/** A building with a corner beside the road this far past a tunnel's ends is still over it (m). */
const TUNNEL_REACH = 8;
/** Town: the sea is drawn this far around the track (m, game) and kept this far beyond the wall. */
const SEA_REACH = 700;
const SEA_GAP = 2;
/** Town: piers and pools at least this far beyond the wall, trees at least this far (m). */
const WATERSIDE_GAP = 1;
const TREE_GAP = 4;
/** Town: the pit garages, temporary boxes beside the pit lane (m, real): depth, length, ends left out. */
const GARAGE_DEPTH = 10;
const GARAGE_CHUNK = 60;
const GARAGE_ENDS = 0.15;
/** `treeLines`: no tree this near one OSM has (m). */
const TREE_LINE_GAP = 4;
/** `withoutTrees`: a tree is the one named within this (degrees, about 0.3 m). */
const TREE_MATCH = 3e-6;

/** Shops: within this of the lap (m, real). */
const SHOP_REACH = 70;
/** Fronts this near the lap's middle belong to its shopping streets (`shops.fill`, m). */
const FILL_REACH = 16;
/** OSM's kinds of shop by what their fronts look like; the others: `home`. */
const SHOP: Readonly<Record<string, ShopTrade>> = {
  ...of('fashion', 'clothes shoes boutique bag leather fashion_accessories tailor fabric sports'),
  ...of('jewellery', 'jewelry watches antiques art'),
  ...of('beauty', 'perfumery cosmetics hairdresser beauty massage tattoo'),
  ...of('pharmacy', 'chemist herbalist'),
  ...of(
    'food',
    'bakery butcher greengrocer supermarket convenience deli cheese seafood food pasta',
  ),
  ...of('sweets', 'chocolate confectionery pastry ice_cream coffee tea wine alcohol'),
  ...of('tobacco', 'tobacco newsagent lottery e-cigarette kiosk'),
  ...of('books', 'books stationery copyshop photo music toys gift'),
  ...of('tech', 'electronics computer mobile_phone telecommunication hifi video_games'),
  ...of('office', 'travel_agency estate_agent insurance laundry dry_cleaning optician'),
  ...of('office', 'hearing_aids medical_supply'),
};
const AMENITY: Readonly<Record<string, ShopTrade>> = {
  ...of('bar', 'bar cafe pub'),
  ...of('restaurant', 'restaurant fast_food'),
  ...of('sweets', 'ice_cream'),
  ...of('bank', 'bank'),
  ...of('pharmacy', 'pharmacy'),
};
/** The sign of one OSM has no name for. */
const SIGN: Readonly<Record<ShopTrade, string>> = {
  fashion: 'Abbigliamento',
  jewellery: 'Gioielleria',
  beauty: 'Parrucchiere',
  pharmacy: 'Farmacia',
  food: 'Alimentari',
  sweets: 'Gelateria',
  bar: 'Bar',
  restaurant: 'Trattoria',
  bank: 'Banca',
  tobacco: 'Tabacchi',
  books: 'Cartoleria',
  tech: 'Elettronica',
  office: 'Ottica',
  home: 'Casalinghi',
};
function of(trade: ShopTrade, kinds: string): Record<string, ShopTrade> {
  return Object.fromEntries(kinds.split(' ').map((kind) => [kind, trade]));
}

const circuit = circuitById(process.argv[2] ?? '');
/** Whether OSM's waters are kept (`CircuitConfig.dry`: none). */
const drawsWater = Boolean(circuit.surroundings || circuit.town) && !circuit.dry;
if (process.argv.includes('--fetch') || !existsSync(sceneryPath(circuit.id))) {
  await fetchScenery();
}
writeLayout();

async function fetchScenery(): Promise<void> {
  const track = readJson<RawOsmCircuit>(osmPath(circuit.id));
  // The circuit's relation, or (where OSM has none: Jeddah) its own ways by id.
  const own = circuit.osmWays;
  const ownLap = circuit.ownLap !== undefined;
  const lats = track.ways.flat().map(([lat]) => lat);
  const lons = track.ways.flat().map(([, lon]) => lon);
  const bbox = [
    Math.min(...lats) - MARGIN,
    Math.min(...lons) - MARGIN,
    Math.max(...lats) + MARGIN,
    Math.max(...lons) + MARGIN,
  ].join(',');
  const town = circuit.town
    ? (() => {
        const b = [
          Math.min(...lats) - TOWN_MARGIN,
          Math.min(...lons) - TOWN_MARGIN,
          Math.max(...lats) + TOWN_MARGIN,
          Math.max(...lons) + TOWN_MARGIN,
        ].join(',');
        return `
  relation["building"](${b});
  way["natural"="coastline"](${b});
  way["man_made"="pier"](${b});
  way["leisure"="swimming_pool"](${b});
  node["natural"="tree"](${b});
  ${ownLap ? '' : `${own ? 'way.circuit' : 'way(r.circuit)'}["tunnel"];`}${(circuit.landmarks ?? [])
    .map(
      (l) =>
        `\n  node["name"=${JSON.stringify(l.name)}](${b});` +
        (l.osmWay ? `\n  way(${l.osmWay});` : '') +
        (l.osmNode ? `\n  node(${l.osmNode});` : ''),
    )
    .join('')}`;
      })()
    : '';
  const query = `[out:json][timeout:180];
${
  ownLap
    ? ''
    : own
      ? `way(id:${[...own.track, ...own.pitLane].join(',')})->.circuit;`
      : `relation(${circuit.osmRelation})->.circuit;`
}
(${ownLap ? '' : '\n  .circuit;'}
  way["building"](${bbox});
  way["landuse"="forest"](${bbox});
  way["natural"="wood"](${bbox});
  way["highway"="raceway"](${bbox});${(circuit.stadiums ?? [])
    .map((st) => `\n  way(${st.osmWay});`)
    .join('')}${Object.values(circuit.places ?? {})
    .map((p) => (typeof p === 'number' ? `\n  way(${p});` : ''))
    .join('')}${
    circuit.surroundings || circuit.town
      ? `\n  way["natural"="water"](${bbox});\n  relation["natural"="water"](${bbox});` +
        (circuit.surroundings ? `\n  relation["building"](${bbox});` : '')
      : ''
  }${
    circuit.lawns
      ? `\n  way["landuse"~"^(grass|meadow|recreation_ground|village_green|farmland)$"](${bbox});` +
        `\n  way["leisure"~"^(park|garden|pitch)$"](${bbox});` +
        `\n  relation["leisure"~"^(park|garden)$"](${bbox});`
      : ''
  }${
    circuit.shops
      ? `\n  nwr["shop"](${bbox});\n  nwr["amenity"~"^(${Object.keys(AMENITY).join('|')})$"](${bbox});` +
        `\n  nwr["office"~"^(insurance|estate_agent|travel_agent|financial)$"](${bbox});`
      : ''
  }${town}
);
out geom;`;
  const response = await overpass(query);
  interface Element {
    readonly type: string;
    readonly id: number;
    readonly lat?: number;
    readonly lon?: number;
    readonly tags?: Record<string, string>;
    readonly geometry?: readonly { readonly lat: number; readonly lon: number }[];
    readonly members?: readonly {
      readonly type: string;
      readonly role: string;
      readonly geometry?: readonly { readonly lat: number; readonly lon: number }[];
    }[];
  }
  const { elements } = (await response.json()) as { elements: Element[] };
  const isLandmark = (name: string): boolean =>
    (circuit.landmarks ?? []).some((l) => l.name === name);
  const near = nearCircuit(
    track,
    circuit.surroundings?.reach ?? circuit.townReach ?? BUILDING_REACH,
  );
  const geometry = (g: readonly { lat: number; lon: number }[]): [number, number][] =>
    g.map((p) => [Math.round(p.lat * 1e7) / 1e7, Math.round(p.lon * 1e7) / 1e7]);
  const features: SceneryFeature[] = [];
  for (const e of elements) {
    const tags = e.tags ?? {};
    const trade = circuit.shops ? tradeOf(tags) : undefined;
    if (trade) {
      const line = e.geometry ?? (e.lat !== undefined ? [{ lat: e.lat, lon: e.lon! }] : []);
      const points = geometry(line);
      if (points.some(nearCircuit(track, SHOP_REACH))) {
        const at = [0, 1].map((k) => mean(points.map((p) => p[k]!))) as [number, number];
        const label = tags.name ?? tags.brand ?? tags.operator ?? SIGN[trade];
        features.push({ kind: 'shop', name: label, points: [at], trade });
      }
      // A node is nothing more; a building with a shop in it is a building too.
      if (!tags.building) continue;
    }
    // A landmark fetched by its id goes by its own name, whatever OSM calls it (Jeddah's, in Arabic).
    const byId = circuit.landmarks?.find(
      (l) => (e.type === 'way' && l.osmWay === e.id) || (e.type === 'node' && l.osmNode === e.id),
    );
    const name = byId?.name ?? tags.name ?? '';
    if (e.type === 'node') {
      if (e.lat !== undefined && e.lon !== undefined) {
        const points = geometry([{ lat: e.lat, lon: e.lon }]);
        if (circuit.landmarks?.some((l) => l.name === name)) {
          features.push({ kind: 'landmark', name, points });
        } else if (tags.natural === 'tree' && points.some(near)) {
          features.push({ kind: 'tree', name, points });
        }
      }
      continue;
    }
    if (e.type === 'relation') {
      if (tags.natural === 'water' && drawsWater) {
        const outer = (e.members ?? [])
          .filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry)
          .map((m) => geometry(m.geometry!));
        const ring = joinRing(outer);
        if (ring && ring.some(near) && !wholeSea(ring)) {
          features.push({ kind: 'water', name, points: ring });
        }
        continue;
      }
      if (circuit.lawns && tags.leisure) {
        const outer = (e.members ?? [])
          .filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry)
          .map((m) => geometry(m.geometry!));
        const ring = joinRing(outer);
        if (ring) features.push({ kind: 'lawn', name, points: ring });
        continue;
      }
      if (tags.building && (circuit.town || circuit.surroundings)) {
        // A multipolygon building: its outer ring, joined from its outer ways.
        const outer = (e.members ?? [])
          .filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry)
          .map((m) => geometry(m.geometry!));
        const ring = joinRing(outer);
        const placed = Object.entries(circuit.places ?? {}).find(
          ([, where]) =>
            typeof where === 'object' && 'relation' in where && where.relation === e.id,
        );
        if (ring && placed) features.push({ kind: 'place', name: placed[0], points: ring });
        else if (ring && ring.some(near)) {
          features.push(
            circuit.town
              ? {
                  kind: 'townBuilding',
                  name,
                  points: ring,
                  height: heightOf(tags, townHeight(ring, e.id)),
                }
              : { kind: 'building', name, points: ring, height: heightOf(tags, PARK_HEIGHT) },
          );
        }
        continue;
      }
      for (const m of e.members ?? []) {
        if (m.type === 'way' && PIT_LANE_ROLES.has(m.role) && m.geometry) {
          features.push({ kind: 'pitLane', name: 'pit lane', points: geometry(m.geometry) });
        }
      }
      continue;
    }
    if (!e.geometry) continue;
    const points = geometry(e.geometry);
    if ((own?.pitLane ?? circuit.pitLaneWays)?.includes(e.id)) {
      features.push({ kind: 'pitLane', name: 'pit lane', points });
      continue;
    }
    const placed = Object.entries(circuit.places ?? {}).find(([, way]) => way === e.id);
    if (placed) {
      features.push({ kind: 'place', name: placed[0], points });
      continue;
    }
    const stadium = circuit.stadiums?.find((st) => st.osmWay === e.id);
    if (stadium) features.push({ kind: 'stadium', name: stadium.name, points });
    else if (tags.natural === 'water' && drawsWater) {
      if (points.some(near) || isLandmark(name)) features.push({ kind: 'water', name, points });
    } else if (circuit.town && tags.tunnel && tags.tunnel !== 'building_passage' && tags.highway) {
      // A real tunnel (Monaco's); a passage under a building's bridge (Singapore's Raffles
      // Boulevard) is left open.
      features.push({ kind: 'tunnel', name, points });
    } else if (tags.building === 'grandstand') features.push({ kind: 'grandstand', name, points });
    else if (tags.building) {
      if (!points.some(near) && !isLandmark(name)) continue;
      if (circuit.town) {
        features.push({
          kind: 'townBuilding',
          name,
          points,
          height: heightOf(tags, townHeight(points, e.id)),
        });
      } else if (circuit.surroundings) {
        features.push({ kind: 'building', name, points, height: heightOf(tags, PARK_HEIGHT) });
      } else features.push({ kind: 'building', name, points });
    } else if (tags.natural === 'coastline') features.push({ kind: 'coastline', name, points });
    else if (tags.man_made === 'pier') features.push({ kind: 'pier', name, points });
    else if (tags.leisure === 'swimming_pool') features.push({ kind: 'pool', name, points });
    else if (tags.landuse === 'forest' || tags.natural === 'wood') {
      features.push({ kind: 'wood', name, points });
    } else if (circuit.lawns && (tags.landuse || tags.leisure) && points.length > 3) {
      features.push({ kind: 'lawn', name, points });
    } else if (tags.highway === 'raceway') {
      features.push({ kind: 'raceway', name, points });
    }
  }
  const raw: RawScenery = {
    attribution: '© OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright)',
    bbox,
    features,
  };
  writeFileSync(sceneryPath(circuit.id), JSON.stringify(raw) + '\n');
  const count = (kind: string): number => features.filter((f) => f.kind === kind).length;
  console.log(
    `${circuit.name}: ${count('grandstand')} grandstands, ${count('building')} buildings, ` +
      `${count('pitLane')} pit lane ways, ${count('wood')} woods, ${count('raceway')} raceway ways` +
      (circuit.stadiums ? `, ${count('stadium')} stadium outlines` : '') +
      (circuit.surroundings ? `, ${count('water')} lakes` : '') +
      (circuit.town
        ? `; town: ${count('townBuilding')} buildings, ${count('coastline')} coastline ways, ` +
          `${count('pier')} piers, ${count('pool')} pools, ${count('tree')} trees, ` +
          `${count('tunnel')} tunnel ways`
        : ''),
  );
}

/** What a shop, bar or office of OSM's sells; undefined: none of them. */
function tradeOf(tags: Record<string, string>): ShopTrade | undefined {
  if (tags.shop && !['vacant', 'no', 'mall'].includes(tags.shop)) return SHOP[tags.shop] ?? 'home';
  if (tags.amenity) return AMENITY[tags.amenity];
  return tags.office ? 'office' : undefined;
}

/** Posts an Overpass query; retried with growing waits while the server is busy (429, 502–504). */
async function overpass(query: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(OVERPASS, {
      method: 'POST',
      // Overpass refuses requests without a user agent.
      headers: {
        'User-Agent': 'track-tool/1.0',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (response.ok) return response;
    if (![429, 502, 503, 504].includes(response.status) || attempt === 6) {
      throw new Error(`Overpass: HTTP ${response.status}`);
    }
    console.log(`  Overpass busy (HTTP ${response.status}), retrying…`);
    await new Promise((resolve) => setTimeout(resolve, 5000 * 2 ** attempt));
  }
}

/** A building's height (m): OSM `height`, else its levels, else a guess from its type. */
function heightOf(tags: Record<string, string>, fallback = TOWN_HEIGHT): number {
  const height = parseFloat(tags.height ?? '');
  if (height > 0) return height;
  const levels = parseFloat(tags['building:levels'] ?? '');
  if (levels > 0) return levels * LEVEL_HEIGHT + 1;
  return TYPE_HEIGHT[tags.building ?? ''] ?? fallback;
}

/**
 * The height of a town building OSM gives none for: the circuit's one, or with `townHeights` a
 * likely one between those two (a shed's under it) by its area and its OSM id: always the same.
 */
function townHeight(ring: readonly (readonly [number, number])[], id: number): number | undefined {
  if (!circuit.townHeights) return circuit.townHeight;
  const [low, high] = circuit.townHeights;
  const [lat0, lon0] = ring[0]!;
  const perLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const metres = ring.map(([lat, lon]) => [(lon - lon0) * perLon, (lat - lat0) * 110574] as const);
  const area = Math.abs(
    metres.reduce((sum, [x, y], i) => {
      const [bx, by] = metres[(i + 1) % metres.length]!;
      return sum + (x * by - bx * y) / 2;
    }, 0),
  );
  if (area < SHED_AREA) return SHED_HEIGHT;
  // Golden-ratio hash of the id: spread evenly over 0–1.
  const pick = (id * 0.6180339887) % 1;
  const top = area < SMALL_AREA ? (low + high) / 2 : high;
  return Math.round((low + (top - low) * pick) * 2) / 2;
}

/** Joins ways sharing end nodes into one closed ring (null if they don't close). */
function joinRing(ways: readonly [number, number][][]): [number, number][] | null {
  if (ways.length === 0) return null;
  const same = (a: readonly number[], b: readonly number[]): boolean =>
    a[0] === b[0] && a[1] === b[1];
  const rest = ways.slice(1).map((w) => [...w]);
  let ring = [...ways[0]!];
  while (!same(ring[0]!, ring[ring.length - 1]!)) {
    const end = ring[ring.length - 1]!;
    const i = rest.findIndex((w) => same(w[0]!, end) || same(w[w.length - 1]!, end));
    if (i < 0) return null;
    const w = rest.splice(i, 1)[0]!;
    ring = [...ring, ...(same(w[0]!, end) ? w : [...w].reverse()).slice(1)];
  }
  return ring;
}

/** True for [lat, lon] points within `reach` (m) of the circuit's centreline. */
function nearCircuit(
  track: RawOsmCircuit,
  reach: number,
): (p: readonly [number, number]) => boolean {
  const nodes = track.ways.flat();
  const metresPerLon = 111320 * Math.cos((nodes[0]![0] * Math.PI) / 180);
  return ([lat, lon]) =>
    nodes.some(([la, lo]) => Math.hypot((lat - la) * 110574, (lon - lo) * metresPerLon) < reach);
}

/** A track-relative point: lap fraction and metres beyond the game's wall (+ right, − left). */
type Spot = [number, number];

function writeLayout(): void {
  const profile = readJson<CircuitProfile>(profilePath(circuit.id));
  const raw = readJson<RawScenery>(sceneryPath(circuit.id));
  const toProfile = osmToProfile(profile.osmFrame);
  const toWorld = toGame(profile, circuit, circuit.scale);
  const definition = generate(
    profile,
    circuit,
    circuit.scale,
    elevationOf(circuit, profile),
  ).definition;
  const track = buildTrack(definition);
  const n = profile.stations.length;
  // The palms in rows keep off the Grand Prix's drivable pit lane too (Jeddah's, owner
  // 2026-11-30: palms stood in it), not only off the decorative one: its centreline.
  const drivableLane: Point[] =
    circuit.palmRows || circuit.treeLines
      ? pitLaneOf(circuit, profile, raw, track, definition).definition.points.map((p) => [
          p.at.x,
          p.at.z,
        ])
      : [];

  const relative = realLocator(profile, circuit, FOOTPRINT_REACH);
  /** The run-off where a real point is (m, game): spots are measured from the barrier. */
  const runoffBeside = (r: RealLocation): number => {
    const n = track.samples.length;
    return runoffAt(track, r.lateral >= 0 ? 'right' : 'left', Math.round(r.at * n) % n);
  };

  /**
   * Real points → track spots, all moved out by the same amount so the nearest is at least `minGap`
   * beyond the game's wall (the game's asphalt and run-off are wider than the real ones); null when
   * it straddles the track or lands near another stretch of it. Every point is located near the
   * footprint's centre: a corner can't jump to another part of the lap that passes close behind it.
   */
  const place = (points: readonly Point[], minGap: number): Spot[] | null => {
    const centre: Point = [
      points.reduce((sum, p) => sum + p[0], 0) / points.length,
      points.reduce((sum, p) => sum + p[1], 0) / points.length,
    ];
    const around = relative(centre).index;
    const rel = points.map((p) => relative(p, around));
    const side = Math.sign(rel[0]!.lateral);
    if (rel.some((r) => Math.sign(r.lateral) !== side)) return null; // straddles the track
    const gaps = rel.map((r) => r.edgeGap * circuit.scale - runoffBeside(r));
    const shift = Math.max(0, minGap - Math.min(...gaps));
    const spots = rel.map((r, i): Spot => [round(r.at, 5), round(side * (gaps[i]! + shift))]);
    return spots.every((spot) => clearOfWalls(spot, minGap)) ? spots : null;
  };
  /**
   * False when a spot lands closer than `minGap` to another stretch of the game's track: wider than
   * the real one, it can swallow the room between two real stretches (e.g. a building between them).
   */
  const clearOfWalls = (spot: Spot, minGap: number): boolean =>
    // 1 m of slack: spots are rounded and located on the nearest sample.
    clearance(track, fromSpot(track, spot)) > minGap - 1;
  const real = (f: SceneryFeature): Point[] => f.points.map((p) => toProfile(p));
  const length = (ps: readonly Point[]): number =>
    ps.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - ps[i]![0], p[1] - ps[i]![1]), 0);

  // Pit lane and the buildings along it, moved out together past the pit wall.
  const { points: laneReal, located, side: laneSide } = realPitLane(profile, circuit, raw);
  // Beside real run-offs the barrier moves in and out: spots close enough to keep the lane straight.
  const laneRel = denser(located, track.length);
  const laneHalf = (PIT_LANE_WIDTH * circuit.scale) / 2;
  const laneGaps = laneRel.map((r) => Math.max(0, r.edgeGap) * circuit.scale - runoffBeside(r));
  const laneShift = PIT_WALL + laneHalf - Math.min(...laneGaps);
  // The longest run that really is beyond the wall, points and the way between them: past a tight
  // corner an offset along the normal can land on another stretch, and where the real lane cuts a
  // corner the wider game track leaves it no room (Monaco's, from La Rascasse by the Piscine).
  const laneSpots = laneRel.map((r, i): Spot => [
    round(r.at, 5),
    round(laneSide * (laneGaps[i]! + laneShift)),
  ]);
  const laneClear = (spot: Spot): boolean => clearOfWalls(spot, PIT_WALL + laneHalf);
  const pitLane = longestRun(
    laneSpots,
    (a, b) => {
      if (!laneClear(b)) return false;
      // At its quarters; where the lane cuts across a loop (`pitLaneFollow`: Silverstone's crosses
      // Club's inside in one 130 m OSM segment) every LANE_CHECK m too.
      const dAt = wrapped(b[0] - a[0]);
      const fine =
        circuit.pitLaneFollow === undefined ? 0 : (Math.abs(dAt) * track.length) / LANE_CHECK;
      const steps = Math.max(4, Math.ceil(fine));
      for (let k = 1; k < steps; k++) {
        const f = k / steps;
        if (!laneClear([a[0] + dAt * f, a[1] + (b[1] - a[1]) * f])) return false;
      }
      return true;
    },
    (a, b) => Math.abs(wrapped(b[0] - a[0])),
  ).filter((spot, i, run) => i > 0 || laneClear(spot) || run.length === 1);
  // Everything beside the lane stands beyond its outer edge (it's further out mid-straight).
  const laneOuter = Math.max(...pitLane.map(([, gap]) => Math.abs(gap))) + laneHalf;
  const laneAts = laneRel.map((r) => r.at);
  const laneWraps = Math.max(...laneAts) - Math.min(...laneAts) > 0.5; // over the start line
  const inLaneSpan = (at: number): boolean => {
    const margin = 0.01;
    if (!laneWraps) {
      return at >= Math.min(...laneAts) - margin && at <= Math.max(...laneAts) + margin;
    }
    const from = Math.min(...laneAts.filter((a) => a >= 0.5));
    const to = Math.max(...laneAts.filter((a) => a < 0.5));
    return at >= from - margin || at <= to + margin;
  };
  /**
   * The lane's outer edge beside a building only (`pitBuildingsByLane`): Silverstone's lane swings
   * 84 m out across Club's inside, far from the Wing along the straight.
   */
  const outerBeside = (ps: readonly Point[]): number => {
    const ats = (place(ps, 0) ?? []).map(([at]) => at);
    if (ats.length === 0) return laneOuter;
    const from = Math.min(...ats) - 0.005;
    const to = Math.max(...ats) + 0.005;
    const wraps = to - from > 0.5;
    const beside = pitLane.filter(([at]) =>
      wraps ? at >= to - 0.01 || at <= from + 0.01 : at >= from && at <= to,
    );
    return beside.length > 0
      ? Math.max(...beside.map(([, gap]) => Math.abs(gap))) + laneHalf
      : laneOuter;
  };
  const nearLane = (p: Point): boolean =>
    laneReal.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < PIT_REACH);
  // The garages: a row of boxes along the lane on a town circuit, or where OSM maps none beside it
  // (Mexico City: only the whole paddock); else the real pit buildings.
  const garages = (): Spot[][] =>
    garageRow(
      pitLane,
      profile.length,
      laneHalf + 1,
      laneSide * GARAGE_DEPTH * circuit.scale,
      (box) => box.every((spot) => clearOfWalls(spot, MIN_GAP)),
    ).filter((box) => {
      // Only where the real pit building stands, when the circuit says (Jeddah's).
      const span = circuit.pitGarages;
      if (!span) return true;
      const at = box[0]![0] * profile.length;
      return span.from <= span.to
        ? at >= span.from && at <= span.to
        : at >= span.from || at <= span.to;
    });
  const osmPitBuildings = circuit.town
    ? []
    : raw.features
        .filter((f) => f.kind === 'building')
        .map(real)
        .filter((ps) => ps.every(nearLane) && length(ps) / 2 >= MIN_STAND)
        .map((ps) => place(ps, (circuit.pitBuildingsByLane ? outerBeside(ps) : laneOuter) + 2))
        .filter((spots): spots is Spot[] => spots !== null && Math.sign(spots[0]![1]) === laneSide);
  const pitBuildings = circuit.pitGaragesInside
    ? []
    : osmPitBuildings.length > 0
      ? osmPitBuildings
      : garages();

  // Stadiums: their outlines, real and in game coordinates (the bowl is placed by the client).
  // In the order of circuits.ts.
  const stadiumFeatures = (circuit.stadiums ?? []).map((st) => {
    const f = raw.features.find((g) => g.kind === 'stadium' && g.name === st.name);
    if (!f) throw new Error(`${st.name}: not in the data, run with --fetch`);
    return f;
  });
  const centre = (ps: readonly Point[]): Point => [
    ps.reduce((sum, p) => sum + p[0], 0) / ps.length,
    ps.reduce((sum, p) => sum + p[1], 0) / ps.length,
  ];
  const stadiumsReal = stadiumFeatures.map(real);
  // A stadium's own grandstands, when it has enough of them, outline its bowl.
  const stadiums = stadiumsReal.map((ring) => {
    const own = raw.features
      .filter((f) => f.kind === 'grandstand')
      .map(real)
      .filter((ps) => insidePolygon(centre(ps), ring));
    const outline = own.length >= 3 ? convexHull(own.flat()) : ring;
    return outline.map((p) => toWorld(p));
  });
  const inStadium = (ps: readonly Point[]): boolean =>
    stadiumsReal.some((ring) => insidePolygon(centre(ps), ring));

  // Grandstands: real footprints beside the track; on the pit side, beyond the pit lane. Those of a
  // stadium face its field: its bowl draws them.
  const besideLane = (ps: readonly Point[]): boolean =>
    ps.map((p) => relative(p)).some((r) => Math.sign(r.lateral) === laneSide && inLaneSpan(r.at));
  const stands = raw.features
    .filter((f) => f.kind === 'grandstand')
    .map((f) => ({ name: f.name || 'Tribuna', points: real(f) }))
    .filter((f) => length(f.points) / 2 >= MIN_STAND)
    .filter(
      (f) =>
        Math.min(...f.points.map((p) => relative(p).edgeGap)) < (circuit.standReach ?? MAX_REACH),
    )
    .filter((f) => !inStadium(f.points) && !(circuit.notStands ?? []).includes(f.name))
    .map((f) => ({
      name: f.name,
      footprint: place(f.points, besideLane(f.points) ? laneOuter + 2 : MIN_GAP),
    }))
    .filter((f): f is { name: string; footprint: Spot[] } => f.footprint !== null);
  // Hand-placed ones (temporary stands are not in OSM), by the same rules.
  for (const hand of circuit.stands ?? []) {
    const index = Math.round(hand.at / profile.spacing);
    const side = hand.side === 'right' ? 1 : -1;
    const from = (index - hand.length / 2 / profile.spacing) / n;
    const to = (index + hand.length / 2 / profile.spacing) / n;
    const lane = side === laneSide && inLaneSpan(index / n);
    const near = lane ? laneOuter + 2 : MIN_GAP;
    const far = near + hand.depth * circuit.scale;
    const lap = (a: number): number => round((a + 1) % 1, 5);
    const footprint: Spot[] = [
      [lap(from), side * near],
      [lap(to), side * near],
      [lap(to), side * far],
      [lap(from), side * far],
      [lap(from), side * near],
    ];
    if (!footprint.every((spot) => clearOfWalls(spot, near))) {
      throw new Error(`${hand.name}: no room there`);
    }
    stands.push({ name: hand.name, footprint });
  }

  // Old town walls (by hand): their centreline right behind the barrier, a spot every WALL_STEP m.
  const cityWalls = (circuit.cityWalls ?? []).map((wall) => {
    const side = wall.side === 'right' ? 1 : -1;
    const thickness = WALL_THICKNESS * circuit.scale;
    const gap = WALL_GAP + thickness / 2;
    const steps = Math.max(1, Math.round((wall.to - wall.from) / WALL_STEP));
    const path: Spot[] = [];
    for (let k = 0; k <= steps; k++) {
      const at = wall.from + ((wall.to - wall.from) * k) / steps;
      path.push([round((at / profile.spacing / n + 1) % 1, 5), side * gap]);
    }
    if (!path.every((spot) => clearOfWalls(spot, gap)))
      throw new Error(`${wall.name}: no room there`);
    // Its footprint, for the town to keep off: the path either side by half its thickness.
    const half = thickness / 2;
    const footprint: Spot[] = [
      ...path.map(([at]): Spot => [at, side * (gap - half)]),
      ...[...path].reverse().map(([at]): Spot => [at, side * (gap + half)]),
    ];
    return { name: wall.name, height: wall.height, thickness: round(thickness), path, footprint };
  });

  // The places of the circuit's own props: footprints, or single points, in game coordinates.
  const places = Object.entries(circuit.places ?? {}).map(([name, where]) => {
    if (typeof where === 'object' && !('relation' in where)) {
      return { name, ring: [toWorld(toProfile(where))] };
    }
    const f = raw.features.find((g) => g.kind === 'place' && g.name === name);
    if (!f) throw new Error(`${name}: not in the data, run with --fetch`);
    const points = f.points.map((p) => toWorld(toProfile(p)));
    const [first, last] = [f.points[0]!, f.points[f.points.length - 1]!];
    // An open way is a line (a stretch of town walls): kept whole, and nothing stands inside it.
    if (first[0] !== last[0] || first[1] !== last[1]) return { name, ring: points, line: true };
    const ring = simplify(points.slice(0, -1), SIMPLIFY);
    const gap = circuit.cityGap ?? CITY_GAP;
    return { name, ring: (circuit.cityTrims && trimmed(track, ring, gap)) || ring };
  });
  const footprints = places
    .filter((p) => !('line' in p))
    .map((p) => p.ring)
    .filter((ring) => ring.length >= 3);

  // Woods: absolute, in game coordinates.
  const woods = raw.features
    .filter((f) => f.kind === 'wood' && f.points.length >= 4)
    .map((f) => f.points.map((p) => toWorld(toProfile(p))));

  // Grass and moats: absolute, in game coordinates.
  const moats = (circuit.moats ?? []).map(({ level, ring }) => ({
    level,
    ring: ring.map((p) => toWorld(toProfile(p))),
  }));
  const lawns = [
    ...moats.map((m) => m.ring),
    ...(circuit.fields ?? []).map((ring) => ring.map((p) => toWorld(toProfile(p)))),
    ...raw.features
      .filter((f) => f.kind === 'lawn')
      .map((f) => simplify(f.points.map((p) => toWorld(toProfile(p))).slice(0, -1), SIMPLIFY))
      .filter((ring) => ring.length >= 3),
  ];

  // Where the road runs under the streets: shares of the lap, and the courts open down there.
  const dip = circuit.dip && {
    from: circuit.dip.marks[0]![0] / profile.length,
    to: circuit.dip.marks[circuit.dip.marks.length - 1]![0] / profile.length,
    courts: circuit.dip.courts.map((ring) => ring.map((p) => toWorld(toProfile(p)))),
  };

  const surroundings = circuit.surroundings
    ? parkLayers(
        raw,
        track,
        (p) => toWorld(toProfile(p)),
        [
          ...[...stands.map((st) => st.footprint), ...pitBuildings, pitLane].map((f) =>
            f.map((spot) => fromSpot(track, spot)),
          ),
          ...stadiums,
          ...footprints,
        ],
        (PIT_LANE_WIDTH * circuit.scale) / 2 + GARAGE_DEPTH * circuit.scale + 2,
        circuit.surroundings.reach * circuit.scale,
        circuit.surroundings.domes,
      )
    : null;
  // North in game coordinates (the backdrop is placed by bearing).
  const [lat, lon] = raw.features[0]!.points[0]!;
  const origin = toWorld(toProfile([lat, lon]));
  const up = toWorld(toProfile([lat + 0.001, lon]));
  const north = [up[0] - origin[0], up[1] - origin[1]].map(
    (v) => v / Math.hypot(up[0] - origin[0], up[1] - origin[1]),
  );

  const oval = ovalPieces(
    raw.features
      .filter((f) => f.kind === 'raceway' && OVAL.test(f.name))
      .map((f) => f.points.map((p) => toWorld(toProfile(p)))),
    track,
    (OVAL_WIDTH * circuit.scale) / 2,
  );

  // Several tunnels (Madrid's two under the motorway, Monaco's): each one's span; those built over
  // where the road goes under their buildings in the game, its bends being its own.
  const tunnelWays = joined(raw.features.filter((f) => f.kind === 'tunnel').map(real));
  const inGame = (p: Point): { readonly at: number } => {
    const [x, z] = toWorld(p);
    return { at: locateOnTrack(track, vec2(x, z)).distance / track.length };
  };
  const tunnelSpans = tunnelWays
    .map((ps) => tunnelSpan(ps, circuit.tunnelsBuiltOver ? inGame : relative)!)
    .sort((a, b) => a.from - b.from);
  const tunnels = tunnelSpans.length > 1 ? tunnelSpans : [];
  const builtOver = tunnels.length === 0 || circuit.tunnelsBuiltOver ? tunnelSpans : [];
  /** The stretch of `t` open to the sea, if it is that tunnel. */
  const galleryOf = (t: TunnelSpan): string => {
    const open = circuit.tunnelGallery;
    if (!open || (t.to - t.from) * track.length < open.to) return '';
    const at = (d: number): number => round(t.from + d / track.length, 5);
    return `, gallery: { side: '${open.side}', from: ${at(open.from)}, to: ${at(open.to)} }`;
  };
  const town = circuit.town
    ? townLayers(
        tidied(raw, circuit),
        track,
        (p) => toWorld(toProfile(p)),
        [
          ...stands.map((st) => st.footprint),
          ...pitBuildings,
          pitLane,
          ...cityWalls.map((w) => w.footprint),
        ]
          .map((f) => f.map((spot) => fromSpot(track, spot)))
          .concat(circuit.tightPlaces ? [] : footprints),
        (PIT_LANE_WIDTH * circuit.scale) / 2 + GARAGE_DEPTH * circuit.scale + 2,
        builtOver,
        circuit.landmarks ?? [],
        circuit.townReach !== undefined ? circuit.townReach * circuit.scale : CITY_REACH,
        palmRowSpots(circuit.palmRows ?? [], profile.length),
        drivableLane,
        circuit.cityGap ?? CITY_GAP,
        circuit.treeGap ?? TREE_GAP,
        circuit.tightPlaces ? footprints : [],
        circuit.cityTrims ?? false,
        treeLineSpots(circuit.treeLines ?? []).map((p) => toWorld(toProfile(p))),
        roofsOf(circuit)?.map((p) => toWorld(toProfile(p))) ?? null,
      )
    : null;
  const shops = town ? shopsOf(raw, track, (p) => toWorld(toProfile(p)), town, footprints) : [];

  const pt = ([x, z]: readonly number[]): string => `vec2(${round(x!)}, ${round(z!)})`;
  const spots = (list: readonly Spot[]): string =>
    `[${list.map(([a, g]) => `[${a}, ${g}]`).join(', ')}]`;
  const lines = [
    `// Generated by 01_tools/openf1/scenery.ts from OpenStreetMap (© OpenStreetMap contributors, ODbL)`,
    `// — do not edit by hand: change the tool and re-run it (see 01_docs/themes.md).`,
    `import { vec2, type Vec2 } from '@altf1/shared';`,
    `import type { TrackSpot } from '../scenery/placement';`,
    ...(circuit.dip ? [`import type { SunkenStretch } from '../scenery/ground';`] : []),
    ...(circuit.shops ? [`import type { ShopFront } from '../scenery/shops';`] : []),
    ``,
    `/** ${circuit.name}'s real grandstands (OSM \`building=grandstand\`): footprints beside the track. */`,
    `export const ${circuit.constName}_STANDS: readonly {`,
    `  readonly name: string;`,
    `  readonly footprint: readonly TrackSpot[];`,
    `}[] = [`,
    ...stands.map(
      (s) => `  { name: ${JSON.stringify(s.name)}, footprint: ${spots(s.footprint)} },`,
    ),
    `];`,
    ``,
    `/** Pit lane centreline (decorative: behind the wall; drivable later), ${round(2 * laneHalf)} m wide. */`,
    `export const ${circuit.constName}_PIT_LANE: { readonly width: number; readonly path: readonly TrackSpot[] } = {`,
    `  width: ${round(2 * laneHalf)},`,
    `  path: ${spots(pitLane)},`,
    `};`,
    ``,
    `/** Pit buildings and garages along the pit lane: footprints. */`,
    `export const ${circuit.constName}_PIT_BUILDINGS: readonly (readonly TrackSpot[])[] = [`,
    ...pitBuildings.map((b) => `  ${spots(b)},`),
    `];`,
    ``,
    `/** Woods (OSM forest/wood): polygons on the ground. */`,
    `export const ${circuit.constName}_WOODS: readonly (readonly Vec2[])[] = [`,
    ...woods.map((w) => `  [${w.map(pt).join(', ')}],`),
    `];`,
    ``,
    `/**`,
    ` * The old high-speed oval: pieces of its centreline with the deck height (bridges over the GP`,
    ` * track) and bank angle (rad, the curve's outside raised) at each point; deck width in m.`,
    ` */`,
    `export const ${circuit.constName}_OVAL_WIDTH = ${round(OVAL_WIDTH * circuit.scale)};`,
    ``,
    `export const ${circuit.constName}_OVAL: readonly {`,
    `  readonly points: readonly Vec2[];`,
    `  readonly height: readonly number[];`,
    `  readonly bank: readonly number[];`,
    `}[] = [`,
    ...oval.map(
      (o) =>
        `  {\n    points: [${o.points.map(pt).join(', ')}],\n    height: [${o.height.map((h) => round(h)).join(', ')}],\n    bank: [${o.bank.map((b) => round(b, 3)).join(', ')}],\n  },`,
    ),
    `];`,
    ``,
    ...(circuit.stadiums
      ? [
          `/** Stadiums (${stadiumFeatures.map((f) => f.name).join(', ')}): their outlines (OSM). */`,
          `export const ${circuit.constName}_STADIUMS: readonly (readonly Vec2[])[] = [`,
          ...stadiums.map((ring) => `  [${ring.map(pt).join(', ')}],`),
          `];`,
          ``,
        ]
      : []),
    ...(tunnels.length > 0
      ? [
          `/** Its tunnels: the lap fractions each covers (driving order), and its roof's top (m)${circuit.tunnelGallery ? '; the stretch open to the sea' : ''}. */`,
          `export const ${circuit.constName}_TUNNELS: readonly {`,
          `  readonly from: number;`,
          `  readonly to: number;`,
          `  readonly height: number;`,
          ...(circuit.tunnelGallery
            ? [
                `  readonly gallery?: { readonly side: 'left' | 'right'; readonly from: number; readonly to: number };`,
              ]
            : []),
          `}[] = [`,
          ...tunnels.map(
            (t) => `  { from: ${t.from}, to: ${t.to}, height: ${TUNNEL_TOP}${galleryOf(t)} },`,
          ),
          `];`,
          ``,
        ]
      : []),
    ...(circuit.places
      ? [
          `/** Where the circuit's own props stand (${circuit.id}Props.ts): footprints or points (OSM). */`,
          `export const ${circuit.constName}_PLACES = {`,
          ...places.map(({ name, ring }) => `  ${name}: [${ring.map(pt).join(', ')}],`),
          `} as const satisfies Readonly<Record<string, readonly Vec2[]>>;`,
          ``,
          `/** North in game coordinates (unit). */`,
          `export const ${circuit.constName}_NORTH: Vec2 = vec2(${round(north[0]!, 3)}, ${round(north[1]!, 3)});`,
          ``,
        ]
      : []),
    ...(surroundings
      ? [
          `/** The park around: buildings (OSM, with heights; \`dome\`: drawn with one), lakes, north. */`,
          `export const ${circuit.constName}_SURROUNDINGS: {`,
          `  readonly buildings: readonly {`,
          `    readonly points: readonly Vec2[];`,
          `    readonly height: number;`,
          `    readonly base: number;`,
          `    readonly dome: boolean;`,
          `  }[];`,
          `  readonly lakes: readonly (readonly Vec2[])[];`,
          `  readonly north: Vec2;`,
          `} = {`,
          `  buildings: [`,
          ...surroundings.buildings.map(
            (b) =>
              `    { points: [${b.points.map(pt).join(', ')}], height: ${round(b.height)}, base: 0, dome: ${b.dome} },`,
          ),
          `  ],`,
          `  lakes: [`,
          ...surroundings.lakes.map((ring) => `    [${ring.map(pt).join(', ')}],`),
          `  ],`,
          `  north: vec2(${round(north[0]!, 3)}, ${round(north[1]!, 3)}),`,
          `};`,
          ``,
        ]
      : []),
    ...(town ? townLines(circuit.constName, town, pt) : []),
    ...(dip
      ? [
          ``,
          `/**`,
          ` * Where the road runs under the streets, from \`from\` to \`to\` (shares of the lap), and the`,
          ` * \`courts\` open to the sky down there, their ground at the road's own level.`,
          ` */`,
          `export const ${circuit.constName}_DIP = {`,
          `  from: ${round(dip.from, 5)},`,
          `  to: ${round(dip.to, 5)},`,
          `  courts: [`,
          ...dip.courts.map((ring) => `    [${ring.map(pt).join(', ')}],`),
          `  ],`,
          `} as const satisfies SunkenStretch;`,
          ``,
        ]
      : []),
    ...(circuit.lawns
      ? [
          ``,
          `/** Grass on the paved town: the moats, and OSM's parks, gardens and meadows. */`,
          `export const ${circuit.constName}_LAWNS: readonly (readonly Vec2[])[] = [`,
          ...lawns.map((ring) => `  [${ring.map(pt).join(', ')}],`),
          `];`,
          ``,
          `/** The dry moats under the town's walls: outlines, and the height of their bottom (m). */`,
          `export const ${circuit.constName}_MOATS: readonly {`,
          `  readonly level: number;`,
          `  readonly ring: readonly Vec2[];`,
          `}[] = [`,
          ...moats.map((m) => `  { level: ${m.level}, ring: [${m.ring.map(pt).join(', ')}] },`),
          `];`,
          ``,
        ]
      : []),
    ...(circuit.shops
      ? [
          ``,
          `/** Shops, bars and banks beside the lap (OSM), on the fronts of their buildings. */`,
          `export const ${circuit.constName}_SHOPS: readonly ShopFront[] = [`,
          ...shops.map(
            (s) =>
              `  { name: ${JSON.stringify(s.name)}, trade: '${s.trade}', at: ${pt(s.at)}, ` +
              `yaw: ${round(s.yaw, 3)}, width: ${round(s.width, 2)}, room: ${round(s.room, 2)} },`,
          ),
          `];`,
          ``,
        ]
      : []),
    ...(circuit.cityWalls
      ? [
          ``,
          `/** Old town walls (placed by hand): centreline behind the barrier, height and thickness (m). */`,
          `export const ${circuit.constName}_CITY_WALLS: readonly {`,
          `  readonly name: string;`,
          `  readonly height: number;`,
          `  readonly thickness: number;`,
          `  readonly path: readonly TrackSpot[];`,
          `}[] = [`,
          ...cityWalls.map(
            (w) =>
              `  { name: ${JSON.stringify(w.name)}, height: ${w.height}, thickness: ${w.thickness}, path: ${spots(w.path)} },`,
          ),
          `];`,
          ``,
        ]
      : []),
  ];
  const file = join(
    dirname(fileURLToPath(import.meta.url)),
    `../../01_packages/client/src/view/themes/${circuit.id}Layout.ts`,
  );
  writeFileSync(file, lines.join('\n'));
  console.log(
    `${circuit.name} layout: ${stands.length} stands, pit lane ${pitLane.length} points ` +
      `(${laneSide > 0 ? 'right' : 'left'}), ${pitBuildings.length} pit buildings, ` +
      `${woods.length} woods, oval in ${oval.length} pieces` +
      (circuit.stadiums ? `, ${stadiums.length} stadiums` : '') +
      (surroundings
        ? `; park: ${surroundings.buildings.length} buildings ` +
          `(${surroundings.buildings.filter((b) => b.dome).length} domes), ` +
          `${surroundings.lakes.length} lakes`
        : '') +
      (town
        ? `; town: ${town.city.length} buildings (${town.city.filter((b) => b.base > 0).length} ` +
          `over the tunnel; landmarks: ${
            town.city
              .filter((b) => b.landmark)
              .map((b) => b.landmark)
              .join(', ') || 'none'
          }), ${town.sea.length} sea and ${town.islands.length} island polygons, ` +
          `${town.piers.length} piers, ${town.pools.length} pools, ${town.palms.length} palms, ` +
          `tunnel ${town.tunnel ? `${town.tunnel.from}–${town.tunnel.to}` : 'none'}`
        : ''),
  );
}

/**
 * The longest run of consecutive points where every step a → b is `ok` (b's own check included),
 * by the summed `step` lengths.
 */
function longestRun<T>(
  points: readonly T[],
  ok: (a: T, b: T) => boolean,
  step: (a: T, b: T) => number,
): T[] {
  let best: T[] = points.slice(0, 1);
  let bestLength = 0;
  let run: T[] = points.slice(0, 1);
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    if (ok(points[i - 1]!, points[i]!)) {
      run.push(points[i]!);
      length += step(points[i - 1]!, points[i]!);
    } else {
      run = [points[i]!];
      length = 0;
    }
    if (length > bestLength) {
      best = [...run];
      bestLength = length;
    }
  }
  return best;
}

/** Where a track spot is on the ground (as the client's `fromTrack`). */
function fromSpot(track: Track, [at, gap]: Spot): Point {
  const samples = track.samples;
  const s =
    samples[
      ((Math.round(at * samples.length) % samples.length) + samples.length) % samples.length
    ]!;
  const i = ((Math.round(at * samples.length) % samples.length) + samples.length) % samples.length;
  const runoff = runoffAt(track, gap >= 0 ? 'right' : 'left', i);
  const offset = Math.sign(gap) * (s.halfWidth + runoff + Math.abs(gap));
  return [s.position.x + s.normal.x * offset, s.position.z + s.normal.z * offset];
}

/** A pit lane's located points with others between them, at most about LANE_CHECK m apart (game). */
function denser(located: readonly RealLocation[], lapLength: number): RealLocation[] {
  return located.flatMap((b, i) => {
    const a = located[i - 1];
    if (!a) return [b];
    const dAt = wrapped(b.at - a.at);
    const parts = Math.max(1, Math.ceil((Math.abs(dAt) * lapLength) / LANE_CHECK));
    return Array.from({ length: parts }, (_, k): RealLocation => {
      const f = (k + 1) / parts;
      return {
        ...b,
        at: (a.at + dAt * f + 1) % 1,
        edgeGap: a.edgeGap + (b.edgeGap - a.edgeGap) * f,
      };
    });
  });
}

/** Metres beyond the walls (negative: on the asphalt or the run-off). */
function clearance(track: Track, [x, z]: Point): number {
  return beyondWall(track, locateOnTrack(track, vec2(x, z)));
}

/** How far a located point is beyond its side's wall (the run-off's width changes along the lap). */
function beyondWall(track: Track, loc: TrackLocation): number {
  const side = loc.lateral >= 0 ? 'right' : 'left';
  return Math.abs(loc.lateral) - loc.halfWidth - runoffAt(track, side, loc.index);
}

/**
 * The pit garages (town circuits, or none in OSM) as a row of boxes `depth` deep (signed: towards the pit side),
 * `beyond` the pit lane's centreline where it runs, over its middle (the ends are entry and exit);
 * shallower where another stretch of the track is close behind, left out where none `fits`.
 */
function garageRow(
  pitLane: readonly Spot[],
  lapLength: number,
  beyond: number,
  depth: number,
  fits: (box: Spot[]) => boolean,
): Spot[][] {
  const lap = (a: number): number => round(((a % 1) + 1) % 1, 5);
  const first = pitLane[0]![0];
  const span = (((pitLane[pitLane.length - 1]![0] - first) % 1) + 1) % 1;
  const from = first + span * GARAGE_ENDS;
  const to = first + span * (1 - GARAGE_ENDS);
  const side = Math.sign(depth);
  const ahead = (at: number): number => (((at - first) % 1) + 1) % 1;
  /** The lane's farthest gap from the wall between a and b (lap fractions from `first`). */
  const laneGap = (a: number, b: number): number => {
    const inside = pitLane.filter(([at]) => ahead(at) >= a - first && ahead(at) <= b - first);
    const pool = inside.length > 0 ? inside : pitLane;
    return Math.max(...pool.map(([, g]) => Math.abs(g)));
  };
  const chunk = GARAGE_CHUNK / lapLength;
  const boxes: Spot[][] = [];
  for (let a = from; a < to - 1e-9; a += chunk) {
    const b = Math.min(to, a + chunk);
    const lane = laneGap(a, b);
    // Beyond the lane, as deep as there is room for (down to a third).
    const near = lane + beyond;
    for (let k = 0; k < 3; k++) {
      const back = near + (Math.abs(depth) * (3 - k)) / 3;
      const box: Spot[] = [
        [lap(a), round(side * near)],
        [lap(b), round(side * near)],
        [lap(b), round(side * back)],
        [lap(a), round(side * back)],
        [lap(a), round(side * near)],
      ];
      if (fits(box)) {
        boxes.push(box);
        break;
      }
    }
  }
  return boxes;
}

/** Ways that meet (an end within TUNNEL_JOIN m of the other's) as one list of points each. */
function joined(ways: readonly Point[][]): Point[][] {
  const near = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < TUNNEL_JOIN;
  return ways.reduce<Point[][]>((groups, way) => {
    const ends = [way[0]!, way[way.length - 1]!];
    const meets = (g: Point[]): boolean => g.some((p) => ends.some((e) => near(p, e)));
    return [...groups.filter((g) => !meets(g)), [...groups.filter(meets).flat(), ...way]];
  }, []);
}

/** The lap fractions a tunnel covers, in driving order. */
interface TunnelSpan {
  readonly from: number;
  readonly to: number;
}

/** The tunnel's lap fractions, from its real points; null without one. */
function tunnelSpan(
  points: readonly Point[],
  relative: (p: Point) => { readonly at: number },
): TunnelSpan | null {
  if (points.length === 0) return null;
  const ats = points.map((p) => relative(p).at).sort((a, b) => a - b);
  // The span is the circle minus its widest gap between consecutive points.
  let gapAfter = ats.length - 1;
  let widest = ats[0]! + 1 - ats[ats.length - 1]!;
  for (let i = 0; i + 1 < ats.length; i++) {
    if (ats[i + 1]! - ats[i]! > widest) {
      widest = ats[i + 1]! - ats[i]!;
      gapAfter = i;
    }
  }
  return { from: round(ats[(gapAfter + 1) % ats.length]!, 5), to: round(ats[gapAfter]!, 5) };
}

/** Whether lap fraction `at` is in `tunnel`, or within `reach` (a fraction) of its ends. */
function within({ from, to }: TunnelSpan, at: number, reach: number): boolean {
  const [first, last] = [from - reach, to + reach];
  return from <= to ? at >= first && at <= last : at >= first || at <= last;
}

interface Town {
  readonly city: {
    points: Point[];
    height: number;
    base: number;
    name: string;
    landmark: string;
    /** Under clay tiles, where the circuit knows (`roofs`). */
    tiled?: boolean;
  }[];
  readonly sea: Point[][];
  readonly islands: Point[][];
  readonly piers: { points: Point[]; area: boolean }[];
  readonly pools: Point[][];
  readonly palms: Point[];
  /** Its only tunnel; null with none, or with several (`tunnels`, apart). */
  readonly tunnel: TunnelSpan | null;
}

/**
 * A town circuit's layers in game coordinates. Buildings within `reach`, pushed out to `cityGap`
 * beyond the wall (the street canyon stays); dropped where they straddle the track, except over
 * the `tunnels` (they stand on their roofs) and where they'd stand on the stands, pits or pit lane
 * (`occupied` footprints, plus `laneReach` around their points) or on a `tight` one. The sea from the coastline
 * (OSM: land on the left) and the inland water, kept SEA_GAP beyond the wall; piers, pools and
 * trees clear of it, those along the streets' `treeLines` where OSM has none. With `tiles` (a point
 * in every building under clay tiles) each building says whether it is.
 */
function townLayers(
  raw: RawScenery,
  track: Track,
  toWorld: (p: readonly [number, number]) => Point,
  occupied: readonly Point[][],
  laneReach: number,
  tunnels: readonly TunnelSpan[],
  landmarks: readonly Landmark[],
  reach: number,
  palmSpots: readonly Spot[],
  drivableLane: readonly Point[],
  cityGap: number,
  treeGap: number,
  tight: readonly Point[][],
  trims: boolean,
  treeLines: readonly Point[],
  tiles: readonly Point[] | null,
): Town {
  const world = (f: SceneryFeature): Point[] => f.points.map((p) => toWorld(p));
  const loc = ([x, z]: Point) => locateOnTrack(track, vec2(x, z));
  const inTunnel = (distance: number): boolean =>
    tunnels.some((t) => within(t, distance / track.length, TUNNEL_REACH / track.length));
  /** Moves `p` out along the track's normal until it is `gap` beyond the wall. */
  const pushOut = (p: Point, gap: number): Point => {
    const l = loc(p);
    const missing = gap - beyondWall(track, l);
    if (missing <= 0) return p;
    const s = Math.sign(l.lateral) || 1;
    // The normal: the tangent turned right.
    return [p[0] - l.tangent.z * s * missing, p[1] + l.tangent.x * s * missing];
  };
  const road = track.samples.map((s): Point => [s.position.x, s.position.z]);
  const overTrack = (ring: readonly Point[]): boolean => {
    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    const [minX, maxX, minZ, maxZ] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...zs),
      Math.max(...zs),
    ];
    return road.some(
      (p) => p[0] >= minX && p[0] <= maxX && p[1] >= minZ && p[1] <= maxZ && insidePolygon(p, ring),
    );
  };
  const onOccupied = (p: Point): boolean =>
    occupied.some(
      (f) =>
        insidePolygon(p, f) || f.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < laneReach / 2),
    );

  // A landmark: the building of that name, or the one holding its POI.
  const pois = raw.features
    .filter((f) => f.kind === 'landmark')
    .map((f) => ({ name: f.name, at: world(f)[0]! }));
  const landmarkOf = (f: SceneryFeature, ring: readonly Point[]): string =>
    landmarks.find(
      (l) => l.name === f.name || pois.some((p) => p.name === l.name && insidePolygon(p.at, ring)),
    )?.kind ?? '';
  const centre = (ps: readonly Point[]): Point => [
    ps.reduce((sum, q) => sum + q[0], 0) / ps.length,
    ps.reduce((sum, q) => sum + q[1], 0) / ps.length,
  ];
  const city: Town['city'] = [];
  // Where each landmark's own building is, even when it is left out (beside the pits: the Flyer).
  const landmarkAt = new Map<string, Point>();
  for (const f of raw.features.filter((g) => g.kind === 'townBuilding')) {
    const ring = simplify(world(f).slice(0, -1), SIMPLIFY);
    if (ring.length < 3) continue;
    const landmark = landmarkOf(f, ring);
    if (landmark && !landmarkAt.has(f.name)) landmarkAt.set(f.name, centre(ring));
    const locs = ring.map(loc);
    if (!landmark && locs.every((l) => Math.abs(l.lateral) > reach)) continue;
    if (ring.some(onOccupied)) continue;
    if (tight.some((f) => insidePolygon(centre(ring), f) || insidePolygon(centre(f), ring)))
      continue;
    const near = locs.filter((l) => beyondWall(track, l) < cityGap);
    if (trims) {
      const left = trimmed(track, ring, cityGap);
      if (left && !left.some((p) => clearance(track, p) < cityGap / 4) && !overTrack(left)) {
        city.push({
          points: left,
          height: f.height ?? TOWN_HEIGHT,
          base: 0,
          name: f.name,
          landmark,
        });
      }
      continue;
    }
    const straddles =
      near.length > 0 && locs.some((l) => Math.sign(l.lateral) !== Math.sign(near[0]!.lateral));
    if (straddles) {
      // Over the tunnel it stands on the roof (the Fairmont); elsewhere it would block the track.
      if (near.every((l) => inTunnel(l.distance))) {
        city.push({
          points: ring,
          height: f.height ?? TOWN_HEIGHT,
          base: TUNNEL_TOP,
          name: f.name,
          landmark,
        });
      }
      continue;
    }
    const pushed = ring.map((p) => pushOut(p, cityGap));
    if (pushed.some((p) => clearance(track, p) < (cityGap * 2) / 3)) continue; // between two stretches
    // Over the track with every corner beyond the walls (a building bridging the road: Singapore's
    // Raffles Boulevard): it would stand on it.
    if (overTrack(pushed)) continue;
    // A wall cutting across a bend between two corners beyond it.
    if (resample([...pushed, pushed[0]!], 2).some((p) => clearance(track, p) < 0)) continue;
    city.push({ points: pushed, height: f.height ?? TOWN_HEIGHT, base: 0, name: f.name, landmark });
  }

  // A POI outside every footprint (they're simplified and pushed), or a landmark whose own
  // building was left out: the nearest building, else alone on its POI.
  for (const l of landmarks) {
    if (city.some((b) => b.landmark === l.kind)) continue;
    // A water landmark stands alone on its water's middle (never on a building beside it).
    const water = raw.features.find((f) => f.kind === 'water' && f.name === l.name);
    const poi = water
      ? { name: l.name, at: centre(world(water).slice(0, -1)) }
      : (pois.find((p) => p.name === l.name) ?? { name: l.name, at: landmarkAt.get(l.name) });
    if (!poi.at) continue;
    const near = water
      ? undefined
      : city
          .filter((b) => !b.landmark)
          .map((b) => ({
            b,
            d: Math.hypot(centre(b.points)[0] - poi.at![0], centre(b.points)[1] - poi.at![1]),
          }))
          .sort((x, y) => x.d - y.d)[0];
    if (near && near.d < LANDMARK_REACH) near.b.landmark = l.kind;
    else if (clearance(track, poi.at) > LANDMARK_REACH / 2) {
      // None near: the landmark stands alone on its POI (the Flyer's wheel), a small square base.
      const h = LANDMARK_REACH / 4;
      const [x, z] = poi.at;
      city.push({
        points: [
          [x - h, z - h],
          [x + h, z - h],
          [x + h, z + h],
          [x - h, z + h],
        ],
        height: 0,
        base: 0,
        name: l.name,
        landmark: l.kind,
      });
    }
  }

  const bounds = trackBounds(track, SEA_REACH);
  const coast = seaPolygons(
    chain(raw.features.filter((f) => f.kind === 'coastline').map(world)),
    bounds,
  );
  // Inland water drawn as sea too: a bay closed by a barrage, a river (Singapore's Marina Bay).
  // Where the track crosses it on a bridge, cut into one piece per side: the water is drawn above
  // the asphalt, so it must never reach under the road.
  const inland = raw.features
    .filter((f) => f.kind === 'water' && f.points.length > 3)
    .flatMap((f) => splitAtTrack(resample([...world(f)], 5), loc, track.runoffWidth + SEA_GAP))
    .map((ring) => simplify(ring, SIMPLIFY))
    .filter((ring) => ring.length >= 3);
  const sea = [...coast.sea, ...inland];
  const { islands } = coast;
  const keepOff = (ring: Point[]): Point[] => resample(ring, 5).map((p) => pushOut(p, SEA_GAP));

  const clearBy =
    (gap: number) =>
    (ps: readonly Point[]): boolean =>
      ps.every((p) => clearance(track, p) >= gap);
  const piers = raw.features
    .filter((f) => f.kind === 'pier')
    .map((f) => {
      const points = world(f);
      const area =
        points.length > 3 &&
        f.points[0]![0] === f.points[f.points.length - 1]![0] &&
        f.points[0]![1] === f.points[f.points.length - 1]![1];
      return { points: area ? points.slice(0, -1) : points, area };
    })
    .filter((pier) => clearBy(WATERSIDE_GAP)(pier.points));
  const pools = raw.features
    .filter((f) => f.kind === 'pool' && f.points.length > 3)
    .map((f) => world(f).slice(0, -1))
    .filter(clearBy(WATERSIDE_GAP));
  const palms = raw.features
    .filter((f) => f.kind === 'tree')
    .map((f) => world(f)[0]!)
    .filter((p) => clearance(track, p) >= treeGap)
    .filter(
      (p) => ![...city.map((b) => b.points), ...tight].some((ring) => insidePolygon(p, ring)),
    );
  // The rows placed by hand: on land, off the buildings, stands and pits (the drivable lane too).
  const rowPalms = [
    ...palmSpots.map((spot) => fromSpot(track, spot)),
    ...treeLines.filter((p) => nearest(palms, p) >= TREE_LINE_GAP),
  ]
    .filter((p) => clearance(track, p) >= treeGap)
    .filter((p) => !onOccupied(p))
    .filter((p) => polylineDistance(p, drivableLane) >= laneReach / 2)
    .filter(
      (p) =>
        ![...sea, ...city.map((b) => b.points), ...(treeLines.length > 0 ? tight : [])].some(
          (ring) => insidePolygon(p, ring),
        ),
    );
  if (tiles) for (const b of city) b.tiled = tiles.some((p) => insidePolygon(p, b.points));

  return {
    city,
    sea: sea.map(keepOff),
    islands,
    piers,
    pools,
    palms: [...palms, ...rowPalms],
    tunnel: tunnels.length === 1 ? tunnels[0]! : null,
  };
}

/** The distance from `p` to the nearest of `points`. */
function nearest(points: readonly Point[], [x, z]: Point): number {
  return Math.min(...points.map(([a, b]) => Math.hypot(a - x, b - z)));
}

/** The trees of `lines`, [lat, lon]. */
function treeLineSpots(lines: readonly TreeLine[]): [number, number][] {
  return lines.flatMap(({ from, to, spacing }) => {
    const perLon = 111320 * Math.cos((from[0] * Math.PI) / 180);
    const length = Math.hypot((to[0] - from[0]) * 111132, (to[1] - from[1]) * perLon);
    const count = Math.max(1, Math.round(length / spacing));
    return Array.from({ length: count + 1 }, (_, i): [number, number] => [
      from[0] + ((to[0] - from[0]) * i) / count,
      from[1] + ((to[1] - from[1]) * i) / count,
    ]);
  });
}

/** `raw` without the trees and the doubled buildings the circuit leaves out. */
function tidied(raw: RawScenery, { withoutTrees, singleBuildings }: CircuitConfig): RawScenery {
  if (!withoutTrees && !singleBuildings) return raw;
  const buildings = raw.features.filter((f) => f.kind === 'townBuilding' && f.points.length > 3);
  /** Most of it lies under a building as tall, or taller: of two alike, the first stays. */
  const doubled = (f: SceneryFeature): boolean =>
    buildings.some((g) => {
      const [own, other] = [f.height ?? TOWN_HEIGHT, g.height ?? TOWN_HEIGHT];
      if (f === g || own > other || coveredBy(f.points, g.points) <= 0.5) return false;
      return (
        own < other ||
        coveredBy(g.points, f.points) <= 0.5 ||
        buildings.indexOf(g) < buildings.indexOf(f)
      );
    });
  const out = new Set(singleBuildings ? buildings.filter(doubled) : []);
  const felled = (f: SceneryFeature): boolean =>
    f.kind === 'tree' &&
    (withoutTrees ?? []).some(
      ([lat, lon]) =>
        Math.abs(f.points[0]![0] - lat) < TREE_MATCH &&
        Math.abs(f.points[0]![1] - lon) < TREE_MATCH,
    );
  return { ...raw, features: raw.features.filter((f) => !out.has(f) && !felled(f)) };
}

/** The share of `ring` that lies in `other`, on a grid of points. */
function coveredBy(ring: readonly Point[], other: readonly Point[]): number {
  const box = (ps: readonly Point[]): [number, number, number, number] => {
    const [us, vs] = [ps.map((p) => p[0]), ps.map((p) => p[1])];
    return [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  };
  const [u0, u1, v0, v1] = box(ring);
  const [a0, a1, b0, b1] = box(other);
  if (u1 < a0 || a1 < u0 || v1 < b0 || b1 < v0) return 0;
  const steps = Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20);
  const own = steps
    .flatMap((u) => steps.map((v): Point => [u0 + (u1 - u0) * u, v0 + (v1 - v0) * v]))
    .filter((p) => insidePolygon(p, ring));
  return own.filter((p) => insidePolygon(p, other)).length / Math.max(1, own.length);
}

/** The points in the buildings under clay tiles (`roofs`: data/<id>.roofs.json); null: not known. */
function roofsOf({ id, roofs }: CircuitConfig): readonly [number, number][] | null {
  return roofs ? readJson<{ tiles: [number, number][] }>(roofsPath(id)).tiles : null;
}

/**
 * `ring` cut back along the wall, `gap` beyond it, on the side of the road most of it is on; null
 * when nothing worth building is left.
 */
function trimmed(track: Track, ring: readonly Point[], gap: number): Point[] | null {
  const fine = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / TRIM_STEP));
    return Array.from({ length: count }, (_, k): Point => {
      const f = k / count;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    });
  });
  const locs = fine.map(([x, z]) => locateOnTrack(track, vec2(x, z)));
  const side = locs.reduce((sum, l) => sum + Math.sign(l.lateral), 0) >= 0 ? 1 : -1;
  const cut = fine.map((p, i): Point => {
    const l = locs[i]!;
    // Beyond the wall of its own side, also from across the middle of the road.
    const beyond = beyondWall(track, { ...l, lateral: side * 1e-6 }) + side * l.lateral;
    const missing = gap - beyond;
    if (missing <= 0) return p;
    return [p[0] - l.tangent.z * side * missing, p[1] + l.tangent.x * side * missing];
  });
  const left = simplify(cut, TRIM_TOLERANCE);
  const area = left.reduce((sum, [x, z], i) => {
    const [bx, bz] = left[(i + 1) % left.length]!;
    return sum + (x * bz - bx * z) / 2;
  }, 0);
  return left.length >= 3 && Math.abs(area) >= TRIM_AREA ? left : null;
}

/** The circuit's shops (`CircuitConfig.shops`) on the fronts of the `town` and of its own props. */
function shopsOf(
  raw: RawScenery,
  track: Track,
  toWorld: (p: readonly [number, number]) => Point,
  town: Town,
  footprints: readonly Point[][],
): ShopFront[] {
  if (!circuit.shops) return [];
  const { without = [], extra = [], named = {}, bare = [], fill = [] } = circuit.shops;
  const bares = bare.map(toWorld);
  const found = raw.features
    .filter((f) => f.kind === 'shop' && !without.includes(f.name))
    .map((f): Shop => ({
      name: named[f.name] ?? f.name,
      trade: f.trade!,
      at: toWorld(f.points[0]!),
    }));
  const fronts = shopFronts(
    [...extra.map((s): Shop => ({ ...s, at: toWorld(s.at) })), ...found],
    [...town.city.map((b) => b.points), ...footprints],
    track.samples.map((s): Point => [s.position.x, s.position.z]),
    (p) => clearance(track, p),
    ([x, z]) => {
      const { distance, lateral } = locateOnTrack(track, vec2(x, z));
      return (
        Math.abs(lateral) < FILL_REACH &&
        fill.some(([from, to]) => distance > from && distance < to)
      );
    },
    (ring) => bares.some((p) => insidePolygon(p, ring)),
  );
  const nameless = fronts.filter((f) => f.name === '').length;
  console.log(
    `  ${fronts.length - nameless} shop fronts of ${found.length + extra.length} shops nearby, ` +
      `${nameless} windows without a name between them`,
  );
  return fronts;
}

/** Distance from `p` to the polyline `line` (Infinity when it has no segment). */
function polylineDistance([x, z]: Point, line: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len2));
    best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
  }
  return best;
}

/** The spots of the palms in rows (`palmRows`), from real metres to lap fractions. */
function palmRowSpots(rows: readonly PalmRow[], lapLength: number): Spot[] {
  return rows.flatMap((row) => {
    const span = (((row.to - row.from) % lapLength) + lapLength) % lapLength;
    const count = Math.floor(span / row.spacing) + 1;
    const sign = row.side === 'right' ? 1 : -1;
    return Array.from({ length: count }, (_, i): Spot => {
      const at = (row.from + i * row.spacing) / lapLength;
      return [round(((at % 1) + 1) % 1, 5), sign * row.gap];
    });
  });
}

/**
 * A park circuit's surroundings, absolute in game coordinates: its buildings within `reach` of the
 * centreline (simplified, with their heights; those named in `domes` get one) and its lakes, all at
 * least PARK_GAP beyond the walls and off the `occupied` footprints (stands, pits, stadiums).
 */
function parkLayers(
  raw: RawScenery,
  track: Track,
  toWorld: (p: readonly [number, number]) => Point,
  occupied: readonly Point[][],
  laneReach: number,
  reach: number,
  domes: readonly string[],
): {
  buildings: { points: Point[]; height: number; dome: boolean }[];
  lakes: Point[][];
} {
  const world = (f: SceneryFeature): Point[] => f.points.map((p) => toWorld(p));
  const clear = (ps: readonly Point[]): boolean => ps.every((p) => clearance(track, p) >= PARK_GAP);
  const onOccupied = (p: Point): boolean =>
    occupied.some(
      (f) =>
        insidePolygon(p, f) || f.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < laneReach / 2),
    );
  const buildings = raw.features
    .filter((f) => f.kind === 'building')
    .map((f) => ({ f, ring: simplify(world(f).slice(0, -1), SIMPLIFY) }))
    .filter(({ ring }) => ring.length >= 3)
    .filter(({ ring }) =>
      ring.some((p) => Math.abs(locateOnTrack(track, vec2(p[0], p[1])).lateral) < reach),
    )
    .filter(({ ring }) => clear(ring) && !ring.some(onOccupied))
    .map(({ f, ring }) => ({
      points: ring,
      height: f.height ?? PARK_HEIGHT,
      dome: domes.includes(f.name),
    }));
  const lakes = raw.features
    .filter((f) => f.kind === 'water' && f.points.length > 3)
    .map((f) => simplify(world(f).slice(0, -1), SIMPLIFY))
    .filter((ring) => ring.length >= 3 && clear(ring));
  return { buildings, lakes };
}

/** Convex hull of points (monotone chain), closed (first point repeated). */
function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (ps: readonly Point[]): Point[] => {
    const out: Point[] = [];
    for (const p of ps) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0)
        out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const hull = [...half(sorted), ...half([...sorted].reverse())];
  return [...hull, hull[0]!];
}

/** The town's generated exports (see `townLayers`). */
function townLines(constName: string, town: Town, pt: (p: readonly number[]) => string): string[] {
  const poly = (ps: readonly Point[]): string => `[${ps.map(pt).join(', ')}]`;
  return [
    `/** Town buildings (OSM, with heights): footprints, height and base (m; > 0: on the tunnel's roof). */`,
    `export const ${constName}_CITY: readonly {`,
    `  readonly points: readonly Vec2[];`,
    `  readonly height: number;`,
    `  readonly base: number;`,
    `  readonly name: string;`,
    `  /** Drawn with its own model (\`Landmark\` kinds in circuits.ts; empty: a plain building). */`,
    `  readonly landmark: string;`,
    ...(town.city.some((b) => b.tiled !== undefined)
      ? [`  /** Under clay tiles, or a flat roof. */`, `  readonly tiled: boolean;`]
      : []),
    `}[] = [`,
    ...town.city.map(
      (b) =>
        `  { points: ${poly(b.points)}, height: ${round(b.height)}, base: ${b.base}, ` +
        `name: ${JSON.stringify(b.name)}, landmark: ${JSON.stringify(b.landmark)}` +
        `${b.tiled === undefined ? '' : `, tiled: ${b.tiled}`} },`,
    ),
    `];`,
    ``,
    `/** The sea (from the OSM coastline), and land patches in it: polygons. */`,
    `export const ${constName}_SEA: readonly (readonly Vec2[])[] = [`,
    ...town.sea.map((ring) => `  ${poly(ring)},`),
    `];`,
    ``,
    `export const ${constName}_ISLANDS: readonly (readonly Vec2[])[] = [`,
    ...town.islands.map((ring) => `  ${poly(ring)},`),
    `];`,
    ``,
    `/** Piers and pontoons: walkways (lines) or decks (areas). */`,
    `export const ${constName}_PIERS: readonly { readonly points: readonly Vec2[]; readonly area: boolean }[] = [`,
    ...town.piers.map((p) => `  { points: ${poly(p.points)}, area: ${p.area} },`),
    `];`,
    ``,
    `/** Swimming pools: polygons. */`,
    `export const ${constName}_POOLS: readonly (readonly Vec2[])[] = [`,
    ...town.pools.map((ring) => `  ${poly(ring)},`),
    `];`,
    ``,
    `/** Trees of the streets and gardens (palms). */`,
    `export const ${constName}_PALMS: readonly Vec2[] = ${poly(town.palms)};`,
    ``,
    `/** The tunnel: lap fractions it covers (driving order), and its roof's top (m). */`,
    `export const ${constName}_TUNNEL: { readonly from: number; readonly to: number; readonly height: number } | null = ${
      town.tunnel
        ? `{ from: ${town.tunnel.from}, to: ${town.tunnel.to}, height: ${TUNNEL_TOP} }`
        : 'null'
    };`,
    ``,
  ];
}

/** The track's bounding box grown by `margin`. */
function trackBounds(track: Track, margin: number) {
  const xs = track.samples.map((s) => s.position.x);
  const zs = track.samples.map((s) => s.position.z);
  return {
    minX: Math.min(...xs) - margin,
    maxX: Math.max(...xs) + margin,
    minZ: Math.min(...zs) - margin,
    maxZ: Math.max(...zs) + margin,
  };
}

/**
 * Chains the oval's ways into lines, then keeps them as scenery: dropped where they run along the GP
 * track (shared straights), raised on a bridge where they cross it, banked in the curves.
 */
function ovalPieces(ways: Point[][], track: Track, halfDeck: number) {
  const lines = chain(ways).map((line) => resample(line, 5));
  const pieces: { points: Point[]; height: number[]; bank: number[] }[] = [];
  for (const line of lines) {
    const inside = line.map(([x, z]) => {
      const loc = locateOnTrack(track, vec2(x, z));
      return Math.abs(loc.lateral) < loc.halfWidth + track.runoffWidth + 4 ? loc : null;
    });
    // Along the track (shared) or across it (bridge)?
    const along = line.map((p, i) => {
      const loc = inside[i];
      if (!loc) return false;
      const q = line[Math.min(i + 1, line.length - 1)]!;
      const r = line[Math.max(i - 1, 0)]!;
      const dx = q[0] - r[0];
      const dz = q[1] - r[1];
      const cos = Math.abs(dx * loc.tangent.x + dz * loc.tangent.z) / Math.hypot(dx, dz);
      return cos > Math.cos((25 * Math.PI) / 180);
    });
    const crossing = line.map((_, i) => inside[i] !== null && !along[i]);
    const step = 5;
    const height = line.map((_, i) => {
      let nearest = Infinity;
      crossing.forEach((c, j) => {
        if (c) nearest = Math.min(nearest, Math.abs(i - j) * step);
      });
      return nearest === Infinity
        ? 0
        : BRIDGE_HEIGHT * Math.max(0, Math.min(1, 1 - (nearest - 20) / RAMP));
    });
    const bank = line.map((_, i) => {
      const a = line[Math.max(i - 4, 0)]!;
      const b = line[i]!;
      const c = line[Math.min(i + 4, line.length - 1)]!;
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
      const curvature = ab * bc * ca === 0 ? 0 : (2 * cross) / (ab * bc * ca);
      return Math.min(MAX_BANK, Math.abs(curvature) * 150);
    });
    // Split where the oval runs along the GP track (that stretch is the track itself) and where,
    // on the ground, its deck would touch the GP track's walls.
    const touches = line.map(([x, z], i) => {
      if (height[i]! > 1) return false;
      const loc = locateOnTrack(track, vec2(x, z));
      return Math.abs(loc.lateral) < loc.halfWidth + track.runoffWidth + halfDeck + 2;
    });
    let current: { points: Point[]; height: number[]; bank: number[] } | null = null;
    line.forEach((p, i) => {
      if (along[i] || touches[i]) {
        current = null;
        return;
      }
      if (!current) {
        current = { points: [], height: [], bank: [] };
        pieces.push(current);
      }
      current.points.push(p);
      current.height.push(height[i]!);
      current.bank.push(bank[i]!);
    });
  }
  return pieces.filter((p) => p.points.length >= 4);
}

/**
 * The sea within `box`, from coastline lines in game coordinates. OSM draws the coastline with the
 * land on its left; the game's z = -y mirrors that, so here the water is on the left of the line
 * ((-dz, dx)), the inside of a positively oriented polygon. Lines are cut by the box and closed
 * along its edges (in that orientation); closed loops are lakes (positive) or islands (negative).
 */
function seaPolygons(
  lines: readonly Point[][],
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
): { sea: Point[][]; islands: Point[][] } {
  const w = box.maxX - box.minX;
  const h = box.maxZ - box.minZ;
  const perimeter = 2 * (w + h);
  const inside = ([x, z]: Point): boolean =>
    x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ;
  // Position along the box's edge, going round positively: top, right, bottom, left (x right, z down).
  const along = ([x, z]: Point): number => {
    const d = [z - box.minZ, box.maxX - x, box.maxZ - z, x - box.minX];
    const edge = d.indexOf(Math.min(...d));
    return [x - box.minX, w + (z - box.minZ), w + h + (box.maxX - x), 2 * w + h + (box.maxZ - z)][
      edge
    ]!;
  };
  const corners: [number, Point][] = [
    [0, [box.minX, box.minZ]],
    [w, [box.maxX, box.minZ]],
    [w + h, [box.maxX, box.maxZ]],
    [2 * w + h, [box.minX, box.maxZ]],
  ];
  /** Where segment a → b leaves (or enters) the box. */
  const crossing = (a: Point, b: Point): Point => {
    let t = 1;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    for (const [edge, d, v] of [
      [box.minX, dx, a[0]],
      [box.maxX, dx, a[0]],
    ] as const) {
      if (d !== 0) {
        const s = (edge - v) / d;
        if (s >= 0 && s <= 1 && (inside(a) ? s < t : true)) t = Math.min(t, s);
      }
    }
    for (const [edge, d, v] of [
      [box.minZ, dz, a[1]],
      [box.maxZ, dz, a[1]],
    ] as const) {
      if (d !== 0) {
        const s = (edge - v) / d;
        if (s >= 0 && s <= 1) t = Math.min(t, s);
      }
    }
    return [a[0] + dx * t, a[1] + dz * t];
  };
  const area = (ring: readonly Point[]): number =>
    ring.reduce((sum, p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2;

  const pieces: { points: Point[]; from: number; to: number }[] = [];
  const sea: Point[][] = [];
  const islands: Point[][] = [];
  for (const line of lines) {
    const closed =
      line.length > 3 &&
      Math.hypot(line[0]![0] - line[line.length - 1]![0], line[0]![1] - line[line.length - 1]![1]) <
        3;
    if (closed && line.every(inside)) {
      (area(line) > 0 ? sea : islands).push(line.slice(0, -1));
      continue;
    }
    // The runs of the line inside the box, each from the box's edge to its edge.
    let run: Point[] | null = null;
    line.forEach((p, i) => {
      const prev = line[i - 1];
      if (inside(p)) {
        if (!run) {
          // Entering (or starting inside: the coastline data ends there; joined straight to the edge).
          run = prev ? [crossing(p, prev)] : [];
          if (!prev) run.push(nearestEdge(p, box));
        }
        run.push(p);
      } else if (run) {
        run.push(crossing(prev!, p));
        pieces.push({ points: run, from: along(run[0]!), to: along(run[run.length - 1]!) });
        run = null;
      }
    });
    if (run) {
      const r: Point[] = run;
      r.push(nearestEdge(r[r.length - 1]!, box));
      pieces.push({ points: r, from: along(r[0]!), to: along(r[r.length - 1]!) });
    }
  }
  // Chain the pieces: after one ends, go round the box positively to the next one's start.
  const used = new Set<number>();
  pieces.forEach((start, k) => {
    if (used.has(k)) return;
    used.add(k);
    const ring: Point[] = [...start.points];
    let at = start.to;
    for (;;) {
      let next = k;
      let best = (start.from - at + perimeter) % perimeter;
      pieces.forEach((p, j) => {
        if (used.has(j)) return;
        const d = (p.from - at + perimeter) % perimeter;
        if (d < best) {
          best = d;
          next = j;
        }
      });
      // The box's corners passed on the way, in order.
      const ahead = (c: number): number => (c - at + perimeter) % perimeter;
      corners
        .filter(([c]) => ahead(c) > 0 && ahead(c) < best)
        .sort(([a], [b]) => ahead(a) - ahead(b))
        .forEach(([, point]) => ring.push(point));
      if (next === k) break;
      used.add(next);
      ring.push(...pieces[next]!.points);
      at = pieces[next]!.to;
    }
    sea.push(ring);
  });
  return { sea, islands };
}

/** The point of the box's edge nearest to `p`. */
function nearestEdge(
  [x, z]: Point,
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
): Point {
  const d = [z - box.minZ, box.maxX - x, box.maxZ - z, x - box.minX];
  const edge = d.indexOf(Math.min(...d));
  return (
    [
      [x, box.minZ],
      [box.maxX, z],
      [x, box.maxZ],
      [box.minX, z],
    ] as Point[]
  )[edge]!;
}

/** Douglas–Peucker simplification of a closed ring (keeps points off the straight by > `tol`). */
function simplify(ring: readonly Point[], tol: number): Point[] {
  if (ring.length <= 4) return [...ring];
  const keep = new Array<boolean>(ring.length).fill(false);
  const far = (a: number, b: number): void => {
    let worst = -1;
    let at = -1;
    const [ax, az] = ring[a]!;
    const [bx, bz] = ring[b]!;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    for (let i = a + 1; i < b; i++) {
      const [px, pz] = ring[i]!;
      const d = Math.abs((bx - ax) * (az - pz) - (ax - px) * (bz - az)) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tol) {
      keep[at] = true;
      far(a, at);
      far(at, b);
    }
  };
  keep[0] = true;
  const mid = Math.floor(ring.length / 2);
  keep[mid] = true;
  far(0, mid);
  far(mid, ring.length - 1);
  keep[ring.length - 1] = true;
  return ring.filter((_, i) => keep[i]);
}

/**
 * A ring cut where the track crosses it (consecutive points on opposite sides, near the road):
 * one ring per run of points on the same side, each closed along that side of the track. A ring
 * the track never crosses comes back whole.
 */
function splitAtTrack(
  ring: readonly Point[],
  loc: (p: Point) => { lateral: number; halfWidth: number },
  margin: number,
): Point[][] {
  const side = (p: Point): number => Math.sign(loc(p).lateral) || 1;
  const near = (p: Point): boolean => {
    const l = loc(p);
    return Math.abs(l.lateral) < l.halfWidth + margin + 10;
  };
  const n = ring.length;
  const cuts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    if (side(a) !== side(b) && (near(a) || near(b))) cuts.push(i + 1);
  }
  if (cuts.length < 2) return [[...ring]];
  // Runs between cuts, the last one wrapping round to the first cut.
  const runs: Point[][] = [];
  for (let k = 0; k < cuts.length; k++) {
    const from = cuts[k]!;
    const to = cuts[(k + 1) % cuts.length]! + (k + 1 === cuts.length ? n : 0);
    const run: Point[] = [];
    for (let i = from; i < to; i++) run.push(ring[i % n]!);
    if (run.length >= 3) runs.push(run);
  }
  return runs;
}

/** Points every `step` m along an open polyline. */
function resample(line: readonly Point[], step: number): Point[] {
  const out: Point[] = [line[0]!];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = step - carry;
    while (at <= len) {
      out.push([a[0] + ((b[0] - a[0]) * at) / len, a[1] + ((b[1] - a[1]) * at) / len]);
      at += step;
    }
    carry = len - (at - step);
  }
  return out;
}

function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** A water area spanning more than SEA_AS_LAKE: a whole sea, not a lake. */
function wholeSea(ring: readonly (readonly [number, number])[]): boolean {
  const span = (k: 0 | 1): number =>
    Math.max(...ring.map((p) => p[k])) - Math.min(...ring.map((p) => p[k]));
  return span(0) > SEA_AS_LAKE || span(1) > SEA_AS_LAKE;
}
