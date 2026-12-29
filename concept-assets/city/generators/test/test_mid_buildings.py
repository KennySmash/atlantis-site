"""Budgets, footprints and wall slopes of mid_buildings, before anything is written. Needs mathutils, so run it with Blender's Python:

    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 --python "$PWD/test/test_mid_buildings.py"
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import building_kit as bk  # noqa: E402
import front_buildings as fb  # noqa: E402
import mid_buildings as mb  # noqa: E402

known = {*fb.COLORS, *mb.COLORS, *fb.SHARED}
assert not {*fb.COLORS} & {*mb.COLORS}, "a colour of this module is also one of the kit's"


def check(name, b, budget):
    """Points of b, after the checks every object has to pass."""
    pts = [v for p in b.parts.values() for v in p["v"]]
    assert all(math.isfinite(c) for v in pts for c in v), name
    n = b.total()
    assert 0 < n <= budget, f"{name}: {n} triangles, the limit is {budget}"
    used = {m for p in b.parts.values() for m in p["m"]}
    assert used <= known, (name, used - known)
    for p in b.parts.values():
        for m, idx in zip(p["m"], p["f"]):
            if not m.startswith("Facade"): continue                      # the page draws windows on these only while they stand upright
            q = bk.newell([p["v"][i] for i in idx])
            if q.length > 8 and abs(q.normalized().z) < 0.95: assert abs(q.normalized().z) < 0.35, f"{name}: a {m} wall leans too far for its windows"
    return pts


def reach(pts, i):
    return max(abs(v[i]) for v in pts)


for name, (_, w, h, *_rest) in mb.PARKS.items():
    pts = check(name, mb.design(name), 3000)
    assert min(v.z for v in pts) > -0.01, f"{name} reaches below the ground"
    body = [v for v in pts if v.z < 3]                                   # what stands on the plot
    assert abs(reach(body, 0) - w / 2) < 1.2 and abs(reach(body, 1) - mb.DP / 2) < 1.2, (name, reach(body, 0), reach(body, 1))
    assert reach(pts, 0) < w / 2 + 3.4 and reach(pts, 1) < mb.DP / 2 + 3.4, (name, reach(pts, 0), reach(pts, 1))
    top = max(v.z for v in pts)
    assert h * 0.9 < top < h * 1.25, (name, top, h)

for name, (_, h, *_rest) in mb.TOWERS.items():
    b = mb.design(name)
    pts = check(name, b, 3100)
    assert min(v.z for v in pts) > -0.01, f"{name} reaches below the ground"
    top = max(v.z for v in pts)
    assert h * 0.9 < top < h * 1.2, (name, top, h)
    if b.flower:
        variant, z, scale = b.flower
        assert variant in mb.FLOWERS and abs(z - top) < 14, f"{name}: its flower floats or is buried ({z:.1f}, roof {top:.1f})"

for name, opts in mb.FLOWERS.items():
    pts = check(name, mb.design(name), 1100)
    assert -0.5 < min(v.z for v in pts) < 0.5, name                      # the stem's foot
    foot = [v for v in pts if v.z < 0.2]
    assert reach(foot, 0) < 2.5 and reach(foot, 1) < 2.5, name
    assert opts["R"] * 0.7 < max(reach(pts, 0), reach(pts, 1)) < opts["R"] * 1.2, name

for rich, budget in ((True, 2000), (False, 560)):                        # a plot holds a dozen: only the few in plain view are rich
    for i, kind in enumerate(mb.KINDS):
        for w, d, h in ((24, 18, 22), (32, 18, 66), (44, 18, 80)):
            b = mb.Mid("t", 1, 7 + i)
            mb.neighbour(b, w, d, h, kind, mb.PALETTES[i % len(mb.PALETTES)], rich)
            pts = check(f"{kind} {w}x{d}x{h} rich={rich}", b, budget)
            assert min(v.z for v in pts) > -0.01 and max(v.z for v in pts) < h * 1.15 + 6, (kind, h)
            assert reach(pts, 0) < w / 2 + 5 and reach(pts, 1) < d / 2 + 5, (kind, w, d)
import lantern as ln  # noqa: E402

b = mb.design(mb.LANTERN)
pts = check(mb.LANTERN, b, 20000)
assert mb.LANTERN == ln.NAME
assert min(v.z for v in pts) > -0.01 and abs(max(v.z for v in pts) - ln.H) < 0.5, "the Lantern stands on its square and is as tall as it says"
glass = b.parts[ln.HEART]
assert set(glass["m"]) == {"Heart"} and all("Heart" not in p["m"] for k, p in b.parts.items() if k != ln.HEART), "the page looks for the glass in a part of its own"
zs, rs = [v.z for v in glass["v"]], [math.hypot(v.x, v.y) for v in glass["v"]]
assert ln.H0 <= min(zs) < ln.H0 + 3 and ln.H1 - 3 < max(zs) <= ln.H1
for v in (v for k, p in b.parts.items() if k != ln.HEART for v in p["v"]):
    if min(zs) + 12 < v.z < max(zs) - 12: assert math.hypot(v.x, v.y) > ln.lerp(*ln.GLASS, (v.z - ln.H0) / (ln.H1 - ln.H0)) + 1, f"something stands in the glass at {v}"
assert reach(pts, 0) < 66 and reach(pts, 1) < 66, "wider than the square"

print("test_mid_buildings: OK")
