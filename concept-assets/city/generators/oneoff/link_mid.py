"""Put the mid-range buildings of mid_buildings.py in the scene (v08 -> v09).

    cd concept-assets/city/generators
    B="flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python"
    $B "$PWD/mid_buildings.py" --                         # models them all
    $B "$PWD/oneoff/link_mid.py" -- Atlantian_plaza_blockout-v08.blend Atlantian_plaza_blockout-v09.blend

Scene names are files in concept-assets/city, or absolute paths.
- Every AVN_AP_block_park_* and MID_mid_* empty keeps its name and place; its old parts go and it instances the linked file.
- Each flower tower gets a second empty, MID_mid_<nn>_flower, on its roof. It is not turned: a flower's file is modelled in
  the world's axes, facing the sun.
- NBHD_belt_* are not shared meshes but one mesh a plot, ground included. In the PLOTS below the bodies (the plain boxes of
  MAT_AP_Stone and all that stands on them) are replaced within the mesh; the ground, water and trees stay as they are.
- Points of the TREES_* scatters that stood on the replaced roofs go.
The input is never saved and nothing that exists is overwritten.
"""
import math
import os
import sys
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import mid_buildings as mb  # noqa: E402
import split_buildings as sb  # noqa: E402

# The belt plots the hero camera sees, between and above the avenue's houses, with the bodies it sees in each: numbered from
# the nearest to the camera. Each of these is (number: crown, palette); the plot's other bodies stay plain.
PLOTS = {
    "NBHD_belt_resi_v2_s5_0046": {8: ("vault", 4), 4: ("copper", 1)},
    "NBHD_belt_resi_v2_s0_0000": {4: ("copper", 4)},
    "NBHD_belt_resi_v1_s0_0038": {6: ("hip", 6)},
    "NBHD_belt_comm_v1_s0_0018": {4: ("dome", 1), 2: ("terraces", 0), 6: ("wing", 2)},
    "NBHD_belt_resi_v1_s5_0037": {1: ("hip", 2), 2: ("wing", 0)},
    "NBHD_belt_resi_v1_s0_0000": {7: ("vault", 2), 4: ("hip", 0)},
    "NBHD_belt_resi_v1_s5_0017": {7: ("vault", 4), 2: ("hip", 0), 5: ("copper", 6)},
    "NBHD_belt_comm_v0_s5_0029": {4: ("terraces", 7)},
    "NBHD_belt_resi_v0_s0_0014": {},
}
CAMERA = 0.0, -1220.0
BODY, BODY_H, BODY_W = "MAT_AP_Stone", 15.0, 12.0      # a body: a box of this material, at least so high and wide


def parts(me):
    """A mesh's loose pieces: [(vertex numbers, their places, material name)], in the mesh's order."""
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co, up = co.reshape(-1, 3), list(range(len(co) // 3))
    def root(i):
        while up[i] != i: up[i] = i = up[up[i]]
        return i
    for e in me.edges: up[root(e.vertices[0])] = root(e.vertices[1])
    mat = {root(p.vertices[0]): me.materials[p.material_index].name for p in me.polygons}
    out = {}
    for i in range(len(co)): out.setdefault(root(i), []).append(i)
    return [(ix, co[ix], mat.get(r, "")) for r, ix in out.items()]


def bodies(me):
    """[(centre x, y, foot, top, width, depth, angle, vertex numbers of the body and all on it)], nearest the camera first."""
    ps, out = parts(me), []
    for ix, q, m in ps:
        if m != BODY or len(ix) != 8 or np.ptp(q[:, 2]) < BODY_H: continue
        low = q[np.argsort(q[:, 2])[:4], :2]
        c = low.mean(0)
        low = low[np.argsort(np.arctan2(low[:, 1] - c[1], low[:, 0] - c[0]))]
        a, b = low[1] - low[0], low[2] - low[1]
        if np.linalg.norm(a) < np.linalg.norm(b): a, b = b, a
        w, d = np.linalg.norm(a), np.linalg.norm(b)
        if d >= BODY_W: out.append([c, w, d, a / w, b / d, q[:, 2].min()])
    done = []
    for c, w, d, u, v, foot in sorted(out, key=lambda e: (e[0][1], e[0][0])):
        own, lo, hi = [], foot, foot
        for ix, q, m in ps:
            r = q[:, :2].mean(0) - c
            if abs(r @ u) > w / 2 + 1.5 or abs(r @ v) > d / 2 + 1.5 or np.ptp(q[:, 0]) * np.ptp(q[:, 1]) > 2.5 * (w + 4) * (w + 4): continue
            if q[:, 2].min() < foot - 2.5: continue
            own += ix
            lo, hi = min(lo, q[:, 2].min()), max(hi, q[:, 2].max())
        done.append((float(c[0]), float(c[1]), float(lo), float(hi), float(w), float(d), math.atan2(u[1], u[0]), own))
    return done


def rebuild(name, seen, plans):
    """Replace the bodies of one plot inside its mesh and add their plans to `plans`. Returns (old, new) triangle counts."""
    ob = bpy.data.objects[name]
    me = ob.data
    count = lambda m: sum(len(p.vertices) - 2 for p in m.polygons)
    before = count(me)
    b = mb.Mid(name, 1, zlib.crc32(name.encode()))
    gone = set()
    for i, (x, y, z0, z1, w, d, a, own) in enumerate(bodies(me)):
        kind, pal = seen.get(i, (mb.KINDS[(i + b.rnd.randrange(3)) % len(mb.KINDS)], (i * 4 + 1) % len(mb.PALETTES)))
        k = len(b.cur["v"])
        b.base = z0
        mb.neighbour(b, w - 1, d - 1, z1 - z0, kind, mb.PALETTES[pal], i in seen, math.atan2(CAMERA[1] - y, CAMERA[0] - x) - a, (math.pi if x > 0 else 0.0) - a)
        mb.place(b, k, Matrix.Translation((x, y, z0)) @ Matrix.Rotation(a, 4, "Z"))
        gone |= set(own)
        plans.append((x, y, a, w / 2 + 1, d / 2 + 1, z0))
    mats = mb.link_materials(bpy, sb.OUT, sorted(set(b.cur["m"])))
    tmp = bpy.data.collections.new("tmp")
    new = b.to_objects(bpy, tmp, mats)[0]
    base = len(me.materials)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in gone], context="VERTS")
    n = len(bm.faces)
    bm.from_mesh(new.data)
    bm.faces.ensure_lookup_table()
    for f in bm.faces[n:]: f.material_index += base
    for m in new.data.materials: me.materials.append(m)
    bm.to_mesh(me)
    bm.free()
    old = new.data
    bpy.data.objects.remove(new)
    bpy.data.meshes.remove(old)
    bpy.data.collections.remove(tmp)
    return before, count(me)


def clear_roofs(plans):
    """The scattered trees (TREES_*, a vertex each) that stood on the roofs which are gone: they would float beside the new
    ones, which have their own. plans: [(x, y, angle, half width, half depth, foot)]. Trees on the ground stay."""
    n = 0
    for o in bpy.data.objects:
        if not o.name.startswith("TREES_") or o.type != "MESH": continue
        co = np.empty(len(o.data.vertices) * 3)
        o.data.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
        hit = np.zeros(len(co), bool)
        for x, y, a, w, d, foot in plans:
            r, c, s = co[:, :2] - (x, y), math.cos(a), math.sin(a)
            hit |= (abs(r @ (c, s)) < w) & (abs(r @ (-s, c)) < d) & (co[:, 2] > foot + 6)
        if not hit.any(): continue
        n += int(hit.sum())
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(hit)], context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
    return n


def instance(e, name):
    e.instance_type = "COLLECTION"
    e.instance_collection = sb.link(sb.building_file(name), "collections", [name])[0]


def main(src, dst):
    src, dst = (os.path.join(sb.CITY, p) for p in (src, dst))            # an absolute path stays as it is
    if os.path.exists(dst): raise RuntimeError(f"{dst} is already there")
    bpy.ops.wm.open_mainfile(filepath=src)
    plans = []
    for n in [*mb.PARKS, *mb.TOWERS]:
        e = bpy.data.objects[n]
        old = list(e.children_recursive)
        meshes = {o.data for o in old if o.type == "MESH"}
        bpy.data.batch_remove(old)
        bpy.data.batch_remove([m for m in meshes if not m.users])
        instance(e, n)
        p, half = e.matrix_world.translation, (mb.PARKS[n][1] / 2, mb.DP / 2) if n in mb.PARKS else (mb.TOWERS[n][2],) * 2
        plans.append((p.x, p.y, e.matrix_world.to_euler().z, *half, p.z))
        fl = mb.design(n).flower if n in mb.TOWERS else None
        if fl:
            f = bpy.data.objects.new(n + "_flower", None)
            e.users_collection[0].objects.link(f)
            f.location, f.scale = e.matrix_world.translation + Vector((0, 0, fl[1])), (fl[2],) * 3
            instance(f, fl[0])
    for n, seen in PLOTS.items(): print("link_mid:", n, "triangles %d -> %d" % rebuild(n, seen, plans))
    print("link_mid:", clear_roofs(plans), "scattered trees taken off roofs that are gone")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)
    bpy.ops.wm.open_mainfile(filepath=dst)
    missing = [l.filepath for l in bpy.data.libraries if l.is_missing or not l.filepath.startswith("//")]
    assert not missing, missing
    got = {i.parent.original.name for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance and i.parent}
    want = {*mb.PARKS, *mb.TOWERS, *(n + "_flower" for n, t in mb.TOWERS.items() if t[-1])}
    assert want <= got, want - got
    print("link_mid: scene OK,", len(bpy.data.libraries), "libraries")


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])
