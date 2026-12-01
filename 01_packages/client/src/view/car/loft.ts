/**
 * Smooth bodies swept through cross-sections, a port of the macOS app's `Loft.swift`: every
 * parameter is interpolated between the stations with monotone cubics, so a sudden change (the
 * cockpit's edge) never bulges past its stations. Closed at both ends, smooth normals, faces
 * counter-clockwise from outside. Pure: no `three`, no DOM.
 */

/**
 * One cross-section across the body at `z`: a rounded rectangle (superellipse) `width` × `height`
 * centred at (`centerX`, `centerY`); `exponent` 2 = an ellipse, higher = squarer (default 2.8).
 */
export interface LoftStation {
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly centerY: number;
  readonly centerX?: number;
  readonly exponent?: number;
}

/** A lofted mesh: positions and normals (xyz per vertex) and its triangles. */
export interface LoftMesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
}

/**
 * A monotone cubic through (`xs`, `ys`) (Fritsch–Carlson; `xs` ascending): smooth, never
 * overshooting between the points, flat beyond the ends.
 */
export function monotoneCubic(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const secants = Array.from(
    { length: n - 1 },
    (_, i) => (ys[i + 1]! - ys[i]!) / Math.max(xs[i + 1]! - xs[i]!, 1e-6),
  );
  const m = new Array<number>(n).fill(0);
  m[0] = secants[0] ?? 0;
  m[n - 1] = secants[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const [a, b] = [secants[i - 1]!, secants[i]!];
    m[i] = a * b <= 0 ? 0 : (a + b) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    const secant = secants[i]!;
    if (secant === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / secant;
    const b = m[i + 1]! / secant;
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * secant;
      m[i + 1] = t * b * secant;
    }
  }
  return (x) => {
    if (!(x > xs[0]!)) return ys[0]!;
    if (!(x < xs[n - 1]!)) return ys[n - 1]!;
    let i = 0;
    while (xs[i + 1]! <= x) i++;
    const h = xs[i + 1]! - xs[i]!;
    const t = (x - xs[i]!) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i]! +
      (t3 - 2 * t2 + t) * h * m[i]! +
      (-2 * t3 + 3 * t2) * ys[i + 1]! +
      (t3 - t2) * h * m[i + 1]!
    );
  };
}

/**
 * The body swept through `stations` (z ascending): `rows` + 1 rings of `around` points from the
 * first station to the last, and a flat cap (a fan round its centre) at each end.
 */
export function loft(stations: readonly LoftStation[], rows: number, around: number): LoftMesh {
  const zs = stations.map((s) => s.z);
  const spline = (value: (s: LoftStation) => number) => monotoneCubic(zs, stations.map(value));
  const width = spline((s) => s.width);
  const height = spline((s) => s.height);
  const centerY = spline((s) => s.centerY);
  const centerX = spline((s) => s.centerX ?? 0);
  const exponent = spline((s) => s.exponent ?? 2.8);

  const ringVertices = (rows + 1) * around;
  const capVertices = 2 * (around + 1);
  const positions = new Float32Array((ringVertices + capVertices) * 3);
  const normals = new Float32Array(positions.length);
  const indices = new Uint32Array(rows * around * 6 + 2 * around * 3);

  // The rings, front to back.
  const [first, last] = [zs[0]!, zs[zs.length - 1]!];
  let p = 0;
  for (let i = 0; i <= rows; i++) {
    const z = first + ((last - first) * i) / rows;
    const w = Math.max(width(z), 0.001);
    const h = Math.max(height(z), 0.001);
    const [cx, cy, n] = [centerX(z), centerY(z), exponent(z)];
    for (let j = 0; j < around; j++) {
      const theta = (2 * Math.PI * j) / around;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      positions[p++] = cx + (w / 2) * Math.sign(c) * Math.abs(c) ** (2 / n);
      positions[p++] = cy + (h / 2) * Math.sign(s) * Math.abs(s) ** (2 / n);
      positions[p++] = z;
    }
  }
  let k = 0;
  const ring = (i: number, j: number): number => i * around + (j % around);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < around; j++) {
      const [a, b, c, d] = [ring(i, j), ring(i, j + 1), ring(i + 1, j), ring(i + 1, j + 1)];
      indices.set([a, b, c, b, d, c], k);
      k += 6;
    }
  }
  smoothNormals(positions, indices.subarray(0, k), ringVertices, normals);

  // End caps: a fan round each end's centre, facing out along the body.
  let v = ringVertices;
  for (const [row, facing] of [
    [0, -1],
    [rows, 1],
  ] as const) {
    const centre = v;
    const start = row * around;
    let [sx, sy] = [0, 0];
    for (let j = 0; j < around; j++) {
      sx += positions[(start + j) * 3]!;
      sy += positions[(start + j) * 3 + 1]!;
    }
    const z = positions[start * 3 + 2]!;
    const put = (x: number, y: number): void => {
      positions.set([x, y, z], v * 3);
      normals.set([0, 0, facing], v * 3);
      v++;
    };
    put(sx / around, sy / around);
    for (let j = 0; j < around; j++) {
      put(positions[(start + j) * 3]!, positions[(start + j) * 3 + 1]!);
    }
    for (let j = 0; j < around; j++) {
      const a = centre + 1 + j;
      const b = centre + 1 + ((j + 1) % around);
      indices.set(facing > 0 ? [centre, a, b] : [centre, b, a], k);
      k += 3;
    }
  }
  return { positions, normals, indices };
}

/** Per-vertex normals: the sum of the faces round each vertex (counter-clockwise = outward). */
function smoothNormals(
  positions: Float32Array,
  indices: Uint32Array,
  count: number,
  out: Float32Array,
): void {
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t]! * 3, indices[t + 1]! * 3, indices[t + 2]! * 3];
    const [ux, uy, uz] = [
      positions[b]! - positions[a]!,
      positions[b + 1]! - positions[a + 1]!,
      positions[b + 2]! - positions[a + 2]!,
    ];
    const [vx, vy, vz] = [
      positions[c]! - positions[a]!,
      positions[c + 1]! - positions[a + 1]!,
      positions[c + 2]! - positions[a + 2]!,
    ];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const i of [a, b, c]) {
      out[i] = out[i]! + nx;
      out[i + 1] = out[i + 1]! + ny;
      out[i + 2] = out[i + 2]! + nz;
    }
  }
  for (let i = 0; i < count * 3; i += 3) {
    const length = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!);
    if (length > 0) {
      out[i] = out[i]! / length;
      out[i + 1] = out[i + 1]! / length;
      out[i + 2] = out[i + 2]! / length;
    } else out.set([0, 1, 0], i);
  }
}
