"""One toy per project, and a three second film in which it stops Slop.

    toys.py -- toy=boxing-coach out=folder            the toy alone, see-through background
    toys.py -- film=boxing-coach out=folder [only=0,9,18]   36 frames for the machine's screen
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

import kit
import slop as S
from kit import INK, IVORY, PINK, RED, TAU, YELLOW, ball, empty, lathe, plastic, slab, text, tube

FRAMES = 36
ROOM = {
    'ufc-graphrag': '#EE3B2B', 'news-summarization': '#E8E0CC', 'rin': '#8C72FF', 'omni-agent': '#12A56D', 'fashion-ops': '#2F62F0',
    'boxing-coach': '#8A1C45', 'store-pulse': '#B4E63C', 'discount-alert': '#17BCE4', 'hate-speech-detection': '#231F3D', 'aspal-liar': '#F03A98',
}
GREEN, BLUE, CYAN = '#12A56D', '#2F62F0', '#27C4EA'


def P(c, rough=.28, **k):
    return plastic(f'{c}{rough}{k}', c, rough, coat=k.pop('coat', .35), **k)


steel = lambda: plastic('steel', '#D4D8E2', .2, metal=1)


# ------------------------------------------------------------------ timing

def sm(t, a, b):
    """0 before a, 1 after b, soft in between"""
    x = min(max((t - a) / (b - a), 0), 1)
    return x * x * (3 - 2 * x)


def hit(t, a, b, back=1.7):
    """Arrives with a little too much force"""
    x = min(max((t - a) / (b - a), 0), 1) - 1
    return x * x * ((back + 1) * x + back) + 1


def ring(t, at, freq=6, decay=9):
    """Shakes that die away after `at`"""
    return 0 if t < at else math.sin((t - at) * TAU * freq) * math.exp(-(t - at) * decay)


def pulse(t, a, w):
    return math.exp(-((t - a) / w) ** 2)


# ------------------------------------------------------------------ actors

class Slop:
    def __init__(self, parent=None, cell=.085):
        self.root = empty('slop', parent=parent)
        self.soft = empty('soft', parent=self.root)
        b = [(0, 0, .78, .82), (0, 0, 1.5, .5), (-.55, -.05, .32, .5), (.6, 0, .3, .5), (0, -.35, .28, .55), (.95, -.1, .1, .3), (-1.0, .05, .1, .28), (.35, .3, .3, .5)]
        S.surface('slop', b, .4, cell, S.goo(), self.soft, cut=lambda p: -p[..., 2], smooth=3)
        self.faces = {m: S.face(self.soft, (0, -.7, 1.2), .8, mood=m) for m in ('calm', 'scared', 'dead', 'smug')}

    def set(self, x=0, z=0, squash=0, mood='calm', turn=0, y=0, size=1, lean=0):
        """squash: above 0 flat and wide, below 0 long and thin"""
        self.root.location = (x, y, z)
        self.root.rotation_euler = (0, turn, lean)
        k = min(1 / math.sqrt(max(1 - squash, .08)), 1.75) if squash > 0 else 1 + squash * .3
        self.soft.scale = (size * k, size * k, size * max(1 - squash, .07))
        for m, f in self.faces.items():
            show(f, m == mood)
            # eyes keep their shape for longer than the goo does
            f.scale = (.8 / max(k, 1) ** .5, .8, .8 * min(1 / max(1 - squash, .3) ** .6, 1.6))


def show(o, yes):
    for c in [o] + list(o.children_recursive):
        c.hide_render = c.hide_viewport = not yes


def glove(color, parent=None):
    """A right glove whose fist looks to the left; the middle of the fist is the origin"""
    r = empty('glove', parent=parent)
    b = [(0, 0, 0, .8), (-.3, 0, .22, .68), (-.34, 0, -.2, .62), (.35, 0, -.02, .66), (-.42, -.52, .1, -.0 + .3)]
    b += [(.3, -.55, -.1, -.45, -.62, .18, .3, .27)]
    S.surface('fist', b, .3, .075, P(color, .22, coat=.8), r, smooth=3)
    cuff = lathe('cuff', [(.6, -.42), (.68, -.36), (.7, .2), (.66, .3), (.5, .32)], P(IVORY, .4), r, (.95, 0, -.04), (0, 0, -math.pi / 2), n=40)
    lathe('band', [(.71, -.1), (.725, -.08), (.725, .08), (.71, .1)], P(INK), r, (.95, 0, -.04), (0, 0, -math.pi / 2), n=40)
    return r


def spring(parent, turns=6, r=.34, length=2.4):
    """Along x, from 0 to the right; stretch it with scale.x"""
    pts = [(length * i / (turns * 14), r * math.cos(TAU * i / 14), r * math.sin(TAU * i / 14)) for i in range(turns * 14 + 1)]
    return tube('spring', pts, .07, steel(), parent, n=8)


def stars(parent, n=5, color=YELLOW):
    a = []
    for i in range(n):
        pts = [((.24 if k % 2 == 0 else .11) * math.sin(TAU * k / 10), (.24 if k % 2 == 0 else .11) * math.cos(TAU * k / 10)) for k in range(10)]
        v, f = kit.stack([[(x, -.05, z) for x, z in pts], [(x, .05, z) for x, z in pts]])
        a.append(kit.mesh('star', v, f, P(color), parent, smooth=False))
    return a


def burst(a, t, at, where, reach=1.8, life=.22):
    for i, s in enumerate(a):
        k = (t - at) / life
        ok = 0 <= k <= 1
        show(s, ok)
        if ok:
            g = TAU * i / len(a) + .5
            e = 1 - (1 - k) ** 2
            s.location = (where[0] + math.cos(g) * reach * e, where[1] - .5, where[2] + math.sin(g) * reach * e)
            s.scale = (1.3 * (1 - k ** 3),) * 3
            s.rotation_euler = (0, g + k * 3, 0)


# ------------------------------------------------------------------ the ten toys: build(root, film) gives pose(t)

def ufc(r, film):
    oct_ = lambda rad: kit.ngon(8, rad, math.pi / 8)
    def disc(rad, z0, z1, mat, e=.06):
        rg = [[(x, y, z0) for x, y in oct_(rad)], [(x, y, z1 - e) for x, y in oct_(rad)], [(x, y, z1) for x, y in oct_(rad - e)]]
        v, f = kit.stack(rg, (True, True))
        return kit.mesh('d', v, f, mat, r, smooth=False)
    disc(2.75, 0, .5, P(INK))
    disc(2.62, .5, .58, P(IVORY, .5))
    disc(1.25, .58, .6, P(RED, .5), .01)
    disc(1.08, .6, .612, P(IVORY, .5), .005)
    for i, (x, y) in enumerate(oct_(2.55)):
        tube('post', [(x, y, .5), (x, y, 1.95)], .17, P(YELLOW if i % 2 else RED if film is False else YELLOW), r, n=16)
        ball('cap', .19, P(INK), r, (x, y, 1.98), seg=16)
        x2, y2 = oct_(2.55)[(i + 1) % 8]
        for z in (1.0, 1.35, 1.7):
            if y + y2 > -2.0 or z == 1.0:
                tube('rail', [(x, y, z), (x2, y2, z)], .045, steel(), r, n=8)
    N = [(-1.5, .5, 2.7), (-.55, .9, 3.5), (.6, .5, 2.75), (1.55, .7, 3.45), (0.1, 1.0, 4.3), (-1.35, 1.0, 4.15)]
    E = [(0, 1), (1, 2), (2, 3), (1, 4), (3, 4), (0, 5), (5, 4), (2, 0)]
    g = empty('graph', parent=r)
    balls = [ball('n', .3 if i != 4 else .42, P((IVORY, YELLOW, IVORY, CYAN, YELLOW, IVORY)[i], .18, coat=1), g, p, seg=24) for i, p in enumerate(N)]
    for a, b in E:
        tube('e', [N[a], N[b]], .05, P(INK), g, n=8)
    if not film:
        return None
    s, G, st = Slop(r), glove(INK, r), stars(r)
    sp = spring(r)
    def pose(t):
        x = 5.6 - 4.3 * hit(t, .26, .36, 1.2) + 4.3 * sm(t, .48, .66)
        G.location = (x, -.2, 1.55)
        sp.location, sp.scale = (x + 1.2, -.2, 1.5), ((6.5 - x) / 2.4, 1, 1)
        if t < .33:
            s.set(0, .6, .05 * math.sin(t * TAU * 3), 'smug' if t < .2 else 'scared', size=.92)
        elif t < .74:
            k = (t - .33) / .24
            s.set(-.4 - 5.2 * k, .7 + 2.6 * k - 1.8 * k * k, -.4, 'dead', turn=-k * 5, size=.92)
        else:
            z = max(0, 5 * (1 - sm(t, .74, .9)))
            s.set(0, .6 + z, -.3 * min(z, 1) + .5 * pulse(t, .92, .03), 'calm', size=.92)
        burst(st, t, .33, (-.2, -.3, 1.7))
        for i, b in enumerate(balls):
            b.scale = (1 + .28 * pulse(t, .36 + i * .05, .04),) * 3
    return pose


def news(r, film):
    paper, ink = P(IVORY if film is None else '#FFFDF4', .55), P(INK, .5)
    def part(root, z0, z1, top):
        slab('p', 3.3, z1 - z0, .34, .12, .05, paper, root, (0, 0, (z0 + z1) / 2))
        slab('p2', 3.14, z1 - z0 - .06, .3, .1, .05, P('#D9D2BF', .6), root, (.12, .22, (z0 + z1) / 2 - .03))
    up, lo = empty('up', parent=r), empty('lo', parent=r)
    part(up, 2.25, 4.5, True)
    part(lo, 0, 2.22, False)
    text('NEWS', 1.02, .08, ink, up, (0, -.19, 3.98), bevel=.015)
    slab('rule', 2.9, .07, .05, .02, .01, ink, up, (0, -.18, 3.42), eseg=1, seg=2)
    slab('photo', 1.35, .92, .05, .06, .015, P(CYAN), up, (-.77, -.18, 2.82), eseg=1, seg=4)
    ball('sun', .2, P(YELLOW), up, (-.5, -.2, 3.0), (1, .3, 1), seg=20)
    slab('hill', 1.2, .3, .06, .12, .02, P(GREEN), up, (-.77, -.2, 2.55), eseg=1, seg=5)
    for i in range(4):
        slab('l', (1.35, 1.2, 1.35, .8)[i], .1, .05, .04, .01, P(RED) if i == 0 else ink, up, (.8 - (1.35 - (1.35, 1.2, 1.35, .8)[i]) / 2, -.18, 3.2 - i * .22), eseg=1, seg=3)
    for i in range(6):
        for c in (-.77, .8):
            w = 1.35 if (i + (c > 0)) % 4 else .9
            slab('l', w, .1, .05, .04, .01, ink, lo, (c - (1.35 - w) / 2, -.18, 1.95 - i * .25), eseg=1, seg=3)
    # scissors: the pin is the origin, they point to the left
    sc = empty('sc', (2.1, -.62, 2.25), r)
    halves = []
    for k in (1, -1):
        h = empty('h', (0, -.06 * k, 0), sc)
        pr = [(-2.5, .02 * k), (-.2, .3 * k), (.35, .2 * k), (.5, -.08 * k), (-.2, -.1 * k)]
        if k < 0:
            pr = pr[::-1]
        v, f = kit.stack([[(x, -.05, z) for x, z in pr], [(x, .05, z) for x, z in pr]])
        kit.mesh('blade', v, [tuple(q) for q in f], steel(), h, smooth=False)
        c = [(1.35 + .62 * math.cos(a), 0, -k * .55 + .42 * math.sin(a)) for a in [TAU * i / 24 for i in range(24)]]
        tube('loop', c, .14, P(RED, .2, coat=1), h, closed=True)
        tube('arm', [(.2, 0, .02 * k), (.55, 0, -.16 * k), (.85, 0, -k * .34)], .15, P(RED, .2, coat=1), h)
        halves.append(h)
    lathe('pin', [(.13, 0), (.13, .06), (.06, .1)], P(YELLOW), sc, (0, -.12, 0), n=20)
    for k, h in zip((1, -1), halves):
        h.rotation_euler = (0, .28 * k, 0)
    sc.rotation_euler = (0, .1, 0)
    if not film:
        return None
    s = Slop(r)
    def pose(t):
        n = sm(t, .16, .5)
        sc.location = (5.4 - 3.9 * sm(t, .05, .16) - 2.4 * n + 6 * sm(t, .6, .78), -.62, 2.25)
        a = .06 + .3 * abs(math.cos(n * math.pi * 3))
        for k, h in zip((1, -1), halves):
            h.rotation_euler = (0, a * k, 0)
        fall = max(0, t - .5) / .3
        back = sm(t, .82, .95)
        z = -5 * fall ** 2 if t < .82 else -5 * (1 - back)
        lo.location, lo.rotation_euler = (0, 0, max(z, -6)), (0, -.5 * min(fall, 1) * (t < .82), 0)
        up.location = (0, 0, -1.0 * hit(t, .56, .7) + 1.0 * back)
        s.set(-2.75 + .0, max(z, -6) + 1.0 if t > .5 and t < .82 else max(z, -6) + 1.0, .08 * math.sin(t * TAU * 4), 'scared' if .12 < t < .82 else 'smug', y=-.35, size=.72)
    return pose


def rin(r, film):
    h = empty('head', (0, 0, 2.1), r)
    slab('skull', 3.2, 2.7, 2.2, .85, .5, P(IVORY, .25, coat=.8), h, seg=10, eseg=6)
    slab('face', 2.55, 1.75, .2, .55, .08, plastic('glass', '#0C0A18', .08, coat=1), h, (0, -1.1, -.05))
    lit = plastic('lit', '#5CF2E3', .4, emit=2.2)
    eyes = [slab('eye', .42, .62, .08, .2, .03, lit, h, (i * .55, -1.24, .02), seg=6) for i in (-1, 1)]
    brows = [slab('brow', .66, .13, .08, .06, .02, lit, h, (i * .55, -1.24, .56), (0, i * -.32, 0), seg=4) for i in (-1, 1)]
    mouth = tube('mouth', kit.curve([(-.3, -1.24, -.62), (0, -1.24, -.5), (.3, -1.24, -.62)]), .06, lit, h)
    red = P(RED, .22, coat=1)
    for i in (-1, 1):
        lathe('ear', [(.62, 0), (.66, .1), (.66, .4), (.56, .52), (.1, .55)], red, h, (i * 1.55, 0, -.05), (0, 0, i * math.pi / 2), n=40)
    tube('band', [(1.75 * math.cos(a), 0, .15 + 1.72 * math.sin(a)) for a in np.linspace(.12, math.pi - .12, 26)], .17, red, h, n=14)
    tube('boom', kit.curve([(-1.95, -.2, -.3), (-1.9, -.9, -1.0), (-1.2, -1.5, -1.28), (-.55, -1.6, -1.25)]), .075, P(INK), h)
    ball('mic', .22, P(INK, .5), h, (-.5, -1.62, -1.24), (1.3, 1, 1), seg=24)
    slab('neck', 1.1, .7, 1.1, .3, .1, P(INK), r, (0, 0, .5))
    slab('foot', 2.3, .4, 1.7, .2, .12, red, r, (0, 0, .2))
    if not film:
        h.rotation_euler = (0, .1, .28)
        return None
    s = Slop(r)
    cal = empty('cal', parent=s.soft)
    slab('sheet', 1.25, 1.15, .1, .1, .03, P('#FFFFFF', .5), cal, (0, 0, 0))
    slab('head', 1.25, .32, .14, .1, .03, P(RED), cal, (0, -.01, .45))
    text('NOW', .52, .05, P(INK), cal, (0, -.08, -.14))
    def pose(t):
        no = sm(t, .3, .36) * (1 - sm(t, .72, .8))
        h.rotation_euler = (.05 * no, 0, .12 + no * .5 * math.sin((t - .3) * TAU * 5.2))
        r.location = (1.35, 0, 0)
        s.root.location = (0, 0, 0)
        d = sm(t, .42, .66) - sm(t, .88, .98)
        s.set(-3.9, 0, .05 * math.sin(t * TAU * 3) + .72 * d, 'smug' if t < .3 else 'scared' if t < .58 else 'dead' if t < .9 else 'smug', size=.95)
        cal.location, cal.rotation_euler = (.55, -1.0, 2.35 - .5 * d), (0, .16 + .1 * math.sin(t * TAU * 6) * (1 - d), 0)
        cal.scale = (1, 1, 1)
        show(cal, d < .5)
        for i, b in enumerate(brows):
            b.location.z = .5 + .12 * (1 - no)
            b.rotation_euler = (0, (1 if i == 0 else -1) * .35 * no * 1.2, 0)
        blink = 1 - .9 * pulse(t, .14, .02)
        for e in eyes:
            e.scale = (1, 1, blink)
    return pose


def omni(r, film):
    red = P(RED, .25, coat=.6)
    slab('box', 4.2, 1.5, 2.1, .25, .12, red, r, (0, 0, .85))
    slab('rim', 4.4, .22, 2.3, .1, .06, P(INK), r, (0, 0, 1.58))
    slab('dark', 3.9, .05, 1.8, .05, .01, P('#140F20', .7), r, (0, 0, 1.69), eseg=1)
    slab('plate', 1.7, .62, .1, .14, .03, P(IVORY), r, (0, -1.08, .88))
    text('6,488', .56, .05, P(INK), r, (0, -1.16, .88))
    for x in (-1.5, 1.5):
        slab('latch', .4, .55, .16, .08, .04, steel(), r, (x, -1.08, 1.36))
    for x in (-1.7, 1.7):
        slab('foot', .7, .2, 1.8, .08, .04, P(INK), r, (x, 0, .08))
    tools = []
    def add(x, y, lean):
        o = empty('tool', (x, y, 1.6), r)
        o.rotation_euler = (0, lean, 0)
        tools.append(o)
        return o
    a = add(-1.45, .1, -.2)            # hammer
    tube('grip', [(0, 0, -1), (0, 0, 1.5)], .15, P(YELLOW), a)
    slab('head', 1.25, .5, .5, .1, .06, steel(), a, (-.05, 0, 1.6))
    a = add(-.62, .3, -.06)            # screwdriver, handle up
    lathe('handle', [(.24, 0), (.3, .2), (.3, .9), (.22, 1.1), (.05, 1.14)], P(BLUE), a, (0, 0, .6), (-math.pi / 2, 0, 0), n=24, ripple=lambda t, y: .06 * math.cos(t * 6))
    tube('shaft', [(0, 0, -.6), (0, 0, .65)], .075, steel(), a)
    a = add(.2, .2, .04)               # pencil
    tube('wood', [(0, 0, -.8), (0, 0, 1.5)], .17, P(CYAN), a, n=6)
    lathe('tip', [(.17, 0), (.05, .36), (.01, .42)], P('#FFE2B0', .6), a, (0, 0, 1.5), (-math.pi / 2, 0, 0), n=12)
    a = add(.95, .2, .1)               # spanner
    slab('bar', .34, 2.2, .16, .1, .04, steel(), a, (0, 0, .3))
    c = [(.42 * math.cos(q), 0, 1.62 + .42 * math.sin(q)) for q in np.linspace(-math.pi * 1.32, math.pi * .32, 22)]
    tube('jaw', c, .15, steel(), a)
    a = add(1.65, .05, .28)            # magnet
    c = [(-.4, 0, 1.5), (-.4, 0, .9)] + [(.4 * math.cos(q), 0, .85 + .4 * math.sin(q)) for q in np.linspace(math.pi, TAU, 14)] + [(.4, 0, .9), (.4, 0, 1.5)]
    tube('mag', c, .19, P(PINK if film is False else '#FF8A1F'), a)
    for x in (-.4, .4):
        tube('end', [(x, 0, 1.45), (x, 0, 1.75)], .2, P(IVORY), a)
    if not film:
        return None
    twins = [Slop(r, .1) for _ in range(3)]
    ham = empty('ham', parent=r)
    tube('grip', [(0, 0, -1.6), (0, 0, 1.4)], .17, P(YELLOW), ham)
    slab('head', 1.7, .85, .85, .16, .08, steel(), ham, (0, 0, 1.6))
    st = stars(r, 5)
    def pose(t):
        r.location = (1.45, 0, 0)
        for i, o in enumerate(tools):
            k = pulse((t * 2 - i * .1) % 1, .3, .09)
            o.location.z = 1.35 + .75 * k
        hits = (.3, .52)
        for i, s in enumerate(twins):
            born = sm(t, .02 + i * .05, .1 + i * .05)
            q = 0
            mood = 'smug'
            for j, h in enumerate(hits):
                if i == j and t > h:
                    q, mood = .9, 'dead'
            gone = sm(t, .9, .97)
            s.set(-5.6 + i * 1.45, 0, max(q, .9 * gone), mood if gone < .3 else 'dead', y=-.6 + .5 * (i % 2), size=.62 * born * (1 - gone * .99) * (1 - .99 * sm(t, hits[i] + .1, hits[i] + .2) if i < 2 else 1) + .001)
        # comes down once per copy, the original is left alone
        a, x = -.9, -4.4
        for j, h in enumerate(hits):
            if h - .1 < t < h + .12:
                a, x = -.9 - .75 * (hit(t, h - .07, h, .6) - sm(t, h + .04, h + .12)), -4.4 + j * 1.45
        ham.location, ham.rotation_euler = (x + 1.15, -.5, 1.75 + 0 * a), (0, a, 0)
        show(ham, .18 < t < .66)
        burst(st, t, hits[0] if t < hits[1] else hits[1], (-5.6 if t < hits[1] else -4.15, -.5, .6), 1.1, .12)
    return pose


def fashion(r, film):
    body, ink, red = P(IVORY, .24, coat=.8), P(INK), P(RED, .22, coat=1)
    slab('base', 5.0, .62, 2.0, .25, .12, body, r, (0, 0, .36))
    slab('skirt', 5.1, .16, 2.1, .06, .03, ink, r, (0, 0, .08))
    slab('column', 1.35, 2.7, 1.5, .4, .2, body, r, (1.75, 0, 1.9))
    slab('arm', 4.5, 1.15, 1.35, .45, .22, body, r, (.17, 0, 2.95))
    slab('nose', 1.15, 1.5, 1.4, .4, .2, body, r, (-1.72, 0, 2.6))
    slab('stripe', 3.3, .18, .05, .08, .02, red, r, (.35, -.69, 2.72), eseg=1)
    text('fashion', .5, .05, ink, r, (.4, -.7, 3.06))
    wheel = empty('w', (2.45, 0, 2.95), r)
    lathe('wheel', [(.62, 0), (.72, .06), (.72, .24), (.62, .3), (.2, .3)], red, wheel, rot=(0, 0, math.pi / 2), n=40, ripple=lambda t, y: .03 * math.cos(t * 12))
    slab('mark', .06, .5, .12, .03, .01, body, wheel, (.31, 0, .32), eseg=1)
    sp = empty('sp', (.95, 0, 3.55), r)
    lathe('spool', [(.4, 0), (.4, .1), (.3, .12)], P(YELLOW), sp, rot=(-math.pi / 2, 0, 0), n=28)
    tube('thread', [(0, 0, .1), (0, 0, .72)], .32, P(PINK if film is False else '#FF8A1F', .5), sp, n=24)
    lathe('top', [(.4, 0), (.4, .1), (.1, .12)], P(YELLOW), sp, (0, 0, .7), rot=(-math.pi / 2, 0, 0), n=28)
    tube('yarn', kit.curve([(.95, -.3, 4.0), (0, -.35, 4.05), (-1.2, -.45, 3.7), (-1.72, -.75, 3.2), (-1.72, -.75, 2.0)]), .03, P(PINK if film is False else '#FF8A1F', .5), r, n=6)
    needle = empty('n', (-1.72, 0, 0), r)
    tube('bar', [(0, 0, 1.9), (0, 0, 1.45)], .13, steel(), needle)
    tube('needle', [(0, 0, 1.5), (0, 0, .78)], .045, steel(), needle, n=8)
    slab('footpiece', .55, .1, .8, .05, .03, steel(), r, (-1.72, -.1, .98), eseg=2, seg=3)
    tube('footbar', [(-1.72, .12, 1.9), (-1.72, .12, 1.0)], .08, steel(), r, n=10)
    # cloth, with a finished shirt on it
    cloth = empty('cloth', parent=r)
    n = 60
    v = [(-9 + 14 * i / n, y, .72 + .035 * math.sin(i * .9 + k)) for k, y in enumerate((-1.25, -.3, .7)) for i in range(n + 1)]
    f = [(k * (n + 1) + i, k * (n + 1) + i + 1, (k + 1) * (n + 1) + i + 1, (k + 1) * (n + 1) + i) for k in range(2) for i in range(n)]
    if film is not False:
        o = kit.mesh('cloth', v, f, P(YELLOW, .7, coat=0), cloth, weighted=False)
        o.modifiers.new('t', 'SOLIDIFY').thickness = .06
    if not film:
        return None
    s = Slop(r)
    dash = [slab('stitch', .26, .02, .07, .02, .005, P(RED), r, (0, -.1, .79), eseg=1, seg=2) for _ in range(16)]
    def pose(t):
        r.location = (.6, 0, 0)
        q = abs(math.sin(t * math.pi * 9))
        needle.location.z = -.0 + .42 * q
        wheel.rotation_euler = (t * TAU * 3, 0, 0)
        sp.rotation_euler = (0, 0, t * TAU * 2)
        x = 4.3 - 0 * t
        x = -1.0 - 4.9 * t if t > .42 else 0
        # rides in from the front, is stitched flat, leaves as a patch
        if t < .4:
            k = sm(t, 0, .34)
            s.set(-1.72, .75, .08 * math.sin(t * TAU * 5) , 'smug' if t < .26 else 'scared', y=-3.2 + 2.6 * k, size=.72)
        else:
            k = sm(t, .46, .98)
            s.set(-1.72 - 5.6 * k, .76, .93 * hit(t, .4, .44, .5), 'dead', y=-.6, size=.8)
        for i, d in enumerate(dash):
            d.location.x = -1.95 - ((i * .42 + t * 6.72) % 6.72)
    return pose


def boxing(r, film):
    top = empty('top', (0, 0, 6.2), r)
    bag = empty('bag', (0, 0, -6.2), top)
    lathe('bag', [(.5, 0), (.98, .1), (1.12, .32), (1.12, 3.1), (.98, 3.32), (.5, 3.42), (.05, 3.42)], P(RED if film is False else IVORY, .3, coat=.6), bag, (0, 0, 0.35), (-math.pi / 2, 0, 0), n=56)
    for z in (.95, 3.2):
        lathe('band', [(1.13, 0), (1.15, .03), (1.15, .3), (1.13, .33)], P(INK), bag, (0, 0, z), (-math.pi / 2, 0, 0), n=56)
    for i in range(4):
        a = TAU * i / 4 + .5
        tube('strap', [(.85 * math.cos(a), .85 * math.sin(a), 3.7), (0, 0, 4.7)], .045, steel(), bag, n=8)
    for i in range(9):
        tube('chain', [(.1 * math.cos(q), 0, .17 * math.sin(q)) for q in [TAU * k / 12 for k in range(12)]], .04, steel(), bag, n=6, closed=True, loc=(0, 0, 4.8 + i * .24), rot=(0, 0, (i % 2) * math.pi / 2))
    f = {m: S.face(bag, (0, -1.1, 2.35), 1.0, mood=m) for m in ('smug', 'scared', 'dead')}
    for m in f:
        show(f[m], film is not False and m == 'smug')
    G = glove(RED if film is not False else INK, r)
    if film is False:
        top.location, G.location = (-.6, 0, 6.2), (1.75, -.9, 1.35)
        G.rotation_euler = (0, .35, .1)
        G.scale = (1.35,) * 3
        show(f['smug'], True)
        return None
    G2 = glove(RED, r)
    st = stars(r, 6)
    def pose(t):
        G.scale = G2.scale = (1.15,) * 3
        a = 2.0 + 2.9 * (1 - hit(t, .14, .2, 1) + sm(t, .26, .36))
        b = 2.0 + 2.9 * (1 - hit(t, .5, .57, 1) + sm(t, .64, .78))
        G.location, G.rotation_euler = (a, -.35, 2.35), (0, .05, 0)
        G2.location, G2.rotation_euler = (b, -.35, 1.7), (0, -.35, 0)
        top.rotation_euler = (0, .16 * ring(t, .19, 2.3, 5) + .42 * ring(t, .56, 2.1, 4.4), 0)
        top.location = (-.5, 0, 6.2)
        bag.scale = (1 - .13 * (pulse(t, .2, .025) + 1.4 * pulse(t, .57, .03)), 1, 1)
        mood = 'smug' if t < .19 else 'scared' if t < .56 else 'dead' if t < .92 else 'smug'
        for m in f:
            show(f[m], m == mood)
        burst(st, t, .19 if t < .5 else .56, (.6, -.8, 2.3 if t < .5 else 1.8), 1.6, .17)
    return pose


def store(r, film):
    ink, red, iv = P(INK), P(RED, .25, coat=.6), P(IVORY, .35)
    b = empty('b', parent=r)
    slab('step', 4.3, .25, 2.5, .1, .06, ink, b, (0, 0, .12))
    slab('house', 3.8, 3.1, 2.0, .22, .1, iv, b, (0, 0, 1.75))
    slab('door', 1.05, 1.75, .12, .12, .04, P(BLUE), b, (-1.05, -1.0, 1.12))
    slab('pane', .72, .8, .1, .08, .03, P('#BFF0FF', .1, coat=1), b, (-1.05, -1.06, 1.42))
    ball('knob', .07, P(YELLOW), b, (-.68, -1.12, .95), seg=14)
    slab('window', 1.75, 1.3, .12, .12, .04, ink, b, (.75, -1.0, 1.32))
    # the pulse in the window
    w = [(-.75, 0), (-.4, 0), (-.25, .16), (-.12, -.3), (.05, .48), (.2, -.36), (.32, 0), (.75, 0)]
    line = tube('line', [(.75 + x, -1.1, 1.32 + z) for x, z in w], .055, plastic('beat', '#52FF8F', .4, emit=2.0), b, n=8)
    for i in range(6):
        x = -1.8 + i * .72
        p = [(-1.05, 2.62), (-1.3, 2.58), (-1.75, 2.22), (-1.82, 2.02), (-1.7, 2.02), (-1.25, 2.4), (-1.0, 2.45)]
        v, f = kit.stack([[(x - .36, y, z) for y, z in p], [(x + .36, y, z) for y, z in p]])
        kit.mesh('awning', v, [tuple(reversed(q)) for q in f], red if i % 2 == 0 else iv, b, smooth=False)
        ball('scallop', .36, red if i % 2 == 0 else iv, b, (x, -1.76, 2.06), (1, .17, .62), seg=20)
    slab('roof', 4.1, .3, 2.2, .12, .07, ink, b, (0, 0, 3.4))
    heart = empty('heart', (0, -.2, 4.15), b)
    a = [(16 * math.sin(q) ** 3 / 17, (13 * math.cos(q) - 5 * math.cos(2 * q) - 2 * math.cos(3 * q) - math.cos(4 * q)) / 17) for q in [TAU * i / 48 for i in range(48)]][::-1]
    rg = [[(x * k * .72, y, z * k * .72) for x, z in a] for k, y in ((.72, -.3), (.9, -.24), (1, -.08), (1, .08), (.9, .24), (.72, .3))]
    v, f = kit.stack(rg)
    kit.mesh('heart', v, [tuple(reversed(q)) for q in f], P(RED if film is False else '#FF3B6B', .15, coat=1), heart, weighted=False)
    if not film:
        return None
    s = Slop(r)
    lock = empty('lock', parent=r)
    slab('body', 1.7, 1.45, .9, .3, .14, P(YELLOW, .2, coat=1), lock, (0, 0, .72))
    tube('bow', [(-.48, 0, 1.3), (-.48, 0, 1.8)] + [(.48 * math.cos(q), 0, 1.8 + .48 * math.sin(q)) for q in np.linspace(math.pi, 0, 14)] + [(.48, 0, 1.8), (.48, 0, 1.3)], .15, steel(), lock)
    ball('hole', .17, ink, lock, (0, -.45, .82), (1, .3, 1), seg=18)
    slab('hole2', .14, .42, .08, .04, .02, ink, lock, (0, -.46, .6), eseg=1, seg=3)
    st = stars(r, 5, RED)
    def pose(t):
        r.location = (1.5, 0, 0)
        beat = lambda c: pulse((t * 3) % 1, .2, .06) + .6 * pulse((t * 3) % 1, .4, .06)
        heart.scale = (1 + .2 * beat(0),) * 3
        b.scale = (1 + .025 * beat(0), 1, 1 - .025 * beat(0))
        line.scale = (1, 1, 1)
        x = -6.5 + 3.4 * sm(t, .02, .34)
        hop = abs(math.sin(sm(t, .02, .34) * math.pi * 3)) * .5
        q = .9 * hit(t, .47, .5, .4) if t > .47 else 0
        out = sm(t, .86, .98)
        s.set(x, hop * (t < .34), .1 * math.sin(t * TAU * 3) * (t < .4) + q, 'smug' if t < .38 else 'scared' if t < .48 else 'dead', y=-.7, size=.85 * (1 - .99 * out))
        z = 7 - 6.85 * sm(t, .4, .49) ** 2 + 7 * sm(t, .82, .96)
        lock.location = (-3.1, -.7, max(z, .15) + .25 * max(0, ring(t, .49, 4, 14)))
        lock.rotation_euler = (0, .12 * ring(t, .49, 4, 8), 0)
        burst(st, t, .49, (-3.1, -.9, .7), 1.8, .16)
    return pose


def discount(r, film):
    ink, red = P(INK), P(RED, .22, coat=1)
    iv = P(IVORY, .25, coat=.7)
    slab('post', .6, 1.7, .6, .1, .05, P('#FF8A1F', .5), r, (0, .3, .85))
    slab('plate', 2.0, .16, 2.9, .06, .04, ink, r, (0, .1, 1.72))
    # a barrel with a flat bottom, its door towards the viewer
    pr = [(1.05 * math.cos(a), 1.05 * math.sin(a)) for a in np.linspace(0, math.pi, 22)] + [(-1.05, -.85), (1.05, -.85)]
    def barrel(k, y):
        return [(x * k, y, z * k) for x, z in pr]
    box = empty('box', (0, 0, 2.72), r)
    v, f = kit.stack([barrel(.92, -1.45), barrel(.97, -1.42), barrel(1, -1.35), barrel(1, 1.35), barrel(.97, 1.43), barrel(.9, 1.45)], (False, True))
    kit.mesh('barrel', v, [tuple(reversed(q)) for q in f], iv, box)
    v, f = kit.stack([barrel(.92, -1.45), barrel(.9, -1.3), barrel(.9, 1.0)], (False, True))
    kit.mesh('inside', v, f, P('#2A2440', .8), box)
    door = empty('door', (0, -1.5, -.85), box)
    v, f = kit.stack([[(x * k * .98, y, z * k * .98 + .85) for x, z in pr] for k, y in ((.93, -.09), (1, -.04), (1, .04), (.95, .06))])
    kit.mesh('door', v, [tuple(reversed(q)) for q in f], red, door)
    slab('pull', .5, .16, .2, .07, .04, ink, door, (0, -.15, 1.55))
    flag = empty('flag', (1.1, -.5, .1), box)
    slab('stick', .14, 1.5, .1, .05, .03, red, flag, (0, 0, .7), (0, 0, math.pi / 2))
    slab('flag', .62, .5, .1, .06, .03, red, flag, (.0, -.3, 1.25), (0, 0, math.pi / 2))
    tag = empty('tag', parent=r)
    t_ = slab('tag', 2.0, 1.25, .16, .3, .05, P(YELLOW, .25, coat=.6), tag)
    lathe('eye', [(.17, 0), (.17, .04), (.1, .05), (.1, 0)], ink, tag, (.78, -.07, .38), n=20)
    text('$15', .92, .06, ink, tag, (-.08, -.1, -.06))
    if film is False:
        door.rotation_euler = (math.radians(100), 0, 0)
        tag.location, tag.rotation_euler = (-.05, -2.0, 2.75), (-.25, -.14, .1)
        flag.rotation_euler = (0, 0, 0)
        r.rotation_euler = (0, 0, .5)
        return None
    s = Slop(r)
    st = stars(r, 5)
    def pose(t):
        r.location, r.rotation_euler = (.9, 0, -.2), (0, 0, -.62)
        inv = r.matrix_world
        k = sm(t, .06, .3)
        tag.location = (.0, -5.2 + 4.9 * k, 2.75 + 1.2 * math.sin(k * math.pi))
        tag.rotation_euler = (0, (1 - k) * -2.2, 0)
        tag.scale = (.92,) * 3
        show(tag, t < .33)
        shut = hit(t, .33, .4, 1.2) - sm(t, .9, .99)
        door.rotation_euler = (math.radians(104) * (1 - shut), 0, 0)
        flag.rotation_euler = (math.radians(95) * (1 - hit(t, .42, .5, 2) + sm(t, .92, 1)), 0, 0)
        box.scale = (1 + .06 * pulse(t, .36, .03), 1, 1 - .05 * pulse(t, .36, .03) + .05 * pulse(t, .66, .03))
        j = (t - .5) / .16
        if t < .5:
            s.set(0, 0, .06 * math.sin(t * TAU * 4) + .3 * pulse(t, .47, .04), 'smug', y=-5.2, size=.8, lean=.62)
        elif t < .66:
            s.set(0, 2.0 * j + 1.6 * math.sin(j * math.pi) * .6, -.35, 'smug', y=-5.2 + 3.2 * j, size=.8, lean=.62)
        elif t < .74:
            s.set(0, 2.0, .35, 'dead', y=-2.1, size=.8, lean=.62)
        else:
            q = (t - .74) / .2
            s.set(0, max(2.0 - 5.5 * q * q, -4), -.2, 'dead', y=-2.3 - 2 * q, size=.8, lean=.62)
        burst(st, t, .66, (0, -2.4, 3), 1.7, .16)
    return pose


def hate(r, film):
    ink, red, iv = P('#0F0C1C'), P(RED, .22, coat=1), P(IVORY, .28, coat=.6)
    m = empty('m', (0, 0, 2.4), r)          # its mouth looks to the left
    lathe('horn', [(1.62, 0), (1.72, -.06), (1.72, .1), (1.55, .16), (1.0, -1.0), (.72, -1.9), (.62, -2.5)][::-1], iv, m, (-1.3, 0, 0), (0, 0, -math.pi / 2), n=56)
    lathe('inside', [(1.56, .1), (.95, -1.0), (.5, -1.9), (.05, -1.9)], P('#2A2440', .8), m, (-1.3, 0, 0), (0, 0, -math.pi / 2), n=56)
    lathe('rim', [(1.7, -.12), (1.82, -.08), (1.82, .12), (1.7, .16), (1.56, .12)], red, m, (-1.32, 0, 0), (0, 0, -math.pi / 2), n=56)
    lathe('back', [(.66, 0), (.78, .05), (.78, .95), (.62, 1.1), (.1, 1.12)], red, m, (1.1, 0, 0), (0, 0, math.pi / 2), n=48)
    tube('grip', kit.curve([(.95, 0, -.5), (.95, 0, -1.0), (1.1, 0, -1.85)]), .27, ink, m, n=16)
    tube('trigger', [(.62, 0, -.72), (.5, 0, -1.15)], .09, red, m, n=10)
    tube('strap', kit.curve([(1.9, 0, -.6), (2.5, 0, -1.2), (2.0, .1, -2.0), (1.35, 0, -1.75)]), .06, ink, m, n=8)
    cork = empty('cork', (-1.75, 0, 0), m)
    lathe('cork', [(1.1, 0), (1.2, .06), (1.36, .7), (1.27, .82), (.1, .85)], P('#D9A066', .8, coat=0), cork, rot=(0, 0, -math.pi / 2), n=48)
    text('shh', .95, .1, ink, cork, (-.88, 0, .05), (0, 0, -math.pi / 2))
    if film is False:
        m.rotation_euler = (0, .12, .5)
        cork.location.x = -1.35
        return None
    # spiky words that want out
    words = []
    for i in range(4):
        w = empty('w', parent=m)
        pts = [((.42 if k % 2 else .7) * math.cos(TAU * k / 18), (.42 if k % 2 else .7) * math.sin(TAU * k / 18)) for k in range(18)][::-1]
        v, f = kit.stack([[(x * .9, -.12, z * .9) for x, z in pts], [(x, .0, z) for x, z in pts], [(x * .9, .12, z * .9) for x, z in pts]])
        kit.mesh('spike', v, f, P(PINK, .2, coat=.8), w, smooth=False)
        text('#!?', .5, .06, P(INK), w, (0, -.16, 0))
        words.append(w)
    s = Slop(r)
    def pose(t):
        r.location = (.9, 0, -.2)
        on = 1 - sm(t, .36, .42)
        quiet = sm(t, .72, .78)
        again = sm(t, .9, .98)
        shake = on * .05 + (1 - on) * .09 * (1 - quiet)
        m.rotation_euler = (0, .1 + shake * math.sin(t * TAU * 12), .3)
        push = hit(t, .36, .44, 1.2)
        cork.location.x = -6.5 + 5.15 * push - 5.5 * again
        m.scale = (1, 1 + .1 * (1 - on) * (1 - quiet) * (1 + .4 * math.sin(t * TAU * 9)), 1 + .1 * (1 - on) * (1 - quiet) * (1 + .4 * math.sin(t * TAU * 9)))
        for i, w in enumerate(words):
            k = (t * 3.2 + i * .25) % 1
            ok = t < .36 and t * 3.2 + i * .25 > .25 * i + .0 + (0 if i < 2 else .25)
            show(w, ok)
            w.location = (-1.2 - 4.6 * k, -.3, .1 + (1.4 if i % 2 else -1.0) * k)
            w.scale = (.35 + .95 * k,) * 3
            w.rotation_euler = (0, .4 * math.sin(k * 5 + i), -.3)
        sad = sm(t, .46, .6) - again
        s.set(3.6, 0, .07 * math.sin(t * TAU * 4) + .6 * sad, 'smug' if t < .36 else 'scared' if t < .56 else 'dead' if t < .92 else 'smug', y=-.4, size=.85)
    return pose


def car(r, film):
    c = empty('car', parent=r)               # drives to the left
    paint, ink, glass = P(CYAN, .15, coat=1), P(INK), plastic('glass', '#0C0A18', .08, coat=1)
    slab('low', 5.0, .75, 2.2, .3, .16, paint, c, (0, 0, .82))
    slab('hood', 4.6, .5, 2.0, .24, .18, paint, c, (-.05, 0, 1.18))
    v = [(-.95, -.95, 1.35), (1.75, -.95, 1.35), (1.2, -.78, 2.15), (-.15, -.78, 2.15)]
    pr = [(-1.05, 1.3), (1.9, 1.3), (1.3, 2.1), (.95, 2.22), (.1, 2.22), (-.2, 2.12)][::-1]
    rg = [[(x * k + .2 * (1 - k), y, 1.3 + (z - 1.3) * k) for x, z in pr] for k, y in ((.9, -.92), (1, -.8), (1, .8), (.9, .92))]
    vv, ff = kit.stack(rg)
    kit.mesh('cabin', vv, ff, glass, c)
    slab('roof', 1.35, .14, 1.5, .06, .04, paint, c, (.52, 0, 2.24))
    slab('stripe', 4.4, .03, .5, .02, .005, P(IVORY), c, (-.05, 0, 1.445), eseg=1, seg=2)
    slab('stripe2', 1.3, .03, .5, .02, .005, P(IVORY), c, (.52, 0, 2.325), eseg=1, seg=2)
    for y in (-.75, .75):
        ball('lamp', .22, plastic('lampc', '#FFF6D0', .3, emit=1.6), c, (-2.45, y, .98), (.5, 1, .8), seg=18)
        slab('tail', .1, .2, .5, .04, .02, plastic('tailc', '#FF2A2A', .3, emit=1.2), c, (2.5, y, 1.0), eseg=1, seg=3)
        slab('fin', .12, .7, .12, .04, .02, ink, c, (2.15, y, 1.72), eseg=1, seg=3)
    slab('wing', .62, .12, 2.3, .05, .03, P(RED), c, (2.2, 0, 2.08))
    slab('bumper', .3, .3, 2.25, .1, .05, ink, c, (-2.45, 0, .58))
    wh = []
    for x in (-1.5, 1.5):
        for y in (-1.02, 1.02):
            w = empty('w', (x, y, .56), c)
            k = 1 if y < 0 else -1
            lathe('tyre', [(.42, -.24), (.56, -.2), (.6, -.1), (.6, .12), (.55, .22), (.43, .24), (.4, .06)], P('#14121C', .7, coat=0), w, rot=(0, 0, 0 if k > 0 else math.pi), n=36)
            lathe('rim', [(.4, .05), (.4, .23), (.34, .24), (.29, .13), (.05, .16)], P(YELLOW, .2, coat=1), w, rot=(0, 0, 0 if k > 0 else math.pi), n=30)
            for q in range(5):
                slab('spoke', .1, .3, .06, .03, .02, P(INK), w, (.17 * math.sin(TAU * q / 5), -.16 * k, .2 * math.cos(TAU * q / 5)), (0, TAU * q / 5, 0), eseg=1, seg=2)
            wh.append(w)
    text('10', .85, .04, P(INK), c, (.55, -1.12, 1.02), font='gasoek.ttf')
    if film is False:
        c.rotation_euler = (0, 0, .42)
        return None
    s = Slop(r)
    puffs = [ball('puff', .4, P('#FFFFFF', .9, coat=0), r, seg=18) for _ in range(10)]
    def pose(t):
        # two rounds about Slop, then straight over it
        c.scale = (.8,) * 3
        if t < .62:
            a = -TAU * (t / .62) * 1.0 + math.pi * .5
            x, y = 3.4 * math.cos(a), .6 + 2.3 * math.sin(a)
            head = a - math.pi / 2 + math.pi + .55
            show(c, True)
        else:
            k = (t - .62) / .3
            x, y, head = 9 - 18 * k, -.35, 0
        c.location, c.rotation_euler = (x, y, .16 * abs(pulse(t, .77, .02))), (0, 0, head)
        for w in wh:
            w.rotation_euler = (0, -t * TAU * 8, 0)
        flat = hit(t, .755, .775, .3) if t > .755 else 0
        up = sm(t, .9, .98)
        s.set(0, 0, .05 * math.sin(t * TAU * 4) + .92 * flat * (1 - up), 'smug' if t < .16 else 'scared' if t < .76 else 'dead' if t < .93 else 'smug', y=.2, size=.9, lean=0)
        for i, p in enumerate(puffs):
            q = t - .012 - i * .016
            k = i / 10
            ok = 0 < q < .62 and t < .66
            show(p, ok)
            if ok:
                a = -TAU * (q / .62) + math.pi * .5 + .42
                g = .25 * math.sin(i * 2.4)
                p.location = ((3.7 + g) * math.cos(a), .6 + (2.6 + g) * math.sin(a), .25 + k * .7 + .2 * (i % 2))
                p.scale = ((.55 + k * .9) * (1 if i % 2 else .72),) * 3
    return pose


BUILD = {'ufc-graphrag': ufc, 'news-summarization': news, 'rin': rin, 'omni-agent': omni, 'fashion-ops': fashion, 'boxing-coach': boxing,
         'store-pulse': store, 'discount-alert': discount, 'hate-speech-detection': hate, 'aspal-liar': car}
# the toy alone: where the camera looks, and how much it must see
CROP = {'ufc-graphrag': (0, 0, 2.2, 6.4), 'news-summarization': (.75, 0, 2.3, 6.4), 'rin': (0, 0, 2.05, 5.6), 'omni-agent': (0, 0, 1.75, 5.2), 'fashion-ops': (0, 0, 2.3, 5.9),
        'boxing-coach': (.5, 0, 2.9, 7.0), 'store-pulse': (0, 0, 2.45, 5.8), 'discount-alert': (0, -.5, 2.2, 5.9), 'hate-speech-detection': (.1, 0, 2.2, 5.9), 'aspal-liar': (0, 0, 1.25, 5.8)}
LOOK = {'ufc-graphrag': (.15, 5.6), 'news-summarization': (.0, 5.0), 'rin': (-.6, 5.6), 'omni-agent': (-.9, 5.4), 'fashion-ops': (-.2, 5.4), 'boxing-coach': (.2, 5.4),
        'store-pulse': (-.2, 5.6), 'discount-alert': (-.6, 5.6), 'hate-speech-detection': (-.3, 5.4), 'aspal-liar': (0, 5.2)}


AIM = {'discount-alert': (1.35, 64), 'hate-speech-detection': (2.1, 68), 'aspal-liar': (1.3, 84), 'store-pulse': (2.2, 72)}


def lights(k=1.0):
    kit.world('#FFF8F0', .7 * k)
    kit.area((-7, -10, 12), (0, 0, 1), 5, 1500 * k, '#FFF3E2')
    kit.area((9, -7, 5), (0, 0, 1.5), 4, 420 * k, '#FFE9D2')
    kit.area((3, 8, 9), (0, 0, 2), 5, 800 * k, '#EAF2FF')


def main():
    a = kit.args()
    name = a.get('toy') or a['film']
    film = 'film' in a
    s = kit.reset(int(a.get('spp', 48 if film else 128)))
    r = empty('root')
    pose = BUILD[name](r, True if film else False)
    lights()
    if not film:
        x, y, z, w = CROP[name]
        d = w * 4.6
        kit.camera((x - d * .1, y - d, z + d * .24), (x, y, z), 36 * 4.6 * .98)
        n = int(a.get('size', 900))
        kit.shoot(os.path.join(a['out'], name + '.png'), n, n)
        return
    # a floor that bends up into a wall, all in the room's colour
    m = P(ROOM[name], .75, coat=0)
    pr = [(-14, 0), (3, 0)] + [(3 + 3 * math.sin(q), 3 - 3 * math.cos(q)) for q in np.linspace(.1, math.pi / 2, 10)] + [(6, 22)]
    v, f = [(x, y, z) for x in (-30, 30) for y, z in pr], [(i, i + len(pr), i + len(pr) + 1, i + 1) for i in range(len(pr) - 1)]
    kit.mesh('room', v, f, m, weighted=False)
    lx, lz = LOOK[name]
    az, lens = AIM.get(name, (2.25, 74))
    kit.camera((lx - 1.0, -21, lz + .6), (lx, 0, az), lens)
    s.render.film_transparent = False
    only = [int(i) for i in a['only'].split(',')] if 'only' in a else range(FRAMES)
    for i in only:
        pose(i / FRAMES)
        kit.shoot(os.path.join(a['out'], name, f'{i:02d}.png'), 384, 216)


main()
