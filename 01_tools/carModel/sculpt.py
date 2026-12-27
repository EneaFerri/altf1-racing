"""Blender's part: fusing solids with filleted joints, thinning meshes out, normals, and the file the apps read."""

import struct

import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

from shapes import Shape

# The file's whole numbers to a metre: an eighth of a millimetre each.
UNITS = 8000


def mesh_object(name, shape):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in shape.points], [], shape.faces)
    mesh.update()
    made = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(made)
    return made


def evaluated(made):
    """The object's mesh with its modifiers applied, as a new mesh; the object goes."""
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(made.evaluated_get(graph), depsgraph=graph)
    bpy.data.objects.remove(made, do_unlink=True)
    return mesh


def _object_node(tree, made):
    node = tree.nodes.new("GeometryNodeObjectInfo")
    node.inputs["Object"].default_value = made
    return node.outputs["Geometry"]


def fused(solids, cuts=(), voxel=0.004, fillet=6, soften=1, sharp=()):
    """One skin over `solids`, their joints filleted (`fillet`: the more, the rounder), `cuts` taken out of it.

    `sharp`: solids added after the fillets. All of them closed shapes; the skin is as fine as `voxel` (m).
    """
    tree = bpy.data.node_groups.new("fuse", "GeometryNodeTree")
    tree.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    inputs = []

    def link(a, b):
        tree.links.new(a, b)

    def grid(shape):
        made = mesh_object("solid", shape)
        made.hide_render = True
        inputs.append(made)
        node = tree.nodes.new("GeometryNodeMeshToSDFGrid")
        node.inputs["Voxel Size"].default_value = voxel
        node.inputs["Band Width"].default_value = 4
        link(_object_node(tree, made), node.inputs["Mesh"])
        return node.outputs[0]

    def boolean(operation, a, b):
        node = tree.nodes.new("GeometryNodeSDFGridBoolean")
        node.operation = operation
        if operation == "DIFFERENCE":
            link(a, node.inputs[0])
            link(b, node.inputs[1])
        else:
            # The union's grids share one socket.
            wide = node.inputs[1]
            link(a, wide)
            link(b, wide)
        return node.outputs[0]

    whole = grid(solids[0])
    for shape in solids[1:]:
        whole = boolean("UNION", whole, grid(shape))
    if fillet:
        node = tree.nodes.new("GeometryNodeSDFGridFillet")
        node.inputs["Iterations"].default_value = fillet
        link(whole, node.inputs[0])
        whole = node.outputs[0]
    for shape in sharp:
        whole = boolean("UNION", whole, grid(shape))
    for shape in cuts:
        whole = boolean("DIFFERENCE", whole, grid(shape))
    if soften:
        node = tree.nodes.new("GeometryNodeSDFGridMean")
        node.inputs["Iterations"].default_value = soften
        link(whole, node.inputs[0])
        whole = node.outputs[0]
    out = tree.nodes.new("GeometryNodeGridToMesh")
    out.inputs["Threshold"].default_value = 0.0
    link(whole, out.inputs[0])
    link(out.outputs[0], tree.nodes.new("NodeGroupOutput").inputs[0])

    host = mesh_object("fused", Shape())
    host.modifiers.new("fuse", "NODES").node_group = tree
    mesh = evaluated(host)
    for made in inputs:
        bpy.data.objects.remove(made, do_unlink=True)
    bpy.data.node_groups.remove(tree)
    return mesh


def right_half(mesh):
    """Only what lies right of the car's middle, its cut edge exactly on it."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    for v in bm.verts:
        if abs(v.co.x) < 1e-4:
            v.co.x = 0
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def relaxed(mesh, times):
    """Eased of the voxels' ripples: each point towards its neighbours and back (Taubin), the outline kept."""
    if not times:
        return mesh
    n = len(mesh.vertices)
    p = np.empty(n * 3)
    mesh.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    edges = np.empty(len(mesh.edges) * 2, int)
    mesh.edges.foreach_get("vertices", edges)
    a, b = edges[0::2], edges[1::2]
    count = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1)[:, None]
    for _ in range(times):
        for share in (0.5, -0.52):
            total = np.zeros_like(p)
            for k in range(3):
                total[:, k] = np.bincount(a, p[b, k], n) + np.bincount(b, p[a, k], n)
            p += share * (total / count - p)
    mesh.vertices.foreach_set("co", p.ravel())
    mesh.update()
    return mesh


def thinned(mesh, triangles):
    """At most `triangles`, fewest where it is flat; its normals still those of the fine skin."""
    fine = mesh.copy()
    made = bpy.data.objects.new("thin", mesh)
    bpy.context.collection.objects.link(made)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    now = len(bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if now > triangles:
        modifier = made.modifiers.new("thin", "DECIMATE")
        modifier.ratio = triangles / now
        modifier.use_collapse_triangulate = True
    thin = evaluated(made)
    return thin, fine


class Part:
    """Triangles ready for the apps: points, their normals, three indices each."""

    def __init__(self, points, normals, indices):
        self.points, self.normals, self.indices = points, normals, indices

    def __add__(self, other):
        return Part(np.vstack([self.points, other.points]), np.vstack([self.normals, other.normals]), np.vstack([self.indices, other.indices + len(self.points)]))


def _part(points, normals):
    """Corner by corner data with its repeats joined."""
    key = np.column_stack([np.round(points, 5), np.round(normals, 2)])
    _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
    indices = index.reshape(-1, 3)
    good = (indices[:, 0] != indices[:, 1]) & (indices[:, 1] != indices[:, 2]) & (indices[:, 0] != indices[:, 2])
    return Part(points[first], normals[first], indices[good])


def _eased(normals, mesh, times):
    """Normals averaged with their neighbours', but not across an edge: reflections run clean over the skin."""
    edges = np.empty(len(mesh.edges) * 2, int)
    mesh.edges.foreach_get("vertices", edges)
    a, b = edges[0::2], edges[1::2]
    for _ in range(times):
        alike = (normals[a] * normals[b]).sum(1) > 0.95
        total = normals.copy()
        for k in range(3):
            total[:, k] += np.bincount(a[alike], normals[b[alike], k], len(normals)) + np.bincount(b[alike], normals[a[alike], k], len(normals))
        normals = total / np.linalg.norm(total, axis=1)[:, None]
    return normals


def smooth_part(thin, fine):
    """A thinned skin lit as its fine one."""
    tree = BVHTree.FromPolygons([v.co for v in fine.vertices], [p.vertices for p in fine.polygons])
    smooth = np.empty(len(fine.vertices) * 3)
    fine.vertices.foreach_get("normal", smooth)
    smooth = _eased(smooth.reshape(-1, 3), fine, 6)
    normals = np.empty((len(thin.vertices), 3))
    for i, v in enumerate(thin.vertices):
        near, _, face, _ = tree.find_nearest(v.co)
        around = fine.polygons[face].vertices
        weight = np.array([1 / ((fine.vertices[j].co - near).length + 1e-5) for j in around])
        n = (smooth[list(around)] * weight[:, None]).sum(0)
        if abs(v.co.x) < 1e-6:
            n[0] = 0
        normals[i] = n / (np.linalg.norm(n) + 1e-12)
    points = np.array([v.co for v in thin.vertices])
    faces = np.array([p.vertices for p in thin.polygons])
    return Part(points, normals, faces)


def hard_part(shape, angle=32, bevel=0.0):
    """A shape of flat and bent panels: smooth but for its edges sharper than `angle` (degrees), those bevelled."""
    made = mesh_object("hard", shape)
    if bevel:
        modifier = made.modifiers.new("bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        modifier.limit_method = "ANGLE"
        modifier.angle_limit = np.radians(angle)
        modifier.harden_normals = False
    mesh = evaluated(made)
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=np.radians(angle))
    mesh.calc_loop_triangles()
    loops = np.array([t.loops for t in mesh.loop_triangles]).ravel()
    vertices = np.array([t.vertices for t in mesh.loop_triangles]).ravel()
    normals = np.array([n.vector for n in mesh.corner_normals])
    points = np.array([v.co for v in mesh.vertices])
    return _part(points[vertices], normals[loops])


def split(part, belongs):
    """The part's triangles for which `belongs(middle, normal)` holds, and the rest."""
    middle = part.points[part.indices].mean(1)
    normal = part.normals[part.indices].mean(1)
    inside = belongs(middle, normal)

    def kept(indices):
        used, moved = np.unique(indices, return_inverse=True)
        return Part(part.points[used], part.normals[used], moved.reshape(-1, 3))

    return kept(part.indices[inside]), kept(part.indices[~inside])


def nearest(shape):
    """How far points are from a shape's surface (m)."""
    tree = BVHTree.FromPolygons([tuple(p) for p in shape.points], shape.faces)
    return lambda points: np.array([tree.find_nearest(tuple(p))[3] for p in points])


def write(path, parts):
    """The apps' file (`CarModel.swift`): for each part its name, its points (`UNITS` to a metre), normals and triangles."""
    out = bytearray(b"CAR1") + struct.pack("<I", len(parts))
    for name, part in sorted(parts.items()):
        label = name.encode()
        points = np.round(part.points * UNITS).astype("<i2")
        normals = np.round(part.normals * 32767).astype("<i2")
        assert len(points) < 65536, f"{name}: too many points"
        out += struct.pack("<III", len(label), len(points), len(part.indices)) + label
        out += points.tobytes() + normals.tobytes() + part.indices.astype("<u2").tobytes()
    with open(path, "wb") as file:
        file.write(out)
    return len(out)


def half_part(shape, angle=32, bevel=0.0):
    """`hard_part` of the right half of a shape that stands across the car's middle."""
    whole = hard_part(shape, angle, bevel)
    p, n = whole.points[whole.indices], whole.normals[whole.indices]
    points, normals = [], []
    for corner, normal in zip(p, n):
        # Cut each triangle at the middle: what lies right of it, fanned.
        ring = []
        for k in range(3):
            a, b, na, nb = corner[k], corner[(k + 1) % 3], normal[k], normal[(k + 1) % 3]
            if a[0] >= 0:
                ring.append((a, na))
            if (a[0] >= 0) != (b[0] >= 0):
                s = a[0] / (a[0] - b[0])
                cut, mixed = a + (b - a) * s, na + (nb - na) * s
                cut[0] = 0
                ring.append((cut, mixed / np.linalg.norm(mixed)))
        for k in range(1, len(ring) - 1):
            for q, m in (ring[0], ring[k], ring[k + 1]):
                points.append(q)
                normals.append(m)
    return _part(np.array(points), np.array(normals))
