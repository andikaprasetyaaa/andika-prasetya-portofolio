"""The slop stopper itself. Parts that move on the site are separate: button, dial, cartridge, slop, eyes.

    machine.py -- look=out.png [yaw=-24 pitch=10]     a quick picture
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

import kit
import slop
from kit import INK, IVORY, RED, TAU, YELLOW, lathe, slab, tube

W, H = 8.6, 8.8
FRONT, BACK = -1.75, 1.55       # y of the front and the back
SCREEN = (0, 1.72, 6.75, 3.8)   # x, z, w, h of the lit part
BUTTON, DIAL, GRILLE = (2.42, -2.42), (-2.72, -2.5), (-.42, -2.95)
CART = (.2, 4.75, 3.1, 4.9)     # x and z of the middle of a cartridge that is all the way in, w, h
SIREN = (3.25, 4.4)


def mats():
    p = kit.plastic
    return dict(yellow=p('yellow', '#FFCB12', .34), shell=p('shell', IVORY, .4), ink=p('ink', INK, .42), red=p('red', RED, .2, coat=.8),
                glass=p('glass', '#0B0A12', .07, coat=1), black=p('blackp', '#100E18', .5), steel=p('steel', '#C9CCD6', .22, metal=1), ivory=p('ivory', IVORY, .3),
                lamp=p('lamp', '#F5260C', .12, coat=1, emit=.12), rubber=p('rubber', '#1E1B2E', .75))


def body(parent=None):
    m, a = mats(), []
    d = 1.75
    a += [slab('front', W, H, d, 1.15, .4, m['yellow'], parent, (0, FRONT + d / 2, 0), back_edge=.07, seg=10, eseg=5)]
    a += [slab('seam', W - .24, H - .24, .3, 1.05, .02, m['ink'], parent, (0, FRONT + d + .05, 0), eseg=1)]
    b = BACK - FRONT - d - .12
    a += [slab('back', W, H, b, 1.15, .07, m['shell'], parent, (0, BACK - b / 2, 0), back_edge=.4, seg=10, eseg=5)]
    # the screen: a raised black frame with a sheet of glass sunk into it
    x, z, w, h = SCREEN
    a += [slab('bezel', w + 1.02, h + .92, .34, .62, .13, m['ink'], parent, (x, FRONT - .1, z), back_edge=0)]
    a += [slab('glass', w + .62, h + .52, .05, .44, .02, m['glass'], parent, (x, FRONT - .262, z), eseg=2, back_edge=0)]
    # the button's collar
    bx, bz = BUTTON
    a += [lathe('plate', [(1.72, -.05), (1.72, .1), (1.64, .17), (1.36, .17), (1.36, 0)], m['ivory'], parent, (bx, FRONT, bz), n=64)]
    a += [lathe('collar', [(1.36, .1), (1.36, .42), (1.27, .5), (1.17, .5), (1.13, .44), (1.13, .1)], m['ink'], parent, (bx, FRONT, bz), n=64)]
    # the dial's plate
    dx, dz = DIAL
    a += [lathe('dialplate', [(1.0, -.02), (1.0, .05), (.96, .08), (.7, .08)], m['ink'], parent, (dx, FRONT, dz), n=48)]
    # speaker: nineteen holes in an octagon
    gx, gz = GRILLE
    a += [slab('grille', 1.72, 1.24, .06, .3, .025, m['ink'], parent, (gx, FRONT - .01, gz), eseg=2, back_edge=0)]
    for i in range(5):
        a += [slab('bar', 1.4, .1, .09, .05, .03, m['yellow'], parent, (gx, FRONT - .05, gz + .42 - i * .21), eseg=2, back_edge=0, seg=4)]
    # screws
    for sx, sz in ((-3.82, -.78), (3.82, -.62), (-3.82, -3.92), (.5, -3.98)):
        a += [lathe('screw', [(.17, 0), (.17, .05), (.12, .1), (.085, .1), (.085, .03)], m['steel'], parent, (sx, FRONT, sz), n=20)]
    # the slot on top, the lamp's socket, feet and a socket on the side
    cx, _, cw, _ = CART
    a += [slab('slot', cw + .66, 1.62, .5, .36, .12, m['ink'], parent, (cx, -.42, H / 2 + .02), (math.pi / 2, 0, 0), back_edge=0)]
    a += [slab('hole', cw + .2, 1.14, .1, .2, .02, m['black'], parent, (cx, -.42, H / 2 + .24), (math.pi / 2, 0, 0), eseg=1, back_edge=0)]
    sx, sz = SIREN
    a += [lathe('socket', [(.74, -.1), (.74, .2), (.68, .28), (.5, .28)], m['ink'], parent, (sx, -.45, sz), (math.pi / 2 * -1, 0, 0), n=40)]
    for fx in (-2.9, 2.9):
        a += [slab('foot', 1.5, .5, 2.3, .22, .1, m['rubber'], parent, (fx, -.1, -H / 2 - .1))]
    for i in range(4):
        a += [slab('vent', .16, 1.5, .1, .08, .02, m['ink'], parent, (W / 2 - .01, .62 + (i - 1.5) * .0, 1.6 - i * .0), (0, 0, math.pi / 2), eseg=1)] if i == 0 else []
    # ribs along the ivory side
    for i in range(6):
        a += [slab('rib', .95, .16, .14, .08, .05, m['shell'], parent, (W / 2, .8, -2.9 + i * .36), (0, 0, math.pi / 2), eseg=2, back_edge=0)]
    a += [lathe('jack', [(.36, 0), (.36, .1), (.3, .14), (.2, .14), (.2, .02)], m['steel'], parent, (W / 2, .8, 0.05), (0, 0, math.pi / 2), n=28)]
    return a


def button(parent=None):
    m = mats()
    p = [(1.08, -.3), (1.08, .36), (1.28, .42), (1.36, .54), (1.36, .7), (1.26, .84), (1.02, .95), (.7, 1.02), (.35, 1.05), (.1, 1.055)]
    return [lathe('button', p, m['red'], parent, (0, 0, 0), n=64)]


def dial(parent=None):
    m = mats()
    def grip(t, y):
        return .035 * (abs(math.cos(t * 9)) ** .6 - .6) if .04 < y < .5 else 0
    a = [lathe('knob', [(.78, .02), (.78, .1), (.76, .4), (.72, .5), (.62, .55), (.56, .52), (.1, .52)], m['ivory'], parent, n=108, ripple=grip)]
    a += [slab('pointer', .13, .44, .08, .06, .03, m['red'], parent, (0, -.54, .3), eseg=2, back_edge=0, seg=4)]
    return a


def siren(parent=None):
    m = mats()
    sx, sz = SIREN
    p = [(.6, 0), (.6, .55), (.57, .8), (.47, 1.0), (.3, 1.12), (.12, 1.16), (.03, 1.165)]
    return [lathe('lamp', p, m['lamp'], parent, (sx, -.45, sz + .26), (-math.pi / 2, 0, 0), n=40)]


def cartridge(color, parent=None, name='cart'):
    """The middle of the cartridge is the origin; its label looks at the viewer"""
    _, _, w, h = CART
    m = mats()
    c = kit.plastic('c' + color, color, .36)
    a = [slab(name, w, h, .86, .34, .1, c, parent, seg=8, eseg=4)]
    a += [slab('lip', w - .34, .1, .05, .04, .02, c, parent, (0, -.44, h / 2 - .22), eseg=1, seg=3, back_edge=0)]
    for i in (-1, 1):
        for k in range(3):
            a += [slab('notch', .1, .3, 1.0, .04, .03, c, parent, (i * (w / 2 - .02), 0, h / 2 - .55 - k * .22), (0, 0, 0), eseg=1, seg=3)]
    a += [slab('edge', w - .7, .6, .5, .08, .03, m['ink'], parent, (0, 0, -h / 2 - .12), eseg=1, seg=3)]
    return a


# the goo sits on the top left corner, hangs over the edge of the screen, and holds on with a few drips
SEAT = (-3.05, -.55, 4.4)


def goo(parent=None, cell=.1):
    x, y, z = SEAT
    f, t = FRONT - .02, H / 2
    balls = [(x, y, z + .75, 1.02), (x - .55, y - .1, z + .42, .8), (x + .62, y - .05, z + .32, .62), (x + .05, y - .1, z + 1.5, .56),
             (x - .1, f - .06, t - .3, .62), (x + .7, f + .1, t - .12, .46), (x - .92, f + .3, t - .2, .62), (x - .95, f + .75, t - 1.0, .42),
             (x - .12, f - .12, t - .4, x - .16, f - .1, t - 2.05, .34, .3), (x + .62, f - .06, t - .2, x + .66, f - .06, t - 1.2, .26, .2),
             (x - .78, f - .06, t - .3, x - .74, f - .1, t - 2.9, .32, .19), (x - .74, f - .12, t - 3.05, .27), (x - .16, f - .12, t - 2.15, .37),
             (x + .66, f - .08, t - 1.28, .25)]
    s = slop.surface('slop', balls, .42, cell, slop.goo(), parent, smooth=3)
    return [s]


EYES = ((SEAT[0] - .42, SEAT[1] - .98, SEAT[2] + .98), (SEAT[0] + .42, SEAT[1] - .98, SEAT[2] + .98))


def studio(power=1.0):
    kit.world('#FFF7EE', .62 * power)
    kit.area((-7, -12, 12), (0, 0, 0), 6, 1750 * power, '#FFFAF2')
    kit.area((11, -9, 4), (0, 0, 0), 5, 560 * power, '#FFE3C4')
    kit.area((3, 7, 10), (0, 0, 2), 6, 900 * power, '#EAF2FF')
    kit.area((0, -10, -9), (0, 0, -2), 6, 220 * power, '#D9E6FF')


def everything(color=RED, sink=0.0):
    r = kit.empty('machine')
    body(r)
    b = kit.empty('b', (BUTTON[0], FRONT, BUTTON[1]), r)
    button(b)
    d = kit.empty('d', (DIAL[0], FRONT, DIAL[1]), r)
    d.rotation_euler = (0, -.6, 0)
    dial(d)
    siren(r)
    c = kit.empty('c', (CART[0], -.42, CART[1] + sink), r)
    cartridge(color, c)
    goo(r)
    return r


if __name__ == '__main__':
    a = kit.args()
    s = kit.reset(int(a.get('spp', 48)))
    r = everything(a.get('cart', '#2B5BE8'))
    x, z, w, h = SCREEN
    for i, e in enumerate(EYES):
        slopeye = kit.ball('e', .36, kit.plastic('white', '#FFFFFF', .12, coat=1), r, e, (1, .6, 1.12))
        kit.ball('p', .2, kit.plastic('black', '#120A14', .1, coat=1), r, (e[0] + .06, e[1] - .17, e[2] - .05), (1, .5, 1.1))
    r.rotation_euler = (math.radians(float(a.get('pitch', 8))), math.radians(float(a.get('roll', -6))), math.radians(float(a.get('yaw', -24))))
    studio()
    kit.camera((0, -34, 2.2), (0, 0, 1.3), 85)
    s.render.film_transparent = False
    kit.world('#A9D4F7', .75)
    n = sum(len(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.loop_triangles) for o in bpy.data.objects if o.type == 'MESH' and not o.data.calc_loop_triangles())
    print('TRIANGLES', n)
    kit.shoot(a['look'], 900, 1000)
