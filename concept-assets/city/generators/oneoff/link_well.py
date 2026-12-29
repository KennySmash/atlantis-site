"""Put the tide garden of well.py round the well (v10 -> v11).

    cd concept-assets/city/generators
    B="flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python"
    $B "$PWD/front_buildings.py" -- WELL_garden
    $B "$PWD/oneoff/link_well.py" -- Atlantian_plaza_blockout-v10.blend Atlantian_plaza_blockout-v11.blend

The old plain rings, gallery, collar and deck stay in the scene, hidden, for the older exports. The
old canal walls that ran through the shaft get a hole.
The input is never saved and nothing that exists is overwritten.
"""
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import split_buildings as sb  # noqa: E402
import well  # noqa: E402

COLLECTION = "28_AVENUE_VERNACULAR"
OLD = ["KIT_Walkway_" + n for n in ("binder", "deck", "drip", "gallery", "gallery_inlay", "inlay0", "inlay1", "inlay2", "joints", "oculus_lip", "pavers",
                                    "ring0", "ring1_floor", "ring1_inner", "ring1_outer", "ring1_water", "ring2", "well_collar")]


HOLE = 13.4                                # m either side of the axis: what the shaft takes out of the old canal walls


def cut(o):
    """Take the shaft's square out of an old wall that runs through it. Returns the faces removed."""
    if o.data.users > 1: o.data = o.data.copy()
    bm, inv, n = bmesh.new(), o.matrix_world.inverted(), 0
    bm.from_mesh(o.data)
    for axis in (Vector((1, 0, 0)), Vector((0, 1, 0))):
        for s in (-1, 1):
            c = inv @ (Vector((*well.CENTRE, 0)) + axis * s * HOLE)
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=c, plane_no=(o.matrix_world.to_3x3().transposed() @ axis).normalized())
    gone = []
    for f in bm.faces:
        q = o.matrix_world @ f.calc_center_median()
        if abs(q.x - well.CENTRE[0]) < HOLE and abs(q.y - well.CENTRE[1]) < HOLE: gone.append(f)
    n = len(gone)
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    return n


def main(src, dst):
    src, dst = (os.path.join(sb.CITY, p) for p in (src, dst))
    if os.path.exists(dst): raise RuntimeError(f"{dst} is already there")
    bpy.ops.wm.open_mainfile(filepath=src)
    for n in OLD: bpy.data.objects[n].hide_render = bpy.data.objects[n].hide_viewport = True
    print("link_well: cut", {o.name: cut(o) for o in bpy.data.objects if o.type == "MESH" and not o.library and not o.hide_render and o.name.startswith(("KIT_Canal_ledge", "KIT_Canal_step"))})
    e = bpy.data.objects.new(well.NAME, None)
    bpy.data.collections[COLLECTION].objects.link(e)
    e.instance_type = "COLLECTION"
    e.instance_collection = sb.link(sb.building_file(well.NAME), "collections", [well.NAME])[0]
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)
    bpy.ops.wm.open_mainfile(filepath=dst)
    missing = [l.filepath for l in bpy.data.libraries if l.is_missing or not l.filepath.startswith("//")]
    assert not missing, missing
    got = {i.parent.original.name for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance and i.parent}
    assert well.NAME in got
    print("link_well: scene OK,", len(bpy.data.libraries), "libraries")


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])
