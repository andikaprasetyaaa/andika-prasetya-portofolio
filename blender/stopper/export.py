"""The machine for the site: light worked out once and painted onto it, points packed small.

    export.py -- out=folder [size=2048] [spp=128]

machine.bin    points and triangles of every part, see `write`
machine.png    the painted light of the body, button, dial and lamp
shine.png      what glossy (red), satin (green) and metal (blue) surfaces reflect, looked up by direction
"""
import json
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import kit
import machine as M

A = kit.args()
OUT, SIZE = A['out'], int(A.get('size', 2048))
# how much a surface mirrors: below 0 metal, 0 satin, 1 like glass
SHINE = dict(yellow=.12, shell=.05, ink=.1, red=.9, glass=1, blackp=0, steel=-1, ivory=.25, lamp=.75, rubber=0, goo=1, white=1, black=1, cart=.12)


def real(objects, name):
    """Modifiers applied, one mesh, where it stands in the world"""
    dg = bpy.context.evaluated_depsgraph_get()
    bm_objs = []
    for o in objects:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        n = bpy.data.objects.new(name, me)
        n.matrix_world = o.matrix_world
        kit.link(n)
        bm_objs.append(n)
        o.hide_render = True
        o.hide_set(True)
    bpy.ops.object.select_all(action='DESELECT')
    for n in bm_objs:
        n.select_set(True)
    bpy.context.view_layer.objects.active = bm_objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def unseen(o, others, soft=False):
    """Throw away what no visitor can ever see from the front. Soft things move: with them only what faces away goes, or folds would open into holes"""
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(x, dg) for x in [o] + others]
    views = [Vector((math.sin(math.radians(y)) * math.cos(math.radians(p)), -math.cos(math.radians(y)) * math.cos(math.radians(p)), math.sin(math.radians(p))))
             for y in (-55, -30, 0, 30, 55) for p in (-28, 0, 28, 50)]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    gone = []
    for f in bm.faces:
        big = f.calc_area() > .35
        c = f.calc_center_median() + f.normal * .004
        ok = False
        for d in views:
            if f.normal.dot(d) < .02:
                continue
            if big or soft or all(t.ray_cast(c, d, 60)[0] is None for t in trees):
                ok = True
                break
        if not ok:
            gone.append(f)
    n = len(bm.faces)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    print(f'{o.name}: {n} faces, {len(gone)} never seen')


def unwrap(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.data.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.002, area_weight=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.0035)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake(o, target, filt={'DIFFUSE', 'DIRECT', 'INDIRECT', 'COLOR', 'EMIT', 'TRANSMISSION'}, margin=6):
    s = bpy.context.scene
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    s.render.bake.target = target
    s.render.bake.margin = margin
    s.render.bake.use_clear = True
    bpy.ops.object.bake(type='COMBINED', pass_filter=filt)


def painted(o):
    """The light goes into the points themselves"""
    a = o.data.color_attributes.new('light', 'FLOAT_COLOR', 'POINT')
    o.data.color_attributes.active_color = a
    bake(o, 'VERTEX_COLORS')


def neutral(c):
    """The same picture tone as the rendered films (Khronos PBR Neutral), then sRGB"""
    c = np.maximum(c[..., :3], 0)
    start, des = .8 - .04, .15
    x = c.min(-1, keepdims=True)
    off = np.where(x < .08, x - 6.25 * x * x, .04)
    c = c - off
    peak = c.max(-1, keepdims=True)
    d = 1 - start
    new = 1 - d * d / (peak + d - start)
    g = 1 - 1 / (des * (peak - new) + 1)
    hi = (c * new / np.maximum(peak, 1e-6)) * (1 - g) + new * g
    c = np.where(peak < start, c, hi)
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def points(o, origin=(0, 0, 0), keep_color=False):
    """Unique points of a mesh, in the site's axes: position, normal, uv, colour, shine"""
    me = o.data
    me.calc_loop_triangles()
    n = len(me.loops)
    vi = np.empty(n, np.int32)
    me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)[vi] - np.array(origin, np.float32)
    no = np.empty(n * 3, np.float32)
    me.corner_normals.foreach_get('vector', no)
    no = no.reshape(-1, 3)
    uv = np.zeros((n, 2), np.float32)
    if me.uv_layers:
        b = np.empty(n * 2, np.float32)
        me.uv_layers.active.data.foreach_get('uv', b)
        uv = b.reshape(-1, 2)
    col = np.ones((n, 3), np.float32)
    if keep_color:
        a = me.color_attributes['light']
        b = np.empty(len(me.vertices) * 4, np.float32)
        a.data.foreach_get('color', b)
        col = neutral(b.reshape(-1, 4))[vi]
    mat = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', mat)
    shine = np.array([SHINE.get(m.name.split('.')[0] if m else '', SHINE['cart']) for m in me.materials], np.float32)
    ls, lt = np.empty(len(me.polygons), np.int32), np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('loop_start', ls)
    me.polygons.foreach_get('loop_total', lt)
    pol = np.repeat(np.arange(len(ls)), lt)
    sh = shine[mat[pol]]
    tri = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('loops', tri)
    q = np.zeros(n, dtype=[('p', '<i2', 4), ('n', 'i1', 4), ('t', '<u2', 2), ('c', 'u1', 4)])
    q['p'][:, 0], q['p'][:, 1], q['p'][:, 2] = (np.round(co[:, k] * s * 2048) for k, s in ((0, 1), (2, 1), (1, -1)))
    q['n'][:, 0], q['n'][:, 1], q['n'][:, 2] = (np.round(no[:, k] * s * 127) for k, s in ((0, 1), (2, 1), (1, -1)))
    q['n'][:, 3] = np.round(sh * 127)
    q['t'] = np.round(np.clip(uv, 0, 1) * 65535)
    q['c'][:, :3], q['c'][:, 3] = np.round(np.clip(col, 0, 1) * 255), 255
    u, inv = np.unique(q, return_inverse=True)
    return u, inv.reshape(-1)[tri].astype(np.uint32)


def write(path, parts):
    """'SLOP', length of the list, the list as JSON, points (20 bytes each), then triangles (16 bit, counted from the part's first point)"""
    info, pts, idx, a, b = {}, [], [], 0, 0
    for name, (u, t) in parts.items():
        assert len(u) < 65536, name
        # triangles in the order of their points, which packs better and draws faster
        info[name] = [a, len(u), b, len(t)]
        pts.append(u.tobytes())
        idx.append(t.astype('<u2').tobytes())
        a, b = a + len(u), b + len(t)
    head = json.dumps(info, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    open(path, 'wb').write(b'SLOP' + struct.pack('<I', len(head)) + head + b''.join(pts) + b''.join(idx))
    print('machine.bin', os.path.getsize(path) // 1024, 'KB', {k: (v[1], v[3] // 3) for k, v in info.items()})


def shine():
    """Mirror balls in the same studio"""
    s = bpy.context.scene
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.hide_render = True
    c = bpy.data.cameras.new('o')
    c.type, c.ortho_scale = 'ORTHO', 2
    cam = kit.link(bpy.data.objects.new('o', c))
    cam.location, cam.rotation_euler = (0, -20, 0), (math.pi / 2, 0, 0)
    s.camera = cam
    s.cycles.samples = 128
    s.view_settings.view_transform = 'Standard'
    bpy.context.scene.world.node_tree.nodes['Background'].inputs[1].default_value = .3
    out = []
    for k, (rough, metal) in enumerate(((.07, 0), (.38, 0), (.2, 1))):
        m = kit.plastic(f'mirror{k}', (.9, .9, .9, 1) if metal else (0, 0, 0, 1), rough, metal=metal)
        b = kit.ball('mirror', 1.02, m, seg=96)
        p = os.path.join(OUT, f'_shine{k}.png')
        kit.shoot(p, 256, 256)
        i = bpy.data.images.load(p)
        px = np.empty(256 * 256 * 4, np.float32)
        i.pixels.foreach_get(px)
        out.append(px.reshape(256, 256, 4)[..., :3].mean(-1))
        b.hide_render = True
        os.remove(p)
    save('shine.png', np.stack(out, -1))


def save(name, a):
    h, w = a.shape[:2]
    i = bpy.data.images.new(name, w, h, alpha=False)
    i.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = a
    i.pixels.foreach_set(px.ravel())
    i.filepath_raw, i.file_format = os.path.join(OUT, name), 'PNG'
    i.save()


def main():
    os.makedirs(OUT, exist_ok=True)
    s = kit.reset(int(A.get('spp', 128)))
    M.studio()
    r = kit.empty('r')
    # ---- body, button, dial and lamp share one painting
    bo, bu, di, la = (kit.empty(n, loc, r) for n, loc in (('b', (0, 0, 0)), ('u', (M.BUTTON[0], M.FRONT, M.BUTTON[1])), ('d', (M.DIAL[0], M.FRONT, M.DIAL[1])), ('l', (0, 0, 0))))
    groups = dict(body=M.body(bo), button=M.button(bu), dial=M.dial(di), lamp=M.siren(la))
    bpy.context.view_layer.update()
    done = {k: real(v, k) for k, v in groups.items()}
    unseen(done['body'], [done[k] for k in ('button', 'dial', 'lamp')])
    unseen(done['button'], [])
    for k, o in done.items():
        g = o.vertex_groups.new(name=k)
        g.add(range(len(o.data.vertices)), 1, 'REPLACE')
    order = list(done)
    counts = [len(done[k].data.polygons) for k in order]
    bpy.ops.object.select_all(action='DESELECT')
    for o in done.values():
        o.select_set(True)
    bpy.context.view_layer.objects.active = done['body']
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    unwrap(whole)
    img = bpy.data.images.new('paint', SIZE, SIZE, alpha=False, float_buffer=True)
    for m in whole.data.materials:
        n = m.node_tree.nodes.new('ShaderNodeTexImage')
        n.image = img
        m.node_tree.nodes.active = n
    bake(whole, 'IMAGE_TEXTURES', margin=8)
    px = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(px)
    save('machine.png', neutral(px.reshape(SIZE, SIZE, 4)))
    # ---- goo and eyes: the light goes into the points
    g = real(M.goo(None, float(A.get('cell', .11))), 'goo')
    unseen(g, [], soft=True)
    painted(g)
    # ---- parts, each around its own middle
    names = [v.name for v in whole.vertex_groups]
    parts = {}
    for k, at in (('body', (0, 0, 0)), ('button', (M.BUTTON[0], M.FRONT, M.BUTTON[1])), ('dial', (M.DIAL[0], M.FRONT, M.DIAL[1])), ('lamp', (0, 0, 0))):
        c = whole.copy()
        c.data = whole.data.copy()
        kit.link(c)
        gi = names.index(k)
        bm = bmesh.new()
        bm.from_mesh(c.data)
        dl = bm.verts.layers.deform.active
        # corner normals must survive, so remember them in a layer the export reads back
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if gi not in v[dl]], context='VERTS')
        bm.to_mesh(c.data)
        bm.free()
        parts[k] = points(c, at)
        c.hide_render = True
    parts['goo'] = points(g, M.SEAT, True)
    # ---- a white cartridge alone in the studio, and one eye
    whole.hide_render = g.hide_render = True
    e = kit.empty('c', (0, 0, 0))
    white = real(M.cartridge('#D8D8D8', e), 'cart')
    unseen(white, [])
    painted(white)
    parts['cart'] = points(white, (0, 0, 0), True)
    white.hide_render = True
    for name, r_, sc, mat in (('eye', .36, (1, .6, 1.12), kit.plastic('white', '#FFFFFF', .12, coat=1)), ('pupil', .2, (1, .5, 1.1), kit.plastic('black', '#120A14', .1, coat=1))):
        b = real([kit.ball(name, r_, mat, None, scale=sc, seg=22)], name)
        unseen(b, [])
        painted(b)
        parts[name] = points(b, (0, 0, 0), True)
        b.hide_render = True
    write(os.path.join(OUT, 'machine.bin'), parts)
    shine()


main()
