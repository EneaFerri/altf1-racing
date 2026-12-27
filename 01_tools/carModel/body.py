"""The 2026 car's bodywork, its right half (01_docs/macos.md#car).

Every number is measured on the launch's studio pictures, whose cameras were solved together with the car's
own points (README.md): (x, y, z) in metres, right, up and back, the axles at z = -1.65 and 1.75.
"""

import numpy as np

import sculpt
from shapes import Shape, aerofoil, box, loft, monotone, plate, rounded, sheet, smooth_path, smoothed, sweep, tube, turned

# Skins as fine as this (m).
VOXEL = 0.0035


# --- The painted skin -----------------------------------------------------------------------------


def tub():
    """The nose and the survival cell, solid: flat above, its flanks drawn in below."""

    def section(z, belly, foot, side, shoulder, top, soft=0.012):
        return (z, [(0, belly, 0), (foot, belly, 0.03), (*side, 0.12), (*shoulder, soft), (0, top, 0.2)])

    return loft([
        section(-2.887, 0.192, 0.036, (0.047, 0.207), (0.043, 0.222), 0.226),
        section(-2.873, 0.168, 0.052, (0.061, 0.21), (0.056, 0.244), 0.251),
        section(-2.845, 0.158, 0.06, (0.070, 0.215), (0.065, 0.26), 0.272),
        section(-2.785, 0.163, 0.068, (0.081, 0.235), (0.076, 0.288), 0.301),
        section(-2.70, 0.19, 0.078, (0.095, 0.262), (0.090, 0.326), 0.340),
        section(-2.606, 0.218, 0.086, (0.107, 0.29), (0.101, 0.371), 0.386),
        section(-2.47, 0.243, 0.092, (0.115, 0.33), (0.108, 0.432), 0.448),
        section(-2.305, 0.262, 0.096, (0.121, 0.37), (0.113, 0.487), 0.503),
        section(-2.05, 0.31, 0.104, (0.133, 0.42), (0.125, 0.544), 0.561),
        section(-1.8, 0.338, 0.116, (0.154, 0.46), (0.145, 0.590), 0.608),
        section(-1.5, 0.338, 0.133, (0.181, 0.49), (0.172, 0.635), 0.654),
        section(-1.2, 0.313, 0.153, (0.209, 0.5), (0.2, 0.667), 0.685),
        section(-1.0, 0.302, 0.168, (0.227, 0.5), (0.218, 0.677), 0.695),
        section(-0.75, 0.25, 0.2, (0.252, 0.5), (0.242, 0.675), 0.694),
        section(-0.5, 0.16, 0.24, (0.272, 0.47), (0.262, 0.672), 0.691),
        section(-0.3, 0.11, 0.26, (0.3, 0.45), (0.285, 0.665), 0.685),
        section(0.0, 0.1, 0.3, (0.3, 0.45), (0.29, 0.655), 0.68),
        section(0.6, 0.1, 0.28, (0.29, 0.4), (0.27, 0.55), 0.6),
        section(1.3, 0.14, 0.2, (0.25, 0.35), (0.22, 0.48), 0.52),
        section(1.68, 0.25, 0.14, (0.22, 0.38), (0.2, 0.45), 0.47),
    ])


def collar():
    """Round the cockpit's rear: the shoulders the halo stands on, up to the headrest; it ends in the vents' step."""

    def section(z, outer, shoulder, rest, top):
        return (z, [(0, 0.5, 0), (0.24, 0.5, 0.02), (*outer, 0.03), (*shoulder, 0.05), (*rest, 0.03), (0, top, 0.1)])

    return loft([
        section(-0.4, (0.3, 0.6), (0.28, 0.645), (0.2, 0.655), 0.658),
        section(-0.3, (0.35, 0.63), (0.31, 0.668), (0.23, 0.673), 0.676),
        section(-0.235, (0.368, 0.64), (0.325, 0.689), (0.24, 0.697), 0.7),
        section(-0.19, (0.378, 0.643), (0.334, 0.715), (0.25, 0.734), 0.738),
        section(-0.146, (0.385, 0.645), (0.34, 0.734), (0.25, 0.764), 0.768),
        section(-0.08, (0.39, 0.648), (0.345, 0.743), (0.25, 0.784), 0.789),
        section(0.0, (0.396, 0.648), (0.35, 0.745), (0.238, 0.79), 0.803),
        section(0.1, (0.396, 0.646), (0.349, 0.738), (0.21, 0.774), 0.795),
        section(0.198, (0.393, 0.642), (0.345, 0.728), (0.19, 0.757), 0.775),
    ])


def cover():
    """The airbox and the engine's cover: a skirt out onto the sidepods, a neck, a ridge that falls to the tail."""

    def section(z, skirt, shoulder, neck, waist, crown, top, rake=-0.03):
        soft = 0.012 + 0.02 * min(1, crown[0] / 0.05)
        return (z, [(0, 0.45, 0), (*skirt, 0.03), (*shoulder, 0.05), (*neck, 0.12), (*waist, 0.08), (*crown, soft), (0, top, 0.01)], rake if z < 0.2 else 0)

    return loft([
        section(0.126, (0.33, 0.615), (0.3, 0.7), (0.17, 0.765), (0.1, 0.83), (0.055, 1.012), 1.037),
        section(0.31, (0.375, 0.63), (0.329, 0.712), (0.165, 0.76), (0.11, 0.815), (0.055, 1.004), 1.047),
        section(0.5, (0.368, 0.61), (0.312, 0.688), (0.15, 0.742), (0.082, 0.81), (0.03, 0.996), 1.043),
        section(0.69, (0.352, 0.592), (0.298, 0.66), (0.135, 0.717), (0.06, 0.8), (0.016, 0.96), 1.0),
        section(0.9, (0.335, 0.57), (0.29, 0.636), (0.125, 0.686), (0.045, 0.757), (0.011, 0.86), 0.89),
        section(1.15, (0.313, 0.55), (0.268, 0.606), (0.112, 0.656), (0.033, 0.715), (0.01, 0.77), 0.79),
        section(1.45, (0.302, 0.53), (0.252, 0.595), (0.1, 0.63), (0.036, 0.675), (0.013, 0.7), 0.712),
        section(1.7, (0.286, 0.53), (0.24, 0.59), (0.098, 0.597), (0.06, 0.636), (0.03, 0.652), 0.657),
    ])


# The fin's edge (z, y), stepped where the air lets go of it.
FIN = [(0.672, 1.039), (0.846, 1.030), (0.850, 1.015), (0.941, 1.012), (0.945, 1.0), (1.036, 0.996), (1.039, 0.982),
       (1.130, 0.979), (1.133, 0.965), (1.225, 0.963), (1.234, 0.946), (1.428, 0.926), (1.611, 0.908), (1.64, 0.816), (1.679, 0.715)]


def sidepod():
    """The right sidepod: a lip swept back from the cockpit, a full flank over the undercut, the ramp down to the tail."""

    def section(z, foot, waist, lower, widest, shoulder, valley, haunch, rake=0.0):
        return (z, [(0.12, foot[1], 0), (*foot, 0.03), (*waist, 0.06), (*lower, 0.08), (*widest, 0.1), (*shoulder, 0.045), (*valley, 0.09), (*haunch, 0.04), (0.12, haunch[1], 0)], rake)

    return loft([
        section(-0.742, (0.24, 0.52), (0.246, 0.54), (0.252, 0.565), (0.256, 0.6), (0.253, 0.634), (0.24, 0.638), (0.2, 0.64)),
        section(-0.7, (0.27, 0.475), (0.285, 0.515), (0.30, 0.55), (0.312, 0.6), (0.305, 0.638), (0.29, 0.64), (0.24, 0.642)),
        section(-0.62, (0.36, 0.415), (0.405, 0.48), (0.45, 0.545), (0.478, 0.598), (0.462, 0.642), (0.4, 0.645), (0.3, 0.645)),
        section(-0.55, (0.405, 0.375), (0.455, 0.45), (0.535, 0.535), (0.59, 0.592), (0.572, 0.65), (0.5, 0.652), (0.33, 0.648)),
        section(-0.5, (0.42, 0.34), (0.475, 0.425), (0.58, 0.52), (0.645, 0.588), (0.622, 0.66), (0.54, 0.662), (0.35, 0.65)),
        section(-0.45, (0.428, 0.3), (0.485, 0.39), (0.6, 0.485), (0.69, 0.578), (0.66, 0.665), (0.56, 0.667), (0.36, 0.652)),
        section(-0.3, (0.445, 0.19), (0.5, 0.31), (0.62, 0.405), (0.708, 0.53), (0.68, 0.655), (0.57, 0.664), (0.38, 0.652)),
        section(-0.1, (0.46, 0.1), (0.505, 0.22), (0.617, 0.31), (0.717, 0.47), (0.69, 0.625), (0.58, 0.648), (0.385, 0.645)),
        section(0.1, (0.47, 0.085), (0.51, 0.19), (0.61, 0.262), (0.718, 0.41), (0.688, 0.585), (0.57, 0.624), (0.385, 0.632)),
        section(0.35, (0.47, 0.085), (0.505, 0.175), (0.598, 0.236), (0.700, 0.355), (0.665, 0.52), (0.54, 0.575), (0.372, 0.62)),
        section(0.6, (0.46, 0.085), (0.485, 0.172), (0.568, 0.234), (0.672, 0.335), (0.62, 0.468), (0.47, 0.525), (0.352, 0.603)),
        section(0.8, (0.43, 0.085), (0.455, 0.18), (0.53, 0.243), (0.629, 0.335), (0.565, 0.432), (0.428, 0.482), (0.332, 0.592)),
        section(0.96, (0.39, 0.09), (0.415, 0.195), (0.48, 0.275), (0.565, 0.362), (0.505, 0.428), (0.392, 0.465), (0.318, 0.587)),
        section(1.11, (0.335, 0.11), (0.36, 0.24), (0.405, 0.355), (0.46, 0.425), (0.43, 0.468), (0.357, 0.49), (0.308, 0.582)),
        section(1.2, (0.3, 0.13), (0.32, 0.27), (0.335, 0.41), (0.352, 0.482), (0.342, 0.522), (0.328, 0.545), (0.303, 0.578)),
        section(1.42, (0.265, 0.17), (0.28, 0.3), (0.297, 0.44), (0.312, 0.51), (0.31, 0.54), (0.306, 0.555), (0.296, 0.572)),
        section(1.7, (0.2, 0.3), (0.225, 0.38), (0.262, 0.44), (0.288, 0.51), (0.289, 0.54), (0.287, 0.55), (0.28, 0.567)),
    ], mirror=False)


def inlet():
    """What is taken out of the sidepod: its mouth, deep beside the cockpit and shallow outside, and the duct behind it."""
    mouth = [(0.268, 0.442), (0.335, 0.455), (0.41, 0.518), (0.5, 0.542), (0.582, 0.532), (0.61, 0.565), (0.588, 0.61), (0.42, 0.618), (0.268, 0.614)]
    middle = np.mean(mouth, axis=0)

    def section(z, share, towards=(0, 0)):
        return (z, [(*(middle + towards + (np.array(p) - middle) * share), 0.022) for p in mouth])

    return loft([section(-0.9, 1), section(-0.45, 1), section(-0.3, 0.92), section(-0.12, 0.75, (0.02, -0.02))], mirror=False, step=0.03)


def tail_opening():
    """What is taken out of the cover's tail: the arch over the exhaust, a lobe each side for the hot air."""
    lip = [(0, 0.44), (0.12, 0.432), (0.165, 0.44), (0.238, 0.447), (0.277, 0.484), (0.281, 0.545), (0.233, 0.581), (0.1, 0.588), (0.078, 0.607), (0.047, 0.636), (0, 0.647)]
    return loft([(z, [(x * s, y, 0.008) for x, y in lip]) for z, s in ((1.42, 0.85), (1.6, 0.96), (1.8, 1.0))], step=0.03, arc=4)


COCKPIT = [(0, -0.724), (0.121, -0.7), (0.181, -0.632), (0.178, -0.52), (0.157, -0.32), (0.157, 0.0), (0.112, 0.048), (0, 0.054)]
WINDOW = [(0.186, 0.892), (0.254, 0.895), (0.303, 0.847), (0.313, 0.81), (0.293, 0.775), (0.186, 0.771)]


def cockpit():
    half = np.array(COCKPIT)
    outline = smoothed(np.vstack([half, (half * [-1, 1])[-2:0:-1]]), [0.06, 0.08, 0.06, 0.1, 0.1, 0.05, 0.04, 0.05, 0.04, 0.05, 0.1, 0.1, 0.06, 0.08])
    return tube([np.column_stack([outline[:, 0] * s, np.full(len(outline), y), outline[:, 1] * s]) for y, s in ((0.36, 0.94), (0.6, 0.99), (0.95, 1.0))])


def airbox():
    mouth = [(0, 0.904), (0.056, 0.903), (0.067, 0.915), (0.05, 0.96), (0.033, 1.013), (0, 1.024)]
    return loft([(z, [(x * s, 0.96 + (y - 0.96) * s, 0.012) for x, y in mouth]) for z, s in ((0.05, 1.0), (0.2, 0.95), (0.33, 0.7))], step=0.04)


def skin():
    """The painted skin in one: every solid fused, the openings cut; what is dark in it apart."""
    fin = plate(FIN + [(1.692, 0.62), (0.95, 0.6), (0.6, 0.8), (0.47, 1.0), (0.49, 1.0415)], 0, 0.0125)
    window = plate(smoothed(WINDOW, 0.018), 0, 0.4)
    openings = [inlet(), tail_opening(), airbox()]
    mesh = sculpt.fused([tub(), cover(), sidepod(), fin], cuts=[*openings, cockpit(), window], sharp=[collar()], voxel=VOXEL, fillet=12, soften=1)
    thin, fine = sculpt.thinned(sculpt.relaxed(sculpt.right_half(mesh), 12), 24000)
    whole = sculpt.smooth_part(thin, fine)
    ways = [sculpt.nearest(o) for o in openings]

    def dark(middle, normal):
        """Well inside an opening; its lip keeps the paint, which `Car.metal` darkens to a clean edge."""
        x, y, z = middle.T
        near = np.min([way(middle) for way in ways], axis=0) < VOXEL
        lip = (z < 0.175) & (y > 0.86) | (z > 1.68) | (z < -0.44) & (z > -0.9)
        vent = (np.abs(z - 0.2) < 0.01) & (normal[:, 2] > 0.7) & (x > 0.2)
        return near & ~lip | vent

    inside, outside = sculpt.split(whole, dark)
    return outside, inside


def bulkhead():
    """The crash structure's dark inside, seen once the nose's tip is gone (`CarBody.broken`)."""
    ring = rounded([(0, 0.25, 0), (0.078, 0.25, 0.03), (0.096, 0.32, 0.1), (0.09, 0.395, 0.02), (0, 0.41, 0.1)])
    half = ring[ring[:, 0] >= -1e-9]
    return tube([np.column_stack([half, np.full(len(half), z)]) for z in (-2.535, -2.53)])


# --- The halo, the mirrors -------------------------------------------------------------------------


def halo():
    path = [(-0.24, 0.86, -0.41), (-0.13, 0.877, -0.54), (0, 0.88, -0.585), (0.13, 0.877, -0.54), (0.24, 0.86, -0.41), (0.28, 0.835, -0.29), (0.29, 0.809, -0.15), (0.287, 0.795, -0.02), (0.284, 0.774, 0.09), (0.281, 0.764, 0.145)]
    n = 60
    line = smooth_path(path, n)
    t = np.linspace(0, 1, n)
    height = monotone([0, 0.3, 0.55, 0.78, 0.88, 0.96, 1], [0.066, 0.064, 0.076, 0.074, 0.058, 0.032, 0.014])(t)
    hoop = sweep(line, 0.052 * monotone([0, 0.8, 1], [1, 0.95, 0.5])(t), height, around=24, square=2.6)
    # The pillar, long along the car and thin across it, from its foot up into the hoop.
    rings = []
    for y, ahead, behind, wide in ((0.655, -0.955, -0.7, 0.05), (0.69, -0.924, -0.727, 0.03), (0.715, -0.892, -0.745, 0.025), (0.742, -0.856, -0.757, 0.025),
                                   (0.775, -0.812, -0.738, 0.028), (0.81, -0.768, -0.69, 0.036), (0.845, -0.732, -0.62, 0.06), (0.88, -0.7, -0.56, 0.09)):
        a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
        rings.append(np.column_stack([np.cos(a) * wide / 2, np.full(28, y), (ahead + behind) / 2 + np.sin(a) * (behind - ahead) / 2]))
    pillar = tube(rings)
    # Where they meet it spreads forward into a wedge.
    wedge = loft([
        (-0.712, [(0, 0.848, 0), (0.006, 0.849, 0.003), (0.006, 0.86, 0.003), (0, 0.863, 0)]), (-0.69, [(0, 0.845, 0), (0.036, 0.852, 0.01), (0.03, 0.874, 0.014), (0, 0.885, 0.01)]),
        (-0.65, [(0, 0.848, 0), (0.07, 0.856, 0.01), (0.064, 0.888, 0.018), (0, 0.901, 0.03)]), (-0.6, [(0, 0.853, 0), (0.1, 0.86, 0.01), (0.095, 0.898, 0.018), (0, 0.908, 0.04)]),
        (-0.57, [(0, 0.862, 0), (0.105, 0.865, 0.01), (0.1, 0.892, 0.014), (0, 0.9, 0.04)]),
    ], step=0.01)
    mesh = sculpt.fused([hoop, pillar, wedge], voxel=0.003, fillet=14, soften=1)
    thin, fine = sculpt.thinned(sculpt.relaxed(sculpt.right_half(mesh), 10), 3200)
    frame = sculpt.smooth_part(thin, fine)
    # The small wing along its brow.
    brow = smooth_path([(0, 0.922, -0.6), (0.07, 0.921, -0.587), (0.14, 0.917, -0.55), (0.2, 0.909, -0.488), (0.243, 0.899, -0.41)], 16)
    out = np.column_stack([brow[:, 0], np.zeros(16), brow[:, 2] + 0.24])
    out /= np.linalg.norm(out, axis=1)[:, None]
    out[0] = (0, 0, -1)
    wing = [[p + o * w + [0, h, 0] for w, h in ((0.03, -0.007), (0.012, 0.001), (-0.006, 0.003), (-0.022, 0.001))] for p, o in zip(brow, out)]
    legs = [sweep([p + [0, 0.002, 0], p - [0, 0.03, 0]], 0.03, 0.006, up=(1, 0, 0), around=8) for p in (brow[5], brow[13])]
    return frame + sculpt.hard_part(sheet(wing, 0.007) + legs[0] + legs[1], bevel=0.0015)


def mirror():
    """The wing mirror: its housing swept back, its glass, the flat arm from the cockpit, its foot on the sidepod."""
    rings = []
    for x, share, ahead, behind in ((0.483, 0.8, -0.688, -0.645), (0.486, 0.94, -0.694, -0.641), (0.492, 1, -0.697, -0.638), (0.57, 1, -0.662, -0.606), (0.64, 0.97, -0.626, -0.578), (0.668, 0.9, -0.604, -0.567), (0.678, 0.76, -0.588, -0.562), (0.681, 0.5, -0.575, -0.561)):
        y, h = 0.742 + (x - 0.485) * 0.02, 0.033 * share
        ring = rounded([(ahead, y - h * 0.8, 0.018), (behind, y - h, 0.006), (behind, y + h, 0.006), (ahead, y + h * 0.7, 0.02)], mirror=False, arc=5, side=1)
        rings.append(np.column_stack([np.full(len(ring), x), ring[:, 1], ring[:, 0]]))
    housing = tube(rings)
    arm = [[(x, 0.7 + (x - 0.21) * 0.02 + bow, z) for z, bow in zip(np.linspace(a, b, 5), (-0.002, 0.002, 0.003, 0.002, -0.002))] for x, a, b in
           ((0.21, -0.704, -0.612), (0.26, -0.704, -0.612), (0.33, -0.704, -0.611), (0.395, -0.702, -0.609), (0.43, -0.7, -0.622), (0.47, -0.698, -0.637), (0.5, -0.692, -0.636))]
    leg = [[(x, y, z) for z in np.linspace(-0.704, -0.612, 4)] for x, y in ((0.216, 0.705), (0.217, 0.68), (0.219, 0.65))]
    foot = sheet([[(x, y, z + along) for along in (-0.036, -0.012, 0.012, 0.036)] for x, y, z in ((0.562, 0.64, -0.575), (0.556, 0.68, -0.6), (0.55, 0.72, -0.628))], 0.008)
    trim = sculpt.hard_part(housing, angle=50) + sculpt.hard_part(sheet(arm, 0.009) + sheet(leg, 0.013) + foot, bevel=0.002)
    # The glass, let into the housing's back.
    back = lambda x, y, off: (x, y + (x - 0.485) * 0.02, np.interp(x, [0.492, 0.57, 0.64, 0.668], [-0.638, -0.606, -0.578, -0.567]) + off)
    glass = sheet([[back(x, y, 0.0015) for y in (0.716, 0.768)] for x in np.linspace(0.498, 0.664, 8)], 0.002)
    edge = sheet([[back(x, y, 0.0005) for y in (0.7125, 0.7715)] for x in np.linspace(0.494, 0.669, 8)], 0.002)
    return {"trim": trim, "glass": sculpt.hard_part(glass), "dark": sculpt.hard_part(edge)}


# --- The wings ------------------------------------------------------------------------------------


def front_wing():
    """The front wing's right half: three elements, the endplate, the foot arched outside it."""
    ends = (False, True)
    main = aerofoil([(0, 0.09, -2.905, 0.385, 0.0, 0.062, 0.02), (0.1, 0.092, -2.892, 0.375, 0.0, 0.062, 0.02), (0.2, 0.101, -2.856, 0.35, 0.01, 0.062, 0.022),
                     (0.4, 0.137, -2.779, 0.315, 0.02, 0.065, 0.03), (0.55, 0.166, -2.72, 0.285, 0.03, 0.065, 0.035), (0.642, 0.182, -2.686, 0.265, 0.03, 0.065, 0.035)], ends=ends)
    second = aerofoil([(0.13, 0.112, -2.535, 0.115, 0.22, 0.085, 0.05), (0.22, 0.128, -2.515, 0.135, 0.24, 0.085, 0.05), (0.4, 0.158, -2.475, 0.16, 0.26, 0.085, 0.05),
                       (0.55, 0.178, -2.445, 0.165, 0.24, 0.085, 0.05), (0.642, 0.186, -2.425, 0.16, 0.2, 0.085, 0.05)])
    third = aerofoil([(0.13, 0.143, -2.427, 0.095, 0.2, 0.085, 0.05), (0.22, 0.167, -2.392, 0.12, 0.26, 0.085, 0.05), (0.34, 0.194, -2.342, 0.145, 0.32, 0.085, 0.05),
                      (0.46, 0.212, -2.304, 0.155, 0.27, 0.085, 0.05), (0.56, 0.22, -2.287, 0.158, 0.16, 0.085, 0.05), (0.642, 0.222, -2.277, 0.155, 0.08, 0.085, 0.05)])
    elements = sculpt.hard_part(main + second + third, angle=50)

    # The endplate: upright ahead, its tail turned in above and out below, its rear edge cut round the tyre.
    top = monotone([-2.69, -2.683, -2.668, -2.64, -2.59, -2.51, -2.4, -2.33, -2.3, -2.27, -2.122], [0.262, 0.283, 0.302, 0.322, 0.344, 0.369, 0.388, 0.394, 0.386, 0.375, 0.371])
    behind = monotone([0.1, 0.18, 0.27, 0.371], [-2.036, -2.068, -2.101, -2.122])
    rows = []
    for s in np.concatenate([np.linspace(0, 0.08, 6), np.linspace(0.08, 1, 18)[1:]]):
        high = top(-2.69 + s * 0.568)[0]
        low = 0.096 + 0.01 * s
        column = []
        for v in np.linspace(0, 1, 9):
            y = low + (high - low) * v
            z = -2.69 + s * (behind(y)[0] + 2.69)
            x = 0.642 + s**2 * ((1 - v) ** 1.4 * 0.06 - v * 0.036)
            column.append((x, y, z))
        rows.append(column)
    panel = sheet(rows, 0.008)
    # The foot: a gull's wing ahead that flattens to its tail.
    ahead = smooth_path([(0.645, 0.1, -2.676), (0.7, 0.118, -2.66), (0.745, 0.12, -2.648), (0.785, 0.128, -2.635), (0.832, 0.156, -2.617), (0.868, 0.135, -2.604), (0.897, 0.1, -2.594)], 24)
    aft = smooth_path([(0.7, 0.136, -2.036), (0.735, 0.142, -2.034), (0.775, 0.132, -2.03), (0.812, 0.116, -2.027), (0.85, 0.113, -2.023), (0.875, 0.108, -2.02), (0.893, 0.098, -2.018)], 24)
    foot = sheet([ahead * (1 - t) + aft * t for t in np.linspace(0, 1, 7)], 0.007)
    # The camera on its stalk, the hinge outside the panel.
    hinge = sweep([(0.61, 0.352, -2.31), (0.66, 0.352, -2.31)], 0.008, 0.008, around=8) + box((0.022, 0.03, 0.055), (0.668, 0.352, -2.31), 0.008)
    plates = sculpt.hard_part(panel + foot, bevel=0.0012) + sculpt.hard_part(hinge, bevel=0.002)

    # The flaps' brackets and the arm that turns them.
    brackets = Shape()
    for x, y, z in ((0.2, 0.125, -2.53), (0.615, 0.186, -2.45)):
        brackets += plate(smoothed([(z, y - 0.012), (z + 0.06, y + 0.035), (z + 0.2, y + 0.062), (z + 0.25, y + 0.06), (z + 0.12, y + 0.002)], 0.006), x, 0.005)
    brackets += sweep([(0.46, 0.225, -2.29), (0.462, 0.27, -2.28)], 0.014, 0.02, up=(0, 0, 1), around=10) + box((0.05, 0.006, 0.05), (0.46, 0.232, -2.27), 0.003)
    silver = Shape()
    for path in ([(0.095, 0.262, -2.43), (0.13, 0.235, -2.432), (0.165, 0.192, -2.42)], [(0.095, 0.235, -2.56), (0.13, 0.205, -2.545), (0.165, 0.158, -2.52)]):
        silver += sweep(smooth_path(path, 7), 0.007, 0.034, up=(0, 0, 1), around=8, square=4)
    silver += sweep([(0.602, 0.2, -2.455), (0.602, 0.234, -2.31), (0.602, 0.245, -2.2), (0.602, 0.238, -2.13)], 0.014, 0.007, around=8, square=4)
    return {"frontWing": elements, "endplate": plates, "carbon": sculpt.hard_part(brackets, bevel=0.001), "metal": sculpt.hard_part(silver)}


def pylons():
    """What carries the front wing: the nose's flanks flared down onto its plane, splayed at their foot."""
    outer = [(0.07, 0.272), (0.1, 0.264), (0.127, 0.231), (0.14, 0.19), (0.146, 0.146), (0.155, 0.13), (0.178, 0.122), (0.182, 0.095)]
    inner = [(0.122, 0.095), (0.12, 0.14), (0.108, 0.177), (0.085, 0.207), (0.055, 0.225)]
    ring = smoothed(outer + inner, [0.01, 0.02, 0.02, 0.02, 0.012, 0.01, 0.004, 0.002, 0.002, 0.02, 0.02, 0.02, 0.01], arc=4)
    middle = ring.mean(0)
    rings = [np.column_stack([middle + (ring - middle) * s, np.full(len(ring), z)]) for z, s in ((-2.864, 0.93), (-2.86, 1), (-2.74, 1), (-2.61, 1), (-2.606, 0.94))]
    return tube(rings)


def rear_wing():
    """The rear wing's right half: the main plane, the flap, the endplate with its light, a pylon, the flap's actuator."""
    ends = (False, True)
    main = aerofoil([(0, 0.838, 1.935, 0.306, -0.075, 0.085, 0.05), (0.2, 0.843, 1.935, 0.306, -0.066, 0.085, 0.048), (0.4, 0.864, 1.933, 0.307, -0.018, 0.08, 0.04), (0.57, 0.887, 1.932, 0.307, 0.0, 0.075, 0.03)], ends=ends, rows=16, half=14)
    second = aerofoil([(0, 0.822, 2.222, 0.136, 0.585, 0.09, 0.05), (0.1, 0.823, 2.222, 0.136, 0.58, 0.09, 0.05), (0.2, 0.83, 2.222, 0.134, 0.55, 0.09, 0.05), (0.4, 0.867, 2.222, 0.128, 0.43, 0.09, 0.045), (0.57, 0.9, 2.222, 0.123, 0.29, 0.09, 0.04)], ends=ends, rows=16, half=9)
    third = aerofoil([(0, 0.899, 2.322, 0.1, 0.8, 0.09, 0.04), (0.2, 0.902, 2.322, 0.098, 0.785, 0.09, 0.04), (0.4, 0.918, 2.322, 0.088, 0.66, 0.09, 0.035), (0.57, 0.936, 2.324, 0.077, 0.49, 0.09, 0.03)], ends=ends, rows=16, half=8)
    flap = second + third
    # The silver hinges over its two slots.
    hinges = Shape()
    for x, y, z in ((0, 0.84, 2.237), (0.245, 0.856, 2.237), (0.55, 0.912, 2.235), (0, 0.914, 2.33), (0.285, 0.922, 2.33)):
        hinges += sweep([(x, y - 0.012, z - 0.026), (x, y - 0.002, z - 0.004), (x, y + 0.016, z + 0.018)], 0.022, 0.01, around=8, square=4)

    line = [(0.5655, 0.9665, 1.985, 2.5), (0.572, 0.963, 1.965, 2.502), (0.5765, 0.95, 1.945, 2.502), (0.578, 0.915, 1.928, 2.502), (0.578, 0.86, 1.919, 2.502), (0.577, 0.81, 1.93, 2.501), (0.573, 0.778, 1.966, 2.493), (0.554, 0.735, 1.992, 2.478),
            (0.516, 0.683, 2.017, 2.461), (0.469, 0.62, 2.047, 2.44), (0.431, 0.555, 2.08, 2.418), (0.398, 0.503, 2.106, 2.401), (0.381, 0.475, 2.122, 2.392), (0.374, 0.44, 2.245, 2.38), (0.372, 0.41, 2.352, 2.371)]
    down = np.array([-p[1] for p in line])
    at = monotone(down, np.array([(p[0], p[2], p[3]) for p in line]))
    steps = np.unique(np.concatenate([down, np.linspace(down[0], down[-1], 18)]))
    panel = sheet([[(x, -d, a + (b - a) * t) for t in np.linspace(0, 1, 9)] for d, (x, a, b) in zip(steps, at(steps))], 0.009)
    lamp = box((0.011, 0.16, 0.008), (0.5765, 0.883, 2.505), 0.002)

    rows = []
    for x, y, a, b in ((0.099, 0.838, 1.975, 2.13), (0.098, 0.8, 1.945, 2.09), (0.097, 0.74, 1.902, 2.045), (0.096, 0.66, 1.868, 2.015), (0.093, 0.6, 1.845, 2.0), (0.08, 0.54, 1.82, 1.985), (0.064, 0.48, 1.79, 1.97), (0.058, 0.42, 1.76, 1.96)):
        rows.append([(x, y, a + (b - a) * t) for t in np.linspace(0, 1, 5)])
    stay = sheet(rows, 0.008)
    arch = [(1.94, 0.845), (1.95, 0.94), (1.966, 1.003), (2.0, 1.026), (2.155, 1.029), (2.196, 1.02), (2.2, 0.99), (2.1, 0.988), (2.045, 0.972), (2.035, 0.92), (2.06, 0.86)]
    actuator = plate(smoothed(arch, 0.02), 0, 0.018)
    link = sweep([(0, 0.995, 2.185), (0, 0.874, 2.285)], 0.012, 0.016, around=10)
    # Only their right halves.
    return {
        "rearWing.wing": sculpt.hard_part(main, angle=50), "rearFlap.wing": sculpt.hard_part(flap, angle=50), "rearPlate.wing": sculpt.hard_part(panel, bevel=0.0012), "rearPlate.lamp": sculpt.hard_part(lamp),
        "rearWing.carbon": sculpt.hard_part(stay, bevel=0.0015) + sculpt.half_part(actuator, bevel=0.004), "rearFlap.metal": sculpt.half_part(link + hinges),
    }


# --- The floor, the tail, the suspension ----------------------------------------------------------


def floor():
    """The floor from its bib to the diffuser: its rolled edge, the keel under the cockpit, the diffuser's roof and belly."""

    def section(z, half, low, lip):
        return (z, [(0, low, 0), (half - 0.03, low + 0.002, 0.02), (half, low + 0.02, 0.012), (half, lip, 0.003), (half - 0.012, lip + 0.002, 0.004), (half - 0.03, low + 0.03, 0.02), (0, low + 0.024, 0)])

    plank = loft([
        section(-0.72, 0.3, 0.056, 0.095), section(-0.6, 0.4, 0.056, 0.1), section(-0.5, 0.54, 0.057, 0.105), section(-0.4, 0.67, 0.058, 0.122), section(-0.306, 0.731, 0.06, 0.135), section(-0.1, 0.739, 0.061, 0.137), section(0.02, 0.734, 0.062, 0.118),
        section(0.08, 0.706, 0.063, 0.113), section(0.9, 0.704, 0.072, 0.118), section(1.25, 0.7, 0.077, 0.125), section(1.415, 0.695, 0.08, 0.145),
    ], step=0.06, arc=3, side=0)
    behind = loft([(z, [(0, y, 0), (w * 0.6, y, 0.02), (w, y, 0.01), (w, y + 0.018, 0.006), (w * 0.6, y + 0.02, 0.02), (0, y + 0.02, 0)]) for z, w, y in ((1.38, 0.5, 0.085), (1.47, 0.43, 0.1), (1.58, 0.372, 0.118), (1.75, 0.345, 0.17), (1.92, 0.345, 0.25), (2.04, 0.345, 0.3), (2.125, 0.345, 0.327))], step=0.04, arc=3, side=0)
    belly = loft([(z, [(0, low, 0), (w * 0.72, low + 0.003, 0.04), (w, low + 0.05, 0.03), (w * 1.06, high, 0.01), (0, high, 0)], 0.9) for z, w, low, high in ((1.1, 0.2, 0.075, 0.1), (1.35, 0.235, 0.088, 0.13), (1.55, 0.252, 0.11, 0.19), (1.7, 0.258, 0.132, 0.26), (1.8, 0.255, 0.15, 0.3))], step=0.04, arc=4, side=1)
    # The keel that holds the bib, and the bib's raised wings.
    keel = plate(smoothed([(-1.19, 0.33), (-1.19, 0.08), (-1.218, 0.049), (-1.0, 0.049), (-1.05, 0.076), (-1.056, 0.189), (-1.106, 0.225), (-1.111, 0.33)], [0.001, 0.02, 0.001, 0.001, 0.02, 0.03, 0.03, 0.001]), 0, 0.022)
    bib = sheet([[(x, y + 0.01 * t, -1.19 + (0.03 + 0.5 * t) + 0.25 * x * (1 - t)) for x, y in ((0, 0.053), (0.08, 0.053), (0.15, 0.058), (0.205, 0.08), (0.25, 0.115), (0.283, 0.152))] for t in np.linspace(0, 1, 5)], 0.012)
    walls = plate(smoothed([(1.44, 0.08), (1.5, 0.16), (1.7, 0.235), (1.95, 0.3), (2.115, 0.335), (2.14, 0.32), (2.135, 0.15), (2.05, 0.135), (1.8, 0.085), (1.55, 0.06)], 0.012, arc=3), 0.35, 0.02)
    made = sculpt.half_part(plank, bevel=0.0) + sculpt.half_part(behind) + sculpt.half_part(belly) + sculpt.half_part(keel, bevel=0.004)
    return made + sculpt.hard_part(bib + walls, bevel=0.0015)


def floor_details():
    """On the floor ahead of the rear wheel: the ramp to the gearbox, the slanted vanes; the winglets inside the wheel."""
    ramp = sheet([[(0.5 - 0.17 * t - 0.03 * v + 0.05 * (1 - t) * v, 0.085 + (0.05 + 0.11 * t) * np.sin(v * np.pi / 2), 1.23 + 0.22 * t + 0.07 * v) for v in np.linspace(0, 1, 6)] for t in np.linspace(0, 1, 9)], 0.007)
    carbon = ramp
    # The tail's upper wing, over the diffuser; the stack beside the tyre.
    carbon += aerofoil([(0.05, 0.41, 2.0, 0.135, 0.06, 0.12, 0.03), (0.39, 0.412, 2.0, 0.135, 0.06, 0.12, 0.03)], rows=6)
    for y in (0.2, 0.3):
        carbon += aerofoil([(0.36, y, 2.0, 0.11, 0.3, 0.1, 0.04), (0.42, y + 0.004, 1.995, 0.11, 0.3, 0.1, 0.04), (0.47, y + 0.02, 1.98, 0.11, 0.3, 0.1, 0.04)], rows=5, half=7)
    carbon += plate(smoothed([(1.93, 0.17), (1.95, 0.4), (2.06, 0.43), (2.12, 0.41), (2.12, 0.205), (2.178, 0.13), (2.155, 0.112), (2.05, 0.11)], 0.008), 0.47, 0.007)
    metal = Shape()
    for x, z in ((0.583, 1.21), (0.612, 1.165), (0.64, 1.12)):
        metal += sheet([[(x + 0.07 * t + 0.012 * v, 0.088 + 0.045 * v, z - 0.105 * t + 0.02 * v) for v in np.linspace(0, 1, 4)] for t in np.linspace(0, 1, 6)], 0.0045)
    return sculpt.hard_part(carbon, angle=50, bevel=0.001), sculpt.hard_part(metal)


def boards():
    """The board behind the front wheel: its panel, three slats back to the floor, the shelf under them, its stays."""
    panel = []
    for t in np.linspace(0, 1, 8):
        low, high = 0.097 + 0.043 * t**2, 0.489 + 0.002 * t
        curl = 0.006 * (2 * t - 1) ** 8
        panel.append([(0.874 + 0.014 * t - 0.012 * v**3, low + curl + (high - low - 2 * curl) * v, -0.995 + 0.165 * t) for v in np.linspace(0, 1, 7)])
    carbon = sheet(panel, 0.01)

    def slat(low, high, tail, tip):
        """From the panel back to `tail`, its end cut to a point at height `tip`."""
        rows = []
        for t in (0, 0.4, 0.8, 0.87, 0.94, 1.0):
            z = -0.835 + (tail + 0.835) * t
            x = 0.887 - 0.3 * (z + 0.835) ** 1.0
            shut = max(0.0, (t - 0.8) / 0.2) if tip is not None else 0.0
            a = low + 0.008 * t + ((tip or 0) - low - 0.008) * shut * 0.8
            b = high + 0.004 * t + ((tip or 0) - high) * shut * 0.95
            rows.append([(x - 0.02 * v, a + (b - a) * v, z) for v in (0, 0.5, 1)])
        return sheet(rows, 0.0065)

    carbon += slat(0.3, 0.369, -0.468, 0.33) + slat(0.232, 0.292, -0.301, 0.25) + slat(0.143, 0.222, -0.301, None)
    shelf = [[((0.69 - 0.06 * t) + ((0.872 - 0.135 * t) - (0.69 - 0.06 * t)) * v, 0.098 + 0.03 * t + 0.012 * np.sin(v * np.pi), -0.965 + 0.655 * t) for v in np.linspace(0, 1, 7)] for t in np.linspace(0, 1, 6)]
    carbon += sheet(shelf, 0.007)
    carbon += sweep([(0.205, 0.443, -1.005), (0.86, 0.135, -0.985)], 0.055, 0.02, around=14)
    for x, y, z in ((0.79, 0.22, -0.62), (0.75, 0.2, -0.46)):
        carbon += box((0.006, 0.2, 0.03), (x, y, z), 0.002)
    return {"carbon": sculpt.hard_part(carbon, bevel=0.0015), "metal": sculpt.hard_part(sweep([(0.225, 0.43, -1.05), (0.872, 0.128, -1.0)], 0.007, 0.007, around=8))}


def tail():
    """The gearbox's fairing and its squared crash structure, the rain light in its ring, the exhaust."""

    def section(z, half, low, high):
        return (z, [(0, low, 0), (half, low, 0.022), (half, high, 0.018), (0, high, 0)])

    beam = loft([section(1.4, 0.1, 0.2, 0.42), section(1.75, 0.09, 0.25, 0.44), section(1.98, 0.062, 0.29, 0.455), section(2.1, 0.056, 0.31, 0.47), section(2.29, 0.06, 0.322, 0.473), section(2.39, 0.054, 0.307, 0.474), section(2.556, 0.052, 0.307, 0.475), section(2.588, 0.051, 0.338, 0.475), section(2.592, 0.048, 0.342, 0.471)], step=0.03)
    glass = box((0.09, 0.128, 0.006), (0, 0.397, 2.592), 0.018)
    a = np.linspace(0, 2 * np.pi, 36, endpoint=False)
    ring = tube([[(np.cos(t) * (0.0305 + r), 0.397 + np.sin(t) * (0.0415 + r), 2.595 + h) for r, h in ((-0.0085, 0), (-0.007, 0.003), (0.007, 0.003), (0.0085, 0))] for t in a], loop=True)
    pipe = turned([(1.6, 0.052), (1.93, 0.05), (1.968, 0.05), (1.971, 0.0475), (1.965, 0.0455), (1.72, 0.044)], (0, 0.523, 0), closed=(True, False))
    inside = turned([(1.9, 0.0452), (1.74, 0.0442)], (0, 0.523, 0), closed=(False, True))
    hollow = Shape(inside.points, [f[::-1] for f in inside.faces])
    return {"carbon": sculpt.half_part(beam, bevel=0.0), "glass": sculpt.half_part(glass), "lamp": sculpt.half_part(ring), "metal": sculpt.half_part(pipe, angle=40), "dark": sculpt.half_part(hollow)}


def suspension():
    """Wishbones, rods, the drive shaft, each shaped to the air, out to the hubs."""

    def arm(a, b, chord=0.065, thick=0.018, reach=0.66):
        a, b = np.array(a, float), np.array(b, float)
        out = a + (b - a) * (reach - a[0]) / (b[0] - a[0])
        inner = a - (b - a) / np.linalg.norm(b - a) * 0.03
        return sweep([inner, a, (a + out) / 2, out], [chord * 1.25, chord * 1.08, chord, chord], [thick * 1.25, thick * 1.05, thick, thick], around=18)

    arms = arm((0.15, 0.583, -1.742), (0.6, 0.532, -1.65), 0.085, 0.024)
    arms += arm((0.2, 0.562, -1.6), (0.574, 0.402, -1.625), 0.082, 0.028)
    arms += arm((0.2, 0.43, -1.27), (0.565, 0.518, -1.56), 0.07, 0.022)
    arms += arm((0.16, 0.392, -1.79), (0.572, 0.36, -1.69), 0.072, 0.024)
    arms += arm((0.185, 0.272, -1.43), (0.545, 0.291, -1.585), 0.072, 0.022)
    # Behind.
    arms += arm((0.1, 0.537, 1.79), (0.54, 0.546, 1.86), 0.095, 0.022, 0.6)
    arms += arm((0.27, 0.495, 1.44), (0.54, 0.53, 1.66), 0.06, 0.02, 0.6)
    arms += arm((0.2, 0.23, 1.4), (0.56, 0.19, 1.71), 0.06, 0.018, 0.6)
    arms += arm((0.1, 0.25, 1.93), (0.56, 0.19, 1.77), 0.06, 0.018, 0.6)
    arms += arm((0.08, 0.35, 1.77), (0.56, 0.362, 1.75), 0.06, 0.03, 0.6)
    arms += arm((0.15, 0.27, 1.62), (0.55, 0.49, 1.71), 0.036, 0.03, 0.59)
    return arms


def small_parts():
    """On the nose and the airbox: the cameras, the pitot, the aerials, the horns; `camera`: the one over the airbox."""
    carbon = Shape()
    carbon += aerofoil([(0.12, 0.509, -1.973, 0.163, 0.0, 0.27, 0), (0.25, 0.509, -1.973, 0.163, 0.0, 0.27, 0), (0.262, 0.509, -1.971, 0.158, 0.0, 0.24, 0), (0.27, 0.509, -1.962, 0.14, 0.0, 0.12, 0)], rows=14, half=10)
    # The horns: a blade each side of the airbox, a flag upright at its tip.
    carbon += aerofoil([(0.04, 0.985, 0.335, 0.115, 0.0, 0.17, 0), (0.12, 0.98, 0.335, 0.115, 0.0, 0.17, 0), (0.162, 0.985, 0.337, 0.11, 0.0, 0.15, 0)], rows=6)
    carbon += plate(smoothed([(0.331, 0.985), (0.331, 1.042), (0.443, 1.041), (0.446, 0.99), (0.458, 0.972), (0.44, 0.951), (0.4, 0.955), (0.345, 0.975)], [0.004, 0.003, 0.003, 0.004, 0.01, 0.015, 0.02, 0.01]), 0.16, 0.012)
    thin = Shape()
    thin += sweep([(0.012, 0.6, -1.792), (0.012, 0.69, -1.792), (0.002, 0.725, -1.794), (0, 0.76, -1.795), (0, 0.848, -1.796)], 0.005, 0.005, up=(0, 0, 1), around=8)
    thin += sweep([(0, 0.847, -1.794), (0, 0.835, -1.893)], 0.005, 0.005, around=8) + sweep([(0, 0.79, -1.794), (0, 0.78, -1.893)], 0.005, 0.005, around=8)
    thin += sweep([(0, 0.68, -1.258), (0, 0.912, -1.287)], [0.004, 0.002], [0.004, 0.002], up=(0, 0, 1), around=8) + sweep([(0, 0.69, -1.01), (0, 0.754, -1.01)], 0.004, 0.004, up=(0, 0, 1), around=8)
    camera = tube([np.column_stack([outline[:, 0], np.full(len(outline), y), outline[:, 1]]) for y, a, b, w in ((1.03, 0.166, 0.338, 0.02), (1.06, 0.163, 0.346, 0.021), (1.09, 0.176, 0.352, 0.024), (1.125, 0.19, 0.36, 0.03)) for outline in [smoothed([(-w, a + 0.012), (0, a), (w, a + 0.012), (w, b - 0.03), (0, b), (-w, b - 0.03)], 0.012, arc=3)]])
    top = aerofoil([(-0.134, 1.131, 0.215, 0.13, 0.0, 0.16, -0.02), (-0.12, 1.131, 0.195, 0.168, 0.0, 0.2, -0.02), (0.12, 1.131, 0.195, 0.168, 0.0, 0.2, -0.02), (0.134, 1.131, 0.215, 0.13, 0.0, 0.16, -0.02)], rows=16, half=8)
    fins = plate([(0.222, 1.145), (0.232, 1.172), (0.24, 1.172), (0.252, 1.145)], 0.0, 0.006) + plate([(0.312, 1.142), (0.322, 1.166), (0.33, 1.166), (0.345, 1.14)], 0.0, 0.006)
    return sculpt.hard_part(carbon, angle=50, bevel=0.0015) + sculpt.half_part(thin), sculpt.half_part(camera) + sculpt.half_part(top, angle=50) + sculpt.half_part(fins)


def car():
    """Every part of the file: `<piece>.<finish>`, as `CarBody` puts them together."""
    painted, dark = skin()
    feet = floor()
    detail, vanes = floor_details()
    stern = tail()
    small, camera = small_parts()
    parts = {
        "chassis.body": painted,
        "chassis.dark": dark + sculpt.half_part(bulkhead()) + stern["dark"] + sculpt.half_part(box((0.3, 0.01, 2.1), (0, 0.052, 0.1), 0.004)),
        "chassis.halo": halo(),
        "chassis.floor": feet,
        "chassis.carbon": stern["carbon"] + detail + small + sculpt.hard_part(suspension(), angle=60) + sculpt.hard_part(pylons(), angle=50),
        "chassis.metal": stern["metal"] + vanes,
        "chassis.glass": stern["glass"],
        "chassis.lamp": stern["lamp"],
        "chassis.camera": camera,
    }
    for piece, made in (("mirror", mirror()), ("frontWing", front_wing()), ("board", boards())):
        for finish, part in made.items():
            parts[f"{piece}.{finish}"] = part
    parts.update(rear_wing())
    return parts
