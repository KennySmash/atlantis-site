"""The buildings along the /city avenue, modelled with building_kit: the 13 at the front, one design each, the 11 behind
them (lighter variants of the same designs) and the avenue's own furniture and tram (avenue.py) and raised walkways (skywalk.py) and the tide garden
round the well (well.py).

    cd concept-assets/city/generators
    flatpak run --command=blender org.blender.Blender --factory-startup -b --python-exit-code 1 \
      --python "$PWD/front_buildings.py" -- [--out DIR] [building ...]

Rebuilds the named buildings (default: all) in ../buildings/<name>.blend and adds the kit's materials to
../buildings/_materials.blend. It REPLACES everything in the building's own collection, so hand edits made there in
Blender are lost: it refuses a file whose meshes were changed since it last wrote them, unless given --force.
--out DIR writes copies there instead and leaves the real files alone.

Lore the designs keep to: a free floating city of many cultures; original solarpunk, no real landmark copied. Each
building keeps the culture its slot already had (as materials, roofline and craft) and all of them share the Atlantean
kit: a lit blue attic band, planted ledges, solar glass, rain cisterns and small wind turbines.
"""
import hashlib
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mathutils import Vector  # noqa: E402

import avenue  # noqa: E402
import skywalk  # noqa: E402
import well  # noqa: E402
import building_kit as bk  # noqa: E402
from building_kit import Building, Opening, Shell, lerp, Z  # noqa: E402
from far_atlas import SHELL  # noqa: E402

D = 16.6
WL, WR, WE = 11.24, 10.58, 12.0          # plot widths: left row, right row, L_01_0
ROUGH, SATIN, METAL, GLASS = (0.8, 0.0), (0.4, 0.0), (0.35, 0.8), (0.12, 0.0)

# kit name: (sRGB hex, (roughness, metallic)). In Blender each is MAT_BK_<name>. Few roughness classes on purpose: the
# export joins materials by class, so colours are free and classes cost draw calls.
COLORS = {
    "FarWall": ("FFFFFF", ROUGH), "White": ("F4EFE4", ROUGH), "Cream": ("EFE2C9", ROUGH), "Stone": ("D8CBB4", ROUGH), "StoneDk": ("A99C86", ROUGH),
    "StoneLt": ("E6DCC8", ROUGH), "Stucco": ("EDE3D2", ROUGH), "StuccoDk": ("DCCFB9", ROUGH),
    "Mint": ("A6CDB0", ROUGH), "MintLt": ("BFDCC4", ROUGH), "MintDk": ("6C9F86", ROUGH), "Teal": ("4E9A96", ROUGH), "TealDk": ("2F6F70", ROUGH),
    "Ochre": ("DFA750", ROUGH), "OchreLt": ("EBC27C", ROUGH), "OchreDk": ("B97F35", ROUGH),
    "Rose": ("D88F82", ROUGH), "RoseLt": ("E8B7A8", ROUGH), "RoseDk": ("B26A62", ROUGH),
    "Lacquer": ("A3342B", ROUGH), "LacquerDk": ("74231F", ROUGH), "Jade": ("3A7F69", SATIN), "JadeLt": ("5B9C82", SATIN), "JadeDk": ("24594B", SATIN),
    "Terra": ("C66A45", ROUGH), "TerraLt": ("DA875B", ROUGH), "TerraDk": ("9C4C33", ROUGH),
    "Timber": ("8B5E3E", ROUGH), "TimberDk": ("553828", ROUGH), "TimberLt": ("B98A5C", ROUGH),
    "Brick": ("AE6147", ROUGH), "BrickLt": ("C67C5C", ROUGH), "BrickDk": ("8E4B38", ROUGH),
    "Sand": ("E4CDA2", ROUGH), "SandDk": ("C9AA78", ROUGH), "SandLt": ("EFDDBB", ROUGH),
    "Turq": ("2C9AA0", SATIN), "TurqDk": ("1F6E80", SATIN), "TurqLt": ("74C3BD", SATIN), "Indigo": ("46568F", ROUGH),
    "Copper": ("5FA58F", ROUGH), "CopperDk": ("3F8272", ROUGH), "Brass": ("C89B4C", METAL), "Iron": ("343A42", ROUGH),
    "LeafA": ("5C9443", ROUGH), "LeafB": ("7DAE4E", ROUGH), "LeafC": ("3F7440", ROUGH), "Turf": ("7FA653", ROUGH),
    "BlossomP": ("F0A3B9", ROUGH), "BlossomY": ("F4CE66", ROUGH), "BlossomL": ("B79AD6", ROUGH), "BlossomW": ("F8D6DC", ROUGH),
    "Soil": ("4F392B", ROUGH), "Solar": ("22406F", GLASS), "SolarLt": ("30588F", GLASS), "GlassDim": ("3D5A6B", GLASS), "GlassLt": ("A9D3DC", GLASS),
    "Paver": ("B9AD9A", ROUGH), "Coral": ("E98A6E", ROUGH), "Lilac": ("C6B4DA", ROUGH), "LilacLt": ("DDD0EA", ROUGH), "LilacDk": ("8F7BB0", ROUGH), "Plum": ("5F4F78", ROUGH),
    "WellTile": ("BFC9C6", SATIN), "WellWater": ("2F8F9C", GLASS), "WellFall": ("DFF4F4", GLASS), "WellGlow": ("7FE3F2", ROUGH),      # well.py: found by name on the page
    "Lantern": ("F2A24A", ROUGH), "Clerestory": ("3E78D8", GLASS), "WinWarm": ("2A2F38", GLASS), "Room": ("C99A63", ROUGH),
}
SHARED = {"Void": "MAT_AP_Void"}         # already in _materials.blend. It and the last four colours above light up at night, by name
FLOWERS = ("BlossomP", "BlossomY", "BlossomL")


# ---------------------------------------------------------------- shared pieces
def fill(face, m, v0, v1, ops, rm=None, u0=0, u1=None):
    """A wall with its openings, each filled according to its kind."""
    face.wall(m, u0, face.w if u1 is None else u1, v0, v1, ops, rm=rm)
    if face.b.flat: return
    for o in ops:
        k = o.style.get("kind", "win")
        if k == "win": face.window(o, **o.style)
        elif k == "loggia": loggia(face, o, **o.style)
        elif k == "shop": shop(face, o, **o.style)


def loggia(face, o, back="StuccoDk", frame="White", rail="Iron", style="bars", top=None, floor="Stone", reveal=1.3, door=0.66,
           surround=None, sw=0.16, plants=True, entry=False, mid=None, **_):
    """A room-deep recess with a glazed door at its back and a rail on its edge. entry: steps instead of the rail.
    mid: height of a second floor inside a double-height arch."""
    b = face.b
    sub = face.sub(-reveal)
    dw = min(o.w * door, 2.6)
    ds = [Opening(o.u, dw, o.v0, min(o.v0 + 2.45, o.v1 - 0.12))]
    if mid: ds.append(Opening(o.u, dw, mid, min(mid + 2.45, o.v1 - 0.12)))
    sub.wall(back, o.u0, o.u1, o.v0, o.v1, ds, reveal=0.12)
    for d in ds: sub.window(d, frame, nx=2, ny=3, reveal=0.12, t=0.08)
    if surround:
        face.ring(surround, [(u, max(v, o.v0)) for u, v in bk.inset(o.outline(), -sw)], o.outline(), 0, 0.07)
    a, c = face.p(o.u0 + 0.05, 0, -0.1), face.p(o.u1 - 0.05, 0, -0.1)
    if entry:
        steps(face, o.u, o.w * 0.8, "Stone", o.v0)
        b.lantern(face.p(o.u, o.v1 - 0.12, -reveal * 0.45), 0.9, cap="Iron")
        for s, m in ((-1, "Timber"), (1, "Timber")): face.box(m, *sorted((o.u + s * o.w / 2, o.u + s * (o.w / 2 - 0.42))), o.v0, o.v0 + 0.48, -reveal, -0.35, bev=0.03)     # benches
    else: b.rail([(a.x, a.y), (c.x, c.y)], face.o.z + o.v0, rail, top, 1.0, style)
    if mid:
        face.box("White", o.u0, o.u1, mid - 0.24, mid, -reveal, -0.03, bev=0.03)
        b.rail([(a.x, a.y), (c.x, c.y)], face.o.z + mid, rail, top, 1.0, style)
    if plants and not entry and b.rnd.random() < 0.7:
        s = b.rnd.choice((-1, 1))
        p = face.p(o.u + s * (o.w / 2 - 0.35), o.v0, -reveal * 0.55)
        b.lathe("Terra", p, [(0.16, 0), (0.24, 0.42), (0.2, 0.42)], 7)
        b.bush(p + Z * 0.4, 0.36, FLOWERS)


def shop(face, o, frame="TimberDk", awn=None, sign=None, door=None, riser="Stone", reveal=0.45, front="panes", pv=False, blade=None, **_):
    """A shopfront with a lit room behind it. front: "panes" (stall riser, tall panes, transom lights), "wide" (one big pane under
    coloured lights) or "open" (a market counter with folded leaves). Any of them can have an awning or a solar canopy, a sign
    board and a hanging sign."""
    b, g = face.b, -reveal + 0.03
    w = o.w
    top = o.spring if o.head else o.v1
    tr = o.v0 + (top - o.v0) * 0.76
    out = o.outline()
    face.ring(frame, out, bk.inset(out, 0.1), g, g + 0.16, inside=g)
    room(face, o, g)
    st = o.v0 < 0.75
    if front == "open":
        a, c = o.u0 + 0.1, o.u1 - 0.1
        dw = min(1.0, w * 0.34)                                         # a way in at one side, the counter across the rest
        face.box(riser, a + dw, c, o.v0, o.v0 + 0.85, g - 0.1, g + 0.4, bev=0.03)
        face.box("TimberLt", a + dw - 0.05, c, o.v0 + 0.85, o.v0 + 0.93, g - 0.15, g + 0.55, bev=0.02)
        n = max(2, int((c - a - dw) / 0.55))
        for i in range(n):
            x0, x1 = lerp(a + dw, c, i / n) + 0.04, lerp(a + dw, c, (i + 1) / n) - 0.04
            face.box("Timber", x0, x1, o.v0 + 0.93, o.v0 + 1.1, g - 0.02, g + 0.42, back=True)
            m = b.rnd.choice(("Terra", "OchreLt", "LeafB", "BlossomP", "BlossomY", "LeafA"))
            for t in (0.3, 0.7): b.blob(m, face.p(lerp(x0, x1, t), o.v0 + 1.13, g + 0.2), 0.17, jit=0.12)
        face.box(frame, a, c, tr - 0.05, tr + 0.05, g, g + 0.12)
        for i in range(max(2, int(w / 0.5))):
            u = lerp(a, c, (i + 0.5) / max(2, int(w / 0.5)))
            face.box(frame, u - 0.03, u + 0.03, tr, face.top_at(o, u) - 0.05, g, g + 0.08, skip="tb")
        if st: steps(face, a + dw / 2, dw, "Stone", o.v0)
    else:
        n = max(2, int(round(w / 1.15))) if front == "panes" else 2
        dk = n // 2 if door is None else door
        cut = [i / n for i in range(n + 1)] if front == "panes" else [0, 1 - min(0.45, 1.05 / w), 1]
        if front == "wide": dk = 1
        face.box(frame, o.u0 + 0.1, o.u1 - 0.1, tr - 0.06, tr + 0.06, g, g + 0.14)
        for i in range(n):
            a, c = lerp(o.u0, o.u1, cut[i]), lerp(o.u0, o.u1, cut[i + 1])
            if i: face.box(frame, a - 0.05, a + 0.05, o.v0, face.top_at(o, a) - 0.05, g, g + 0.14, skip="tb")
            if i == dk:
                for x in (a + 0.08, c - 0.18): face.box(frame, x, x + 0.1, o.v0, tr, g, g + 0.1, skip="tb")
                face.box(frame, a + 0.08, c - 0.08, o.v0, o.v0 + 0.6, g, g + 0.1)
                face.box("Brass", c - 0.24, c - 0.18, o.v0 + 0.85, o.v0 + 1.4, g + 0.1, g + 0.17)
                if st: steps(face, (a + c) / 2, c - a, "Stone", o.v0)
            else:
                face.box(riser, a + 0.02, c - 0.02, o.v0, o.v0 + 0.62, g - 0.4, g + 0.22, bev=0.03)
                for _k in range(int((c - a) / 0.42)):                   # something in the window
                    x = b.rnd.uniform(a + 0.2, c - 0.2)
                    face.box(b.rnd.choice(GOODS), x - 0.12, x + 0.12, o.v0 + 0.62, o.v0 + b.rnd.uniform(0.85, 1.3), g - 0.32, g - 0.08, skip="b")
        if front == "wide" and not o.head:                              # coloured transom lights
            q = max(3, int(w / 0.45))
            for i in range(q): face.rect(("TurqLt", "OchreLt", "RoseLt")[i % 3], lerp(o.u0 + 0.1, o.u1 - 0.1, i / q) + 0.03, lerp(o.u0 + 0.1, o.u1 - 0.1, (i + 1) / q) - 0.03, tr + 0.08, top - 0.12, g + 0.03)
    if pv: pv_canopy(b, face, o.u0 - 0.1, o.u1 + 0.1, o.v1 + 0.1)
    elif awn: face.awning(o.u0 - 0.1, o.u1 + 0.1, o.v1 + 0.08, awn, depth=1.35, drop=0.6)
    if sign:
        v = o.v1 + (0.2 if awn else 0.12)
        face.box(sign[0], o.u0 + 0.1, o.u1 - 0.1, v, v + 0.52, 0, 0.12, bev=0.03)
        glyphs(face, o.u, v + 0.26, min(w * 0.62, 2.6), sign[1], 0.12)
    if blade: blade_sign(face, o.u1 + 0.35, o.v1 - 0.85, *blade)


def glyphs(face, u, v, w, m, d, h=0.24):
    """Made-up Atlantean sign letters: short strokes and dots, no real script."""
    r, n = face.b.rnd, max(3, int(w / 0.36))
    for i in range(n):
        c = u - w / 2 + (i + 0.5) * w / n
        s = r.randrange(4)
        if s in (0, 1): face.box(m, c - 0.09, c - 0.045, v - h / 2, v + h / 2, d, d + 0.03)
        if s in (0, 2): face.box(m, c - 0.09, c + 0.09, v + h / 2 - 0.045, v + h / 2, d, d + 0.03)
        if s in (1, 3): face.box(m, c - 0.045, c + 0.09, v - 0.02, v + 0.03, d, d + 0.03)
        if s in (2, 3): face.box(m, c + 0.045, c + 0.09, v - h / 2, v + h / 2, d, d + 0.03)


def attic(b, faces, m, v0, v1, frame="White", step=0.95, sill="Stone", g=0.0):
    """The city's lit blue band: a strip of small attic lights between posts, set back in the wall. g: how far the faces
    stand off the wall, so the bands of two faces still meet at the corner."""
    for f in faces:
        a, c = -g, f.w + g
        f.sub(-0.2).rect("Clerestory", a + 0.2, c - 0.2, v0, v1)
        f.box(sill, a, c, v0 - 0.12, v0, -0.2, 0.1, bev=0.03)
        f.box(m, a, c, v1, v1 + 0.12, -0.2, 0.06)
        f.box(m, a, a + 0.32, v0, v1, -0.2, 0, skip="tbl" if g else "tb")      # its end lies in the next face's plane
        f.box(m, c - 0.32, c, v0, v1, -0.2, 0, skip="tbr" if g else "tb")
        if g: f.rect(m, a, c, v1 + 0.1, v1 + 0.5, 0)
        k = max(2, int(round((c - a - 0.64) / step)))
        for i in range(1, k):
            u = lerp(a + 0.32, c - 0.32, i / k)
            f.box(frame, u - 0.05, u + 0.05, v0, v1, -0.2, -0.04, skip="tb")


def lite(face, m, v0, v1, floors, frame="White", n=3, w=1.1, h=1.7, sill="Stone"):
    """A plain elevation for the sides the hero camera never sees."""
    ops = [Opening(face.w * (i + 0.5) / n, w, z + 0.9, z + 0.9 + h, frame=frame, nx=2, ny=1, sill=sill) for z in floors for i in range(n)]
    fill(face, m, v0, v1, ops)


def ground(us, w, v0, v1, head="round", hh=None, **style):
    """Ground-floor side windows, so the long walls don't go blank at eye level."""
    st = dict(nx=2, ny=3, frame="White", surround="White", sw=0.18, sill="Stone", glass="Void")
    st.update(style)
    return [Opening(u, w, v0, v1, head=head, hh=hh, **st) for u in us]


def door_steps(b, face, u, w, z, m="Stone"):
    for i in range(3):
        face.box(m, u - w / 2 - 0.25 * (2 - i) / 2, u + w / 2 + 0.25 * (2 - i) / 2, z * i / 3, z * (i + 1) / 3, 0, 0.35 * (3 - i) + 0.1, bev=0.03)


def pot(b, x, y, z, s=1.0, plant="bush", m="Terra"):
    b.lathe(m, (x, y, z), [(0.2 * s, 0), (0.33 * s, 0.5 * s), (0.36 * s, 0.5 * s), (0.36 * s, 0.6 * s), (0.27 * s, 0.6 * s)], 8)
    b.poly("Soil", [(x + 0.28 * s * math.cos(a), y + 0.28 * s * math.sin(a), z + 0.55 * s) for a in (0, 1.57, 3.14, 4.71)], Z)
    if plant == "bush": b.bush((x, y, z + 0.5 * s), 0.42 * s, FLOWERS)
    else: b.tree((x, y, z + 0.5 * s), 0.55 * s, plant)


def bed(b, x0, x1, y0, y1, z, m="Timber", h=0.5, dens=1.0, tree=None):
    """A raised roof bed with planting."""
    b.box(m, x0, x1, y0, y1, z, z + h, bev=0.05, bottom=False)
    b.poly("Soil", [(x0 + 0.08, y0 + 0.08, z + h + 0.01), (x1 - 0.08, y0 + 0.08, z + h + 0.01), (x1 - 0.08, y1 - 0.08, z + h + 0.01), (x0 + 0.08, y1 - 0.08, z + h + 0.01)], Z)
    r = b.rnd
    for _ in range(max(2, int((x1 - x0) * (y1 - y0) * 1.1 * dens))):
        b.bush((r.uniform(x0 + 0.25, x1 - 0.25), r.uniform(y0 + 0.25, y1 - 0.25), z + h), r.uniform(0.3, 0.5), FLOWERS)
    if tree: b.tree(((x0 + x1) / 2, (y0 + y1) / 2, z + h), *tree)


def steps(face, u, w, m="Stone", z=0.6):
    """Two steps up to a door over the plinth."""
    face.box(m, u - w / 2 - 0.16, u + w / 2 + 0.16, 0, z / 2, 0, 0.88, bev=0.03)
    face.box(m, u - w / 2, u + w / 2, z / 2, z, 0, 0.56, bev=0.03)


GOODS = ("OchreLt", "RoseLt", "MintLt", "White", "TurqLt", "Terra", "BlossomL")


def room(face, o, d0, depth=1.35, goods=True):
    """The room behind a shop's glass: warm walls that light up at night, shelves, a counter and hanging lamps."""
    b, r = face.b, face.b.rnd
    u0, u1, v0, v1 = o.u0 - 0.1, o.u1 + 0.1, o.v0, o.v1 + 0.08
    P, d1 = face.p, d0 - depth
    k = lerp(v0, v1, 0.32)                                              # panelling below, so the light sits high in the room
    face.rect("Timber", u0, u1, v0, k, d1); face.rect("Room", u0, u1, k, v1, d1)
    for u, s in ((u0, 1), (u1, -1)): b.poly("OchreDk", [P(u, v0, d0), P(u, v0, d1), P(u, v1, d1), P(u, v1, d0)], face.U * s)
    b.poly("Timber", [P(u0, v0, d0), P(u1, v0, d0), P(u1, v0, d1), P(u0, v0, d1)], Z)
    b.poly("Cream", [P(u0, v1, d0), P(u1, v1, d0), P(u1, v1, d1), P(u0, v1, d1)], -Z)
    if goods:
        for v in (v0 + 1.15, v0 + 1.85):
            face.box("TimberDk", u0 + 0.2, u1 - 0.2, v - 0.06, v, d1, d1 + 0.3)
            n = int((u1 - u0 - 0.5) / 0.42)
            for i in range(n):
                if r.random() < 0.25: continue
                u = lerp(u0 + 0.3, u1 - 0.3, (i + 0.5) / n)
                face.box(r.choice(GOODS), u - 0.13, u + 0.13, v, v + r.uniform(0.2, 0.48), d1 + 0.04, d1 + 0.24, skip="b")
    a = r.uniform(0.15, 0.4)
    face.box("TimberDk", lerp(u0, u1, a), lerp(u0, u1, a + 0.45), v0, v0 + 0.95, d1 + 0.45, d1 + 0.85, bev=0.03)
    for t in (0.3, 0.7):
        p = P(lerp(o.u0, o.u1, t), o.v0 + (o.v1 - o.v0) * 0.72, d0 - depth * 0.45)
        b.post("Iron", p, 0.02, max(0.1, face.o.z + v1 - p.z), 3); b.bulb(p, 0.13)


SIGNS = {                                    # trade signs, as outlines: (out from the wall, up), about 1 m across
    "fish": [(-0.5, 0.0), (-0.28, 0.2), (0.02, 0.26), (0.24, 0.12), (0.5, 0.26), (0.42, 0.0), (0.5, -0.26), (0.24, -0.12), (0.02, -0.26), (-0.28, -0.2)],
    "loaf": [(-0.46, -0.26), (0.46, -0.26), (0.46, 0.0), (0.52, 0.12), (0.42, 0.28), (0.2, 0.36), (-0.2, 0.36), (-0.42, 0.28), (-0.52, 0.12), (-0.46, 0.0)],
    "leaf": [(0.0, -0.55), (0.06, -0.36), (0.3, -0.18), (0.38, 0.06), (0.26, 0.3), (0.0, 0.52), (-0.26, 0.3), (-0.38, 0.06), (-0.3, -0.18), (-0.06, -0.36)],
    "cup": [(-0.26, -0.3), (0.22, -0.3), (0.32, -0.14), (0.5, -0.06), (0.52, 0.18), (0.36, 0.26), (0.36, 0.34), (-0.38, 0.34), (-0.34, -0.1)]}


def blade_sign(face, u, v, kind, body, ink):
    """A cut-out trade sign hung square to the wall at height v, so it reads down the avenue."""
    b, P, c = face.b, face.p, 0.75
    b.beam("Iron", P(u, v + 0.62, 0), P(u, v + 0.62, 1.3), 0.06); b.beam("Iron", P(u, v + 1.0, 0), P(u, v + 0.64, 0.9), 0.04)
    for q in (c - 0.2, c + 0.2): b.post("Iron", P(u, v + 0.2, q), 0.025, 0.42, 3)
    o = SIGNS[kind]
    for s in (-1, 1):
        b.poly(ink, [P(u + s * 0.05, v + y, c + x) for x, y in o], face.U * s)
        b.poly(body, [P(u + s * 0.065, v + y * 0.8, c + x * 0.84) for x, y in o], face.U * s)
    for a, e in zip(o, o[1:] + o[:1]):
        n = face.n * (a[1] - e[1]) + Z * (e[0] - a[0])
        mid = face.n * ((a[0] + e[0]) / 2) + Z * ((a[1] + e[1]) / 2)
        b.poly(ink, [P(u - 0.05, v + a[1], c + a[0]), P(u - 0.05, v + e[1], c + e[0]), P(u + 0.05, v + e[1], c + e[0]), P(u + 0.05, v + a[1], c + a[0])], n if n.dot(mid) > 0 else -n)


def terrace(b, face, u0, u1, v, d=1.5, slab="White", rail=None, trees=1, m="Teal", brackets=True):
    """A planted terrace hung on a wall: slab, a deep soil trough along its edge, one full hedge, vines over the front."""
    r = b.rnd
    face.box(slab, u0, u1, v - 0.3, v, 0, d, bev=0.06)
    if brackets: b.brackets(slab, face, v - 0.3, [lerp(u0 + 0.3, u1 - 0.3, i / max(1, round((u1 - u0) / 2.2))) for i in range(round((u1 - u0) / 2.2) + 1)], d * 0.85, 0.9, 0.2)
    f = face.sub(d - 0.62)
    f.box(m, u0 + 0.06, u1 - 0.06, v, v + 0.55, 0, 0.68, bev=0.05, back=True)
    n = max(3, int((u1 - u0) / 0.52))
    for i in range(n):
        u = lerp(u0 + 0.3, u1 - 0.3, i / (n - 1))
        b.blob(b.leaves() if i % 4 != 2 else r.choice(FLOWERS), f.p(u, v + 0.72 + 0.08 * math.sin(u * 2.3), 0.36), r.uniform(0.42, 0.56), squash=0.95, jit=0.18)
        if i % 2: b.blob(r.choice(("LeafA", "LeafC")), f.p(u, v + 0.38, 0.66), r.uniform(0.26, 0.36), squash=1.1)
    for i in range(n): b.strand(f.p(lerp(u0 + 0.2, u1 - 0.2, (i + r.random()) / n), v + 0.45, 0.72), r.uniform(0.7, 1.9), face.n, 0.24)
    for i in range(trees): b.tree(f.p(lerp(u0, u1, (i + 0.5) / trees + (0.22 if trees == 1 else 0)), v + 0.5, 0.2), 0.62, "round", ("BlossomP", "BlossomP", "BlossomW") if i % 2 == 0 else None)


def pv_canopy(b, face, u0, u1, v, depth=1.55, frame="Iron"):
    """A solar-glass canopy over a shopfront, on curved brackets, draining back to the wall."""
    n = max(2, int(round((u1 - u0) / 0.95)))
    P, dv = face.p, 0.24
    for i in range(n):
        a, c = lerp(u0, u1, i / n) + 0.04, lerp(u0, u1, (i + 1) / n) - 0.04
        for k in range(2):
            d0, d1 = lerp(0.12, depth, k / 2) + 0.03, lerp(0.12, depth, (k + 1) / 2) - 0.03
            q = [P(a, v + dv * d0 / depth, d0), P(c, v + dv * d0 / depth, d0), P(c, v + dv * d1 / depth, d1), P(a, v + dv * d1 / depth, d1)]
            b.poly("Solar" if (i + k) % 2 else "SolarLt", [x + Z * 0.03 for x in q], Z)
            b.poly("TurqLt", [x - Z * 0.03 for x in q], -Z)
    for i in range(n + 1): b.beam(frame, P(lerp(u0, u1, i / n), v, 0), P(lerp(u0, u1, i / n), v + dv, depth), 0.07, 0.1)
    b.beam(frame, P(u0 - 0.04, v + dv, depth), P(u1 + 0.04, v + dv, depth), 0.09, 0.13)
    b.beam("Copper", P(u0 - 0.04, v - 0.02, 0.1), P(u1 + 0.04, v - 0.02, 0.1), 0.16, 0.12)
    b.brackets(frame, face, v - 0.02, (u0 + 0.12, u1 - 0.12), depth * 0.75, 0.75, 0.07)


def trellis(b, face, u0, u1, v0, v1, m="TimberLt", flowers="BlossomP", dens=1.0):
    """A green wall on a timber frame, growing out of a trough and watered by a copper pipe."""
    r = b.rnd
    n, k = max(2, int(round((u1 - u0) / 0.6))), max(2, int(round((v1 - v0) / 1.0)))
    for i in range(n + 1): face.box(m, lerp(u0, u1, i / n) - 0.035, lerp(u0, u1, i / n) + 0.035, v0, v1, 0.1, 0.17, skip="b")
    for i in range(1, k + 1): face.box(m, u0 - 0.1, u1 + 0.1, lerp(v0, v1, i / k) - 0.035, lerp(v0, v1, i / k) + 0.035, 0.17, 0.23)
    b.tube("Copper", [face.p(u0 - 0.22, v0, 0.12), face.p(u0 - 0.22, v1 + 0.15, 0.12), face.p(u1 + 0.1, v1 + 0.15, 0.2)], 0.045, 5)
    face.box("Timber", u0 - 0.15, u1 + 0.15, v0 - 0.45, v0 + 0.05, 0, 0.62, bev=0.04)
    face.b.poly("Soil", [face.p(u0, v0 + 0.06, 0.05), face.p(u1, v0 + 0.06, 0.05), face.p(u1, v0 + 0.06, 0.55), face.p(u0, v0 + 0.06, 0.55)], Z)
    top = [lerp(0.62, 1.0, r.random()) for _ in range(n)]              # each climber has reached its own height
    for i in range(n):
        h = (v1 - v0) * top[i]
        q = max(2, int(h / 0.5 * dens))
        for j in range(q):
            t = (j + 0.5) / q
            s = lerp(0.5, 0.27, t) * r.uniform(0.85, 1.2)
            b.blob(flowers if r.random() < 0.13 else b.leaves(), face.p(lerp(u0, u1, (i + 0.5) / n) + r.uniform(-0.2, 0.2), v0 + h * t, 0.22), s, squash=1.1, jit=0.3)
    face.ivy([((u0 + u1) / 2, lerp(v0, v1, 0.45), (u1 - u0) * 0.6, (v1 - v0) * 0.5)], int((u1 - u0) * (v1 - v0) * 5 * dens), size=0.25, flowers=(flowers,))


def rain_pipe(b, face, u, v1, m="Copper", barrel=True):
    """A copper rain pipe from a hopper under the eave to a barrel on the pavement."""
    face.box(m, u - 0.2, u + 0.2, v1 - 0.35, v1, 0.02, 0.36, bev=0.06)
    b.tube(m, [face.p(u, v1 - 0.3, 0.17), face.p(u, 1.75, 0.17), face.p(u, 1.45, 0.5 if barrel else 0.17)], 0.07, 6)
    v = v1 - 2.2
    while v > 2.2:
        face.box(m, u - 0.12, u + 0.12, v, v + 0.1, 0, 0.27); v -= 3.2
    if barrel:
        p = face.p(u, 0, 0.72)
        b.lathe("TimberLt", p, [(0.36, 0), (0.45, 0.6), (0.4, 1.25), (0, 1.25)], 10)
        for z in (0.2, 0.95): b.lathe("Iron", p + Z * z, [(0.38, 0), (0.46, 0.0), (0.46, 0.09), (0.38, 0.09)], 10)


def gutter(b, face, v, d, m="Copper", u0=0, u1=None):
    b.beam(m, face.p(u0, v, d), face.p(face.w if u1 is None else u1, v, d), 0.17, 0.14)


def bay(b, face, u, w, d, floors, h, wall, trim, frame, cap="Copper", v0=0.62, v1=2.72, base=0.25, chop=0.8, foot=0.45, **style):
    """A projecting three-sided bay through several floors, on a moulded foot, with a metal cap."""
    P = lambda a, q: (face.p(a, 0, q).x, face.p(a, 0, q).y)
    plan = [P(u - w / 2, 0), P(u - w / 2 + chop, d), P(u + w / 2 - chop, d), P(u + w / 2, 0)]
    z0, z1 = floors[0] - base, floors[-1] + h
    st = dict(ny=2, frame=frame, surround=trim, sw=0.12, reveal=0.2)
    st.update(style)
    for k, f in enumerate(b.faces(plan, 0)[:3]):
        o = [Opening(f.w / 2, f.w - (0.62 if k != 1 else 0.7), z + v0, z + v1, nx=1 if k != 1 else max(1, int(round(f.w / 0.95))), **st) for z in floors]
        fill(f, wall, z0, z1, o)
    for z in floors[1:]: b.sweep(trim, plan, [(0, z - 0.2), (0.12, z - 0.16), (0.16, z - 0.02), (0, z + 0.05)], closed=False)
    b.sweep(trim, plan, [(-d * 0.8, z0 - foot), (-d * 0.45, z0 - foot * 0.8), (-d * 0.35, z0 - foot * 0.55), (0.02, z0 - foot * 0.3), (0.16, z0 - foot * 0.22), (0.16, z0 + 0.04), (0, z0 + 0.08)], closed=False)
    b.sweep(trim, plan, [(0, z1 - 0.2), (0.16, z1 - 0.1), (0.22, z1 + 0.06), (0, z1 + 0.1)], closed=False)
    c0, c1 = face.p(u - w * 0.22, z1 + d * 0.95, 0), face.p(u + w * 0.22, z1 + d * 0.95, 0)
    q = [Vector((*x, z1 + 0.08)) for x in bk.inset(plan, -0.14)]
    b.poly(cap, [q[0], q[1], c0], face.n - face.U + Z); b.poly(cap, [q[1], q[2], c1, c0], face.n + Z); b.poly(cap, [q[2], q[3], c1], face.n + face.U + Z)


def corner_loggia(b, F, S, z0, z1, w, wall, back, trim, frame, rail, style="hoops", top=None):
    """An open room cut out of the building's avenue corner, with a pier left standing on the corner itself. The walls need
    hole_pair() openings of the same size."""
    W, e = F.w, 0.4
    hx, hy = S.p(0, 0).x, F.p(0, 0).y
    b.box(wall, hx - e, hx - 0.004, hy + 0.004, hy + e, z0, z1, bottom=False)
    for za, zb, k in ((z0, z0 + 0.2, 0.07), (z1 - 0.3, z1 - 0.12, 0.06), (z1 - 0.12, z1 + 0.02, 0.12)): b.box(trim, hx - e - k, hx + k, hy - k, hy + e + k, za, zb, bev=0.02)
    d = Opening(W - w * 0.55, 1.5, z0, z0 + 2.45)
    fb_ = F.sub(-w); fb_.wall(back, W - w, W, z0, z1, [d], reveal=0.12); fb_.window(d, frame, nx=2, ny=3, reveal=0.12, t=0.08)
    d2 = Opening(w * 0.55, 1.4, z0 + 0.7, z0 + 2.45)
    sb = S.sub(-w); sb.wall(back, 0, w, z0, z1, [d2], reveal=0.12); sb.window(d2, frame, nx=2, ny=2, reveal=0.12, t=0.08, sill=trim)
    q = [(hx - w, hy), (hx, hy), (hx, hy + w), (hx - w, hy + w)]
    b.poly("Paver", [(*p, z0 + 0.01) for p in q], Z); b.poly("Cream", [(*p, z1 - 0.01) for p in q], -Z)
    b.rail([(hx - w + 0.15, hy + 0.12), (hx - e, hy + 0.12)], z0, rail, top, 1.0, style)
    b.rail([(hx - 0.12, hy + e), (hx - 0.12, hy + w - 0.15)], z0, rail, top, 1.0, style)
    pot(b, hx - w + 0.65, hy + w - 0.75, z0, 0.85, "bush")
    b.lantern((hx - w * 0.5, hy + w * 0.5, z1), 0.9, cap="Iron")


def hole_pair(W, w, z0, z1, **st):
    """The two openings of a corner_loggia: (for the front face, for the side face)."""
    e = 0.4
    c, k = (w + e - 0.15) / 2, w - e - 0.15
    st = dict(kind="hole", reveal=0.35, **st)
    return Opening(W - c, k, z0, z1, **st), Opening(c, k, z0, z1, **st)


def lean_to(b, face, u0, u1, v, rise, depth, m="Terra", rib="TerraLt", under="Timber", trim="White"):
    """A tiled lean-to roof over a gallery: v is the height of its eave."""
    P = face.p
    nrm = face.n * rise + Z * depth
    b.poly(m, [P(u0, v + rise), P(u1, v + rise), P(u1, v, depth), P(u0, v, depth)], nrm)
    b.poly(under, [P(u0, v + rise - 0.13), P(u1, v + rise - 0.13), P(u1, v - 0.12, depth), P(u0, v - 0.12, depth)], -nrm)
    b.poly(trim, [P(u0, v - 0.12, depth), P(u1, v - 0.12, depth), P(u1, v, depth), P(u0, v, depth)], face.n)
    for u, s in ((u0, -1), (u1, 1)): b.poly(trim, [P(u, v + rise - 0.13), P(u, v + rise), P(u, v, depth), P(u, v - 0.12, depth)], face.U * s)
    k = max(3, int((u1 - u0) / 0.43))
    for i in range(k):
        u = lerp(u0, u1, (i + 0.5) / k)
        b.beam(rib, P(u, v + rise + 0.05), P(u, v + 0.05, depth + 0.02), 0.13, 0.11)


def corner_lights(b, pts, z, n=8):
    """Festoon lights round a roof, post to post."""
    for x, y in pts: b.post("Iron", (x, y, z), 0.07, 2.7)
    for p, q in zip(pts, pts[1:]): b.string_lights((*p, z + 2.65), (*q, z + 2.65), n, 0.55)


def rect(w, d=D, g=0.0):
    return Building.rect(-w / 2 - g, w / 2 + g, -d / 2 - g, d / 2 + g)


# ================================================================ left row (sun on fronts)
def lacquer_house(b):
    """L_00_0_n0, Chinatown: cream walls in a red lacquer frame, jade skirt roofs, the top floors stepped back, a moon window
    on the corner side."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    fl = [4.6 + 3.3 * i for i in range(7)]
    zt, top, st = fl[6], 34.3, 0.85                                     # body, eave of the top roof, step back
    ops = [Opening(lerp(0, W, (i + 0.5) / 3), 2.7, 0.6, 3.75, kind="shop", frame="Lacquer", sign=("LacquerDk", "Brass") if i == 1 else None, riser="StoneDk",
                   front=("open", "panes", "wide")[i], blade=("fish", "Jade", "Brass") if i == 1 else None) for i in range(3)]
    for k, z in enumerate(fl[:-1]):
        ops += [Opening(lerp(0, W, (i + 0.5) / 3), 2.75, z + 0.1, z + 2.75, kind="loggia", back="Room" if (i + k) % 3 == 1 else "OchreLt", frame="LacquerDk", rail="Lacquer",
                        style="lattice", top="Brass", reveal=1.1, door=0.8) for i in range(3)]
        for i in range(3):                                              # rolled blinds and hung cloth: people live here
            u = lerp(0, W, (i + 0.5) / 3)
            if (i * 2 + k) % 3 == 0: F.box("TimberLt", u - 1.3, u + 1.3, z + (1.95, 1.6)[k % 2], z + 2.72, -0.28, -0.22, bev=0.0)
            elif (i + k) % 4 == 1: F.box(("Jade", "Coral", "OchreLt")[(i + k) % 3], u + 0.35, u + 1.15, z + 1.3, z + 2.7, -0.4, -0.36)
    fill(F, "Stucco", 0.6, zt, ops, rm="OchreLt")
    so = [Opening(2.2, 1.9, 0.6, 3.6, kind="shop", frame="Lacquer", riser="StoneDk")]
    so += ground((8.2, 10.1), 1.4, 1.4, 3.5, None, frame="LacquerDk", surround="Lacquer") + ground((14.0,), 1.6, 1.4, 3.5, None, frame="LacquerDk", surround="Lacquer")
    for z in (fl[1] - 0.75, fl[4] - 0.75): so.append(Opening(3.4, 4.1, z, z + 4.1, head="circle", frame="Lacquer", nx=5, ny=5, surround="Jade", sw=0.34, sd=0.18, t=0.14, glass="WinWarm"))
    for k, z in enumerate(fl[:-1]):                                     # paired windows gathered between two posts; calm wall beyond
        so += [Opening(u, 1.35, z + 0.65, z + 2.55, frame="LacquerDk", nx=2, ny=3, surround="Lacquer", sw=0.12, sill="Stone") for u in (8.25, 10.05)]
        if k % 2 == 0: so.append(Opening(14.0, 1.35, z + 0.65, z + 2.55, frame="LacquerDk", nx=2, ny=3, surround="Lacquer", sill="Stone"))
    fill(S, "Stucco", 0.6, zt, so)
    lite(B, "Stucco", 0.6, zt, fl[:-1:2], "LacquerDk")
    lite(L, "Stucco", 0.6, zt, fl[:-1:2], "LacquerDk", 4)
    b.part("timber")
    for f, us in ((F, (0.13, W / 3, 2 * W / 3, W - 0.13)), (S, (0.13, 6.75, 11.55, D - 0.13))):
        for u in us: f.box("Lacquer", u - 0.17, u + 0.17, 0.6, zt, 0, 0.2, bev=0.04)
        for z in (fl if f is F else (fl[0], fl[3], fl[6])): f.box("Lacquer", 0, f.w, z - 0.42, z - 0.12, 0, 0.15, bev=0.03)
        if f is S:
            for z in fl: f.box("Lacquer", 6.75, 11.55, z - 0.36, z - 0.16, 0, 0.12, bev=0.03)
        for z in (fl[:-1] if f is F else (fl[0], fl[3])):
            for u in us: f.box("Brass", u - 0.2, u + 0.2, z - 0.46, z - 0.08, 0.1, 0.25, bev=0.04)
    b.part("roofs")
    for z in (fl[0] - 0.1, fl[3] - 0.1):
        b.tiled("Jade", "JadeLt", (0, 0), W, D, z - 0.25, 1.0, (W - 0.1, D - 0.1), over=1.45, up=0.55, under="OchreLt", step=0.42, hip="Jade", nq=3, rafters="Lacquer")
    b.part("upper")                                                     # two floors set back behind a third skirt roof
    w2, d2 = W - 2 * st, D - 2 * st
    U = b.faces(rect(w2, d2))
    zu = (zt + 1.25, zt + 4.55)
    uo = [Opening(lerp(0, w2, (i + 0.5) / 3), 2.3, z, z + 2.5, kind="loggia", back="Cream", frame="LacquerDk", rail="Lacquer", style="lattice", top="Brass", reveal=1.0) for z in zu for i in range(3)]
    fill(U[0], "Stucco", zt, top, uo, rm="Cream")
    us = [Opening(u, 1.35, z + 0.4, z + 2.3, frame="LacquerDk", nx=2, ny=3, surround="Lacquer", sill="Stone") for z in zu for u in (1.9, 7.4, 9.2)]
    fill(U[1], "Stucco", zt, top, us)
    for f in U[2:]: f.rect("Stucco", 0, f.w, zt, top)
    for f in U[:2]:
        for u in ((0.13, w2 / 3, 2 * w2 / 3, w2 - 0.13) if f is U[0] else (0.13, 5.9, 10.7, d2 - 0.13)): f.box("Lacquer", u - 0.15, u + 0.15, zt, top, 0, 0.18, bev=0.04)
        f.box("Lacquer", 0, f.w, zu[1] - 0.42, zu[1] - 0.14, 0, 0.14, bev=0.03)
    attic(b, [f.sub(0.22) for f in U[:2]], "Lacquer", top - 1.6, top - 0.75, "Brass", 0.9, "LacquerDk", g=0.22)
    b.part("roofs")
    b.tiled("Jade", "JadeLt", (0, 0), W, D, zt - 0.35, 1.35, (w2 - 0.1, d2 - 0.1), over=1.45, up=0.55, under="OchreLt", step=0.42, hip="Jade", nq=3, rafters="Lacquer")
    b.tiled("Jade", "JadeLt", (0, 0), w2, d2, top - 0.15, 4.2, (0, d2 - w2 + 1), over=1.8, up=0.9, under="OchreLt", step=0.46, hip="JadeDk", rafters="Lacquer")
    b.part("lanterns")
    for z in (fl[0], fl[3], fl[6]):
        for u in (W / 6, W / 2, 5 * W / 6): b.lantern(F.p(u, z - 0.55, 1.15), 0.95)
        for u in (1.1, 6.0): b.lantern(S.p(u, z - 0.55, 1.15), 0.95)
    b.part("plants")
    for i, z in enumerate(fl[1:-1]):
        u = (0.14, 0.42, 0.7)[i % 3] * W
        b.trough(F.sub(0.12), u, u + W * 0.2, z + 0.6, "Timber")
    for x in (-3.6, 4.9): pot(b, x, -hy - 1.2, 0, 1.0, "round" if x < 0 else "bush", "JadeDk")


def tea_house(b):
    """L_00_0_n1, Chinatown: a tea house of white walls and timber galleries under a double jade roof, a moon window on the corner."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    z1, z2, z3, top = 4.7, 8.6, 12.5, 16.9
    ops = [Opening(2.3, 3.2, 0.6, 3.9, kind="shop", frame="TimberDk", riser="StoneDk", front="open"),
           Opening(W - 2.3, 3.2, 0.6, 3.9, kind="shop", frame="TimberDk", riser="StoneDk"),
           Opening(W / 2, 2.0, 0.6, 3.5, head="round", hh=1.0, kind="shop", frame="Lacquer", riser="StoneDk", door=0)]
    for z in (z1, z2, z3):
        ops += [Opening(lerp(0.4, W - 0.4, (i + 0.5) / 4), 1.7, z + 0.15, z + 2.75, frame="TimberDk", nx=3, ny=4, glass="Void" if (i + int(z)) % 3 else "GlassDim",
                        blind=("White", "SandLt")) for i in range(4)]
    fill(F, "Stucco", 0.6, top, ops, rm="Timber")
    so = [Opening(2.35, 2.5, 1.2, 3.7, head="circle", frame="TimberDk", nx=3, ny=3, surround="StoneDk", sw=0.26, sd=0.12, glass="WinWarm")]
    so += [Opening(2.35, 3.1, z2 - 0.75, z2 + 2.35, head="circle", frame="Lacquer", nx=4, ny=4, surround="Jade", sw=0.3, sd=0.16, t=0.13, glass="WinWarm")]
    for u in (6.6, 10.0, 13.6):
        so += [Opening(u, 1.35, z + 0.85, z + 2.6, frame="TimberDk", nx=2, ny=3, sill="Stone", surround="Timber", shutters="Jade" if u == 10.0 else None) for z in (z1, z2, z3)]
    so += [Opening(2.35, 1.7, z3 + 0.8, z3 + 2.6, frame="TimberDk", nx=3, ny=3, sill="Stone", surround="Timber", planter="Timber")]
    so += ground((6.5, 10.05, 14.2), 1.9, 1.5, 3.6, None, frame="TimberDk", surround="Timber", nx=3)
    fill(S, "Stucco", 0.6, top, so)
    lite(B, "Stucco", 0.6, top, (z1, z2, z3), "TimberDk")
    lite(L, "Stucco", 0.6, top, (z1, z2, z3), "TimberDk", 4)
    b.part("timber")
    for z in (z1, z2, z3):                                              # full-width galleries with posts
        F.box("TimberLt", 0.05, W - 0.05, z - 0.2, z, 0, 1.5, bev=0.05)
        F.box("Lacquer", 0.05, W - 0.05, z - 0.42, z - 0.2, 1.2, 1.42, bev=0.03, back=True)
        ps = [F.p(u, 0, d) for u, d in ((0.15, 0), (0.15, 1.38), (W - 0.15, 1.38), (W - 0.15, 0))]
        b.rail([(p.x, p.y) for p in ps], z, "Lacquer", "TimberDk", 1.0, "lattice")
        for i in range(5): b.box("Lacquer", *(lambda p: (p.x - 0.1, p.x + 0.1, p.y - 0.1, p.y + 0.1))(F.p(lerp(0.2, W - 0.2, i / 4), 0, 1.32)), z, z + (3.45 if z < z3 else 3.6))
        for i in range(4):                                              # fretwork under each beam
            a, c = lerp(0.2, W - 0.2, i / 4) + 0.1, lerp(0.2, W - 0.2, (i + 1) / 4) - 0.1
            zt = z + (3.45 if z < z3 else 3.6)
            for u, h in ((a + 0.22, 0.5), (a + 0.62, 0.26), (c - 0.22, 0.5), (c - 0.62, 0.26)):
                F.box("Lacquer", u - 0.03, u + 0.03, zt - h, zt, 1.29, 1.35, back=True)
            F.box("Lacquer", a, c, zt - 0.3, zt - 0.24, 1.29, 1.35, back=True)
    for i in range(5):
        p = F.p(lerp(0.2, W - 0.2, i / 4), 0, 1.32)
        b.column("Lacquer", p.x, p.y, 0, z1 - 0.42, 0.17, 8, "StoneDk")
    for u in (0.14, 4.7, 8.3, 11.8, D - 0.14): S.box("TimberDk", u - 0.14, u + 0.14, 0.6, top - 0.75, 0, 0.1, bev=0.03)
    for z in (z1, z2 + 3.1, top - 0.5): S.box("TimberDk", 0, D, z - 0.3, z - 0.06, 0, 0.12, bev=0.03)
    b.part("roofs")
    b.tiled("Jade", "JadeLt", (0, 0), W, D, z1 - 0.35, 0.95, (W - 0.1, D - 0.1), over=0.7, up=0.3, sides=(1,), under="TimberDk", nq=2)
    b.tiled("Jade", "JadeLt", (0, 0), W, D, top - 0.9, 2.0, (W - 3.2, D - 3.2), over=2.05, up=0.95, under="TimberDk", hip="JadeDk", sag=0.6, rafters="Lacquer")
    b.brackets("TimberDk", S, top - 1.2, (0.5, 4.7, 8.3, 11.8, D - 0.5), 1.4, 1.1, 0.2)
    b.part("upper")
    w2, d2 = W - 3.2, D - 3.2
    fs = b.faces(rect(w2, d2))
    for f in fs: f.rect("Stucco", 0, f.w, top, top + 2.6)
    attic(b, [f.sub(0.22) for f in fs[:2]], "TimberDk", top + 1.35, top + 2.2, "TimberDk", 1.0, "TimberDk", g=0.22)
    b.part("roofs")
    b.tiled("Jade", "JadeLt", (0, 0), w2, d2, top + 2.4, 3.0, (0, d2 - w2 + 1.5), over=1.55, up=0.95, under="TimberDk", hip="JadeDk", sag=0.6, rafters="Lacquer")
    b.tube("Brass", [(0, -1.5, top + 5.4), (0, -1.5, top + 6.7)], 0.09, 6, r1=0.02)
    b.bulb((0, -1.5, top + 6.0), 0.26, "Brass")
    b.part("lanterns")
    for z in (z2, z3, z3 + 3.8):
        for i in range(4): b.lantern(F.p(lerp(0.2, W - 0.2, (i + 0.5) / 4), z - 0.42, 1.3), 0.9 if i % 2 else 1.15)
    for u in (0.9, 6.6): b.lantern(S.p(u, z1 - 0.35, 0.5), 0.85)
    b.part("plants")
    for u in (4.0, 5.2): b.tree(S.p(u, 0, 0.85), 1.15, "bamboo")
    bed(b, hx + 0.35, hx + 1.45, -hy + 2.8, -hy + 6.6, 0, "StoneDk", 0.45)
    for z in (z1, z2, z3):
        b.trough(F.sub(1.5), 0.4 + (z % 3), 3.6 + (z % 3), z + 0.55, "TimberDk")
        pot(b, F.p(W - 0.7, 0, 0.9).x, F.p(0, 0, 0.9).y, z, 0.75)


def terrace_cafe(b):
    """L_00_0, carnival: three planted steps; the skywalk lands on the first terrace, under a scalloped glass-house crown."""
    W, hx, hy = b.w, b.w / 2, D / 2
    zt = 10.0                                                          # the terrace the skywalk's landing meets
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    ops = [Opening(lerp(0.3, W - 0.3, (i + 0.5) / 3), 2.8, 0.6, 4.1, head="seg", hh=0.5, kind="shop", frame="TealDk", awn=("RoseLt", "White") if i != 1 else None, front=("open", "panes", "wide")[i]) for i in range(3)]
    ops += [Opening(lerp(0.3, W - 0.3, (i + 0.5) / 3), 1.9, 5.9, 8.6, head="round", frame="White", nx=2, ny=3, surround="White", sw=0.24, key=True, sill="White", planter="Teal" if i != 1 else None) for i in range(3)]
    fill(F, "Rose", 0.6, zt, ops)
    so = [Opening(2.2, 2.6, 0.6, 4.1, head="seg", hh=0.5, kind="shop", frame="TealDk", awn=("RoseLt", "White")),
          Opening(2.2, 1.9, 5.9, 8.6, head="round", frame="White", nx=2, ny=3, surround="White", sw=0.24, key=True, sill="White", planter="Teal")]
    so += [Opening(u, 1.5, z, z + 2.1, head="seg", hh=0.3, frame="White", nx=2, ny=2, surround="White", sill="White") for u in (6.4, 10.0, 13.8) for z in (1.8, 6.2)]
    fill(S, "Rose", 0.6, zt, so)
    lite(B, "Rose", 0.6, zt, (0.8, 5.0))
    lite(L, "Rose", 0.6, zt, (0.8, 5.0), "White", 4)
    b.mould("White", rect(W), 4.95, b.STRING)
    b.mould("White", rect(W), zt - 0.55, b.CORNICE, 0.75)
    b.dentils("White", F, zt - 0.75)
    b.dentils("White", S, zt - 0.75)
    F.quoins(("White", "StoneLt"), 0, 0.7, 4.8, 1); F.quoins(("White", "StoneLt"), W, 0.7, 4.8, -1); S.quoins(("White", "StoneLt"), 0, 0.7, 4.8, 1)
    b.part("tier2")
    b.deck("Paver", -hx, hx, -hy, hy, zt)
    y2 = -hy + 3.6
    t2 = 17.2
    f2 = b.faces(Building.rect(-hx + 0.5, hx - 0.9, y2, hy - 0.4), zt)
    w2 = f2[0].w
    o2 = [Opening(lerp(0, w2, (i + 0.5) / 3), 2.3, 0.05, 3.1, head="round", hh=1.15, frame="TealDk", nx=3, ny=3, surround="White", sw=0.2, reveal=0.4, glass="Void") for i in range(3)]
    o2 += [Opening(lerp(0, w2, (i + 0.5) / 3), 1.5, 4.0, 6.0, head="seg", hh=0.3, frame="White", nx=2, ny=2, surround="White", sill="White", shutters="Teal", blind=("White", "OchreLt")) for i in range(3)]
    fill(f2[0], "RoseLt", 0, t2 - zt, o2)
    s2 = [Opening(u, 1.5, z, z + 2.1, head="seg", hh=0.3, frame="White", nx=2, ny=2, surround="White", sill="White", shutters="Teal" if z > 3 else None) for u in (1.9, 5.6, 9.4) for z in (0.7, 4.0)]
    fill(f2[1], "RoseLt", 0, t2 - zt, s2)
    lite(f2[2], "RoseLt", 0, t2 - zt, (0,)); lite(f2[3], "RoseLt", 0, t2 - zt, (0,), "White", 4)
    p2 = Building.rect(-hx + 0.5, hx - 0.9, y2, hy - 0.4)
    b.mould("White", p2, t2 - 0.6, b.CORNICE, 0.75)
    f2[0].awning(0.3, w2 - 0.3, 3.75, ("Teal", "White"), depth=1.7, drop=0.55)
    b.part("crown")                                                    # glass-house: arched ribs with blue lit glass
    b.deck("Turf", -hx + 0.5, hx - 0.9, y2, hy - 0.4, t2 + 0.02)
    xa, xb, ya, yb = -hx + 1.3, hx - 1.7, y2 + 2.2, hy - 1.4
    g0 = t2 + 0.9
    b.box("White", xa, xb, ya, yb, t2, g0, bev=0.05)
    mid, R = (xa + xb) / 2, (xb - xa) / 2
    ns, nb = 8, 7
    arc = [(mid - R * math.cos(math.pi * i / ns), g0 + 3.6 * math.sin(math.pi * i / ns) ** 0.85) for i in range(ns + 1)]
    for j in range(nb):
        y0, y1 = lerp(ya, yb, j / nb), lerp(ya, yb, (j + 1) / nb)
        for (x0, z0), (x1, z1) in zip(arc, arc[1:]):
            n = Vector((-(z1 - z0), 0, x1 - x0))
            m = "Clerestory" if j % 3 == 1 else ("TurqLt" if z0 + z1 > 2 * g0 + 5.4 else "GlassDim")
            b.poly(m, [(x0, y0, z0), (x1, y0, z1), (x1, y1, z1), (x0, y1, z0)], n)
    for j in range(nb + 1):
        y = lerp(ya, yb, j / nb)
        b.tube("White", [(x, y, z) for x, z in arc], 0.09 if j % nb else 0.16, 5, caps=False)
    for i in range(1, ns): b.beam("White", (arc[i][0], ya, arc[i][1] + 0.02), (arc[i][0], yb, arc[i][1] + 0.02), 0.07)
    for y, s in ((ya, -1), (yb, 1)):
        for (x0, z0), (x1, z1) in zip(arc, arc[1:]):
            b.poly("Clerestory", [(x0, y, g0), (x1, y, g0), (x1, y, z1), (x0, y, z0)] if z0 > g0 + 1e-3 and z1 > g0 + 1e-3 else
                   [(x0, y, g0), (x1, y, g0), (x1, y, z1) if z1 > z0 else (x0, y, z0)], (0, s, 0))
        for i in range(1, ns): b.beam("White", (arc[i][0], y + s * 0.02, g0), (arc[i][0], y + s * 0.02, arc[i][1]), 0.08)
        b.beam("White", (xa + 0.35, y + s * 0.02, g0 + 1.7), (xb - 0.35, y + s * 0.02, g0 + 1.7), 0.08)
    b.part("terrace")
    e = 0.2
    b.rail([(-hx + e, y2), (-hx + e, -hy + e), (-hx + 1.0, -hy + e)], zt + 0.25, "White", "Teal", 1.05, "hoops")
    b.rail([(hx - 3.0, -hy + e), (hx - e, -hy + e), (hx - e, hy - e)], zt + 0.25, "White", "Teal", 1.05, "hoops")
    b.rail([(-hx + 0.7, hy - 1), (-hx + 0.7, y2 + 0.2), (hx - 1.1, y2 + 0.2), (hx - 1.1, hy - 1)], t2 + 0.2, "White", "Teal", 1.0, "hoops")
    b.parasol((hx - 1.6, -hy + 1.7, zt), 1.25, ("White", "Teal"))
    b.parasol((-hx + 1.5, -hy + 2.0, zt), 1.2, ("White", "Rose"))
    corner_lights(b, [(-hx + 0.3, -hy + 0.4), (0, -hy + 0.4), (hx - 0.3, -hy + 0.4), (hx - 0.3, y2 + 3)], zt, 9)
    b.part("plants")
    b.trough(F.sub(0.32), W - 3.0, W - 0.2, zt + 0.6, "Teal")
    b.trough(S.sub(0.32), 0.3, 6.0, zt + 0.6, "Teal")
    b.trough(S.sub(0.32), 7.5, 13.0, zt + 0.6, "Teal")
    b.tree((hx - 1.3, y2 + 1.2, t2), 0.95, "round", ("BlossomP", "BlossomP", "BlossomW"))
    b.tree((-hx + 1.2, y2 + 1.0, t2), 0.8, "round")
    for x in (-3.6, -1.2, 1.2, 3.0): b.bush((x, y2 + 0.9, t2), 0.5, FLOWERS)
    b.trough(f2[0].sub(0.05), 0.4, w2 - 0.4, t2 - zt + 0.55, "Teal")


def garden_flats(b):
    """L_00_1, carnival: the tall lilac block. Its long side is a hanging garden: stacked arched balconies either side of a green wall."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    top, n, fh = 33.0, 8, 3.4
    fl = [5.0 + fh * i for i in range(n)]
    ops = [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 2.8, 0.6, 4.1, head="round", hh=1.2, kind="shop", frame="Teal", pv=i != 1, front=("panes", "panes", "open")[i]) for i in range(3)]
    for z in fl:
        ops += [Opening(u, 1.2, z + 0.55, z + 2.75, frame="Plum", nx=2, transom=0.74, surround="White", sw=0.17, hood="White", sill="White", blind=("White", "RoseLt")) for u in (1.5, W - 1.5)]
    fill(F, "Lilac", 0.6, top, ops)
    # the avenue front's middle: a three-sided bay running the full height
    b.part("bay")
    bu0, bu1, bd = W / 2 - 2.05, W / 2 + 2.05, 1.25
    P = lambda u, d: (F.p(u, 0, d).x, F.p(u, 0, d).y)
    plan = [P(bu0, 0), P(bu0 + 0.95, bd), P(bu1 - 0.95, bd), P(bu1, 0)]
    bz0, bz1 = fl[0] - 0.25, fl[-1] + 3.0
    bf = b.faces(plan, 0)[:3]
    for k, f in enumerate(bf):
        o = [Opening(f.w / 2, 0.95 if k != 1 else 1.7, z + 0.65, z + 2.75, frame="Plum", nx=1 if k != 1 else 2, ny=3, surround="White", sw=0.12, reveal=0.2,
                     blind=("OchreLt", "White"), hood=None) for z in fl]
        fill(f, "LilacLt", bz0, bz1, o)
    for z in fl[1:]: b.sweep("White", plan, [(0, z - 0.2), (0.12, z - 0.16), (0.16, z - 0.02), (0.05, z + 0.04), (0, z + 0.05)], closed=False)
    b.sweep("White", plan, [(-0.4, bz0 - 0.7), (-0.05, bz0 - 0.25), (0.16, bz0 - 0.15), (0.16, bz0 + 0.02), (0, bz0 + 0.06)], closed=False)
    b.prism("Copper", plan, bz1, bz1 + 0.12, top=False)
    c = F.p(W / 2, bz1 + 1.35, 0)
    for i in range(3):
        b.poly("Copper", [Vector((*plan[i], bz1 + 0.1)), Vector((*plan[i + 1], bz1 + 0.1)), c], Vector((0, -1, 1)) if i == 1 else Vector((-1 if i == 0 else 1, -0.6, 1)))
    b.part("walls")
    TERR = (1, 3, 5)                                                    # floors with a planted terrace on the middle bay
    # side: balconies at u 2.4 and 13.4 staggered, garden wall between
    so = [Opening(2.6, 3.0, 0.6, 4.1, head="round", hh=1.2, kind="shop", frame="Teal", pv=True)]
    so += ground((6.6, 9.8, 13.9), 1.9, 1.5, 4.0, frame="Teal")
    arch = dict(head="round", hh=1.1, kind="loggia", back="LilacLt", frame="Plum", rail="Plum", style="hoops", top="Teal", surround="White", sw=0.2)
    so += [Opening(u, 3.1, fl[0] + 0.05, fl[1] + 2.75, mid=fl[1] + 0.02, **{**arch, "hh": 1.45}) for u in (2.55, 13.9)]     # double-height order
    so += [Opening(u, w, fl[-1] + 0.05, fl[-1] + 2.75, **arch) for u, w in ((2.5, 2.9), (6.75, 2.5), (9.75, 2.5), (13.9, 2.9))]   # open top floor
    for i, z in list(enumerate(fl))[:-1]:
        if i > 1: so += [Opening(u, 2.9, z + 0.05, z + 2.85, **arch) for u in (2.5, 13.9)]
        if i in TERR: so += [Opening(u, 1.7, z + 0.06, z + 2.75, head="round", frame="Plum", nx=2, ny=3, surround="White", glass="WinWarm" if u < 8 else "Void") for u in (6.7, 9.7)]
        elif i % 2: so += [Opening(8.2, 2.6, z + 0.75, z + 2.6, head="seg", hh=0.4, frame="Plum", nx=4, ny=2, surround="White", sill="White")]
        else: so += [Opening(u, 1.15, z + 0.75, z + 2.6, head="round", frame="Plum", nx=2, ny=2, surround="White", sill="White") for u in (6.7, 9.7)]
    fill(S, "Lilac", 0.6, top, so)
    lite(B, "Lilac", 0.6, top, fl[::2]); lite(L, "Lilac", 0.6, top, fl[::2], "White", 4)
    b.part("trim")
    b.mould("White", rect(W), 4.7, b.STRING, 1.1)
    for z in (fl[2] - 0.42, fl[-1] - 0.42): b.mould("White", rect(W), z, b.CORNICE, 0.55)
    for f, us in ((F, (0.22, W - 0.22)), (S, (0.22, 4.95, 11.45, D - 0.22))):
        for u in us:
            f.box("LilacLt", u - 0.22, u + 0.22, 5.0, top - 1.7, 0, 0.12, bev=0.04)
            f.box("White", u - 0.3, u + 0.3, top - 1.9, top - 1.6, 0, 0.2, bev=0.05)
    for i, z in enumerate(fl):                                         # balconies thrown out from the loggias
        for u, k in ((2.5, 0), (13.9, 1)):
            if 2 <= i < n - 1 and (i + k) % 2 == 0: b.balcony(S, u - 1.75, u + 1.75, z + 0.04, 1.35, "White", "White", "hoops", "Teal", "White", planter="Teal")
    b.part("crown")
    b.mould("White", rect(W), top - 0.8, b.CORNICE)
    b.dentils("White", F, top - 1.02); b.dentils("White", S, top - 1.02)
    b.deck("Turf", -hx, hx, -hy, hy, top - 0.02)
    b.rail([(-hx + 0.2, hy - 0.2), (-hx + 0.2, -hy + 0.2), (hx - 0.2, -hy + 0.2), (hx - 0.2, hy - 0.2)], top, "White", "Teal", 1.1, "hoops")
    x0, x1, y0, y1 = -hx + 2.0, hx - 2.2, -hy + 5.4, hy - 1.6          # roof commons under a solar canopy
    pf = b.faces(Building.rect(x0, x1, y0, y1), top)
    for k, f in enumerate(pf):
        o = [Opening(lerp(0, f.w, (i + 0.5) / m), 1.5, 0.05, 2.5, head="round", frame="Plum", nx=2, ny=3, surround="White", glass="Void") for m in [3 if k in (0, 2) else 4] for i in range(m)] if k < 2 else []
        fill(f, "RoseLt", 0, 2.75, o)
    attic(b, [f.sub(0.02) for f in pf[:2]], "White", 2.75 + 0.12, 3.35, "White", 0.8, "White")
    for f in pf[2:]: f.rect("RoseLt", 0, f.w, 2.7, 3.4)
    b.mould("White", Building.rect(x0, x1, y0, y1), top + 3.45, b.CORNICE, 0.6)
    b.deck("White", x0, x1, y0, y1, top + 3.9)
    b.solar(x0 - 0.5, x1 + 0.6, y0 - 1.6, y1, top + 4.5, 0.16, cells=(5, 7))
    for x in (x0 + 0.2, x1 - 0.2):
        for y in (y0 - 1.3, (y0 + y1) / 2, y1 - 0.4):
            b.post("White", (x, y, top + (0 if y < y0 else 3.9)), 0.12, (4.35 if y < y0 else 0.5) + (y - y0 + 1.6) * 0.16)
    b.part("plants")
    for k, i in enumerate(TERR): terrace(b, S, 5.25, 11.15, fl[i] + 0.02, 1.55, "White", trees=1 + k % 2)
    for u in (0.6, 2.4, 4.4, 6.6, 8.6, 11.0, 13.2, 15.2): b.strand(S.p(u, top, 0.3), b.rnd.uniform(1.2, 2.6), S.n, 0.26)
    b.tree((hx - 1.8, -hy + 2.3, top), 1.35, "round", ("BlossomP", "BlossomP", "BlossomW"))
    b.tree((-hx + 2.2, -hy + 2.0, top), 1.15, "round")
    b.tree((hx - 1.2, 1.0, top), 0.9, "cypress"); b.tree((hx - 1.2, 3.6, top), 1.0, "cypress")
    bed(b, -1.3, 1.6, -hy + 0.8, -hy + 2.0, top, "Teal", 0.5)
    bed(b, hx - 1.6, hx - 0.6, -hy + 4.4, hy - 6.6, top, "Teal", 0.5)


def studio_house(b):
    """L_00_2, Indigo: a rose painter's house, curved gable to the avenue, bow windows and a north-light studio."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    fl, top = [4.8, 8.4, 12.0, 15.6], 19.4
    ops = [Opening(2.4, 3.1, 0.6, 4.0, head="seg", hh=0.45, kind="shop", frame="Indigo", pv=True),
           Opening(W - 2.4, 3.1, 0.6, 4.0, head="seg", hh=0.45, kind="shop", frame="Indigo", pv=True, front="open"),
           Opening(W / 2, 1.35, 0.6, 3.7, head="round", frame="Indigo", nx=2, ny=3, surround="White", sw=0.2, glass="Void")]
    for i, z in enumerate(fl):
        ops += [Opening(u, 1.35, z + 0.6, z + 2.75, head="seg", hh=0.25, frame="White", nx=2, ny=3, surround="White", sw=0.18, key=True, sill="White",
                        shutters="Indigo" if i % 2 else None, planter="Timber" if i % 2 == 0 else None, blind=("White", "OchreLt")) for u in (1.75, W - 1.75)]
        ops += [Opening(W / 2, 2.3, z + 0.1, z + 2.75, head="seg", hh=0.35, frame="White", nx=3, ny=3, surround="White", sw=0.2, glass="Void")]
    fill(F, "Rose", 0.6, top, ops)
    so = [Opening(u, 1.35, z + 0.6, z + 2.6, head="seg", hh=0.25, frame="White", nx=2, ny=3, surround="White", key=True, sill="White", shutters="Indigo" if j % 2 == 0 else None,
                  planter="Timber" if (i + j) % 3 == 0 else None) for i, z in enumerate(fl) for j, u in enumerate((3.2, 8.4, 11.0, 14.4)) if j or z == fl[-1]]
    so += [Opening(2.2, 2.4, 0.6, 4.0, head="seg", hh=0.45, kind="shop", frame="Indigo", awn=("Indigo", "White"))]
    so += ground((8.4, 11.0, 14.4), 1.7, 1.5, 3.7, "seg", 0.3, frame="Indigo", key=True)
    fill(S, "Rose", 0.6, top, so)
    lite(B, "Rose", 0.6, top, fl); lite(L, "Rose", 0.6, top, fl, "White", 4)
    b.part("trim")
    for z in fl[1:]: b.balcony(F, W / 2 - 1.7, W / 2 + 1.7, z + 0.08, 1.25, "White", "Iron", "hoops", "Brass", "White")
    b.mould("White", rect(W), 4.4, b.STRING, 1.1)
    F.quoins(("White", "StoneLt"), 0, 0.7, top - 1, 1); F.quoins(("White", "StoneLt"), W, 0.7, top - 1, -1); S.quoins(("White", "StoneLt"), 0, 0.7, top - 1, 1)
    b.mould("White", rect(W), top - 0.7, b.CORNICE, 0.9)
    b.dentils("White", F, top - 0.95); b.dentils("White", S, top - 0.95)
    bay(b, S, 3.3, 3.5, 1.15, fl[:-1], 3.0, "RoseLt", "White", "White", ny=3, head=None)
    rain_pipe(b, S, 6.6, top - 0.7)
    b.part("gable")                                                    # shaped gable: scrolls stepping up to a round light
    b.deck("White", -hx, hx, -hy, hy, top + 0.01)
    if b.side > 0:                                                     # the camera would see the scrolls edge-on there: a straight parapet
        F.box("Rose", 0, W, top - 0.02, top + 1.25, -0.4, 0.0, back=True)
        F.box("White", -0.08, W + 0.08, top + 1.25, top + 1.5, -0.5, 0.12, bev=0.05, back=True)
        for u in (0.35, W / 2, W - 0.35): b.bulb(F.p(u, top + 1.72, -0.2), 0.3, "White")
    else:
        g = [(0.2, 0), (0.2, 1.3)]
        for (cu, cv, r, a0, a1) in ((0.2, 2.45, 1.15, -90, -8), (2.55, 2.45, 1.2, 172, 98), (2.4, 4.75, 1.1, -90, -8), (W / 2, 4.75, W / 2 - 3.5, 180, 90)):
            g += [(cu + r * math.cos(math.radians(lerp(a0, a1, k / 6))), cv + (r if cu != W / 2 else 1.9) * math.sin(math.radians(lerp(a0, a1, k / 6)))) for k in range(7)]
        g = g + [(W - u, v) for u, v in reversed(g[:-1])]
        o = Opening(W / 2, 2.0, top + 1.5, top + 3.5, head="circle", frame="White", nx=2, ny=2, surround="White", sw=0.26, glass="Clerestory")
        ff = F.sub(-0.15)
        ff.poly("Rose", [(u, top + v) for u, v in g])
        ff.sub(-0.45).poly("Rose", [(u, top + v) for u, v in g], 0, -F.n)
        clean = [q for k, q in enumerate(g) if not k or math.dist(q, g[k - 1]) > 0.02]
        hi, lo = bk.inset(clean, -0.12), bk.inset(clean, 0.12)             # one mitred coping, overhanging both faces
        for k in range(len(clean) - 1):
            a, c, d, e = [(u, top + v) for u, v in (hi[k], hi[k + 1], lo[k + 1], lo[k])]
            n = F.U * (a[1] - c[1]) + Z * (c[0] - a[0])
            ff.poly("White", [a, c, d, e], 0.13)
            b.poly("White", [ff.p(*a, 0.13), ff.p(*c, 0.13), ff.p(*c, -0.58), ff.p(*a, -0.58)], n)
            b.poly("White", [ff.p(*e, 0.13), ff.p(*d, 0.13), ff.p(*d, 0), ff.p(*e, 0)], -n)
            b.poly("White", [ff.p(u, v, -0.58) for u, v in (a, c, d, e)], -F.n)
        ff.ring("White", bk.inset(o.outline(), -0.28), o.outline(), 0, 0.12)
        ff.poly("Clerestory", o.outline(), 0.03)
        for a in (0, 1):
            if a: ff.box("White", W / 2 - 0.05, W / 2 + 0.05, o.v0, o.v1, 0.03, 0.1)
            else: ff.box("White", o.u0, o.u1, (o.v0 + o.v1) / 2 - 0.05, (o.v0 + o.v1) / 2 + 0.05, 0.03, 0.1)
        F.box("White", 0, W, top - 0.02, top + 0.4, -0.75, 0.0, bev=0.06, back=True)
        for u in (0.3, W - 0.3): b.bulb(ff.p(u, top + 1.75, -0.2), 0.3, "White")
        b.bulb(ff.p(W / 2, top + 7.0, -0.2), 0.36, "Brass")
    b.part("roofs")
    b.gable("Terra", "TerraLt", -hx + 0.55, hx - 0.55, -hy + 0.7, hy - 0.4, top, 5.2, "y", 0.35, "Rose", "White")
    sl = 5.2 / (hx - 0.55)
    for y in (-3.6, 0.2, 4.0):                                          # studio skylights with blue lit fronts
        x1, z0 = hx - 1.3, top + sl * 1.0
        b.box("White", x1 - 2.4, x1, y - 1.05, y + 1.05, z0 - 0.4, z0 + 1.9, bottom=False)
        b.poly("Clerestory", [(x1 + 0.02, y - 0.85, z0 + 0.25), (x1 + 0.02, y + 0.85, z0 + 0.25), (x1 + 0.02, y + 0.85, z0 + 1.7), (x1 + 0.02, y - 0.85, z0 + 1.7)], (1, 0, 0))
        for q in (-0.28, 0.28): b.box("White", x1, x1 + 0.08, y + q - 0.04, y + q + 0.04, z0 + 0.25, z0 + 1.7)
        b.gable("Copper", "CopperDk", x1 - 2.6, x1 + 0.1, y - 1.05, y + 1.05, z0 + 1.9, 0.7, "x", 0.12, "White", "White", 0.7)
    for y in (hy - 3.2,):
        b.box("Brick", -1.9, -0.7, y, y + 1.6, top + 3, top + 7.2); b.sweep("Stone", Building.rect(-1.9, -0.7, y, y + 1.6), [(0, top + 6.7), (0.14, top + 6.8), (0.14, top + 7.1), (0, top + 7.2)])
        for q in (0.4, 1.2): b.lathe("Terra", (-1.3, y + q, top + 7.2), [(0.2, 0), (0.15, 0.7), (0.2, 0.75), (0.2, 0.9), (0, 0.9)], 7)
    b.part("plants")
    S.ivy([(12.7, 3, 1.7, 3.2), (12.7, 8, 0.9, 5), (12.9, 13, 2.2, 3.5), (10, 15, 2.4, 1.6)], 560, avoid=so, size=0.28, flowers=("BlossomL",))
    steps(F, W / 2, 1.35)
    pot(b, -1.42, -hy - 0.65, 0, 0.95, "cypress", "Indigo")
    blade_sign(F, 7.0, 3.3, "leaf", "LeafB", "Indigo")


def dormer_house(b):
    """L_00_2_m, Indigo: ochre plaster, a deep terracotta roof with dormers and flower boxes on every sill."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    fl, top = [4.7, 8.2, 11.7], 15.4
    ops = [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 2.7, 0.6, 4.0, head="round", hh=1.1, kind="loggia" if i == 1 else "shop", frame="JadeDk", back="OchreLt", entry=True, reveal=1.6 if i == 1 else 0.45, front="open", blade=("cup", "OchreLt", "JadeDk") if i == 2 else None) for i in range(3)]
    for i, z in enumerate(fl):
        ops += [Opening(u, 1.2, z + 0.65, z + 2.65, head="chop", hh=0.22, frame="White", nx=2, transom=0.7, surround="Cream", sill="Cream", shutters="JadeDk",
                        planter="Timber" if i != 1 else None) for u in ((1.6,) if i < 2 else (1.6, W - 1.6))]
        ops += [Opening(4.95 if i < 2 else W / 2, 3.1, z + 0.05, z + 2.75, head="seg", hh=0.5, kind="loggia", back="OchreLt", frame="JadeDk", rail="Iron", style="hoops", top="Timber", surround="Cream")]
    cut = [hole_pair(W, 3.1, z + 0.05, z + 2.8) for z in fl[:2]]
    ops += [c[0] for c in cut]
    fill(F, "Ochre", 0.6, top, ops)
    for z in fl[:2]: corner_loggia(b, F, S, z + 0.05, z + 2.8, 3.1, "Ochre", "OchreLt", "Cream", "JadeDk", "Iron", "hoops", "Timber")
    so = [Opening(u, 1.25, z + 0.65, z + 2.65, head="seg", hh=0.22, frame="White", nx=2, ny=3, surround="Cream", sill="Cream", shutters="JadeDk", planter="Timber" if (i + j) % 2 == 0 else None)
          for i, z in enumerate(fl) for j, u in enumerate((2.0, 5.6, 11.2, 14.4)) if j or i == 2] + [c[1] for c in cut]
    so += [Opening(2.2, 2.5, 0.6, 4.0, head="round", hh=1.1, kind="shop", frame="JadeDk", awn=("JadeLt", "White"))]
    so += ground((5.6, 11.2, 14.4), 1.7, 1.4, 3.8, frame="JadeDk", surround="Cream")
    fill(S, "Ochre", 0.6, top, so)
    lite(B, "Ochre", 0.6, top, fl); lite(L, "Ochre", 0.6, top, fl, "White", 4)
    b.part("trim")
    b.mould("Cream", rect(W), 4.25, b.STRING, 1.1)
    b.mould("Cream", rect(W), top - 0.65, b.CORNICE, 0.8)
    for f in (F, S): b.brackets("Timber", f, top - 0.2, [lerp(0.3, f.w - 0.3, i / 6) for i in range(7)], 0.75, 0.6, 0.16)
    F.quoins(("Cream", "StoneLt"), 0, 0.7, 4.2, 1); S.quoins(("Cream", "StoneLt"), 0, 0.7, 4.2, 1)
    b.balcony(F, 3.0, 6.9, fl[1] + 0.05, 1.3, "Cream", "Iron", "pv", "Timber", "Cream")
    b.part("roofs")
    b.tiled("Terra", "TerraLt", (0, 0), W, D, top - 0.1, 5.6, (0, D - W - 0.4), over=0.85, up=0.0, sag=0.0, under="Timber", hip="TerraDk", rafters="Timber")
    big_dormer(b, hx - 1.0, -1.6, top + 1.35, 1, "OchreLt")
    big_dormer(b, 0, -hy + 1.05, top + 1.35, 0, "OchreLt")
    rain_pipe(b, S, 4.1, top - 0.7)
    b.box("Brick", -0.6, 0.6, 3.4, 4.6, top + 3.6, top + 7.4); b.sweep("Stone", Building.rect(-0.6, 0.6, 3.4, 4.6), [(0, top + 6.9), (0.14, top + 7.0), (0.14, top + 7.3), (0, top + 7.4)])
    b.turbine((0, -2.2, top + 5.6), 2.3, 0.6)
    b.part("plants")
    trellis(b, S, 7.4, 9.4, 1.0, 13.2, "TimberLt", "BlossomY")
    for u in (3.7, 7.55): b.tree(F.p(u, 0, 0.7), 0.7, "cypress")


def big_dormer(b, x, y, z, side, wall, w=1.55, h=1.65, dp=2.8):
    """A wide studio dormer facing +x (side 1) or -y (side 0): a row of lights under a lean-to of solar glass."""
    r = (x - dp, x, y - w, y + w) if side else (x - w, x + w, y, y + dp)
    f = b.faces(Building.rect(*r), 0)[1 if side else 0]
    b.box(wall, *r, z - 0.9, z + h, bottom=False)
    f.box("White", 0.12, 2 * w - 0.12, z + 0.05, z + h - 0.12, 0, 0.1, bev=0.03)
    for i in range(3):
        a, c = lerp(0.22, 2 * w - 0.22, i / 3) + 0.05, lerp(0.22, 2 * w - 0.22, (i + 1) / 3) - 0.05
        f.rect("Clerestory", a, c, z + 0.2, z + h - 0.27, 0.105)
    P = f.p
    a, c, e, rise = -0.25, 2 * w + 0.25, 0.4, 0.75
    b.poly("White", [P(a, z + h - 0.02, e), P(c, z + h - 0.02, e), P(c, z + h + rise - 0.02, -dp), P(a, z + h + rise - 0.02, -dp)], -Z)
    for u, s in ((a, -1), (c, 1)): b.poly("White", [P(u, z + h - 0.06, e), P(u, z + h + 0.1, e), P(u, z + h + rise + 0.1, -dp), P(u, z + h - 0.06, -dp)], f.U * s)
    b.poly("White", [P(a, z + h - 0.06, e), P(c, z + h - 0.06, e), P(c, z + h + 0.1, e), P(a, z + h + 0.1, e)], f.n)
    b.poly("Iron", [P(a, z + h + 0.1, e), P(c, z + h + 0.1, e), P(c, z + h + rise + 0.1, -dp), P(a, z + h + rise + 0.1, -dp)], Z)
    for i in range(3):
        for k in range(2):
            u0, u1, t0, t1 = lerp(a, c, i / 3) + 0.05, lerp(a, c, (i + 1) / 3) - 0.05, k / 2 + 0.02, (k + 1) / 2 - 0.02
            b.poly("Solar" if (i + k) % 2 else "SolarLt", [P(u, z + h + 0.13 + rise * t, lerp(e, -dp, t)) for u, t in ((u0, t0), (u1, t0), (u1, t1), (u0, t1))], Z)


def twin_gables(b):
    """L_01_0, Indigo: two narrow fronts, brick and rose, sharing a party wall, a chimney row and a solar slope."""
    W, hx, hy = b.w, b.w / 2, D / 2
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    halves = ((-hx, 0.0, "Rose", "RoseLt", "White", 22.6, "Indigo"), (0.0, hx, "Brick", "BrickLt", "Sand", 19.4, "JadeDk"))
    for i, (x0, x1, m, mt, tr, top, fr) in enumerate(halves):
        b.part("walls")
        F, S, B, L = b.faces(Building.rect(x0, x1, -hy, hy))
        w = x1 - x0
        fl = [4.6 + 3.5 * k for k in range(int((top - 4.6) / 3.5))]
        ops = [Opening(w / 2, w - 1.5, 0.6, 3.9, head="seg", hh=0.4, kind="shop", frame=fr, pv=i == 1, awn=("Rose", "White"), front="open" if i else "panes")]
        for z in fl:
            if i: ops += [Opening(u, 1.35, z + (0.06 if z == fl[2] else 0.6), z + 2.65, head="round", frame="White", nx=2, ny=3, surround=tr, key=True, sill=None if z == fl[2] else tr, planter="Timber" if z == fl[1] else None) for u in (1.55, w - 1.55)]
            else: ops += [Opening(u, 1.05, z + (0.06 if z == fl[1] else 0.6), z + 2.65, frame="White", nx=1, transom=0.72, surround=tr, sill=None if z == fl[1] else tr, hood=tr) for u in (1.2, w / 2, w - 1.2)]
        fill(F, m, 0.6, top, ops)
        if i:
            so = [Opening(u, 1.3, z + 0.6, z + 2.6, head=("seg", "round", None, "round")[k % 4], hh=None if k % 2 else 0.3, frame="White", nx=2, ny=3, surround=tr, sill=tr) for k, z in enumerate(fl) for u in ((11.2, 13.4) if k % 2 == 0 else (12.3,))]
            so += [Opening(2.0, 2.2, 0.6, 3.9, head="seg", hh=0.4, kind="shop", frame=fr)]
            so += ground((5.4, 11.2, 13.4), 1.8, 1.4, 3.8, "seg", 0.35, frame=fr, surround=tr, key=True)
            fill(S, m, 0.6, top, so)
            bay(b, S, 3.9, 3.9, 1.05, fl, 2.95, "BrickLt", tr, "White", head="seg", hh=0.3)
            b.part("trim")
            for w0, z0, z1 in ((1.15, 0.6, 9.2), (0.85, 9.2, top + 0.1)):       # chimney breast, shouldered
                S.box("BrickDk", 8.3 - w0, 8.3 + w0, z0, z1, 0, 0.42, bev=0.05)
                S.box(tr, 8.3 - w0 - 0.08, 8.3 + w0 + 0.08, z1 - 0.14, z1 + 0.06, 0, 0.52, bev=0.04)
            S.bricks(("BrickDk", "BrickLt"), 9.6, D - 0.6, 5, top - 1.5, 12, avoid=so)
            rain_pipe(b, S, 15.6, top - 0.6)
        else:
            S.rect(m, 0, D, 0.6, top)
            lite(L, m, 0.6, top, fl, "White", 4)
        lite(B, m, 0.6, top, fl, "White", 2)
        b.part("trim")
        F.quoins((tr, "StoneLt"), 0, 0.7, top - 0.8, 1); F.quoins((tr, "StoneLt"), w, 0.7, top - 0.8, -1)
        if i: S.quoins((tr, "StoneLt"), 0, 0.7, top - 0.8, 1)
        for z in fl: F.box(tr, 0, w, z - 0.2, z - 0.02, 0, 0.12, bev=0.03)
        b.balcony(F, 0.7, w - 0.7, fl[2] + 0.02 if i else fl[1] + 0.02, 1.2, tr, "Iron", "hoops", "Brass", tr)
        b.mould(tr, Building.rect(x0, x1, -hy, hy), top - 0.6, b.CORNICE, 0.72)
        b.part("roofs")
        rise = 4.2
        b.gable("Terra" if i else "TerraDk", "TerraLt" if i else "Terra", x0, x1, -hy, hy, top, rise, "y", 0.4, m, tr)
        f = F.sub(0.02)
        o = Opening(w / 2, 1.5, top + 0.75, top + 2.25, head="circle")
        f.ring(tr, bk.inset(o.outline(), -0.22), o.outline(), 0, 0.12)
        f.poly("Clerestory", o.outline(), 0.02)
        f.box("White", w / 2 - 0.045, w / 2 + 0.045, o.v0, o.v1, 0.02, 0.09); f.box("White", o.u0, o.u1, top + 1.455, top + 1.545, 0.02, 0.09)
        n = rise / (w / 2)                                              # solar slope facing the camera side
        for y in (-6.2, -3.7, -1.2, 1.3):
            for k in range(2):
                xa, xb = lerp(x1 - 0.5, (x0 + x1) / 2 + 0.4, k / 2), lerp(x1 - 0.5, (x0 + x1) / 2 + 0.4, (k + 1) / 2) + 0.08
                h = lambda x: top + (x1 - x) * n + 0.3
                b.poly("Solar" if (k + int(y)) % 2 else "SolarLt", [(xa, y, h(xa)), (xa, y + 2.3, h(xa)), (xb, y + 2.3, h(xb)), (xb, y, h(xb))], (n, 0, 1))
    b.part("roofs")
    y0, zc = 8.3 - hy, 23.6                                             # the side wall's chimney breast carries on as its own stack
    b.box("BrickDk", hx - 0.75, hx + 0.42, y0 - 0.85, y0 + 0.85, 18.6, zc, bev=0.05)
    b.sweep("Sand", Building.rect(hx - 0.75, hx + 0.42, y0 - 0.85, y0 + 0.85), [(0, zc - 0.6), (0.14, zc - 0.5), (0.14, zc - 0.14), (0, zc + 0.04)])
    b.deck("Sand", hx - 0.75, hx + 0.42, y0 - 0.85, y0 + 0.85, zc + 0.04)
    for q in (-0.5, 0.0, 0.5): b.lathe("Terra", (hx - 0.16, y0 + q, zc), [(0.19, 0), (0.14, 0.6), (0.19, 0.65), (0.19, 0.85), (0, 0.85)], 7)
    for x, y, zc in ((-hx / 2, 4.6, 28.6),):
        b.box("Brick", x - 0.75, x + 0.75, y, y + 1.3, zc - 4.5, zc); b.sweep("Stone", Building.rect(x - 0.75, x + 0.75, y, y + 1.3), [(0, zc - 0.7), (0.15, zc - 0.6), (0.15, zc - 0.2), (0, zc)])
        for q in (-0.4, 0.0, 0.4): b.lathe("Terra", (x + q, y + 0.65, zc), [(0.17, 0), (0.13, 0.6), (0.17, 0.65), (0.17, 0.8), (0, 0.8)], 6)


# ================================================================ right row (fronts in shade, sides in sun)
def bakery_flats(b):
    """R_00_0_n0, carnival: warm ochre, bow balconies stacked over a striped bakery front, a vine pergola on the roof."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    fl, top = [4.8, 8.3, 11.8, 15.3], 20.9
    ops = [Opening(2.2, 3.0, 0.6, 4.0, head="round", hh=1.2, kind="shop", frame="TealDk", pv=True), Opening(W - 2.2, 3.0, 0.6, 4.0, head="round", hh=1.2, kind="shop", frame="TealDk", awn=("Terra", "Cream"), front="open"),
           Opening(W / 2, 1.4, 0.6, 3.6, head="round", frame="TealDk", nx=2, ny=3, surround="Cream", sw=0.2, glass="Void")]
    for i, z in enumerate(fl):
        ops += [Opening(u, 1.9, z + 0.06, z + 2.75, head="round", frame="Cream", nx=2, ny=3, surround="Cream", sw=0.2, key=True, blind=("Cream", "RoseLt"), glass="Void" if (i + k) % 3 else "GlassDim") for k, u in enumerate((2.2, W - 2.2)) if k == 0 or i < 3]
    cut = hole_pair(W, 3.4, fl[3] + 0.05, fl[3] + 2.85)
    ops.append(cut[0])
    fill(F, "Ochre", 0.6, top, ops)
    corner_loggia(b, F, S, fl[3] + 0.05, fl[3] + 2.85, 3.4, "Ochre", "OchreLt", "Cream", "TealDk", "Teal", "bars", "Brass")
    so = [Opening(2.2, 3.0, 0.6, 4.0, head="round", hh=1.2, kind="shop", frame="TealDk", awn=("Terra", "Cream"))]
    so += [Opening(u, 1.4, z + 0.7, z + 2.7, head="round", frame="Cream", nx=2, ny=3, surround="Cream", key=True, sill="Cream", shutters="Teal" if j % 2 else None, planter="Teal" if (i + j) % 2 == 0 else None)
           for i, z in enumerate(fl) for j, u in enumerate((2.3, 5.4, 7.7, 14.2)) if j or i < 3] + [cut[1]]
    so += ground((6.5, 14.2), 2.0, 1.4, 3.9, frame="TealDk")
    fill(S, "Ochre", 0.6, top, so)
    lite(B, "Ochre", 0.6, top, fl); lite(L, "Ochre", 0.6, top, fl, "Cream", 4)
    b.part("trim")
    for z in (fl[1], fl[3]):                                            # long balconies of solar glass
        b.balcony(F, 0.45, W - (0.45 if z == fl[1] else 3.7), z + 0.02, 1.35, "Cream", "Teal", "pv", "Brass", "Cream", plants=False)
        n = 5 if z == fl[1] else 3                                      # panelled underside: the camera looks up at it
        for i in range(n):
            a, c = lerp(0.6, W - (0.6 if z == fl[1] else 3.85), i / n) + 0.1, lerp(0.6, W - (0.6 if z == fl[1] else 3.85), (i + 1) / n) - 0.1
            b.poly("OchreLt", [F.p(a, z - 0.235, 0.15), F.p(c, z - 0.235, 0.15), F.p(c, z - 0.235, 1.2), F.p(a, z - 0.235, 1.2)], -Z)
        for u in ((0.6, W - 2.6) if z == fl[1] else (0.6,)): b.trough(F.sub(1.38), u, u + 1.9, z + 0.62, "Timber", 0.3)
    for z, u in ((fl[0], 2.2), (fl[2], 2.2)):                           # shallow window rails
        a, c = F.p(u - 1.05, 0, 0.22), F.p(u + 1.05, 0, 0.22)
        F.box("Cream", u - 1.15, u + 1.15, z - 0.14, z + 0.04, 0, 0.32, bev=0.03)
        b.rail([(a.x, -hy), (a.x, a.y), (c.x, c.y), (c.x, -hy)], z + 0.04, "Teal", "Brass", 0.95, "bars", step=0.26)
    for z in (fl[0], fl[2]):                                            # bow balconies on the corner side
        for u in (W - 2.2,):
            pts = [F.p(u - 1.6 * math.cos(math.pi * k / 8), 0, 0.25 + 1.2 * math.sin(math.pi * k / 8)) for k in range(9)]
            pl = [(p.x, p.y) for p in pts]
            base = [(F.p(u - 1.6, 0, 0).x, -hy)] + pl + [(F.p(u + 1.6, 0, 0).x, -hy)]
            b.prism("Cream", base, z - 0.2, z + 0.02, bev=0.04)
            b.prism("Cream", bk.inset(base, 0.35), z - 0.45, z - 0.2, top=False)
            b.rail([(x * 1.0, y) for x, y in bk.inset(base, 0.1)[1:-1]], z + 0.02, "Teal", "Brass", 1.0, "bars", step=0.26)
            if b.rnd.random() < 0.8: b.trough(F.sub(1.32), u - 0.7, u + 0.7, z + 0.62, "Timber", 0.3)
    b.mould("Cream", rect(W), 4.45, b.STRING, 1.1)
    F.quoins(("Cream", "StoneLt"), 0, 0.7, top - 2.4, 1); F.quoins(("Cream", "StoneLt"), W, 0.7, fl[3] - 0.3, -1); S.quoins(("Cream", "StoneLt"), 0, 0.7, fl[3] - 0.3, 1)
    attic(b, [F.sub(0.22), S.sub(0.22)], "Cream", top - 1.65, top - 0.95, g=0.22)
    b.mould("Cream", rect(W, D, 0.22), top - 0.75, b.CORNICE)
    b.mould("Cream", rect(W, D, 0.0), top - 2.05, b.STRING, 1.0)
    b.part("roof")
    b.deck("Turf", -hx - 0.25, hx + 0.25, -hy - 0.25, hy + 0.25, top)
    b.rail([(-hx + 0.2, hy - 0.2), (-hx + 0.2, -hy + 0.2), (hx - 0.2, -hy + 0.2), (hx - 0.2, hy - 0.2)], top, "Teal", "Brass", 1.05, "bars")
    for x in (-hx + 1.2, 0, hx - 1.2):
        for y in (-hy + 1.2, -hy + 5.0, -hy + 8.8): b.post("Timber", (x, y, top), 0.14, 2.7)
        b.beam("Timber", (x, -hy + 0.6, top + 2.75), (x, -hy + 9.4, top + 2.75), 0.16, 0.2)
    for k in range(11): b.beam("TimberLt", (-hx + 0.6, -hy + 0.9 + k * 0.8, top + 2.92), (hx - 0.6, -hy + 0.9 + k * 0.8, top + 2.92), 0.1, 0.14)
    b.solar(-hx + 1, hx - 1, 2.0, hy - 1.0, top + 2.2, 0.2, cells=(5, 4))
    for x in (-hx + 1.2, hx - 1.2):
        b.post("Iron", (x, 2.2, top), 0.1, 2.2); b.post("Iron", (x, hy - 1.2, top), 0.1, 3.2)
    b.part("plants")
    for k in range(16): b.blob(b.leaves() if k % 4 else "BlossomL", (b.rnd.uniform(-hx + 0.7, hx - 0.7), b.rnd.uniform(-hy + 0.9, -hy + 9), top + 3.05), b.rnd.uniform(0.45, 0.8), 0.5)
    for u in range(1, 10, 2): b.strand(F.p(u, top + 2.8, -0.7), b.rnd.uniform(0.8, 1.9), F.n, 0.22, ("LeafB", "LeafA", "BlossomL"))
    trellis(b, S, 9.4, 12.2, 1.0, 14.6, "Timber", "BlossomY")
    rain_pipe(b, S, 16.0, top - 2.1)
    steps(F, W / 2, 1.4)
    pot(b, -1.35, -hy - 0.62, 0, 0.95, "round")
    blade_sign(F, 6.4, 3.35, "loaf", "OchreLt", "TimberDk")


def corner_turret(b):
    """R_00_0_n1, carnival: green flats turning the corner in an eight-sided turret, arcade below, copper cap and wind wheel above."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    cut, zc = 1.7, 4.45                                                 # the ground floor's corner is cut off for the entrance
    b.mould("StoneDk", [(-hx, -hy), (hx - cut, -hy), (hx, -hy + cut), (hx, hy), (-hx, hy)], 0, b.PLINTH)
    n, fh = 7, 3.45
    fl, top = [4.9 + fh * i for i in range(n)], 30.0
    A, G, GD = "Mint", "MintLt", "MintDk"
    ops = [Opening(u, 2.5, 0.6, 4.0, head="round", hh=1.2, kind="shop", frame="Lacquer", pv=u < 3, awn=("RoseLt", "White"), front="panes" if u < 3 else "open") for u in (1.75, 4.85)]
    fill(F, A, 0.6, zc, ops, u1=W - cut)
    ops = []
    for i, z in enumerate(fl):
        ops += [Opening(1.75, 2.4, z + 0.05, z + 2.8, head="round", hh=1.0, kind="loggia", back=G, frame="JadeDk", rail="White", style="turned", top="White", surround="White", sw=0.2),
                Opening(5.0, 1.35, z + 0.65, z + 2.75, head="round", frame="JadeDk", nx=2, ny=3, surround="White", key=True, sill="White", planter="Lacquer" if i % 2 else None, blind=("White", "RoseLt"))]
    fill(F, A, zc, top, ops)
    so = [Opening(5.2, 2.4, 0.6, 4.0, head="round", hh=1.2, kind="shop", frame="Lacquer", pv=True)]
    so += ground((12.8,), 2.2, 1.4, 4.0, frame="Lacquer")
    fill(S, A, 0.6, zc, so, u0=cut)
    C = b.faces([(hx - cut, -hy), (hx, -hy + cut), (0, 0)])[0]
    fill(C, A, 0.6, zc, [Opening(C.w / 2, 1.7, 0.6, 2.95, kind="shop", frame="Lacquer", front="panes", door=0, surround="White")])
    C.box("White", 0.12, C.w - 0.12, 2.98, 3.12, 0, 0.16, bev=0.03)
    b.poly("White", [(hx - cut, -hy, zc), (hx, -hy, zc), (hx, -hy + cut, zc)], -Z)
    so = []
    for i, z in enumerate(fl):
        so += [Opening(u, 1.35, z + 0.65, z + 2.75, head="round", frame="JadeDk", nx=2, ny=3, surround="White", key=True, sill="White", planter="Lacquer" if (i + j) % 3 == 0 else None,
                       shutters="MintDk" if j == 1 else None) for j, u in enumerate((4.3, 6.6))]
        so += [Opening(12.4, 4.2, z + 0.05, z + 2.8, head="seg", hh=0.6, kind="loggia", back=G, frame="JadeDk", rail="White", style="turned", top="White", surround="White", sw=0.2)]
    fill(S, A, zc, top, so)
    lite(B, A, 0.6, top, fl[::2]); lite(L, A, 0.6, top, fl[::2], "White", 4)
    b.part("trim")
    b.mould("White", rect(W), 4.5, b.STRING, 1.15)
    for z in fl[1:]:
        for f in (F, S): f.box("White", 0, f.w, z - 0.24, z - 0.06, 0, 0.09, bev=0.03)
    F.quoins(("White", "StoneLt"), 0, 0.7, top - 1.6, 1)
    for i, z in enumerate(fl):
        if i % 2 == 0: b.balcony(F, 0.35, 3.2, z + 0.04, 1.3, "White", "White", "turned", "White", "White", planter="Lacquer")
        elif i < n: b.balcony(S, 10.1, 14.7, z + 0.04, 1.2, "White", "White", "turned", "White", "White", planter="Lacquer")
    b.mould("White", rect(W), top - 0.8, b.CORNICE)
    b.dentils("White", F, top - 1.02); b.dentils("White", S, top - 1.02)
    # turret on the camera corner
    b.part("turret")
    c, R = (hx - 0.75, -hy + 0.75), 2.35
    oct_ = lambda r: [(c[0] + r * math.cos(math.pi / 8 + k * math.pi / 4), c[1] + r * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    tz0, tz1 = fl[0] - 0.4, top + 3.2
    for k, f in enumerate(b.faces(oct_(R))):
        vis = f.n.x > 0.3 or f.n.y < -0.3
        if not vis: f.rect(G, 0, f.w, top - 0.5, tz1); continue
        o = [Opening(f.w / 2, 1.05, z + 0.6, z + 2.75, head="round", frame="JadeDk", nx=1, ny=3, surround="White", sw=0.13, reveal=0.22, blind=("White", "OchreLt")) for z in fl]
        o += [Opening(f.w / 2, 1.05, top + 0.55, top + 2.6, head="round", frame="JadeDk", nx=2, ny=2, glass="Clerestory", surround="White", sw=0.13, reveal=0.22)]
        fill(f, G, tz0, tz1, o)
    for z in fl[1:] + [top - 0.1]: b.sweep("White", oct_(R), [(0, z - 0.26), (0.1, z - 0.2), (0.14, z - 0.04), (0, z + 0.02)])
    b.sweep(G, oct_(R), [(-1.75, tz0 - 1.5), (-1.15, tz0 - 1.36), (-1.05, tz0 - 1.28), (-1.05, tz0 - 1.0), (-0.6, tz0 - 0.86), (-0.5, tz0 - 0.78), (-0.5, tz0 - 0.5), (-0.1, tz0 - 0.36), (0, tz0 - 0.3), (0, tz0 + 0.03)])
    for r, z in ((-1.05, -1.24), (-0.5, -0.74), (0, -0.24)): b.sweep("White", oct_(R + r), [(0, tz0 + z), (0.09, tz0 + z + 0.04), (0.09, tz0 + z + 0.16), (0, tz0 + z + 0.2)])
    b.mould("White", oct_(R), tz1 - 0.5, b.CORNICE, 0.75)
    b.lathe("Copper", (*c, tz1 + 0.1), [(R + 0.35, 0), (R * 0.98, 0.7), (R * 0.72, 1.8), (R * 0.36, 2.9), (0.16, 3.7), (0.1, 4.6), (0, 4.8)], 8, a0=math.pi / 8, a1=math.pi / 8 + 2 * math.pi)
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        b.tube("CopperDk", [(c[0] + r * math.cos(a), c[1] + r * math.sin(a), tz1 + 0.13 + h) for r, h in ((R + 0.35, 0), (R * 0.98, 0.7), (R * 0.72, 1.8), (R * 0.36, 2.9), (0.16, 3.7))], 0.07, 4)
    b.bulb((*c, tz1 + 4.9), 0.3, "Brass")
    b.part("roof")
    b.deck("Turf", -hx, hx, -hy, hy, top - 0.02)
    b.rail([(-hx + 0.2, hy - 0.2), (-hx + 0.2, -hy + 0.2), (hx - 3.0, -hy + 0.2)], top, "White", None, 1.05, "turned")
    b.rail([(hx - 0.2, -hy + 3.3), (hx - 0.2, hy - 0.2)], top, "White", None, 1.05, "turned")
    tilt, half = -0.62, (2 * hx - 2.2) / 2                              # two ranks leaning to the camera's side: it sees cells, not their backs
    for x0 in (-hx + 0.8, -hx + 0.8 + half):
        x1 = x0 + half - 0.25
        b.solar(x0, x1, -hy + 4.4, hy - 2.0, top + 2.3 - tilt * (x1 - x0), tilt, frame="White", cells=(3, 6), axis="x")
        for x in (x0 + 0.2, x1 - 0.2):
            for y in (-hy + 4.7, 0.6, hy - 2.3): b.post("White", (x, y, top), 0.13, 2.2 - tilt * (x1 - x))
    b.turbine((-hx + 1.4, hy - 1.2, top), 3.6, 0.9)
    b.cistern((hx - 1.6, hy - 1.4, top), 0.85, 1.7)
    b.part("plants")
    b.tree((-hx + 1.7, -hy + 1.8, top), 1.1, "round", ("BlossomP", "BlossomW"))
    bed(b, -hx + 3.2, hx - 3.4, -hy + 0.7, -hy + 1.8, top, "Lacquer", 0.5)


def veranda_house(b):
    """R_00_0, Malay: white walls and louvred shutters behind timber verandas, under a great two-tier flared roof."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    fl, top = [4.7, 8.1, 11.5, 14.9, 18.3], 24.2
    ops = [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 2.6, 0.6, 3.9, kind="shop", frame="TealDk", sign=("Teal", "White") if i == 1 else None, front=("wide", "panes", "open")[i]) for i in range(3)]
    for z in fl: ops += [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 1.5, z + 0.06, z + 2.55, frame="White", nx=2, ny=3, surround="White", shutters="Teal", transom=0.75) for i in range(3)]
    fill(F, "Stucco", 0.6, top, ops)
    us = (2.0, 5.3, 8.6, 12.0, 14.9)
    so = [Opening(2.0, 2.4, 0.6, 3.9, kind="shop", frame="TealDk"), Opening(6.4, 2.6, 0.6, 3.9, kind="shop", frame="TealDk")]
    so += ground((10.0, 12.4, 14.8), 1.4, 1.4, 3.7, None, frame="White", shutters="Teal")
    for i, z in enumerate(fl):
        so += [Opening(u, 1.35, z + (0.06 if i in (1, 3) and j < 3 else 0.6), z + 2.55, frame="White", nx=2, ny=3, surround="White", sill=None if i in (1, 3) and j < 3 else "White", shutters="Teal") for j, u in enumerate(us)]
    fill(S, "Stucco", 0.6, top, so)
    lite(B, "Stucco", 0.6, top, fl); lite(L, "Stucco", 0.6, top, fl, "White", 4)
    b.part("timber")
    def veranda(face, u0, u1, z, h, roof=False):
        face.box("TimberLt", u0, u1, z - 0.22, z, 0, 1.6, bev=0.05)
        k = max(2, int(round((u1 - u0) / 2.7)))
        ps = [face.p(u, 0, d) for u, d in ((u0 + 0.12, 0), (u0 + 0.12, 1.48), (u1 - 0.12, 1.48), (u1 - 0.12, 0))]
        b.rail([(p.x, p.y) for p in ps], z, "White", "Timber", 1.0, "lattice")
        for i in range(k + 1):
            u = lerp(u0 + 0.12, u1 - 0.12, i / k)
            p = face.p(u, z, 1.46)
            b.box("White", p.x - 0.09, p.x + 0.09, p.y - 0.09, p.y + 0.09, z, z + h)
            for s in (-1, 1):                                           # braces
                if 0 <= i + s <= k: b.beam("White", p + Z * (h - 0.75), p + face.U * s * 0.62 + Z * (h - 0.08), 0.08)
        face.box("White", u0, u1, z + h - 0.2, z + h, 1.36, 1.56, back=True)
        m = int((u1 - u0) / 0.34)                                       # carved valance
        for i in range(m):
            a, c = lerp(u0, u1, i / m), lerp(u0, u1, (i + 1) / m)
            q = [(a + 0.02, z + h - 0.2), (c - 0.02, z + h - 0.2), (c - 0.05, z + h - 0.42), ((a + c) / 2, z + h - 0.56), (a + 0.05, z + h - 0.42)]
            face.poly("White", q, 1.5); face.poly("White", q, 1.47, -face.n)
    for z, h in zip(fl, (3.18, 3.18, 3.18, 3.18, 3.3)): veranda(F, 0.05, W - 0.05, z, h)
    lean_to(b, F, 0.0, W, fl[4] + 3.3, 0.5, 1.95)
    veranda(S, 0.3, 10.2, fl[1], 3.0); veranda(S, 0.3, 10.2, fl[3], 3.0)
    for i in range(4):
        p = F.p(lerp(0.17, W - 0.17, i / 3), 0, 1.46)
        b.column("White", p.x, p.y, 0, fl[0] - 0.22, 0.2, 8, "StoneDk")
    for u in (0.3, 3.6, 7.0, 10.2): b.brackets("Timber", S, fl[1] - 0.22, (u + (0.1 if u < 1 else -0.1),), 1.4, 1.2, 0.16); b.brackets("Timber", S, fl[3] - 0.22, (u + (0.1 if u < 1 else -0.1),), 1.4, 1.2, 0.16)
    for u in (0.13, D - 0.13, 10.3): S.box("White", u - 0.13, u + 0.13, 0.6, top - 1.7, 0, 0.1, bev=0.03)
    for z in fl: S.box("White", 0, D, z - 0.2, z - 0.02, 0, 0.09, bev=0.03)
    b.part("roofs")
    for z in (fl[1] + 3.0, fl[3] + 3.0): lean_to(b, S, 0.05, 10.45, z, 0.75, 1.95)
    attic(b, [f.sub(0.22) for f in (F, S)], "White", top - 1.85, top - 1.1, "White", g=0.22)
    b.tiled("Terra", "TerraLt", (0, 0), W, D, top - 0.2, 2.9, (W - 5.2, D - 5.2), over=2.0, up=0.7, sag=0.7, under="Timber", hip="TerraDk", rafters="TimberLt")
    b.brackets("Timber", S, top - 0.15, (0.4, 3.6, 7.0, 10.3, D - 0.4), 1.6, 1.3, 0.18)
    w2, d2 = W - 5.0, D - 5.0
    for f in b.faces(rect(w2, d2)):                                     # louvred lantern storey between the tiers
        f.rect("White", 0, f.w, top + 2.2, top + 4.2)
        k = int(f.w / 0.9)
        for i in range(k):
            a, c = lerp(0.1, f.w - 0.1, i / k) + 0.06, lerp(0.1, f.w - 0.1, (i + 1) / k) - 0.06
            f.box("Clerestory", a, c, top + 3.0, top + 3.85, 0, 0.05)
    b.tiled("Terra", "TerraLt", (0, 0), w2, d2, top + 4.0, 3.9, (0, d2 - 2.0), over=1.35, up=0.8, sag=0.6, under="Timber", hip="TerraDk", rafters="TimberLt")
    for s in (-1, 1):                                                   # crossed finials
        for q in (-1, 1): b.beam("White", (q * 0.7, s * (d2 / 2 - 1.0), top + 7.2), (-q * 0.45, s * (d2 / 2 - 0.9), top + 9.3), 0.1, 0.2)
    b.part("plants")
    for z in fl[1:]:
        u = b.rnd.uniform(0.6, 5)
        b.trough(F.sub(1.6), u, u + 3.2, z + 0.6, "Timber")
    b.trough(S.sub(1.6), 1.0, 5.6, fl[1] + 0.6, "Timber"); b.trough(S.sub(1.6), 4.6, 9.6, fl[3] + 0.6, "Timber")
    for u, z in ((1.0, fl[1]), (9.6, fl[3]), (8.8, fl[1])): b.tree(S.p(u, z, 0.8), 0.5, "palm")
    for z in (fl[0], fl[2], fl[4]): terrace(b, S, 11.0, 15.9, z + 0.32, 0.95, "White", trees=0, m="Teal")
    for u in (4.2, 8.4): b.tree(S.p(u, 0, 1.0), 0.95, "palm")
    b.part("lanterns")
    for z in (fl[0], fl[2]):
        for i in range(3): b.bulb(F.p(lerp(0.2, W - 0.2, (i + 0.5) / 3), z + 2.55, 1.0), 0.17)


def shophouse_steps(b):
    """R_00_1, Malay: a teal shophouse with a covered walk, stepping back to a roof farm under small gables."""
    W, hx, hy = b.w, b.w / 2, D / 2
    z1, top1, top2 = 5.0, 12.6, 19.6
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    F, S, B, L = b.faces(rect(W))
    ops = [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 2.7, 0.6, 4.4, head="seg", hh=0.7, kind="loggia", back="TurqLt", frame="Lacquer", entry=True, reveal=2.0, door=0.9, surround="White", sw=0.18) for i in range(3)]
    for z in (z1, z1 + 3.6):
        ops += [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 1.7, z + 0.55, z + 2.8, head="round", hh=0.7, frame="White", nx=1, transom=0.7, surround="White", sw=0.2, key=True, sill="White", shutters="Coral", planter="Lacquer" if (i + int(z)) % 2 else None) for i in range(3)]
    fill(F, "Teal", 0.6, top1, ops)
    so = [Opening(u, 1.5, z + 0.55, z + 2.7, head="round", hh=0.7, frame="White", nx=1, transom=0.7, surround="White", key=True, sill="White", shutters="Coral") for z in (z1, z1 + 3.6) for u in (2.1, 5.9, 14.4)]
    so += [Opening(2.1, 2.5, 0.6, 4.4, head="seg", hh=0.6, kind="shop", frame="Lacquer", pv=True)]
    so += ground((6.2, 14.4), 2.2, 1.3, 4.1, "seg", 0.55, frame="Lacquer", nx=3)
    fill(S, "Teal", 0.6, top1, so)
    lite(B, "Teal", 0.6, top1, (1, z1)); lite(L, "Teal", 0.6, top1, (1, z1), "White", 4)
    b.part("trim")
    for f in (F, S):
        for u in ([0.25, W / 3 + 0.05, 2 * W / 3 - 0.05, W - 0.25] if f is F else [0.25, 4.1, 8.4, 12.5, D - 0.25]):
            f.box("White", u - 0.2, u + 0.2, 0.6, top1 - 0.6, 0, 0.13, bev=0.04)
    b.mould("White", rect(W), z1 - 0.35, b.STRING, 1.2)
    b.mould("White", rect(W), top1 - 0.65, b.CORNICE, 0.85)
    b.part("tier2")
    b.deck("Paver", -hx, hx, -hy, hy, top1)
    b.rail([(-hx + 0.2, hy - 0.2), (-hx + 0.2, -hy + 0.2), (hx - 0.2, -hy + 0.2), (hx - 0.2, hy - 0.2)], top1 + 0.2, "White", "Lacquer", 1.0, "turned")
    r2 = Building.rect(-hx + 0.9, hx - 1.5, -hy + 3.4, hy - 0.4)
    G = b.faces(r2, 0)
    w2 = G[0].w
    o2 = [Opening(lerp(0, w2, (i + 0.5) / 3), 1.7, top1 + 0.05, top1 + 2.9, head="round", hh=0.7, frame="White", nx=2, ny=3, surround="White", glass="Void", shutters="Coral") for i in range(3)]
    o2 += [Opening(lerp(0, w2, (i + 0.5) / 3), 1.4, top1 + 4.0, top1 + 5.9, frame="White", nx=2, ny=3, surround="White", sill="White", planter="Lacquer") for i in range(3)]
    fill(G[0], "White", top1, top2, o2)
    s2 = [Opening(u, 1.4, z, z + 2.0, frame="White", nx=2, ny=3, surround="White", sill="White", shutters="Coral") for z in (top1 + 0.6, top1 + 4.0) for u in (1.9, 5.6, 9.6)]
    fill(G[1], "White", top1, top2, s2)
    for f, us in ((G[0], (0.2, w2 / 3, 2 * w2 / 3, w2 - 0.2)), (G[1], (0.2, 3.75, 7.6, G[1].w - 0.2))):
        for u in us: f.box("Teal", u - 0.17, u + 0.17, top1, top2 - 1.0, 0, 0.12, bev=0.04)
        f.box("Teal", 0, f.w, top1 + 3.3, top1 + 3.5, 0, 0.1, bev=0.03)
    lite(G[2], "White", top1, top2, (top1,)); lite(G[3], "White", top1, top2, (top1,), "White", 4)
    attic(b, [f.sub(0.21) for f in G[:2]], "White", top2 - 0.95, top2 - 0.3, "White", g=0.21)
    b.part("roofs")
    b.tiled("Terra", "TerraLt", ((r2[0][0] + r2[1][0]) / 2, (r2[0][1] + r2[2][1]) / 2), w2, G[1].w, top2 + 0.05, 1.7, (w2 - 3.4, G[1].w - 3.4), over=1.5, up=0.5, sag=0.6, hip="TerraDk", rafters="TimberLt")
    cx = (r2[0][0] + r2[1][0]) / 2
    b.gable("Terra", "TerraLt", cx - w2 / 2 + 1.6, cx + w2 / 2 - 1.6, -hy + 5.0, hy - 2.0, top2 + 1.6, 3.0, "y", 1.0, "White", "White")
    f = b.faces(Building.rect(cx - 1.5, cx + 1.5, -hy + 5.0, 0), top2 + 1.6)[0].sub(0.02)
    for i in range(6): f.box("TealDk", 0.75 + i * 0.26, 0.95 + i * 0.26, 0.35, 1.0 + 0.9 * (1 - abs(i - 2.5) / 3), 0, 0.05)
    b.part("plants")
    b.trough(F.sub(0.3), 0.5, W - 0.5, top1 + 0.55, "Lacquer"); b.trough(S.sub(0.3), 0.5, 7, top1 + 0.55, "Lacquer")
    bed(b, -hx + 0.5, -0.6, -hy + 0.8, -hy + 1.9, top1, "Timber", 0.5); b.tree((hx - 1.2, -hy + 1.6, top1), 0.72, "palm")
    b.tree((-hx + 1.6, -hy + 1.4, top1 + 0.4), 0.7, "palm")
    b.parasol((0.9, -hy + 1.8, top1), 1.2, ("White", "Lacquer"))
    for y in (0, 3, 6): bed(b, hx - 1.3, hx - 0.5, y - hy + 5, y - hy + 7.4, top1, "Timber", 0.45)
    trellis(b, S, 8.9, 12.0, 1.0, 11.4, "White", "BlossomP")
    rain_pipe(b, S, 7.85, top1 - 0.7)


def wind_tower_house(b):
    """R_00_2, Middle Eastern: tall sand block with carved timber oriels, tiled courses and a pair of wind-catchers over a roof garden."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    n, fh = 7, 3.5
    fl, top = [5.4 + fh * i for i in range(n)], 31.4
    ops = [Opening(lerp(0.1, W - 0.1, (i + 0.5) / 3), 2.6, 0.6, 4.9, head="point", hh=1.9, kind="loggia", back="SandLt", frame="TurqDk", entry=True, reveal=1.8, door=0.8, surround="SandLt", sw=0.24) for i in range(3)]
    for i, z in enumerate(fl):
        ops += [Opening(u, 1.15, z + 0.6, z + 2.8, head="point", hh=0.8, frame="Timber", nx=2, ny=2, surround="SandLt", sw=0.18, sill="SandLt") for u in (1.5, W - 1.5)]
        if i in (0, 3, 6): ops += [Opening(W / 2, 2.2, z + 0.05, z + 2.45, head="point", hh=1.0, kind="loggia", back="SandLt", frame="Timber", rail="Timber", style="lattice", surround="Turq", sw=0.2)]
    fill(F, "Sand", 0.6, top, ops)
    so = [Opening(2.5, 2.8, 0.6, 4.9, head="point", hh=1.9, kind="shop", frame="TurqDk", riser="SandDk", blade=("fish", "TurqLt", "TurqDk"))]
    so += ground((6.4, 10.2, 14.0), 2.2, 1.3, 4.6, "point", 1.5, frame="Timber", surround="SandLt", nx=3)
    for i, z in enumerate(fl):
        so += [Opening(u, 1.15, z + 0.6, z + 2.8, head="point", hh=0.8, frame="Timber", nx=2, ny=2, surround="SandLt", sw=0.18, sill="SandLt") for u in {0: (1.6, 5.2, 15.0), 3: (1.6, 5.2, 15.0), 6: (1.6, 4.4, 12.2, 15.0)}.get(i, (1.4,))]
        so += [Opening(8.3, 2.7, z + 0.05, z + 2.9, head="point", hh=1.3, kind="loggia", back="SandLt", frame="Timber", rail="Timber", style="lattice", surround="Turq", sw=0.22)] if i % 2 == 0 else []
    fill(S, "Sand", 0.6, top, so)
    lite(B, "Sand", 0.6, top, fl[::2], "Timber"); lite(L, "Sand", 0.6, top, fl[::2], "Timber", 4)
    b.part("oriels")
    for i, z in enumerate(fl):
        if i in (1, 4):                                                 # great bays through two floors
            mashrabiya(b, F, W / 2, z, 3.1, 2.9, 1.2, z + fh)
            mashrabiya(b, S, 4.4, z, 3.2, 2.9, 1.25, z + fh)
        if i in (1, 4): mashrabiya(b, S, 12.6, z + fh / 2, 2.6, 2.9)
    b.part("trim")
    for f in (F, S):
        for z in (5.0, fl[3] - 0.45, top - 2.0): tile_band(f, z, 0.42)
        for u in (0.3, f.w - 0.3): f.box("SandLt", u - 0.3, u + 0.3, 5.5, top - 2.1, 0, 0.1, bev=0.04)
    attic(b, [F.sub(0.21), S.sub(0.21)], "SandLt", top - 1.35, top - 0.65, "Timber", sill="SandLt", g=0.21)
    b.mould("SandLt", rect(W, D, 0.2), top - 0.5, b.CORNICE, 0.62)
    rain_pipe(b, S, 16.1, top - 2.1)
    b.part("roof")
    b.deck("Paver", -hx - 0.22, hx + 0.22, -hy - 0.22, hy + 0.22, top)
    for f in (F, S):                                                    # stepped merlons
        k = int(f.w / 1.15)
        for i in range(k):
            u = lerp(0, f.w, (i + 0.5) / k)
            for w, h0, h1 in ((0.42, 0, 0.55), (0.26, 0.55, 0.9), (0.12, 0.9, 1.2)): f.box("SandLt", u - w, u + w, top + h0, top + h1, -0.3, 0.05, back=True)
    for x, y, h in ((hx - 2.1, -hy + 4.2, 6.2), (-hx + 2.1, hy - 3.6, 4.8)): wind_catcher(b, x, y, top, 1.35, h)
    b.solar(-hx + 0.8, hx - 1.2, 0.2, hy - 5.6, top + 2.5, 0.15, cells=(5, 3), frame="Timber")
    for x in (-hx + 1.0, hx - 1.4):
        b.post("Timber", (x, 0.4, top), 0.12, 2.5); b.post("Timber", (x, hy - 5.8, top), 0.12, 2.8)
    b.part("plants")
    b.tree((-hx + 2.0, -hy + 2.0, top), 1.0, "palm"); b.tree((hx - 1.5, -hy + 1.6, top), 0.85, "palm"); b.tree((hx - 1.6, 5.8, top), 0.9, "palm")
    bed(b, -1.6, 1.6, -hy + 0.9, -hy + 2.0, top, "Turq", 0.5); bed(b, hx - 1.7, hx - 0.7, -1.2, 3.6, top, "Turq", 0.5)
    for u in (0.6, 5.4, 9.4, 11.2, 14.6): b.strand(S.p(u, top + 0.2, 0.42), b.rnd.uniform(1.5, 3.4), S.n, 0.27)


def mashrabiya(b, face, u, z, w, h, d=0.95, upper=None):
    """A carved timber bay: lattice screens on three sides, corbels, a tiled cap. upper: height of a second storey's floor,
    for a bay through two floors."""
    top = (upper or z) + h
    face.box("Timber", u - w / 2, u + w / 2, z - 0.05, z + 0.12, 0, d + 0.08, bev=0.04)
    face.box("Timber", u - w / 2, u + w / 2, top - 0.3, top - 0.1, 0, d + 0.08, bev=0.04)
    if upper:
        face.box("Timber", u - w / 2, u + w / 2, upper - 0.3, upper + 0.12, 0, d + 0.1, bev=0.05)
        face.box("Turq", u - w / 2 + 0.1, u + w / 2 - 0.1, upper - 0.16, upper - 0.02, d + 0.1, d + 0.13)
    b.brackets("TimberDk", face, z - 0.05, [lerp(u - w / 2 + 0.2, u + w / 2 - 0.2, i / (3 if upper else 2)) for i in range(4 if upper else 3)], d * 0.9, 0.75, 0.16)
    P = lambda a, q: (face.p(a, 0, q).x, face.p(a, 0, q).y)
    plan = [P(u - w / 2 + 0.06, 0), P(u - w / 2 + 0.06, d), P(u + w / 2 - 0.06, d), P(u + w / 2 - 0.06, 0)]
    for z0, v1 in ([(z, upper - 0.3), (upper, top - 0.3)] if upper else [(z, top - 0.3)]):
        for f in b.faces(plan)[:3]:
            f.rect("TimberDk", 0, f.w, z0 + 0.12, z0 + 0.95)
            f.rect("Void", 0, f.w, z0 + 0.95, v1)
            n = max(1, int(round(f.w / 0.75)))
            for i in range(n + 1): f.box("Timber", max(0, lerp(0, f.w, i / n) - 0.05), min(f.w, lerp(0, f.w, i / n) + 0.05), z0 + 0.12, v1, 0, 0.09, skip="tb")
            f.box("Timber", 0, f.w, z0 + 0.92, z0 + 1.02, 0, 0.1)
            for i in range(n):
                a, c = lerp(0, f.w, i / n) + 0.05, lerp(0, f.w, (i + 1) / n) - 0.05
                f.box("Timber", a + 0.1, c - 0.1, z0 + 0.24, z0 + 0.82, 0, 0.05, bev=0.03)
                for q in range(3):                                      # diagonal lattice
                    va, vb = lerp(z0 + 1.02, v1, q / 3), lerp(z0 + 1.02, v1, (q + 1) / 3)
                    b.beam("TimberLt", f.p(a, va, 0.04), f.p(c, vb, 0.04), 0.07); b.beam("TimberLt", f.p(a, vb, 0.04), f.p(c, va, 0.04), 0.07)
    b.poly("Turq", [face.p(u - w / 2 - 0.12, top - 0.1, d + 0.2), face.p(u + w / 2 + 0.12, top - 0.1, d + 0.2), face.p(u + w / 2, top + 0.5, 0), face.p(u - w / 2, top + 0.5, 0)], face.n + Z)
    for s in (-1, 1): b.poly("Timber", [face.p(u + s * (w / 2 + 0.12), top - 0.1, d + 0.2), face.p(u + s * w / 2, top + 0.5, 0), face.p(u + s * (w / 2 + 0.05), top - 0.1, 0)], face.U * s)


def tile_band(face, v, h, mats=("Turq", "TurqLt", "White", "TurqDk")):
    """A course of glazed diamond tiles between stone fillets."""
    face.box("White", 0, face.w, v - 0.08, v, 0, 0.1); face.box("White", 0, face.w, v + h, v + h + 0.08, 0, 0.1)
    face.rect("TurqDk", 0, face.w, v, v + h, 0.02)
    k = int(face.w / h)
    for i in range(k):
        a, c = lerp(0, face.w, i / k), lerp(0, face.w, (i + 1) / k)
        face.poly(mats[i % 3], [(a, v + h / 2), ((a + c) / 2, v), (c, v + h / 2), ((a + c) / 2, v + h)], 0.05)


def wind_catcher(b, x, y, z, r, h):
    """A cooling tower: tall slots open to the breeze over a banded shaft."""
    p = Building.rect(x - r, x + r, y - r, y + r)
    for f in b.faces(p, z):
        f.rect("Sand", 0, f.w, 0, h * 0.5)
        f.sub(-0.35).rect("TimberDk", 0, f.w, h * 0.5, h * 0.88)
        for i in range(5):
            u = lerp(0.12, f.w - 0.12, i / 4)
            f.box("SandLt", u - 0.12, u + 0.12, h * 0.5, h * 0.88, -0.35, 0, skip="tb")
        f.rect("Sand", 0, f.w, h * 0.88, h)
        tile_band(f, h * 0.36, 0.3)
        for i in range(3): f.box("TimberDk", f.w * (i + 0.5) / 3 - 0.05, f.w * (i + 0.5) / 3 + 0.05, h * 0.27, h * 0.27 + 0.1, 0, 0.45)
    b.mould("SandLt", p, z + h * 0.48 - 0.1, b.STRING, 0.8); b.mould("SandLt", p, z + h - 0.3, b.CORNICE, 0.55)
    b.deck("SandLt", x - r, x + r, y - r, y + r, z + h * 0.5); b.deck("SandLt", x - r, x + r, y - r, y + r, z + h)


def dome_house(b):
    """R_00_2_m, Middle Eastern: a white arcaded house with a turquoise ribbed dome and palms on its roof."""
    W, hx, hy = b.w, b.w / 2, D / 2
    F, S, B, L = b.faces(rect(W))
    b.mould("StoneDk", rect(W), 0, b.PLINTH)
    fl, top = [5.2, 9.0, 12.8], 17.6
    ops = [Opening(lerp(0.2, W - 0.2, (i + 0.5) / 3), 2.6, 0.6, 4.7, head="ogee", hh=1.8, kind="loggia", back="TurqLt", frame="TurqDk", entry=True, reveal=1.8, door=0.85, surround="Sand", sw=0.24) for i in range(3)]
    for i, z in enumerate(fl):
        if i == 1: ops += [Opening(lerp(0.5, W - 0.5, (j + 0.5) / 4), 1.75, z + 0.05, z + 3.0, head="point", hh=1.1, kind="loggia", back="SandLt", frame="TurqDk", rail="Turq", style="lattice", surround="Turq", sw=0.16) for j in range(4)]
        else: ops += [Opening(lerp(0.5, W - 0.5, (j + 0.5) / 4), 1.15, z + 0.65, z + 2.85, head="point", hh=0.8, frame="TurqDk", nx=2, ny=2, surround="Sand", sill="Sand", planter="Turq" if (i + j) % 2 else None) for j in range(4)]
    fill(F, "White", 0.6, top, ops)
    so = [Opening(2.2, 2.6, 0.6, 4.7, head="ogee", hh=1.8, kind="shop", frame="TurqDk", riser="Sand", pv=True)]
    so += ground((6.2, 10.2, 14.7), 2.0, 1.3, 4.4, "ogee", 1.5, frame="TurqDk", surround="Sand")
    so += [Opening(u, 1.2, z + 0.65, z + 2.85, head="point", hh=0.8, frame="TurqDk", nx=2, ny=2, surround="Sand", sill="Sand") for i, z in enumerate(fl) for u in ((2.1, 5.8, 10.6, 14.6) if i == 1 else (2.1, 5.2, 14.0))]
    fill(S, "White", 0.6, top, so)
    lite(B, "White", 0.6, top, fl, "TurqDk"); lite(L, "White", 0.6, top, fl, "TurqDk", 4)
    b.part("trim")
    for f in (F, S):
        tile_band(f, 5.0 - 0.15, 0.4); tile_band(f, top - 1.95, 0.42)
        for u in (0.28, f.w - 0.28): f.box("SandLt", u - 0.26, u + 0.26, 5.5, top - 2.1, 0, 0.1, bev=0.04)
    attic(b, [F.sub(0.21), S.sub(0.21)], "Sand", top - 1.25, top - 0.6, "Sand", sill="Sand", g=0.21)
    b.mould("Sand", rect(W, D, 0.2), top - 0.45, b.CORNICE, 0.7)
    mashrabiya(b, S, 8.2, fl[0], 2.4, 3.0); mashrabiya(b, S, 8.2, fl[2], 2.4, 3.0)
    b.part("dome")
    b.deck("Paver", -hx - 0.25, hx + 0.25, -hy - 0.25, hy + 0.25, top + 0.1)
    c, R = (0.0, -1.6), 3.35
    ring = lambda r, n: [(c[0] + r * math.cos((k + 0.5) * 2 * math.pi / n), c[1] + r * math.sin((k + 0.5) * 2 * math.pi / n)) for k in range(n)]
    for f in b.faces(ring(R + 0.2, 16), top):
        fill(f, "White", 0, 2.75, [Opening(f.w / 2, 0.8, 0.7, 2.3, head="point", hh=0.6, frame="TurqDk", nx=1, ny=1, glass="Clerestory", surround="Sand", sw=0.1, reveal=0.2)])
    b.lathe("Sand", (*c, top + 2.6), [(R + 0.1, 0), (R + 0.28, 0.06), (R + 0.42, 0.18), (R + 0.42, 0.34), (R * 0.9, 0.4)], 32)
    prof = [(1.0, 0.0), (1.05, 0.14), (1.03, 0.34), (0.92, 0.58), (0.72, 0.82), (0.45, 1.02), (0.18, 1.17), (0.0, 1.27)]
    b.lathe("Turq", (*c, top + 2.95), [(r * R, z * R) for r, z in prof], 24)
    for k in range(12):
        a = 2 * math.pi * k / 12
        b.tube("TurqLt", [(c[0] + r * R * math.cos(a), c[1] + r * R * math.sin(a), top + 2.92 + z * R) for r, z in prof[:-1]], 0.09, 4)
    b.tube("Brass", [(*c, top + 2.9 + 1.25 * R), (*c, top + 4.6 + 1.25 * R)], 0.1, 6, r1=0.02)
    for h, r in ((0.45, 0.26), (0.95, 0.17)): b.bulb((*c, top + 2.9 + 1.25 * R + h), r, "Brass")
    b.rail([(-hx + 0.2, hy - 0.2), (-hx + 0.2, -hy + 0.2), (hx - 0.2, -hy + 0.2), (hx - 0.2, hy - 0.2)], top + 0.3, "Sand", "White", 0.95, "lattice")
    b.solar(-hx + 0.9, hx - 0.9, 3.4, hy - 0.8, top + 2.0, 0.2, cells=(5, 3), frame="Timber")
    for x in (-hx + 1.1, hx - 1.1): b.post("Timber", (x, 3.6, top), 0.12, 2.0); b.post("Timber", (x, hy - 1.0, top), 0.12, 2.8)
    b.part("plants")
    for x, y, s in ((hx - 1.1, -hy + 1.2, 0.9), (-hx + 1.1, -hy + 1.2, 0.8), (hx - 1.0, 2.4, 0.75)): b.tree((x, y, top), s, "palm")
    for u in (0.8, 3.4, 5.8, 12.0, 14.8): b.strand(S.p(u, top + 0.2, 0.62), b.rnd.uniform(1.2, 2.8), S.n, 0.26)
    b.trough(F.sub(0.55), 0.6, W - 0.6, top + 0.55, "Turq"); b.trough(S.sub(0.55), 0.6, 7, top + 0.55, "Turq")


P_ = "AVN_AP_block_belt_"
DESIGNS = {                                  # building: (design, plot width, camera side x, seed)
    P_ + "L_00_0_n0": (lacquer_house, WL, -1, 11), P_ + "L_00_0_n1": (tea_house, WL, -1, 12), P_ + "L_00_0": (terrace_cafe, WL, -1, 13),
    P_ + "L_00_1": (garden_flats, WL, -1, 14), P_ + "L_00_2": (studio_house, WL, -1, 15), P_ + "L_00_2_m": (dormer_house, WL, -1, 16),
    P_ + "L_01_0": (twin_gables, WE, -1, 17),
    P_ + "R_00_0_n0": (bakery_flats, WR, 1, 21), P_ + "R_00_0_n1": (corner_turret, WR, 1, 22), P_ + "R_00_0": (veranda_house, WR, 1, 23),
    P_ + "R_00_1": (shophouse_steps, WR, 1, 24), P_ + "R_00_2": (wind_tower_house, WR, 1, 25), P_ + "R_00_2_m": (dome_house, WR, 1, 26),
}
# The next blocks up the avenue (190-310 m from the camera): the same designs in other colours and without the parts too
# small to see from there. (design, plot width, camera side x, seed, {colour: colour to use instead})
FAR = {
    P_ + "L_01_1": (corner_turret, 11.6, -1, 31, {"Mint": "Cream", "MintLt": "White", "JadeDk": "Indigo", "Lacquer": "TealDk"}),
    P_ + "L_01_2": (shophouse_steps, 11.6, -1, 32, {"Teal": "Rose", "TealDk": "RoseDk", "Coral": "Teal"}),
    P_ + "L_01_2_m": (dome_house, 11.6, -1, 33, {"White": "Sand", "Sand": "SandDk"}),
    P_ + "L_02_0": (veranda_house, 11.8, -1, 34, {"Stucco": "MintLt", "Teal": "RoseDk"}),
    P_ + "L_02_1": (garden_flats, 11.8, -1, 35, {"Lilac": "Rose", "LilacLt": "RoseLt", "Plum": "TealDk"}),
    P_ + "R_01_0": (twin_gables, WE, 1, 36, {"Rose": "Ochre", "Brick": "Teal", "BrickDk": "TealDk", "BrickLt": "Teal"}),
    P_ + "R_01_1": (studio_house, 11.2, 1, 37, {"Rose": "MintLt", "Terra": "Copper", "TerraLt": "CopperDk", "Indigo": "TimberDk"}),
    P_ + "R_01_2": (lacquer_house, 11.2, 1, 38, {"Jade": "Terra", "JadeLt": "TerraLt", "JadeDk": "TerraDk", "Lacquer": "Timber", "LacquerDk": "TimberDk"}),
    P_ + "R_01_2_m": (dormer_house, 11.2, 1, 39, {"Ochre": "RoseLt", "OchreLt": "Cream"}),
    P_ + "R_02_0": (terrace_cafe, 11.4, 1, 40, {"Rose": "Lilac", "RoseLt": "LilacLt"}),
    P_ + "R_02_1": (bakery_flats, 11.4, 1, 43, {"Ochre": "Brick", "OchreLt": "BrickLt", "OchreDk": "BrickDk"}),
}
FAR_SMALL, FAR_THIN = 1.5, 0.3         # m: shells lose the loose pieces no longer than the first or thinner than the second


def design(name, shell=False):
    """The building of that name; shell: the plain body a far block shows on the page (far_atlas.py)."""
    if name in WORLD:                                                    # street furniture, in world coordinates
        fn, seed = WORLD[name]
        b = Building(name, 1.0, 1.0, 1, seed)
        fn(b)
        return b
    fn, w, side, seed, *swap = DESIGNS.get(name) or FAR[name]
    b = (Shell if shell else Building)(name, w, D, side, seed)
    fn(b)
    trim_plants(b)
    if swap:
        for p in b.parts.values(): p["m"] = [swap[0].get(m, m) for m in p["m"]]
    if shell:
        drop_small(b, FAR_SMALL, FAR_THIN)
        one = Shell(name, w, D, side, seed)
        for p in b.parts.values():
            k = len(one.cur["v"])
            one.cur["v"] += p["v"]; one.cur["m"] += p["m"]; one.cur["f"] += [tuple(i + k for i in f) for f in p["f"]]
        one.parts = {SHELL[1:]: one.cur}
        return one
    return b


def drop_small(b, small, thin):
    """Remove the loose pieces (faces joined by shared corners) too small or too thin to see from far off."""
    for p in b.parts.values():
        ids, parent = {}, []
        def root(i):
            while parent[i] != i: parent[i] = i = parent[parent[i]]
            return i
        vid = []
        for v in p["v"]:
            k = (round(v.x, 3), round(v.y, 3), round(v.z, 3))
            if k not in ids: ids[k] = len(parent); parent.append(ids[k])
            vid.append(ids[k])
        for f in p["f"]:
            a = root(vid[f[0]])
            for i in f[1:]: parent[root(vid[i])] = a
        lo, hi = {}, {}
        for i, v in enumerate(p["v"]):
            r = root(vid[i])
            if r in lo: lo[r] = [min(a, c) for a, c in zip(lo[r], v)]; hi[r] = [max(a, c) for a, c in zip(hi[r], v)]
            else: lo[r] = list(v); hi[r] = list(v)
        gone = set()
        for r in lo:
            _, mid, big = sorted(h - l for l, h in zip(lo[r], hi[r]))
            if big < small or mid < thin: gone.add(r)
        keep = [k for k, f in enumerate(p["f"]) if root(vid[f[0]]) not in gone]
        v, f2 = [], []
        for k in keep:
            f2.append(tuple(range(len(v), len(v) + len(p["f"][k])))); v += [p["v"][i] for i in p["f"][k]]
        p["m"] = [p["m"][k] for k in keep]; p["v"], p["f"] = v, f2


WORLD = {**avenue.WORLD, **skywalk.WORLD, **well.WORLD}
ALL = [*DESIGNS, *FAR, *WORLD]
SKYWALK = (-10.4, 8.2, 11.2)            # the walkway passes in front of the houses: beyond this y, between these heights


def trim_plants(b):
    """Leaves are scattered at random: press the few that stray back out of the skywalk and up out of the paving."""
    y, z0, z1 = SKYWALK
    for p in b.parts.values():
        leafy = {i for m, f in zip(p["m"], p["f"]) if m.startswith(("Leaf", "Blossom")) for i in f}
        for i in leafy:
            v = p["v"][i]
            if v.y < y and z0 < v.z < z1: v.y = y
        for v in p["v"]: v.z = max(v.z, 0.0)                             # a leaning trunk's foot dips a little too


# ================================================================ Blender side
def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def mat_name(k):
    return SHARED.get(k, "MAT_BK_" + k)


def write_materials(bpy, path):
    """Add or update the kit's materials in _materials.blend; the materials already there stay."""
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.open_mainfile(filepath=path)
    for k, (h, (rough, metal)) in COLORS.items():
        n = mat_name(k)
        m = bpy.data.materials.get(n) or bpy.data.materials.new(n)
        m.use_fake_user = True
        if hasattr(m, "use_nodes") and not m.node_tree: m.use_nodes = True
        p = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
        p.inputs["Base Color"].default_value = (*srgb(h), 1)
        p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value = rough, metal
        m.diffuse_color = (*srgb(h), 1)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


def fingerprint(coll):
    """Hash of a collection's meshes, to notice hand edits."""
    import numpy as np
    h = hashlib.sha256()
    for o in sorted(coll.objects, key=lambda o: o.name):
        h.update(o.name.encode())
        h.update(np.round(np.array(o.matrix_world), 4).tobytes())
        if o.type != "MESH": continue
        a = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", a)
        i = np.empty(len(o.data.polygons), np.int32)
        o.data.polygons.foreach_get("material_index", i)
        h.update(np.round(a, 4).tobytes()); h.update(i.tobytes())
        h.update("|".join(m.name if m else "" for m in o.data.materials).encode())
    return h.hexdigest()


STAMP = "front_buildings"


def write_building(bpy, name, src, dst, force=False):
    bpy.context.preferences.filepaths.save_version = 0                  # no .blend1 beside each file
    if os.path.exists(src):
        bpy.ops.wm.open_mainfile(filepath=src)
        coll = bpy.data.collections[name]
    else:                                                                # the avenue's own files start here
        bpy.ops.wm.read_factory_settings(use_empty=True)
        coll = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(coll)
        bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True)
    stamp = coll.get(STAMP)
    if stamp and stamp != fingerprint(coll) and not force:
        raise SystemExit(f"{src} was edited by hand since this script wrote it; --force replaces those edits")
    b = design(name)
    for o in list(coll.objects): bpy.data.objects.remove(o)
    bpy.data.orphans_purge(do_recursive=True)
    shell = design(name, shell=True) if name in FAR else None
    used = sorted({m for q in (b, shell) if q for p in q.parts.values() for m in p["m"]})
    for lib in bpy.data.libraries: lib.reload()
    with bpy.data.libraries.load(os.path.join(os.path.dirname(dst), "_materials.blend"), link=True) as (have, get):
        missing = [k for k in used if mat_name(k) not in have.materials]
        if missing: raise SystemExit(f"{name}: no material for {missing}")
        get.materials = [mat_name(k) for k in used]
    mats = dict(zip(used, get.materials))
    b.to_objects(bpy, coll, mats)
    for s in shell and shell.to_objects(bpy, coll, mats) or (): s.hide_render = s.hide_viewport = True
    bpy.context.view_layer.update()
    coll[STAMP] = fingerprint(coll)
    bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, relative_remap=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_mainfile(compress=True)
    t = b.triangles()
    print("BUILT", name, sum(t.values()), "triangles", t, flush=True)


def main(argv):
    import shutil

    import bpy
    out, force, names = None, "--force" in argv, []
    keep = "--keep-materials" in argv                                   # for parallel runs: only one may write that file
    it = iter(a for a in argv if a not in ("--force", "--keep-materials"))
    for a in it:
        if a == "--out": out = os.path.abspath(next(it))
        else: names.append(a if a in ALL or a.startswith(P_) or a == "none" else P_ + a)
    names = names or list(ALL)
    unknown = [n for n in names if n not in ALL and names != ["none"]]
    if unknown: raise SystemExit(f"no design for {unknown}")
    real = os.path.join(os.path.dirname(HERE), "buildings")
    dst = out or real
    os.makedirs(dst, exist_ok=True)
    mp = os.path.join(dst, "_materials.blend")
    if out and not os.path.exists(mp): shutil.copy(os.path.join(real, "_materials.blend"), mp)
    if not keep: write_materials(bpy, mp)
    for n in names if names != ["none"] else []: write_building(bpy, n, os.path.join(real, n + ".blend"), os.path.join(dst, n + ".blend"), force)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
