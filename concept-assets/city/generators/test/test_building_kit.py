"""Wall and collar geometry of building_kit: no overlaps, no holes. Needs mathutils, so run it with Blender's Python:

    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python "$PWD/test/test_building_kit.py"
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import building_kit as bk  # noqa: E402
import front_buildings as fb  # noqa: E402


def area(pts):
    return bk.newell(pts).length / 2


def outline_area(o):
    p = o.outline()
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2


def wall_area(ops, w=12.0, h=8.0):
    b = bk.Building("t", 12, 12, 1, 1)
    f = b.faces(bk.Building.rect(-6, 6, -6, 6))[0]
    f.wall("wall", 0, w, 0, h, ops, rm="reveal")
    p = b.parts["walls"]
    tot = 0
    for m, idx in zip(p["m"], p["f"]):
        pts = [p["v"][i] for i in idx]
        if m == "wall":
            assert bk.newell(pts).dot(f.n) > 0, "a wall face looks inwards"
            tot += area(pts)
    return tot


O = bk.Opening
cases = {"flat": [O(3, 1.5, 1, 3)], "door on the floor": [O(3, 1.5, 0, 3)], "round": [O(3, 2, 1, 4, head="round")],
         "circle": [O(3, 2, 1, 3, head="circle")], "ogee": [O(3, 2, 0, 4, head="ogee", hh=1.4)], "point": [O(3, 2, 1, 4, head="point", hh=1)],
         "seg": [O(3, 2, 1, 4, head="seg", hh=0.3)], "chop": [O(3, 2, 1, 4, head="chop", hh=0.5)],
         "close neighbours": [O(3, 1.5, 1, 3, surround="x", shutters="y"), O(4.8, 1.5, 1, 3, surround="x", shutters="y"), O(3, 1.5, 3.3, 5, head="round")],
         "near the edge": [O(0.9, 1.6, 1, 3, surround="x"), O(11.1, 1.6, 5.9, 7.9, head="round", surround="x")],
         "mixed rows": [O(2, 1, 1, 3), O(5, 2, 0.4, 3.6, head="round"), O(9, 1.2, 2, 4.4, head="circle"), O(4, 1, 5, 7)]}
for name, ops in cases.items():
    want = 96 - sum(outline_area(o) for o in ops)
    got = wall_area(ops)
    assert abs(got - want) < 0.02, f"{name}: wall area {got:.3f}, expected {want:.3f}"

for name in [*fb.DESIGNS, *fb.FAR]:
    b = fb.design(name)
    n = sum(b.triangles().values())
    assert 5000 < n < 50000, (name, n)
for name in fb.FAR:
    n = sum(fb.design(name, shell=True).triangles().values())
    assert 100 < n < 4500, (name, n)
    pts = [v for p in b.parts.values() for v in p["v"]]
    assert all(math.isfinite(c) for v in pts for c in v), name
    low = [v for v in pts if 8.4 < v.z < 11.0]
    assert min(v.y for v in low) > -10.45, f"{name} reaches into the skywalk: {min(v.y for v in low):.2f}"
    assert max(abs(v.x) for v in pts) < 9.0, (name, max(abs(v.x) for v in pts))
    assert min(v.z for v in pts) > -0.01, name
# The raised walkway: on the old one's line, clear of the houses behind it, of the trees and lamps, and of heads below.
walk = fb.skywalk
parts = fb.design("SKYWALK_avenue").parts
tris = sum(len(f) - 2 for p in parts.values() for f in p["f"])
assert tris < 48000, tris
for k, p in parts.items():
    for v in p["v"]:
        assert abs(v.x) < walk.XO + (0.06 if k != "shades" else 0.2), (k, v)
        if k != "columns":
            assert abs(v.x) > walk.XI - 1.2 and v.z > walk.ground(v.y) + 5.5, (k, v)
print("SKYWALK_avenue", tris)

for name in fb.avenue.WORLD:                                            # the avenue's furniture follows its slope and stays off the walk paths
    pts = [v for k, p in fb.design(name).parts.items() if k != "lifts" for v in p["v"]]
    h = [v.z - fb.avenue.ground(v.y) for v in pts]
    assert -0.3 < min(h) and max(h) < 9.0, (name, min(h), max(h))
    assert not [v for v, z in zip(pts, h) if 17.3 < abs(v.x) < 24 and z < 2.5], f"{name} stands on the pavement"
print("test_building_kit: OK")
