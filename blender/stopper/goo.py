"""The word "slop", melted: letters blown up like a balloon, with drips and two eyes.

    goo.py -- out=slop.png [width=1500] [spp=128]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

import kit
import slop

A = kit.args()
s = kit.reset(int(A.get('spp', 128)))
t = kit.text('slop', 4, 0, None, None, bevel=0, spacing=.97)
bpy.context.view_layer.update()
me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
v = np.array([(p.co.x, p.co.y) for p in me.vertices])
polys = [tuple(p.vertices) for p in me.polygons]
bpy.data.objects.remove(t)
flat = BVHTree.FromPolygons([(x, y, 0) for x, y in v], polys)
# the outline: edges that belong to one face only
cnt = {}
for p in polys:
    for i in range(len(p)):
        e = tuple(sorted((p[i], p[(i + 1) % len(p)])))
        cnt[e] = cnt.get(e, 0) + 1
rim = np.concatenate([v[a] + (v[b] - v[a]) * np.linspace(0, 1, max(2, int(np.linalg.norm(v[b] - v[a]) / .02)))[:, None] for (a, b), n in cnt.items() if n == 1])
kd = KDTree(len(rim))
for i, p in enumerate(rim):
    kd.insert((p[0], p[1], 0), i)
kd.balance()
cell = .03
lo, hi = v.min(0) - .5, v.max(0) + .5
lo[1] -= 1.0
xs, zs = np.arange(lo[0], hi[0], cell), np.arange(lo[1], hi[1], cell)
d2 = np.empty((len(xs), len(zs)))
for i, x in enumerate(xs):
    for j, z in enumerate(zs):
        d = kd.find((x, z, 0))[2]
        d2[i, j] = -d if flat.ray_cast((x, z, 1), (0, 0, -1))[0] is not None else d
R, T = .4, .47
ys = np.arange(-T - .45, T + .3, cell)
qx, qy = d2[:, None, :] + .035 + R, np.abs(ys)[None, :, None] - (T - R)
body = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - R
P = np.stack(np.meshgrid(xs, ys, zs, indexing='ij'), -1)


def low(x):
    """The lowest point of the letters at x"""
    i = int(round((x - xs[0]) / cell))
    j = np.argmax(d2[i] < -.1)
    return zs[j]


w0, w1 = v[:, 0].min(), v[:, 0].max()
drips = []
for k, (u, length, r) in enumerate(((.07, .75, .17), (.16, .32, .13), (.335, 1.05, .19), (.385, .45, .13), (.55, .62, .16), (.63, 1.2, .18), (.80, .5, .15), (.92, .3, .12))):
    x = w0 + (w1 - w0) * u
    z = low(x)
    drips += [(x, -.05, z + .25, x, -.08, z - length, r * 1.15, r * .72), (x, -.08, z - length - .05, r * 1.12)]
d = slop.field(P, drips, .22)
q = np.clip(.5 + .5 * (body - d) / .22, 0, 1)
f = body * (1 - q) + d * q - .22 * q * (1 - q)
vv, ff = slop.nets(f, np.array([xs[0], ys[0], zs[0]]), cell)
o = kit.mesh('goo', vv, ff, slop.goo(), weighted=False)
m = o.modifiers.new('s', 'SMOOTH')
m.factor, m.iterations = .5, 6
# two eyes on the o
ox = w0 + (w1 - w0) * .575
oz = float(A.get('eye', .52))
slop.face(o, (ox, -.62, oz), .8, look=(.6, -.5), mood='calm', gap=.4)
for c in bpy.data.objects:
    if c.name.startswith('m') and c.parent and c.parent.name.startswith('face'):
        c.hide_render = True
kit.world('#FFF7F2', .7)
kit.area((-6, -9, 10), (0, 0, 0), 4, 1150, '#FFF4E6')
kit.area((8, -8, 3), (0, 0, 0), 3, 300, '#FFE9D2')
kit.area((0, -10, 1), (0, 0, 0), 1.2, 90)
kit.area((2, 6, 8), (0, 0, 0), 5, 500, '#EAF2FF')
c = bpy.data.cameras.new('c')
c.type = 'ORTHO'
W, H = xs[-1] - xs[0], zs[-1] - zs[0]
c.ortho_scale = max(W, H)
cam = kit.link(bpy.data.objects.new('c', c))
cam.location, cam.rotation_euler = ((xs[0] + xs[-1]) / 2, -20, (zs[0] + zs[-1]) / 2), (math.pi / 2, 0, 0)
s.camera = cam
n = int(A.get('width', 1500))
print('BOX', W, H, 'BASELINE', (low(ox) - zs[0]) / H, 'CAP', (v[:, 1].max() - zs[0]) / H, 'LEFT', (w0 - xs[0]) / W, 'RIGHT', (w1 - xs[0]) / W, 'SIZE', 4 / H)
kit.shoot(A['out'], n, int(n * H / W))
