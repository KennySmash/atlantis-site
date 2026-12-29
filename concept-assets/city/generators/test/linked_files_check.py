"""Checks export_hero's handling of linked building files, in Blender (it needs bpy, so unittest can't run it).

    cd concept-assets/city/generators
    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python "$PWD/test/linked_files_check.py"

Builds small .blend files in a temporary directory; touches nothing in the repo.
"""
import os
import tempfile

import bpy

GEN = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/"
eh = {"__name__": "check", "__file__": GEN + "export_hero.py"}
exec(open(GEN + "export_hero.py").read(), eh)
TMP = tempfile.mkdtemp()


def box(name, h, mat=None, coll=None):
    v = [(x, y, z) for z in (0, h) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    if mat:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def material(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    eh["principled"](m).inputs["Base Color"].default_value = (*rgb, 1)
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def building(name, h, rgb=(1, 0, 0)):
    reset()
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    m = material("Shared", rgb)
    box("Cube", h, m, c)
    box("Text", 1, m, c)
    box("Twin", 1, m, c).hide_render = True
    c.objects.link(bpy.data.objects.new("Sign", bpy.data.curves.new("Sign", "FONT")))
    bpy.data.curves["Sign"].body = "x"
    path = os.path.join(TMP, name + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=path)
    return path


def scene(*paths):
    reset()
    box("Twin", 1)
    for p in paths:
        name = os.path.splitext(os.path.basename(p))[0]
        with bpy.data.libraries.load(p, link=True) as (_, dst):
            dst.collections = [name]
        e = bpy.data.objects.new(name, None)
        e.instance_type, e.instance_collection = "COLLECTION", dst.collections[0]
        bpy.context.scene.collection.objects.link(e)
    bpy.context.view_layer.update()
    return eh["collect"](bpy.context.evaluated_depsgraph_get(), bpy.context.view_layer)


def error(fn, *a):
    try:
        fn(*a)
    except RuntimeError as e:
        return str(e)
    return ""


a, b, clash = building("A", 2), building("B", 9), building("CLASH", 2, (0, 0, 1))

insts = scene(a, b)
cubes = {i.src: i.hi[2] - i.lo[2] for i in insts if i.species == "Cube"}
assert cubes == {"A": 2, "B": 9}, f"same-named parts must keep their own shape: {cubes}"
assert not [i for i in insts if i.species == "Twin" and i.src != "Twin"], "a hidden linked part was exported"
assert [i for i in insts if i.src == "Twin"], "a hidden linked part hid the scene object of the same name"
assert not [i for i in insts if i.special], "a linked part called Text was taken for the hero Text"
assert eh["unexported_parts"](bpy.context.evaluated_depsgraph_get()) == ["A: Sign (FONT)", "B: Sign (FONT)"]
assert error(eh["check_linked"], insts) == ""

msg = error(eh["check_linked"], scene(a, clash))
assert "Shared" in msg and "A.blend" in msg and "CLASH.blend" in msg, f"material clash: {msg!r}"

# a renamed collection, then a missing file
main = os.path.join(TMP, "main.blend")
scene(a, b)
bpy.ops.wm.save_as_mainfile(filepath=main)
bpy.ops.wm.open_mainfile(filepath=a)
bpy.data.collections["A"].name = "Renamed"
bpy.ops.wm.save_mainfile()
os.remove(b)
bpy.ops.wm.open_mainfile(filepath=main)
msg = error(eh["check_linked"], [])
assert "A.blend" in msg and "B.blend" in msg, f"missing data: {msg!r}"

# a part hidden behind another part of its own building is kept; behind another building it is dropped
def visible(front, back):
    """Is a small box at y = 10 seen from the origin past a big screen at y = 5? front/back: the buildings they belong to."""
    reset()
    objs = []
    for name, y, r in (("screen", 5, 20), ("part", 10, 1)):
        o = box(name, 2 * r)
        o.scale, o.location = (2 * r, 0.1, 1), (-r, y, -r)
        objs.append(o)
    bpy.context.view_layer.update()
    insts = eh["collect"](bpy.context.evaluated_depsgraph_get(), bpy.context.view_layer)
    chunks = []
    for i in sorted(insts, key=lambda i: i.src != "screen"):
        i.building = front if i.src == "screen" else back
        eh["chunk"](i, chunks)
    occ = eh["Occluders"](chunks)
    seen = [c for c in chunks if c.inst.src == "part"]
    assert seen
    return any(eh["visible_from"](occ, [eh["Vector"]((0, 0, 0))], c.lo, c.hi, c.id, c.inst.building) for c in seen)


assert visible("A", "A"), "a building's own balcony hid its wall"
assert not visible("A", "B"), "another building no longer hides a part"
assert not visible(None, None), "unlinked objects no longer hide each other"

# a building's eave over the pavement is not ground
reset()
pave, eave = box("pave", 1), box("eave", 1)
pave.scale, eave.scale, eave.location = (9, 9, 1), (9, 9, 1), (0, 0, 20)
bpy.context.view_layer.update()
chunks = []
for i in eh["collect"](bpy.context.evaluated_depsgraph_get(), bpy.context.view_layer):
    i.building = "eave" if i.src == "eave" else None
    eh["chunk"](i, chunks)
assert abs(eh["ground"](eh["Occluders"](chunks), 4, 4)[0] - 1) < 1e-3, "an eave was taken for the pavement"
print("linked_files_check: OK")
