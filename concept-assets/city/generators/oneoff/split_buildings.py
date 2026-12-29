"""Move buildings out of the city scene into one .blend each, linked back in (v06 -> v07).

    cd concept-assets/city/generators
    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 \
      --python "$PWD/oneoff/split_buildings.py" -- <in.blend> <out.blend> [building ...]

The .blend names are files in concept-assets/city. A building is a parent empty with mesh parts under it; the default
list is FRONT, the 13 nearest the hero camera. The input is never saved, and nothing that exists is overwritten.

Writes
  buildings/_materials.blend  the materials the buildings use, each once, under their present names. If it exists
                              already, materials it lacks stop the run: add them to it by hand first.
  buildings/<building>.blend  a collection <building>: the parts in the parent empty's local space, materials linked.
                              Beside it, not exported: the hero camera's move and the sun in that same space.
  <out.blend>                 the scene, with each parent empty now an instance of its linked collection (same name,
                              transform, custom properties and collection) and those materials linked throughout.
Library paths are relative. verify() then reopens <out.blend> and compares every part with the input.
"""
import os
import shutil
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CITY = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(CITY, "buildings")
TMP = os.path.join(CITY, "generators", "build", "split")
MATERIALS = os.path.join(OUT, "_materials.blend")
CAMERA = "Camera.001"
FRAMES = range(1, 251)
FRONT = ["AVN_AP_block_belt_" + s for s in (
    "R_00_0_n1", "L_00_0_n1", "L_00_1", "R_00_0", "R_00_2", "L_00_0", "L_00_2", "R_00_1", "L_00_2_m", "L_00_0_n0",
    "R_00_2_m", "L_01_0", "R_00_0_n0")]


def building_file(name):
    return os.path.join(OUT, name + ".blend")


def snapshot(names):
    """{building: {part: (world vertices, material name per face)}}, through parenting or instancing."""
    out = {n: {} for n in names}
    for i in bpy.context.evaluated_depsgraph_get().object_instances:
        ob = i.object.original
        owner = i.parent.original.name if i.is_instance else ob.parent.name if ob.parent else None
        if owner in out and ob.type == "MESH":
            me = i.object.data
            co = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get("co", co)
            m = np.array(i.matrix_world)
            slots = [s.material.name if s.material else None for s in ob.material_slots]
            out[owner][ob.name] = (co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3],
                                   [slots[p.material_index] if slots else None for p in me.polygons])
    return out


def link(path, kind, names):
    with bpy.data.libraries.load(path, link=True, relative=True) as (src, dst):
        lacking = sorted(set(names) - set(getattr(src, kind)))
        if lacking:
            raise RuntimeError(f"{os.path.basename(path)} has no {kind} {lacking}")
        setattr(dst, kind, list(names))
    return getattr(dst, kind)


def link_materials(names):
    """Swap the local materials `names` for the linked ones of the same name, everywhere."""
    local = {n: bpy.data.materials[n] for n in names}
    for new in link(MATERIALS, "materials", names):
        old = local[new.name]
        old.user_remap(new)
        bpy.data.materials.remove(old)


def extract(src, names):
    """Open `src`; write the materials and, to TMP, each building's collection. Returns what compose() needs."""
    bpy.ops.wm.open_mainfile(filepath=src)
    scene = bpy.context.scene
    before = snapshot(names)
    parts = {n: list(bpy.data.objects[n].children_recursive) for n in names}
    for n, obs in parts.items():
        bad = [o.name for o in obs if o.type != "MESH" or o.modifiers or o.parent.name != n]
        if bad or not obs:
            raise RuntimeError(f"{n}: not a plain parent with mesh parts: {bad}")
    mats = sorted({s.material.name for obs in parts.values() for o in obs for s in o.material_slots if s.material})
    cam = bpy.data.objects[CAMERA]
    world = {}
    for f in FRAMES:
        scene.frame_set(f)
        world[f] = cam.matrix_world.copy()
    lens = {k: getattr(cam.data, k) for k in
            ("lens", "sensor_fit", "sensor_width", "sensor_height", "clip_start", "clip_end")}
    sun = next(o for o in scene.objects if o.type == "LIGHT" and o.data.type == "SUN")
    sun_info = (sun.matrix_world.copy(), sun.data.energy, tuple(sun.data.color))
    if not os.path.exists(MATERIALS):
        bpy.data.libraries.write(MATERIALS, {bpy.data.materials[m] for m in mats}, fake_user=True, compress=True)
    link_materials(mats)
    space = {}
    for n, obs in parts.items():
        inv = bpy.data.objects[n].matrix_world.inverted()
        coll = bpy.data.collections.new(n)
        for o in obs:
            m = inv @ o.matrix_world
            o.parent = None
            o.matrix_world = m
            coll.objects.link(o)
        space[n] = inv
        bpy.data.libraries.write(os.path.join(TMP, n + ".blend"), {coll}, path_remap="ABSOLUTE")
    return before, mats, {"world": world, "lens": lens, "sun": sun_info, "space": space, "fps": scene.render.fps,
                          "size": (scene.render.resolution_x, scene.render.resolution_y)}


def compose(name, view):
    """Build buildings/<name>.blend: the collection from TMP plus the hero camera and sun around it."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    with bpy.data.libraries.load(os.path.join(TMP, name + ".blend"), link=False) as (_, dst):
        dst.collections = [name]
    scene.collection.children.link(dst.collections[0])
    extra = bpy.data.collections.new("view (not exported)")
    scene.collection.children.link(extra)
    inv = view["space"][name]

    data = bpy.data.cameras.new("HeroView")
    for k, v in view["lens"].items():
        setattr(data, k, v)
    cam = bpy.data.objects.new("HeroView", data)
    extra.objects.link(cam)
    cam.rotation_mode = "QUATERNION"
    last = None
    for f, m in view["world"].items():
        loc, rot, _ = (inv @ m).decompose()
        if last and last.dot(rot) < 0:
            rot.negate()
        cam.location, cam.rotation_quaternion, last = loc, rot, rot
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_quaternion", frame=f)
    scene.camera = cam
    scene.frame_start, scene.frame_end = FRAMES[0], FRAMES[-1]
    scene.render.fps = view["fps"]
    scene.render.resolution_x, scene.render.resolution_y = view["size"]

    m, energy, color = view["sun"]
    light = bpy.data.lights.new("Sun", "SUN")
    light.energy, light.color = energy, color
    sun = bpy.data.objects.new("Sun", light)
    extra.objects.link(sun)
    sun.matrix_world = inv @ m
    scene.world = bpy.data.worlds.new("Sky")
    if not scene.world.node_tree:   # always there from Blender 5; older ones need asking
        scene.world.use_nodes = True
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs["Color"].default_value = (0.35, 0.42, 0.5, 1.0)
    scene.frame_set(FRAMES[0])
    bpy.ops.wm.save_as_mainfile(filepath=building_file(name), compress=True, relative_remap=True)


def relink(src, dst, names, mats):
    """Open `src` again, swap parts and materials for the linked ones, save as `dst`."""
    bpy.ops.wm.open_mainfile(filepath=src)
    parts = [o for n in names for o in bpy.data.objects[n].children_recursive]
    meshes = {o.data for o in parts}
    bpy.data.batch_remove(parts)
    bpy.data.batch_remove([m for m in meshes if not m.users])
    link_materials(mats)
    for n in names:
        empty = bpy.data.objects[n]
        empty.instance_type = "COLLECTION"
        empty.instance_collection = link(building_file(n), "collections", [n])[0]
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)


def verify(dst, before):
    bpy.ops.wm.open_mainfile(filepath=dst)
    after = snapshot(before)
    worst = 0.0
    for n, parts in before.items():
        assert parts.keys() == after[n].keys(), (n, sorted(parts.keys() ^ after[n].keys()))
        for p, (co, mats) in parts.items():
            co2, mats2 = after[n][p]
            assert co.shape == co2.shape and mats == mats2, (n, p)
            worst = max(worst, float(np.abs(co - co2).max()))
    assert worst < 1e-3, f"a part moved by {worst} m"
    missing = [i.name for c in (bpy.data.objects, bpy.data.collections, bpy.data.materials, bpy.data.meshes)
               for i in c if i.library and i.is_missing]
    assert not missing, missing
    libs = [l.filepath for l in bpy.data.libraries if "buildings" in l.filepath]
    assert len(libs) >= len(before) + 1 and all(p.startswith("//buildings/") for p in libs), libs
    for n in before:
        bpy.ops.wm.open_mainfile(filepath=building_file(n))
        libs = [l.filepath for l in bpy.data.libraries]
        assert libs == ["//_materials.blend"], (n, libs)
        assert not [m.name for m in bpy.data.materials if not m.library], n
        assert len(bpy.data.collections[n].objects) == len(before[n]) and bpy.context.scene.camera, n
    print(f"split_buildings: {len(before)} buildings, {sum(map(len, before.values()))} parts, "
          f"largest shift {worst:.2e} m, all files OK")


def main(src, dst, names):
    src, dst = os.path.join(CITY, src), os.path.join(CITY, dst)
    taken = [p for p in [dst, *map(building_file, names)] if os.path.exists(p)]
    if taken:
        raise RuntimeError(f"already there, not overwriting: {taken}")
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    before, mats, view = extract(src, names)
    for n in names:
        compose(n, view)
    relink(src, dst, names, mats)
    verify(dst, before)
    shutil.rmtree(TMP)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    main(args[0], args[1], args[2:] or FRONT)
