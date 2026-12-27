"""The driver's helmet (01_docs/macos.md#car): a full-face shell that reads at a glance which way it looks."""

import numpy as np

import sculpt
from shapes import monotone, sheet, tube, turned

# The middle of the head (m, in the car); `CarEntity` turns the helmet's paint about it.
HEAD = np.array([0.0, 0.784, -0.1])

# The visor's lower and upper edge (rad above the head's middle) by how far round from the front (rad).
LOWER = monotone([0, 0.75, 1.15, 1.42], [-0.23, -0.2, -0.1, 0.02])
UPPER = monotone([0, 0.75, 1.15, 1.42], [0.42, 0.39, 0.29, 0.13])


def _bump(angle, width):
    return np.exp(-((angle / width) ** 2))


def _shell(round_, up, off=0.0):
    """The shell's point `round_` from the front (rad, + = right) and `up` (rad), `off` outside its skin."""
    behind = np.pi - abs(round_)
    way = np.array([np.sin(round_) * np.cos(up), np.sin(up), -np.cos(round_) * np.cos(up)])
    size = np.array([0.121, 0.12, 0.142 if way[2] < 0 else 0.153])
    reach = 1 / (np.abs(way / size) ** 2.15).sum() ** (1 / 2.15)
    # The chin bar juts out under the visor; the nape is drawn in.
    reach += 0.02 * _bump(round_, 0.65) * _bump(up + 0.5, 0.3) - 0.016 * _bump(behind, 0.8) * _bump(up + 0.6, 0.3)
    point = way * (reach + off)
    point[1] = max(point[1], -0.113)
    return point


def _panel(rounds, lower, upper, rows, off, thick):
    """A panel lying on the shell, from `lower` to `upper` at each of `rounds`."""
    return sheet([[HEAD + _shell(a, e, off) for e in np.linspace(lower(abs(a)), upper(abs(a)), rows)] for a in rounds], thick)


def helmet():
    """`helmet.<finish>`: the shell, its visor with the sun strip, the rubber round it, the vents, the lip behind."""
    rounds = np.linspace(0, 2 * np.pi, 56, endpoint=False)
    shell = tube([[HEAD + _shell((a + np.pi) % (2 * np.pi) - np.pi, e) for a in rounds] for e in np.linspace(-1.5, 1.5, 30)])
    # The lip behind the crown, dying into the shell at the sides.
    lip = sheet([[HEAD + _shell(np.pi - b, 0.5 + 1.5 * out, out) for out in np.linspace(-0.004, 0.021 * (1 - (b / 1.15) ** 4) + 0.001, 4)] for b in np.linspace(-1.15, 1.15, 25)], 0.0045)

    low, high = (lambda a: LOWER(a)[0]), (lambda a: UPPER(a)[0])
    front = np.linspace(-1.42, 1.42, 41)
    visor = _panel(front, low, high, 9, 0.0035, 0.004)
    rubber = _panel(front * 1.04, lambda a: low(a / 1.04) - 0.05, lambda a: high(a / 1.04) + 0.045, 9, 0.001, 0.005)
    strip = _panel(np.linspace(-1.12, 1.12, 29), lambda a: high(a) - 0.13, lambda a: high(a) - 0.02, 3, 0.0062, 0.0014)
    vents = _panel(np.linspace(-0.3, 0.3, 9), lambda a: -0.62, lambda a: -0.5, 3, 0.0006, 0.003)
    for side in (-1, 1):
        vents += _panel(side * np.linspace(0.14, 0.34, 5)[::side], lambda a: 0.66, lambda a: 0.74, 3, 0.0006, 0.003)
        # The visor's pivot.
        vents += turned([(-0.006 * side, 0.0135), (0.003 * side, 0.0135), (0.005 * side, 0.011)], HEAD + _shell(side * 1.38, 0.075), around=20, axis=0)
    return {
        "helmet.body": sculpt.half_part(shell, angle=50) + sculpt.half_part(lip, angle=50),
        "helmet.glass": sculpt.half_part(visor, angle=50),
        "helmet.dark": sculpt.half_part(rubber, angle=50) + sculpt.half_part(vents, angle=50),
        "helmet.trim": sculpt.half_part(strip, angle=50),
    }
