"""Pictures that stand in for detail far from the camera, made during the export (export_hero.py).

Far blocks: each far building's file holds the detailed model and one hidden object `<name>_shell`, a plain body of the
same size. render_blocks() photographs the detailed models square on (the two rows of street fronts, then the end of
each block that faces the camera) into one day and one night picture; the page gets the shells wearing them.

Far trees: render_trees() photographs each species into a strip with transparency; each far tree is one upright quad.
"""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

SIZE = 2048
ROWS = 4                                 # left fronts, right fronts, ends, ends
ROW_H = SIZE // ROWS
PAD_M = 0.6
GLOW = 2.2                               # strength the night picture is drawn for
TREE_W, TREE_H = 2048, 256
TREE_PPM = 40.0                          # most pixels per metre of a tree card
SHELL = "_shell"


class Layout:
    """Where each far block's front and end lie in the picture. blocks: [(lo, hi)] world corners; the street runs along
    y at x = 0 and the camera looks along +y."""

    def __init__(self, blocks):
        self.b = [(np.asarray(lo, float), np.asarray(hi, float)) for lo, hi in blocks]
        self.y0 = min(lo[1] for lo, _ in self.b) - PAD_M
        self.z0 = min(lo[2] for lo, _ in self.b)
        y1, z1 = max(hi[1] for _, hi in self.b) + PAD_M, max(hi[2] for _, hi in self.b) + PAD_M
        wide = max(hi[0] - lo[0] for lo, hi in self.b) + 2 * PAD_M
        self.per_row = math.ceil(len(self.b) / (ROWS - 2))
        self.ppm = min(SIZE / (y1 - self.y0), ROW_H / (z1 - self.z0), SIZE / (wide * self.per_row))
        self.cell = wide * self.ppm

    def end_cell(self, i):
        """(row, metres from the row's left edge to the block's own low x)."""
        return 2 + i // self.per_row, (i % self.per_row) * self.cell / self.ppm + PAD_M

    def uv(self, co, n):
        """Texture coordinates (v up) of world points co on faces of normal n."""
        co, n = np.asarray(co, float), np.asarray(n, float)
        u, row = (co[:, 1] - self.y0) * self.ppm, np.where(co[:, 0] < 0, 0, 1)
        mid = np.array([(lo + hi) / 2 for lo, hi in self.b])
        d = np.abs(co[:, 1, None] - mid[None, :, 1]) + 1e6 * ((co[:, 0, None] < 0) != (mid[None, :, 0] < 0))
        own = d.argmin(1)
        cells = [self.end_cell(i) for i in range(len(self.b))]
        ur = np.array([(o - self.b[i][0][0]) * self.ppm for i, (_, o) in enumerate(cells)])
        end = np.abs(n[:, 1]) > np.abs(n[:, 0])
        u = np.where(end, co[:, 0] * self.ppm + ur[own], u)
        row = np.where(end, np.array([r for r, _ in cells])[own], row)
        v = np.clip((co[:, 2] - self.z0) * self.ppm, 0.5, ROW_H - 0.5)
        return np.stack([u / SIZE, (row * ROW_H + v) / SIZE], 1)


def emitter(name, color, strength=1.0, relief=False, attr=None):
    """A material that shows its colour with no lamps: shaded by nearby corners and by slope, or by a colour attribute."""
    m = bpy.data.materials.new("FAR_" + name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out, em = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeEmission")
    t.links.new(em.outputs[0], out.inputs["Surface"])
    em.inputs["Strength"].default_value = strength
    em.inputs["Color"].default_value = (*color[:3], 1)
    if not (relief or attr): return m
    mul = t.nodes.new("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    mul.inputs[0].default_value = color[:3]
    t.links.new(mul.outputs[0], em.inputs["Color"])
    if attr:
        a = t.nodes.new("ShaderNodeVertexColor")
        a.layer_name = attr
        t.links.new(a.outputs["Color"], mul.inputs[1])
        return m
    ao, geo, sep = t.nodes.new("ShaderNodeAmbientOcclusion"), t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeSeparateXYZ")
    ao.samples = 8
    ao.inputs["Distance"].default_value = 0.9
    t.links.new(geo.outputs["Normal"], sep.inputs[0])
    slope, sum_ = t.nodes.new("ShaderNodeMath"), t.nodes.new("ShaderNodeMath")
    slope.operation = "MULTIPLY_ADD"
    t.links.new(sep.outputs["Z"], slope.inputs[0])
    slope.inputs[1].default_value, slope.inputs[2].default_value = 0.22, 0.98
    sum_.operation = "MULTIPLY"
    t.links.new(ao.outputs["AO"], sum_.inputs[0])
    t.links.new(slope.outputs[0], sum_.inputs[1])
    t.links.new(sum_.outputs[0], mul.inputs[1])
    return m


class Studio:
    """A scratch scene with a square-on camera."""

    def __init__(self, tag, samples=24):
        self.tag, self.made = tag, []
        s = self.s = tag(bpy.data.scenes.new("HERO_EXPORT_FAR"))
        s.render.engine = "CYCLES"
        s.cycles.samples, s.cycles.use_denoising, s.cycles.seed = samples, False, 0
        s.render.film_transparent = True
        s.render.image_settings.file_format = "PNG"
        s.render.image_settings.color_mode = "RGBA"
        s.render.resolution_percentage = 100
        s.view_settings.view_transform = "Standard"
        cam = tag(bpy.data.cameras.new("HERO_EXPORT_FAR"))
        cam.type, cam.clip_end = "ORTHO", 2000.0
        self.cam = tag(bpy.data.objects.new("HERO_EXPORT_FAR", cam))
        s.collection.objects.link(self.cam)
        s.camera = self.cam

    def add(self, mesh, mats, matrix):
        me = self.tag(mesh.copy())
        for i, m in enumerate(mats):             # slot by slot: clear() would also reset the faces' slot numbers
            if i < len(me.materials): me.materials[i] = m
            else: me.materials.append(m)
        o = self.tag(bpy.data.objects.new("HERO_EXPORT_FAR", me))
        o.matrix_world = matrix
        self.s.collection.objects.link(o)
        self.made.append(o)
        return o

    def clear(self):
        for o in self.made:
            me = o.data
            bpy.data.objects.remove(o)
            bpy.data.meshes.remove(me)
        self.made = []

    def shoot(self, path, w, h, ppm, corner, look, right):
        """RGBA rows bottom to top. corner: the world point at the picture's bottom left."""
        look, right, up = Vector(look), Vector(right), Vector((0, 0, 1))
        self.s.render.resolution_x, self.s.render.resolution_y = w, h
        self.cam.data.ortho_scale = max(w, h) / ppm
        at = Vector(corner) + right * (w / ppm / 2) + up * (h / ppm / 2) - look * 400
        self.cam.matrix_world = Matrix.LocRotScale(at, Matrix((right, up, -look)).transposed().to_quaternion(), None)
        self.s.render.filepath = path
        bpy.ops.render.render(write_still=True, scene=self.s.name)
        img = bpy.data.images.load(path)
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        bpy.data.images.remove(img)
        return px.reshape(h, w, 4)


def spread(px, steps=24):
    """Grow the picture's colours into its empty parts, so no dark rim shows round a shell or a leaf."""
    c, a = px[..., :3].copy(), px[..., 3] > 0.5
    fill = c[a].mean(0) if a.any() else 0
    for _ in range(steps):
        tot, n = np.zeros_like(c), np.zeros(a.shape)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(a, sh, ax)
            tot += np.roll(c, sh, ax) * m[..., None]
            n += m
        new = ~a & (n > 0)
        c[new] = tot[new] / n[new][:, None]
        a = a | new
    c[~a] = fill
    return c


def save(tag, name, rgba, out_dir):
    h, w = rgba.shape[:2]
    img = tag(bpy.data.images.new(name, w, h, alpha=True))
    img.alpha_mode = "CHANNEL_PACKED"
    img.pixels.foreach_set(np.clip(rgba, 0, 1).astype(np.float32).ravel())
    img.filepath_raw, img.file_format = os.path.join(out_dir, name + ".png"), "PNG"
    img.save()
    img.pack()
    return img


def render_blocks(tag, out_dir, blocks, night_of):
    """blocks: [((lo, hi), [(mesh, materials, matrix)])]; night_of(material) -> [r, g, b, strength] or None.
    Returns (Layout, day image, night image)."""
    lay = Layout([b for b, _ in blocks])
    st = Studio(tag)
    pics = []
    for night in (False, True):
        twins = {}
        def twin(m):
            if m not in twins:
                p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                glow = night_of(m.name)
                twins[m] = (emitter(m.name, glow, glow[3] / GLOW) if glow else emitter(m.name, (0, 0, 0))) if night else \
                    emitter(m.name, p.inputs["Base Color"].default_value, relief=True)
            return twins[m]
        rows = []
        tmp = os.path.join(out_dir, "far_row.png")
        for side in (-1, 1):
            for (lo, _), parts in blocks:
                if lo[0] * side > 0 or (lo[0] < 0) == (side < 0):
                    for me, mats, mw in parts: st.add(me, [twin(m) for m in mats], mw)
            if side < 0:
                px = st.shoot(tmp, SIZE, ROW_H, lay.ppm, (0, lay.y0, lay.z0), (-1, 0, 0), (0, 1, 0))
            else:
                px = st.shoot(tmp, SIZE, ROW_H, lay.ppm, (0, lay.y0 + SIZE / lay.ppm, lay.z0), (1, 0, 0), (0, -1, 0))[:, ::-1]
            rows.append(px)
            st.clear()
        for row in range(2, ROWS):
            for i, ((lo, _), parts) in enumerate(blocks):
                r, off = lay.end_cell(i)
                if r == row:
                    for me, mats, mw in parts:
                        st.add(me, [twin(m) for m in mats], Matrix.Translation((off - lo[0], -lo[1], 0)) @ mw)
            rows.append(st.shoot(tmp, SIZE, ROW_H, lay.ppm, (0, 0, lay.z0), (0, 1, 0), (1, 0, 0)))
            st.clear()
        px = np.concatenate(rows)
        full = np.ones_like(px)
        full[..., :3] = px[..., :3] * px[..., 3:] if night else spread(px)
        pics.append(save(tag, "far_blocks_night" if night else "far_blocks", full, out_dir))
        for m in twins.values(): bpy.data.materials.remove(m)
    return lay, *pics


def render_trees(tag, out_dir, kinds):
    """kinds: {key: [(mesh with its AO attribute, [colours])]}, each tree at the origin. Returns
    (image, {key: (u0, u1, v1, x0, width, height)}): the card's place in the picture and its size in metres."""
    st = Studio(tag, 32)
    cells, x, twins = {}, 4, []
    for key, parts in kinds.items():
        co = np.concatenate([np.array([v.co for v in me.vertices]) for me, _ in parts])
        x0, w, h = co[:, 0].min(), np.ptp(co[:, 0]), co[:, 2].max()
        ppm = min((TREE_H - 6) / h, TREE_PPM)
        cells[key] = (x, ppm, x0, w, h, parts)
        x += int(math.ceil(w * ppm)) + 8
    print("far_atlas: tree cards", {str(k): (round(c[3], 1), round(c[4], 1)) for k, c in cells.items()}, flush=True)
    if x > TREE_W: raise RuntimeError(f"far_atlas: the tree strip needs {x} px")
    full = np.zeros((TREE_H, TREE_W, 4), np.float32)
    out = {}
    for key, (x, ppm, x0, w, h, parts) in cells.items():
        for me, colors in parts:
            mats = [emitter("tree", c, attr="AO") for c in colors]
            twins += mats
            st.add(me, mats, Matrix())
        pw = int(math.ceil(w * ppm)) + 4
        px = st.shoot(os.path.join(out_dir, "far_row.png"), pw, TREE_H, ppm, (x0 - 2 / ppm, 0, 0), (0, 1, 0), (1, 0, 0))
        full[:, x - 2:x - 2 + pw, :3] = spread(px)
        full[:, x - 2:x - 2 + pw, 3] = px[..., 3]
        out[key] = (x / TREE_W, (x + w * ppm) / TREE_W, h * ppm / TREE_H, x0, w, h)
        st.clear()
    for m in twins: bpy.data.materials.remove(m)
    return save(tag, "tree_cards", full, out_dir), out
