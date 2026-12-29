"""The skyline behind the avenue's roofs, reshaped for the view to the Lantern: used once by oneoff/link_lantern.py.

citygen gives Old Town its towers. Here, in the scene, those in front of and behind the Lantern come down so the city makes a
valley with it in the middle (lantern.highest), the rest grow into a close-packed business district, and many trade their
needles for plain flat office roofs; a few get a tilted solar roof, a garden dome or an open sky frame. Only NBHD_core_* meshes change; each keeps its place and plan.
"""
import math

from mathutils import Vector

import lantern
from building_kit import PI, Z, lerp

KINDS = ("flat", None, "flat", None, "solar", "flat", None, "flat", None, None, "flat", "frame")     # None keeps the tower's own top
IN_VIEW = ("flat", "flat", "solar", "flat", "flat", "flat", "dome")                                 # beside the Lantern: no masts
LOW = 60.0                               # m: anything lower is not a tower


def crown(b, kind, c, a, w, d, z):
    """A roof of that kind over a w x d plan turned by a, standing at c on height z."""
    u, v = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    o = Vector((c[0], c[1], z))
    P = lambda x, y, h: o + u * (x * w / 2) + v * (y * d / 2) + Z * h
    m = min(w, d)
    def slab(k, h0, h1, mat):
        q = [(-k, -k), (k, -k), (k, k), (-k, k)]
        for i in range(4):
            (x, y), (x2, y2) = q[i], q[(i + 1) % 4]
            b.poly(mat, [P(x, y, h0), P(x2, y2, h0), P(x2, y2, h1), P(x, y, h1)], u * ((x + x2) / 2 * w) + v * ((y + y2) / 2 * d))
        b.poly(mat, [P(x, y, h1) for x, y in q], Z)
        b.poly(mat, [P(x, y, h0) for x, y in q], -Z)
    flat = kind == "flat"
    slab(1.03 if flat else 1.08, -1.5, 1.5, "Shade" if flat else "White")
    if flat:                                                             # "Shade" and "Slate" take the tower's own trim and roof colour
        top, x = b.rnd.choice(("plain", "setback", "setback", "louvres", "lift", "lift")), b.rnd.choice((-0.4, 0.4))
        if top == "setback":                                             # a glazed floor or two set back under a flat roof
            up = b.rnd.choice((8.0, 12.0, 16.0))
            slab(0.84, 1.5, up, b.rnd.choice(("WinWarm", "GlassDim", "GlassDim", "GlassDim", "GlassDim")))
            slab(0.88, up, up + 2.4, "Shade")
        elif top == "louvres":                                           # a tall screen round the plant
            slab(0.9, 1.5, 9.0, "Slate")
            for i in range(-3, 4):
                for s in (-1, 1):
                    b.beam("Shade", P(i * 0.3, s * 0.92, 1.5), P(i * 0.3, s * 0.92, 10.5), 1.4)
        else:
            slab(0.93, 1.5, 3.4, "Slate")
        if top == "lift":                                                # the lift house, off to one side
            keep, o = o, o + u * (x * w / 2)
            slab(0.42, 3.4, b.rnd.choice((9.0, 13.0)), "Slate")
            o = keep
    elif kind == "dome":
        b.lathe("Copper", o + Z * 1.5, [(m * 0.44, 0), (m * 0.46, m * 0.14)], 12)
        b.lathe("TurqLt", o + Z * 1.5, [(m * 0.46, m * 0.14), (m * 0.42, m * 0.34), (m * 0.28, m * 0.52), (m * 0.1, m * 0.6)], 12)
        b.lathe("Brass", o + Z * (1.5 + m * 0.6), [(m * 0.1, 0), (m * 0.05, m * 0.12), (0, m * 0.34)], 8)
        for i in range(10):
            e = 2 * PI * i / 10
            b.tuft("LeafA" if i % 3 else "LeafB", o + (u * math.cos(e) * w * 0.48 + v * math.sin(e) * d * 0.48) + Z * 3.4, 4.2)
    elif kind == "solar":                                                # high at the back, its cells to the sun and the avenue
        up = max((u, -u, v, -v), key=lambda e: -e.y)                     # the side towards the camera is the low one
        hi = m * 0.3
        q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        f = lambda x, y: lerp(hi, 2.0, 0.5 + 0.5 * ((u * x + v * y).dot(up)))
        for i in range(4):
            (x, y), (x2, y2) = q[i], q[(i + 1) % 4]
            b.poly("Slate", [P(x, y, 1.5), P(x2, y2, 1.5), P(x2, y2, f(x2, y2)), P(x, y, f(x, y))], u * (x + x2) + v * (y + y2))
        n = 4
        for i in range(n):
            for j in range(n):
                g = 0.06
                cell = [(lerp(-1, 1, (i + s) / n), lerp(-1, 1, (j + t) / n)) for s, t in ((g, g), (1 - g, g), (1 - g, 1 - g), (g, 1 - g))]
                b.poly("Solar" if (i + j) % 2 else "SolarLt", [P(x, y, f(x, y) + 0.5) for x, y in cell], Z)
        b.poly("White", [P(x, y, f(x, y)) for x, y in q], Z)
    else:
        h = m * 0.62
        for x in (-0.9, 0, 0.9):
            for y in (-0.9, 0, 0.9):
                if x or y: b.beam("White", P(x, y, 1.5), P(x, y, h), 2.6)
        slab(1.0, h, h + 2.6, "White")
        slab(0.84, h + 2.6, h + 3.4, "Turf")
        for i in range(7):
            e = 2 * PI * i / 7
            b.tuft("LeafA" if i % 2 else "LeafC", P(0.55 * math.cos(e), 0.55 * math.sin(e), h + 6.5), 5.0)
        b.lathe("LeafB", P(0, 0, 1.5), [(m * 0.2, 0), (m * 0.3, m * 0.2), (m * 0.12, m * 0.42), (0, m * 0.46)], 7)


def plan_of(q):
    """(centre, angle, width, depth) of a piece's outline: the smallest box round its points."""
    p = [(x, y) for x, y, _ in q]
    best = None
    for k in range(36):
        a = PI / 2 * k / 36
        c, s = math.cos(a), math.sin(a)
        us, vs = [x * c + y * s for x, y in p], [y * c - x * s for x, y in p]
        w, d = max(us) - min(us), max(vs) - min(vs)
        if best is None or w * d < best[0]:
            mu, mv = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            best = w * d, (mu * c - mv * s, mu * s + mv * c), a, w, d
    return best[1:]


def stretch(x0, x1, y, foot, top, i, slim=False):
    """How much to scale tower i's height by: up to half as high again, in uneven steps, but never over lantern.highest.
    A slim one keeps its height: stretched, it looks like a chimney."""
    want = (1.0, 1.32, 1.12, 1.5, 1.2, 1.4, 1.06)[i * 5 % 7] if not slim else 1.0
    return min(want, max(0.12, (lantern.highest(x0, x1, y) - foot) / (top - foot)))


# The crests: new Atlantean tops for the towers most in view beside the Lantern (oneoff/link_tops.py, v12). The bodies stay
# the plain business towers they are. Each is one bold shape, read from two kilometres off, facing the avenue.
# {tower: (crest, how wide it is (m), how high the stage it stands on may be at most (m, world))}
CRESTS = {"NBHD_core_g_2_2": ("ribs", 44, 999), "NBHD_core_g_-1_-3": ("shell", 48, 360), "NBHD_core_q_8_9": ("moongate", 48, 999),
          "NBHD_core_g_1_-2": ("terraces", 48, 999), "NBHD_core_q_5_1": ("wave", 60, 999), "NBHD_core_q_0_5": ("sails", 42, 999)}


def crest(b, kind, size, c, a, w, d, z):
    """A crest of that kind, `size` m wide, on a w x d roof turned by a, at c on height z; it faces the camera (-y). The
    tower flares out under it like the capital of a column."""
    o = Vector((c[0], c[1], z + size * 0.22))
    u, v = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    if abs(u.x) < abs(v.x): u, v, w, d = v, -u, d, w
    if u.x < 0: u, v = -u, -v
    at = lambda x, y, h: o + u * x + v * y + Z * h

    def deck(k, h0, h1, mat):
        q = [(-w / 2 * k, -d / 2 * k), (w / 2 * k, -d / 2 * k), (w / 2 * k, d / 2 * k), (-w / 2 * k, d / 2 * k)]
        for i in range(4):
            (x, y), (x2, y2) = q[i], q[(i + 1) % 4]
            b.poly(mat, [at(x, y, h0), at(x2, y2, h0), at(x2, y2, h1), at(x, y, h1)], u * (x + x2) + v * (y + y2))
        b.poly(mat, [at(x, y, h1) for x, y in q], Z)

    def green(r, h, n, size=4.6):
        for i in range(n):
            e = 2 * PI * (i + 0.5) / n
            b.tuft(("LeafA", "LeafB", "LeafC")[i % 3], at(r * math.cos(e), r * math.sin(e), h), size)

    low, high = [(sx * w / 2, sy * d / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], []
    drop = size * 0.22
    m = w = d = size
    high = [(sx * m / 2, sy * m / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        (x, y), (x2, y2), (x3, y3), (x4, y4) = low[i], low[(i + 1) % 4], high[(i + 1) % 4], high[i]
        b.poly("White", [at(x, y, -drop - 1), at(x2, y2, -drop - 1), at(x3, y3, -2.0), at(x4, y4, -2.0)], u * (x + x2) + v * (y + y2) - Z * 0.1)
    deck(1.06, -2.0, 2.4, "White")
    deck(1.075, -0.9, 0.9, "Lantern")                                    # a warm line round the deck, so the crests show at night
    if kind == "shell":                                                  # a scallop standing on its hinge, ribs to the rim
        n, r, foot = 9, m * 0.72, 7.0
        deck(0.62, 2.4, foot, "GlassDim")
        rim = lambda i, k=1.0: (r * k * math.sin(lerp(-1.32, 1.32, i / n)), foot + r * k * math.cos(lerp(-1.32, 1.32, i / n)) * 1.02)
        for i in range(n):
            (x0, h0), (x1, h1), (xm, hm) = rim(i), rim(i + 1), rim(i + 0.5, 1.07)
            for s in (-1, 1):                                            # each rib swells towards the viewer and the rim
                e0, e1, em = at(x0, s * 2.0, h0), at(x1, s * 2.0, h1), at(xm, s * 6.0, hm)
                hub = at(0, s * 3.0, foot)
                b.poly("White" if i % 2 else "TurqLt", [hub, e0, em], v * s)
                b.poly("White" if i % 2 else "TurqLt", [hub, em, e1], v * s)
            b.poly("Brass", [at(x0, -2, h0), at(xm, -6, hm), at(xm, 6, hm), at(x0, 2, h0)], Z)
            b.poly("Brass", [at(xm, -6, hm), at(x1, -2, h1), at(x1, 2, h1), at(xm, 6, hm)], Z)
        b.lathe("Lantern", at(0, 0, 2.4), [(m * 0.17, 0), (m * 0.17, 5), (m * 0.1, 9), (0, 10)], 8)
        green(m * 0.46, 4.6, 10)
    elif kind == "moongate":                                             # a great ring on a roof garden, open to the sky
        R, r, n = m * 0.56, m * 0.37, 28
        h = R + 3.0
        ring = lambda k, q: (k * math.cos(2 * PI * q / n), h + k * math.sin(2 * PI * q / n))
        t = m * 0.2
        for q in range(n):
            for k, mat, sgn in ((R, "White", 1), (r, "Lantern", -1)):
                (x0, h0), (x1, h1) = ring(k, q), ring(k, q + 1)
                e = 2 * PI * (q + 0.5) / n
                b.poly(mat, [at(x0, -t / 2, h0), at(x1, -t / 2, h1), at(x1, t / 2, h1), at(x0, t / 2, h0)], (u * math.cos(e) + Z * math.sin(e)) * sgn)
            for s in (-1, 1):
                for ka, kb, mat in ((r, lerp(r, R, 0.28), "Brass"), (lerp(r, R, 0.28), R, "White" if q % 7 else "TurqLt")):
                    p = [ring(ka, q), ring(ka, q + 1), ring(kb, q + 1), ring(kb, q)]
                    b.poly(mat, [at(x, s * t / 2, y) for x, y in p], v * s)
        for s in (-1, 1):                                                # its feet
            b.poly("White", [at(s * R * 0.95, -t / 2, 2.4), at(s * R * 0.35, -t / 2, 2.4), at(s * R * 0.55, -t / 2, h - R * 0.75), at(s * R * 0.9, -t / 2, h - R * 0.35)], -v)
        green(m * 0.4, 5.0, 12, 5.4)
    elif kind == "terraces":                                             # round garden floors, each smaller, a glass dome on top
        h = 2.4
        for i, (k, up) in enumerate(((0.47, 11.0), (0.36, 10.0), (0.25, 9.0))):
            r = m * k
            b.lathe("WinWarm" if i == 1 else "GlassDim", at(0, 0, h), [(r * 0.86, 0), (r * 0.86, up)], 14)
            b.lathe("White", at(0, 0, h + up), [(r * 0.86, -1.6), (r * 1.12, -0.4), (r * 1.12, 1.6), (r * 0.98, 1.6), (0, 1.0)], 14)
            green(r * 1.0, h + up + 3.2, 12 - 3 * i, 4.4 - 0.5 * i)
            h += up + 1.0
        b.lathe("TurqLt", at(0, 0, h), [(m * 0.17, 0), (m * 0.175, m * 0.07), (m * 0.12, m * 0.19), (0, m * 0.25)], 12)
        b.lathe("Brass", at(0, 0, h + m * 0.24), [(m * 0.03, 0), (m * 0.045, m * 0.05), (0, m * 0.2)], 6)
    elif kind == "sails":                                                # three solar sails, bellied by the wind
        deck(0.8, 2.4, 6.0, "GlassDim")
        for i, (x0, tall, wide) in enumerate(((-0.42, 1.0, 0.5), (-0.1, 1.42, 0.56), (0.22, 0.86, 0.44))):
            y = (0.12, -0.05, -0.2)[i] * m
            n, H, W2 = 7, m * tall, m * wide
            edge = [(m * x0 + W2 * 0.0, 6.0 + H * k / n) for k in range(n + 1)]                 # the mast
            belly = [(m * x0 + W2 * math.sin(PI * (0.42 + 0.58 * k / n)) ** 0.8 if k < n else m * x0, 6.0 + H * k / n) for k in range(n + 1)]
            for k in range(n):
                for s in (-1, 1):
                    b.poly("SolarLt" if (k + i) % 2 else "Solar", [at(edge[k][0], y + s * 0.8, edge[k][1]), at(belly[k][0], y + s * 0.8 - m * 0.07, belly[k][1]),
                           at(belly[k + 1][0], y + s * 0.8 - m * 0.07, belly[k + 1][1]), at(edge[k + 1][0], y + s * 0.8, edge[k + 1][1])], v * s)
                b.beam("White", at(belly[k][0], y - m * 0.07, belly[k][1]), at(belly[k + 1][0], y - m * 0.07, belly[k + 1][1]), 2.2)
            b.beam("White", at(m * x0, y, 2.4), at(m * x0, y, 6.0 + H + m * 0.05), 2.8)
        green(m * 0.42, 8.0, 8)
    elif kind == "ribs":                                                 # an open onion dome of ribs round a glasshouse
        n, H, R = 10, m * 1.05, m * 0.5
        prof = [(0.86, 0.0), (1.0, 0.16), (1.02, 0.3), (0.86, 0.48), (0.55, 0.68), (0.24, 0.85), (0.07, 1.0)]
        b.lathe("White", at(0, 0, 2.4), [(R * 1.02, 0), (R * 1.02, 3.0), (R * 0.84, 3.0)], 16)
        for i in range(n):
            e = 2 * PI * i / n
            p = [at(R * k * math.cos(e), R * k * math.sin(e), 5.0 + H * h) for k, h in prof]
            for q0, q1 in zip(p, p[1:]): b.beam("White", q0, q1, 2.6, up=u * -math.sin(e) + v * math.cos(e))
        for k, h in ((1.02, 0.3), (0.55, 0.68)):
            b.lathe("Brass", at(0, 0, 5.0 + H * h), [(R * k - 1.0, -1.0), (R * k + 1.2, -1.0), (R * k + 1.2, 1.0), (R * k - 1.0, 1.0), (R * k - 1.0, -1.0)], 16)
        b.lathe("WinWarm", at(0, 0, 5.0), [(R * 0.62, 0), (R * 0.66, H * 0.2), (R * 0.5, H * 0.42), (R * 0.2, H * 0.58), (0, H * 0.62)], 10)
        b.lathe("Brass", at(0, 0, 5.0 + H * 0.98), [(R * 0.1, 0), (R * 0.16, H * 0.06), (R * 0.05, H * 0.12), (0, H * 0.3)], 8)
        green(R * 0.86, 7.0, 10)
    elif kind == "wave":                                                 # a roof that rears up and curls like a breaking wave
        s = m / 82
        back = [(-52, 2), (-44, 8), (-30, 14), (-12, 24), (4, 40), (16, 55), (30, 62), (43, 58), (50, 46), (48, 34), (40, 28)]
        face = [(40, 28), (43, 38), (38, 48), (28, 49), (20, 40), (16, 26), (20, 12), (34, 5), (52, 2)]
        depth = d * 0.42
        line = [(x * s * 0.84, 2.4 + h * s) for x, h in back + face[1:]]
        foot = 2.4
        for (x, h), (x2, h2) in zip(line, line[1:]):                     # the skin, front to back
            i = line.index((x, h))
            up = u * -(h2 - h) + Z * (x2 - x)
            mat = "White" if 5 <= i <= 9 else "TurqLt" if i < 5 else "Turq"
            b.poly(mat, [at(x, -depth, h), at(x2, -depth, h2), at(x2, depth, h2), at(x, depth, h)], up)
        k = len(back)
        inner = [(x * s * 0.84, 2.4 + h * s) for x, h in face]
        outer = line[:k]
        for sd in (-1, 1):                                               # its two ends, strips between back and face
            y = sd * depth
            A, B = outer[::-1], inner
            for i in range(max(len(A), len(B)) - 1):
                a0, a1 = A[min(i, len(A) - 1)], A[min(i + 1, len(A) - 1)]
                b0, b1 = B[min(i, len(B) - 1)], B[min(i + 1, len(B) - 1)]
                if a0 != a1: b.poly("White" if i < 3 else "Turq", [at(a0[0], y, a0[1]), at(a1[0], y, a1[1]), at(b0[0], y, b0[1])], v * sd)
                if b0 != b1: b.poly("White" if i < 3 else "Turq", [at(a1[0], y, a1[1]), at(b1[0], y, b1[1]), at(b0[0], y, b0[1])], v * sd)
        green(m * 0.44, 4.6, 8)
