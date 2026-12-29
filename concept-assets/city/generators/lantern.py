"""The Lantern: the city's heart at the end of the avenue, 2.4 km from the camera and 500 m tall.

It is working infrastructure treated as a landmark (docs/superpowers/specs/2026-10-24-old-town-design.md): a public hall at
its foot, three blocks of archive and compute behind cooling slots, the glass heart where the current runs, and a crown of
radiator blades under a mast. Eight ribs root in the square and turn, without a break, up the storeys and round the heart as
its cage. One garden terrace winds from the hall's roof to the sky garden under the heart.

mid_buildings.py builds the file (`-- LANTERN_tower`), so this has its kit, its colours and its rules. The origin is the
square's centre at ground level; the camera is to -y. On the page a pixel is about a metre here: nothing thinner than that.
The heart is a part of its own (HEART): export_hero.py keeps it apart, and the page runs the current inside it and moves the
tide rings along the ribs (src/lib/city/lanternBeam.ts, tideRings.ts).
"""
import math

from mathutils import Vector

import building_kit as bk
from building_kit import PI, Opening, Z, lerp

NAME = "LANTERN_tower"
HEART = "heart"
AT = (0.0, 1168.0, 84.0)                 # the square's centre in the world
H0, H1 = 200.0, 400.0                    # the heart's foot and top: citygen.js has the same numbers
PLAN_H, H = 500.0, 530.0                 # citygen's height, and with this mast
N = 8                                    # ribs
TWIST = 2 * PI / N * 2.5                 # how far they turn from the hall's roof to the crown
# The ribs' outer line, (height, radius): roots, then one long taper from the sky garden up
LINE = ((0, 62), (10, 53), (24, 46), (45, 41), (80, 37.5), (120, 36.5), (165, 38), (200, 40.5), (235, 41), (280, 39.6),
        (325, 37), (365, 34), (400, 31), (432, 28.6))
GLASS = 30.0, 24.4                       # the heart's radius at its foot and top
BLOCKS = (64.0, 112.0), (118.0, 154.0), (160.0, 185.0)     # each shorter than the one under it


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def line(z):
    """Radius of the ribs' outer face at height z: a smooth curve through LINE."""
    z = min(max(z, LINE[0][0]), LINE[-1][0])
    k = next(i for i in range(len(LINE) - 1) if z <= LINE[i + 1][0])
    p = [LINE[min(max(j, 0), len(LINE) - 1)] for j in (k - 1, k, k + 1, k + 2)]
    h = p[2][0] - p[1][0]
    m = [(p[j + 1][1] - p[j - 1][1]) / max(p[j + 1][0] - p[j - 1][0], 1e-6) * h for j in (1, 2)]
    t = (z - p[1][0]) / h
    return ((2 * t ** 3 - 3 * t * t + 1) * p[1][1] + (t ** 3 - 2 * t * t + t) * m[0] + (3 * t * t - 2 * t ** 3) * p[2][1] + (t ** 3 - t * t) * m[1])


def ray(a): return Vector((math.cos(a), math.sin(a), 0))
def side(a): return Vector((-math.sin(a), math.cos(a), 0))
def bay(k): return -PI / 2 + 2 * PI * k / N            # bay 0 faces the avenue


def turn(z): return TWIST * max(z - 38, 0) ** 2 / (max(z - 38, 0) + 30) / 364     # none in the hall, then steady


def ngon(r, n=N, rot=None):
    rot = -PI / 2 - PI / n if rot is None else rot
    return [(r * math.cos(rot + 2 * PI * i / n), r * math.sin(rot + 2 * PI * i / n)) for i in range(n)]


def rib(b, k):
    """One rib from the square to the crown, pale, dark behind, and a vein of light down its face."""
    zs = [0, 5, 12, 20, 30, 42, 61, 80, 105, 135, 165, 185, 200, 215, 232, 250, 268, 286, 304, 322, 340, 358, 376, 392, 404, 418, 432]
    L, R, LI, RI, D, VL, VR = [], [], [], [], [], [], []
    for z in zs:
        a = bay(k + 0.5) + turn(z)
        d, t = ray(a), side(a)
        w = 2.4 + 2.6 * (1 - smooth(z / 60)) - 0.3 * smooth((z - 380) / 50)
        deep = 4.6 + 6 * (1 - smooth(z / 50))
        r = line(z)
        p = d * r + Z * z
        L.append(p - t * w - d * 0.9); R.append(p + t * w - d * 0.9)
        LI.append(d * (r - deep) + Z * z - t * w * 0.8); RI.append(d * (r - deep) + Z * z + t * w * 0.8)
        VL.append(p - t * 0.75); VR.append(p + t * 0.75)
        D.append(d)
    side_n = [side(bay(k + 0.5) + turn(z)) for z in zs]
    b.strip("White", L, VL, D); b.strip("White", VR, R, D)
    v = 6                                                                # the vein starts at the terrace over the hall
    b.strip("White", VL[:v + 1], VR[:v + 1], D); b.strip("Vein", VL[v:], VR[v:], D[v:])
    b.strip("White", L, LI, [-n for n in side_n]); b.strip("White", R, RI, side_n)
    b.strip("TealDk", LI, RI, [-d for d in D])


def fringe(b, at, n, z, h, spill, wide=2.6, least=0.1):
    """A bank of leaves on a ledge, its hanging edge uneven but unbroken. at(i, out): the plan point i of n, `out` past the
    ledge's edge; z may be a function of i. Returns nothing; 6 triangles a step."""
    rn = b.rnd
    zz = z if callable(z) else lambda i: z
    long, rows = max(0.5, least), []
    for i in range(n + 1):
        long = min(max(long + rn.uniform(-0.45, 0.45), least), 1.0)
        e = h * rn.uniform(0.6, 1.3)
        rows.append((at(i, -wide) + Z * zz(i), at(i, -wide * 0.45) + Z * (zz(i) + e), at(i, 0.5) + Z * (zz(i) + e * 0.45), at(i, 0.8) + Z * (zz(i) - spill * long)))
    if (at(0, 0) - at(n, 0)).length < 1e-6: rows[-1] = rows[0]
    for i, (p, q) in enumerate(zip(rows, rows[1:])):
        out = at(i, 1) - at(i, 0)
        b.poly("LeafA", [p[0], q[0], q[1], p[1]], Z - out)
        b.poly("LeafB" if rn.random() < 0.9 else "LeafA", [p[1], q[1], q[2], p[2]], Z + out * 0.5)
        b.poly("LeafA", [p[2], q[2], q[3], p[3]], out)


def ring(r, n): return lambda i, out: ray(2 * PI * (i % n) / n) * (r + out)


def grove(b, r, z, n, lo, hi, a0=0.0):
    """Rounded trees round a terrace, big and small by turns, every fifth in blossom."""
    for i in range(n):
        a, h = a0 + 2 * PI * (i + b.rnd.uniform(-0.15, 0.15)) / n, lerp(lo, hi, 0.75 if i % 2 else 0.25) * b.rnd.uniform(0.88, 1.12)
        crown_tree(b, ray(a) * r + Z * z, h, "BlossomP" if i % 5 == 2 else ("LeafA", "LeafB", "LeafC")[i % 3])


def crown_tree(b, p, h, m):
    b.post("TimberDk", p, 0.8, h * 0.45, 3)
    b.blob(m, p + Z * h * 0.62, h * 0.4, squash=0.85, jit=0.14)


def hall(b):
    """The great hall: a wide glazed bay between every two roots, open to the square, under two planted terraces."""
    b.lathe("Stone", (0, 0, 0), [(56, 0), (56, 1.4), (50, 1.4), (50, 3.0), (34, 3.0)], 32)
    r, top = 38.0, 42.0
    for f in b.faces(ngon(r)):
        c, w = f.w / 2, 23.0
        o = Opening(c, w, 3.0, 35.0)
        f.wall("White", 0, f.w, 0, top, [o], reveal=8.0)
        for m, v0, v1 in (("Room", 3.0, 12.0), ("HallLt", 12.0, 20.0), ("Hall", 20.0, 35.0)):      # warm at the floor, dim in the vault
            f.rect(m, o.u0, o.u1, v0, v1, -8.0)
        f.rect("WinWarm", o.u0, o.u1, 19.4, 33.6, -2.2)                  # glass above; below it the hall stands open
        f.box("White", o.u0, o.u1, 17.0, 19.4, -8.0, -1.2)
        f.box("Brass", o.u0 - 1, o.u1 + 1, 33.4, 35.6, -1.0, 2.2)        # a canopy along the top
        for q in (1 / 3, 2 / 3):
            u = lerp(o.u0, o.u1, q)
            f.box("White", u - 0.7, u + 0.7, 3.0, 33.4, -3.4, -1.4)
    b.lathe("White", (0, 0, 0), [(37.5, 40.5), (45, 43.0), (45.4, 45.6), (30, 45.6)], 32)
    b.lathe("Turf", (0, 0, 0), [(45.0, 45.7), (30, 45.7)], 32)
    fringe(b, ring(45.0, 56), 56, 45.6, 2.6, 5.0)
    grove(b, 40.6, 45.6, 22, 8, 13)
    for f in b.faces(ngon(34.0, 24, 0), 45.6):
        f.rect(b.rnd.choice(("WinWarm", "WinWarm", "GlassDim")), 0, f.w, 0, 13)
        f.box("White", -0.8, 0.8, 0, 13, 0, 1.2)
    b.lathe("White", (0, 0, 0), [(34, 57.5), (38.6, 59.4), (39.0, 61.6), (30, 61.6)], 32)


def block(b, z0, z1, n=32):
    """A block of archive and compute: tall cooling slots between piers, one in four carrying the current, under a gallery of
    lit rooms and a gilded cornice; plants on its roof."""
    r = lambda z: line(z) - 3.4
    top = z1 - 7.5
    lit = 2 + 2 * (len(BLOCKS) - 1 - [z for z, _ in BLOCKS].index(z0))   # every 2nd slot at the top, then every 4th, every 6th
    b.lathe("White", (0, 0, 0), [(r(z0) + 1.2, z0), (r(z0) + 1.2, z0 + 2.4), (r(z0) - 2.6, z0 + 3.0)], n)
    for k in range(n):
        a = 2 * PI * k / n
        half = 2 * PI / n / 2
        kind = "Vein" if k % lit == 1 else ("Slate", "TealDk", "Slate")[k % 3]
        P = lambda e, z, deep: ray(a + e * half) * (r(z) - deep) + Z * z
        zs = (z0 + 2.4, (z0 + top) / 2, top)
        for za, zb in zip(zs, zs[1:]):
            b.poly("Fin", [P(0.7, za, 0), P(1.3, za, 0), P(1.3, zb, 0), P(0.7, zb, 0)], ray(a + half))
            for s in (-1, 1): b.poly("Fin", [P(s * 0.7, za, 0), P(s * 0.7, za, 3), P(s * 0.7, zb, 3), P(s * 0.7, zb, 0)], side(a) * -s)
            b.poly(kind, [P(-0.7, za, 3), P(0.7, za, 3), P(0.7, zb, 3), P(-0.7, zb, 3)], ray(a))
        b.poly(b.rnd.choice(("WinWarm", "WinWarm", "WinWarm", "GlassDim")), [P(-1, top + 1.6, 1.8), P(1, top + 1.6, 1.8), P(1, z1 - 1.6, 1.8), P(-1, z1 - 1.6, 1.8)], ray(a))
    b.lathe("White", (0, 0, 0), [(r(top) - 3, top - 0.6), (r(top) + 0.8, top), (r(top) + 0.8, top + 1.4), (r(top) - 1.8, top + 1.8)], n)
    b.lathe("White", (0, 0, 0), [(r(z1) - 1.8, z1 - 1.8), (r(z1) + 1.2, z1 - 1.0)], n)
    b.lathe("Brass", (0, 0, 0), [(r(z1) + 1.2, z1 - 1.0), (r(z1) + 1.6, z1 + 0.8)], n)
    b.lathe("Turf", (0, 0, 0), [(r(z1) + 1.6, z1 + 0.8), (r(z1) - 6, z1 + 0.8)], n)
    if z1 < BLOCKS[-1][1]:
        fringe(b, ring(r(z1) + 2.4, 48), 48, z1 + 0.8, 3.4, 3.0)
        b.lathe("WinWarm", (0, 0, 0), [(r(z1) - 5, z1), (r(z1) - 5, z1 + 7)], n)


def walk(b, z0, z1, turns, a0):
    """The garden terrace: one ledge winding up outside the ribs from the hall's roof to the sky garden."""
    n, out = round(turns * 44), 7.0
    A = lambda i: a0 + 2 * PI * turns * i / n
    zz = lambda i: lerp(z0, z1, i / n)
    at = lambda i, e: ray(A(i)) * (line(zz(i)) + out + e)
    rows = [(at(i, -out - 3) + Z * zz(i), at(i, 0) + Z * zz(i), at(i, 0.3) + Z * (zz(i) - 2.6), at(i, -out - 3) + Z * (zz(i) - 5.2)) for i in range(n + 1)]
    for i, (p, q) in enumerate(zip(rows, rows[1:])):
        d = ray(A(i + 0.5))
        b.poly("Turf", [p[0], q[0], q[1], p[1]], Z)
        b.poly("White", [p[1], q[1], q[2], p[2]], d)
        b.poly("Shade", [p[2], q[2], q[3], p[3]], d * 0.3 - Z)
    for q, s in ((rows[0], -1), (rows[-1], 1)): b.poly("White", list(q), side(A(0 if s < 0 else n)) * s)
    fringe(b, lambda i, e: at(i, e - 1.2), n, zz, 2.2, -0.6, 3.0)        # low, behind the white edge
    for i in range(1, n, 2):
        crown_tree(b, at(i, -3.6) + Z * zz(i), b.rnd.uniform(8.5, 12.5), "BlossomP" if i % 14 == 5 else ("LeafA", "LeafB", "LeafC")[i // 2 % 3])


def collar(b, z, r0, r1, trees, below):
    """A ring that holds one end of the heart: a gilded lip and a sky garden. below: the profile of its underside."""
    b.lathe("White", (0, 0, z), below + [(r1, -2.4)], 32)
    b.lathe("Brass", (0, 0, z), [(r1, -2.4), (r1 + 0.9, -0.4), (r1 + 0.6, 1.0)], 32)
    b.lathe("Turf", (0, 0, z), [(r1 + 0.6, 1.0), (r0, 1.0)], 32)
    n = round(r1 * 1.4)
    fringe(b, ring(r1 + 1.8, n), n, z + 1.0, 2.6, 5.5, least=0.6)
    grove(b, r1 - 4.5, z + 1.0, trees, 8, 13, 0.1)


def heart(b):
    """The glass, drawn in towards its top like all the rest, and the sockets the current jumps between."""
    b.part(HEART)
    b.lathe("Heart", (0, 0, 0), [(lerp(*GLASS, t / 8), lerp(H0 + 1, H1 - 1, t / 8)) for t in range(9)], 40)
    b.part("sockets")
    for z, s, r in ((H0, 1, GLASS[0]), (H1, -1, GLASS[1])):
        b.lathe("White", (0, 0, z), [(r + 3, 0.8 * s), (r + 3, 5 * s), (r + 1.4, 6.5 * s)][::s], 40)
        b.lathe("Brass", (0, 0, z), [(r + 1.4, 6.5 * s), (r + 2.4, 7.0 * s), (r + 2.4, 9.4 * s), (r + 0.4, 10.0 * s)][::s], 40)


def fin(b, k, n, z):
    """One fin of the heat sink: set edge-on round the exchanger, upright, leaning a little the way the ribs turn, its top cut
    down towards the middle. Long and short by turns."""
    a0, high = bay(0.5) + turn(z) + 2 * PI * k / n, 45.0 if k % 2 == 0 else 33.0
    def at(r, v, s):
        a = a0 + 0.17 * v / 45.0
        return ray(a) * (r + 3.2 * v / 45.0) + side(a) * (s * 1.9) + Z * (z + 1.5 + v)
    q = (15.0, 0.0), (28.0, 0.0), (28.0, high), (24.5, high - 0.5), (15.0, high * 0.62)
    mid, body = side(a0 + 0.08), "White" if k % 2 == 0 else "Teal"       # the short ones dark, so the long ones stand apart
    for s in (-1, 1):
        b.poly(body, [at(28.0, 0, s), at(28.0, high, s), at(24.5, high - 0.5, s), at(15.0, high * 0.62, s)], mid * s)
        b.poly(body, [at(28.0, 0, s), at(15.0, high * 0.62, s), at(15.0, 0, s)], mid * s)
    for i, m in ((1, "VeinDk" if k % 2 == 0 else "Brass"), (2, "Brass"), (3, "Brass")):
        (r, v), (r2, v2) = q[i], q[i + 1]
        b.poly(m, [at(r, v, -1), at(r, v, 1), at(r2, v2, 1), at(r2, v2, -1)], ray(a0) * (v2 - v) - Z * (r2 - r))


def crown(b):
    """The radiator: sixteen fins round a dark exchanger, every second one carrying a rib on up; then the mast."""
    z = H1 + 34
    b.lathe("White", (0, 0, 0), [(24.5, H1 + 8), (24.5, H1 + 12)], 24)
    for k in range(24):                                                  # the pump floor under it, in tall lit slots
        a, half = 2 * PI * k / 24, PI / 24
        P = lambda e, v, r: ray(a + e * half) * r + Z * v
        b.poly("White", [P(0.5, H1 + 12, 24.5), P(1.5, H1 + 12, 24.5), P(1.5, z - 3, 25.5), P(0.5, z - 3, 25.5)], ray(a + half))
        b.poly("Vein" if k % 3 == 0 else "WinWarm", [P(-0.5, H1 + 12, 22), P(0.5, H1 + 12, 22), P(0.5, z - 3, 23), P(-0.5, z - 3, 23)], ray(a))
        for s in (-1, 1): b.poly("White", [P(s * 0.5, H1 + 12, 24.5), P(s * 0.5, H1 + 12, 22), P(s * 0.5, z - 3, 23), P(s * 0.5, z - 3, 25.5)], side(a) * -s)
    b.lathe("White", (0, 0, z), [(22, -3), (29.0, -1.4)], 32)
    b.lathe("Brass", (0, 0, z), [(29.0, -1.4), (30.2, 0.4), (29.4, 2.2)], 32)
    b.lathe("White", (0, 0, z), [(29.4, 2.2), (10, 4)], 32)
    for k in range(2 * N): fin(b, k, 2 * N, z)
    b.lathe("TealDk", (0, 0, z), [(14.0, 3), (13.0, 15), (8.0, 21), (3.0, 27)], 16)
    b.lathe("Brass", (0, 0, z), [(3.4, 26), (2.8, 56)], 8)
    b.lathe("Brass", (0, 0, z + 58), [(2.8, -2.4), (5.2, -1.0), (5.2, 1.0), (2.0, 2.2)], 12)
    b.lathe("Slate", (0, 0, z), [(2.0, 60), (1.4, H - z - 12)], 8)
    b.lathe("Flame", (0, 0, H - 12), [(1.4, 0), (1.3, 10.5), (0, 12)], 8)


def build(b):
    b.part("ribs")
    for k in range(N): rib(b, k)
    b.part("hall"); hall(b)
    inner = lambda z: line(z) - 3.0
    b.part("blocks")
    for z0, z1 in BLOCKS: block(b, z0, z1)
    b.part("walk"); walk(b, 60.5, H0 - 1.5, 1.35, -PI / 2 - 2.5)
    b.part("collars")
    collar(b, H0, GLASS[0], 44.0, 20, [(line(185) - 3.4, -15), (36.5, -11), (40.5, -6)])
    collar(b, H1 + 7, 24, 33.5, 14, [(GLASS[1] + 1, -8), (29, -6), (32, -3.6)])
    heart(b)
    b.part("crown"); crown(b)


# ---------------------------------------------------------------- the view to it
EYE = 0.0, -1220.0, 11.0
# (m beside the axis, height allowed), both at its distance. In front the way is clear to its foot; behind it the city closes up.
VALLEY = (0, 84), (46, 90), (50, 300), (70, 370), (96, 420), (130, 455), (190, 490), (320, 620)
BEHIND = (0, 300), (46, 315), (70, 370), (96, 420), (130, 455), (190, 490), (320, 620)


def highest(x0, x1, y):
    """How high a building between x0 and x1 at depth y may be, so that the city makes a valley with the Lantern in it."""
    k = (AT[1] - EYE[1]) / (y - EYE[1])
    e = 0.0 if x0 <= 0 <= x1 else min(abs(x0), abs(x1)) * k
    line = BEHIND if y > AT[1] + 60 else VALLEY
    for (a, za), (c, zc) in zip(line, line[1:]):
        if e <= c: return EYE[2] + (lerp(za, zc, (e - a) / (c - a)) - EYE[2]) / k
    return 1e9
