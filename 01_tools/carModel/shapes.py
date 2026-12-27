"""The car's basic shapes as plain arrays: points (n, 3) and faces (lists of point indices).

Metres, in the car's own axes: right +X, up +Y, back +Z (the nose is at -Z), as in the apps.
"""

import numpy as np


class Shape:
    """Points and faces, joined with `+`."""

    def __init__(self, points=None, faces=None):
        self.points = np.zeros((0, 3)) if points is None else np.asarray(points, float)
        self.faces = [] if faces is None else [list(f) for f in faces]

    def __add__(self, other):
        base = len(self.points)
        return Shape(np.vstack([self.points, other.points]), self.faces + [[i + base for i in f] for f in other.faces])

    def moved(self, by):
        return Shape(self.points + np.asarray(by, float), self.faces)

    def mirrored(self):
        """The same on the car's other side, its faces still outwards."""
        return Shape(self.points * [-1, 1, 1], [f[::-1] for f in self.faces])


def monotone(xs, ys):
    """A monotone cubic through points (Fritsch-Carlson): smooth, never past them. `ys` may have columns."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    flat = ys.reshape(len(xs), -1)
    h = np.diff(xs)[:, None]
    secant = np.diff(flat, axis=0) / h
    slope = np.zeros_like(flat)
    slope[0], slope[-1] = secant[0], secant[-1]
    if len(xs) > 2:
        a, b = secant[:-1], secant[1:]
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        with np.errstate(divide="ignore", invalid="ignore"):
            mean = (w1 + w2) / (w1 / a + w2 / b)
        slope[1:-1] = np.where(a * b > 0, mean, 0)

    def at(x):
        x = np.clip(np.atleast_1d(np.asarray(x, float)), xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x, side="right") - 1, 0, len(xs) - 2)
        t = ((x - xs[i]) / (xs[i + 1] - xs[i]))[:, None]
        k = (xs[i + 1] - xs[i])[:, None]
        value = (
            (2 * t**3 - 3 * t**2 + 1) * flat[i]
            + (t**3 - 2 * t**2 + t) * k * slope[i]
            + (3 * t**2 - 2 * t**3) * flat[i + 1]
            + (t**3 - t**2) * k * slope[i + 1]
        )
        return value.reshape((len(x),) + ys.shape[1:])

    return at


def rounded(corners, mirror=True, arc=6, side=3):
    """An outline through `corners` (x, y, radius), each rounded, as many points whatever the radii.

    `mirror`: the corners are its right half, from the middle of its belly to the middle of its back.
    """
    c = np.asarray(corners, float)
    if mirror:
        c = np.vstack([c, (c * [-1, 1, 1])[-2:0:-1]])
    n = len(c)
    points = []
    for i in range(n):
        a, b, d = c[i - 1, :2], c[i, :2], c[(i + 1) % n, :2]
        back, ahead = a - b, d - b
        lb, la = np.hypot(*back) + 1e-9, np.hypot(*ahead) + 1e-9
        reach = min(c[i, 2], lb * 0.49, la * 0.49)
        p, q = b + back / lb * reach, b + ahead / la * reach
        for t in np.linspace(0, 1, arc):
            points.append((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t**2 * q)
        r = min(c[(i + 1) % n, 2], la * 0.49)
        end = d - ahead / la * r
        for t in np.linspace(0, 1, side + 2)[1:-1]:
            points.append(q + (end - q) * t)
    return np.array(points)


def tube(rings, closed=(True, True), loop=False):
    """A skin over rings of as many points each, its ends closed when asked; `loop`: its last ring meets its first."""
    rings = np.asarray(rings, float)
    rows, around = rings.shape[:2]
    faces = []
    for i in range(rows if loop else rows - 1):
        k = (i + 1) % rows
        for j in range(around):
            m = (j + 1) % around
            faces.append([i * around + j, k * around + j, k * around + m, i * around + m])
    points = rings.reshape(-1, 3)
    if closed[0] and not loop:
        faces.append(list(range(around)))
    if closed[1] and not loop:
        faces.append([(rows - 1) * around + j for j in reversed(range(around))])
    return outwards(Shape(points, faces))


def outwards(shape):
    """The shape with its faces turned so that it encloses its volume."""
    volume = 0.0
    p = shape.points
    for f in shape.faces:
        for k in range(1, len(f) - 1):
            volume += np.dot(p[f[0]], np.cross(p[f[k]], p[f[k + 1]]))
    return shape if volume >= 0 else Shape(p, [f[::-1] for f in shape.faces])


def loft(sections, mirror=True, step=0.02, arc=6, side=3, closed=(True, True)):
    """A body through cross-sections `(z, [(x, y, radius), ...])`, joined by monotone cubics along the car.

    A section may carry a third value, its rake: a point at height y stands `rake * (y - 0.45)` further ahead.
    """
    zs = np.array([s[0] for s in sections], float)
    corners = monotone(zs, np.array([s[1] for s in sections], float))
    rake = monotone(zs, np.array([s[2] if len(s) > 2 else 0.0 for s in sections]))
    rows = np.unique(np.concatenate([np.linspace(a, b, max(2, int(np.ceil((b - a) / step)) + 1)) for a, b in zip(zs, zs[1:])]))
    rings = []
    for z in rows:
        ring = rounded(corners(z)[0], mirror, arc, side)
        rings.append(np.column_stack([ring, z - rake(z)[0] * (ring[:, 1] - 0.45)]))
    return tube(rings, closed)


def _frames(path, up):
    path = np.asarray(path, float)
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    side = np.cross(ahead, up)
    side /= np.linalg.norm(side, axis=1)[:, None]
    return path, side, np.cross(side, ahead)


def smooth_path(points, count):
    """`count` points on a smooth curve through `points`, evenly along it."""
    p = np.asarray(points, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    fine = np.linspace(0, s[-1], count)
    slope = np.gradient(p, s, axis=0)
    i = np.clip(np.searchsorted(s, fine, side="right") - 1, 0, len(s) - 2)
    h = (s[i + 1] - s[i])[:, None]
    t = (fine - s[i])[:, None] / h
    return (
        (2 * t**3 - 3 * t**2 + 1) * p[i] + (t**3 - 2 * t**2 + t) * h * slope[i]
        + (3 * t**2 - 2 * t**3) * p[i + 1] + (t**3 - t**2) * h * slope[i + 1]
    )


def sweep(path, width, height, up=(0, 1, 0), around=16, square=2.0, closed=(True, True)):
    """A bar bent along `path`; `width` across and `height` tall (one value, or one per point); `square`: 2 an ellipse, more a box."""
    path, side, top = _frames(path, up)
    width, height = np.broadcast_to(width, len(path)), np.broadcast_to(height, len(path))
    a = np.linspace(0, 2 * np.pi, around, endpoint=False) + np.pi / around
    c, s = np.cos(a), np.sin(a)
    c, s = np.sign(c) * np.abs(c) ** (2 / square), np.sign(s) * np.abs(s) ** (2 / square)
    rings = [p + np.outer(c * w / 2, r) + np.outer(s * h / 2, t) for p, r, t, w, h in zip(path, side, top, width, height)]
    return tube(rings, closed)


def aerofoil(stations, rows=24, half=12, ends=(True, True)):
    """A wing's element across the car through stations `(x, y, z, chord, angle, thickness, bow)`.

    (y, z) its leading edge, `angle` how far its tail is turned up (rad), thickness and bow shares of its chord.
    """
    s = np.asarray(stations, float)
    at = monotone(s[:, 0], s[:, 1:])
    # Round it: over the top from its nose to its tail, back underneath.
    k = np.arange(2 * half)
    t = (1 - np.cos(np.where(k <= half, k, 2 * half - k) / half * np.pi)) / 2
    over = np.where(k <= half, 1.0, -1.0)
    shape = 5 * (0.2969 * np.sqrt(t) - 0.126 * t - 0.3516 * t**2 + 0.2843 * t**3 - 0.1036 * t**4)
    rings = []
    for x in np.linspace(s[0, 0], s[-1, 0], rows + 1):
        y, z, chord, angle, thick, bow = at(x)[0]
        up = (-bow * 4 * t * (1 - t) + over * thick * shape) * chord
        along = t * chord
        rings.append(np.column_stack([np.full(2 * half, x), y + along * np.sin(angle) + up * np.cos(angle), z + along * np.cos(angle) - up * np.sin(angle)]))
    return tube(rings, ends)


def sheet(grid, thick):
    """A bent panel through a grid of points (rows, columns, 3), `thick`, with its edges."""
    g = np.asarray(grid, float)
    normal = np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1))
    normal /= np.maximum(np.linalg.norm(normal, axis=2), 1e-9)[..., None]
    a, b = g + normal * thick / 2, g - normal * thick / 2
    rows, cols = g.shape[:2]
    points = np.vstack([a.reshape(-1, 3), b.reshape(-1, 3)])
    faces, back = [], rows * cols
    at = lambda i, j: i * cols + j
    for i in range(rows - 1):
        for j in range(cols - 1):
            q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
            faces += [q, [v + back for v in reversed(q)]]
    edge = [at(0, j) for j in range(cols)] + [at(i, cols - 1) for i in range(1, rows)]
    edge += [at(rows - 1, j) for j in reversed(range(cols - 1))] + [at(i, 0) for i in reversed(range(1, rows - 1))]
    for p, q in zip(edge, edge[1:] + edge[:1]):
        faces.append([p, q, q + back, p + back])
    return outwards(Shape(points, faces))


def plate(outline, x, thick, axis=0):
    """A flat panel: its outline (z, y) standing along the car at `x`; `axis` 1: (x, z) lying at height `x`; 2: (x, y) across it at z = `x`."""
    o = np.asarray(outline, float)
    order = {0: lambda s: np.column_stack([np.full(len(o), x + s * thick / 2), o[:, 1], o[:, 0]]),
             1: lambda s: np.column_stack([o[:, 0], np.full(len(o), x + s * thick / 2), o[:, 1]]),
             2: lambda s: np.column_stack([o[:, 0], o[:, 1], np.full(len(o), x + s * thick / 2)])}[axis]
    return tube([order(-1), order(1)])


def smoothed(outline, corner=0.01, arc=5):
    """A closed outline with its corners rounded; `corner`: one radius, or one for each."""
    o = np.asarray(outline, float)
    r = np.broadcast_to(corner, len(o))
    return rounded(np.column_stack([o, r]), mirror=False, arc=arc, side=0)


def box(size, at, corner=0.0, arc=4):
    """A box `size` across, up and along, its long edges rounded."""
    w, h, d = np.asarray(size, float) / 2
    outline = rounded([(-w, -h, corner), (w, -h, corner), (w, h, corner), (-w, h, corner)], mirror=False, arc=arc, side=0)
    return tube([np.column_stack([outline, np.full(len(outline), z)]) for z in (-d, d)]).moved(at)


def turned(profile, at, around=40, axis=2, closed=(True, True)):
    """A shape turned round an axis along the car (2) or across it (0): its profile's (place, radius)."""
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    rings = []
    for place, radius in profile:
        flat = [np.cos(a) * radius, np.sin(a) * radius, np.full(around, place)]
        rings.append(np.column_stack(flat if axis == 2 else [flat[2], flat[1], flat[0]]))
    return tube(rings, closed).moved(at)
