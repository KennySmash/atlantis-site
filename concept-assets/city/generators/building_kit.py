"""Modelling kit for the front buildings: real openings, frames, mouldings, roofs, rails and planting as plain meshes.

front_buildings.py designs the buildings with it. Everything is authored in metres in one frame, as if the hero camera
were always on the building's +x side: front = -y (the avenue), z up, origin at the middle of the plot on the ground.
Building.meshes() mirrors x for the buildings on the other side of the avenue.

Pure Python + mathutils (no scene access) apart from Building.to_objects().

Winding never matters to callers: every face is turned to agree with an outward direction (`poly`) or to point away
from its solid's centre (`convex`).
"""
import math
import random

from mathutils import Vector, geometry

Z = Vector((0, 0, 1))
PI = math.pi


def lerp(a, b, t):
    return a + (b - a) * t


def newell(pts):
    n = Vector((0, 0, 0))
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


def inset(poly, t):
    """2D polygon (list of (u, v), any winding) moved inwards by t (outwards if negative), corners mitred."""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    s = 1 if area > 0 else -1
    out = []
    for i in range(n):
        a, b, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        d1, d2 = (b - a).normalized(), (c - b).normalized()
        n1, n2 = Vector((-d1.y, d1.x)) * s, Vector((-d2.y, d2.x)) * s
        m = n1 + n2
        k = max(0.35, 1 + n1.dot(n2))
        out.append(tuple(b + m * (t / k)))
    return out


# ---------------------------------------------------------------- opening heads
def head_points(kind, w, hh, seg=5):
    """Points of an opening's head from its left spring to its right spring, (u, v) from the spring line's middle."""
    r = w / 2
    if kind == "round":
        return [(-r * math.cos(PI * i / (2 * seg)), hh * math.sin(PI * i / (2 * seg))) for i in range(2 * seg + 1)]
    if kind == "seg":
        R = (r * r + hh * hh) / (2 * hh)
        a = math.asin(min(1, r / R))
        return [(R * math.sin(-a + 2 * a * i / 4), R * math.cos(-a + 2 * a * i / 4) - (R - hh)) for i in range(5)]
    if kind == "point":
        left = []
        for i in range(seg + 1):
            t = i / seg
            left.append((-r * (1 - t ** 1.9), hh * (t ** 0.78)))
        return left + [(-u, v) for u, v in reversed(left[:-1])]
    if kind == "ogee":
        left = [(-r, 0), (-r * 0.93, hh * 0.3), (-r * 0.7, hh * 0.55), (-r * 0.36, hh * 0.72), (-r * 0.12, hh * 0.86), (0, hh)]
        return left + [(-u, v) for u, v in reversed(left[:-1])]
    if kind == "chop":
        c = min(hh, r * 0.6)
        return [(-r, 0), (-r + c, hh), (r - c, hh), (r, 0)]
    if kind == "circle":
        return [(-r * math.cos(PI * i / 10), r * math.sin(PI * i / 10)) for i in range(11)]
    raise ValueError(kind)


class Opening:
    """A hole in a wall: centre u, width w, bottom v0, top v1; head kind over the top hh metres."""

    def __init__(self, u, w, v0, v1, head=None, hh=None, **style):
        self.u, self.w, self.v0, self.v1, self.head = u, w, v0, v1, head
        self.hh = 0 if not head else (w / 2 if hh is None else hh)
        self.style = style

    @property
    def u0(self): return self.u - self.w / 2
    @property
    def u1(self): return self.u + self.w / 2
    @property
    def spring(self): return self.v1 - self.hh

    def outline(self):
        if self.head == "circle":
            r, c = self.w / 2, (self.v0 + self.v1) / 2
            return [(self.u - r * math.cos(PI * i / 10), c - r * math.sin(PI * i / 10)) for i in range(20)]
        pts = [(self.u1, self.v0), (self.u0, self.v0)]
        if self.head:
            pts += [(self.u + a, self.spring + b) for a, b in head_points(self.head, self.w, self.hh)]
        else:
            pts += [(self.u0, self.v1), (self.u1, self.v1)]
        return pts


FAR_WALL = "FarWall"                     # the far shells' walls: the export puts a picture of the detailed model on them


class Face:
    """A vertical plane of a building: u along it (left to right seen from outside), v up, d out of it."""

    def __init__(self, b, o, U, w):
        self.b, self.o, self.U, self.w = b, Vector(o), Vector(U).normalized(), w
        self.n = self.U.cross(Z)

    def p(self, u, v, d=0.0):
        return self.o + self.U * u + Z * v + self.n * d

    def sub(self, d):
        return Face(self.b, self.o + self.n * d, self.U, self.w)

    def poly(self, m, uv, d=0.0, n=None):
        self.b.poly(m, [self.p(u, v, d) for u, v in uv], n or self.n)

    def rect(self, m, u0, u1, v0, v1, d=0.0):
        self.poly(m, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], d)

    def box(self, m, u0, u1, v0, v1, d0, d1, bev=0.0, back=False, skip=""):
        """A block on the wall from depth d0 out to d1. Its back is left out; `bev` chamfers the front edges.
        skip: any of "t" top, "b" bottom, "l", "r" ends."""
        if self.b.flat and abs(d1 - d0) < 0.2: return
        p, poly, U, n = self.p, self.b.poly, self.U, self.n
        e = min(bev, (u1 - u0) * 0.45, (v1 - v0) * 0.45, abs(d1 - d0) * 0.9)
        f = d1 - e
        poly(m, [p(u0 + e, v0 + e, d1), p(u1 - e, v0 + e, d1), p(u1 - e, v1 - e, d1), p(u0 + e, v1 - e, d1)], n)
        if e:
            poly(m, [p(u0, v0, f), p(u1, v0, f), p(u1 - e, v0 + e, d1), p(u0 + e, v0 + e, d1)], n - Z)
            poly(m, [p(u0, v1, f), p(u1, v1, f), p(u1 - e, v1 - e, d1), p(u0 + e, v1 - e, d1)], n + Z)
            poly(m, [p(u0, v0, f), p(u0, v1, f), p(u0 + e, v1 - e, d1), p(u0 + e, v0 + e, d1)], n - U)
            poly(m, [p(u1, v0, f), p(u1, v1, f), p(u1 - e, v1 - e, d1), p(u1 - e, v0 + e, d1)], n + U)
        if "t" not in skip: poly(m, [p(u0, v1, d0), p(u1, v1, d0), p(u1, v1, f), p(u0, v1, f)], Z)
        if "b" not in skip: poly(m, [p(u0, v0, d0), p(u1, v0, d0), p(u1, v0, f), p(u0, v0, f)], -Z)
        if "l" not in skip: poly(m, [p(u0, v0, d0), p(u0, v1, d0), p(u0, v1, f), p(u0, v0, f)], -U)
        if "r" not in skip: poly(m, [p(u1, v0, d0), p(u1, v1, d0), p(u1, v1, f), p(u1, v0, f)], U)
        if back: poly(m, [p(u0, v0, d0), p(u1, v0, d0), p(u1, v1, d0), p(u0, v1, d0)], -n)

    def ring(self, m, outer, inner, d0, d1, inside=None):
        """A flat frame between two outlines of the same length, from d0 (wall) out to d1."""
        k = len(outer)
        cu, cv = sum(a[0] for a in inner) / k, sum(a[1] for a in inner) / k
        for i in range(k):
            j = (i + 1) % k
            a, b, c, d = outer[i], outer[j], inner[j], inner[i]
            self.poly(m, [a, b, c, d], d1)
            for (q, r), sgn, dd in (((a, b), 1, d0), ((d, c), -1, d0 if inside is None else inside)):
                mid = self.U * ((q[0] + r[0]) / 2 - cu) + Z * ((q[1] + r[1]) / 2 - cv)
                e = self.U * (r[0] - q[0]) + Z * (r[1] - q[1])
                nn = e.cross(self.n)
                if nn.dot(mid) * sgn < 0: nn = -nn
                self.b.poly(m, [self.p(*q, dd), self.p(*r, dd), self.p(*r, d1), self.p(*q, d1)], nn)

    # ------------------------------------------------------------ walls and openings
    def wall(self, m, u0, u1, v0, v1, openings=(), reveal=0.32, rm=None):
        """The wall with real holes. Round each opening goes a collar: a rectangle of wall reaching clear of its
        surround and shutters, so the corners of the big wall panels are never buried under trim. The export bakes shade
        per corner; buried corners would darken the whole panel."""
        if self.b.flat: return self.rect(FAR_WALL, u0, u1, v0, v1)
        def clean(s):
            out = []
            for x in sorted(s):
                if not out or x - out[-1] > 1e-4: out.append(x)
            return out
        rects = []
        for o in openings:
            st = o.style
            e = (st.get("sw", 0.16) if st.get("surround") else 0) + 0.2
            eu = max(e, o.w / 2 + 0.25) if st.get("shutters") else e
            r = [max(u0, o.u0 - eu), min(u1, o.u1 + eu), max(v0, o.v0 - e), min(v1, o.v1 + e + (0.15 if st.get("hood") else 0))]
            rects.append(r)
        for i, a in enumerate(openings):                # neighbours share the gap between them
            for j, c in enumerate(openings):
                if i == j: continue
                A, C = rects[i], rects[j]
                if A[0] < C[1] and C[0] < A[1] and A[2] < C[3] and C[2] < A[3]:
                    if a.u1 <= c.u0 + 1e-6: A[1] = C[0] = (a.u1 + c.u0) / 2
                    elif a.v1 <= c.v0 + 1e-6: A[3] = C[2] = (a.v1 + c.v0) / 2
        us, vs = {u0, u1}, {v0, v1}
        for r in rects:
            us |= {r[0], r[1]}
            vs |= {r[2], r[3]}
        for x in (u0 + 0.9, u1 - 0.9):                  # keeps the shade of corner stones and cornices to the edges
            if u1 - u0 > 4 and not any(abs(x - q) < 0.5 for q in us): us.add(x)
        for x in (v1 - 1.2,):
            if v1 - v0 > 4 and not any(abs(x - q) < 0.5 for q in vs): vs.add(x)
        us, vs = clean(us), clean(vs)
        for i in range(len(us) - 1):
            for j in range(len(vs) - 1):
                cu, cv = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
                if not any(r[0] < cu < r[1] and r[2] < cv < r[3] for r in rects):
                    self.rect(m, us[i], us[i + 1], vs[j], vs[j + 1])
        for o, r in zip(openings, rects):
            out = o.outline()
            self.collar(m, r, [u for u in us if r[0] - 1e-6 <= u <= r[1] + 1e-6], [v for v in vs if r[2] - 1e-6 <= v <= r[3] + 1e-6], o, out)
            cu, cv = o.u, (o.v0 + o.v1) / 2
            for i, a in enumerate(out):
                b = out[(i + 1) % len(out)]
                e = self.U * (b[0] - a[0]) + Z * (b[1] - a[1])
                if e.length < 1e-5: continue
                nn = e.cross(self.n)
                mid = self.U * ((a[0] + b[0]) / 2 - cu) + Z * ((a[1] + b[1]) / 2 - cv)
                if nn.dot(mid) > 0: nn = -nn
                q = o.style.get("reveal", reveal)
                self.b.poly(o.style.get("rm") or rm or m,
                            [self.p(*a, 0), self.p(*b, 0), self.p(*b, -q), self.p(*a, -q)], nn)

    def collar(self, m, r, us, vs, o, out):
        """Triangles between rectangle r (with the grid's points on its edges) and an opening's outline."""
        hole = []
        for p in out:
            if not hole or abs(p[0] - hole[-1][0]) + abs(p[1] - hole[-1][1]) > 1e-6: hole.append(p)
        if abs(hole[0][0] - hole[-1][0]) + abs(hole[0][1] - hole[-1][1]) < 1e-6: hole.pop()
        up = [(r[1], v) for v in vs[1:]] + [(u, r[3]) for u in reversed(us[:-1])] + [(r[0], v) for v in reversed(vs[1:-1])]
        if abs(r[2] - o.v0) < 1e-6 and o.head != "circle":      # a door: the hole opens through the bottom edge
            loops = [[(u, r[2]) for u in us if u > o.u1 + 1e-6] + up + [(u, r[2]) for u in us if u < o.u0 - 1e-6] + hole[1:] + hole[:1]]
        else:
            loops = [[(u, r[2]) for u in us] + up, hole]
        flat = [q for l in loops for q in l]
        for t in geometry.tessellate_polygon([[Vector((*q, 0)) for q in l] for l in loops]):
            q = [flat[k] for k in t]
            if abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) > 1e-6:
                self.poly(m, q)

    def top_at(self, o, u):
        """Height of an opening's outline above u."""
        if not o.head: return o.v1
        pts = ([(a, b) for a, b in o.outline() if b >= (o.v0 + o.v1) / 2 - 1e-6] if o.head == "circle"
               else [(o.u + a, o.spring + b) for a, b in head_points(o.head, o.w, o.hh)])
        pts.sort()
        for a, b in zip(pts, pts[1:]):
            if a[0] - 1e-6 <= u <= b[0] + 1e-6:
                return lerp(a[1], b[1], 0 if b[0] == a[0] else (u - a[0]) / (b[0] - a[0]))
        return o.spring

    def window(self, o, frame="Cream", nx=2, ny=2, t=0.09, reveal=0.32, glass=None, sill=None, surround=None, sw=0.16,
               sd=0.07, key=False, shutters=None, planter=None, blind=None, awning=None, hood=None, bars=0.045,
               transom=None, **_):
        """Fill an opening: frame, glazing bars, glass, and whatever dressing is asked for."""
        if self.b.flat: return
        b, r = self.b, self.b.rnd
        g = -reveal + 0.02
        out = o.outline()
        inn = inset(out, t)
        self.ring(frame, out, inn, g, g + 0.12, inside=g)
        lit = r.random() < b.lit                        # at night: warm white, amber or dark
        warm = r.random() < 0.35
        self.poly(glass if glass not in (None, "Void") or (glass and not warm) else ("WinWarm" if warm else "Void") if lit or glass else "GlassDim", inn, g)
        for i in range(1, nx):
            u = lerp(o.u0, o.u1, i / nx)
            lo = o.v0 if o.head != "circle" else o.v0 + o.v1 - self.top_at(o, u)
            self.box(frame, u - bars, u + bars, lo + t * 0.8, self.top_at(o, u) - t * 0.6, g, g + 0.08, skip="tb")
        body = o.spring if o.head and o.head != "circle" else o.v1
        rows = [transom] if transom else [i / ny for i in range(1, ny)]
        for f in rows:
            v = lerp(o.v0, body, f)
            hw = o.w / 2
            if o.head == "circle":
                hw = math.sqrt(max(0, (o.w / 2) ** 2 - (v - (o.v0 + o.v1) / 2) ** 2))
            self.box(frame, o.u - hw + t * 0.8, o.u + hw - t * 0.8, v - bars, v + bars, g, g + 0.08, skip="lr")
        if o.head and o.head not in ("circle",) and ny > 1:
            self.box(frame, o.u0 + t, o.u1 - t, body - bars, body + bars, g, g + 0.08, skip="lr")
        if blind and r.random() < 0.55:
            m = r.choice(blind)
            f = r.uniform(0.2, 0.62)
            v = lerp(body, o.v0, f)
            self.rect(m, o.u0 + t, o.u1 - t, v, body - t * 0.6, g + 0.035)
        if surround:
            o2 = inset(out, -sw)
            if o.head != "circle":                      # stop the architrave on the sill line
                o2 = [(u, max(v, o.v0)) for u, v in o2]
            self.ring(surround, o2, out, 0, sd)
            if key:
                k = self.top_at(o, o.u)
                self.box(surround, o.u - 0.13, o.u + 0.13, k - 0.04, k + sw + 0.12, 0, sd + 0.06, bev=0.02)
        if hood:
            self.box(hood, o.u0 - 0.24, o.u1 + 0.24, o.v1 + sw, o.v1 + sw + 0.13, 0, 0.26, bev=0.04)
        if sill:
            self.box(sill, o.u0 - 0.16, o.u1 + 0.16, o.v0 - 0.13, o.v0, -reveal, 0.17, bev=0.03)
        if shutters:
            self.shutters(o, shutters)
        if planter:
            self.b.trough(self, o.u0 - 0.1, o.u1 + 0.1, o.v0 - 0.12, planter)
        if awning:
            self.awning(o.u0 - 0.15, o.u1 + 0.15, o.v1 + 0.12, awning)

    def shutters(self, o, m):
        if self.b.flat: return
        w = o.w / 2 * 0.96
        v1 = o.spring if o.head else o.v1
        for s in (-1, 1):
            a = o.u + s * (o.w / 2 + 0.03)
            u0, u1 = sorted((a, a + s * w))
            self.box(m, u0, u1, o.v0, v1, 0, 0.05, skip="")
            if o.u > 8 or self.n.y > 0.5:               # far from the camera: two plain panels instead of louvres
                for a0, a1 in ((0.06, 0.47), (0.53, 0.94)): self.box(m, u0 + 0.09, u1 - 0.09, lerp(o.v0, v1, a0), lerp(o.v0, v1, a1), 0.05, 0.08, skip="tblr")
                continue
            k = max(4, int((v1 - o.v0) / 0.21))
            for i in range(k):                          # louvres: tilted blades standing off the leaf
                v = lerp(o.v0 + 0.1, v1 - 0.1, (i + 0.5) / k)
                h = (v1 - o.v0 - 0.2) / k * 0.42
                q = [self.p(u0 + 0.07, v - h, 0.1), self.p(u1 - 0.07, v - h, 0.1),
                     self.p(u1 - 0.07, v + h, 0.055), self.p(u0 + 0.07, v + h, 0.055)]
                self.b.poly(m, q, self.n)
            for e0, e1 in ((u0, u0 + 0.07), (u1 - 0.07, u1)):
                self.box(m, e0, e1, o.v0, v1, 0.05, 0.1, skip="tb")

    def awning(self, u0, u1, v, mats, depth=1.0, drop=0.55, scallop=True):
        """A striped canvas awning with a scalloped valance."""
        k = max(3, int(round((u1 - u0) / 0.38)))
        for i in range(k):
            a, c = lerp(u0, u1, i / k), lerp(u0, u1, (i + 1) / k)
            m = mats[i % len(mats)]
            P = self.p
            self.b.poly(m, [P(a, v, 0.02), P(c, v, 0.02), P(c, v - drop, depth), P(a, v - drop, depth)], self.n + Z)
            self.b.poly(m, [P(a, v - 0.06, 0.02), P(c, v - 0.06, 0.02), P(c, v - drop - 0.05, depth - 0.02),
                            P(a, v - drop - 0.05, depth - 0.02)], -self.n - Z)
            mid = (a + c) / 2
            val = [(a, v - drop), (c, v - drop), (c, v - drop - 0.17), (mid + 0.08, v - drop - 0.29),
                   (mid - 0.08, v - drop - 0.29), (a, v - drop - 0.17)]
            self.poly(m, val, depth)
            self.poly(m, val, depth - 0.02, -self.n)
        for u in (u0, u1):
            s = self.U if u == u1 else -self.U
            self.b.poly(mats[0], [self.p(u, v, 0.02), self.p(u, v - drop, depth), self.p(u, v - drop, 0.02)], s)

    # ------------------------------------------------------------ dressing
    def bricks(self, mats, u0, u1, v0, v1, n, size=(0.42, 0.16), d=0.035, avoid=()):
        """Loose groups of raised accent bricks, the hand-made look without a texture."""
        if self.b.flat: return
        r = self.b.rnd
        for _ in range(n):
            u, v = r.uniform(u0, u1), r.uniform(v0, v1)
            for row in range(r.choice((1, 2, 2, 3))):
                for c in range(r.choice((1, 2, 3))):
                    a = u + (c + 0.5 * (row % 2)) * (size[0] + 0.04)
                    e = v + row * (size[1] + 0.04)
                    if a < u0 or a + size[0] > u1 or e + size[1] > v1: continue
                    if any(o.u0 - 0.3 < a + size[0] and a < o.u1 + 0.3 and o.v0 - 0.3 < e + size[1] and e < o.v1 + 0.35
                           for o in avoid): continue
                    self.box(r.choice(mats), a, a + size[0], e, e + size[1], 0, d, bev=0.0)

    def quoins(self, mats, u, v0, v1, side, h=0.42, long=0.75, short=0.45, d=0.06):
        """Alternating corner stones going inwards from u (side = +1 to the right, -1 to the left)."""
        if self.b.flat: return
        k = max(1, int((v1 - v0) / h))
        for i in range(k):
            w = long if i % 2 else short
            a, c = sorted((u - side * d, u + side * w))
            self.box(self.b.rnd.choice(mats), a, c, lerp(v0, v1, i / k) + 0.02, lerp(v0, v1, (i + 1) / k) - 0.02, 0, d, bev=0.025)

    def ivy(self, blobs, n, mats=("LeafA", "LeafB", "LeafC"), size=0.24, avoid=(), flowers=None):
        """Leaves climbing the wall. blobs: (u, v, ru, rv) ellipses; denser towards their middles."""
        if self.b.flat: return
        b, r = self.b, self.b.rnd
        tot = sum(ru * rv for *_, ru, rv in blobs)
        for (u, v, ru, rv) in blobs:
            for _ in range(int(n * ru * rv / tot)):
                a, k = r.uniform(0, 2 * PI), r.random() ** 0.62
                pu, pv = u + ru * k * math.cos(a), v + rv * k * math.sin(a)
                if pu < 0.1 or pu > self.w - 0.1 or pv < 0.1: continue
                if any(o.u0 - 0.05 < pu < o.u1 + 0.05 and o.v0 - 0.05 < pv < o.v1 + 0.05 for o in avoid): continue
                s = size * r.uniform(0.7, 1.5)
                m = flowers if flowers and r.random() < 0.08 else r.choice(mats)
                if isinstance(m, (list, tuple)): m = r.choice(m)
                self.leaf(m, pu, pv, 0.02, s, r.uniform(-0.6, 0.6))
                if r.random() < 0.07 and k < 0.75:       # a clump, so the mass has depth and a shadow
                    b.blob(r.choice(mats), self.p(pu, pv, 0.06), size * r.uniform(1.1, 2.0), jit=0.3)

    def leaf(self, m, u, v, d, s, tilt):
        """One leaf hanging on the wall: a folded diamond (4 triangles), lit differently on each half."""
        if self.b.flat: return
        c, k = math.cos(tilt), math.sin(tilt)
        def q(a, e, h): return self.p(u + a * c - e * k, v + a * k + e * c, d + h)
        top, tip, l, rr, mid = q(0, s * 0.55, 0), q(0, -s * 0.85, s * 0.5), q(-s * 0.55, 0, 0.0), q(s * 0.55, 0, 0.0), q(0, 0, s * 0.42)
        for t in ((top, l, mid), (l, tip, mid), (tip, rr, mid), (rr, top, mid)):
            self.b.poly(m, t, self.n)


class Building:
    flat = False                         # True: only the massing, its walls in FAR_WALL (see Shell)

    def __init__(self, name, w, d, side, seed, lit=0.62):
        self.name, self.w, self.d, self.side, self.lit = name, w, d, side, lit
        self.rnd = random.Random(seed)
        self.parts, self.cur = {}, None
        self.part("walls")

    # ------------------------------------------------------------ geometry store
    def part(self, name):
        self.cur = self.parts.setdefault(name, {"v": [], "f": [], "m": []})
        return self

    def poly(self, m, pts, n):
        pts = [Vector(p) for p in pts]
        if newell(pts).dot(n) < 0: pts.reverse()
        k = len(self.cur["v"])
        self.cur["v"] += pts
        self.cur["f"].append(tuple(range(k, k + len(pts))))
        self.cur["m"].append(m)

    def convex(self, m, verts, faces):
        verts = [Vector(v) for v in verts]
        c = sum(verts, Vector((0, 0, 0))) / len(verts)
        for f in faces:
            pts = [verts[i] for i in f]
            self.poly(m, pts, sum(pts, Vector((0, 0, 0))) / len(pts) - c)

    # ------------------------------------------------------------ solids
    def faces(self, poly, z=0.0):
        """Faces round a plan polygon given anticlockwise. A rect() gives front, +x (camera side), back, -x."""
        out = []
        for i, a in enumerate(poly):
            b = poly[(i + 1) % len(poly)]
            e = Vector((b[0] - a[0], b[1] - a[1], 0))
            out.append(Face(self, (a[0], a[1], z), e, e.length))
        return out

    @staticmethod
    def rect(x0, x1, y0, y1):
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

    def box(self, m, x0, x1, y0, y1, z0, z1, bev=0.0, bottom=True):
        """An upright block; bev chamfers its vertical and top edges."""
        if not bev:
            v = [(x, y, z) for z in (z0, z1) for x, y in self.rect(x0, x1, y0, y1)]
            f = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)] + ([(0, 1, 2, 3)] if bottom else [])
            return self.convex(m, v, f)
        c = [(x0 + bev, y0), (x1 - bev, y0), (x1, y0 + bev), (x1, y1 - bev), (x1 - bev, y1), (x0 + bev, y1), (x0, y1 - bev), (x0, y0 + bev)]
        self.prism(m, c, z0, z1, bev=bev, bottom=bottom)

    def prism(self, m, poly, z0, z1, bev=0.0, bottom=True, top=True, tm=None):
        k = len(poly)
        c = Vector((sum(p[0] for p in poly) / k, sum(p[1] for p in poly) / k, 0))
        hi = inset(poly, bev) if bev else poly
        zz = z1 - bev
        for i in range(k):
            j = (i + 1) % k
            a, b = Vector((*poly[i], 0)), Vector((*poly[j], 0))
            n = (b - a).cross(Z)
            if n.dot((a + b) / 2 - c) < 0: n = -n
            self.poly(m, [a + Z * z0, b + Z * z0, b + Z * zz, a + Z * zz], n)
            if bev:
                self.poly(m, [a + Z * zz, b + Z * zz, Vector((*hi[j], z1)), Vector((*hi[i], z1))], n.normalized() + Z)
        if top: self.poly(tm or m, [(*p, z1) for p in hi], Z)
        if bottom: self.poly(m, [(*p, z0) for p in poly], -Z)

    def beam(self, m, a, b, w, h=None, up=Z):
        """A square bar from a to b."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        s = d.cross(up)
        if s.length < 1e-4: s = d.cross(Vector((1, 0, 0)))
        s.normalize()
        t = s.cross(d)
        h = h or w
        v = [p + s * (i * w / 2) + t * (j * h / 2) for p in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.convex(m, v, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])

    def tube(self, m, pts, r, seg=6, caps=True, r1=None):
        """A round bar through pts, optionally tapering from r to r1."""
        pts = [Vector(p) for p in pts]
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = d.cross(Z)
            if s.length < 1e-3: s = Vector((1, 0, 0))
            s.normalize()
            t = s.cross(d)
            q = r if r1 is None else lerp(r, r1, i / (len(pts) - 1))
            rings.append([p + (s * math.cos(2 * PI * k / seg) + t * math.sin(2 * PI * k / seg)) * q for k in range(seg)])
        for i in range(len(pts) - 1):
            c = (pts[i] + pts[i + 1]) / 2
            for k in range(seg):
                j = (k + 1) % seg
                f = [rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]]
                self.poly(m, f, sum(f, Vector((0, 0, 0))) / 4 - c)
        if caps:
            self.poly(m, rings[0], pts[0] - pts[1])
            self.poly(m, rings[-1], pts[-1] - pts[-2])

    def lathe(self, m, c, prof, seg=12, mats=None, a0=0.0, a1=2 * PI):
        """Spin a profile [(r, z)] round the vertical through c = (x, y, z)."""
        c = Vector(c)
        full = abs(a1 - a0 - 2 * PI) < 1e-6
        def pt(r, z, k):
            a = lerp(a0, a1, k / seg)
            return c + Vector((r * math.cos(a), r * math.sin(a), z))
        for i, ((r0, z0), (r1, z1)) in enumerate(zip(prof, prof[1:])):
            mm = mats[i % len(mats)] if mats else m
            for k in range(seg):
                a = lerp(a0, a1, (k + 0.5) / seg)
                n = Vector((math.cos(a) * (z1 - z0), math.sin(a) * (z1 - z0), r0 - r1))
                q = [pt(r0, z0, k), pt(r0, z0, k + 1), pt(r1, z1, k + 1), pt(r1, z1, k)]
                if r0 < 1e-5: q = q[1:]
                elif r1 < 1e-5: q = q[:3]
                self.poly(mm, q, n)
        return full

    def sweep(self, m, path, prof, closed=True, soffit=True):
        """A moulding: profile [(out, z)] listed bottom to top, run along a plan path (anticlockwise = outwards),
        with mitred corners. An open path gets end caps."""
        if self.flat:                                    # string courses are in the picture; cornices keep three edges
            if max(z for _, z in prof) - min(z for _, z in prof) < 0.5: return
            prof = [prof[0], max(prof, key=lambda q: q[0]), prof[-1]]
        k = len(path)
        P = [Vector((*p, 0)) for p in path]
        ms = []
        for i in range(k):
            a, b, c = P[i - 1], P[i], P[(i + 1) % k]
            d1, d2 = (b - a).normalized(), (c - b).normalized()
            if not closed and i == 0: d1 = d2
            if not closed and i == k - 1: d2 = d1
            n1, n2 = d1.cross(Z), d2.cross(Z)
            ms.append((n1 + n2) / max(0.3, 1 + n1.dot(n2)))
        pts = [[P[i] + ms[i] * o + Z * z for o, z in prof] for i in range(k)]
        for i in range(k if closed else k - 1):
            j = (i + 1) % k
            nn = (P[j] - P[i]).normalized().cross(Z)
            for q in range(len(prof) - 1):
                do, dz = prof[q + 1][0] - prof[q][0], prof[q + 1][1] - prof[q][1]
                if abs(do) + abs(dz) < 1e-6: continue
                self.poly(m, [pts[i][q], pts[j][q], pts[j][q + 1], pts[i][q + 1]], nn * dz - Z * do)
        if not closed:
            self.poly(m, pts[0], P[0] - P[1])
            self.poly(m, pts[-1], P[-1] - P[-2])

    # ------------------------------------------------------------ mouldings (profiles)
    CORNICE = [(0, 0), (0.1, 0.0), (0.12, 0.14), (0.3, 0.3), (0.34, 0.44), (0.55, 0.52), (0.6, 0.72), (0.5, 0.8), (0, 0.8)]
    STRING = [(0, 0), (0.1, 0.04), (0.16, 0.1), (0.16, 0.2), (0.08, 0.26), (0, 0.28)]
    PLINTH = [(0.24, 0), (0.24, 0.42), (0.14, 0.56), (0, 0.6)]
    COPING = [(0, 0), (0.1, 0), (0.14, 0.05), (0.14, 0.17), (0.06, 0.24), (-0.34, 0.24)]

    def mould(self, m, path, z, prof, scale=1.0, closed=True):
        self.sweep(m, path, [(o * scale, z + v * scale) for o, v in prof], closed)

    def dentils(self, m, face, v, u0=None, u1=None, step=0.42, size=(0.2, 0.2), d0=0.0, d=0.24):
        if self.flat: return
        u0, u1 = (0.15 if u0 is None else u0), (face.w - 0.15 if u1 is None else u1)
        k = max(1, int((u1 - u0) / step))
        for i in range(k):
            u = lerp(u0, u1, (i + 0.5) / k)
            face.box(m, u - size[0] / 2, u + size[0] / 2, v, v + size[1], d0, d, skip="t")

    def brackets(self, m, face, v, us, reach=0.9, h=0.8, w=0.16):
        """Curved brackets under an eave or balcony at the given u."""
        if self.flat: return
        prof = [(0, -h), (0.1, -h), (reach * 0.3, -h * 0.55), (reach * 0.72, -h * 0.26), (reach, -0.14), (reach, 0), (0, 0)]
        for u in us:
            a = [face.p(u - w / 2, v + z, d) for d, z in prof]
            b = [face.p(u + w / 2, v + z, d) for d, z in prof]
            self.poly(m, a, -face.U)
            self.poly(m, b, face.U)
            for i in range(1, len(prof) - 1):
                do, dz = prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]
                self.poly(m, [a[i], b[i], b[i + 1], a[i + 1]], face.n * abs(dz) - Z * abs(do))

    # ------------------------------------------------------------ columns and rails
    def column(self, m, x, y, z0, z1, r=0.2, seg=8, base=None):
        base = base or m
        self.box(base, x - r * 1.55, x + r * 1.55, y - r * 1.55, y + r * 1.55, z0, z0 + r * 0.9, bev=r * 0.2, bottom=False)
        h = z1 - z0
        self.lathe(m, (x, y, z0), [(r * 1.25, r * 0.9), (r * 1.25, r * 1.3), (r, r * 1.7), (r * 0.86, h - r * 2.6),
                                   (r * 1.02, h - r * 2.4), (r * 0.9, h - r * 2.1), (r * 1.4, h - r * 1.0)], seg)
        self.box(base, x - r * 1.6, x + r * 1.6, y - r * 1.6, y + r * 1.6, z1 - r, z1, bev=0.0)

    def rail(self, pts, z, m="Iron", top=None, h=1.05, style="bars", closed=False, step=0.3):
        """A balustrade along plan points at floor height z: bars, lattice, turned, or hoops."""
        if self.flat: return
        n = len(pts)
        for i in range(n if closed else n - 1):
            a, b = Vector((*pts[i], z)), Vector((*pts[(i + 1) % n], z))
            L = (b - a).length
            if L < 0.05: continue
            e = (b - a) / L
            self.beam(top or m, a + Z * h, b + Z * h, 0.1, 0.07)
            self.beam(m, a + Z * 0.12, b + Z * 0.12, 0.05)
            k = max(1, int(L / 1.6))
            for j in range(k + 1):
                p = a + e * (L * j / k)
                self.post(m, p, 0.07, h)
            if style == "bars":
                k = max(1, int(L / step))
                for j in range(1, k): self.post(m, a + e * (L * j / k) + Z * 0.12, 0.038, h - 0.14, 3)
            elif style == "lattice":
                k = max(1, int(round(L / 0.8)))
                for j in range(k):
                    p, q = a + e * (L * j / k), a + e * (L * (j + 1) / k)
                    c = (p + q) / 2 + Z * (h * 0.56)
                    self.beam(m, p + Z * 0.14, q + Z * (h - 0.05), 0.04)
                    self.beam(m, p + Z * (h - 0.05), q + Z * 0.14, 0.04)
                    self.beam(m, c - e * 0.17, c + e * 0.17, 0.05, 0.3)
            elif style == "turned":
                k = max(1, int(round(L / 0.34)))
                for j in range(k):
                    p = a + e * (L * (j + 0.5) / k)
                    self.lathe(m, p, [(0.05, 0.12), (0.1, 0.34), (0.045, 0.66), (0.075, h - 0.04)], 5)
            elif style == "pv":                         # solar glass panels between the posts
                k = max(1, int(L / 1.6))
                s = e.cross(Z) * 0.02
                for j in range(k):
                    p, q = a + e * (L * j / k + 0.09), a + e * (L * (j + 1) / k - 0.09)
                    for m2, sg in (("Solar" if j % 2 else "SolarLt", 1), ("GlassDim", -1)):
                        self.poly(m2, [p + s * sg + Z * 0.2, q + s * sg + Z * 0.2, q + s * sg + Z * (h - 0.1), p + s * sg + Z * (h - 0.1)], s * sg)
                    self.beam(m, (p + q) / 2 + Z * 0.2, (p + q) / 2 + Z * (h - 0.1), 0.05)
            elif style == "hoops":
                k = max(1, int(round(L / 0.62)))
                for j in range(k):
                    p, q = a + e * (L * j / k), a + e * (L * (j + 1) / k)
                    self.tube(m, [lerp(p, q, 0.5 - 0.5 * math.cos(PI * t / 5)) + Z * (0.14 + (h - 0.22) * math.sin(PI * t / 5))
                                  for t in range(6)], 0.025, 3, caps=False)

    def post(self, m, p, w, h, seg=4):
        p = Vector(p)
        q = [Vector((w / 2 * math.cos(2 * PI * (k + 0.5) / seg), w / 2 * math.sin(2 * PI * (k + 0.5) / seg), 0)) * 1.414 for k in range(seg)]
        for k in range(seg):
            a, b = q[k], q[(k + 1) % seg]
            self.poly(m, [p + a, p + b, p + b + Z * h, p + a + Z * h], a + b)

    def balcony(self, face, u0, u1, v, depth=1.2, slab="Stone", rail="Iron", style="bars", top=None, brackets="Stone", plants=True,
                planter="Timber"):
        """A slab on brackets with a rail, planting along its front."""
        face.box(slab, u0, u1, v - 0.24, v, 0, depth, bev=0.05)
        if brackets:
            k = max(2, int(round((u1 - u0) / 2.0)) + 1)
            self.brackets(brackets, face, v - 0.24, [lerp(u0 + 0.25, u1 - 0.25, i / (k - 1)) for i in range(k)], depth * 0.8, 0.62)
        e = 0.09
        ps = [face.p(u0 + e, 0, 0), face.p(u0 + e, 0, depth - e), face.p(u1 - e, 0, depth - e), face.p(u1 - e, 0, 0)]
        self.rail([(p.x, p.y) for p in ps], face.o.z + v, rail, top, 1.0, style)
        if plants:
            r = self.rnd
            a = lerp(u0, u1, r.uniform(0.05, 0.4))
            self.trough(face.sub(depth), a, min(u1 - 0.1, a + (u1 - u0) * r.uniform(0.45, 0.6)), v + 0.62, planter, depth=0.3)

    # ------------------------------------------------------------ roofs
    def tiled(self, m, rib, c, w, d, z, rise, inner=(0, 0), over=0.0, up=0.0, sag=0.35, step=0.44, under="Timber", thick=0.16,
              sides=(0, 1, 2, 3), hip="", nq=4, rw=0.1, rh=0.1, rafters=None):
        """A hipped tile roof (or a skirt round a wall, with inner = the wall's size): ribs of cover tiles, curved
        slope, corners turned up by `up`. inner = (0, len) gives a ridge along y."""
        cx, cy = c
        a, e = w / 2 + over, d / 2 + over
        ia, ie = inner[0] / 2, inner[1] / 2
        defs = [((cx, cy), (1, 0), (0, -1), a, ia, e, ie), ((cx, cy), (0, 1), (1, 0), e, ie, a, ia),
                ((cx, cy), (-1, 0), (0, 1), a, ia, e, ie), ((cx, cy), (0, -1), (-1, 0), e, ie, a, ia)]
        for si, (o, U, N, hw, iw, run0, run1) in enumerate(defs):
            if si not in sides: continue
            U, N, O = Vector((*U, 0)), Vector((*N, 0)), Vector((*o, 0))
            L = run0 - run1
            def S(x, q, dz=0.0):
                t = q / L
                half = lerp(hw, iw, t)
                k = 0 if half < 1e-6 else min(1, abs(x) / half)
                h = rise * lerp(t, t * t * (1.4 - 0.4 * t), sag) + up * k ** 4 * (1 - t) ** 2
                return O + U * x + N * (run0 - q) + Z * (z + h + dz)
            nx = 8
            nn = N * rise + Z * L
            for i in range(nx):
                for j in range(nq):
                    t0, t1 = j / nq, (j + 1) / nq
                    q = [S(lerp(-1, 1, (i + s) / nx) * lerp(hw, iw, t), L * t) for s, t in ((0, t0), (1, t0), (1, t1), (0, t1))]
                    if j == nq - 1 and iw < 1e-6: q = q[:3]
                    self.poly(m, q, nn)
                x0, x1 = lerp(-hw, hw, i / nx), lerp(-hw, hw, (i + 1) / nx)
                self.poly(under, [S(x0, 0), S(x1, 0), S(x1, 0, -thick), S(x0, 0, -thick)], N)
                if over > 0.05:                          # soffit: from the eave back to the wall line, where it meets the wall
                    kw = (hw - over) / hw
                    W0 = lambda x: O + U * (x * kw) + N * (run0 - over) + Z * (z - 0.04)
                    self.poly(under, [S(x0, 0, -thick), S(x1, 0, -thick), W0(x1), W0(x0)], -Z)
            if rafters and si < 2 and over > 0.6 and not self.flat:       # rafter ends under the eaves on the two sides people see
                k, kw = max(3, int(2 * (hw - over) / 0.85)), (hw - over) / hw
                for i in range(k + 1):
                    x = lerp(-hw + over, hw - over, i / k)
                    self.beam(rafters, O + U * x + N * (run0 - over) + Z * (z - 0.13), S(x / kw * 0.98, 0.12, -thick - 0.08), 0.13, 0.16)
            k = max(2, int(2 * hw / step)) if si < 2 and not self.flat else 0     # no cover tiles on the slopes facing away
            for i in range(k):
                x = lerp(-hw, hw, (i + 0.5) / k)
                qm = L if abs(x) <= iw else L * (hw - abs(x)) / (hw - iw)
                if qm < 0.25: continue
                ns = max(1, int(math.ceil(nq * qm / L)))
                prev = None
                for j in range(ns + 1):
                    q = qm * j / ns
                    cur = (S(x - rw, q, 0.005), S(x, q, rh), S(x + rw, q, 0.005))
                    if j == 0:
                        self.poly(rib, cur, N)
                    if prev:
                        self.poly(rib, [prev[0], cur[0], cur[1], prev[1]], nn - U * 3 * L)
                        self.poly(rib, [prev[1], cur[1], cur[2], prev[2]], nn + U * 3 * L)
                    prev = cur
            # hip roll on the right-hand edge of this side
            pts = [S(lerp(hw, iw, t / nq), L * t / nq, 0.07) for t in range(nq + 1)]
            self.tube(hip or rib, pts, 0.13, 5)
            if up:
                tip = pts[0]
                out = (N + U).normalized()
                self.tube(hip or rib, [tip, tip + out * 0.22 + Z * 0.14, tip + out * 0.34 + Z * 0.36], 0.12, 5, r1=0.04)
        if inner[0] == 0 or inner[1] == 0:
            top = z + rise + 0.08
            A, E = (Vector((cx - ia, cy, top)), Vector((cx + ia, cy, top))) if inner[1] == 0 else \
                   (Vector((cx, cy - ie, top)), Vector((cx, cy + ie, top)))
            if (E - A).length > 0.1: self.beam(hip or rib, A, E, 0.3, 0.32)

    def gable(self, m, rib, x0, x1, y0, y1, z, rise, axis="y", over=0.45, end="Cream", board="Timber", step=0.44, courses=0):
        """A pitched tile roof with its ridge along `axis`, gable walls in `end` and bargeboards."""
        if axis == "y":
            f = lambda s, t, h: Vector((s, t, h))
            a0, a1, b0, b1 = x0, x1, y0, y1
        else:
            f = lambda s, t, h: Vector((t, s, h))
            a0, a1, b0, b1 = y0, y1, x0, x1
        mid, hw = (a0 + a1) / 2, (a1 - a0) / 2
        sl = rise / hw
        for t, s in ((b0, -1), (b1, 1)):
            self.poly(end, [f(a0, t, z), f(a1, t, z), f(mid, t, z + rise)], f(0, s, 0))
        T0, T1 = b0 - over, b1 + over
        for s in (-1, 1):
            E = mid + s * (hw + over)
            ze = z - sl * over
            n = f(s * rise, 0, hw)
            up = 0.14
            self.poly(m, [f(E, T0, ze + up), f(E, T1, ze + up), f(mid, T1, z + rise + up), f(mid, T0, z + rise + up)], n)
            self.poly(board, [f(E, T0, ze), f(E, T1, ze), f(mid, T1, z + rise), f(mid, T0, z + rise)], -n)
            self.poly(board, [f(E, T0, ze), f(E, T1, ze), f(E, T1, ze + up), f(E, T0, ze + up)], f(s, 0, 0))
            for t, k in ((T0, -1), (T1, 1)):
                self.poly(board, [f(E, t, ze - 0.12), f(mid, t, z + rise - 0.12), f(mid, t, z + rise + up), f(E, t, ze + up)], f(0, k, 0))
            k = 0 if self.flat else max(2, int((T1 - T0) / step))
            for i in range(k):
                t = lerp(T0, T1, (i + 0.5) / k)
                a = [f(E, t - 0.1, ze + up), f(E, t, ze + up + 0.1), f(E, t + 0.1, ze + up)]
                c = [f(mid, t - 0.1, z + rise + up), f(mid, t, z + rise + up + 0.1), f(mid, t + 0.1, z + rise + up)]
                self.poly(rib, a, f(s, 0, 0))
                self.poly(rib, [a[0], c[0], c[1], a[1]], n * 1.0 - f(0, 3 * n.length, 0))
                self.poly(rib, [a[1], c[1], c[2], a[2]], n * 1.0 + f(0, 3 * n.length, 0))
        self.beam(rib, f(mid, T0, z + rise + 0.2), f(mid, T1, z + rise + 0.2), 0.3, 0.22)

    def deck(self, m, x0, x1, y0, y1, z):
        self.poly(m, [(x, y, z) for x, y in self.rect(x0, x1, y0, y1)], Z)

    def planks(self, mats, x0, x1, y0, y1, z, step=0.6, axis="x"):
        n = max(1, int(((y1 - y0) if axis == "x" else (x1 - x0)) / step))
        for i in range(n):
            m = self.rnd.choice(mats)
            if axis == "x":
                self.box(m, x0, x1, lerp(y0, y1, i / n) + 0.02, lerp(y0, y1, (i + 1) / n) - 0.02, z, z + 0.05, bottom=False)
            else:
                self.box(m, lerp(x0, x1, i / n) + 0.02, lerp(x0, x1, (i + 1) / n) - 0.02, y0, y1, z, z + 0.05, bottom=False)

    def parapet(self, m, x0, x1, y0, y1, z, h=0.9, coping="Stone", t=0.3):
        out, inn = self.rect(x0, x1, y0, y1), self.rect(x0 + t, x1 - t, y0 + t, y1 - t)
        for f in self.faces(out, z): f.rect(m, 0, f.w, 0, h)
        for f in self.faces(inn, z):
            self.poly(m, [f.p(0, 0), f.p(f.w, 0), f.p(f.w, h), f.p(0, h)], -f.n)
        self.sweep(coping, out, [(-t - 0.08, z + h), (0.1, z + h), (0.14, z + h + 0.05), (0.14, z + h + 0.16), (0.08, z + h + 0.2),
                                 (-t - 0.08, z + h + 0.2), (-t - 0.08, z + h)])

    # ------------------------------------------------------------ planting
    def blob(self, m, p, r, squash=0.85, jit=0.22):
        """One faceted clump of leaves (20 triangles), like the avenue trees."""
        rn, t = self.rnd, (1 + math.sqrt(5)) / 2
        v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
        f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
             (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        a = rn.uniform(0, 2 * PI)
        c, s = math.cos(a), math.sin(a)
        q = []
        for x, y, zz in v:
            k = r / 1.9 * rn.uniform(1 - jit, 1 + jit)
            q.append(Vector(p) + Vector(((x * c - y * s) * k, (x * s + y * c) * k, zz * k * squash)))
        self.convex(m, q, f)

    def leaves(self): return self.rnd.choice(("LeafA", "LeafB", "LeafC", "LeafA", "LeafB"))

    def bush(self, p, r, flowers=None):
        x, y, z = p
        rn = self.rnd
        self.blob(self.leaves(), (x, y, z + r * 0.45), r)
        for _ in range(2):
            a = rn.uniform(0, 2 * PI)
            m = rn.choice(flowers) if flowers and rn.random() < 0.6 else self.leaves()
            self.blob(m, (x + math.cos(a) * r * 0.6, y + math.sin(a) * r * 0.6, z + r * rn.uniform(0.3, 0.75)), r * rn.uniform(0.4, 0.62))

    def strand(self, p, length, out=(0, 0, 0), size=0.17, mats=None):
        """A trailing vine: folded leaves down a thread."""
        if self.flat: return
        rn, p, o = self.rnd, Vector(p), Vector(out)
        k = max(2, int(length / (size * 1.5)))
        sw = rn.uniform(0, 6)
        for i in range(k):
            t = i / k
            c = p - Z * (length * t) + o * (0.12 * math.sin(sw + t * 5)) + Vector((0.1 * math.sin(sw * 2 + t * 7), 0.1 * math.cos(sw + t * 6), 0))
            s = size * (1.25 - 0.6 * t) * rn.uniform(0.8, 1.25)
            a = rn.uniform(0, 2 * PI)
            e, g = Vector((math.cos(a), math.sin(a), 0.3)) * s, Vector((-math.sin(a), math.cos(a), -0.2)) * s * 0.5
            v = [c + Z * s * 0.6, c - Z * s * 0.7, c + e, c - e, c + g, c - g]
            self.convex(rn.choice(mats) if mats else self.leaves(), v, [(0, 2, 4), (0, 4, 3), (0, 3, 5), (0, 5, 2), (1, 2, 4), (1, 4, 3), (1, 3, 5), (1, 5, 2)])

    def trough(self, face, u0, u1, v, m="Timber", depth=0.36, h=0.34, flowers=("BlossomP", "BlossomY", "BlossomL"), trail=True):
        """A planted trough hung on a wall or rail."""
        if self.flat: return
        rn = self.rnd
        face.box(m, u0, u1, v - h, v, 0, depth, bev=0.03, skip="t", back=True)
        face.b.poly("Soil", [face.p(u0, v - 0.05, 0), face.p(u1, v - 0.05, 0), face.p(u1, v - 0.05, depth), face.p(u0, v - 0.05, depth)], Z)
        k = max(2, int((u1 - u0) / 0.42))
        for i in range(k):
            p = face.p(lerp(u0, u1, (i + 0.5) / k), v - 0.02, depth * 0.55)
            m2 = rn.choice(flowers) if rn.random() < 0.38 else self.leaves()
            self.blob(m2, p + Z * 0.1, rn.uniform(0.2, 0.34))
        if trail:
            for i in range(max(1, int((u1 - u0) / 0.55))):
                if rn.random() < 0.75:
                    self.strand(face.p(rn.uniform(u0 + 0.05, u1 - 0.05), v, depth + 0.05), rn.uniform(0.4, 1.25), face.n)

    def tree(self, p, s=1.0, kind="round", leaf=None):
        rn = self.rnd
        p = Vector(p)
        if kind == "cypress":
            self.tube("TimberDk", [p, p + Z * 0.7 * s], 0.09 * s, 5)
            for i in range(5):
                self.blob(rn.choice(("LeafC", "LeafC", "LeafB")), p + Z * s * (0.9 + i * 0.72), s * (0.62 - 0.095 * i), squash=1.25, jit=0.15)
            return
        if kind == "palm":
            lean = Vector((rn.uniform(-0.4, 0.4), rn.uniform(-0.4, 0.4), 0)) * s
            top = p + lean + Z * 3.4 * s
            self.tube("TimberLt", [p, p + lean * 0.25 + Z * 1.6 * s, top], 0.17 * s, 6, r1=0.1 * s)
            for i in range(9):
                a = 2 * PI * i / 9 + rn.uniform(-0.2, 0.2)
                d, q = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
                L = s * rn.uniform(1.5, 2.0)
                sp = [top + d * L * t + Z * L * (0.62 * t - 0.95 * t * t) for t in (0, 0.3, 0.6, 0.85, 1.0)]
                wd = [0.06, 0.26, 0.24, 0.13, 0.0]
                m = rn.choice(("LeafA", "LeafB", "LeafC"))
                for j in range(4):
                    for sg in (-1, 1):
                        f = [sp[j], sp[j + 1], sp[j + 1] + q * sg * wd[j + 1] * s - Z * wd[j + 1] * 0.5 * s, sp[j] + q * sg * wd[j] * s - Z * wd[j] * 0.5 * s]
                        if wd[j + 1] == 0: f = [f[0], f[1], f[3]]
                        self.poly(m, f, Z)
                        self.poly(m, [v - Z * 0.02 for v in f], -Z)
            return
        if kind == "bamboo":
            for i in range(7):
                q = p + Vector((rn.uniform(-0.5, 0.5), rn.uniform(-0.5, 0.5), 0)) * s
                h = s * rn.uniform(2.6, 4.2)
                t = q + Vector((rn.uniform(-0.4, 0.4), rn.uniform(-0.4, 0.4), h))
                self.tube("LeafB", [q, lerp(q, t, 0.55), t], 0.045, 4)
                for j in range(4):
                    self.blob(rn.choice(("LeafA", "LeafB")), lerp(q, t, rn.uniform(0.5, 1.0)) + Vector((rn.uniform(-0.2, 0.2), rn.uniform(-0.2, 0.2), 0)), 0.36 * s, squash=0.55, jit=0.35)
            return
        th = 1.35 * s
        fork = p + Z * th
        self.tube("TimberDk", [p, p + Vector((0.06 * s, 0, th * 0.5)), fork], 0.15 * s, 6, r1=0.1 * s)
        mats = leaf or ("LeafA", "LeafB")
        k = 5
        a0 = rn.uniform(0, 6)
        for i in range(k):
            a = a0 + 2 * PI * i / k
            q = fork + Vector((math.cos(a) * 0.72 * s, math.sin(a) * 0.72 * s, rn.uniform(0.35, 0.85) * s))
            self.tube("TimberDk", [fork - Z * 0.1, q], 0.07 * s, 4, caps=False, r1=0.03 * s)
            self.blob(rn.choice(mats), q + Z * 0.2 * s, rn.uniform(0.68, 0.9) * s)
        self.blob(mats[0], fork + Z * 1.45 * s, 0.95 * s)

    # ------------------------------------------------------------ fittings
    def solar(self, x0, x1, y0, y1, z, tilt=0.35, frame="Iron", post="Timber", cells=(4, 3), axis="y"):
        """A pergola of solar glass: cells in a frame, raised on posts, tilting up along axis."""
        def zz(x, y):
            return z + tilt * (((y - y0) / (y1 - y0)) if axis == "y" else ((x - x0) / (x1 - x0))) * ((y1 - y0) if axis == "y" else (x1 - x0))
        q = [Vector((x, y, zz(x, y))) for x, y in self.rect(x0, x1, y0, y1)]
        up = (q[1] - q[0]).cross(q[3] - q[0]).normalized()
        self.poly("TimberLt", [v - up * 0.05 for v in q], -Z)
        nx, ny = cells
        def P(a, b): return lerp(lerp(q[0], q[1], a), lerp(q[3], q[2], a), b)
        ga, gb = 0.08 / (x1 - x0), 0.08 / (y1 - y0)
        for i in range(nx):
            for j in range(ny):
                a0, a1, b0, b1 = i / nx + ga, (i + 1) / nx - ga, j / ny + gb, (j + 1) / ny - gb
                self.poly(self.rnd.choice(("Solar", "Solar", "SolarLt")), [P(a0, b0) + up * 0.05, P(a1, b0) + up * 0.05, P(a1, b1) + up * 0.05, P(a0, b1) + up * 0.05], up)
        self.poly(frame, [v + up * 0.03 for v in q], up)
        for i in range(4): self.beam(frame, q[i], q[(i + 1) % 4], 0.12, 0.14)
        return q

    def string_lights(self, a, b, n=9, sag=0.8, m="Lantern", r=0.09):
        if self.flat: return
        a, b = Vector(a), Vector(b)
        pts = [lerp(a, b, i / n) - Z * sag * math.sin(PI * i / n) for i in range(n + 1)]
        self.tube("Iron", pts, 0.02, 3, caps=False)
        for p in pts[1:-1]: self.bulb(p - Z * 0.14, r, m)

    def bulb(self, p, r=0.1, m="Lantern"):
        if self.flat: return
        p = Vector(p)
        self.convex(m, [p + Z * r * 1.2, p - Z * r * 1.2] + [p + Vector((math.cos(k * PI / 2), math.sin(k * PI / 2), 0)) * r for k in range(4)],
                    [(0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 2), (1, 2, 3), (1, 3, 4), (1, 4, 5), (1, 5, 2)])

    def lantern(self, p, s=1.0, body="Lantern", cap="LacquerDk"):
        """A ribbed paper lantern hanging from p."""
        if self.flat: return
        x, y, z = p
        self.post("Iron", (x, y, z - 0.25 * s), 0.02, 0.25 * s, 3)
        self.lathe(cap, (x, y, z - 0.34 * s), [(0, 0.1 * s), (0.13 * s, 0.09 * s), (0.14 * s, 0)], 8)
        self.lathe(body, (x, y, z - 0.92 * s), [(0.13 * s, 0), (0.27 * s, 0.13 * s), (0.31 * s, 0.29 * s), (0.27 * s, 0.45 * s), (0.13 * s, 0.58 * s)], 8)
        self.lathe(cap, (x, y, z - 1.0 * s), [(0, 0), (0.13 * s, 0.0), (0.14 * s, 0.08 * s)], 8)
        self.post(cap, (x, y, z - 1.3 * s), 0.05 * s, 0.3 * s, 3)

    def turbine(self, p, h=2.4, r=0.6, m="White"):
        """A small vertical-axis wind turbine with three twisted blades."""
        p = Vector(p)
        self.tube("Iron", [p, p + Z * (h + 0.7)], 0.05, 5)
        for k in range(3):
            prev = None
            for i in range(7):
                a = 2 * PI * k / 3 + i / 6 * 1.7
                rr = r * math.sin(PI * (0.12 + 0.76 * i / 6))
                q = p + Vector((math.cos(a) * rr, math.sin(a) * rr, 0.5 + h * i / 6))
                t = Vector((-math.sin(a), math.cos(a), 0)) * 0.13
                if prev:
                    f = [prev[0] - prev[1], prev[0] + prev[1], q + t, q - t]
                    n = Vector((math.cos(a), math.sin(a), 0))
                    self.poly(m, f, n)
                    self.poly(m, [v - n * 0.02 for v in f], -n)
                prev = (q, t)

    def cistern(self, p, r=0.8, h=1.7, m="TimberLt", cap="Copper"):
        x, y, z = p
        for a in (0.785, 2.356, 3.927, 5.498):
            self.post("Iron", (x + math.cos(a) * r * 0.75, y + math.sin(a) * r * 0.75, z), 0.1, 0.8)
        self.lathe(m, (x, y, z + 0.8), [(0, 0), (r, 0), (r * 1.04, h * 0.5), (r, h)], 12)
        for t in (0.15, 0.5, 0.85): self.lathe("Iron", (x, y, z + 0.8 + h * t - 0.04), [(r * 1.0, 0), (r * 1.07, 0), (r * 1.07, 0.08), (r * 1.0, 0.08)], 12)
        self.lathe(cap, (x, y, z + 0.8 + h), [(r * 1.15, 0), (0, r * 0.6)], 12)

    def parasol(self, p, r=1.3, mats=("White", "Terra")):
        x, y, z = p
        self.post("TimberDk", p, 0.06, 2.3)
        for k in range(8):
            a, b = 2 * PI * k / 8, 2 * PI * (k + 1) / 8
            q = [Vector((x, y, z + 2.55)), Vector((x + r * math.cos(a), y + r * math.sin(a), z + 2.05)), Vector((x + r * math.cos(b), y + r * math.sin(b), z + 2.05))]
            self.poly(mats[k % 2], q, Z)
            self.poly(mats[k % 2], [v - Z * 0.03 for v in q], -Z)
        self.box("TimberLt", x - 0.45, x + 0.45, y - 0.45, y + 0.45, z + 0.68, z + 0.75)

    # ------------------------------------------------------------ output
    def triangles(self):
        return {k: sum(len(f) - 2 for f in p["f"]) for k, p in self.parts.items() if p["f"]}

    def to_objects(self, bpy, coll, mats):
        """Make one mesh object per part in collection `coll`. mats: {kit name: material}."""
        import bmesh
        out = []
        for name, p in self.parts.items():
            if not p["f"]: continue
            me = bpy.data.meshes.new(f"{self.name}_{name}")
            s = self.side
            me.from_pydata([(v.x * s, v.y, v.z) for v in p["v"]], [], [f if s > 0 else f[::-1] for f in p["f"]])
            names = sorted(set(p["m"]))
            for n in names: me.materials.append(mats[n])
            idx = {n: i for i, n in enumerate(names)}
            me.polygons.foreach_set("material_index", [idx[m] for m in p["m"]])
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
            bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4)
            # sharp edges split: each face group keeps its own baked shade (the export averages it per vertex)
            bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(30)])
            bm.to_mesh(me)
            bm.free()
            me.validate()
            ob = bpy.data.objects.new(me.name, me)
            coll.objects.link(ob)
            out.append(ob)
        return out


class Shell(Building):
    """The same design as a plain body for far off: its windows, trim, rails and small planting are left to the picture."""
    flat = True
