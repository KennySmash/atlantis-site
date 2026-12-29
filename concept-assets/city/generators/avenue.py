"""The hero avenue's street furniture and its tram, modelled with building_kit and written by front_buildings.py.

Unlike the houses these are in world coordinates (their empties in the scene stand at the origin): x = 0 is the avenue's
axis, y runs from the plaza (-1190) up towards the city, and ground(y) is the paving's height.

avenue_dressing   the grassed tram track down the middle with its flower edges, kerbs, crossings, beds between the
                  street trees, market kiosks, the tram stop, the lifts up to the raised walkways
avenue_tram       the tram, at the stop; the export keeps it apart (HERO_tram_*) and the page drives it
"""
import math

from mathutils import Vector

from building_kit import lerp, Z
from well import shrub

Y0, Y1 = -1186.0, -960.0                 # the dressed stretch
CROSS = ((-1163.0, 5.0), (-1086.0, 5.0), (-1010.0, 5.0))      # crossings: (middle y, width)
STOP_Y, STOP_L = -1108.0, 11.0           # the tram stop
CLOSE = -1158.0                          # up to this y the camera comes near enough to see leaves: shrubs there, plain clumps beyond
TRACK, KERB, BED = 2.2, 13.6, 17.2       # x of the track's edge, the road's kerb, the pavement's edge
KIOSKS = ((-1, -1174.3, "Coral"), (-1, -1152.8, "Turq"), (-1, -1122.4, "Ochre"), (-1, -1067.5, "Rose"),
          (1, -1173.0, "Teal"), (1, -1150.2, "Rose"), (1, -1109.0, "Indigo"), (1, -1084.5, "Coral"))
LIFT = (21.1, 24.7, -1155.1, -1152.3)    # x and y of the walkway lifts (the export drops the plain shafts there: LIFT_BOX)


def ground(y):
    return 9.29 + (y + 1172.0) * 0.02103


def gaps(y0, y1, holes):
    """The stretches of y0..y1 left by the holes (middle, width)."""
    out, a = [], y0
    for m, w in sorted(holes):
        if m - w / 2 > a: out.append((a, min(m - w / 2, y1)))
        a = max(a, m + w / 2)
    if a < y1: out.append((a, y1))
    return [(p, q) for p, q in out if q - p > 0.3]


def slab(b, m, x0, x1, y0, y1, h0, h1, step=30.0):
    """A long block following the avenue's slope: h0..h1 above the paving."""
    n = max(1, math.ceil((y1 - y0) / step))
    for i in range(n):
        a, c = lerp(y0, y1, i / n), lerp(y0, y1, (i + 1) / n)
        v = [(x, y, ground(y) + h) for h in (h0, h1) for x, y in ((x0, a), (x1, a), (x1, c), (x0, c))]
        f = [(4, 5, 6, 7), (1, 2, 6, 5), (3, 0, 4, 7)] + ([(0, 1, 5, 4)] if i == 0 else []) + ([(2, 3, 7, 6)] if i == n - 1 else [])
        b.convex(m, v, f)


def kiosk(b, sg, y, col):
    """A market stand between two street trees: counter towards the road, striped awning, lit inside, solar roof."""
    z, xi, xo = ground(y), 14.35, 16.55                                 # road side and pavement side
    X = lambda x: sg * x
    def bx(m, x0, x1, y0, y1, z0, z1, bev=0.0): b.box(m, *sorted((X(x0), X(x1))), y0, y1, z + z0, z + z1, bev=bev)
    y0, y1 = y - 1.6, y + 1.6
    bx("StoneDk", xi - 0.08, xo + 0.08, y0 - 0.08, y1 + 0.08, -0.1, 0.14, 0.03)
    for x in (xi, xo):
        for q in (y0, y1): bx("TimberDk", x - 0.07, x + 0.07, q - 0.07, q + 0.07, 0.14, 2.5)
    bx("Room", xi + 0.15, xo - 0.15, y0 + 0.12, y1 - 0.12, 0.98, 2.38)                       # the lit inside, seen past the goods
    bx("Timber", xi - 0.1, xo + 0.05, y0 - 0.02, y1 + 0.02, 0.14, 0.92, 0.03)
    bx("TimberLt", xi - 0.28, xo + 0.1, y0 - 0.16, y1 + 0.16, 0.92, 1.0, 0.02)
    for i in range(6):                                                  # boards of the front, and crates of fruit on the counter
        q = lerp(y0, y1, (i + 0.5) / 6)
        bx("TimberLt" if i % 2 else col, xi - 0.13, xi - 0.1, q - 0.24, q + 0.24, 0.22, 0.86)
        b.blob(("BlossomY", "Coral", "LeafB", "BlossomP")[i % 4], (X(xi - 0.05), q, z + 1.12), 0.21, squash=0.7, jit=0.1)
    for x in (xi + 0.35, xi + 1.05, xi + 1.75): b.blob(("Coral", "LeafB", "BlossomY")[int(x) % 3], (X(x), y0 - 0.02, z + 1.12), 0.2, squash=0.7, jit=0.1)
    n = 8                                                               # awnings: road side, and the end towards the plaza
    for i in range(n):
        m = col if i % 2 else "White"
        a, c = lerp(y0 - 0.2, y1 + 0.2, i / n), lerp(y0 - 0.2, y1 + 0.2, (i + 1) / n)
        out = Vector((-sg, 0, 0))
        b.poly(m, [(X(xi), a, z + 2.62), (X(xi), c, z + 2.62), (X(xi - 1.05), c, z + 2.18), (X(xi - 1.05), a, z + 2.18)], Z)
        b.poly(m, [(X(xi), a, z + 2.6), (X(xi), c, z + 2.6), (X(xi - 1.05), c, z + 2.16), (X(xi - 1.05), a, z + 2.16)], -Z)
        b.poly(m, [(X(xi - 1.05), a, z + 2.18), (X(xi - 1.05), c, z + 2.18), (X(xi - 1.05), c, z + 1.98), (X(xi - 1.05), a, z + 1.98)], out)
    n = 6
    for i in range(n):
        m = col if i % 2 else "White"
        a, c = lerp(xi - 0.1, xo + 0.1, i / n), lerp(xi - 0.1, xo + 0.1, (i + 1) / n)
        for s, d in ((Z, 0.0), (-Z, -0.02)): b.poly(m, [(X(a), y0, z + 2.62 + d), (X(c), y0, z + 2.62 + d), (X(c), y0 - 0.8, z + 2.24 + d), (X(a), y0 - 0.8, z + 2.24 + d)], s)
        b.poly(m, [(X(a), y0 - 0.8, z + 2.24), (X(c), y0 - 0.8, z + 2.24), (X(c), y0 - 0.8, z + 2.06), (X(a), y0 - 0.8, z + 2.06)], Vector((0, -1, 0)))
    bx("White", xi - 0.12, xo + 0.12, y0 - 0.12, y1 + 0.12, 2.5, 2.7, 0.04)
    lo, hi = z + 2.78, z + 3.2                                          # one tilted solar sheet for a roof
    q = [(X(xi - 0.1), y0 - 0.15, lo), (X(xo + 0.1), y0 - 0.15, lo), (X(xo + 0.1), y1 + 0.1, hi), (X(xi - 0.1), y1 + 0.1, hi)]
    b.poly("Solar", q, Z); b.poly("Iron", [(p[0], p[1], p[2] - 0.05) for p in q], -Z)
    for t in (0.25, 0.5, 0.75): b.beam("SolarLt", (X(lerp(xi, xo, t)), y0 - 0.15, lo + 0.02), (X(lerp(xi, xo, t)), y1 + 0.1, hi + 0.02), 0.04)
    for q in (y0 + 0.5, y1 - 0.5): b.lantern((X(xi - 0.75), q, z + 2.3), 0.8, cap="Iron")


def lift(b, sg):
    """A glazed lift tower up to the raised walkway: a white frame, a lit cabin on its way up, a planted canopy."""
    x0, x1, y0, y1 = LIFT
    z, top = ground(y0), 21.9
    X = lambda x: sg * x
    def bx(m, a, c, d, e, z0, z1, bev=0.0): b.box(m, *sorted((X(a), X(c))), d, e, z0, z1, bev=bev)
    floors = [z + 3.1, z + 6.1, z + 9.1]                                # rings of the frame
    bx("StoneLt", x0 - 0.15, x1 + 0.15, y0 - 0.15, y1 + 0.1, z - 0.2, z + 0.22, 0.04)
    for x in (x0 + 0.12, x1 - 0.12):
        for y in (y0 + 0.12, y1 - 0.12): bx("White", x - 0.13, x + 0.13, y - 0.13, y + 0.13, z + 0.2, top)
    for v in floors + [top - 0.2]: bx("White", x0 - 0.05, x1 + 0.05, y0 - 0.05, y1 + 0.05, v - 0.13, v + 0.13, 0.04)
    levels = [z + 0.22] + floors + [top - 0.2]
    c0 = floors[0] + 1.5                                                # the cabin, stopped partway up between its guide rails
    bx("White", x0 + 0.62, x1 - 0.62, y0 - 0.02, y0 + 0.3, c0, c0 + 2.7, 0.05)
    bx("Room", x0 + 0.8, x1 - 0.8, y0 - 0.05, y0, c0 + 0.5, c0 + 2.3)
    bx("Turq", x0 + 0.8, x1 - 0.8, y0 - 0.05, y0, c0 + 0.15, c0 + 0.42)
    for x in (x0 + 0.5, x1 - 0.5): bx("Iron", x - 0.05, x + 0.05, y0 + 0.08, y0 + 0.2, z + 2.8, top - 0.3)
    for i, (a, c) in enumerate(zip(levels, levels[1:])):                # pale glass with slim bars
        bx("GlassLt", x0 + 0.2, x1 - 0.2, y0 + 0.2, y1 - 0.2, a + 0.1, c - 0.1)
        for t in (0.25, 0.5, 0.75):
            bx("White", lerp(x0, x1, t) - 0.035, lerp(x0, x1, t) + 0.035, y0 + 0.1, y0 + 0.2, a, c)
        bx("White", x0 + 0.1, x0 + 0.2, (y0 + y1) / 2 - 0.035, (y0 + y1) / 2 + 0.035, a, c)
    xm = (x0 + x1) / 2                                                  # the door towards the plaza, under a small hood
    bx("Lacquer", xm - 0.85, xm + 0.85, y0 - 0.02, y0 + 0.2, z + 0.2, z + 2.5, 0.03)
    bx("Room", xm - 0.68, xm + 0.68, y0 - 0.04, y0, z + 0.24, z + 2.34)
    bx("Lacquer", xm - 0.03, xm + 0.03, y0 - 0.06, y0, z + 0.24, z + 2.34)
    bx("White", xm - 1.2, xm + 1.2, y0 - 0.85, y0 + 0.1, z + 2.62, z + 2.76, 0.04)
    for x in (xm - 0.95, xm + 0.95): b.lantern((X(x), y0 - 0.55, z + 2.56), 0.8, cap="Iron")
    bx("White", x0 - 0.7, x1 + 0.5, y0 - 0.7, y1 + 0.35, top, top + 0.22, 0.07)                    # canopy, garden and solar leaf
    r = b.rnd
    for i in range(9): b.blob(r.choice(("LeafA", "LeafB", "LeafC", "BlossomP", "BlossomL")), (X(lerp(x0 - 0.4, x1 + 0.2, i / 8)), y0 - 0.3 + 0.3 * (i % 2), top + 0.36), r.uniform(0.35, 0.55), squash=0.75)
    for i in range(6): b.strand((X(lerp(x0 - 0.5, x1 + 0.2, i / 5)), y0 - 0.68, top + 0.2), r.uniform(0.8, 2.2), size=0.2)
    q = [(X(x0), y0 + 0.6, top + 0.75), (X(x1), y0 + 0.6, top + 0.75), (X(x1), y1 + 0.2, top + 1.5), (X(x0), y1 + 0.2, top + 1.5)]
    b.poly("Solar", q, Z); b.poly("White", [(p[0], p[1], p[2] - 0.06) for p in q], -Z)
    for x in (x0 + 0.4, x1 - 0.4): b.beam("Iron", (X(x), y1 - 0.4, top + 0.2), (X(x), y1 - 0.4, top + 1.3), 0.08)


def avenue_dressing(b):
    r = b.rnd
    b.part("track")
    for y0, y1 in gaps(Y0, Y1, CROSS):
        for sg in (-1, 1):
            slab(b, "Stone", *sorted((sg * TRACK, sg * (TRACK - 0.24))), y0, y1, -0.05, 0.16)
            slab(b, "Turf", *sorted((sg * (TRACK - 0.24), sg * 0.98)), y0, y1, -0.05, 0.1)
        slab(b, "Turf", -0.36, 0.36, y0, y1, -0.05, 0.05)
        n = int((y1 - y0) / 1.5)
        for i in range(n):
            y = lerp(y0, y1, (i + 0.5) / n)
            if abs(y - STOP_Y) < STOP_L / 2 + 1: continue
            for sg in (-1, 1):                                          # flower drifts: a colour holds for a few metres
                k = int(y / 7) + (3 if sg > 0 else 0)
                m = ("BlossomP", "BlossomY", "LeafB", "BlossomL", "LeafC")[k % 5]
                p = (sg * r.uniform(1.4, 1.75), y, ground(y) + 0.2)
                if y < CLOSE: shrub(b, p, r.uniform(0.42, 0.56), m if m.startswith("Blossom") and i % 3 else None)
                else: b.blob(m if i % 3 else "LeafA", p, r.uniform(0.24, 0.4), squash=0.75, jit=0.2)
    b.part("kerbs")
    for y0, y1 in gaps(Y0, Y1, CROSS):
        for sg in (-1, 1): slab(b, "Stone", *sorted((sg * KERB, sg * (KERB + 0.3))), y0, y1, -0.05, 0.17)
    b.part("rails")
    for sg in (-1, 1):                                                  # grooved rails, flush with the paving, crossings included
        slab(b, "Iron", *sorted((sg * 0.6, sg * 0.84)), Y0 + 2.2, Y1, -0.05, 0.03)
        slab(b, "StoneLt", *sorted((sg * 0.68, sg * 0.76)), Y0 + 2.2, Y1, 0.0, 0.05)
    b.part("terminus")                                                  # the track ends in a round planted buffer at the plaza
    z = ground(Y0) - 0.1
    b.lathe("Stone", (0, Y0 + 0.4, z), [(1.8, 0), (1.8, 0.22), (1.6, 0.27), (1.6, 0.55), (1.72, 0.6), (1.72, 0.7), (1.45, 0.7), (1.45, 0.58)], 16)
    b.lathe("Turq", (0, Y0 + 0.4, z), [(1.62, 0.33), (1.62, 0.5)], 16)
    b.lathe("Soil", (0, Y0 + 0.4, z), [(1.47, 0.6), (0, 0.65)], 16)
    for i in range(17):
        a, q = i * 2.4, 1.2 * math.sqrt((i + 0.5) / 17)
        shrub(b, (q * math.cos(a), Y0 + 0.4 + q * math.sin(a), z + 0.66 + 0.16 * (1 - q / 1.2)), r.uniform(0.32, 0.42), (None, "BlossomP", "BlossomY", None, "BlossomL", "BlossomW")[i % 6])
    b.part("crossings")
    for y, w in CROSS:                                                  # crossings: pale bars over the road, level paving over the track
        for sg in (-1, 1):
            for i in range(9):
                x = sg * lerp(TRACK + 0.7, KERB - 0.7, i / 8)
                b.poly("White", [(x - 0.36, y - w / 2 + 0.4, ground(y - w / 2) + 0.03), (x + 0.36, y - w / 2 + 0.4, ground(y - w / 2) + 0.03),
                                 (x + 0.36, y + w / 2 - 0.4, ground(y + w / 2) + 0.03), (x - 0.36, y + w / 2 - 0.4, ground(y + w / 2) + 0.03)], Z)
    b.part("beds")                                                      # low hedges and flowers along the street trees
    holes = [(y, w) for y, w in CROSS]
    for sg in (-1, 1):
        mine = holes + [(y, 4.6) for s, y, _ in KIOSKS if s == sg]
        for y0, y1 in gaps(Y0, -1040.0, mine):
            n = max(1, int((y1 - y0) / 1.25))
            for i in range(n):
                y = lerp(y0, y1, (i + 0.5) / n)
                m = r.choice(("LeafA", "LeafC", "LeafB", "LeafC")) if (int(y / 5) + sg) % 3 else r.choice(("BlossomP", "BlossomL", "BlossomY"))
                p = (sg * r.uniform(14.4, 15.0), y, ground(y) + 0.28)
                if y < CLOSE: shrub(b, p, r.uniform(0.5, 0.7), m if m.startswith("Blossom") else None, 30)
                else: b.blob(m, p, r.uniform(0.42, 0.66), squash=0.8, jit=0.2)
    b.part("kiosks")
    for sg, y, col in KIOSKS: kiosk(b, sg, y, col)
    b.part("stop")                                                      # a platform each side of the track under a planted glass canopy
    for sg in (-1, 1):
        a, c = sorted((sg * 2.35, sg * 4.3))
        y0, y1 = STOP_Y - STOP_L / 2, STOP_Y + STOP_L / 2
        slab(b, "StoneLt", a, c, y0, y1, -0.05, 0.28); slab(b, "Clerestory", *sorted((sg * 2.33, sg * 2.42)), y0, y1, 0.29, 0.33)
        zt = ground(STOP_Y) + 3.05
        for q in (y0 + 1.6, STOP_Y, y1 - 1.6):
            b.tube("Iron", [(sg * 3.9, q, ground(q) + 0.2), (sg * 3.9, q, zt - 0.5), (sg * 3.5, q, zt - 0.1), (sg * 2.6, q, zt + 0.12)], 0.07, 6)
            b.beam("Iron", (sg * 3.9, q, zt - 0.4), (sg * 4.5, q, zt + 0.02), 0.07)
        b.box("White", *sorted((sg * 2.5, sg * 4.7)), y0 + 0.6, y1 - 0.6, zt + 0.1, zt + 0.26, bev=0.05)
        b.box("Room", *sorted((sg * 2.9, sg * 4.3)), y0 + 1.0, y1 - 1.0, zt + 0.05, zt + 0.1)
        for i in range(9): b.blob(r.choice(("LeafA", "LeafB", "BlossomP", "LeafC")), (sg * r.uniform(3.0, 4.3), lerp(y0 + 1.1, y1 - 1.1, i / 8), zt + 0.36), r.uniform(0.35, 0.5), squash=0.6, jit=0.2)
        for q in (STOP_Y - 2.4, STOP_Y + 2.4): b.box("TimberLt", *sorted((sg * 3.55, sg * 3.98)), q - 1.1, q + 1.1, ground(q) + 0.66, ground(q) + 0.74, bev=0.02)
    b.part("lifts")
    for sg in (-1, 1): lift(b, sg)


def avenue_tram(b):
    """A small two-car tram: rounded ends, wide lit windows, a planted roof edge and solar panels on top."""
    z0, L, h, W = ground(STOP_Y), 10.4, 3.1, 1.18
    y0 = STOP_Y - L / 2
    b.part("tram")
    def ring(y, w, zt): return [(x, y, z0 + z) for x, z in ((-w, 0.34), (w, 0.34), (w * 1.02, 1.2), (w * 0.98, zt - 0.45), (w * 0.8, zt - 0.08), (-w * 0.8, zt - 0.08), (-w * 0.98, zt - 0.45), (-w * 1.02, 1.2))]
    st = [(0.0, 0.78, 2.6), (0.45, 1.02, 2.95), (1.1, W, h), (L - 1.1, W, h), (L - 0.45, 1.02, 2.95), (L, 0.78, 2.6)]
    rs = [ring(y0 + y, w, zt) for y, w, zt in st]
    ctr = Vector((0, STOP_Y, z0 + 1.6))
    cols = ("Iron", "Turq", "Turq", "White", "White", "White", "Turq", "Turq")
    for a, c in zip(rs, rs[1:]):
        for k in range(8):
            j = (k + 1) % 8
            q = [Vector(p) for p in (a[k], a[j], c[j], c[k])]
            m = "Turq" if k in (1, 7) else "WinWarm" if k in (2, 6) else cols[k]
            b.poly(m, q, sum(q, Vector()) / 4 - ctr)
    for i, sg in ((0, -1), (-1, 1)):
        p = [Vector(v) for v in rs[i]]; n = Vector((0, sg, 0)); f = lambda x, zz, d=0.02: Vector((x, p[0].y + sg * d, z0 + zz))
        b.poly("Turq", p, n)
        b.poly("White", [f(-0.8, 1.02), f(0.8, 1.02), f(0.8, 1.16), f(-0.8, 1.16)], n)
        b.poly("Room", [f(-0.66, 1.3), f(0.66, 1.3), f(0.6, 2.2), f(-0.6, 2.2)], n)                           # windscreen
        b.poly("Lantern", [f(-0.36, 2.28), f(0.36, 2.28), f(0.36, 2.46), f(-0.36, 2.46)], n)                  # destination board
        for x in (-0.5, 0.5): b.poly("Lantern", [f(x + 0.13 * math.cos(t * math.pi / 4), 0.74 + 0.13 * math.sin(t * math.pi / 4)) for t in range(8)], n)
        b.beam("White", f(0, 1.3, 0.04), f(0, 2.2, 0.04), 0.05)
    for sg in (-1, 1):
        for i in range(8):
            y = lerp(y0 + 1.1, y0 + L - 1.1, i / 7); b.box("White", *sorted((sg * W * 0.97, sg * (W + 0.05))), y - 0.07, y + 0.07, z0 + 1.2, z0 + h - 0.45)
    b.box("White", -0.86, 0.86, y0 + 0.9, y0 + L - 0.9, z0 + h - 0.1, z0 + h + 0.06, bev=0.04)
    for i in range(4):
        y = y0 + 1.5 + i * 2.0
        b.poly("Solar" if i % 2 else "SolarLt", [(-0.6, y, z0 + h + 0.1), (0.6, y, z0 + h + 0.1), (0.6, y + 1.7, z0 + h + 0.2), (-0.6, y + 1.7, z0 + h + 0.2)], Z)
        b.poly("Iron", [(-0.6, y, z0 + h + 0.06), (0.6, y, z0 + h + 0.06), (0.6, y, z0 + h + 0.1), (-0.6, y, z0 + h + 0.1)], Vector((0, -1, 0)))


WORLD = {"AVENUE_dressing": (avenue_dressing, 41), "AVENUE_tram": (avenue_tram, 42)}
