import type * as THREE from 'three';
import type { Track, TrackSide, Vec2 } from '@altf1/shared';
import type { KerbStretch, PitLaneLook } from '../scenery/props/solids';
import type { Surface } from '../textures/surface';

/** How a stretch of wall is drawn (the physics wall is the same everywhere). */
export type WallStyle =
  | 'tyres'
  | 'concrete'
  | 'armco'
  | 'armcoFence'
  /** A guard rail painted white (Monaco's tunnel). */
  | 'whiteArmco'
  /** Not drawn: the open fronts of the garages (Monaco's). */
  | 'open';

/**
 * Everything that makes a track look the way it does: sky, light, ground, asphalt, kerbs, walls
 * and its scenery. View only: the simulation never sees it. See 01_docs/themes.md.
 */
export interface TrackTheme {
  readonly sky: string;
  readonly fog: { readonly near: number; readonly far: number };
  /** Camera far plane (m): how far the scenery (e.g. mountains) stays visible. */
  readonly viewDistance: number;
  readonly light: {
    readonly sky: string;
    readonly ground: string;
    readonly intensity: number;
    /** Directional "sun" intensity (0 = none); flat-shaded props need it to show their facets. */
    readonly sun: number;
  };
  /** The ground: its surface and metres per repeat; it extends `margin` m past the track. */
  readonly ground: {
    readonly surface: () => Surface;
    readonly tile: number;
    readonly margin: number;
    /**
     * Elevated ground only: tinted `color` from `from` to `to` m up and above (Monaco: the green
     * slopes above the town).
     */
    readonly highland?: { readonly from: number; readonly to: number; readonly color: string };
    /**
     * Elevated ground only: metres from the lap's lowest point down to the flat square under it all
     * (default 3; more where the land dips lower: Piacenza's moats).
     */
    readonly depth?: number;
    /** Elevated ground only: these areas are of another surface (Piacenza: grass on the paved town). */
    readonly lawns?: {
      readonly surface: () => Surface;
      readonly tile: number;
      readonly rings: readonly (readonly Vec2[])[];
    };
    /** Multiplies the ground's texture (a night race: darker away from the floodlights). */
    readonly tint?: string;
  };
  /**
   * Paint on the run-off where it is asphalt from the road's edge out: its surface once across
   * `across` m from there, repeating every `painted` m along.
   */
  readonly runoff?: {
    readonly surface: () => Surface;
    readonly tint?: string;
    readonly painted: number;
    readonly across: number;
    /** Out to the barrier, the surface repeating across (Miami's), not `across` m only. */
    readonly toBarrier?: boolean;
    /** Only within this many metres along the lap of a kerb (Spa's corners); left out: all round. */
    readonly atKerbs?: number;
  };
  /**
   * Stretches of run-off whose first paved band has its own paint (Jeddah's murals): from `from` to
   * `to` (shares of the lap) on `side`, its surface once across `across` m from the road's edge,
   * repeating every `painted` m along.
   */
  readonly murals?: readonly {
    readonly side: TrackSide;
    readonly from: number;
    readonly to: number;
    readonly surface: () => Surface;
    readonly painted: number;
    readonly across: number;
    /**
     * Its bands swoop (`Mural.sweep`): where each one ends at a share of the lap (m from the road's
     * edge), and where it ends in the image (m of `across`).
     */
    readonly swept?: {
      readonly edges: (share: number) => readonly number[];
      readonly image: readonly number[];
    };
  }[];
  /** The asphalt's tint, when not the usual grey (Monza's, laid in 2024: darker). */
  readonly asphalt?: string;
  /**
   * A pit lane with a look of its own (Monaco's red one), its lines left to the circuit's props,
   * drawn in every mode.
   */
  readonly pitLane?: PitLaneLook;
  /** Low-kerb colours (blocks in turn) and the length of one colour block (m). */
  readonly kerb: {
    readonly colors: readonly [string, string, ...string[]];
    readonly block: number;
    /** Stretches of one side's kerbs in other colours (`CircuitProps.kerbStretches`). */
    readonly stretches?: readonly KerbStretch[];
  };
  /** The road and its kerbs cut finely across (`CircuitProps.fineRoad`). */
  readonly fineRoad?: boolean;
  /** The white edge line sits this far inside the asphalt edge (m). */
  readonly edgeLineInset: number;
  /** The cars' red rear lights lit (a night race). */
  readonly carLights?: boolean;
  /** Paint the starting grid's boxes (real circuits; the frozen test maps have none). */
  readonly gridBoxes?: boolean;
  /** Style of wall segment `index` (`track.walls`: the left side's segments, then the right's). */
  readonly wallStyle: (track: Track) => (index: number) => WallStyle;
  /**
   * Props around the circuit (grandstands, trees, ...), built once per track, standing on `ground`
   * (the ground's height as drawn: 0 everywhere on a flat track).
   */
  readonly scenery: (track: Track, ground: (p: Vec2) => number) => THREE.Object3D[];
  /**
   * The ground's height around an elevated track (Monaco: the real land); left out: the road's
   * heights around it. Settled under the road by SceneView.
   */
  readonly groundHeight?: (track: Track) => (p: Vec2) => number;
  /**
   * The ground is settled under the routes too (the Grand Prix's pit lane), not only the main loop:
   * São Paulo's land rose through its lane (owner, 2026-11-18). Left out on the other circuits,
   * whose ground stays as it was (rule 5).
   */
  readonly groundUnderRoutes?: boolean;
  /** The elevated ground's grid finer than its 8 m (Città Studi's ramps between buildings). */
  readonly groundCell?: number;
}

/**
 * Each track's own theme, loaded only when that track is chosen: the real circuits' scenery
 * (generated from OSM) is most of the client's code, so each one is its own chunk.
 */
const THEMES: Readonly<Record<string, () => Promise<TrackTheme>>> = {
  Monza: async () => (await import('./monza')).MONZA_THEME,
  Barcelona: async () => (await import('./barcelona')).BARCELONA_THEME,
  Monaco: async () => (await import('./monaco')).MONACO_THEME,
  'Mexico City': async () => (await import('./mexico')).MEXICO_THEME,
  Singapore: async () => (await import('./singapore')).SINGAPORE_THEME,
  'Las Vegas': async () => (await import('./lasVegas')).LAS_VEGAS_THEME,
  'São Paulo': async () => (await import('./saoPaulo')).SAO_PAULO_THEME,
  Baku: async () => (await import('./baku')).BAKU_THEME,
  Jeddah: async () => (await import('./jeddah')).JEDDAH_THEME,
  Lusail: async () => (await import('./lusail')).LUSAIL_THEME,
  'Spa-Francorchamps': async () => (await import('./spa')).SPA_THEME,
  Silverstone: async () => (await import('./silverstone')).SILVERSTONE_THEME,
  Miami: async () => (await import('./miami')).MIAMI_THEME,
  Melbourne: async () => (await import('./melbourne')).MELBOURNE_THEME,
  Shanghai: async () => (await import('./shanghai')).SHANGHAI_THEME,
  Suzuka: async () => (await import('./suzuka')).SUZUKA_THEME,
  Sakhir: async () => (await import('./sakhir')).SAKHIR_THEME,
  Sepang: async () => (await import('./sepang')).SEPANG_THEME,
  Montréal: async () => (await import('./montreal')).MONTREAL_THEME,
  Spielberg: async () => (await import('./spielberg')).SPIELBERG_THEME,
  Hungaroring: async () => (await import('./hungaroring')).HUNGARORING_THEME,
  Zandvoort: async () => (await import('./zandvoort')).ZANDVOORT_THEME,
  Madrid: async () => (await import('./madrid')).MADRID_THEME,
  Austin: async () => (await import('./austin')).AUSTIN_THEME,
  'Yas Marina': async () => (await import('./yasMarina')).YAS_MARINA_THEME,
  'Città Studi': async () => (await import('./cittaStudi')).CITTA_STUDI_THEME,
  Piacenza: async () => (await import('./piacenza')).PIACENZA_THEME,
};

/** Loads the theme drawn for a circuit (every one of `GP_TRACKS` has its own). */
export async function loadTheme(trackName: string): Promise<TrackTheme> {
  const own = THEMES[trackName];
  if (!own) throw new Error(`No theme for track "${trackName}"`);
  return own();
}
