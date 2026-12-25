"""Shared tools for the slop stopper: chunky plastic shapes from numbers, studio light, render settings.

Everything is modelled by the scripts in this folder and made with Blender from the command line (see make.mjs).
Blender: x to the right, y away from the viewer, z up. The site: x right, y up, z towards the viewer.
"""
import math
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CACHE = os.path.join(os.path.dirname(HERE), '.cache', 'stopper')
OUT = os.path.join(ROOT, 'src', 'stopper', 'media')
FONT = os.path.join(HERE, 'font')
TAU = math.tau

YELLOW, INK, RED, PINK = '#FFB90A', '#17152B', '#F0301C', '#FF7FB4'
IVORY, SKY = '#FFF6E4', '#A9D4F7'


def args():
    raw = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return dict(a.split('=', 1) if '=' in a else (a, '1') for a in raw)


def rgb(h):
    """#rrggbb as light (linear), the way Blender wants it"""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)


def reset(samples=64, gpu=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    if gpu:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'METAL'
        p.get_devices()
        for d in p.devices:
            d.use = d.type == 'METAL'
        s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.render.film_transparent = True
    w = bpy.data.worlds.new('w')
    s.world = w
    return s


def world(color, strength=1.0):
    n = bpy.context.scene.world.node_tree.nodes['Background']
    n.inputs[0].default_value = rgb(color)
    n.inputs[1].default_value = strength


# ------------------------------------------------------------------ materials

def plastic(name, color, rough=.32, coat=.0, sss=0.0, metal=0.0, emit=0.0, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    c = rgb(color) if isinstance(color, str) else color
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .06
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (1, .45, .5)
        b.inputs['Subsurface Scale'].default_value = .25
    if emit:
        b.inputs['Emission Color'].default_value = c
        b.inputs['Emission Strength'].default_value = emit
    b.inputs['Transmission Weight'].default_value = transmission
    return m


# ------------------------------------------------------------------ meshes

def link(o, parent=None):
    bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def empty(name='e', loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    return link(o, parent)


def mesh(name, verts, faces, mat=None, parent=None, smooth=True, weighted=True, loc=None, rot=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    me.update()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mat:
        me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    link(o, parent)
    if loc is not None:
        o.location = loc
    if rot is not None:
        o.rotation_euler = rot
    if weighted and smooth:
        w = o.modifiers.new('w', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
        w.weight = 100
    return o


def outline(w, h, r, seg=8):
    """A rounded rectangle, anticlockwise, always the same number of points for the same seg"""
    r = max(min(r, w / 2, h / 2), 1e-4)
    pts = []
    for cx, cy, a in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 1), (-w / 2 + r, -h / 2 + r, 2), (w / 2 - r, -h / 2 + r, 3)):
        for i in range(seg + 1):
            t = (a + i / seg) * math.pi / 2
            pts.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return pts


def ngon(n, r, turn=0.0):
    return [(r * math.cos(TAU * i / n + turn), r * math.sin(TAU * i / n + turn)) for i in range(n)]


def stack(rings, close=(True, True)):
    """rings: lists of 3D points with equal length; neighbours are joined with quads"""
    n, verts, faces = len(rings[0]), [p for r in rings for p in r], []
    for k in range(len(rings) - 1):
        a, b = k * n, (k + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
    if close[0]:
        faces.append(tuple(range(n - 1, -1, -1)))
    if close[1]:
        z = (len(rings) - 1) * n
        faces.append(tuple(range(z, z + n)))
    return verts, faces


def slab(name, w, h, d, r=.4, edge=.12, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), seg=8, eseg=4, back=True, back_edge=None):
    """A rounded box that faces the viewer: w wide (x), h high (z), d deep, its front at y = -d/2"""
    be = edge if back_edge is None else back_edge
    rings = []

    def ring(inset, y):
        return [(x, y, z) for x, z in outline(w - 2 * inset, h - 2 * inset, max(r - inset, .001), seg)]
    for i in range(eseg + 1):
        t = i / eseg * math.pi / 2
        rings.append(ring(edge * (1 - math.sin(t)), -d / 2 + edge * (1 - math.cos(t))))
    if be > 0:
        for i in range(eseg + 1):
            t = i / eseg * math.pi / 2
            rings.append(ring(be * (1 - math.cos(t)), d / 2 - be * (1 - math.sin(t))))
    else:
        rings.append(ring(0, d / 2))
    v, f = stack(rings, (True, back))
    # the points run anticlockwise in x and z, so the first cap already looks at the viewer
    f = [tuple(reversed(q)) for q in f]
    return mesh(name, v, f, mat, parent, loc=loc, rot=rot)


def lathe(name, profile, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), n=48, ripple=None, weighted=True):
    """profile: (radius, distance towards the viewer) from the outside to the middle; turned around the y axis"""
    rings = []
    for r, y in profile:
        ring = []
        for i in range(n):
            t = TAU * i / n
            k = r * (1 + (ripple(t, y) if ripple else 0))
            ring.append((k * math.cos(t), -y, k * math.sin(t)))
        rings.append(ring)
    v, f = stack(rings, (False, True))
    return mesh(name, v, f, mat, parent, loc=loc, rot=rot, weighted=weighted)


def curve(points, n=8, closed=False):
    """A smooth line through the points (Catmull-Rom)"""
    p = [np.array(q, float) for q in points]
    out = []
    m = len(p) if closed else len(p) - 1
    for i in range(m):
        a, b, c, d = (p[(i + k) % len(p)] if closed else p[min(max(i + k, 0), len(p) - 1)] for k in (-1, 0, 1, 2))
        for j in range(n):
            t = j / n
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - 3 * c + d - a) * t ** 3))
    if not closed:
        out.append(p[-1])
    return out


def tube(name, points, r=.1, mat=None, parent=None, n=12, closed=False, loc=(0, 0, 0), rot=(0, 0, 0), taper=None):
    p = [np.array(q, float) for q in points]
    rings, up, m = [], None, len(p)
    for i in range(m):
        d = (p[(i + 1) % m] - p[i - 1]) if closed or 0 < i < m - 1 else (p[1] - p[0] if i == 0 else p[-1] - p[-2])
        d /= np.linalg.norm(d) + 1e-9
        if up is None:
            up = np.cross(d, (0, 0, 1) if abs(d[2]) < .9 else (1, 0, 0))
        up = up - d * np.dot(up, d)
        up /= np.linalg.norm(up) + 1e-9
        s = np.cross(d, up)
        k = r * (taper(i / (m - 1)) if taper else 1)
        rings.append([p[i] + k * (up * math.cos(TAU * j / n) + s * math.sin(TAU * j / n)) for j in range(n)])
    v, f = stack(rings, (not closed, not closed))
    if closed:
        a = (m - 1) * n
        f += [(a + i, a + (i + 1) % n, (i + 1) % n, i) for i in range(n)]
    return mesh(name, v, f, mat, parent, weighted=False, loc=loc, rot=rot)


def ball(name, r=1, mat=None, parent=None, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), seg=40):
    v, f, rows = [], [], seg // 2
    for i in range(1, rows):
        a = math.pi * i / rows
        for j in range(seg):
            b = TAU * j / seg
            v.append((r * math.sin(a) * math.cos(b), r * math.sin(a) * math.sin(b), r * math.cos(a)))
    for i in range(rows - 2):
        for j in range(seg):
            k = (j + 1) % seg
            f.append((i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k, i * seg + k))
    top, bot = len(v), len(v) + 1
    v += [(0, 0, r), (0, 0, -r)]
    z = (rows - 2) * seg
    for j in range(seg):
        k = (j + 1) % seg
        f += [(top, j, k), (bot, z + k, z + j)]
    o = mesh(name, v, f, mat, parent, weighted=False, loc=loc, rot=rot)
    o.scale = scale
    return o


def text(body, size=1, depth=.1, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), font='gasoek.ttf', bevel=.02, align='CENTER', spacing=1.06):
    """Solid letters that face the viewer"""
    c = bpy.data.curves.new('t', 'FONT')
    p = os.path.join(FONT, font)
    c.font = next((f for f in bpy.data.fonts if bpy.path.abspath(f.filepath) == p), None) or bpy.data.fonts.load(p)
    c.body, c.size, c.extrude, c.bevel_depth, c.bevel_resolution, c.offset = body, size, depth / 2, bevel, 2, -bevel * 1.15
    c.align_x, c.align_y, c.space_character, c.resolution_u = align, 'CENTER', spacing, 6
    if mat:
        c.materials.append(mat)
    o = bpy.data.objects.new('t', c)
    link(o, parent)
    o.location, o.rotation_euler = loc, (math.pi / 2 + rot[0], rot[1], rot[2])
    return o


# ------------------------------------------------------------------ light and camera

def area(loc, aim=(0, 0, 0), size=4, power=400, color='#FFFFFF', size_y=None):
    from mathutils import Vector
    l = bpy.data.lights.new('a', 'AREA')
    l.energy, l.size, l.color = power, size, rgb(color)[:3]
    if size_y:
        l.shape, l.size_y = 'RECTANGLE', size_y
    o = link(bpy.data.objects.new('a', l))
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def camera(loc, aim=(0, 0, 0), lens=50, shift=(0, 0)):
    from mathutils import Vector
    c = bpy.data.cameras.new('c')
    c.lens, c.shift_x, c.shift_y = lens, *shift
    o = link(bpy.data.objects.new('c', c))
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o
    return o


def shoot(path, w, h, scale=100):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, scale
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA' if s.render.film_transparent else 'RGB'
    s.render.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)
