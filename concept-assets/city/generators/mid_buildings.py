"""The mid-range of the /city view, 500-1700 m from the camera: the park blocks at the avenue's end, the garden towers above
the roofs, the power flowers the towers carry, and the bodies of the neighbourhood blocks between them.

    cd concept-assets/city/generators
    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 \
      --python "$PWD/mid_buildings.py" -- [--out DIR] [--force] [--keep-materials] [name ...]

Writes ../buildings/<name>.blend for every park block, tower and flower variant (default: all), and this module's own
colours to ../buildings/_materials_mid.blend. As in front_buildings.py it replaces the building's collection and refuses a
file that was edited by hand since, unless given --force. oneoff/link_mid.py puts them in the scene; it also calls
neighbour() for the NBHD_belt plots.

At these distances one metre is 1-3 pixels and the page's depth buffer resolves 0.1 m (550 m off) to 0.5 m (1300 m off):
detail is modelled as big relief, never as thin layers on a wall, and windows are holes or cells of the wall. Walls whose
colour starts with "Facade" get the page's own window grid, 4.4 x 4.2 m cells fixed in the world; Mid.fl() puts floors on it.

A power flower turns its face to the sun, so the city's flowers all look the same way. Its petals are solar cells in a
pale frame, the vein down each petal carries the current and glows at night, and the heart stores it.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mathutils import Matrix, Vector  # noqa: E402

import building_kit as bk  # noqa: E402
import front_buildings as fb  # noqa: E402
from building_kit import PI, Building, Opening, Z, lerp  # noqa: E402

ROUGH, SATIN = fb.ROUGH, fb.SATIN
# Colours the kit lacks. The Facade* ones are walls the page draws windows on.
COLORS = {
    "FacadePearl": ("F0E8DA", ROUGH), "FacadeCream": ("F0DDB6", ROUGH), "FacadeOchre": ("E6B05A", ROUGH), "FacadeSand": ("E2C595", ROUGH),
    "FacadeRose": ("E0A090", ROUGH), "FacadeMint": ("B4D8BD", ROUGH),
    "FacadeSky": ("AFCDE2", ROUGH), "FacadeLilac": ("CDBCE0", ROUGH), "FacadeTerra": ("D28462", ROUGH),
    "PetalBack": ("EDB9A2", ROUGH), "PetalFrame": ("F3DDAA", ROUGH), "Sepal": ("66B08E", ROUGH), "Stem": ("7FC0A0", ROUGH),
    "Heart": ("4FC8D2", SATIN), "Vein": ("8FE0DE", SATIN), "Flame": ("C9F1EA", SATIN),      # the Lantern's: they glow at night
    "Slate": ("4F7F8C", ROUGH), "Shade": ("C3CDD2", ROUGH), "Fin": ("9DB4BE", ROUGH),
    "VeinDk": ("2E8FA3", SATIN), "Hall": ("6E4630", ROUGH), "HallLt": ("C98F5C", ROUGH),              # its walls behind the fins, and what hangs over
}
LEAF = ("LeafA", "LeafB", "LeafC", "LeafA")
BLOOM = ("BlossomP", "BlossomY", "BlossomL", "BlossomW")
FLOOR = 4.2                              # m: the page's window cells


def ngon(r, n, rot=0.0, c=(0, 0)):
    return [(c[0] + r * math.cos(rot + 2 * PI * i / n), c[1] + r * math.sin(rot + 2 * PI * i / n)) for i in range(n)]


def chamfered(r, c, rot=0.0, ry=None):
    """A square of half-width r (ry deep) with its corners cut by c, turned by rot."""
    q = r if ry is None else ry
    p = [(r, -q + c), (r, q - c), (r - c, q), (-r + c, q), (-r, q - c), (-r, -q + c), (-r + c, -q), (r - c, -q)]
    k, s = math.cos(rot), math.sin(rot)
    return [(x * k - y * s, x * s + y * k) for x, y in p]


class Mid(Building):
    """Building with cheaper, bolder pieces. base: height of its foot in the world."""

    def __init__(self, name, side=1, seed=1, base=0.0, lit=0.6):
        super().__init__(name, 1, 1, side, seed, lit)
        self.base = base

    def fl(self, z):
        """The window grid's nearest floor line to height z."""
        return round((z + self.base) / FLOOR) * FLOOR - self.base

    def glass(self):
        r = self.rnd.random()
        return "GlassDim" if r > self.lit else "WinWarm" if r < self.lit * 0.4 else "Void"

    # ------------------------------------------------------------ planting
    def tuft(self, m, p, r, squash=0.8):
        """A small clump: 8 triangles."""
        rn, p = self.rnd, Vector(p)
        a = rn.uniform(0, PI)
        ring = [p + Vector((math.cos(a + k * PI / 2), math.sin(a + k * PI / 2), rn.uniform(-0.15, 0.15))) * r * rn.uniform(0.85, 1.15) for k in range(4)]
        self.convex(m, [p + Z * r * squash, p - Z * r * squash * 0.7] + ring, [(0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 2), (1, 2, 3), (1, 3, 4), (1, 4, 5), (1, 5, 2)])

    def hedge(self, path, z, h=1.6, w=1.8, step=4.0, closed=True, spill=0.0, m=None, dots=0.25, lip=0.0):
        """A lumpy hedge standing along the inside of a plan path (anticlockwise). spill: how far its vines hang over the
        edge, lip: how far outside the path that edge is."""
        rn, pts = self.rnd, []
        n = len(path)
        for i in range(n if closed else n - 1):
            a, b = Vector((*path[i], 0)), Vector((*path[(i + 1) % n], 0))
            k = max(1, round((b - a).length / step))
            pts += [(lerp(a, b, j / k), (b - a).normalized().cross(Z)) for j in range(k)]
        if not closed: pts.append((Vector((*path[-1], 0)), (Vector((*path[-1], 0)) - Vector((*path[-2], 0))).normalized().cross(Z)))
        q = []
        for p, o in pts:
            e, long = h * rn.uniform(0.6, 1.35), 1.0 if len(q) % 4 == 1 else 0.45 if len(q) % 4 == 2 and not lip else -0.1
            q.append((p - o * w + Z * z, p - o * w * 0.55 + Z * (z + e), p + o * (rn.uniform(0.1, 0.45) + (lip if long > 0 else 0)) + Z * (z + e * 0.6),
                      p + o * (rn.uniform(0.2, 0.55) + (lip if long > 0 else 0)) + Z * (z - spill * long * rn.uniform(0.7, 1.3)), o))
        for i in range(len(q) if closed else len(q) - 1):
            a, b = q[i], q[(i + 1) % len(q)]
            mm, m2 = (m, m) if m else rn.sample(LEAF[:3], 2)
            o = a[4] + b[4]
            self.poly(mm, [a[0], b[0], b[1], a[1]], Z - o)
            self.poly(m2, [a[1], b[1], b[2], a[2]], Z + o)
            self.poly(mm, [a[2], b[2], b[3], a[3]], o)
            if rn.random() < dots: self.tuft(rn.choice(BLOOM), (a[2] + b[1]) / 2 + Z * h * 0.2, h * 0.55)

    def small_tree(self, p, h=6.0, m=None):
        """Trunk and two clumps: 34 triangles."""
        p, rn = Vector(p), self.rnd
        self.post("TimberDk", p, 0.09 * h, h * 0.6, 3)
        m = m or rn.choice(("LeafA", "LeafB", "LeafC", "BlossomP", "LeafB"))
        a = rn.uniform(0, 2 * PI)
        self.blob(m, p + Z * h * 0.74 - Vector((math.cos(a), math.sin(a), 0)) * h * 0.08, h * 0.31, jit=0.2)
        self.tuft(m, p + Vector((math.cos(a), math.sin(a), 0)) * h * 0.3 + Z * h * 0.56, h * 0.28)

    def cypress(self, p, h=6.0):
        self.lathe("LeafC", p, [(h * 0.1, 0), (h * 0.17, h * 0.3), (0, h)], 5)

    # ------------------------------------------------------------ big pieces
    def drum(self, m, poly, z0, z1, top=None, band=0.0, trim="White"):
        """An upright body; band: height of a lit blue strip under its top edge."""
        self.prism(m, poly, z0, z1 - band, bottom=False, top=not band, tm=top)
        if band: self.prism("Clerestory", bk.inset(poly, 0.5), z1 - band, z1, bottom=False, tm=top or trim)

    def deck(self, m, poly, z, out=2.0, t=1.6, floor="Turf", hedge=1.6, spill=1.2, under=None, **kw):
        """A projecting slab with a bevelled underside, a planted floor and a hedge round it."""
        o = bk.inset(poly, -out)
        self.sweep(m, poly, [(0, z - t - out * 0.35), (out, z - t * 0.55), (out + 0.15, z)])
        self.poly(floor, [(*p, z) for p in o], Z)
        if hedge: self.hedge(bk.inset(o, 0.55), z, hedge, min(out, 2.4), spill=spill, lip=0.75, **kw)       # the slab's edge stays in sight

    def posts(self, m, poly, z0, z1, n=1, w=1.0, inside=1.0):
        """Columns under a slab: at the corners of the plan and n - 1 between them."""
        p = bk.inset(poly, inside)
        for i in range(len(p)):
            for j in range(n):
                self.post(m, (*lerp(Vector(p[i]), Vector(p[(i + 1) % len(p)]), j / n), z0), w, z1 - z0)

    def strip(self, m, a, b, up):
        """Quads between two rows of points."""
        for i in range(len(a) - 1):
            q = [a[i], a[i + 1], b[i + 1], b[i]]
            q = [p for k, p in enumerate(q) if (p - q[k - 1]).length > 1e-4]
            if len(q) > 2: self.poly(m, q, up[i] if isinstance(up, list) else up)

    def dome(self, m, c, r, h, seg=10, ribs=None, tip=0.0, prof=None):
        prof = prof or [(1, 0), (0.94, 0.36), (0.72, 0.68), (0.4, 0.9), (0, 1)]
        self.lathe(m, c, [(r * a, h * b) for a, b in prof], seg, mats=None)
        if ribs:
            for k in range(seg):
                a = 2 * PI * k / seg
                d, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
                p = [Vector(c) + d * (r * x + 0.12) + Z * (h * y + 0.08) for x, y in prof]
                self.strip(ribs, [q - t * r * 0.035 for q in p], [q + t * r * 0.035 for q in p], [d + Z * y for _, y in prof])
        if tip: self.lathe("Brass", Vector(c) + Z * h, [(r * 0.1, -0.2), (r * 0.12, tip * 0.25), (r * 0.03, tip * 0.45), (0, tip)], 5)

    def eave(self, m, poly, inner, z, rise, up=1.2, soffit="Timber", edge=None):
        """A tiled skirt from the plan `poly` in and up to `inner` (same corner count), its corners swept up."""
        n = len(poly)
        for i in range(n):
            j = (i + 1) % n
            a, b, c, d = Vector((*poly[i], z + up)), Vector((*poly[j], z + up)), Vector((*inner[j], z + rise)), Vector((*inner[i], z + rise))
            mo, mi = (Vector((*poly[i], z)) + Vector((*poly[j], z))) / 2, (c + d) / 2
            nn = (b - a).cross(Z)
            sag = Z * (rise * 0.18)
            ha, hm, hb = (a + d) / 2 - sag, (mo + mi) / 2 - sag, (b + c) / 2 - sag
            for q in ((a, mo, hm, ha), (mo, b, hb, hm), (ha, hm, mi, d), (hm, hb, c, mi)): self.poly(m, q, nn + Z * nn.length)
            t = Z * 0.5
            for p, q in ((a, mo), (mo, b)): self.poly(edge or m, [p, q, q - t, p - t], nn)
            self.poly(soffit, [a - t, mo - t, b - t, c - Z * (rise + 0.2), d - Z * (rise + 0.2)], -Z)

    def solar_wing(self, a, b, c, d, nu=4, nv=2, frame="White", t=0.5):
        """A tilted sheet of solar cells between four corners (a-b low edge, d-c high edge)."""
        a, b, c, d = (Vector(p) for p in (a, b, c, d))
        n = (b - a).cross(d - a).normalized()
        if n.z < 0: n = -n
        P = lambda u, v: lerp(lerp(a, b, u), lerp(d, c, u), v)
        for i in range(nu):
            for j in range(nv):
                self.poly("SolarLt" if (i + j) % 2 else "Solar", [P(i / nu, j / nv), P((i + 1) / nu, j / nv), P((i + 1) / nu, (j + 1) / nv), P(i / nu, (j + 1) / nv)], n)
        q = [a, b, c, d]
        for i in range(4):
            e = (q[(i + 1) % 4] - q[i]).cross(n)
            self.poly(frame, [q[i] + n * 0.15, q[(i + 1) % 4] + n * 0.15, q[(i + 1) % 4] - n * t, q[i] - n * t], e)
        self.poly(frame, [p - n * t for p in q], -n)

    def vault(self, x0, x1, y0, y1, z, rise, axis="x", seg=6, bays=4, frame="White", end="TurqLt"):
        """A glass barrel vault with ribs, its axis along x or y."""
        f = (lambda s, t, h: Vector((s, t, h))) if axis == "x" else (lambda s, t, h: Vector((t, s, h)))
        a0, a1, b0, b1 = (x0, x1, y0, y1) if axis == "x" else (y0, y1, x0, x1)
        mid, hw = (b0 + b1) / 2, (b1 - b0) / 2
        arc = [(mid - hw * math.cos(PI * i / seg), z + rise * math.sin(PI * i / seg)) for i in range(seg + 1)]
        for i in range(seg):
            (t0, h0), (t1, h1) = arc[i], arc[i + 1]
            n = f(0, (h1 - h0) * -1, t1 - t0)
            for j in range(bays):
                s0, s1 = lerp(a0, a1, j / bays), lerp(a0, a1, (j + 1) / bays)
                self.poly(("TurqLt", "SolarLt", "Turq")[(i + j) % 3], [f(s0, t0, h0), f(s1, t0, h0), f(s1, t1, h1), f(s0, t1, h1)], n)
        for s, d in ((a0, -1), (a1, 1)):
            self.poly(end, [f(s, t, h) for t, h in arc], f(d, 0, 0))
        for j in range(bays + 1):
            s = lerp(a0, a1, j / bays)
            for (t0, h0), (t1, h1) in zip(arc, arc[1:]): self.beam(frame, f(s, t0, h0), f(s, t1, h1), 0.5)

    # ------------------------------------------------------------ walls with modelled windows
    def grid(self, face, m, cols, rows, u0=0.0, u1=None, v0=0.0, v1=10.0, deep=0.45, glass=None, sill=None, spandrel=None, skip=()):
        """A wall whose windows are pockets `deep` into it: cols [(u, width)] by rows [(v, height)].
        spandrel: another colour for the panels between the windows of a column; skip: {(col, row)} left as wall."""
        u1 = face.w if u1 is None else u1
        edges = [u0] + [e for u, w in cols for e in (u - w / 2, u + w / 2)] + [u1]
        for i in range(0, len(edges), 2):
            if edges[i + 1] - edges[i] > 1e-3: face.rect(m, edges[i], edges[i + 1], v0, v1)
        for i, (u, w) in enumerate(cols):
            a, c, z = u - w / 2, u + w / 2, v0
            for j, (v, h) in enumerate(rows):
                if (i, j) in skip: continue
                if v - z > 1e-3: face.rect(spandrel if spandrel and j else m, a, c, z, v)
                g = glass if isinstance(glass, str) else self.glass()
                face.rect(g, a, c, v, v + h, -deep)
                P = face.p
                self.poly(m, [P(a, v), P(a, v + h), P(a, v + h, -deep), P(a, v, -deep)], face.U)
                self.poly(m, [P(c, v), P(c, v + h), P(c, v + h, -deep), P(c, v, -deep)], -face.U)
                self.poly(m, [P(a, v + h), P(c, v + h), P(c, v + h, -deep), P(a, v + h, -deep)], -Z)
                self.poly(sill or m, [P(a, v), P(c, v), P(c, v, -deep), P(a, v, -deep)], Z)
                z = v + h
            if v1 - z > 1e-3: face.rect(m, a, c, z, v1)

    def arches(self, face, m, ops, v0, v1, u0=0.0, u1=None, frame="White", deep=0.6, glass=None, ring=0.0):
        """A wall with arched holes: glass at the back, one upright and one crossbar in each; ring: width of a raised surround."""
        face.wall(m, u0, face.w if u1 is None else u1, v0, v1, ops, reveal=deep)
        for o in ops:
            g = o.style.get("glass", glass)
            out = o.outline()
            face.poly(g or self.glass(), out, -deep)
            d = -deep + 0.22
            face.rect(frame, o.u - 0.12, o.u + 0.12, o.v0, face.top_at(o, o.u) - 0.02, d)
            if o.head and o.head != "circle": face.rect(frame, o.u0, o.u1, o.spring - 0.12, o.spring + 0.12, d + 0.02)
            if ring:
                big = bk.inset(out, -ring)
                if o.head != "circle": 
                    big = [(u, max(v, o.v0)) for u, v in big]
                    big, out = big[1:] + big[:1], out[1:] + out[:1]      # open at the foot
                for i in range(len(big) - (o.head != "circle")):
                    j = (i + 1) % len(big)
                    face.poly(frame, [big[i], big[j], out[j], out[i]], 0.32)
                    e = face.p(*big[j]) - face.p(*big[i])
                    nn = e.cross(face.n)
                    if nn.dot(face.p(*big[i]) - face.p(o.u, (o.v0 + o.v1) / 2)) < 0: nn = -nn
                    self.poly(frame, [face.p(*big[i]), face.p(*big[j]), face.p(*big[j], 0.32), face.p(*big[i], 0.32)], nn)

    def trail(self, m, p, U, n, w, k):
        """A strand of leaves hanging k from p, w to either side of it, folded outwards: 4 triangles."""
        a, c, mid, tip = p - U * w, p + U * w, p + n * 0.45 - Z * k * 0.4, p + U * self.rnd.uniform(-0.2, 0.2) - Z * k
        self.poly(m, [a, mid, tip], n - U)
        self.poly(m, [c, mid, tip], n + U)
        self.poly(m, [a, c, mid], n + Z)

    def ledge(self, face, u0, u1, v, d=1.7, slab="White", h=1.0, spill=1.3, leafy=True):
        """A planted balcony: slab, a row of clumps with blossom, others hanging over its edge. leafy=False: a plain hedge."""
        face.box(slab, u0, u1, v - 0.4, v, 0, d)
        if leafy:
            rn, n = self.rnd, max(3, round((u1 - u0) / 1.05))
            for i in range(n):
                u = lerp(u0 + 0.35, u1 - 0.35, i / (n - 1))
                bloom = rn.random() < 0.24
                self.tuft(rn.choice(BLOOM) if bloom else LEAF[i % 3], face.p(u, v + h * (0.5 if bloom else 0.32), d - 0.35), h * rn.uniform(0.42, 1.0), 0.85)
                if i % 2 == 0 or rn.random() < 0.3:
                    self.trail(rn.choice(("LeafA", "LeafB")), face.p(u, v + 0.15, d + 0.1), face.U, face.n, rn.uniform(0.3, 0.5), spill * rn.uniform(0.35, 1.7))
            return
        a, c = face.p(u0, 0, d), face.p(u1, 0, d)
        self.hedge([(a.x, a.y), (c.x, c.y)], face.o.z + v, h, min(d, 1.1), step=1.25, closed=False, spill=spill)

    def band(self, faces, v0, v1, m="White", posts=4):
        """The city's lit blue attic strip, set back between a sill, a head and posts."""
        for f in faces:
            f.sub(-0.4).rect("Clerestory", 0, f.w, v0, v1)
            for i in range(posts + 1):
                u = lerp(0.3, f.w - 0.3, i / posts)
                f.box(m, u - 0.3, u + 0.3, v0, v1, -0.4, 0, skip="tb")

    def total(self):
        return sum(self.triangles().values())


def place(b, part, M):
    """Move the polygons a part got since index part = (vertices, ) by matrix M."""
    v = b.cur["v"]
    for i in range(part, len(v)): v[i] = M @ v[i]


# ================================================================ power flowers
SUN = Vector((0.36, -0.72, 0.6)).normalized()          # where the flowers look: the sun, as seen past the camera (world axes)


def petal(b, az, L, W, t0, t1, r0, h0, n, cup, cells, back="PetalBack", thick=0.5):
    """One petal along azimuth az: length L, width W, leaving the heart (radius r0, height h0) at slope t0 and ending at t1
    (radians above the flower's plane). cells: True for the full pattern of frame, solar cells and glowing vein."""
    D, T = Vector((math.cos(az), math.sin(az), 0)), Vector((-math.sin(az), math.cos(az), 0))
    shape = ((0, 0.42), (0.22, 0.78), (0.5, 1.0), (0.74, 0.86), (0.9, 0.5), (1, 0.05))
    if n == 4: shape = ((0, 0.36), (0.22, 0.52), (0.5, 0.82), (0.74, 0.9), (0.9, 0.55), (1, 0.05))      # its neighbours' frames just meet
    def wide(s):
        for (a, x), (c, y) in zip(shape, shape[1:]):
            if s <= c + 1e-9: return lerp(x, y, (s - a) / (c - a)) * W / 2
        return 0.0
    cut = (0, 0.285, 0.315, 0.565, 0.595, 0.87, 1) if n == 4 else (0, 0.42, 0.84, 1) if n == 3 else [i / n for i in range(n + 1)]
    cols = (-1, -0.76, -0.13, 0.13, 0.76, 1) if cells else (-1, -0.8, -0.16, 0.16, 0.8, 1) if n == 3 else (-1, -0.16, 0.16, 1)
    P = D * r0 + Z * h0
    rows, backs, nn, prev = [], [], [], 0.0
    for s in cut:
        a = lerp(t0, t1, (s + prev) / 2)
        P = P + (D * math.cos(a) + Z * math.sin(a)) * L * (s - prev)
        a = lerp(t0, t1, s)
        N = Z * math.cos(a) - D * math.sin(a)                            # the side the sun sees
        w = wide(s)
        rows.append([P + T * w * t + N * (cup * w * abs(t)) for t in cols])
        backs.append([P - T * w + N * (cup * w - thick), P - N * thick * 1.4, P + T * w + N * (cup * w - thick)])
        nn.append(N)
        prev = s
    n = len(cut) - 1
    for i in range(n):
        N = nn[i] + nn[i + 1]
        for k in range(len(cols) - 1):
            wide_row = n == 6 and k % 2 == 0                             # frame and vein run on past the ribs
            if wide_row and i in (1, 3): continue
            a, c = rows[i - (wide_row and i in (2, 4))], rows[i + 1]
            if cells: m = ("PetalFrame", "Solar", "Clerestory", "Solar", "PetalFrame")[k]
            elif len(cols) == 6: m = ("PetalFrame", "Solar", "Clerestory", "SolarLt", "PetalFrame")[k]
            else: m = ("SolarLt", "Clerestory", "SolarLt")[k]
            if (n == 6 and i in (0, 2) or n == 3 and i == 0) and k in (0, 4): m = "Solar"      # the frame starts where the petals part
            if m == "Solar" and (i // 2 + (k > 2)) % 2: m = "SolarLt"
            if n == 6 and i == n - 1: m = "Lantern" if k in (1, 2, 3) else "PetalFrame"       # a lamp at the tip draws the flower at night
            elif n == 6 and i % 2 and k != 2: m = "PetalFrame"     # the tip, and the ribs between the cells
            if len(cut) == 4 and i == 2: m = "PetalFrame"
            b.poly(m, [a[k], a[k + 1], c[k + 1], c[k]], N)
        if n == 6 and i % 2 and i < n - 1: continue                      # the back and edges skip the ribs
        a2, c2 = backs[i - (n == 6 and i in (2, 4))], backs[i + 1]
        a = rows[i - (n == 6 and i in (2, 4))]
        for k in (0, 1): b.poly(back, [a2[k], a2[k + 1], c2[k + 1], c2[k]], -N)
        for x, y, x2, y2, sg in ((a[0], c[0], a2[0], c2[0], -1), (a[-1], c[-1], a2[2], c2[2], 1)):
            b.poly("PetalFrame" if cells else "SolarLt", [x, y, y2, x2], T * sg)
    b.poly("PetalFrame" if cells else "SolarLt", [rows[-1][0], rows[-1][-1], backs[-1][2], backs[-1][1], backs[-1][0]], D)


def flower(b, R=21.0, stem=14.0, outer=8, inner=8, open0=0.62, open1=-0.05, in0=1.15, in1=0.75, tilt=1.0):
    """A power flower on its stem, standing on z = 0. open0/1: slope of the outer petals at the heart and at the tip."""
    # the stem rises, then leans over towards the sun
    axis = lerp(Z, SUN, tilt).normalized()
    side = Vector((axis.x, axis.y, 0))
    top = Vector((0, 0, stem)) - side * R * 0.1
    path = [Vector((0, 0, 0)), Vector((0, 0, stem * 0.45)) - side * R * 0.05, Vector((0, 0, stem * 0.8)) - side * R * 0.12, top + axis * R * 0.04]
    b.tube("Stem", path, R * 0.085, 6, caps=False, r1=R * 0.08)
    start = len(b.cur["v"])
    b.lathe("Sepal", (0, 0, 0), [(R * 0.07, -R * 0.17), (R * 0.115, -R * 0.1), (R * 0.105, -R * 0.04), (R * 0.17, R * 0.07), (R * 0.24, R * 0.17)], 8)
    for k in range(5):                                                   # sepals hold the petals from behind
        a = 2 * PI * (k + 0.5) / 5
        D, T = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        p = [D * R * 0.1 + Z * R * 0.02, D * R * 0.34 + Z * R * 0.13, D * R * 0.52 + Z * R * (0.08 + 0.33 * open0)]
        for s in (-1, 1):
            q = [p[0], p[1] + T * s * R * 0.11, p[2], p[1] - Z * R * 0.05]
            b.poly("Sepal", q, D * 0.6 - Z + T * s * 0.4)
            b.poly("Sepal", [v + Z * 0.15 for v in q], Z)
    for k in range(outer): petal(b, 2 * PI * k / outer, R * 0.86, R * 0.62 * 8 / outer, open0, open1, R * 0.17, R * 0.13, 4, 0.22, True)
    for k in range(inner): petal(b, 2 * PI * (k + 0.5) / inner, R * 0.5, R * 0.36 * 8 / inner, in0, in1, R * 0.15, R * 0.16, 2, 0.25, False)
    b.lathe("Brass", (0, 0, R * 0.16), [(R * 0.23, 0), (R * 0.21, R * 0.06), (R * 0.15, R * 0.07)], 8)
    b.lathe("Lantern", (0, 0, R * 0.2), [(R * 0.15, 0), (R * 0.155, R * 0.08), (R * 0.09, R * 0.18), (0, R * 0.21)], 8)
    rot = Z.rotation_difference(axis).to_matrix().to_4x4()
    place(b, start, Matrix.Translation(top) @ rot)


# ================================================================ towers: +x (or -y for the bridge towers) looks at the camera
def calyx(b, r, z, m="White", h=7.0):
    """What carries a flower on a roof: a round plinth and four curved buttresses."""
    b.lathe(m, (0, 0, z), [(r * 0.5, 0), (r * 0.42, h * 0.3), (r * 0.2, h * 0.62), (r * 0.17, h)], 10)
    b.lathe("Clerestory", (0, 0, z + h), [(r * 0.17, 0), (r * 0.2, 0.3), (r * 0.2, 1.1), (r * 0.1, 1.2)], 8)
    for k in range(4):
        a = PI * (k + 0.5) / 2
        D = Vector((math.cos(a), math.sin(a), 0))
        p = [D * r * 0.98 + Z * z, D * r * 0.62 + Z * (z + h * 0.34), D * r * 0.18 + Z * (z + h * 0.92)]
        b.beam("Brass", p[0], p[1], 0.9)
        b.beam("Brass", p[1], p[2], 0.9)


def spiral(b, H, r, walls, slab="White", turn=PI / 8, n=5, garden=0.76):
    """Turning terraces: storeys stacked in blocks, each turned an eighth against the one below so that its corners leave
    planted corners free, with an open garden storey under the crown."""
    z, poly = 0.0, chamfered(r, r * 0.17)
    b.drum("StoneDk", bk.inset(poly, -1.5), 0, b.fl(8), top="Paver")
    z = b.fl(8)
    ends = [b.fl(H * t) for t in [lerp(0.24, garden, i / (n - 2)) for i in range(n - 1)]] + [b.fl(H)]
    for i, z1 in enumerate(ends):
        s = r * (1 - 0.045 * i)
        poly = chamfered(s, s * 0.17, turn * i)
        if i == n - 1:                                                   # the garden storey: core, columns, trees
            z2 = z + 2 * FLOOR
            b.drum("Teal", ngon(s * 0.45, 8, PI / 8), z, z2)
            b.posts(slab, poly, z, z2 - 0.6, 1, 1.3, 1.2)
            for k in range(7):
                a = 2 * PI * k / 7 + 0.25
                b.small_tree((math.cos(a) * s * 0.78, math.sin(a) * s * 0.78, z), b.rnd.uniform(5.2, 6.6), ("BlossomP", "LeafB", "LeafA", "BlossomW")[k % 4])
            z = z2
            b.sweep(slab, poly, [(-0.2, z - 1.4), (1.2, z - 1.0), (1.4, z)])
        if i < n - 1: b.drum(walls[i % len(walls)], poly, z, z1 - 0.9, band=2.1)
        else:                                                            # the crown: a hall behind a tall arcade, on the sides in view
            for f in b.faces(poly):
                if f.n.x < 0.5:
                    f.rect(walls[i % len(walls)], 0, f.w, z, z1 - 0.9)
                    continue
                m = 5 if f.w > r else 1
                ops = [Opening(f.w * (q + 0.5) / m, min(3.7, f.w * 0.62), z + 0.9, z1 - FLOOR - 1.3, head="round", glass="Room" if (q + (m == 1)) % 2 else "GlassDim") for q in range(m)]
                b.arches(f, "Ochre" if walls[i % len(walls)] == "FacadeOchre" else "Rose", ops, z, z1 - FLOOR, frame=slab, deep=1.3, ring=0.55)
                f.rect("Clerestory", 0.4, f.w - 0.4, z1 - FLOOR, z1 - 0.9, -0.4)
        for f in b.faces(poly):                                          # the narrow faces are the corners: white piers up their edges
            if f.w > r and 1 < i < n - 1: [f.box(slab, a, a + 1.5, z, z1 - 3.0, 0, 1.2, skip="b") for a in (0, f.w - 1.5)]
        if i == n - 1:                                                   # brackets carry the crown, on the sides in view
            for f in b.faces(poly):
                if f.w < r or f.n.x < 0.5: continue
                f.box(slab, 0, f.w, z1 - FLOOR - 0.5, z1 - FLOOR + 0.5, 0, 1.1)
                for u in [lerp(0.8, f.w - 0.8, q / 4) for q in range(5)]:
                    P = [f.p(u + e, v, d) for e in (-0.55, 0.55) for v, d in ((z1 - FLOOR + 0.4, 0), (z1 - FLOOR + 0.4, 1.0), (z1 - 1.0, 3.1), (z1 - 1.0, 0))]
                    b.poly(slab, P[:4], -f.U); b.poly(slab, P[4:], f.U); b.poly(slab, [P[1], P[2], P[6], P[5]], f.n - Z)
        b.deck(slab, poly, z1, 3.4 if i == n - 1 else 2.6, 1.6, spill=2.6 if i < n - 1 else 0, step=7.0 if i > 1 else 11.0)
        if i == n - 1:
            for f in b.faces(poly):
                if f.n.x < 0.5: continue
                for q in range(max(1, round(f.w / 4.2))): b.trail(LEAF[q % 3], f.p(f.w * (q + b.rnd.uniform(0.2, 0.8)) / round(f.w / 4.2), z1 + 0.35, 3.65), f.U, f.n, b.rnd.uniform(0.6, 1.0), b.rnd.uniform(1.2, 3.4))
        if i < n - 1:
            for k in range(4):                                           # the free corners
                a = turn * i + PI / 4 + k * PI / 2
                d = Vector((math.cos(a), math.sin(a), 0)) * s * 1.2
                if i > 1: b.small_tree(d + Z * z1, b.rnd.uniform(5, 6.5))
                elif d.x > 0: b.cypress(d + Z * z1, 8)
        z = z1
    b.drum(slab, ngon(r * 0.6, 8, PI / 8), z, z + 3.4, top="Turf", band=2.0)
    calyx(b, r * 0.5, z + 3.4, slab)
    return z + 3.4 + 8.2


def leaf_deck(b, a, r0, L, W, z, tree=True, m="White", keel="Copper"):
    """A leaf-shaped garden growing out of a stem at angle a."""
    D, T = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    prof = ((0, 0.3), (0.28, 0.92), (0.55, 1.0), (0.82, 0.55), (1, 0))
    lift = lambda s: Z * (z + L * 0.16 * s * s)
    left = [D * (r0 + L * s) - T * W / 2 * w + lift(s) for s, w in prof]
    right = [D * (r0 + L * s) + T * W / 2 * w + lift(s) for s, w in prof]
    mid = [D * (r0 + L * s) + lift(s) - Z * (2.8 * (1 - s) + 0.5) for s, _ in prof]
    b.strip("Turf", left, right, Z)
    for e, sg in ((left, -1), (right, 1)):
        low = [p - Z * 0.9 for p in e]
        b.strip(m, e, low, T * sg + D * 0.3)
        b.strip(keel, low, mid, -Z + T * sg * 0.4)
    ring = right[1:-1]
    for e in (right[:-1], left[:-1][::-1]):
        for i in range(len(e) - 1):
            p, q = e[i], e[i + 1]
            o = (p + q) / 2 - D * (r0 + L * 0.45); o.z = 0; o.normalize()
            h = b.rnd.uniform(1.1, 2.0)
            mm = b.rnd.choice(LEAF)
            b.poly(mm, [p + o * 0.3, q + o * 0.3, (p + q) / 2 + Z * h - o * 0.4], o)
            b.poly(mm, [p - o * 1.8, q - o * 1.8, (p + q) / 2 + Z * h - o * 0.4], Z - o)
            b.poly(mm, [p + o * 0.3, (p + q) / 2 + Z * h - o * 0.4, p - o * 1.8], Z + p - q)
            b.poly(mm, [q + o * 0.3, (p + q) / 2 + Z * h - o * 0.4, q - o * 1.8], Z + q - p)
    b.beam(keel, D * (r0 + 0.5) + Z * (z - 6.5), mid[2] + Z * 0.4, 1.1)      # a strut
    if tree: b.small_tree((left[2] + right[2]) / 2, 7.0)


def stem(b, H, r, wall, leaves=6, rib="White", first=0.2, plain="SandLt"):
    """A garden stem: a shaft that flares like a tulip under its flower, with leaf-shaped gardens set round it at the golden
    angle, the way a plant sets its own so that each gets its light. Its eight ribs run from the ground into the crown, where
    each parts in two and meets its neighbours in pointed arches. Over the roofs its windows are modelled, two storeys high,
    and two garden storeys part them."""
    b.lit = 0.95                                                       # few windows, all in view: nearly all lit
    b.deck("Stone", ngon(r * 2.1, 12), b.fl(9), 1.5, hedge=0)
    b.drum("FacadePearl", ngon(r * 2.05, 12), 0, b.fl(9) - 1.2)
    H, F2, low = b.fl(H), 2 * FLOOR, b.fl(H * 0.655)
    b.lathe(wall, (0, 0, 0), [(r * a, z) for a, z in ((1.42, 0), (1.12, b.fl(H * 0.1)), (1.0, b.fl(H * 0.24)), (0.94, b.fl(H * 0.5)), (0.94, low))], 16)
    z, gardens = low, []
    for k, rows in enumerate((2, 2, 1)):                                 # drums of tall windows, a garden storey under each
        rr = r * (0.93, 0.93, 0.95)[k]
        b.prism("Room", ngon(r * 0.74, 8, PI / 8), z, z + 5.2, bottom=False, top=False)
        gardens.append(z)
        b.poly(rib, [(*p, z + 5.2) for p in ngon(rr, 16)], -Z)
        z += 5.2
        for i, f in enumerate(b.faces(ngon(rr, 16), z)):
            top = rows * F2 + 0.8
            if f.n.x < -0.1: f.rect(plain, 0, f.w, 0, top)               # the far side: the avenue never sees it
            else:
                b.grid(f, plain, [(f.w * (0.56 if i % 2 else 0.44), f.w * 0.56)], [(1.3 + j * F2, 6.4) for j in range(rows)], 0, f.w, 0, top, 0.7, spandrel="Teal")
        z += rows * F2 + 0.8
    lip, crown = z + (H - z) * 0.72, H
    prof = [(r * 0.95, z), (r * 1.06, lerp(z, lip, 0.5)), (r * 1.3, lip), (r * 1.62, crown)]
    b.lathe(plain, (0, 0, 0), prof[:3], 16)
    b.lathe(rib, (0, 0, 0), prof[2:], 16)                                # the lip leans too far for the page's windows
    path = [(r * a, b.fl(H * t)) for a, t in ((1.12, 0.1), (0.96, 0.4))] + [(r * 0.94, low), (r * 0.95, z)]
    ray = lambda a: Vector((math.cos(a), math.sin(a), 0))
    for k in range(8):
        a = 2 * PI * (k + 0.5) / 8
        D, T = ray(a), Vector((-math.sin(a), math.cos(a), 0))
        p = [D * (x + e) + Z * v for (x, v), e in zip(path, (1, 1.4, 1.7, 1.9))]
        w = [T * e for e in (0.8, 0.9, 1.05, 1.15)]
        b.strip(rib, [q - e for q, e in zip(p, w)], [q + e for q, e in zip(p, w)], D)
        for s in (-1, 1):
            b.strip(rib, [q + e * s for q, e in zip(p, w)], [q + e * s - D * 2.6 for q, e in zip(p, w)], T * s)
            arc = []                                                     # the rib parts: up the flare and over to the next one's half
            for t, turn, e in ((0, 0, 1.9), (0.5, 0.42, 1.7), (1, 1, 1.0)):
                x = lerp(prof[0][0], prof[1][0], t * 2) if t <= 0.5 else lerp(prof[1][0], prof[2][0], t * 2 - 1)
                arc.append((ray(a + s * turn * PI / 8), x + e, lerp(z, lip, t)))
            hi, lo = [d * x + Z * (v + 1.0) for d, x, v in arc], [d * x + Z * (v - 1.5) for d, x, v in arc]
            hi[0], lo[0] = p[-1] - w[-1] * s, p[-1] + w[-1] * s
            b.strip(rib, hi, lo, D)
            if D.x > -0.5: b.strip(rib, lo, [q - d * 2.2 for q, (d, _, _) in zip(lo, arc)], T * s - Z)
            c, m = ray(a + s * PI / 8), ray(a + s * PI / 8 * 0.45)       # a pointed light between the ribs
            q = [m * (prof[0][0] * 0.985 + 0.25) + Z * (z + 0.6), c * (prof[0][0] + 0.25) + Z * (z + 0.6), c * (prof[1][0] + 0.3) + Z * (lerp(z, lip, 0.5) + 0.2)]
            if c.x > -0.1: b.poly(b.glass(), q, c)
    for i in range(leaves):
        t = lerp(first, 0.62, i / (leaves - 3)) if i < leaves - 2 else 0
        v = b.fl(H * t) if t else gardens[i - leaves + 3] + 0.2
        L = lerp(1.75, 1.2, t or 0.9) * r
        leaf_deck(b, i * 2.39996 - 0.17, r * 0.86, L, L * 0.72, v, tree=i % 2 == 0 or not t)
    for v in gardens[1:]:                                                # the two breaks: a ledge full of green, spilling over
        b.deck(rib, ngon(r * 0.95, 16), v, 1.3, 1.1, hedge=2.0, spill=2.6, step=11)
        for k in (-1, 1): b.small_tree(ray(k * 0.62) * r * 0.93 + Z * v, 4.6)
    z = H
    b.deck(rib, ngon(r * 1.62, 16), z, 1.2, 1.4, spill=2.4, step=8)
    for k in range(5): b.small_tree(ray(2 * PI * k / 5 + 0.3) * r * 1.15 + Z * z, 5.5)
    b.lathe("Turf", (0, 0, z), [(r * 0.95, 0), (r * 0.5, 2.6), (0, 3.4)], 8)
    calyx(b, r * 0.62, z + 2.2, rib)
    return z + 2.2 + 8.2


def braid(b, H, r, walls, disc="White", turns=0.48, pods=5):
    """Three stems wound round each other, tied by round gardens where they pass."""
    n, rs, k = 16, r * 0.44, 8
    b.drum("Stone", ngon(r * 2.0, 12), 0, b.fl(7), top="Turf")
    b.hedge(ngon(r * 2.0, 12), b.fl(7), 2.0, 2.4, step=9)
    R = lambda t: r * (0.92 - 0.34 * t + 0.03 * math.cos(2 * PI * t * pods))
    for s in range(3):
        rings = []
        for i in range(n + 1):
            t = i / n
            a = 2 * PI * (s / 3 + turns * t)
            q = rs * lerp(1.15, 0.78, t)
            rings.append([Vector((math.cos(a) * R(t) + c[0], math.sin(a) * R(t) + c[1], b.fl(7) + (H - b.fl(7)) * t)) for c in ngon(q, k, PI / 8)])
        for i in range(n):
            c = (sum(rings[i], Vector()) + sum(rings[i + 1], Vector())) / (2 * k)
            m = walls[s % len(walls)]
            for j in range(k):
                f = [rings[i][j], rings[i][(j + 1) % k], rings[i + 1][(j + 1) % k], rings[i + 1][j]]
                e = sum(f, Vector()) / 4 - c; e.z = 0
                b.poly(m, f, e)
    for p in range(pods):
        t = (p + 1) / pods
        z = b.fl(b.fl(7) + (H - b.fl(7)) * t)
        q = r * lerp(1.62, 1.3, t)
        c = ngon(q, 14)
        b.lathe(disc, (0, 0, z), [(q * 0.3, -5.0), (q * 0.82, -2.6)], 14)
        b.lathe("Clerestory", (0, 0, z), [(q * 0.82, -2.6), (q * 0.86, -0.9)], 14)
        b.lathe(disc, (0, 0, z), [(q * 0.86, -0.9), (q * 1.04, -0.9), (q * 1.06, 0)], 14)
        b.poly("Turf", [(*v, z) for v in bk.inset(c, -q * 0.05)], Z)
        b.hedge(bk.inset(c, 0.3), z, 1.8, 2.2, step=9, spill=2.0)
        for j in range(3 if p > pods - 3 else 1):
            a = 2 * PI * (j / 3 + turns * t + 1 / 6)
            b.small_tree((math.cos(a) * q * 0.74, math.sin(a) * q * 0.74, z), 6.2)
    calyx(b, r * 0.72, z, disc, 8.0)
    return z + 9.2


def tiers(b, H, r, walls, roof="Jade", edge="JadeLt", n=7, slab="White"):
    """An eight-sided garden pagoda: storeys under swept eaves, a planted walk on every roof edge."""
    b.drum("Stone", ngon(r * 1.35, 8, PI / 8), 0, b.fl(7), top="Paver")
    b.hedge(ngon(r * 1.35, 8, PI / 8), b.fl(7), 2, 2.4, step=9)
    z = b.fl(7)
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        s, s2 = r * lerp(1.0, 0.62, t0 ** 1.2), r * lerp(1.0, 0.62, t1 ** 1.2)
        z1 = b.fl(lerp(7, H, 1 - (1 - t1) ** 0.92))
        p = ngon(s / math.cos(PI / 8), 8, PI / 8)
        b.drum(walls[i % len(walls)], p, z, z1 - 2.4)
        b.prism("Clerestory", bk.inset(p, 0.6), z1 - 2.4, z1, bottom=False, top=False)
        for q in p: b.post(slab, (q[0] * 0.97, q[1] * 0.97, z1 - 2.6), 1.0, 2.8)
        top = ngon(s2 / math.cos(PI / 8) + 0.6, 8, PI / 8)
        out = ngon(s / math.cos(PI / 8) + 5.2, 8, PI / 8)
        b.eave(roof, out, top, z1, 4.4, 1.7, "Timber", edge)
        if i < n - 1:
            b.hedge(ngon(s2 / math.cos(PI / 8) + 2.0, 8, PI / 8), z1 + 3.4, 1.7, 1.9, step=8, spill=0.6)
        z = z1 + (0 if i < n - 1 else 4.4)
    b.poly(slab, [(*q, z) for q in top], Z)
    b.hedge(top, z, 1.5, 1.6, step=6)
    calyx(b, r * 0.5, z, slab)
    return z + 8.2


def spire(b, H, r, walls, dome="Turq", trim="White", rib="Brass"):
    """A stepped city tower with gardens on its shoulders and a lit lantern room under a ribbed dome."""
    steps = ((1.0, 0.34), (0.82, 0.58), (0.64, 0.76), (0.48, 0.86))
    z = 0.0
    for i, (k, t) in enumerate(steps):
        s, z1 = r * k, b.fl(H * t)
        poly = chamfered(s, s * 0.22)
        b.drum(walls[i % len(walls)], poly, z, z1 - 0.8, band=2.2)
        b.deck(trim, poly, z1, 1.7, 1.5, spill=1.8, step=6)
        for f in b.faces(chamfered(s, s * 0.22), 0)[::2]:                # tall piers on the main sides
            for u in (0.16, 0.5, 0.84): f.box(trim, f.w * u - 0.8, f.w * u + 0.8, z, z1 - 3.2, 0, 1.3, skip="b")
        for a in range(4):
            d = Vector((math.cos(PI / 4 + a * PI / 2), math.sin(PI / 4 + a * PI / 2), 0)) * s * 1.12
            b.small_tree(d + Z * z1, 6.5)
        z = z1
    s = r * 0.36
    z1 = b.fl(H * 0.93)
    b.lathe("Lantern", (0, 0, z), [(s * 0.62, 0), (s * 0.7, (z1 - z) * 0.5), (s * 0.62, z1 - z)], 8)
    for q in ngon(s, 8, PI / 8): b.post(trim, (*q, z), 1.5, z1 - z)
    b.lathe(trim, (0, 0, z1), [(s * 0.9, -0.8), (s * 1.18, -0.3), (s * 1.18, 0.7), (s * 1.02, 0.9)], 12)
    b.dome(dome, (0, 0, z1 + 0.9), s * 1.04, H * 0.075, 12, rib, tip=H * 0.055)
    return H


def bridges(b, H, w, d, walls, trim="White", roof="Copper"):
    """Two towers a street apart, holding garden bridges between them, under one long solar wing."""
    X = w / 2 - 15
    tops = (b.fl(H), b.fl(H * 0.86))
    for s, h in zip((-1, 1), tops):
        z = 0.0
        for i, t in enumerate((0.36, 0.7, 1.0)):
            z1, k = b.fl(h * t), 14 - 1.6 * i
            poly = [(x + s * X, y) for x, y in chamfered(k, 3.5, 0, d / 2 - 0.6 * i)]
            b.drum(walls[i % len(walls)], poly, z, z1 - 0.8, band=2.2)
            b.deck(trim, poly, z1, 1.8, 1.5, spill=2.0, step=9)
            f = b.faces(poly)[-2]                                        # the side the camera sees
            for u in (0.02, 0.5, 0.98): f.box(trim, f.w * u - 0.7, f.w * u + 0.7, z, z1 - 3.2, 0, 1.3, skip="b")
            for j in range(2): b.ledge(b.faces(poly)[-2], f.w * (0.08 if j % 2 else 0.56), f.w * (0.44 if j % 2 else 0.92), lerp(z, z1, (j + 1) / 4.2), 2.4, trim, 1.4, 1.8, False)
            z = z1
    for j, t in enumerate((0.3, 0.52, 0.74)):                            # bridges: an arch below, a garden on top
        z, x = b.fl(H * t), X - 12.4 + 1.4 * j
        n = 8
        arc = [(lerp(-x, x, i / n), z - 2 - 9 * (2 * i / n - 1) ** 2) for i in range(n + 1)]
        for sg in (-1, 1):
            y = sg * 4.6
            for (x0, z0), (x1, z1) in zip(arc, arc[1:]): b.poly(trim, [(x0, y, z0), (x1, y, z1), (x1, y, z), (x0, y, z)], (0, sg, 0))
        for (x0, z0), (x1, z1) in zip(arc, arc[1:]): b.poly(roof, [(x0, -4.6, z0), (x1, -4.6, z1), (x1, 4.6, z1), (x0, 4.6, z0)], -Z)
        b.poly("Turf", [(-x, -4.6, z), (x, -4.6, z), (x, 4.6, z), (-x, 4.6, z)], Z)
        b.hedge([(-x, -4.6), (x, -4.6)], z, 1.8, 1.6, step=6, closed=False, spill=2.4)
        for i in range(3): b.small_tree((lerp(-x, x, (i + 0.5) / 3), 0.5, z), 6.5, ("BlossomP", "LeafB", "BlossomW")[(i + j) % 3])
    z = tops[0]
    for x in (-9, 9): b.beam(trim, (-X + x, 0, z), (-X + x, 0, z + 7), 1.0)
    b.solar_wing((-X - 15, -9, z + 4), (-X + 15, -9, z + 4), (-X + 15, 8, z + 11), (-X - 15, 8, z + 11), 6, 3)
    b.lathe("Lantern", (X, 0, tops[1]), [(4.2, 0), (4.4, 4)], 8)
    b.dome(roof, (X, 0, tops[1] + 4), 6, 6.5, 10, trim, 4)
    return H


# ================================================================ park blocks: front -y (the avenue), +x looks at the camera
DP = 16.6                                # m: the houses' depth. The hero camera sees their +x end, one behind the other


def shell(b, W, z0, z1, m, ends, fronts, rows, back=None, d=DP, spandrel=None, sill="White", skip=(), x1=None, trim=None):
    """Four walls, the end and the front with windows. ends, fronts: [(u, width)] as fractions of the wall. Returns the faces."""
    x1 = W / 2 if x1 is None else x1
    f = b.faces(b.rect(-W / 2, x1, -d / 2, d / 2))
    rows = [(v, h) for v, h in rows if v + h < z1]
    for face, cols, sk in ((f[1], ends, skip), (f[0], fronts, ())):
        b.grid(face, m, [(u * face.w, w) for u, w in cols], rows, v0=z0, v1=z1, spandrel=spandrel, sill=sill, skip=sk)
    for face in f[2:]: face.rect(back or m, 0, face.w, z0, z1)
    if trim:
        for face in f[:2]:
            for a, c in ((0, 0.9), (face.w - 0.9, face.w)): face.box(trim, a, c, z0, z1, 0, 0.35, skip="tb")
    return f


def cornice(b, m, W, z, out=0.9, h=1.0, d=DP, x1=None):
    b.sweep(m, b.rect(-W / 2, W / 2 if x1 is None else x1, -d / 2, d / 2), [(0, z - h), (out * 0.4, z - h * 0.75), (out, z - h * 0.3), (out, z), (0, z)])


def rows_of(z0, z1, first=1.0, h=1.9, step=3.3):
    n = max(1, int((z1 - z0 - first - h) / step) + 1)
    return [(z0 + first + i * step, h) for i in range(n)]


def arcade(b, W, m, z1, n_end=3, n_front=2, head="round", glass="Room", w=3.3, frame="White", top=0.8, hh=None):
    """The tall lit ground floor: arches on the end and the front."""
    f = b.faces(b.rect(-W / 2, W / 2, -DP / 2, DP / 2))
    for face, n in ((f[1], n_end), (f[0], n_front)):
        ops = [Opening(face.w * (i + 0.5) / n, w, 0.4, z1 - top, head=head, hh=hh, glass=glass) for i in range(n)]
        b.arches(face, m, ops, 0, z1, frame=frame, deep=0.8, ring=0.35)
    for face in f[2:]: face.rect(m, 0, face.w, 0, z1)
    return f


def sprout(b, p, R=4.4):
    """A small power flower for a roof, half the petals of the big ones."""
    k = len(b.cur["v"])
    rot = Z.rotation_difference(lerp(Z, Vector((0.75, -0.3, 0.6)), 0.9).normalized()).to_matrix().to_4x4()     # in the block's own axes: to the camera
    b.lathe("Lantern", (0, 0, R * 0.1), [(R * 0.2, 0), (R * 0.16, R * 0.16), (0, R * 0.22)], 6)
    for i in range(6): petal(b, 2 * PI * (i + 0.5) / 6, R * 0.85, R * 0.78, 0.6, 0.05, R * 0.14, 0, 3, 0.2, False, thick=0.2)
    place(b, k, Matrix.Translation(Vector(p) + Z * R * 1.6) @ rot)
    b.beam("Stem", p, Vector(p) + Z * R * 1.6, 0.7)
    b.lathe("White", Vector(p) + Z * R * 0.42, [(1.3, 0), (0.7, 1.0), (0, 1.1)], 6)


def glasshouse(b, W, H):
    """A market hall with a palm house on its roof, its great round end glazed like a fan."""
    b.drum("StoneDk", b.rect(-W / 2 - 0.3, W / 2 + 0.3, -DP / 2 - 0.3, DP / 2 + 0.3), 0, 0.4)
    arcade(b, W, "MintLt", 6.0, 3, 2)
    cornice(b, "White", W, 6.5, 0.9, 0.9)
    f = shell(b, W, 6.5, 13.2, "MintLt", [(u, 1.5) for u in (0.1, 0.23, 0.36, 0.64, 0.77, 0.9)], [(u, 1.4) for u in (0.18, 0.5, 0.82)], [(7.4, 2.0), (10.6, 1.8)], trim="White",
              skip={(2, 0), (3, 0)})
    b.ledge(f[1], DP * 0.38, DP * 0.62, 10.3, 1.7, "White", 1.0, 1.6)
    b.ledge(f[1], DP * 0.05, DP * 0.3, 10.2, 1.2, "White", 0.8, 1.2)
    b.ledge(f[1], DP * 0.7, DP * 0.95, 10.2, 1.2, "White", 0.8, 1.2)
    b.arches(f[1].sub(0.02), "MintLt", [], 0, 0)
    cornice(b, "White", W, 14.2, 1.2, 1.2)
    r, c = DP / 2 - 1.3, 14.2
    x = W / 2 - 0.8
    n = 10
    arc = [(-r * math.cos(PI * i / n), c + (H - c) * 0.98 * math.sin(PI * i / n)) for i in range(n + 1)]
    for i in range(n):                                                   # the fan: panes between ribs, a lit half round in the middle
        (y0, z0), (y1, z1) = arc[i], arc[i + 1]
        for t0, t1, m in ((0, 0.42, "Room"), (0.47, 0.95, ("TurqLt", "Clerestory", "TurqDk", "Clerestory", "TurqLt")[min(i, n - 1 - i)])):
            q = [Vector((x, y * t, c + (z - c) * t)) for y, z, t in ((y0, z0, t0), (y1, z1, t0), (y1, z1, t1), (y0, z0, t1))]
            if t0 == 0: q = q[1:]
            b.poly(m, q, (1, 0, 0))
    for t, w in ((0.445, 0.7), (1.0, 1.1)):
        for (y0, z0), (y1, z1) in zip(arc, arc[1:]): b.beam("White", (x + 0.1, y0 * t, c + (z0 - c) * t), (x + 0.1, y1 * t, c + (z1 - c) * t), w, 1.0, (1, 0, 0))
    for i in range(1, n): b.beam("White", (x + 0.1, arc[i][0] * 0.45, c + (arc[i][1] - c) * 0.45), (x + 0.1, arc[i][0], arc[i][1]), 0.4)
    b.vault(-W / 2 + 0.8, x - 0.5, -r, r, c, (H - c) * 0.98, "x", 8, 4)
    for y in (-r - 0.4, r + 0.4): b.hedge([(-W / 2, y), (W / 2, y)] if y < 0 else [(W / 2, y), (-W / 2, y)], c, 1.3, 1.0, step=2.5, closed=False)
    b.lathe("Brass", (0, 0, H), [(0.8, -0.3), (0.8, 0.5), (0.3, 0.8), (0, 2.2)], 6)


def farm_flats(b, W, H):
    """Tall flats that grow their own supper: balcony beds up the middle of the end wall, a stepped white gable, a sprout on the roof."""
    top = 29.6
    b.drum("StoneDk", b.rect(-W / 2 - 0.3, W / 2 + 0.3, -DP / 2 - 0.3, DP / 2 + 0.3), 0, 0.4)
    arcade(b, W, "RoseLt", 5.4, 3, 2, "seg", hh=0.7, w=3.6)
    cornice(b, "White", W, 5.9)
    rows = [(6.9 + 3.35 * i, 2.0) for i in range(7)]
    f = shell(b, W, 5.9, top, "Rose", [(0.1, 1.5), (0.24, 1.5), (0.5, 4.6), (0.76, 1.5), (0.9, 1.5)], [(0.2, 1.5), (0.5, 1.5), (0.8, 1.5)], rows, trim="White", spandrel="RoseLt")
    e = f[1]
    for i, (v, h) in enumerate(rows):
        b.ledge(e, e.w * 0.5 - (3.3 if i % 2 else 2.6), e.w * 0.5 + (2.6 if i % 2 else 3.3), v - 0.1, 2.0, "White", 1.05, 1.5)
        if i % 3 == 1:
            for u in (0.17, 0.83): b.ledge(e, e.w * u - 2.0, e.w * u + 2.0, v - 0.1, 1.2, "White", 0.8, 1.0)
        if i % 2: b.ledge(f[0], W * 0.62, W * 0.95, v - 0.1, 1.4, "White", 0.8, 1.2)
    cornice(b, "White", W, top + 0.5, 1.2, 1.4)
    x = W / 2                                                            # the stepped gable
    st = [(1.0, top + 0.5), (0.78, top + 2.6), (0.54, top + 4.6), (0.3, top + 6.4)]
    for (k, z0), (_, z1) in zip(st, st[1:] + [(0, top + 6.4)]):
        if z1 <= z0: break
        b.box("Rose", x - 1.2, x, -DP / 2 * k, DP / 2 * k, z0, z1, bottom=False)
        b.box("White", x - 1.5, x + 0.35, -DP / 2 * k - 0.3, DP / 2 * k + 0.3, z1 - 0.45, z1)
    g = b.faces(b.rect(-W / 2, x + 0.8, -DP / 2, DP / 2))[1]
    g.poly("White", [(g.w / 2 + 1.6 * math.cos(2 * PI * i / 12), top + 3.1 + 1.6 * math.sin(2 * PI * i / 12)) for i in range(12)])
    g.sub(0.35).poly("Lantern", [(g.w / 2 + 1.15 * math.cos(2 * PI * i / 12), top + 3.1 + 1.15 * math.sin(2 * PI * i / 12)) for i in range(12)])
    b.gable("TerraLt", "Terra", -W / 2, x - 1.2, -DP / 2, DP / 2, top + 0.5, 4.6, "x", 0.5, "Rose", "White", step=2.6)
    sprout(b, (x - 3.5, 0, top + 4.6), 4.6)


def mansard(b, W, H):
    """A lilac terrace house under a copper mansard, a round corner bay running up into a little dome."""
    top = 13.4
    b.drum("StoneDk", b.rect(-W / 2 - 0.3, W / 2 + 0.3, -DP / 2 - 0.3, DP / 2 + 0.3), 0, 0.4)
    arcade(b, W, "LilacLt", 4.8, 3, 2, "seg", hh=0.6, w=3.4)
    cornice(b, "White", W, 5.2, 0.7, 0.7)
    f = shell(b, W, 5.2, top, "Lilac", [(u, 1.5) for u in (0.28, 0.46, 0.64, 0.84)], [(u, 1.4) for u in (0.2, 0.5)], rows_of(5.2, top, 1.0, 2.0, 3.6), trim="White")
    for v in (6.1, 9.7): b.ledge(f[1], DP * 0.36, DP * 0.74, v, 1.5, "White", 0.9, 1.2)
    b.band(f[:2], top, top + 1.3, "White", 6)
    for q in f[2:]: q.rect("Lilac", 0, q.w, top, top + 1.3)
    cornice(b, "White", W, top + 2.2, 1.1, 1.0)
    z, r = top + 2.2, H - top - 2.4
    lo, hi = b.rect(-W / 2, W / 2, -DP / 2, DP / 2), b.rect(-W / 2 + 2, W / 2 - 2, -DP / 2 + 2, DP / 2 - 2)
    for i in range(4):
        j = (i + 1) % 4
        a, c, d, e = Vector((*lo[i], z)), Vector((*lo[j], z)), Vector((*hi[j], z + r)), Vector((*hi[i], z + r))
        b.poly("Copper", [a, c, d, e], (c - a).cross(Z))
    b.sweep("White", hi, [(-0.1, z + r - 0.2), (0.35, z + r), (0.35, z + r + 0.5), (-0.4, z + r + 0.5)])
    b.poly("Turf", [(*p, z + r + 0.4) for p in hi], Z)
    b.hedge(hi, z + r + 0.4, 1.2, 1.4, step=3)
    for u in (0.32, 0.55, 0.78):                                         # dormers
        y = lerp(-DP / 2, DP / 2, u)
        b.box("White", W / 2 - 2.4, W / 2 + 0.05, y - 1.2, y + 1.2, z + 0.3, z + 2.9, bottom=False)
        b.poly(b.glass(), [(W / 2 + 0.25, y - 0.75, z + 0.7), (W / 2 + 0.25, y + 0.75, z + 0.7), (W / 2 + 0.25, y + 0.75, z + 2.5), (W / 2 + 0.25, y - 0.75, z + 2.5)], (1, 0, 0))
        b.lathe("Copper", (W / 2 - 1.2, y, z + 2.9), [(1.6, 0), (1.1, 0.8), (0, 1.1)], 6)
    c = (W / 2 - 2.1, -DP / 2 + 2.1)                                     # the corner bay
    for v0, v1, m in ((0, 5.0, "LilacLt"), (5.0, 9.2, "LilacLt"), (9.2, H - 2.6, "LilacLt")):
        for i in range(10):
            a0, a1 = 2 * PI * i / 10, 2 * PI * (i + 1) / 10
            p, q = Vector((c[0] + 2.7 * math.cos(a0), c[1] + 2.7 * math.sin(a0), 0)), Vector((c[0] + 2.7 * math.cos(a1), c[1] + 2.7 * math.sin(a1), 0))
            fc = bk.Face(b, p, q - p, (q - p).length)
            if i % 2 == 0: b.grid(fc, m, [(fc.w / 2, 1.05)], [(v0 + 1.1, v1 - v0 - 2.0)], v0=v0, v1=v1, deep=0.3)
            else: fc.rect(m, 0, fc.w, v0, v1)
        b.lathe("White", (*c, v1), [(2.7, -0.6), (3.15, -0.3), (3.15, 0.1), (2.7, 0.2)], 10)
    b.dome("Copper", (*c, H - 2.6), 3.1, 3.4, 10, "White", 2.6)


def wind_house(b, W, H):
    """A sand courtyard house: pointed arches, a turquoise dome between wind towers, shade screens and palms."""
    top = 21.0
    b.drum("StoneDk", b.rect(-W / 2 - 0.3, W / 2 + 0.3, -DP / 2 - 0.3, DP / 2 + 0.3), 0, 0.4)
    arcade(b, W, "SandLt", 7.2, 3, 3, "point", hh=2.4, w=3.4, top=0.9)
    cornice(b, "Turq", W, 7.7, 0.6, 0.6)
    f = b.faces(b.rect(-W / 2, W / 2, -DP / 2, DP / 2))
    ops = [Opening(DP * u, 1.5, v, v + 2.7, head="point", hh=1.0) for u in (0.12, 0.27, 0.73, 0.88) for v in (8.9, 13.0)]
    ops.append(Opening(DP * 0.5, 4.4, 8.8, 16.6, head="point", hh=3.2, glass="Room"))
    b.arches(f[1], "Sand", ops, 7.7, top - 2.6, frame="TimberLt", ring=0.0)
    e = f[1]
    out = bk.inset(ops[-1].outline(), -0.55)
    for a, c, p, q in zip(out[1:], out[2:], ops[-1].outline()[1:], ops[-1].outline()[2:]): e.poly("Turq", [a, c, q, p], 0.35)
    b.ledge(e, DP * 0.5 - 2.6, DP * 0.5 + 2.6, 12.2, 1.6, "SandLt", 1.0, 1.4)
    b.grid(f[0], "Sand", [(W * u, 1.4) for u in (0.15, 0.38, 0.62, 0.85)], [(8.9, 2.4), (13.0, 2.4)], v0=7.7, v1=top - 2.6)
    for q in f[2:]: q.rect("Sand", 0, q.w, 7.7, top)
    b.band(f[:2], top - 2.6, top - 1.2, "SandLt", 7)
    for q in f[:2]: q.rect("Sand", 0, q.w, top - 1.2, top)
    cornice(b, "White", W, top + 0.6, 1.0, 1.0)
    b.poly("Paver", [(-W / 2, -DP / 2, top + 0.5), (W / 2, -DP / 2, top + 0.5), (W / 2, DP / 2, top + 0.5), (-W / 2, DP / 2, top + 0.5)], Z)
    b.hedge(b.rect(-W / 2, W / 2, -DP / 2, DP / 2), top + 0.6, 1.2, 1.2, step=2.6, spill=0.3)
    b.drum("SandLt", ngon(4.6, 10), top + 0.5, top + 3.0, band=1.2, trim="White")
    b.dome("Turq", (0, 0, top + 3.0), 4.7, 5.4, 10, "TurqLt", 2.6, prof=[(1, 0), (1.04, 0.18), (0.86, 0.52), (0.5, 0.8), (0.16, 0.95), (0, 1.0)])
    for x, y, h in ((W / 2 - 1.9, DP / 2 - 1.9, H - 0.6), (W / 2 - 1.9, -DP / 2 + 1.9, H - 4.4), (-W / 2 + 2, DP / 2 - 2, H - 3)):    # wind towers
        b.box("Sand", x - 1.6, x + 1.6, y - 1.6, y + 1.6, top, h - 3.6, bottom=False)
        for u, v in ((-1.45, -1.45), (1.45, -1.45), (1.45, 1.45), (-1.45, 1.45), (0, 1.5), (0, -1.5), (1.5, 0), (-1.5, 0)): b.box("SandLt", x + u - 0.3, x + u + 0.3, y + v - 0.3, y + v + 0.3, h - 3.6, h - 0.8, bottom=False)
        b.box("Timber", x - 0.8, x + 0.8, y - 0.8, y + 0.8, h - 3.6, h - 0.8, bottom=False)
        b.box("White", x - 2.1, x + 2.1, y - 2.1, y + 2.1, h - 0.8, h, bev=0.35)
    b.tree((W / 2 - 1.8, 0.8, top + 0.6), 1.5, "palm")


def cascade(b, W, H):
    """Homes stepping down towards the plaza, a garden on every step and a stream falling from one to the next."""
    n, z, x1 = 5, 0.0, W / 2
    levels = [6.2, 12.0, 17.8, 23.6, 28.4]
    walls = ("TurqLt", "MintLt", "White", "MintLt", "White")
    for i, z1 in enumerate(levels):
        x1 = W / 2 - 2.35 * i
        if i == 0: f = shell(b, W, 0, z1, "Stone", [(u, 2.6) for u in (0.12, 0.31, 0.69, 0.88)], [(u, 2.4) for u in (0.2, 0.5, 0.8)], [(0.8, 4.0)], x1=x1)
        else: f = shell(b, W, z, z1, walls[i], [(u, 1.7) for u in (0.08, 0.2, 0.32, 0.68, 0.8, 0.92)], [(0.2, 1.5), (0.45, 1.5), (0.7, 1.5)], [(z + 1.5, 2.6)], x1=x1, trim="White")
        b.sweep("White", b.rect(-W / 2, x1, -DP / 2, DP / 2), [(0, z1 - 0.9), (0.9, z1 - 0.6), (0.9, z1 + 0.3), (-0.5, z1 + 0.3)])
        b.poly("Turf", [(*p, z1) for p in b.rect(-W / 2, x1, -DP / 2, DP / 2)], Z)
        y0, y1 = -DP / 2, DP / 2
        for a, c in ((y0, -2.5), (2.5, y1)): b.hedge([(x1 + 0.35, a), (x1 + 0.35, c)], z1 + 0.2, 1.7, 1.9, step=1.6, closed=False, spill=0, dots=0.2)
        for y in (-7.4, -6.3, -4.4, -3.4, 3.3, 5.0, 6.0, 7.6):            # strands of unequal length
            if b.rnd.random() < 0.8: b.trail(b.rnd.choice(("LeafA", "LeafB")), Vector((x1 + 1.0, y, z1 + 0.45)), Vector((0, 1, 0)), Vector((1, 0, 0)), b.rnd.uniform(0.4, 0.65), b.rnd.uniform(1.0, 3.2))
        b.hedge([(-W / 2, y0 - 0.4), (x1 + 0.5, y0 - 0.4)], z1 + 0.2, 1.4, 1.4, step=2.4, closed=False, spill=1.6)
        for y in (-2.35, 2.35): b.box("StoneLt", x1 - 0.4, x1 + 1.1, y - 0.3, y + 0.3, z, z1 + 0.7, bottom=False)       # the stream between two walls
        ys, ds = (-2.1, -1.2, 0.1, 0.9, 1.35, 2.1), (0.7, 1.15, 0.75, 1.2, 1.2, 0.75)      # one folded sheet of water, a lit thread in it
        for m, y0_, y1_, d0, d1 in zip(("TurqLt", "White", "TurqLt", "Clerestory", "White"), ys, ys[1:], ds, ds[1:]):
            b.poly(m, [(x1 + d0, y0_, z + 0.3), (x1 + d1, y1_, z + 0.3), (x1 + d1 - 0.15, y1_, z1 + 0.2), (x1 + d0 - 0.15, y0_, z1 + 0.2)], (1, 0, 0))
        b.box("White", x1 + 0.2, x1 + 1.65, -2.1, 2.1, z1 + 0.05, z1 + 0.4)         # the lip it falls from, and its foam
        b.poly("Turq", [(x1 + 0.6, -1.5, z1 + 0.32), (x1 + 0.6, 1.5, z1 + 0.32), (x1 - 2.4, 1.5, z1 + 0.32), (x1 - 2.4, -1.5, z1 + 0.32)], Z)
        if i in (1, 3): b.small_tree((x1 - 0.6, 5.8 if i == 1 else -5.6, z1), 5.0, "BlossomP" if i == 1 else "BlossomW")
        z = z1
    xm = (x1 - W / 2) / 2                                                # an orchard on top
    for x, y, m in ((xm - 1, -6, "LeafB"), (xm, 5.6, "BlossomP")): b.small_tree((x, y, z), 5.0, m)


def pagoda_flats(b, W, H):
    """Tall timber flats under three swept roofs, a planted gallery on every one, lanterns at the corners."""
    b.drum("StoneDk", b.rect(-W / 2 - 0.3, W / 2 + 0.3, -DP / 2 - 0.3, DP / 2 + 0.3), 0, 0.4)
    z, rect = 0.0, b.rect
    zs = (0.0, 9.0, 19.2, 32.6)
    for i in range(3):
        k = 0.7 * i
        w, d = W - 2 * k, DP - 2 * k
        z0, z1 = zs[i] + (0 if i == 0 else 1.5), zs[i + 1]
        cols = [(0.09, 1.5), (0.23, 1.5), (0.5, 3.6), (0.77, 1.5), (0.91, 1.5)]
        rows = [(z0 + 1.0, 4.6)] if i == 0 else [(z0 + 1.2 + 3.7 * j, 2.3) for j in range(2 if i < 2 else 3)]
        f = b.faces(rect(-w / 2, w / 2, -d / 2, d / 2))
        b.grid(f[1], "White" if i else "StoneLt", [(u * d, x) for u, x in cols], rows, v0=z0, v1=z1 - 1.8, glass="Room" if i == 0 else None, sill="Timber", spandrel="Lacquer")
        b.grid(f[0], "White" if i else "StoneLt", [(u * w, 1.8) for u in (0.17, 0.5, 0.83)], rows, v0=z0, v1=z1 - 1.8, glass="Room" if i == 0 else None, spandrel="Lacquer")
        for q in f[2:]: q.rect("White", 0, q.w, z0, z1 - 1.8)
        b.band(f[:2], z1 - 1.8, z1 - 0.3, "Lacquer", 6)
        for face in f[:2]:                                               # the lacquered frame
            for u in (0.02, 0.16, 0.33, 0.67, 0.84, 0.98): face.box("Lacquer", face.w * u - 0.3, face.w * u + 0.3, z0, z1 - 1.8, 0, 0.4, skip="tb")
            face.box("Lacquer", 0, face.w, z1 - 2.1, z1 - 1.6, 0, 0.5)
            if i: face.box("Lacquer", 0, face.w, z0 + 4.0, z0 + 4.4, 0, 0.4)
        if i: b.ledge(f[1], d * 0.36, d * 0.64, z0 + 4.9, 1.8, "Timber", 1.0, 1.6)
        o = 2.6 if i < 2 else 3.0
        ink = (0.7 if i < 2 else 0)
        if i < 2:
            b.eave("Terra", rect(-w / 2 - o, w / 2 + o, -d / 2 - o, d / 2 + o), rect(-w / 2 + ink, w / 2 - ink, -d / 2 + ink, d / 2 - ink), z1 - 0.5, 2.0, 1.2, "Timber", "TerraLt")
            b.hedge(rect(-w / 2 - 0.5, w / 2 + 0.5, -d / 2 - 0.5, d / 2 + 0.5), z1 + 1.2, 1.1, 1.2, step=2.8, spill=0)
            for x, y in ((1, -1), (1, 1)): b.lathe("Lantern", (x * (w / 2 + o - 0.3), y * (d / 2 + o - 0.3), z1 - 1.6), [(0.25, 0), (0.62, 0.4), (0.62, 1.0), (0.25, 1.4)], 6), b.post("TimberDk", (x * (w / 2 + o - 0.3), y * (d / 2 + o - 0.3), z1 - 0.3), 0.16, 1.3)
        else:
            b.eave("Terra", rect(-w / 2 - o, w / 2 + o, -d / 2 - o, d / 2 + o), rect(-2.6, 2.6, -3.6, 3.6), z1 - 0.4, 5.4, 1.6, "Timber", "TerraLt")
            f = b.faces(rect(-2.4, 2.4, -3.4, 3.4))
            for q in f: q.rect("Clerestory", 0, q.w, z1 + 4.8, z1 + 6.6)
            for x, y in ((-2.4, -3.4), (2.4, -3.4), (2.4, 3.4), (-2.4, 3.4), (2.4, 0), (2.4, -1.7), (2.4, 1.7)): b.post("Lacquer", (x, y, z1 + 4.8), 0.5, 1.8)
            for x, y in ((1, -1), (1, 1), (-1, -1), (-1, 1)): b.beam("TerraLt", (x * (w / 2 + o - 0.2), y * (d / 2 + o - 0.2), z1 + 1.2), (x * 2.6, y * 3.6, z1 + 5.2), 0.55)
            for y in (-2.7, 2.7): b.lathe("Brass", (0, y, z1 + 9.3), [(0.5, 0), (0.55, 0.7), (0, 1.7)], 5)
            b.eave("Terra", rect(-4.2, 4.2, -5.2, 5.2), rect(-0.2, 0.2, -2.6, 2.6), z1 + 6.4, 2.6, 0.9, "Timber", "TerraLt")
            b.beam("TerraLt", (0, -2.9, z1 + 9.2), (0, 2.9, z1 + 9.2), 0.7)


def loft(b, W, H):
    """Brick workshops with tall round windows under a saw of solar roofs, a slide of ivy down one corner."""
    top = 21.4
    b.drum("StoneDk", b.rect(-W / 2 - 0.3, W / 2 + 0.3, -DP / 2 - 0.3, DP / 2 + 0.3), 0, 0.4)
    arcade(b, W, "Brick", 6.4, 3, 2, "seg", hh=0.8, w=4.0, frame="Teal")
    cornice(b, "Cream", W, 6.9, 0.6, 0.7)
    f = b.faces(b.rect(-W / 2, W / 2, -DP / 2, DP / 2))
    for face, us in ((f[1], (0.18, 0.5, 0.82)), (f[0], (0.25, 0.75))):
        b.arches(face, "Brick", [Opening(face.w * u, 3.1, 8.2, 16.4, head="round") for u in us], 6.9, top - 2.8, frame="Teal", ring=0.4)
        for u in (0.02, 0.34, 0.66, 0.98) if face is f[1] else (0.02, 0.5, 0.98): face.box("BrickLt", face.w * u - 0.5, face.w * u + 0.5, 6.9, top - 2.8, 0, 0.45, skip="tb")
    for q in f[2:]: q.rect("Brick", 0, q.w, 6.9, top)
    b.band(f[:2], top - 2.8, top - 1.3, "Cream", 8)
    for q in f[:2]: q.rect("Brick", 0, q.w, top - 1.3, top)
    for u in (0.18, 0.5, 0.82): b.ledge(f[1], DP * u - 2.0, DP * u + 2.0, 12.0, 1.4, "Cream", 0.9, 1.4)
    cornice(b, "Cream", W, top + 0.6, 1.0, 1.0)
    n, y0 = 3, -DP / 2
    for i in range(n):                                                   # saw teeth, their glass to the back, solar to the sun
        a, c = lerp(y0, -y0, i / n), lerp(y0, -y0, (i + 1) / n)
        zt = top + 5.6
        for x, s in ((-W / 2, -1), (W / 2, 1)): b.poly("BrickLt", [(x, a, top + 0.6), (x, c, top + 0.6), (x, c - 0.6, zt)], (s, 0, 0))
        g = b.faces(b.rect(-W / 2, W / 2 + 0.35, a, c))[1]
        g.poly("Void", [(g.w * 0.45, top + 1.6), (g.w * 0.88, top + 1.6), (g.w * 0.84, top + 4.0)])
        b.solar_wing((-W / 2 - 0.4, a, top + 0.8), (W / 2 + 0.7, a, top + 0.8), (W / 2 + 0.7, c - 0.5, zt + 0.3), (-W / 2 - 0.4, c - 0.5, zt + 0.3), 4, 2)
        b.poly("Room", [(-W / 2, c - 0.5, zt), (W / 2, c - 0.5, zt), (W / 2, c, top + 0.6), (-W / 2, c, top + 0.6)], (0, 1, 0))
    b.lathe("Brick", (-W / 2 + 2, 5.5, top), [(1.2, 0), (1.0, H - top - 0.8), (1.3, H - top - 0.6), (1.3, H - top)], 8)
    ivy = [(1.0, 0.72), (0.86, 0.8), (0.7, 0.9), (0.52, 0.86), (0.36, 0.93), (0.18, 0.9), (0.0, 0.985)]    # climbing the back corner: (height, how far across)
    for (t0, a0), (t1, a1) in zip(ivy, ivy[1:]):
        v0, v1 = lerp(7.4, top, t0), lerp(7.4, top, t1)
        m0, m1 = lerp(a0, 1, 0.5) * DP, lerp(a1, 1, 0.5) * DP
        P = f[1].p
        b.poly("LeafA", [P(a0 * DP, v0, 0.5), P(m0, v0, 1.3), P(m1, v1, 1.0), P(a1 * DP, v1, 0.5)], f[1].n)
        b.poly("LeafC", [P(m0, v0, 1.3), P(DP, v0, 0.5), P(DP, v1, 0.5), P(m1, v1, 1.0)], f[1].n)
        b.tuft(b.rnd.choice(("LeafB", "BlossomP", "LeafB")), P(m0, v0, 1.1), b.rnd.uniform(0.7, 1.1))


def teahouse(b, W, H):
    """A round tea house of lacquer and plaster with moon windows under two jade roofs."""
    r = W / 2 - 0.2
    b.drum("StoneDk", b.rect(-W / 2 - 0.2, W / 2 + 0.2, -DP / 2, DP / 2), 0, 0.8, top="Paver")
    b.hedge(b.rect(-W / 2, W / 2, -DP / 2 + 0.4, DP / 2 - 0.4), 0.8, 1.3, 1.2, step=2.4)
    for z0, z1, q, m in ((0.8, 7.0, r, "Lacquer"), (8.6, 13.0, r * 0.72, "White")):
        p = ngon(q, 12, PI / 12)
        for i, face in enumerate(b.faces(p)):
            if i % 2 == 0: b.arches(face, m, [Opening(face.w / 2, face.w * 0.66, (z0 + z1) / 2 - face.w * 0.33, (z0 + z1) / 2 + face.w * 0.33, head="circle", glass="Room")], z0, z1 - 1.0, frame="Brass", deep=0.4)
            else: b.grid(face, m, [(face.w / 2, 1.3)], [(z0 + 1.1, z1 - z0 - 3.0)], v0=z0, v1=z1 - 1.0)
        b.prism("Clerestory", bk.inset(p, 0.4), z1 - 1.0, z1, bottom=False)
        for c in p: b.post("Lacquer", (*c, z0), 0.5, z1 - z0)
        k = 12
        b.eave("Jade", ngon(q + 2.6, k, PI / 12), ngon(q * 0.66 if z0 < 1 else 0.3, k, PI / 12), z1 - 0.4, 2.2 if z0 < 1 else 3.8, 0.7, "Timber", "JadeLt")
    b.hedge(ngon(r * 0.95, 12, PI / 12), 8.2, 1.0, 1.0, step=4)
    b.lathe("Brass", (0, 0, 16.2), [(0.6, 0), (0.75, 0.5), (0.2, 1.0), (0, 1.9)], 6)


# ================================================================ neighbourhood blocks: plain facade walls, big crowns
KINDS = ("terraces", "hip", "vault", "copper", "wing", "dome")
PALETTES = (("FacadeCream", "White", "Terra", "TerraLt"), ("FacadeRose", "White", "Copper", "JadeLt"), ("FacadeMint", "White", "Terra", "TerraLt"),
            ("FacadePearl", "Stone", "Turq", "TurqLt"), ("FacadeSky", "White", "Copper", "JadeLt"), ("FacadeOchre", "White", "JadeLt", "Jade"),
            ("FacadeLilac", "White", "Terra", "TerraLt"), ("FacadeSand", "White", "Turq", "TurqLt"), ("FacadeTerra", "Cream", "Copper", "JadeLt"))
PLAIN = {"FacadeCream": "SandLt", "FacadeRose": "RoseLt", "FacadeMint": "MintLt", "FacadePearl": "Stucco", "FacadeSky": "LilacLt", "FacadeOchre": "OchreLt",
         "FacadeLilac": "Lilac", "FacadeSand": "Sand", "FacadeTerra": "Coral"}      # the same walls where the windows are modelled


def neighbour(b, w, d, H, kind, pal, rich=True, look=0.0, street=0.0):
    """One city block of w x d m, H high, standing on z = 0 round the origin: a body the page draws windows on, broken by a garden
    storey and stacks of planted balconies, under one of six crowns. rich: for the ones in plain view; look: the
    camera's direction in the block's own axes, the only sides that get relief; street: the street's."""
    wall, trim, roof, roof2 = pal
    st = 6 if rich else 14
    rn, rect = b.rnd, b.rect(-w / 2, w / 2, -d / 2, d / 2)
    crown = {"terraces": 0.0, "hip": 7.5, "vault": 7.5, "copper": 8.0, "wing": 6.5, "dome": 5.0}[kind]
    top = b.fl(H - crown)
    b.drum("StoneDk", bk.inset(rect, -0.5), 0, b.fl(4), top="Paver")
    notch = b.fl(top * rn.uniform(0.52, 0.66)) if top > 34 and rich else 0
    side = rn.choice((-1, 1))
    z = z0 = b.fl(4)
    f = b.faces(rect)
    near = [q for q in f if q.n.x * math.cos(look) + q.n.y * math.sin(look) > 0.12] if rich else []
    bay = f[0] if f[0] in near else f[2]                             # a bay standing out of each long side, in the trim's colour
    for face in near:
        if face.w < 24: continue
        u = face.w * (0.68 if (side < 0) == (face is f[0]) else 0.32)
        v1 = b.fl(top * (0.92 if face is bay else 0.7)) - (0 if kind != "terraces" else 2 * FLOOR)
        bw = min(4.4, face.w * 0.16)
        if notch and abs(v1 - notch) < 3 * FLOOR and not face is bay: v1 = notch - FLOOR
        face.box(trim, u - bw, u + bw, z, v1, 0, 2.55, skip="b")
        face.rect("FacadePearl" if wall != "FacadePearl" else "FacadeSand", u - bw + 0.9, u + bw - 0.9, z, v1, 2.6)
        for a in (-bw, bw - 0.9): face.box(trim, u + a, u + a + 0.9, z, v1 + 0.5, 2.6, 3.3, skip="b")
        o = face.sub(2.6)
        b.ledge(o, u - bw - 0.6, u + bw + 0.6, v1 + 0.4, 0.9, trim, 1.8, 0, False)
    if notch:                                                            # a garden two storeys high through one end of the block
        nz, nw = notch + 2 * FLOOR, min(w * 0.42, 13)
        xi = side * (w / 2 - nw)
        lo, hi = sorted((-side * w / 2, xi))
        b.drum(wall, rect, z, notch, top="Turf")
        b.drum(wall, b.rect(lo, hi, -d / 2, d / 2), notch, nz)
        for x in (side * (w / 2 - 0.8), side * (w / 2 - nw * 0.5)):
            for y in (-d / 2 + 0.8, d / 2 - 0.8): b.post(trim, (x, y, notch), 1.1, nz - notch)
        g = b.rect(*sorted((xi, side * w / 2)), -d / 2, d / 2)
        b.hedge(g, notch, 1.6, 1.8, step=5)
        for y in (-d / 4, d / 4): b.small_tree((side * (w / 2 - nw * 0.4), y, notch), 6.4)
        b.poly(trim, [(*p, nz) for p in g], -Z)
        z = nz
    body_top = b.fl(top * 0.8) if kind == "terraces" else top
    b.drum(wall, rect, z, body_top - (0 if kind == "terraces" else FLOOR), band=0)
    if kind != "terraces": b.prism(trim, rect, top - FLOOR, top - 1.6, bottom=False, top=False)         # a row of windows would be cut here
    if kind != "terraces": b.prism("Room" if rich else "GlassDim", bk.inset(rect, 0.6), top - 1.6, top, bottom=False, top=False)
    for v in (notch, notch + 2 * FLOOR) if notch else (b.fl(top * 0.5),) if rich else (): b.sweep(trim, rect, [(0, v - 0.9), (0.9, v - 0.5), (0.9, v + 0.3), (0, v + 0.3)])
    b.sweep(trim, rect, [(0, body_top - 0.4), (1.1, body_top), (1.1, body_top + 0.9), (-0.6, body_top + 0.9)])
    for i, face in enumerate(near):                          # corner piers and one stack of planted balconies a side
        for a, c in ((0, 1.3), (face.w - 1.3, face.w)): [face.box(trim, a, c, v0, v1, 0, 0.8, skip="tb") for v0, v1 in ((z0, notch - 1), (notch + 2 * FLOOR, body_top - 0.4)) if notch] or face.box(trim, a, c, z0, body_top - 0.4, 0, 0.8, skip="tb")
        if rich:
            long = face in (f[0], f[2])
            u = face.w * (0.5 if not long else 0.32 if (side < 0) == (face is f[0]) else 0.68)
            n = int((body_top - 12) / (2 * FLOOR)) if long else 0
            for j in range(n):
                v = b.fl(9) + j * 2 * FLOOR
                if notch - 5 < v < notch + 9: continue
                q = u + (1.4 if j % 2 else -1.4)
                b.ledge(face, q - 3.4, q + 3.4, v, 2.0, trim, 1.5, 0, False)
    for face in near:                                                    # a sill course on every floor: it gives the drawn windows a depth
        for k in range(1, int((body_top - z0) / FLOOR)):
            v = b.fl(z0 + k * FLOOR)
            if notch and notch - 2 < v < notch + 2 * FLOOR + 2: continue
            P = [face.p(u, q, e) for q, e in ((v - 0.45, 0), (v - 0.25, 0.6), (v + 0.25, 0.6)) for u in (0.6, face.w - 0.6)]
            b.poly(trim, [P[0], P[1], P[3], P[2]], face.n - Z)
            b.poly(trim, [P[2], P[3], P[5], P[4]], face.n)
    for face in near:                                                    # the short sides, end on to the avenue: modelled windows, balconies
        if face.w >= 24: continue
        o, toward = face.sub(0.7), face.U.x * math.cos(street) + face.U.y * math.sin(street) > 0
        at = lambda u: u if toward else face.w - u                       # u counts from the side the houses hide
        k = 3 if face.w > 15 else 2
        gap = (face.w - 2.6) / k
        cols = sorted((at(1.3 + gap * (i + 0.5)), min(3.2, gap * 0.62)) for i in range(k))
        first = b.fl(top * 0.44) if top > 34 else z0                       # lower down the avenue's houses hide them
        for v0, v1 in ((first, notch - 1), (notch + 2 * FLOOR, body_top - 0.4)) if notch else ((first, body_top - 0.4),):
            n = int((v1 - v0 + 0.5) / FLOOR)
            if n < 1: continue
            b.grid(o, PLAIN[wall], cols, [(i * FLOOR + v0 + 0.95, 2.6) for i in range(n)], 1.2, face.w - 1.2, v0, v1, 0.65, spandrel=roof)
            for u, _ in cols: o.rect(trim, u - 0.13, u + 0.13, v0 + 0.95, v0 + (n - 1) * FLOOR + 3.55, -0.5)
            for i in range(1, n):
                v = v0 + i * FLOOR
                if i % 2 == 0: o.box(trim, 1.3, face.w - 1.3, v + 0.1, v + 0.5, 0, 0.5, skip="tlr")
                q, h = cols[-1 if toward else 0][0], gap * 0.5 + 0.3     # one stack of balconies, their fronts in two colours
                if i % 2: q, h = (q + cols[-2 if toward else 1][0]) / 2, gap + 0.1
                a, c = max(1.0, q - h), min(face.w - 1.0, q + h)
                o.box(trim, a, c, v + 0.1, v + 0.5, 0, 2.0)
                o.box(roof if i % 2 else trim, a + 0.2, c - 0.2, v + 0.5, v + 1.35, 1.4, 1.75, skip="b")
                for j in range(2): b.tuft(LEAF[(j + i) % 3], o.p(lerp(a + 1.0, c - 1.0, j), v + 1.45, 1.4), rn.uniform(0.6, 1.0))
        if kind != "terraces":                                           # and little lights in the frieze over them
            m = k * 2
            for i in range(m + 1): face.rect(trim, 0.6 + (face.w - 1.8) * i / m, 1.2 + (face.w - 1.8) * i / m, top - 1.6, top, -0.1)
    if kind == "terraces":
        z0, s = body_top, rn.choice((-1, 1))
        a, c = -w / 2, w / 2
        for i in range(3):
            z1 = b.fl(lerp(body_top, H, (i + 1) / 3))
            if s > 0: c -= w * 0.2
            else: a += w * 0.2
            p = b.rect(a, c, -d / 2 + 1.0 * (i + 1), d / 2 - 1.0 * (i + 1))
            b.poly("Turf", [(*q, z0 + 0.8) for q in rect], Z)
            b.hedge(rect, z0 + 0.8, 1.9, 2.2, step=st)
            x = (rect[1][0] + c) / 2 if s > 0 else (rect[0][0] + a) / 2
            b.small_tree((x, rn.uniform(-0.3, 0.3) * d, z0 + 0.8), 7.0)
            b.drum(wall, p, z0, z1, top="Turf")
            b.sweep(roof if i == 1 else trim, p, [(0, z1 - 0.4), (0.9, z1), (0.9, z1 + 0.8), (-0.6, z1 + 0.8)])
            z0, rect = z1, p
        b.hedge(rect, z0 + 0.8, 1.7, 2.0, step=st)
    elif kind == "hip":
        n = max(1.0, w / 2 - d / 2 + 1)
        b.eave(roof, bk.inset(rect, -2.4), b.rect(-n, n, -0.4, 0.4), top + 0.7, crown - 1.0, 0.8, "Timber", roof2)
        b.beam(roof2, (-n, 0, top + crown - 0.2), (n, 0, top + crown - 0.2), 1.0)
    elif kind == "vault":
        b.poly("Turf", [(*p, top + 0.8) for p in rect], Z)
        b.vault(-w / 2 + 3, w / 2 - 3, -d / 2 + 2.6, d / 2 - 2.6, top + 0.8, crown - 1, "x", *((6, max(3, round(w / 7))) if rich else (5, max(2, round(w / 16)))))
        b.hedge(rect, top + 0.8, 1.6, 1.8, step=st)
    elif kind == "copper":
        hi = bk.inset(rect, 2.6)
        for i in range(4):
            j = (i + 1) % 4
            p, q, r, s = Vector((*rect[i], top + 0.8)), Vector((*rect[j], top + 0.8)), Vector((*hi[j], top + crown - 1.2)), Vector((*hi[i], top + crown - 1.2))
            b.poly(roof, [p, q, r, s], (q - p).cross(Z))
            e = f[i]
            for k in range(max(2, round(e.w / 7))):
                u = e.w * (k + 0.5) / max(2, round(e.w / 7))
                e.box(trim, u - 1.4, u + 1.4, top + 1.4, top + 4.8, -2.4, -0.2, skip="b")
                e.rect(b.glass(), u - 0.8, u + 0.8, top + 2.0, top + 4.2, 0.2)
        b.sweep(trim, hi, [(-0.1, top + crown - 1.6), (0.7, top + crown - 1.2), (0.7, top + crown - 0.6), (-0.5, top + crown - 0.6)])
        b.poly("Turf", [(*p, top + crown - 0.8) for p in hi], Z)
        b.hedge(hi, top + crown - 0.8, 1.5, 1.8, step=st)
    elif kind == "wing":
        b.poly("Turf", [(*p, top + 0.8) for p in rect], Z)
        b.hedge(rect, top + 0.8, 1.7, 2.0, step=st)
        k = max(2, round(w / 12))
        for i in range(k):
            a, c = lerp(-w / 2, w / 2, i / k) + 0.8, lerp(-w / 2, w / 2, (i + 1) / k) - 0.8
            m = (a + c) / 2
            for y, h in ((-d / 2 + 3, 2.6), (d / 2 - 3, 5.0)): b.post(trim, (m, y, top + 0.8), 0.7, h)
            b.solar_wing((a, -d / 2 + 0.6, top + 2.8), (c, -d / 2 + 0.6, top + 2.8), (c, d / 2 - 0.6, top + 6.4), (a, d / 2 - 0.6, top + 6.4), 2, 3)
        b.small_tree((0, 0, top + 0.8), 5)
    else:
        b.poly("Turf", [(*p, top + 0.8) for p in rect], Z)
        b.hedge(rect, top + 0.8, 1.7, 2.0, step=st)
        for x in (-w / 2 + 5.2, w / 2 - 5.2) if w > 26 else (side * (w / 2 - 6),):
            c = (x, 0)
            for q in (ngon(4.8, 10, 0, c),): b.drum(trim, q, top + 0.8, top + 3.0); b.prism("Room" if rich else "GlassDim", bk.inset(q, 0.4), top + 3.0, top + 5.0, bottom=False, top=False)
            b.lathe(trim, (x, 0, top + 5.0), [(4.4, -0.2), (5.3, 0.1), (5.3, 0.7)], 10)
            b.dome(roof, (x, 0, top + 5.6), 5.0, 5.2, 10, None, 3.0)


# ================================================================ which design stands where
P_ = "AVN_AP_block_park_"
# name: (design, plot width, height, side of the avenue, seed, height of its foot in the world[, colour swaps])
PARKS = {
    P_ + "L_00_1": (glasshouse, 11.2, 22.4, -1, 101, 19.7),
    P_ + "L_00_2": (farm_flats, 11.2, 37.0, -1, 102, 20.2),
    P_ + "L_00_2_m": (mansard, 11.2, 21.0, -1, 103, 21.2),
    P_ + "L_01_0": (wind_house, 14.4, 31.0, -1, 104, 22.2),
    P_ + "R_00_0": (cascade, 15.4, 33.0, 1, 105, 19.7),
    P_ + "R_00_1": (pagoda_flats, 15.4, 39.0, 1, 106, 20.4),
    P_ + "R_00_1_m": (loft, 15.4, 28.6, 1, 107, 21.4),
    P_ + "R_01_0": (teahouse, 13.4, 18.1, 1, 108, 22.4),
    # behind the park, 1.2-1.6 km off: plain bodies in the same family
    P_ + "L_00_0": ("vault", 11.2, 30.3, -1, 109, 40.6, PALETTES[3]),
    P_ + "L_01_1": ("copper", 14.4, 30.2, -1, 110, 53.2, PALETTES[1]),
    P_ + "R_01_1": ("hip", 14.4, 33.0, 1, 111, 53.7, PALETTES[0]),
}
M_ = "MID_mid_"
# name: (design, height of its roof, half width, options, side, seed, foot, (flower variant, scale) or None)
TOWERS = {
    M_ + "01": (spiral, 118, 19.0, dict(walls=("FacadeOchre", "FacadeCream"), garden=0.84), -1, 201, 23.4, ("open", 1.0)),
    M_ + "02": (spire, 150, 21.0, dict(walls=("FacadeSky", "FacadePearl")), 1, 202, 26.3, None),
    M_ + "03": (braid, 184, 21.0, dict(walls=("FacadePearl", "FacadeSky", "FacadeMint"), disc="White"), -1, 203, 30.5, ("cup", 1.1)),
    M_ + "04": (tiers, 146, 18.0, dict(walls=("FacadeMint", "FacadePearl"), roof="Jade"), 1, 204, 31.2, ("bud", 1.0)),
    M_ + "05": (bridges, 160, 100, dict(d=26, walls=("FacadeCream", "FacadeSand", "FacadePearl")), 1, 205, 44.4, None),
    M_ + "06": (stem, 226, 14.0, dict(wall="FacadeSand"), 1, 206, 40.6, ("open", 1.12)),
    M_ + "07": (tiers, 166, 18.5, dict(walls=("FacadeCream", "FacadeOchre"), roof="Terra", edge="TerraLt", n=8), -1, 207, 44.2, None),
    M_ + "08": (bridges, 188, 100, dict(d=26, walls=("FacadeTerra", "FacadeRose", "FacadeCream"), roof="Turq"), 1, 208, 44.3, None),
    M_ + "09": (spire, 180, 21.0, dict(walls=("FacadeTerra", "FacadeCream"), dome="Copper"), -1, 209, 54.9, None),
    M_ + "10": (spiral, 100, 18.0, dict(walls=("FacadeRose", "FacadePearl"), garden=0.8, turn=-PI / 8), -1, 210, 26.9, ("open", 0.95)),
}
F_ = "POWER_FLOWER_"
FLOWERS = {                              # sizes in metres; every flower looks at the sun
    F_ + "open": dict(R=21, stem=10.5, outer=8, inner=6, open0=0.72, open1=0.02, in0=0.98, in1=0.5),
    F_ + "cup": dict(R=20, stem=13, outer=7, inner=7, open0=1.12, open1=0.42, in0=1.35, in1=1.05, tilt=0.85),
    F_ + "bud": dict(R=19, stem=13, outer=6, inner=6, open0=1.32, open1=0.86, in0=1.45, in1=1.3, tilt=0.6),
}
LANTERN = "LANTERN_tower"
ALL = [*PARKS, *TOWERS, *FLOWERS, LANTERN]


def design(name):
    """The building of that name; b.flower: (variant file, height, scale) for a tower that carries one."""
    if name == LANTERN:
        import lantern                                                   # it is made with this module
        b = Mid(name, 1, 500, lantern.AT[2])
        lantern.build(b)
        return b
    if name in FLOWERS:
        b = Mid(name)
        flower(b, **FLOWERS[name])
        return b
    if name in TOWERS:
        fn, H, r, opts, side, seed, base, fl = TOWERS[name]
        b = Mid(name, side, seed, base)
        z = fn(b, H, r, **opts)
        b.flower = fl and (F_ + fl[0], z, fl[1])
        if fn is tiers and not fl: b.lathe("Lantern", (0, 0, z), [(1.4, 0), (0, 5.0)], 4)
        return b
    fn, W, H, side, seed, base, *pal = PARKS[name]
    b = Mid(name, side, seed, base)
    if isinstance(fn, str): neighbour(b, W, DP, H, fn, pal[0])
    else: fn(b, W, H)
    for p in b.parts.values():
        for v in p["v"]: v.z = max(v.z, 0.0)
    return b


# ================================================================ Blender side
MATERIALS = "_materials_mid.blend"


def write_materials(bpy, path):
    """This module's own colours, in their own file."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0                   # after the reset, which forgets it: no .blend1
    for k, (h, (rough, metal)) in COLORS.items():
        m = bpy.data.materials.new(fb.mat_name(k))
        m.use_fake_user = True
        if not m.node_tree: m.use_nodes = True
        p = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
        p.inputs["Base Color"].default_value = (*fb.srgb(h), 1)
        p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value = rough, metal
        m.diffuse_color = (*fb.srgb(h), 1)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


def link_materials(bpy, folder, used):
    """{kit name: material}, linked from the kit's file and from this module's."""
    out = {}
    for file, names in (("_materials.blend", [k for k in used if k not in COLORS]), (MATERIALS, [k for k in used if k in COLORS])):
        if not names: continue
        with bpy.data.libraries.load(os.path.join(folder, file), link=True, relative=bpy.data.is_saved) as (have, get):
            missing = [k for k in names if fb.mat_name(k) not in have.materials]
            if missing: raise SystemExit(f"no material for {missing} in {file}")
            get.materials = [fb.mat_name(k) for k in names]
        out.update(zip(names, get.materials))
    return out


STAMP = "mid_buildings"


def write_building(bpy, name, src, dst, force=False):
    if os.path.exists(src):
        bpy.ops.wm.open_mainfile(filepath=src)
        coll = bpy.data.collections[name]
        if coll.get(STAMP) != fb.fingerprint(coll) and not force:
            raise SystemExit(f"{src} was edited by hand since this script wrote it; --force replaces those edits")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0                   # after the reset, which forgets it: no .blend1
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True)
    b = design(name)
    mats = link_materials(bpy, os.path.dirname(dst), sorted({m for p in b.parts.values() for m in p["m"]}))
    b.to_objects(bpy, coll, mats)
    bpy.context.view_layer.update()
    coll[STAMP] = fb.fingerprint(coll)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_mainfile(compress=True)
    print("BUILT", name, b.total(), "triangles", flush=True)


def main(argv):
    import shutil

    import bpy
    out, force, keep, names = None, "--force" in argv, "--keep-materials" in argv, []
    it = iter(a for a in argv if a not in ("--force", "--keep-materials"))
    for a in it:
        if a == "--out": out = os.path.abspath(next(it))
        else: names.append(a)
    unknown = [n for n in names if n not in ALL]
    if unknown: raise SystemExit(f"no design for {unknown}")
    real = os.path.join(os.path.dirname(HERE), "buildings")
    dst = out or real
    os.makedirs(dst, exist_ok=True)
    if out and not os.path.exists(os.path.join(dst, "_materials.blend")): shutil.copy(os.path.join(real, "_materials.blend"), dst)
    if not keep or not os.path.exists(os.path.join(dst, MATERIALS)): write_materials(bpy, os.path.join(dst, MATERIALS))
    for n in names or ALL: write_building(bpy, n, os.path.join(dst, n + ".blend"), os.path.join(dst, n + ".blend"), force)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
