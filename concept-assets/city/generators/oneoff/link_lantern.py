"""Put the Lantern of lantern.py in the scene and open the skyline to it (v09 -> v10).

    cd concept-assets/city/generators
    B="flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python"
    $B "$PWD/mid_buildings.py" -- LANTERN_tower
    $B "$PWD/oneoff/link_lantern.py" -- Atlantian_plaza_blockout-v09.blend Atlantian_plaza_blockout-v10.blend

citygen's plain one, NBHD_core_lantern, stays where it is but hidden: export_hero.py takes the city's centre from it.
The towers of Old Town come down in the line of sight, grow elsewhere, and many get new roofs (skyline.py); the scattered trees that stood
on those go. The input is never saved and nothing that exists is overwritten.
"""
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import lantern  # noqa: E402
import link_mid as lm  # noqa: E402
import mid_buildings as mb  # noqa: E402
import skyline  # noqa: E402
import split_buildings as sb  # noqa: E402

OLD, COLLECTION = "NBHD_core_lantern", "29_MID_TOWERS"


def reshape(ob, kind, i):
    """Bring tower i to its height in the valley and give it a roof of `kind`. Returns (its scale, the roof it got)."""
    me = ob.data
    M = np.array(ob.matrix_world)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    lo, hi = co.min(0), co.max(0)
    if hi[2] - lo[2] < skyline.LOW: return 1.0, None
    tall = [min(skyline.plan_of(co[ix])[2:]) for ix, _, m in lm.parts(me) if m == lm.BODY and np.ptp(co[ix, 2]) > 0.3 * (hi[2] - lo[2])]
    slim = bool(tall) and max(tall) < 20
    if slim:                                                             # a pole from here: thicken it
        mid = (lo[:2] + hi[:2]) / 2
        co[:, :2] = mid + (co[:, :2] - mid) * 1.8
        lo, hi = co.min(0), co.max(0)
    k = skyline.stretch(lo[0], hi[0], (lo[1] + hi[1]) / 2, lo[2], hi[2], i, slim)
    if k < 0.5 and kind == "solar": kind = "flat"                         # seen from above, down there
    if k == 1.0 and not kind and not slim: return k, None
    parts = [(ix, q, m) for ix, q, m in lm.parts(me)]
    parts = [(ix, co[ix], m) for ix, _, m in parts]
    gone, spot = set(), None
    if kind:                                                             # the highest broad body carries the roof; all above it goes
        size = lambda q: min(skyline.plan_of(q)[2:])
        bodies = [(q[:, 2].max(), q) for _, q, m in parts if m == lm.BODY and np.ptp(q[:, 2]) > 12 and size(q) > 17]
        if bodies:
            z, q = max(bodies, key=lambda e: e[0])
            spot = (*skyline.plan_of(q[q[:, 2] > z - 1]), z)
            gone = {i for ix, p, _ in parts if p[:, 2].min() > z - 2.5 for i in ix}
    inv = np.linalg.inv(M)
    co[:, 2] = lo[2] + (co[:, 2] - lo[2]) * k
    me.vertices.foreach_set("co", (co @ inv[:3, :3].T + inv[:3, 3]).astype(np.float32).ravel())
    if not spot: return k, None
    b = mb.Mid(ob.name, 1, i * 7 + 3)
    c, a, w, d, z = spot
    skyline.crown(b, kind, c, a, w, d, lo[2] + (z - lo[2]) * k)
    new = b.to_objects(bpy, bpy.context.scene.collection, mb.link_materials(bpy, sb.OUT, sorted(set(b.cur["m"]))))[0]
    new.data.transform(ob.matrix_world.inverted())
    base, bm = len(me.materials), bmesh.new()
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
    data = new.data
    bpy.data.objects.remove(new)
    bpy.data.meshes.remove(data)
    return k, kind


def city():
    low, roofs, plans = 0, {}, []
    towers = [o for o in bpy.data.objects if o.name.startswith(("NBHD_core_q", "NBHD_core_g")) and o.type == "MESH"]
    for i, ob in enumerate(sorted(towers, key=lambda o: o.name)):
        q = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
        x0, x1, y0, y1 = min(v.x for v in q), max(v.x for v in q), min(v.y for v in q), max(v.y for v in q)
        if ob.data.users > 1: ob.data = ob.data.copy()
        kind = skyline.KINDS[(i * 5 + i // 7) % len(skyline.KINDS)]
        side = abs((x0 + x1) / 2) / (lantern.EYE[1] - (y0 + y1) / 2)
        if side < 0.075: kind = skyline.IN_VIEW[i % len(skyline.IN_VIEW)]      # beside the Lantern no stepped tower keeps its mast: it would be New York's
        k, kind = reshape(ob, kind, i)
        low += k < 1
        roofs[kind] = roofs.get(kind, 0) + 1
        if k < 1 or kind: plans.append(((x0 + x1) / 2, (y0 + y1) / 2, 0.0, (x1 - x0) / 2, (y1 - y0) / 2, min(v.z for v in q)))
    print("link_lantern:", len(towers), "towers,", low, "lowered, roofs", roofs, "trees gone", lm.clear_roofs(plans))


def main(src, dst):
    src, dst = (os.path.join(sb.CITY, p) for p in (src, dst))
    if os.path.exists(dst): raise RuntimeError(f"{dst} is already there")
    bpy.ops.wm.open_mainfile(filepath=src)
    old = bpy.data.objects[OLD]
    q = [old.matrix_world @ Vector(c) for c in old.bound_box]
    foot = Vector((sum(v.x for v in q) / 8, sum(v.y for v in q) / 8, min(v.z for v in q)))
    assert (foot - Vector(lantern.AT)).length < 0.5 and abs(max(v.z for v in q) - foot.z - lantern.PLAN_H) < 0.5, foot
    old.hide_render = old.hide_viewport = True
    e = bpy.data.objects.new(lantern.NAME, None)
    bpy.data.collections[COLLECTION].objects.link(e)
    e.location, e.instance_type = lantern.AT, "COLLECTION"
    e.instance_collection = sb.link(sb.building_file(lantern.NAME), "collections", [lantern.NAME])[0]
    city()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)
    bpy.ops.wm.open_mainfile(filepath=dst)
    missing = [l.filepath for l in bpy.data.libraries if l.is_missing or not l.filepath.startswith("//")]
    assert not missing, missing
    got = {i.parent.original.name for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance and i.parent}
    assert lantern.NAME in got
    old = bpy.data.objects[OLD]
    top = max((old.matrix_world @ Vector(c)).z for c in old.bound_box)
    assert abs(top - lantern.AT[2] - lantern.PLAN_H) < 0.5, top                # its place is still readable while it is hidden
    print("link_lantern: scene OK,", len(bpy.data.libraries), "libraries")


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])
