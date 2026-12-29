import type { Track, TrackSide, Vec2 } from '@altf1/shared';

/**
 * A circuit's own props (landmarks, main stands, bridges…) as plain data: a few kinds of solids in
 * metres, each with a finish of the circuit's palette. Pure: written once per circuit
 * (`props/<id>.ts`), drawn by the web (`../props.ts`) and, exported to JSON by
 * `01_tools/swiftExport`, by the Mac with PBR materials (`PropsGeometry.swift`).
 * See 01_docs/themes.md#props.
 */

/** A point in a prop's frame (m): x to its right seen from behind, y up, z the way it faces. */
export type P3 = readonly [x: number, y: number, z: number];

/** What a surface is made of. Colours are `#rrggbb`. */
export interface Finish {
  /**
   * `glass`: a curtain wall; `windows`: a facade (`accent`: its frames); `crowd`: spectators on
   * seats of `color`, on a sheet stepping back and up (a tread, a riser: one row of seats each
   * two rows of its points); `panels`: cladding with joints; `lattice`: an open diamond grid; `screen`: a
   * lit video wall; `brick`: old brickwork; `tiles`: a roof of clay pantiles, in rows down it;
   * `vitrine`: a shop's window from the ground up, lit inside, its goods in `shirts`' colours
   * (`accent`: its frame).
   */
  readonly pattern?:
    | 'plain'
    | 'concrete'
    | 'glass'
    | 'windows'
    | 'crowd'
    | 'panels'
    | 'lattice'
    | 'screen'
    | 'brick'
    | 'tiles'
    | 'vitrine';
  readonly color: string;
  readonly accent?: string;
  /** The crowd's shirts. */
  readonly shirts?: readonly string[];
  /** Metres per repeat of the pattern. */
  readonly tile?: number;
  readonly roughness?: number;
  readonly metallic?: number;
  /** `windows` or `glass` at night: the share of them lit. */
  readonly lit?: number;
  /** Lit from within, this bright (a lamp, a night race's edge lights); casts no shadow. */
  readonly glow?: number;
  /** See-through (glass, a net), 0..1. */
  readonly alpha?: number;
  /** A stretched fabric: the daylight comes through, never dark underneath. */
  readonly membrane?: boolean;
}

export type Solid =
  | {
      readonly kind: 'box';
      readonly finish: string;
      /** Its middle. */
      readonly at: P3;
      readonly size: P3;
      /** Turned round y, then x, then z (rad). */
      readonly yaw?: number;
      readonly pitch?: number;
      readonly roll?: number;
    }
  | {
      /** A round bar, a column or a cone from `from` (radius `r0`) to `to` (`r1`), closed ends. */
      readonly kind: 'tube';
      readonly finish: string;
      readonly from: P3;
      readonly to: P3;
      readonly r0: number;
      readonly r1: number;
      readonly sides: number;
    }
  | {
      /** Walls along a closed outline [x, z], a flat roof (`roof`: its own finish). */
      readonly kind: 'prism';
      readonly finish: string;
      readonly roof?: string;
      readonly ring: readonly (readonly [number, number])[];
      readonly bottom: number;
      readonly top: number;
    }
  | {
      /** A curved surface through a grid of points, seen from both sides (canopies, shells). */
      readonly kind: 'sheet';
      readonly finish: string;
      readonly rows: readonly (readonly P3[])[];
    }
  | {
      /** A painted board facing +z (then turned by `yaw`): `text` across it, in its own colours. */
      readonly kind: 'sign';
      /** Its middle. */
      readonly at: P3;
      readonly size: readonly [width: number, height: number];
      readonly yaw?: number;
      readonly text: string;
      readonly ink: string;
      readonly board: string;
      readonly serif?: boolean;
    };

/** Solids sharing a frame: its place, the way its +z faces (`yaw`: +z = (sin, cos)). */
export interface Prop {
  readonly at: Vec2;
  readonly yaw: number;
  /** Its zero level (m); left out: the lowest ground under its middle. */
  readonly level?: number;
  /** On the horizon: hazy, no shadow. */
  readonly far?: boolean;
  readonly solids: readonly Solid[];
}

/**
 * One strip of a painted run-off, from the last one's edge to `to` m from the road's: `color`, or
 * `alt` in turn with it: `stripes` across the band (`size` m each, leaning by `slant` m per metre
 * out), `stars` or `diamonds` one every `size` m.
 */
export interface PaintBand {
  readonly to: number;
  readonly color: string;
  readonly alt?: string;
  readonly pattern?: 'stripes' | 'stars' | 'diamonds';
  readonly size?: number;
  readonly slant?: number;
}

/** A run-off painted in bands along the road (`TrackTheme.runoff`), repeating every `repeat` m. */
export interface RunoffPaint {
  readonly bands: readonly PaintBand[];
  readonly repeat: number;
  /** Only within this many metres along the lap of a kerb. */
  readonly atKerbs?: number;
}

/**
 * A run-off painted in its own bands along one stretch of a side, `from`–`to` in shares of the lap:
 * its first paved band, from the road's edge or beyond a strip of grass, out to that band's end
 * (Jeddah's murals).
 */
export interface Mural extends Omit<RunoffPaint, 'atKerbs'> {
  readonly side: TrackSide;
  readonly from: number;
  readonly to: number;
  /**
   * Bands that swoop along the lap (Singapore's): at each mark, a share of the lap, where every band
   * ends (m from the road's edge; evenly from one mark to the next, cut off at the barrier). The
   * bands' own `to` then only lay them out in the image.
   */
  readonly sweep?: readonly SweepMark[];
}

export type SweepMark = readonly [at: number, ...edges: number[]];

/** Where each band of a `sweep` ends at `share` of the lap (m from the road's edge). */
export function sweptEdges(sweep: readonly SweepMark[], share: number): readonly number[] {
  const next = sweep.findIndex(([at]) => at > share);
  const [at, ...edges] = sweep[next < 0 ? sweep.length - 1 : Math.max(0, next - 1)]!;
  if (next <= 0) return edges;
  const [nextAt, ...nextEdges] = sweep[next]!;
  const f = (share - at) / (nextAt - at);
  return edges.map((edge, k) => edge + (nextEdges[k]! - edge) * f);
}

/**
 * One side's kerbs in other colours than the circuit's, from `from` to `to` in shares of the lap
 * (Barcelona's green ones), blocks in turn.
 */
export interface KerbStretch {
  readonly side: TrackSide;
  readonly from: number;
  readonly to: number;
  readonly colors: readonly [string, string, ...string[]];
}

/**
 * A pit lane with a look of its own (Monaco's): `floor` its tarmac, its lines painted by the props,
 * guard rails along it, and no wall drawn before the garages, from `before` m before the first box
 * to `after` m past the last.
 */
export interface PitLaneLook {
  readonly floor: string;
  readonly garages: { readonly before: number; readonly after: number };
  /** The circuit with its lane: the web draws it in every mode, as the Mac does (not exported). */
  readonly track: () => Track;
}

/** Everything a circuit adds to its OSM scenery: its colours, and its props on its `track`. */
export interface CircuitProps {
  readonly finishes: Readonly<Record<string, Finish>>;
  /** Kerb colours, blocks in turn. */
  readonly kerbs: readonly [string, string, ...string[]];
  /** The length of a kerb's block (m); left out: 1.5. */
  readonly kerbBlock?: number;
  /** Its kerbs in other colours, stretch by stretch. */
  readonly kerbStretches?: readonly KerbStretch[];
  /** The road and its kerbs cut finely across: tight bends on a ramp (Città Studi). */
  readonly fineRoad?: boolean;
  readonly paint?: RunoffPaint;
  readonly murals?: readonly Mural[];
  /** The grass's darker and lighter tones, when not a park's green. */
  readonly grass?: { readonly dark: string; readonly light: string };
  /** The grandstands' spectators, when not the usual ones (Zandvoort's orange). */
  readonly crowd?: { readonly seat: string; readonly shirts: readonly string[] };
  readonly pitLane?: PitLaneLook;
  readonly build: (track: Track) => {
    readonly props: readonly Prop[];
    /** Ground they cover: no tree, no plain building there. */
    readonly covers: readonly (readonly Vec2[])[];
  };
}

export const box = (
  finish: string,
  at: P3,
  size: P3,
  turn: { readonly yaw?: number; readonly pitch?: number; readonly roll?: number } = {},
): Solid => ({ kind: 'box', finish, at, size, ...turn });

export const tube = (finish: string, from: P3, to: P3, r0: number, r1 = r0, sides = 8): Solid => ({
  kind: 'tube',
  finish,
  from,
  to,
  r0,
  r1,
  sides,
});

export const prism = (
  finish: string,
  ring: readonly (readonly [number, number])[],
  bottom: number,
  top: number,
  roof?: string,
): Solid => ({ kind: 'prism', finish, ring, bottom, top, ...(roof && { roof }) });

export const sheet = (finish: string, rows: readonly (readonly P3[])[]): Solid => ({
  kind: 'sheet',
  finish,
  rows,
});

export const sign = (
  text: string,
  at: P3,
  size: readonly [width: number, height: number],
  [ink, board]: readonly [ink: string, board: string],
  more: { readonly yaw?: number; readonly serif?: boolean } = {},
): Solid => ({ kind: 'sign', at, size, text, ink, board, ...more });

/** `count` + 1 numbers from `a` to `b`. */
export const steps = (count: number, a = 0, b = 1): number[] =>
  Array.from({ length: count + 1 }, (_, i) => a + ((b - a) * i) / count);

/** A tube along a line of points. */
export const pipe = (finish: string, line: readonly P3[], r: number, sides = 6): Solid[] =>
  line.slice(1).map((to, i) => tube(finish, line[i]!, to, r, r, sides));

/** `solids` moved by `by` and turned by `yaw` round y, in the same frame. */
export function moved(solids: readonly Solid[], by: P3, yaw = 0): Solid[] {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const p = ([x, y, z]: P3): P3 => [x * c + z * s + by[0], y + by[1], z * c - x * s + by[2]];
  return solids.map((solid): Solid => {
    switch (solid.kind) {
      case 'box':
        return { ...solid, at: p(solid.at), yaw: (solid.yaw ?? 0) + yaw };
      case 'tube':
        return { ...solid, from: p(solid.from), to: p(solid.to) };
      case 'prism':
        return {
          ...solid,
          ring: solid.ring.map(([x, z]) => {
            const q = p([x, 0, z]);
            return [q[0], q[2]] as const;
          }),
          bottom: solid.bottom + by[1],
          top: solid.top + by[1],
        };
      case 'sheet':
        return { ...solid, rows: solid.rows.map((row) => row.map(p)) };
      case 'sign':
        return { ...solid, at: p(solid.at), yaw: (solid.yaw ?? 0) + yaw };
    }
  });
}
