import type { Vec2 } from './vec2';

/**
 * Uniform grid over a set of 2D segments, for fast "which segments are near this circle" queries.
 * Used for the track centreline (surface lookup) and the walls (collisions).
 */
export class SegmentGrid {
  private readonly cells = new Map<number, number[]>();
  private readonly cellSize: number;

  /** `keep`: which segments are in it (left out: all); the others keep their indices. */
  constructor(
    segments: readonly (readonly [Vec2, Vec2])[],
    cellSize = 10,
    keep?: (index: number) => boolean,
  ) {
    this.cellSize = cellSize;
    segments.forEach(([a, b], index) => {
      if (keep && !keep(index)) return;
      this.forEachCell(
        Math.min(a.x, b.x),
        Math.min(a.z, b.z),
        Math.max(a.x, b.x),
        Math.max(a.z, b.z),
        (key) => {
          const cell = this.cells.get(key);
          if (cell) cell.push(index);
          else this.cells.set(key, [index]);
        },
      );
    });
  }

  /** Indices of segments whose cells overlap the circle's bounding box, unique and ascending (deterministic). */
  query(center: Vec2, radius: number): number[] {
    const found = new Set<number>();
    this.forEachCell(
      center.x - radius,
      center.z - radius,
      center.x + radius,
      center.z + radius,
      (key) => this.cells.get(key)?.forEach((index) => found.add(index)),
    );
    return [...found].sort((a, b) => a - b);
  }

  /**
   * Every segment index in the cells the circle's bounding box overlaps, in no set order and maybe
   * more than once: `query` without its cost, for callers whose answer doesn't depend on order.
   */
  forEachNear(center: Vec2, radius: number, visit: (index: number) => void): void {
    const x0 = Math.floor((center.x - radius) / this.cellSize);
    const x1 = Math.floor((center.x + radius) / this.cellSize);
    const z0 = Math.floor((center.z - radius) / this.cellSize);
    const z1 = Math.floor((center.z + radius) / this.cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const cell = this.cells.get(cellKey(cx, cz));
        if (cell) for (let i = 0; i < cell.length; i++) visit(cell[i]!);
      }
    }
  }

  private forEachCell(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    visit: (key: number) => void,
  ): void {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) visit(cellKey(cx, cz));
    }
  }
}

/** Packs two cell coordinates (±32k cells) into one number key. */
function cellKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}
