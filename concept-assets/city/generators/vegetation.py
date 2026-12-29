"""The street trees and shrubs, modelled to replace the meshes of the scene's asset_Plant_* objects (oneoff/link_avenue.py).

Each species is up to three objects, one material each: trunk, leaf, and flower or fruit. A crown is many small faceted
lobes on real branches, without the faces buried inside other lobes, and then leaf tufts that break up its outline. The
export swaps trees far from the camera for pictures of them (far_atlas.py). Shade (dark inside and below, light on top) is added by the export (tree_shade).
"""
import math
import random

from mathutils import Matrix, Vector

T = (1 + math.sqrt(5)) / 2
ICO_V = [Vector(v).normalized() for v in ((-1, T, 0), (1, T, 0), (-1, -T, 0), (1, -T, 0), (0, -1, T), (0, 1, T), (0, -1, -T),
                                          (0, 1, -T), (T, 0, -1), (T, 0, 1), (-T, 0, -1), (-T, 0, 1))]
ICO_F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]


def ico2():
    v, f, mid = list(ICO_V), [], {}
    def m(a, b):
        k = (min(a, b), max(a, b))
        if k not in mid: mid[k] = len(v); v.append((v[a] + v[b]).normalized())
        return mid[k]
    for a, b, c in ICO_F:
        x, y, z = m(a, b), m(b, c), m(c, a)
        f += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
    return v, f


SPHERES = {1: (ICO_V, ICO_F), 2: ico2()}


class Plant:
    def __init__(self, seed):
        self.r = random.Random(seed)
        self.parts = {k: ([], []) for k in ("trunk", "leaf", "extra")}

    def add(self, part, vs, fs):
        v, f = self.parts[part]
        k = len(v)
        v += vs
        f += [tuple(i + k for i in q) for q in fs]

    def limb(self, pts, r0, r1, seg=6):
        """A tapering branch through pts."""
        pts, rings = [Vector(p) for p in pts], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = d.cross(Vector((0.3, 1, 0))).normalized()
            t = d.cross(s)
            q = r0 + (r1 - r0) * i / (len(pts) - 1)
            rings.append([p + (s * math.cos(2 * math.pi * k / seg) + t * math.sin(2 * math.pi * k / seg)) * q for k in range(seg)])
        n = len(pts)
        self.add("trunk", [v for ring in rings for v in ring],
                 [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(n - 1) for k in range(seg)])

    def crown(self, part, lobes, tufts, size, others=(), sub=2, upright=0.0):
        """lobes: (centre, radius, squash). Then `tufts` leaves on the outside, leaning up by `upright`."""
        r, (sv, sf) = self.r, SPHERES[sub]
        every = [*lobes, *others]
        def buried(p, own, k=0.93):
            return any(l is not own and Vector((p.x - l[0].x, p.y - l[0].y, (p.z - l[0].z) / l[2])).length < l[1] * k for l in every)
        for l in lobes:
            c, rad, sq = l
            rot = Matrix.Rotation(r.uniform(0, 6.3), 3, "Z")
            vs = [c + Vector((q.x, q.y, q.z * sq)) * rad * r.uniform(0.86, 1.1) for q in (rot @ v for v in sv)]
            fs = [f for f in sf if not buried(sum((vs[i] for i in f), Vector()) / 3, l)]
            used = sorted({i for f in fs for i in f})
            at = {i: k for k, i in enumerate(used)}
            self.add(part, [vs[i] for i in used], [tuple(at[i] for i in f) for f in fs])
        total, n, tries = sum(l[1] ** 2 for l in lobes), 0, 0
        while n < tufts and tries < tufts * 12:
            tries += 1
            pick = r.uniform(0, total)
            for l in lobes:
                pick -= l[1] ** 2
                if pick <= 0: break
            d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0.25, 1))).normalized()
            p = l[0] + Vector((d.x, d.y, d.z * l[2])) * l[1] * 0.96
            if buried(p, l, 1.0): continue
            n += 1
            out = (d + Vector((r.uniform(-0.5, 0.5), r.uniform(-0.5, 0.5), upright + r.uniform(-0.2, 0.5)))).normalized()
            side = out.cross(Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)))).normalized()
            s = size * r.uniform(0.7, 1.35)
            fold = out.cross(side) * s * 0.22
            self.add(part, [p - out * s * 0.3, p + out * s * 0.35 + side * s * 0.42 + fold, p + out * s * 1.1, p + out * s * 0.35 - side * s * 0.42 + fold],
                     [(0, 1, 2), (0, 2, 3)])


def ring(r, n, rad, z, size, squash=0.8, wob=0.16, a0=0.0):
    out = []
    for i in range(n):
        a = a0 + 2 * math.pi * (i + r.uniform(-0.2, 0.2)) / n
        q = rad * r.uniform(1 - wob, 1 + wob)
        out.append((Vector((math.cos(a) * q, math.sin(a) * q, z + r.uniform(-0.3, 0.3) * size)), size * r.uniform(1 - wob, 1 + wob), squash))
    return out


def civic():                                 # the broad street tree
    p = Plant(1)
    lobes = ring(p.r, 6, 1.45, 4.3, 0.95) + ring(p.r, 5, 1.2, 5.5, 0.95, a0=0.5) + ring(p.r, 3, 0.5, 6.4, 0.85) + [(Vector((0, 0, 5.0)), 1.3, 0.9)]
    p.limb([(0, 0, 0), (0.02, 0, 0.35), (0.06, 0.03, 1.6), (0, 0.05, 2.9)], 0.3, 0.17, 7)
    for c, _, _ in lobes[:6:1]: p.limb([(0, 0.04, 2.6), (c.x * 0.5, c.y * 0.5, 3.4), (c.x * 0.9, c.y * 0.9, c.z)], 0.12, 0.04, 4)
    p.crown("leaf", lobes, 420, 0.3)
    return p


def open_():                                 # the blossoming one: a wide, layered umbrella
    p = Plant(2)
    pink = ring(p.r, 5, 1.55, 4.35, 0.72, 0.62) + ring(p.r, 3, 0.85, 5.35, 0.72, 0.65, a0=0.4)
    green = ring(p.r, 4, 1.1, 3.95, 0.7, 0.55, a0=0.6) + [(Vector((0, 0, 4.7)), 1.1, 0.7)]
    p.limb([(0, 0, 0), (0.05, 0, 0.3), (0.16, 0.06, 1.3), (0.05, -0.05, 2.4)], 0.24, 0.14, 7)
    for c, _, _ in pink[:5]: p.limb([(0.06, -0.04, 2.2), (c.x * 0.55, c.y * 0.55, 3.1), (c.x * 0.92, c.y * 0.92, c.z)], 0.1, 0.035, 4)
    p.crown("leaf", green, 130, 0.27, pink)
    p.crown("extra", pink, 330, 0.23, green)
    return p


def column():                                # a cypress: a tapering spindle of upswept sprays
    p = Plant(3)
    lobes = []
    for i in range(9):
        t = i / 8
        w = 0.62 * math.sin(math.pi * (0.16 + 0.8 * t)) ** 0.8 * (1.08 - 0.35 * t)
        a = i * 2.4
        lobes.append((Vector((math.cos(a) * 0.14, math.sin(a) * 0.14, 1.5 + 4.7 * t)), max(0.2, w), 1.35))
    p.limb([(0, 0, 0), (0, 0, 0.3), (0, 0, 1.6)], 0.17, 0.12, 6)
    p.crown("leaf", lobes, 260, 0.3, upright=1.6)
    return p


def fruit():
    p = Plant(4)
    lobes = ring(p.r, 5, 0.78, 2.75, 0.72) + ring(p.r, 4, 0.62, 3.6, 0.7, a0=0.7) + [(Vector((0, 0, 3.2)), 0.85, 0.95), (Vector((0.1, 0, 4.2)), 0.6, 0.85)]
    p.limb([(0, 0, 0), (0.03, 0, 0.25), (0.08, 0.02, 1.0), (0, 0, 2.0)], 0.19, 0.11, 6)
    for c, _, _ in lobes[:4]: p.limb([(0, 0, 1.7), (c.x * 0.9, c.y * 0.9, c.z)], 0.07, 0.03, 4)
    p.crown("leaf", lobes, 260, 0.24)
    t = (1 + math.sqrt(5)) / 2
    v = [Vector(q).normalized() for q in ((-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1))]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for i in range(12):                      # oranges in twos and threes, tucked into the leaves
        l = lobes[i % len(lobes)]
        a = p.r.uniform(0, 6.3)
        d = Vector((l[0].x, l[0].y, 0)).normalized() * 0.9 + Vector((math.cos(a), math.sin(a), p.r.uniform(-0.7, 0.4))) * 0.6
        c = l[0] + d.normalized() * l[1] * 0.97
        for k in range(2 + i % 2):
            o = Vector((p.r.uniform(-1, 1), p.r.uniform(-1, 1), -0.8 * k)) * 0.09
            p.add("extra", [c + o + q * 0.065 for q in v], f)
    return p


def sapling():
    p = Plant(5)
    p.limb([(0, 0, 0), (0.02, 0, 0.8), (0, 0, 1.7)], 0.06, 0.03, 5)
    p.crown("leaf", ring(p.r, 3, 0.26, 1.65, 0.36) + [(Vector((0, 0, 2.05)), 0.42, 1.0), (Vector((0.05, 0, 2.45)), 0.25, 1.0)], 90, 0.19, sub=1, upright=0.5)
    return p


def shrub():
    p = Plant(6)
    p.crown("leaf", ring(p.r, 5, 0.42, 0.32, 0.36) + [(Vector((0, 0, 0.55)), 0.46, 0.85)], 55, 0.24, sub=1, upright=0.5)
    return p


def shrub2():
    p = Plant(7)
    p.crown("leaf", ring(p.r, 3, 0.26, 0.24, 0.3) + [(Vector((0, 0, 0.4)), 0.32, 0.9)], 40, 0.24, sub=1, upright=0.9)
    return p


# scene object: (species, part)
OBJECTS = {f"KIT_Plant_{o}_{suffix}": (fn, part) for o, fn, names in (
    ("civic", civic, (("trunk", "trunk"), ("leaf", "leaf"))), ("open", open_, (("trunk", "trunk"), ("leaf", "leaf"), ("flower", "extra"))),
    ("col", column, (("trunk", "trunk"), ("leaf", "leaf"))), ("fruit", fruit, (("trunk", "trunk"), ("leaf", "leaf"), ("dots", "extra"))),
    ("sap", sapling, (("trunk", "trunk"), ("leaf", "leaf"))), ("shrub", shrub, (("leaf", "leaf"),)), ("shrub2", shrub2, (("leaf", "leaf"),)))
    for suffix, part in names}


def replace_meshes(bpy):
    """Give every scene object in OBJECTS its new mesh, keeping its material. Returns {object: polygons}."""
    made, out = {}, {}
    for name, (fn, part) in OBJECTS.items():
        plant = made.setdefault(fn, fn())
        o = bpy.data.objects[name]
        v, f = plant.parts[part]
        me = bpy.data.meshes.new(name)
        me.from_pydata(v, [], f)
        me.materials.append(o.data.materials[0])
        assert not me.validate(), name
        old = o.data
        o.data = me
        if not old.users: bpy.data.meshes.remove(old)
        me.name = name
        out[name] = len(f)
    return out
