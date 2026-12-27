/**
 * The real circuits we build from open data, and how each is adapted to the game.
 * Data: https://openf1.org (2025 qualifying: times, sectors, speed) and OpenStreetMap
 * (© OpenStreetMap contributors, ODbL: road centreline). Pipeline and meaning of every field: README.md and
 * 01_docs/circuits.md. After changing a field, re-run `layout` (and `calibrate` if the lap time may
 * have moved: scale, widths, run-off).
 */

import type { TrackSide } from '../../01_packages/shared/src/track/types.ts';
import { CIRCUITS_2026 } from './circuits2026.ts';
import { OWN_CIRCUITS } from './circuitsOwn.ts';
import type { ShopTrade } from './openf1.ts';
import { PHOTO, RUNOFFS, type RunoffMarks } from './runoffs.ts';

/** The real asphalt width at one point of the lap; eased to the next mark (see generate.ts). */
export interface WidthMark {
  /** Distance from the line along the profile's centreline (m, real scale). */
  readonly at: number;
  /** Real width (m). */
  readonly width: number;
  /** Where it is (real corner names). */
  readonly place: string;
  /** Published figure for this very spot; without it, an estimate within the published range. */
  readonly source?: string;
}

/**
 * A corner made sharper than the real one (owner's choice: one you must brake for). Our car turns
 * far tighter than an F1, so a real 90° corner with a round apex is nearly flat out on its wide
 * line. Rebuilt as its two legs, straight on from `span` m either side of the apex, joined by the
 * tightest arc the walls allow (see generate.ts). Fitted corner by corner so that none the real
 * pole lifts for is taken flat (difficulty.ts); a long one as two or three arcs.
 */
export interface SharpCorner {
  /** Distance of its apex from the line along the profile's centreline (m, real scale). */
  readonly at: number;
  readonly place: string;
  /** How far either side of the apex the corner starts and ends (m, real scale). */
  readonly span: number;
  /**
   * The arc's radius (m, game scale), when wider than the tightest the walls allow (the default):
   * a corner you must brake for, but only a little (Jeddah's turn 4).
   */
  readonly radius?: number;
  /**
   * The corner's vertex pushed this much further out (m, game scale), its legs turning a little
   * towards it first: a fast kink the real cars must lift for turns too little to need it in the
   * game at any radius (Hungaroring's turn 4). Default 0.
   */
  readonly push?: number;
}

/**
 * A banked corner over `length` m round `at` (real m along the profile's centreline), its ramps
 * included: the tilt across the road from its inside edge (`bottom`) to its outside one (`top`),
 * in degrees. See 01_docs/track.md#banking.
 */
export interface BankedCornerConfig {
  readonly at: number;
  readonly length: number;
  readonly inside: 'left' | 'right';
  readonly bottom: number;
  readonly top: number;
  readonly place: string;
  readonly source: string;
}

/** A grandstand placed by hand (temporary stands are not in OSM). Real metres. */
export interface HandStand {
  readonly name: string;
  /** Distance of its middle from the line along the profile's centreline. */
  readonly at: number;
  readonly length: number;
  readonly depth: number;
  /** Side of the track, seen driving. */
  readonly side: 'left' | 'right';
}

/**
 * A landmark drawn with its own model: the OSM building of that name, or holding a POI of it, or a
 * water area of that name (drawn on its middle: the Fountains of Bellagio). Never left out for
 * being far: with `osmWay` (a building) or `osmNode` (a POI) it is fetched wherever it is and
 * found by its id, whatever OSM names it (Las Vegas's Stratosphere, 2.5 km away; Jeddah's Tower and
 * King Fahd's Fountain, 10–13 km away, named in Arabic).
 */
export interface Landmark {
  readonly name: string;
  readonly kind:
    | 'casino'
    | 'chapel'
    | 'flyer'
    | 'sands'
    | 'durian'
    | 'sphere'
    | 'eiffel'
    | 'fountains'
    | 'strat'
    | 'flame'
    | 'maiden'
    | 'government'
    | 'carpet'
    | 'jeddahTower'
    | 'kingFahd';
  readonly osmWay?: number;
  readonly osmNode?: number;
}

/**
 * Palms in a row along the track, `gap` m (game) beyond the wall on `side`, every `spacing` m
 * (real) from `from` to `to` (real m along the profile from the line; may wrap over it): where OSM
 * maps no trees (Jeddah's Corniche). Never in the water, a building, a stand or the pits.
 */
export interface PalmRow {
  readonly from: number;
  readonly to: number;
  readonly side: 'left' | 'right';
  readonly gap: number;
  readonly spacing: number;
}

/**
 * The circuit's own OSM ways, where no `type=circuit` relation groups them (Jeddah's): the lap's
 * ways (the F1 layout only: not the other series' variants) and the pit lane's.
 */
export interface OsmWays {
  readonly track: readonly number[];
  readonly pitLane: readonly number[];
}

/**
 * A lap of our own on a town's real streets (Piacenza), where nobody ever raced: no pole, no OSM
 * relation, no pit lane. Its shape is the road's middle traced on aerial photographs
 * (`data/<id>.trace.json`), its size the real one (`scale` 1). Real m from the line.
 */
export interface OwnLap {
  readonly sectorStarts: readonly [number, number];
  /** Where its pit lane runs beside the track, `out` m beyond the asphalt; eased in and out. */
  readonly pitLane: {
    readonly from: number;
    readonly to: number;
    readonly side: TrackSide;
    readonly out: number;
  };
}

/**
 * A dry moat under a town's walls (Piacenza's), too narrow for the DEM: the ground drawn inside
 * `ring` ([lat, lon]) lies `level` m above sea level, and is grass (`lawns`).
 */
export interface Moat {
  readonly place: string;
  readonly level: number;
  readonly ring: readonly (readonly [lat: number, lon: number])[];
}

/**
 * Old town walls placed by hand along the track, right behind its barrier (OSM maps few of them:
 * Baku's Icherisheher, beside the castle section). Real metres.
 */
export interface HandWall {
  readonly name: string;
  /** Distances of its ends from the line along the profile's centreline. */
  readonly from: number;
  readonly to: number;
  /** Side of the track, seen driving. */
  readonly side: 'left' | 'right';
  /** Its height to the top of the battlements. */
  readonly height: number;
}

/**
 * A stadium beside or around the track, drawn as a bowl of stands facing its field: along the
 * outline of its own OSM grandstands when it has three or more (they face the field, not the
 * track), else along its OSM outline.
 */
export interface Stadium {
  readonly name: string;
  /** Its OSM way: names change (Foro Sol is now Estadio GNP Seguros), ids don't. */
  readonly osmWay: number;
}

/** The town or park around a circuit that isn't a town circuit (Mexico City's sports park). */
export interface Surroundings {
  /** Buildings within this of the centreline are drawn, with their OSM heights (m, real). */
  readonly reach: number;
  /** OSM names of the buildings drawn with a dome (Palacio de los Deportes). */
  readonly domes: readonly string[];
}

export interface CircuitConfig {
  /** File name of the layout (`layouts/<id>.ts`) and of the data (`data/<id>.*`). */
  readonly id: string;
  /**
   * Heights from the profile, aligned on the land (`data/<id>.terrain.json`), in real metres (not
   * × `scale`: owner's choice after trying the real gradients, too much): Phase 3 (Monaco;
   * 01_docs/elevation.md).
   */
  readonly elevation?: boolean;
  /**
   * The land's heights (OpenTopoData dataset): EU-DEM 25 m by default (Europe only); SRTM 30 m
   * elsewhere (São Paulo). See terrain.ts.
   */
  readonly dem?: 'eudem25m' | 'srtm30m';
  /**
   * With elevation: the track's lowest point is this high (m above sea level) instead of the median
   * fit on the land (Monaco: the harbour front on its quay, owner's choice).
   */
  readonly lowestHeight?: number;
  /**
   * With elevation: one rise the pole lap's heights are too coarse for (Miami's chicane, on a bridge
   * over an access ramp): over this stretch the road runs level between its two ends, the
   * profile's own rise on top scaled so its highest point is `rise` m up (a published figure). The
   * ground stays level under it: it is a bridge (01_docs/elevation.md). Real m along the profile.
   */
  readonly crest?: {
    readonly from: number;
    readonly to: number;
    readonly rise: number;
    readonly place: string;
    readonly source: string;
  };
  /**
   * Where the circuit crosses over itself on a bridge (Suzuka): real m along the profile where its
   * lower and its upper road pass it, and how far above the lower one's surface the upper one's is
   * (m; the pole lap's heights are too coarse for it). The two roads are not pushed apart there
   * (`TrackDefinition.crossing`, 01_docs/track.md#crossings).
   */
  readonly crossing?: { readonly under: number; readonly over: number; readonly rise: number };
  /**
   * With elevation: the surface of the circuit's own sea (m above the oceans), when not 0: Baku's
   * Caspian, at -29 m (SRTM). Heights are then kept above it, where the sea is drawn (terrainOf).
   */
  readonly seaLevel?: number;
  /**
   * With elevation, inland and high up (Mexico City, Las Vegas): heights are measured from this one
   * (m above sea level), so what is drawn at 0 (far mountains) stands on the plain (terrainOf).
   */
  readonly datum?: number;
  /** Exported constant of the generated TrackDefinition, and its display name. */
  readonly constName: string;
  readonly name: string;
  /**
   * OpenF1 session key of the qualifying whose pole lap gives times, sectors and the lap's path;
   * none with `ownLap`.
   */
  readonly qualifying?: number;
  /** That qualifying's year, when not 2025 (Las Vegas: 2024). */
  readonly year?: number;
  /**
   * OpenStreetMap relation (type=circuit) whose centreline gives the exact road shape; or, where
   * OSM has none (Jeddah), `osmWays`; or `ownLap`: exactly one of the three.
   */
  readonly osmRelation?: number;
  readonly osmWays?: OsmWays;
  readonly ownLap?: OwnLap;
  /**
   * OSM's centreline is too far off the real road in the corners (up to 4 m at Jeddah): the shape is
   * the road's middle traced on aerial photographs instead (`data/<id>.trace.json`).
   */
  readonly traced?: boolean;
  /**
   * The pit lane's OSM ways, where the relation gives them no pit lane role: left out of it (Sakhir,
   * Zandvoort) or among the track's own ways (Spielberg, Yas Marina), from which they are taken out.
   */
  readonly pitLaneWays?: readonly number[];
  /** Published width range of the whole circuit (m), and where it comes from. */
  readonly widthRange: readonly [number, number];
  readonly widthSource: string;
  /** Real widths along the lap, sorted by `at`, each within `widthRange`. */
  readonly widths: readonly WidthMark[];

  // ---- Adaptation to the game ----
  /** Uniform scale of the real circuit, calibrated so the Hard bot laps in the real pole time. */
  readonly scale: number;
  /** Direction of the start straight seen from above (degrees, 0 = right, 90 = up): as in the PNG. */
  readonly lineDirection: number;
  readonly kerbs: 'corners' | 'everywhere';
  /**
   * Where its kerbs lie across the road's edge, when not `KERB_BAND`: Jeddah's as wide as the real
   * ones, inside the edge where its walls stand.
   */
  readonly kerbBand?: { readonly inset: number; readonly outset: number };
  /**
   * Its real kerbs, each from and to so many real metres from the line (Jeddah's, read off the
   * photographs); without, both sides of every corner.
   */
  readonly kerbStretches?: Readonly<Record<TrackSide, readonly (readonly [number, number])[]>>;
  /** The real pit lane speed limit (km/h; default 80, Monaco's 60): Phase 4, see pitLane.ts. */
  readonly pitSpeedLimit?: number;
  /**
   * How many times the pit lane's points are smoothed (default 4); more where the real lane bends
   * tighter than its walls allow (São Paulo's, round the inside of the Senna S).
   */
  readonly pitLaneSmoothing?: number;
  /**
   * The pit lane's heights: those of the track nearest each point, smoothed and never steeper than
   * this grade (São Paulo's: by the lap fraction they stepped and plunged). Default: the track's
   * height at each point's lap fraction. See pitLane.ts.
   */
  readonly pitLaneMaxGrade?: number;
  /**
   * OSM's lane is drawn this much too near the track (m, real): its points are taken as this much
   * further beyond the asphalt (Baku's, drawn on Neftchilar Avenue 5–10 m from the track's middle,
   * behind its wall in reality). Default 0.
   */
  readonly pitLaneOutset?: number;
  /**
   * Each real lane point is searched this far along the lap (m, real) round the previous one's
   * place (default 60: the lane keeps to one stretch where another runs close by, Monaco's pits).
   * Wider where the real lane cuts across a loop of the track: Silverstone's, straight on at Vale
   * across the inside of Club, 300 m along the lap. The scenery's lane is then checked clear of the
   * walls every few metres between its points, not only at their quarters (scenery.ts).
   */
  readonly pitLaneFollow?: number;
  /**
   * OSM draws the lane with few points (Suzuka's: 270 m from one to the next): its segments are
   * split every this many metres (real), so that it follows the track beside it. Default: as it is.
   */
  readonly pitLaneStep?: number;
  /**
   * OSM's lane is cut where it reaches this far along the lap (m, real, from the line), and rejoins
   * the track there: Spa's real exit rounds La Source's inside to
   * the run down to Eau Rouge, where the game's tighter hairpin leaves it no room. Default: the
   * whole lane.
   */
  readonly pitLaneEnd?: number;
  /**
   * The same at its start: OSM's lane is left out until this far along the lap (m, real, from the
   * line), and leaves the track there (Austin's rounds the inside of the last hairpin).
   */
  readonly pitLaneStart?: number;
  /**
   * The boxes `spacing` m apart, centred where the lane passes the start line, and the limiter only
   * `margin` m before the first and after the last (São Paulo's lane is 1350 m long). Default: the
   * limit lines where the lane is fully beside the track, the boxes over the garages or spread.
   * `shift`: centred this many metres past the line instead (Austin's, right after the last corner).
   */
  readonly pitBoxesAtLine?: {
    readonly spacing: number;
    readonly margin: number;
    readonly shift?: number;
  };
  /**
   * How far beyond where the real lane is clear of the track its entry and exit may still bend (m,
   * game; default 110). Less where the garages begin soon after them (Monaco's).
   */
  readonly pitMouthReach?: number;
  /**
   * The boxes `spacing` m apart (game), their middle beside this many metres along the lap (real), in
   * front of the real garages (Monaco's); the limit lines stay where the lane is beside the track.
   */
  readonly pitBoxRow?: { readonly middle: number; readonly spacing: number };
  /**
   * The garages stand between the track and the lane, facing away from the track (Monaco's, facing the
   * harbour), drawn by the circuit's own props: none in the scenery.
   */
  readonly pitGaragesInside?: boolean;
  /**
   * Where the garages are a row of boxes: they stand only from `from` to `to` (m, real, along the
   * profile's centreline from the line; may wrap over it), as the real pit building (Jeddah's, along
   * the start straight). Default: along the lane but for its ends.
   */
  readonly pitGarages?: { readonly from: number; readonly to: number };
  /**
   * The OSM pit buildings stand beyond the lane's outer edge beside them, not beyond its widest
   * anywhere (the default): Silverstone's lane swings 84 m out across Club's inside, and the Wing,
   * beyond that, stood on the other stretches.
   */
  readonly pitBuildingsByLane?: boolean;
  /** Corners made sharper than the real ones, sorted by `at`. */
  readonly sharpCorners?: readonly SharpCorner[];
  /** The real run-offs, side by side with the lap: surfaces and barriers (runoffs.ts). */
  readonly runoffs: RunoffMarks;
  /** Banked corners (Zandvoort's). */
  readonly banking?: readonly BankedCornerConfig[];

  // ---- Scenery (scenery.ts) ----
  /**
   * A town circuit: every building around with its height, the sea, piers, pools, trees and the
   * tunnel, from OSM (Monaco). See 01_docs/themes.md.
   */
  readonly town?: boolean;
  /**
   * The buildings over its several tunnels stand on their roofs (Monaco's Fairmont); left out: none
   * stands there (Madrid's, under the motorway).
   */
  readonly tunnelsBuiltOver?: boolean;
  /**
   * The tunnel open to the sea between columns on `side`, tiled across from it, its lamps along both
   * edges (Monaco's): from and to so many metres past its way in (game).
   */
  readonly tunnelGallery?: {
    readonly side: 'left' | 'right';
    readonly from: number;
    readonly to: number;
  };
  /** Grandstands placed by hand where OSM has none. */
  readonly stands?: readonly HandStand[];
  /**
   * Town circuits: buildings within this of the centreline are drawn (m, real; default 200), the
   * skyline beyond the track's own streets (Singapore's financial district across the bay).
   */
  readonly townReach?: number;
  /**
   * Town circuits: the buildings' least gap beyond the wall (m, game; default 1.5): less where the
   * streets are barely wider than the track (Piacenza's Corso).
   */
  readonly cityGap?: number;
  /**
   * Town circuits: a building reaching nearer the wall than `cityGap` is cut back along it, not left
   * out (streets narrower than the track: Piacenza's Via Croce).
   */
  readonly cityTrims?: boolean;
  /**
   * Town circuits: OSM's shops, bars and banks beside the lap, on the fronts of their buildings
   * (shops.ts), but for those named in `without`, and with `extra` ones OSM lacks.
   */
  readonly shops?: {
    readonly without?: readonly string[];
    readonly extra?: readonly {
      readonly name: string;
      readonly trade: ShopTrade;
      readonly at: readonly [lat: number, lon: number];
      readonly width?: number;
    }[];
    /** Another name for one of OSM's (as its sign has it). */
    readonly named?: Readonly<Record<string, string>>;
    /** Points inside buildings that have no shops, whatever OSM's points are nearest to (a church). */
    readonly bare?: readonly (readonly [lat: number, lon: number])[];
    /** Shopping streets, from m to m along the lap: windows without a name between OSM's shops. */
    readonly fill?: readonly (readonly [from: number, to: number])[];
  };
  /** Town circuits: buildings drawn with their own model. */
  readonly landmarks?: readonly Landmark[];
  /** Town circuits: palms in rows along the track, placed by hand (Jeddah's Corniche). */
  readonly palmRows?: readonly PalmRow[];
  /** Town circuits: old town walls along the track, placed by hand (Baku's). */
  readonly cityWalls?: readonly HandWall[];
  /** Stadiums beside or around the track (Mexico City's Foro Sol and ballpark). */
  readonly stadiums?: readonly Stadium[];
  /** Grandstands further than this beyond the real asphalt are left out (m, real; default 250). */
  readonly standReach?: number;
  /** OSM "grandstands" that aren't (by name). */
  readonly notStands?: readonly string[];
  /** Buildings, lakes and domes around a park circuit, and the volcanoes' bearing. */
  readonly surroundings?: Surroundings;
  /**
   * Town circuits: trees at least this far beyond the wall (m, game; default 4): less on a
   * promenade whose trees stand at the road's edge (Piacenza's Facsal).
   */
  readonly treeGap?: number;
  /** No water: OSM's lies out of sight (Piacenza: the whole Po, north of the town). */
  readonly dry?: boolean;
  /** Town circuits on paving: OSM's parks, gardens and meadows drawn as grass (Piacenza). */
  readonly lawns?: boolean;
  /** With `lawns`: more grass, where OSM maps none ([lat, lon] outlines). */
  readonly fields?: readonly (readonly (readonly [lat: number, lon: number])[])[];
  /** With `lawns` and elevation: the dry moats under the town's walls. */
  readonly moats?: readonly Moat[];
  /** A town building's height when OSM has none (m); default: a dense town's, 18. */
  readonly townHeight?: number;
  /** Instead of one height for all of them: likely ones between these two (Piacenza; scenery.ts). */
  readonly townHeights?: readonly [low: number, high: number];
  /**
   * Where the circuit's own props stand (scenery/props/<id>.ts, 01_docs/themes.md#props), by name: an
   * OSM way (a building: its footprint) or a point, [lat, lon]. Generated as `<ID>_PLACES`; the
   * buildings and stands there are left to the props.
   */
  readonly places?: Readonly<Record<string, number | readonly [lat: number, lon: number]>>;
  /**
   * Town circuits: only the buildings on the `places` themselves are left to the props, not their
   * neighbours too (Piacenza's palaces, wall to wall with the houses beside them).
   */
  readonly tightPlaces?: boolean;
}

/**
 * Kerb band of every real circuit (m across the edge): 1.5× the default (TRACK_RULES), owner's
 * choice. Real circuits have only normal kerbs (a little less grip), never the high kerbs that kick
 * the car (owner's rule).
 */
export const KERB_BAND = { inset: 0.9, outset: 1.5 } as const;

const MONZANET = 'monzanet.it: 10–12 m';
const CATALUNYA = 'motogp.com (12 m), gedlich-racing.com (12–14 m)';
/**
 * No published width for Mexico or São Paulo: measured on OSM's asphalt areas
 * (`area:highway=raceway`, traced from aerial imagery) across the centreline, the median of each
 * stretch (01_docs/circuits.md).
 */
const OSM_AREAS = 'OSM area:highway=raceway, measured across the centreline';
/**
 * No published widths for Singapore, and no asphalt areas in OSM: estimated from the lane counts of
 * the public roads it runs on (OSM `lanes` × 3.3 m, kept within 10–15 m); the purpose-built
 * stretches by the pits and the bay set by hand (01_docs/circuits.md).
 */
const OSM_LANES = 'OSM lanes × 3.3 m (within 10–15 m)';
/**
 * Baku: the published narrowest point (7.6 m, turn 8 by the castle walls); elsewhere estimated from
 * the city roads it runs on (Neftchilar and Azadliq Avenues the widest), within 7.6–15 m.
 */
const F1_BAKU = 'formula1.com: 7.6 m at turn 8, the narrowest';
const BAKU_WIDTHS = `${F1_BAKU}; elsewhere estimated from the roads it runs on`;
/** Lusail: the official figure, the same all round (MotoGP's circuit specs). */
const MOTOGP_LUSAIL = 'motogp.com circuit specs: 12 m';
const ILLMAN = 'kymillman.com, "Why overtaking is nearly impossible at the Monaco Grand Prix"';

const MONACO: CircuitConfig = {
  id: 'monaco',
  constName: 'MONACO',
  name: 'Monaco',
  qualifying: 9975,
  osmRelation: 148194,
  widthRange: [8, 12],
  widthSource: ILLMAN,
  widths: [
    { at: 0, width: 12, place: 'start/finish straight', source: ILLMAN },
    { at: 170, width: 10, place: 'Sainte Dévote' },
    { at: 450, width: 10, place: 'Beau Rivage' },
    { at: 750, width: 9.5, place: 'Massenet' },
    { at: 860, width: 10, place: 'Casino' },
    { at: 1090, width: 9.45, place: 'Mirabeau Haute', source: ILLMAN },
    { at: 1200, width: 9, place: 'Grand Hotel hairpin' },
    { at: 1300, width: 9, place: 'Mirabeau Bas' },
    { at: 1370, width: 8.87, place: 'Portier', source: ILLMAN },
    { at: 1700, width: 10, place: 'tunnel' },
    { at: 2000, width: 9.3, place: 'Nouvelle Chicane (turn-in)', source: ILLMAN },
    { at: 2100, width: 10.12, place: 'Nouvelle Chicane (exit)', source: ILLMAN },
    { at: 2290, width: 9, place: 'Tabac' },
    { at: 2480, width: 12, place: 'Piscine entry (turns 13–14)' },
    { at: 2650, width: 9, place: 'Piscine exit (turns 15–16)' },
    { at: 2840, width: 8, place: 'La Rascasse (narrowest, published minimum)' },
    { at: 2950, width: 9, place: 'Anthony Noghes' },
    { at: 3150, width: 12, place: 'start/finish straight', source: ILLMAN },
  ],
  scale: 1.0695,
  sharpCorners: [
    { at: 752, span: 40, radius: 32, push: 4, place: 'Massenet (turn 3)' },
    { at: 865, span: 30, radius: 22, push: 4, place: 'Casino (turn 4)' },
    { at: 1105, span: 26, radius: 14, place: 'Mirabeau Haute (turn 5)' },
    { at: 1375, span: 60, radius: 16, place: 'Portier (turn 8)' },
    { at: 2020, span: 15, place: 'the Nouvelle Chicane (turn 10)' },
    { at: 2060, span: 10, place: 'the Nouvelle Chicane (turn 11)' },
    { at: 2300, span: 40, radius: 26, push: 6, place: 'Tabac (turn 12)' },
    { at: 2861, span: 25, place: 'La Rascasse (turn 18)' },
  ],
  lineDirection: 80,
  runoffs: RUNOFFS.monaco,
  kerbs: 'corners',
  town: true,
  // Two: a passage under a building before Portier, and the tunnel proper, in under the Fairmont's
  // corner and out by the harbour (OSM; photographs).
  tunnelsBuiltOver: true,
  tunnelGallery: { side: 'left', from: 86, to: 366 },
  pitSpeedLimit: 60,
  // The FIA's plan of the 2024 pits: the garages between the start straight and the lane, facing the
  // harbour (props/monaco.ts).
  pitMouthReach: 20,
  pitLaneStep: 8,
  pitBoxRow: { middle: 3080, spacing: 20 },
  pitGaragesInside: true,
  // Phase 3: its real heights (01_docs/elevation.md). The harbour front (Tabac, Piscine) on its
  // quay, 2–3 m above the sea (owner's choice); the median fit put it at 8.5 m, the DEM's coast
  // cells mixing road and sea.
  elevation: true,
  lowestHeight: 2.5,
  // The harbour is on the left from Tabac to La Rascasse.
  stands: [
    { name: 'Tribune B (Casino)', at: 870, length: 50, depth: 10, side: 'left' },
    { name: 'Tribune K (Tabac)', at: 2390, length: 120, depth: 14, side: 'left' },
    { name: 'Tribune T (Piscine, Rascasse)', at: 2770, length: 110, depth: 18, side: 'left' },
  ],
  landmarks: [
    { name: 'Casino de Monte Carlo', kind: 'casino' },
    { name: 'Chapelle Sainte-Dévote', kind: 'chapel' },
  ],
};

export const CIRCUITS: readonly CircuitConfig[] = [
  {
    id: 'monza',
    constName: 'MONZA',
    name: 'Monza',
    qualifying: 9908,
    osmRelation: 284565,
    widthRange: [10, 12],
    widthSource: MONZANET,
    widths: [
      { at: 0, width: 12, place: 'Rettifilo di partenza (start straight)' },
      { at: 790, width: 12, place: 'braking for the Variante del Rettifilo' },
      { at: 945, width: 10, place: 'Variante del Rettifilo' },
      { at: 1300, width: 10.5, place: 'Curva Biassono (Curva Grande)', source: PHOTO },
      { at: 2120, width: 10, place: 'Variante della Roggia' },
      { at: 2530, width: 10, place: 'Lesmo 1' },
      { at: 2845, width: 10, place: 'Lesmo 2' },
      { at: 3300, width: 11, place: 'Curva del Serraglio' },
      { at: 3920, width: 10, place: 'Variante Ascari' },
      { at: 4400, width: 10, place: 'Rettifilo centrale (back straight)', source: PHOTO },
      { at: 4900, width: 10, place: 'Rettifilo centrale (back straight)', source: PHOTO },
      { at: 5150, width: 12, place: 'Curva Alboreto (Parabolica)' },
    ],
    scale: 0.8815,
    lineDirection: 180,
    runoffs: RUNOFFS.monza,
    sharpCorners: [
      { at: 884, span: 21, radius: 14, place: 'Variante del Rettifilo (turn 1)' },
      { at: 925, span: 21, radius: 13, place: 'Variante del Rettifilo (turn 2)' },
      { at: 2095, span: 22, radius: 18, place: 'Variante della Roggia (turn 4)' },
      { at: 2138, span: 22, radius: 18, place: 'Variante della Roggia (turn 5)' },
      { at: 2470, span: 60, radius: 23, place: 'Lesmo 1 (turn 6)' },
      { at: 2828, span: 40, radius: 23, push: 6, place: 'Lesmo 2 (turn 7)' },
      { at: 3889, span: 30, radius: 27, place: 'Variante Ascari (turn 8)' },
      { at: 3953, span: 30, radius: 27, place: 'Variante Ascari (turn 9)' },
      { at: 5085, span: 60, radius: 32, place: 'Curva Alboreto (Parabolica, turn 11)' },
    ],
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    kerbs: 'corners',
  },
  {
    id: 'barcelona',
    constName: 'BARCELONA',
    name: 'Barcelona',
    qualifying: 9967,
    osmRelation: 284540,
    widthRange: [12, 14],
    widthSource: CATALUNYA,
    widths: [
      { at: 0, width: 13, place: 'main straight', source: PHOTO },
      { at: 720, width: 13, place: 'braking for turn 1 (Elf)', source: PHOTO },
      { at: 850, width: 13, place: 'turns 1–2' },
      { at: 1200, width: 12, place: 'turn 3 (Renault)' },
      { at: 1700, width: 12, place: 'turn 4 (Repsol)' },
      { at: 2100, width: 12, place: 'turn 5 (Seat)' },
      { at: 2500, width: 12, place: 'turns 7–8' },
      { at: 2850, width: 12, place: 'turn 9 (Campsa)' },
      { at: 3200, width: 13, place: 'back straight' },
      { at: 3450, width: 12, place: 'turn 10 (La Caixa)' },
      { at: 3740, width: 12, place: 'turn 12 (Banc Sabadell)' },
      { at: 4000, width: 12, place: 'turn 13' },
      { at: 4300, width: 12, place: 'turn 14 (New Holland)' },
    ],
    scale: 0.9229,
    sharpCorners: [
      { at: 785, span: 24, radius: 27, place: 'Elf (turn 1, entry)' },
      { at: 835, span: 24, radius: 27, place: 'Elf (turn 1, exit)' },
      { at: 885, span: 24, radius: 27, place: 'turn 2' },
      { at: 1659, span: 43, radius: 32, place: 'Repsol (turn 4, entry)' },
      { at: 1749, span: 43, radius: 32, place: 'Repsol (turn 4, exit)' },
      { at: 2030, span: 57, radius: 16, place: 'Seat (turn 5, entry)' },
      { at: 2150, span: 57, radius: 16, place: 'Seat (turn 5, exit)' },
      { at: 2509, span: 60, radius: 27, place: 'turn 7' },
      { at: 3722, span: 21, radius: 16, push: 12, place: 'Banc Sabadell (turn 12, entry)' },
      { at: 3766, span: 21, radius: 16, push: 12, place: 'Banc Sabadell (turn 12, exit)' },
    ],
    lineDirection: 180,
    runoffs: RUNOFFS.barcelona,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    kerbs: 'corners',
  },
  MONACO,
  {
    id: 'mexico',
    constName: 'MEXICO',
    name: 'Mexico City',
    qualifying: 9873,
    osmRelation: 16251935,
    widthRange: [10.8, 15],
    widthSource: OSM_AREAS,
    widths: [
      { at: 0, width: 14.7, place: 'main straight (start line)', source: OSM_AREAS },
      { at: 300, width: 15, place: 'main straight (pit exit)', source: OSM_AREAS },
      { at: 600, width: 12.6, place: 'main straight', source: OSM_AREAS },
      { at: 900, width: 11.5, place: 'braking for turn 1', source: OSM_AREAS },
      { at: 1300, width: 11.3, place: 'turns 1–3', source: OSM_AREAS },
      { at: 1600, width: 10.8, place: 'straight to turn 4 (narrowest)', source: OSM_AREAS },
      { at: 2100, width: 12.1, place: 'turns 4–5', source: OSM_AREAS },
      { at: 2300, width: 11.5, place: 'turn 6', source: OSM_AREAS },
      { at: 2600, width: 11.6, place: 'esses, turns 7–8', source: OSM_AREAS },
      { at: 2900, width: 12.2, place: 'esses, turns 9–11', source: OSM_AREAS },
      { at: 3300, width: 12.4, place: 'straight to the stadium', source: OSM_AREAS },
      { at: 3600, width: 11.1, place: 'turn 12 (Foro Sol entry)', source: OSM_AREAS },
      { at: 3850, width: 11.7, place: 'Foro Sol, turns 13–15', source: OSM_AREAS },
      { at: 4000, width: 14.6, place: 'turns 16–17 (Peraltada exit)', source: OSM_AREAS },
      { at: 4200, width: 14.7, place: 'main straight', source: OSM_AREAS },
    ],
    scale: 0.9482,
    lineDirection: 20,
    runoffs: RUNOFFS.mexico,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    dem: 'srtm30m',
    datum: 2221,
    kerbs: 'corners',
    sharpCorners: [
      { at: 1185, span: 30, radius: 16, place: 'turn 1' },
      { at: 1248, span: 43, radius: 27, place: 'turn 2' },
      { at: 1338, span: 43, radius: 27, place: 'turn 3' },
      { at: 2020, span: 28, place: 'turn 4' },
      { at: 2092, span: 30, place: 'turn 5' },
      { at: 2172, span: 31, radius: 16, place: 'turn 6 (entry)' },
      { at: 2237, span: 31, radius: 16, place: 'turn 6 (middle)' },
      { at: 2302, span: 31, radius: 16, place: 'turn 6 (exit)' },
      { at: 2590, span: 40, radius: 23, push: 12, place: 'turn 7' },
      { at: 2954, span: 40, radius: 23, push: 12, place: 'turn 10' },
      { at: 3618, span: 25, place: 'turn 12 (into the stadium)' },
      { at: 3795, span: 28, place: 'turn 13 (Foro Sol)' },
      { at: 3982, span: 60, radius: 16, place: 'turn 16' },
    ],
    // Turns 12–16 run through the Foro Sol, in front of its stands; the ballpark stands in the infield.
    stadiums: [
      { name: 'Foro Sol', osmWay: 1315412542 },
      { name: 'Estadio Alfredo Harp Helú', osmWay: 827822088 },
    ],
    // OSM's other grandstands are the sports park's (pitches), up to 200 m away.
    standReach: 60,
    notStands: ['Gimnasio Constancio Córdoba Álvarez'],
    // The GP's temporary grandstands, on the outside of the corners (the pits are on the right).
    stands: [
      { name: 'Grada Curva 1', at: 1090, length: 140, depth: 16, side: 'left' },
      { name: 'Grada Curva 3', at: 1355, length: 70, depth: 14, side: 'left' },
      { name: 'Grada Curva 4', at: 1960, length: 80, depth: 14, side: 'right' },
      { name: 'Grada Curvas 5–6', at: 2170, length: 70, depth: 14, side: 'left' },
      { name: 'Grada Eses', at: 2700, length: 160, depth: 14, side: 'left' },
      { name: 'Grada Curva 12', at: 3560, length: 80, depth: 14, side: 'left' },
      { name: 'Grada Peraltada', at: 4120, length: 120, depth: 16, side: 'left' },
    ],
    surroundings: { reach: 500, domes: ['Palacio de los Deportes', 'Velódromo CNAR'] },
  },
  {
    id: 'singapore',
    constName: 'SINGAPORE',
    name: 'Singapore',
    qualifying: 9892,
    osmRelation: 421263,
    widthRange: [10, 15],
    widthSource: OSM_LANES,
    widths: [
      { at: 0, width: 14, place: 'start/finish straight (purpose-built)' },
      { at: 350, width: 13, place: 'turns 1–2 (purpose-built)' },
      { at: 600, width: 11, place: 'Republic Boulevard, turn 3', source: OSM_LANES },
      { at: 1000, width: 13.2, place: 'Raffles Boulevard', source: OSM_LANES },
      { at: 1100, width: 10, place: 'Raffles Boulevard, turn 5', source: OSM_LANES },
      { at: 1300, width: 15, place: 'Raffles Boulevard straight', source: OSM_LANES },
      { at: 1800, width: 13.2, place: 'Nicoll Highway, turn 7', source: OSM_LANES },
      { at: 2100, width: 15, place: 'Stamford Road', source: OSM_LANES },
      { at: 2200, width: 13.2, place: "Saint Andrew's Road", source: OSM_LANES },
      { at: 2400, width: 10, place: 'the Padang, Connaught Drive', source: OSM_LANES },
      { at: 2900, width: 10, place: 'Anderson Bridge (narrowest)', source: OSM_LANES },
      { at: 3050, width: 13.2, place: 'Esplanade Drive', source: OSM_LANES },
      { at: 3450, width: 11, place: 'turn 13 hairpin' },
      { at: 3620, width: 11, place: 'turn 13 hairpin (exit)' },
      { at: 3800, width: 13.2, place: 'Raffles Avenue, turn 14', source: OSM_LANES },
      { at: 4250, width: 10, place: 'Raffles Avenue, turn 16', source: OSM_LANES },
      { at: 4400, width: 11, place: 'Bay section (purpose-built)' },
      { at: 4700, width: 13.2, place: 'last corner, under the grandstand' },
      { at: 4740, width: 13.3, place: 'last corner (exit)' },
      { at: 4770, width: 14, place: 'start/finish straight (purpose-built)' },
    ],
    scale: 0.9588,
    sharpCorners: [
      { at: 511, span: 21, radius: 16, push: 12, place: 'turn 3 (entry)' },
      { at: 555, span: 21, radius: 16, push: 12, place: 'turn 3 (exit)' },
      { at: 940, span: 40, radius: 23, place: 'turn 5' },
      { at: 2165, span: 40, radius: 16, place: 'turn 9' },
      { at: 2741, span: 21, radius: 16, push: 12, place: 'turn 11' },
      { at: 2785, span: 21, radius: 16, push: 12, place: 'turn 12' },
      { at: 4639, span: 60, radius: 23, push: 12, place: 'turn 18' },
    ],
    lineDirection: 95,
    runoffs: RUNOFFS.singapore,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    dem: 'srtm30m',
    lowestHeight: 2.5,
    kerbs: 'corners',
    pitSpeedLimit: 60,
    town: true,
    townReach: 700,
    // Temporary stands (not in OSM), on the side the city leaves free: the pits are on the left of
    // the start straight, the old City Hall and Supreme Court on the right of St Andrew's Road,
    // the Esplanade and NS Square on the right of Raffles Avenue.
    stands: [
      { name: 'Pit Grandstand', at: 120, length: 220, depth: 16, side: 'right' },
      { name: 'Turn 1 Grandstand', at: 420, length: 90, depth: 14, side: 'right' },
      { name: 'Stamford Grandstand', at: 2030, length: 80, depth: 12, side: 'right' },
      { name: 'Padang Grandstand', at: 2420, length: 170, depth: 20, side: 'left' },
      { name: 'Esplanade Waterfront Grandstand', at: 3850, length: 120, depth: 12, side: 'left' },
      { name: 'Bay Grandstand', at: 4500, length: 150, depth: 18, side: 'left' },
    ],
    landmarks: [
      { name: 'Singapore Flyer', kind: 'flyer' },
      // Marina Bay Sands: its three towers, joined on top by the SkyPark.
      { name: 'Marina Bay Sands Tower 1', kind: 'sands' },
      { name: 'Marina Bay Sands Tower 2', kind: 'sands' },
      { name: 'Marina Bay Sands Tower 3', kind: 'sands' },
      // The Esplanade's two "durians".
      { name: 'Esplanade Concert Hall', kind: 'durian' },
      { name: 'Esplanade Theatre', kind: 'durian' },
    ],
  },
  {
    id: 'lasVegas',
    constName: 'LAS_VEGAS',
    name: 'Las Vegas',
    // 2024: the 2025 qualifying was wet (owner's choice, 01_docs/decisions.md).
    qualifying: 9640,
    year: 2024,
    osmRelation: 16696508,
    widthRange: [10, 15],
    widthSource: OSM_LANES,
    widths: [
      { at: 0, width: 15, place: 'pit straight (purpose-built)' },
      { at: 300, width: 13, place: 'turns 1–4 (purpose-built)' },
      { at: 650, width: 10, place: 'Koval Lane', source: OSM_LANES },
      { at: 1575, width: 10, place: 'Westchester Drive', source: OSM_LANES },
      { at: 1825, width: 12, place: 'turns 7–9, by the Sphere' },
      { at: 2225, width: 10, place: 'Sands Avenue', source: OSM_LANES },
      { at: 2900, width: 13.2, place: 'Sands Avenue (east)', source: OSM_LANES },
      { at: 3200, width: 15, place: 'Las Vegas Boulevard (the Strip)', source: OSM_LANES },
      { at: 5000, width: 15, place: 'the Strip, braking for turn 14', source: OSM_LANES },
      { at: 5150, width: 13, place: 'Harmon Avenue', source: OSM_LANES },
      { at: 6000, width: 15, place: 'pit straight (purpose-built)' },
    ],
    scale: 0.9257,
    sharpCorners: [
      { at: 272, span: 30, radius: 19, place: 'turn 1 (entry)' },
      { at: 336, span: 30, radius: 19, place: 'turn 1 (exit)' },
      { at: 2020, span: 30, radius: 16, place: 'turn 7' },
      { at: 2108, span: 60, radius: 16, push: 12, place: 'turn 8' },
      { at: 2210, span: 60, radius: 16, push: 6, place: 'turn 9' },
      { at: 5104, span: 40, radius: 16, push: 12, place: 'turn 14' },
    ],
    lineDirection: 140,
    runoffs: RUNOFFS.lasVegas,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    dem: 'srtm30m',
    datum: 589,
    kerbs: 'corners',
    pitGarages: { from: 5900, to: 180 },
    // The Strip's hotels and casinos, their towers up to ~200 m.
    town: true,
    townReach: 500,
    // Temporary stands (not in OSM), on the side the city leaves free: the pits are on the left of
    // the pit straight, the Flamingo on the left of the Strip, the Carriage House on the right of
    // Harmon Avenue.
    stands: [
      { name: 'Main Grandstand', at: 6000, length: 240, depth: 18, side: 'right' },
      { name: 'Koval Zone', at: 900, length: 120, depth: 14, side: 'right' },
      { name: 'Sphere Zone', at: 1900, length: 110, depth: 14, side: 'left' },
      { name: 'Flamingo Zone', at: 4250, length: 150, depth: 14, side: 'right' },
      { name: 'East Harmon Zone', at: 5450, length: 130, depth: 14, side: 'left' },
    ],
    landmarks: [
      { name: 'Sphere', kind: 'sphere' },
      { name: 'Eiffel Tower', kind: 'eiffel' },
      { name: 'Fountains of Bellagio', kind: 'fountains' },
      { name: 'Stratosphere Tower', kind: 'strat', osmWay: 135457469 },
    ],
  },
  {
    id: 'saoPaulo',
    constName: 'SAO_PAULO',
    name: 'São Paulo',
    qualifying: 9865,
    osmRelation: 6781071,
    widthRange: [10.6, 14.7],
    widthSource: OSM_AREAS,
    widths: [
      { at: 0, width: 13, place: 'start/finish straight', source: PHOTO },
      { at: 200, width: 13, place: 'braking for the Senna S', source: PHOTO },
      { at: 400, width: 13.6, place: 'Senna S (turns 1–2)', source: OSM_AREAS },
      { at: 600, width: 13.2, place: 'Curva do Sol (turn 3)', source: OSM_AREAS },
      // OSM's area is cut short here (5–9 m across): the neighbours' width.
      { at: 850, width: 12, place: 'Reta Oposta (start)' },
      { at: 1050, width: 10.6, place: 'Reta Oposta', source: OSM_AREAS },
      { at: 1250, width: 11.4, place: 'Reta Oposta (end)', source: OSM_AREAS },
      { at: 1400, width: 14.7, place: 'Descida do Lago (turn 4)', source: OSM_AREAS },
      { at: 1550, width: 12.3, place: 'turn 5', source: OSM_AREAS },
      { at: 1700, width: 11, place: 'Ferradura (turn 6)' },
      { at: 1800, width: 10.7, place: 'Ferradura (exit)', source: OSM_AREAS },
      { at: 2000, width: 13.4, place: 'Laranjinha (turn 7)', source: OSM_AREAS },
      { at: 2200, width: 12.3, place: 'turn 8', source: OSM_AREAS },
      { at: 2400, width: 12.9, place: 'Pinheirinho (turn 9)', source: OSM_AREAS },
      { at: 2600, width: 13.2, place: 'Bico de Pato (turn 10)', source: OSM_AREAS },
      { at: 2800, width: 12, place: 'Mergulho (turn 11)', source: OSM_AREAS },
      { at: 3000, width: 10.6, place: 'Junção (turn 12)', source: OSM_AREAS },
      { at: 3200, width: 12, place: 'Subida dos Boxes', source: PHOTO },
      { at: 3400, width: 12, place: 'Subida dos Boxes', source: PHOTO },
      { at: 3800, width: 12.5, place: 'Arquibancadas', source: PHOTO },
      { at: 4000, width: 13, place: 'start/finish straight', source: PHOTO },
      { at: 4288, width: 13, place: 'start/finish straight', source: PHOTO },
    ],
    scale: 0.936,
    sharpCorners: [
      { at: 335, span: 21, radius: 16, push: 12, place: 'the Senna S (turn 1, entry)' },
      { at: 379, span: 25, radius: 16, push: 12, place: 'the Senna S (turn 1, exit)' },
      { at: 1404, span: 60, radius: 38, place: 'Descida do Lago (turn 4)' },
      { at: 2024, span: 57, radius: 38, place: 'Ferradura (turn 6, entry)' },
      { at: 2144, span: 57, radius: 38, place: 'Ferradura (turn 6, exit)' },
      { at: 2318, span: 21, radius: 16, place: 'Laranjinha (turn 8, entry)' },
      { at: 2362, span: 21, radius: 16, place: 'Laranjinha (turn 8, exit)' },
      { at: 2413, span: 43, radius: 16, place: 'Pinheirinho (turn 9, entry)' },
      { at: 2503, span: 43, radius: 16, place: 'Pinheirinho (turn 9, exit)' },
      { at: 2695, span: 18, radius: 16, place: 'Bico de Pato (turn 10, entry)' },
      { at: 2733, span: 18, radius: 16, place: 'Bico de Pato (turn 10, middle)' },
      { at: 2771, span: 18, radius: 16, place: 'Bico de Pato (turn 10, exit)' },
    ],
    lineDirection: 210,
    runoffs: RUNOFFS.saoPaulo,
    kerbs: 'corners',
    // Its real heights (Phase 3, 01_docs/elevation.md), on SRTM: EU-DEM covers Europe only.
    elevation: true,
    dem: 'srtm30m',
    // The real lane runs on round the inside of the Senna S and Curva do Sol: its tight bend
    // there folded the walls: smoothed.
    pitLaneSmoothing: 16,
    // Owner (2026-11-18): the lane's heights stepped and plunged (30%), and its limiter ran 1 km.
    pitLaneMaxGrade: 0.05,
    pitBoxesAtLine: { spacing: 20, margin: 50 },
    // The garages along the start straight, not round the last bend.
    pitGarages: { from: 4130, to: 200 },
    // OSM maps only the stands of the start straight: the others placed by hand, on the outside of
    // the corners (the pits are on the left, inside the lap).
    stands: [
      { name: 'Setor A', at: 330, length: 160, depth: 16, side: 'right' },
      { name: 'Arquibancada do Lago', at: 1380, length: 120, depth: 14, side: 'right' },
      { name: 'Arquibancada Ferradura', at: 2050, length: 90, depth: 12, side: 'left' },
      { name: 'Arquibancada Junção', at: 3200, length: 120, depth: 14, side: 'right' },
      { name: 'Arquibancada da Subida', at: 3650, length: 180, depth: 16, side: 'right' },
    ],
    // The town round the park (Interlagos's houses and blocks) and the lakes inside the circuit.
    surroundings: { reach: 400, domes: [] },
  },
  {
    id: 'baku',
    constName: 'BAKU',
    name: 'Baku',
    // 2024: OpenF1 has no laps of the 2025 qualifying (session 9900).
    qualifying: 9594,
    year: 2024,
    osmRelation: 11266687,
    widthRange: [7.6, 15],
    widthSource: BAKU_WIDTHS,
    widths: [
      { at: 0, width: 15, place: 'Neftchilar Avenue (start/finish straight)' },
      { at: 280, width: 13, place: 'turn 1' },
      { at: 620, width: 12, place: 'turn 2' },
      { at: 1000, width: 15, place: 'Azadliq Avenue' },
      { at: 1480, width: 12, place: 'turn 3' },
      { at: 1710, width: 11, place: 'turn 4' },
      { at: 2085, width: 11, place: 'turns 5–6' },
      { at: 2300, width: 10, place: 'turn 7, by the old town walls' },
      { at: 2480, width: 7.6, place: 'turn 8, the castle (narrowest)', source: F1_BAKU },
      { at: 2700, width: 8, place: 'the old town climb (turns 9–10)' },
      { at: 3000, width: 10, place: 'turns 11–12' },
      { at: 3300, width: 11, place: 'the top of the old town' },
      { at: 3690, width: 11, place: 'turn 15, downhill' },
      { at: 4040, width: 12, place: 'turn 16' },
      { at: 4300, width: 15, place: 'Neftchilar Avenue, the run to the line' },
      { at: 5946, width: 15, place: 'Neftchilar Avenue (start/finish straight)' },
    ],
    scale: 0.9801,
    lineDirection: 17,
    runoffs: RUNOFFS.baku,
    kerbs: 'corners',
    pitSpeedLimit: 60,
    // OSM draws the lane on Neftchilar Avenue 5–10 m from the track's middle: behind its wall.
    pitLaneOutset: 10,
    sharpCorners: [
      { at: 230, span: 43, radius: 16, place: 'turn 1 (entry)' },
      { at: 320, span: 43, radius: 16, place: 'turn 1 (exit)' },
      { at: 605, span: 30, place: 'turn 2' },
      { at: 1465, span: 30, place: 'turn 3' },
      { at: 1695, span: 30, place: 'turn 4' },
      { at: 2075, span: 25, place: 'turn 6' },
      { at: 2475, span: 30, radius: 14, place: 'turn 8, the castle' },
      { at: 2767, span: 30, radius: 16, push: 12, place: 'turn 11' },
      { at: 2831, span: 30, radius: 16, push: 12, place: 'turn 12 (entry)' },
      { at: 2841, span: 40, radius: 27, place: 'turn 12 (exit)' },
      { at: 4016, span: 90, radius: 23, place: 'turn 16' },
    ],
    // The garages face the start line; its entry steps behind the wall only past them.
    pitBoxesAtLine: { spacing: 20, margin: 50 },
    town: true,
    townReach: 600,
    // Temporary stands (not in OSM), on the side the city leaves free: the pits are on the left of
    // Neftchilar Avenue, the Caspian boulevard on its right.
    stands: [
      { name: 'Main Grandstand', at: 5650, length: 260, depth: 16, side: 'right' },
      { name: 'Turn 1 Grandstand', at: 330, length: 100, depth: 14, side: 'right' },
      { name: 'Azadliq Avenue Grandstand', at: 1000, length: 160, depth: 14, side: 'left' },
      { name: 'Turn 16 Grandstand', at: 4130, length: 80, depth: 14, side: 'right' },
    ],
    landmarks: [
      // The Flame Towers on the hill above the old town, 660 m from the track (OSM: Tower 1–3).
      { name: 'Tower 1', kind: 'flame', osmWay: 253081850 },
      { name: 'Tower 2', kind: 'flame', osmWay: 253082095 },
      { name: 'Tower 3', kind: 'flame', osmWay: 253081914 },
      { name: 'Qız Qalası', kind: 'maiden' },
      { name: 'Hökumət Evi', kind: 'government' },
      { name: 'Azərbaycan Xalçası Muzeyi', kind: 'carpet' },
    ],
    // The old town's (Icherisheher) walls on the left of the castle section, from turn 8 up the
    // climb to turn 12: OSM maps only a stretch of them.
    cityWalls: [{ name: 'Icherisheher walls', from: 2490, to: 3080, side: 'left', height: 9 }],
    // Its real heights (the old town's climb), on SRTM: EU-DEM covers Europe only.
    elevation: true,
    dem: 'srtm30m',
    // The Caspian lies 29 m under the oceans (SRTM): heights above it, where its water is drawn.
    seaLevel: -29,
  },
  {
    id: 'jeddah',
    constName: 'JEDDAH',
    name: 'Jeddah',
    qualifying: 10018,
    // OSM has no type=circuit relation here: the F1 layout's own ways, in driving order (not the
    // Formula E and WTCR variants, nor the karting track).
    osmWays: {
      track: [
        1359884762, 1007989410, 1359884757, 1257884699, 1359884761, 1359884760, 1359884759,
        1359884758, 1359884756,
      ],
      pitLane: [1121870473, 1257884704, 1257884703],
    },
    traced: true,
    widthRange: [10.8, 18.7],
    widthSource: PHOTO,
    widths: [
      { at: 0, width: 14.3, place: 'start/finish straight', source: PHOTO },
      { at: 180, width: 14.3, place: 'start/finish straight', source: PHOTO },
      { at: 225, width: 14.5, place: 'start/finish straight', source: PHOTO },
      { at: 235, width: 14.9, place: 'start/finish straight', source: PHOTO },
      { at: 275, width: 14.3, place: 'start/finish straight', source: PHOTO },
      { at: 345, width: 14.4, place: 'start/finish straight', source: PHOTO },
      { at: 370, width: 14.9, place: 'start/finish straight', source: PHOTO },
      { at: 385, width: 14.5, place: 'braking for turns 1–2', source: PHOTO },
      { at: 405, width: 14.9, place: 'braking for turns 1–2', source: PHOTO },
      { at: 420, width: 14.5, place: 'braking for turns 1–2', source: PHOTO },
      { at: 445, width: 15.1, place: 'turns 1–2', source: PHOTO },
      { at: 455, width: 15.9, place: 'turns 1–2', source: PHOTO },
      { at: 515, width: 16.5, place: 'turns 1–2', source: PHOTO },
      { at: 545, width: 16.2, place: 'turns 1–2', source: PHOTO },
      { at: 560, width: 15.3, place: 'turns 1–2', source: PHOTO },
      { at: 575, width: 13.9, place: 'turns 1–2', source: PHOTO },
      { at: 595, width: 13.1, place: 'the bridge, turn 3', source: PHOTO },
      { at: 705, width: 12.9, place: 'the bridge, turn 3', source: PHOTO },
      { at: 720, width: 12.1, place: 'the bridge, turn 3', source: PHOTO },
      { at: 750, width: 11.8, place: 'the run to turn 4', source: PHOTO },
      { at: 910, width: 11.8, place: 'the run to turn 4', source: PHOTO },
      { at: 960, width: 12.2, place: 'turns 4–5', source: PHOTO },
      { at: 975, width: 13, place: 'turns 4–5', source: PHOTO },
      { at: 1000, width: 11.4, place: 'turns 4–5', source: PHOTO },
      { at: 1030, width: 12.8, place: 'turns 4–5', source: PHOTO },
      { at: 1120, width: 11.5, place: 'turns 5–6', source: PHOTO },
      { at: 1215, width: 11.7, place: 'turns 5–6', source: PHOTO },
      { at: 1230, width: 12.2, place: 'turns 5–6', source: PHOTO },
      { at: 1275, width: 12.4, place: 'turns 6–7', source: PHOTO },
      { at: 1305, width: 11.7, place: 'turns 6–7', source: PHOTO },
      { at: 1400, width: 11.4, place: 'turns 6–7', source: PHOTO },
      { at: 1430, width: 12.8, place: 'turns 6–7', source: PHOTO },
      { at: 1465, width: 12.2, place: 'turns 6–7', source: PHOTO },
      { at: 1505, width: 12.6, place: 'turns 6–7', source: PHOTO },
      { at: 1520, width: 13.2, place: 'turns 6–7', source: PHOTO },
      { at: 1545, width: 12.4, place: 'turns 8–9', source: PHOTO },
      { at: 1585, width: 11.8, place: 'turns 8–9', source: PHOTO },
      { at: 1650, width: 11.9, place: 'turns 8–9', source: PHOTO },
      { at: 1675, width: 12.9, place: 'turns 8–9', source: PHOTO },
      { at: 1730, width: 12.3, place: 'turn 10', source: PHOTO },
      { at: 1785, width: 12.7, place: 'turn 10', source: PHOTO },
      { at: 1810, width: 12.1, place: 'turn 11', source: PHOTO },
      { at: 1875, width: 12.7, place: 'turn 11', source: PHOTO },
      { at: 1915, width: 12.3, place: 'turn 11', source: PHOTO },
      { at: 1940, width: 12.6, place: 'turn 11', source: PHOTO },
      { at: 1970, width: 11.5, place: 'turn 11', source: PHOTO },
      { at: 1995, width: 12, place: 'turn 11', source: PHOTO },
      { at: 2020, width: 11.2, place: 'turn 12, the run to turn 13', source: PHOTO },
      { at: 2040, width: 12, place: 'turn 12, the run to turn 13', source: PHOTO },
      { at: 2065, width: 11.3, place: 'turn 12, the run to turn 13', source: PHOTO },
      { at: 2195, width: 11.2, place: 'turn 12, the run to turn 13', source: PHOTO },
      { at: 2295, width: 11.9, place: 'turn 12, the run to turn 13', source: PHOTO },
      { at: 2330, width: 13.5, place: 'turn 13 (banked)', source: PHOTO },
      { at: 2465, width: 13.4, place: 'turn 13 (banked)', source: PHOTO },
      { at: 2495, width: 12.5, place: 'along the Corniche', source: PHOTO },
      { at: 2594, width: 11.9, place: 'along the Corniche', source: PHOTO },
      { at: 2659, width: 12.5, place: 'along the Corniche', source: PHOTO },
      { at: 2684, width: 13.5, place: 'along the Corniche', source: PHOTO },
      { at: 2749, width: 12.9, place: 'along the Corniche', source: PHOTO },
      { at: 2764, width: 13.5, place: 'along the Corniche', source: PHOTO },
      { at: 2804, width: 13.7, place: 'along the Corniche', source: PHOTO },
      { at: 2834, width: 13.7, place: 'along the Corniche', source: PHOTO },
      { at: 2854, width: 12.8, place: 'along the Corniche', source: PHOTO },
      { at: 2924, width: 12.6, place: 'along the Corniche', source: PHOTO },
      { at: 2939, width: 12.1, place: 'along the Corniche', source: PHOTO },
      { at: 3004, width: 12.4, place: 'turns 14–15', source: PHOTO },
      { at: 3024, width: 12.8, place: 'turns 14–15', source: PHOTO },
      { at: 3094, width: 12, place: 'turns 14–15', source: PHOTO },
      { at: 3119, width: 12.7, place: 'turn 16', source: PHOTO },
      { at: 3164, width: 12.9, place: 'turn 16', source: PHOTO },
      { at: 3204, width: 11, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3379, width: 11.6, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3429, width: 10.9, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3599, width: 13.4, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3639, width: 11.7, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3669, width: 12.6, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3694, width: 12.1, place: 'turns 17–19 along the Corniche', source: PHOTO },
      { at: 3834, width: 11.8, place: 'turns 20–21', source: PHOTO },
      { at: 3874, width: 12.5, place: 'turns 20–21', source: PHOTO },
      { at: 4069, width: 12.4, place: 'turns 20–21', source: PHOTO },
      { at: 4084, width: 12.9, place: 'turns 20–21', source: PHOTO },
      { at: 4124, width: 13.1, place: 'turns 20–21', source: PHOTO },
      { at: 4144, width: 12.1, place: 'turns 20–21', source: PHOTO },
      { at: 4179, width: 12.3, place: 'turns 20–21', source: PHOTO },
      { at: 4194, width: 11.7, place: 'turns 20–21', source: PHOTO },
      { at: 4209, width: 12.6, place: 'turns 20–21', source: PHOTO },
      { at: 4249, width: 11.7, place: 'turns 22–23', source: PHOTO },
      { at: 4264, width: 12.9, place: 'turns 22–23', source: PHOTO },
      { at: 4284, width: 12, place: 'turns 22–23', source: PHOTO },
      { at: 4354, width: 12.5, place: 'turns 22–23', source: PHOTO },
      { at: 4379, width: 11.8, place: 'turns 22–23', source: PHOTO },
      { at: 4429, width: 11.1, place: 'turn 24', source: PHOTO },
      { at: 4504, width: 12.1, place: 'turn 24', source: PHOTO },
      { at: 4519, width: 11.7, place: 'turn 24', source: PHOTO },
      { at: 4594, width: 11.7, place: 'turn 24', source: PHOTO },
      { at: 4609, width: 11.1, place: 'turns 25–26', source: PHOTO },
      { at: 4639, width: 11.2, place: 'turns 25–26', source: PHOTO },
      { at: 4654, width: 12, place: 'turns 25–26', source: PHOTO },
      { at: 4759, width: 11.9, place: 'turns 25–26', source: PHOTO },
      { at: 4799, width: 11.2, place: 'turns 25–26', source: PHOTO },
      { at: 4819, width: 11.7, place: 'turns 25–26', source: PHOTO },
      { at: 4844, width: 11.3, place: 'turns 25–26', source: PHOTO },
      { at: 4949, width: 11.7, place: 'turns 25–26', source: PHOTO },
      { at: 5014, width: 10.9, place: 'the straight to the last corner', source: PHOTO },
      { at: 5059, width: 11.4, place: 'the straight to the last corner', source: PHOTO },
      { at: 5334, width: 11.2, place: 'the straight to the last corner', source: PHOTO },
      { at: 5399, width: 13.5, place: 'braking for the last corner', source: PHOTO },
      { at: 5429, width: 14.9, place: 'braking for the last corner', source: PHOTO },
      { at: 5464, width: 16.6, place: 'braking for the last corner', source: PHOTO },
      { at: 5474, width: 17.3, place: 'braking for the last corner', source: PHOTO },
      { at: 5504, width: 18.7, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5519, width: 17.9, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5529, width: 16.9, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5539, width: 15.9, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5564, width: 14.1, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5584, width: 12.6, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5594, width: 11.9, place: 'turn 27, the last corner', source: PHOTO },
      { at: 5614, width: 11.4, place: 'out of the last corner', source: PHOTO },
      { at: 5789, width: 11.7, place: 'out of the last corner', source: PHOTO },
      { at: 5954, width: 10.8, place: 'the pit entry', source: PHOTO },
      { at: 5979, width: 12.4, place: 'the pit entry', source: PHOTO },
      { at: 6004, width: 12.8, place: 'start/finish straight (the grid)', source: PHOTO },
      { at: 6019, width: 13.6, place: 'start/finish straight (the grid)', source: PHOTO },
    ],
    scale: 0.934,
    lineDirection: 215,
    runoffs: RUNOFFS.jeddah,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    dem: 'srtm30m',
    lowestHeight: 2,
    kerbs: 'corners',
    kerbBand: { inset: 1.1, outset: 0.2 },
    kerbStretches: {
      left: [
        [450, 490],
        [540, 575],
        [655, 695],
        [960, 990],
        [1210, 1300],
        [1345, 1390],
        [1480, 1540],
        [1670, 1710],
        [1835, 1950],
        [2315, 2589],
        [2929, 3009],
        [3109, 3179],
        [3289, 3394],
        [3664, 3834],
        [4244, 4284],
        [4664, 4854],
        [5024, 5339],
        [5484, 5584],
      ],
      right: [
        [495, 540],
        [1015, 1060],
        [1090, 1190],
        [1415, 1455],
        [1550, 1635],
        [1740, 1800],
        [2225, 2315],
        [2674, 2839],
        [3029, 3104],
        [3494, 3624],
        [3839, 4244],
        [4319, 4359],
        [4459, 4514],
        [4864, 4979],
        [5339, 5499],
        [5584, 5654],
      ],
    },
    pitLaneOutset: 3.2,
    // The pit building runs along the start straight, not round the lane's exit into turn 1.
    pitGarages: { from: 5958, to: 250 },
    // The Corniche: the Red Sea, the lagoon and the marina, the towers along the shore.
    town: true,
    townReach: 600,
    // The Corniche's palms, both sides of the lap (OSM maps none).
    palmRows: [
      { from: 0, to: 6150, side: 'left', gap: 5, spacing: 30 },
      { from: 5, to: 6150, side: 'right', gap: 5, spacing: 30 },
    ],
    // Far on the horizon, each fetched by its id (OSM names them in Arabic): the Jeddah Tower, 11
    // km to the north (building=construction, 376 m), and King Fahd's Fountain, 13 km to the
    // south in the sea (its jet 312 m high).
    landmarks: [
      { name: 'Jeddah Tower', kind: 'jeddahTower', osmWay: 312055706 },
      { name: "King Fahd's Fountain", kind: 'kingFahd', osmNode: 3098654094 },
    ],
  },
  {
    id: 'lusail',
    constName: 'LUSAIL',
    name: 'Lusail',
    qualifying: 9846,
    // OSM's relation (21297662) holds the pit lane and MotoGP's long lap penalty loop as track
    // ways, without roles: the F1 lap's own two ways, and the F1 pit entry and pit lane.
    osmWays: {
      track: [152483595, 1553605580],
      pitLane: [1037707300, 196193732],
    },
    widthRange: [12, 15],
    widthSource: `${MOTOGP_LUSAIL}; the start straight estimated wider`,
    widths: [
      { at: 0, width: 15, place: 'start/finish straight (the grid)' },
      { at: 450, width: 14, place: 'braking for turn 1' },
      { at: 700, width: 12, place: 'turn 1 on, round the lap', source: MOTOGP_LUSAIL },
      { at: 4950, width: 12, place: 'turn 16', source: MOTOGP_LUSAIL },
      { at: 5250, width: 15, place: 'start/finish straight (the grid)' },
    ],
    scale: 0.8591,
    lineDirection: 180,
    runoffs: RUNOFFS.lusail,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    dem: 'srtm30m',
    sharpCorners: [
      { at: 711, span: 43, radius: 32, place: 'turn 1 (entry)' },
      { at: 801, span: 43, radius: 32, place: 'turn 1 (exit)' },
      { at: 1064, span: 45, radius: 23, push: 3, place: 'turn 2' },
      { at: 1704, span: 60, radius: 32, place: 'turn 4' },
      { at: 2138, span: 30, radius: 16, place: 'turn 6 (entry)' },
      { at: 2202, span: 30, radius: 16, place: 'turn 6 (exit)' },
      { at: 2512, span: 57, radius: 23, place: 'turn 7 (entry)' },
      { at: 2632, span: 57, radius: 23, place: 'turn 7 (exit)' },
      { at: 3139, span: 40, radius: 23, place: 'turn 10' },
      { at: 4500, span: 60, radius: 33, place: 'turn 15' },
      { at: 4907, span: 43, radius: 23, place: 'turn 16 (entry)' },
      { at: 4997, span: 43, radius: 23, place: 'turn 16 (exit)' },
    ],
    kerbs: 'corners',
    pitLaneOutset: 5,
    pitLaneSmoothing: 24,
    // The boxes by the line and the limiter round them: with its wide run-offs, the lane's ends
    // cross the far wall's line as they leave and rejoin the track's edge.
    pitBoxesAtLine: { spacing: 30, margin: 250 },
    // The paddock, the race control tower and the circuit's buildings round it (OSM, with heights).
    surroundings: { reach: 400, domes: [] },
    // The F1's temporary stands (not in OSM), on the outside of the corners.
    stands: [
      { name: 'Turn 1 Grandstand', at: 760, length: 140, depth: 16, side: 'left' },
      { name: 'Turn 6 Grandstand', at: 2184, length: 100, depth: 14, side: 'right' },
      { name: 'Turn 10 Grandstand', at: 3139, length: 100, depth: 14, side: 'right' },
      { name: 'Turn 16 Grandstand', at: 4953, length: 120, depth: 14, side: 'left' },
    ],
  },
  {
    id: 'spa',
    constName: 'SPA',
    name: 'Spa-Francorchamps',
    qualifying: 9935,
    osmRelation: 284560,
    widthRange: [10, 15],
    widthSource: PHOTO,
    widths: [
      { at: 0, width: 15, place: 'start/finish straight (the grid)' },
      { at: 300, width: 14, place: 'braking for La Source' },
      { at: 390, width: 12.5, place: 'La Source (turn 1)' },
      { at: 700, width: 11.5, place: 'the run down to Eau Rouge' },
      { at: 1000, width: 12, place: 'Eau Rouge (turns 2–3)' },
      { at: 1150, width: 11.5, place: 'Raidillon (turn 4)' },
      { at: 1500, width: 11, place: 'Kemmel straight' },
      { at: 2250, width: 10.5, place: 'braking for Les Combes' },
      { at: 2560, width: 10.3, place: 'Les Combes and Malmedy (turns 5–7)' },
      { at: 3000, width: 10.5, place: 'Bruxelles (turn 8)' },
      { at: 3350, width: 11, place: 'turn 9' },
      { at: 3750, width: 10.8, place: 'Pouhon (Double Gauche, turns 10–11)' },
      { at: 4200, width: 10.2, place: 'the run to Les Fagnes' },
      { at: 4900, width: 10.2, place: 'Les Fagnes to Campus (turns 12–14)' },
      { at: 5100, width: 10.8, place: 'Paul Frère (turn 15)' },
      { at: 5700, width: 10, place: 'Blanchimont (turns 16–17)' },
      { at: 6400, width: 10.8, place: 'braking for the chicane' },
      { at: 6700, width: 12, place: 'the Bus Stop chicane (turns 18–19)' },
      { at: 6810, width: 14.5, place: 'start/finish straight (the grid)' },
    ],
    scale: 0.8869,
    lineDirection: 225,
    runoffs: RUNOFFS.spa,
    sharpCorners: [
      { at: 362, span: 50, place: 'La Source (turn 1)' },
      { at: 2405, span: 21, radius: 32, place: 'Les Combes (turn 5)' },
      { at: 2449, span: 21, radius: 32, place: 'Les Combes (turn 6)' },
      { at: 2994, span: 30, radius: 19, place: 'Bruxelles (turn 8, entry)' },
      { at: 3058, span: 30, radius: 19, place: 'Bruxelles (turn 8, exit)' },
      { at: 3258, span: 60, radius: 23, push: 3, place: 'turn 9' },
      { at: 4438, span: 43, radius: 27, place: 'Les Fagnes (turn 12, entry)' },
      { at: 4528, span: 43, radius: 27, place: 'Les Fagnes (turn 12, exit)' },
      { at: 4593, span: 30, radius: 19, push: 12, place: 'Les Fagnes (turn 13, entry)' },
      { at: 4657, span: 30, radius: 19, push: 12, place: 'Les Fagnes (turn 13, exit)' },
      { at: 4905, span: 60, radius: 23, place: 'Campus (turn 14)' },
      { at: 6680, span: 25, place: 'the Bus Stop (turn 18)' },
      { at: 6745, span: 40, radius: 23, place: 'the Bus Stop (turn 19)' },
    ],
    kerbs: 'corners',
    // Its real exit rounds La Source's inside to the run down to Eau Rouge: no room for it inside
    // the game's tighter hairpin, so it rejoins on the inside of the braking zone.
    pitLaneEnd: 290,
    // The garages face the start line: the boxes there, the limiter round them.
    pitBoxesAtLine: { spacing: 20, margin: 60 },
    // OSM's "Tribune RX" (the rallycross's spectator bank above the run to Eau Rouge) is a 180 m
    // deep outline, no grandstand: drawn as one it stood on the hillside as a huge block.
    notStands: ['Tribune RX'],
    // Its real heights (Eau Rouge, Raidillon, the descent to Stavelot), on EU-DEM.
    elevation: true,
  },
  {
    id: 'silverstone',
    constName: 'SILVERSTONE',
    name: 'Silverstone',
    qualifying: 9943,
    osmRelation: 51160,
    widthRange: [12, 16.5],
    widthSource: PHOTO,
    widths: [
      { at: 0, width: 14.5, place: 'Hamilton Straight (the grid)' },
      { at: 500, width: 15, place: 'Farm (turn 2)' },
      { at: 880, width: 16.5, place: 'Village and the Loop (turns 3–4)' },
      { at: 1100, width: 15, place: 'Aintree (turn 5)' },
      { at: 1350, width: 13, place: 'onto the Wellington Straight' },
      { at: 1600, width: 12, place: 'the Wellington Straight' },
      { at: 1900, width: 15, place: 'Brooklands and Luffield (turns 6–7)' },
      { at: 2650, width: 16, place: 'the National pits' },
      { at: 3050, width: 15, place: 'Copse (turn 9)' },
      { at: 4100, width: 15, place: 'Maggotts, Becketts, Chapel (turns 10–14)' },
      { at: 4300, width: 12, place: 'the Hangar Straight' },
      { at: 4650, width: 12, place: 'the Hangar Straight' },
      { at: 4900, width: 14.5, place: 'Stowe (turn 15)' },
      { at: 5500, width: 15, place: 'Vale and Club (turns 16–18)' },
    ],
    scale: 0.869,
    lineDirection: 140,
    runoffs: RUNOFFS.silverstone,
    // Its real heights (01_docs/elevation.md).
    elevation: true,
    sharpCorners: [
      { at: 880, span: 35, radius: 20, place: 'Village (turn 3)' },
      { at: 1035, span: 40, radius: 15, place: 'the Loop (turn 4)' },
      { at: 1926, span: 43, radius: 27, place: 'Brooklands (turn 6, entry)' },
      { at: 2016, span: 43, radius: 27, place: 'Brooklands (turn 6, exit)' },
      { at: 2130, span: 30, radius: 19, push: 12, place: 'Luffield (turn 7, entry)' },
      { at: 2194, span: 30, radius: 19, push: 12, place: 'Luffield (turn 7, exit)' },
      { at: 3996, span: 45, radius: 26, push: 4, place: 'Becketts (turn 12)' },
      { at: 4966, span: 60, radius: 38, place: 'Stowe (turn 15)' },
      { at: 5490, span: 34, radius: 17, place: 'Vale (turn 16)' },
      { at: 5577, span: 40, radius: 27, place: 'Club (turn 17)' },
    ],
    kerbs: 'corners',
    // Its real entry goes straight on at Vale and cuts across the inside of Club.
    pitLaneFollow: 400,
    pitBuildingsByLane: true,
    pitBoxesAtLine: { spacing: 20, margin: 60 },
  },
  {
    id: 'miami',
    constName: 'MIAMI',
    name: 'Miami',
    qualifying: 10029,
    // OSM has no type=circuit relation here: the F1 layout's own ways, in driving order (not the
    // short connections of the club layout: 1485454063, 1233165737, 1485453201).
    osmWays: {
      track: [1017340351, 1485453204, 1472684485, 1485453202, 1485453200, 1472686141, 1485453197],
      pitLane: [1017340352],
    },
    widthRange: [11, 15],
    widthSource: PHOTO,
    widths: [
      { at: 0, width: 15, place: 'start/finish straight (the grid)' },
      { at: 250, width: 15, place: 'braking for turn 1' },
      { at: 400, width: 13.5, place: 'turns 1–3' },
      { at: 1300, width: 13.5, place: 'turns 4–6' },
      { at: 1500, width: 13, place: 'turns 7–8 (round the marina)' },
      { at: 1800, width: 13.5, place: 'turns 9–10' },
      { at: 2300, width: 14, place: 'the straight to turn 11' },
      { at: 3000, width: 14, place: 'braking for turn 11' },
      { at: 3200, width: 13.5, place: 'turns 11–12' },
      { at: 3330, width: 12, place: 'turns 13–16 (the chicane under the overpass)' },
      { at: 3700, width: 11, place: 'the back straight, beside the Turnpike' },
      { at: 3950, width: 11, place: 'the back straight, beside the Turnpike' },
      { at: 4150, width: 14, place: 'the back straight' },
      { at: 4800, width: 13.5, place: 'turn 17 (the hairpin)' },
      { at: 5000, width: 14, place: 'turns 18–19' },
      { at: 5300, width: 15, place: 'start/finish straight (the grid)' },
    ],
    scale: 0.9273,
    lineDirection: 151,
    runoffs: RUNOFFS.miami,
    sharpCorners: [
      { at: 385, span: 35, radius: 17, place: 'turn 1' },
      { at: 1295, span: 60, radius: 25, push: 3, place: 'turn 5' },
      { at: 1585, span: 30, radius: 23, push: 12, place: 'turn 7' },
      { at: 1650, span: 30, radius: 23, push: 12, place: 'turn 8' },
      { at: 3115, span: 35, radius: 16, place: 'turn 11' },
      { at: 3215, span: 30, radius: 16, push: 6, place: 'turn 12 (entry)' },
      { at: 3279, span: 30, radius: 16, push: 6, place: 'turn 12 (exit)' },
      { at: 3550, span: 30, place: 'turn 16' },
      { at: 4880, span: 60, place: 'turn 17 (the hairpin)' },
    ],
    kerbs: 'corners',
    // The chicane on its crest: the track climbs 11 ft over the southbound access ramp, then dips
    // under the Turnpike's two overpasses. The rest of the lap at its real heights, ±0.7 m.
    elevation: true,
    dem: 'srtm30m',
    crest: {
      from: 3340,
      to: 3610,
      rise: 3.35,
      place: 'turns 14–15, over the southbound access ramp',
      source: 'autosport.com: "rising 11 feet to cross the Southbound access ramp"',
    },
    pitLaneSmoothing: 16,
    // The boxes along the start straight, by the line, and the limiter round them: else it runs
    // to the lane's very end, at turn 2.
    pitBoxesAtLine: { spacing: 20, margin: 60 },
    // The track runs round the Hard Rock Stadium, through its car parks.
    stadiums: [{ name: 'Hard Rock Stadium', osmWay: 171419981 }],
    // The stadium's campus round it: the tennis centre, the paddock, its offices (OSM, with heights).
    surroundings: { reach: 350, domes: [] },
    // The F1's temporary grandstands (not in OSM): the main one opposite the pits, the others on
    // the outside of the corners (the marina's beyond the painted run-off of turns 7–8).
    stands: [
      { name: 'Main Grandstand', at: 80, length: 200, depth: 18, side: 'left' },
      { name: 'Turn 1 Grandstand', at: 385, length: 120, depth: 16, side: 'left' },
      { name: 'Marina Grandstands', at: 1620, length: 150, depth: 14, side: 'right' },
      { name: 'Turn 11 Grandstand', at: 3120, length: 100, depth: 14, side: 'right' },
      { name: 'Turn 17 Grandstand', at: 4890, length: 120, depth: 16, side: 'right' },
    ],
  },
  ...CIRCUITS_2026,
  ...OWN_CIRCUITS,
];

export function circuitById(id: string): CircuitConfig {
  const circuit = CIRCUITS.find((c) => c.id === id);
  if (!circuit) throw new Error(`Unknown circuit "${id}": ${CIRCUITS.map((c) => c.id).join(', ')}`);
  const sources = [circuit.osmRelation, circuit.osmWays, circuit.ownLap];
  if (sources.filter((s) => s !== undefined).length !== 1) {
    throw new Error(`${circuit.name}: give one of osmRelation, osmWays and ownLap`);
  }
  return circuit;
}
