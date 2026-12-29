"""Rebuild the avenue's second row as linked files and link the avenue's furniture and tram (v07 -> v08).

    cd concept-assets/city/generators
    B="flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python"
    $B "$PWD/oneoff/link_avenue.py" -- files Atlantian_plaza_blockout-v07.blend
    $B "$PWD/front_buildings.py" --                       # models them all
    $B "$PWD/oneoff/link_avenue.py" -- scene Atlantian_plaza_blockout-v07.blend Atlantian_plaza_blockout-v08.blend

files: an empty ../buildings/<name>.blend, with the hero camera around it, for every front_buildings.FAR block.
scene: the input scene with those blocks' old parts replaced by the linked files, plus the AVENUE_* files at the origin and the
street plants' new meshes (vegetation.py), and the "Welcome to Atlantis" lettering in the site's title font.
The input is never saved and nothing that exists is overwritten.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import front_buildings as fb  # noqa: E402
import split_buildings as sb  # noqa: E402
import vegetation  # noqa: E402

COLLECTION = "28_AVENUE_VERNACULAR"
TEXT, FONT = "Text", "//fonts/CinzelDecorative-Bold.ttf"      # the page's title font (@fontsource/cinzel-decorative, 700)


def files(src):
    names = [n for n in fb.FAR if not os.path.exists(sb.building_file(n))]
    bpy.ops.wm.open_mainfile(filepath=os.path.join(sb.CITY, src))
    scene, cam = bpy.context.scene, bpy.data.objects[sb.CAMERA]
    space = {n: bpy.data.objects[n].matrix_world.inverted() for n in names}
    for o in bpy.data.objects:
        if o.type == "MESH": o.hide_viewport = True                     # only the camera's move is needed: 250 quick frames
    world = {}
    for f in sb.FRAMES:
        scene.frame_set(f)
        world[f] = cam.matrix_world.copy()
    lens = {k: getattr(cam.data, k) for k in ("lens", "sensor_fit", "sensor_width", "sensor_height", "clip_start", "clip_end")}
    sun = next(o for o in scene.objects if o.type == "LIGHT" and o.data.type == "SUN")
    view = {"world": world, "lens": lens, "sun": (sun.matrix_world.copy(), sun.data.energy, tuple(sun.data.color)), "space": space,
            "fps": scene.render.fps, "size": (scene.render.resolution_x, scene.render.resolution_y)}
    os.makedirs(sb.TMP, exist_ok=True)
    for n in names:
        bpy.data.libraries.write(os.path.join(sb.TMP, n + ".blend"), {bpy.data.collections.new(n)})
    for n in names:
        sb.compose(n, view)
        os.remove(os.path.join(sb.TMP, n + ".blend"))
    print("link_avenue: wrote", len(names), "files")


def lettering():
    """Set the lettering in FONT, as wide as it was: the page fits the camera to that width."""
    o = bpy.data.objects[TEXT]
    width = o.dimensions.x
    d = o.data
    d.font = bpy.data.fonts.load(bpy.path.abspath(FONT))
    d.font.pack()
    d.resolution_u, d.bevel_resolution = 6, 1                         # smooth enough where the camera starts
    d.body = "\n".join(line.strip() for line in d.body.splitlines())
    bpy.context.view_layer.update()
    d.size *= width / o.dimensions.x
    bpy.context.view_layer.update()
    print("link_avenue: lettering", [round(v, 2) for v in o.dimensions])


def scene(src, dst):
    dst = os.path.join(sb.CITY, dst)
    if os.path.exists(dst): raise RuntimeError(f"{dst} is already there")
    bpy.ops.wm.open_mainfile(filepath=os.path.join(sb.CITY, src))
    for n in fb.FAR:
        e = bpy.data.objects[n]
        old = list(e.children_recursive)
        meshes = {o.data for o in old if o.type == "MESH"}
        bpy.data.batch_remove(old)
        bpy.data.batch_remove([m for m in meshes if not m.users])
        e.instance_type = "COLLECTION"
        e.instance_collection = sb.link(sb.building_file(n), "collections", [n])[0]
    lettering()
    print("link_avenue: plants", vegetation.replace_meshes(bpy))
    for n in fb.WORLD:
        if n.startswith("WELL_"): continue                              # link_well.py's, for v11
        e = bpy.data.objects.new(n, None)
        bpy.data.collections[COLLECTION].objects.link(e)
        e.instance_type = "COLLECTION"
        e.instance_collection = sb.link(sb.building_file(n), "collections", [n])[0]
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)
    bpy.ops.wm.open_mainfile(filepath=dst)
    libs = [l.filepath for l in bpy.data.libraries if "buildings" in l.filepath]
    missing = [l.filepath for l in bpy.data.libraries if l.is_missing]
    assert not missing and all(p.startswith("//buildings/") for p in libs), (missing, libs)
    got = {i.parent.original.name for i in bpy.context.evaluated_depsgraph_get().object_instances if i.is_instance and i.parent}
    assert set(fb.ALL) <= got, set(fb.ALL) - got
    print("link_avenue: scene OK,", len(libs), "libraries")


if __name__ == "__main__":
    mode, *rest = sys.argv[sys.argv.index("--") + 1:]
    {"files": files, "scene": scene}[mode](*rest)
