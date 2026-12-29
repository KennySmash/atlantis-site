"""New Atlantean tops for the towers most in view beside the Lantern (v11 -> v12).

    cd concept-assets/city/generators
    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python "$PWD/oneoff/link_tops.py" \\
        -- Atlantian_plaza_blockout-v11.blend Atlantian_plaza_blockout-v12.blend

Each tower of skyline.CRESTS keeps its body; what stands on its chosen stage goes, and its crest (skyline.crest) comes on.
All stay lower than the Lantern. The input is never saved and nothing that exists is overwritten.
"""
import os
import sys

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import lantern  # noqa: E402
import link_mid as lm  # noqa: E402
import mid_buildings as mb  # noqa: E402
import skyline  # noqa: E402
import split_buildings as sb  # noqa: E402

LOWER = 0.9                              # of the Lantern's height in the picture, at most


def crown(ob, kind, size, most_z, seed):
    if ob.data.users > 1: ob.data = ob.data.copy()
    me = ob.data
    M = np.array(ob.matrix_world)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    parts = [(ix, co[ix], m) for ix, _, m in lm.parts(me)]
    bodies = [(min(skyline.plan_of(q[q[:, 2] > q[:, 2].max() - 1])[2:]), q) for _, q, m in parts if m == lm.BODY and np.ptp(q[:, 2]) > 12]
    top = max((q for k, q in bodies if k > 15 and q[:, 2].max() < most_z), key=lambda q: q[:, 2].max())
    z = top[:, 2].max()
    c, a, w, d = skyline.plan_of(top[top[:, 2] > z - 1])
    gone = {i for ix, q, _ in parts if q[:, 2].min() > z - 2.5 for i in ix}
    b = mb.Mid(ob.name, 1, seed)
    skyline.crest(b, kind, size, c, a, w, d, z)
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
    hi = max((ob.matrix_world @ v.co).z for v in me.vertices)
    ex, ey, ez = lantern.EYE
    seen, most = (hi - ez) / (c[1] - ey), (lantern.AT[2] + lantern.PLAN_H - ez) / (lantern.AT[1] - ey)
    assert seen < LOWER * most, f"{ob.name} stands {seen / most:.2f} of the Lantern"
    print(f"link_tops: {ob.name} {kind}, roof {w:.0f} x {d:.0f} m at {z:.0f}, {len(gone)} vertices of its old top gone, {seen / most:.2f} of the Lantern")


def main(src, dst):
    src, dst = (os.path.join(sb.CITY, p) for p in (src, dst))
    if os.path.exists(dst): raise RuntimeError(f"{dst} is already there")
    bpy.ops.wm.open_mainfile(filepath=src)
    for i, (name, how) in enumerate(skyline.CRESTS.items()): crown(bpy.data.objects[name], *how, i * 7 + 3)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)
    bpy.ops.wm.open_mainfile(filepath=dst)
    missing = [l.filepath for l in bpy.data.libraries if l.is_missing or not l.filepath.startswith("//")]
    assert not missing, missing
    print("link_tops: scene OK,", len(bpy.data.libraries), "libraries")


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])
