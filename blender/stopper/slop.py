"""Slop: the pink goo that every project has to stop. One shape, worked out as a soft sum of balls and cut into a surface."""
import bpy
import numpy as np

import kit


def field(p, balls, k):
    """Distance to a soft union of (x, y, z, radius) balls and (a, b, ra, rb) drips"""
    d = np.full(p.shape[:-1], 9.0)
    for b in balls:
        if len(b) == 4:
            q = np.linalg.norm(p - np.array(b[:3]), axis=-1) - b[3]
        else:
            a, e, ra, rb = np.array(b[:3]), np.array(b[3:6]), b[6], b[7]
            ab = e - a
            t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
            q = np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
        h = np.clip(.5 + .5 * (d - q) / k, 0, 1)
        d = d * (1 - h) + q * h - k * h * (1 - h)
    return d


def surface(name, balls, k=.35, cell=.09, mat=None, parent=None, box=None, cut=None, smooth=2, keep=None):
    """box: a rounded box (center, half size, radius) the goo lies on and must not run into"""
    P = np.array([[*b[:3], b[3]] if len(b) == 4 else [*b[:3], b[6]] for b in balls] + [[*b[3:6], b[7]] for b in balls if len(b) != 4])
    lo, hi = (P[:, :3] - P[:, 3:] - k).min(0) - cell * 2, (P[:, :3] + P[:, 3:] + k).max(0) + cell * 2
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * cell for i in range(3)]
    p = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    d = field(p, balls, k)
    if cut is not None:
        d = np.maximum(d, cut(p))
    v, f = nets(d, lo, cell)
    o = kit.mesh(name, v, f, mat, parent, weighted=False)
    if smooth:
        m = o.modifiers.new('s', 'SMOOTH')
        m.factor, m.iterations = .5, smooth
    return o


def nets(d, lo, cell):
    """Surface nets: one point per crossed cell, one quad per crossed edge"""
    s = d < 0
    c = np.zeros(np.array(d.shape) - 1, int)
    for i in (0, 1):
        for j in (0, 1):
            for l in (0, 1):
                c += s[i:i + c.shape[0], j:j + c.shape[1], l:l + c.shape[2]]
    cells = np.argwhere((c > 0) & (c < 8))
    idx = -np.ones(c.shape, int)
    idx[tuple(cells.T)] = np.arange(len(cells))
    pos, cnt = np.zeros((len(cells), 3)), np.zeros(len(cells))
    corner = [(i, j, l) for i in (0, 1) for j in (0, 1) for l in (0, 1)]
    for a in corner:
        for x in range(3):
            if a[x]:
                continue
            b = list(a)
            b[x] = 1
            da, db = d[tuple((cells + a).T)], d[tuple((cells + b).T)]
            hit = (da < 0) != (db < 0)
            t = np.where(hit, da / np.where(hit, da - db, 1), 0)
            q = cells + np.array(a, float)
            q[:, x] += t
            pos += np.where(hit[:, None], q, 0)
            cnt += hit
    v = lo + pos / cnt[:, None] * cell
    faces = []
    for x in range(3):
        u, w = (x + 1) % 3, (x + 2) % 3
        sl = [slice(1, -1)] * 3
        sl[x] = slice(0, -1)
        nx = [slice(1, -1)] * 3
        nx[x] = slice(1, None)
        a, b = s[tuple(sl)], s[tuple(nx)]
        for inside in (True, False):
            e = np.argwhere((a == inside) & (b != inside))
            off = np.ones(3, int)
            off[x] = 0
            e = e + off
            q = []
            for du, dw in ((0, 0), (-1, 0), (-1, -1), (0, -1)):
                g = e.copy()
                g[:, u] += du
                g[:, w] += dw
                q.append(idx[tuple(g.T)])
            q = np.stack(q, 1)
            faces.append(q if inside else q[:, ::-1])
    return v, np.concatenate(faces)


def goo():
    return kit.plastic('goo', kit.PINK, rough=.16, coat=.6, sss=.35)


def face(parent, at=(0, 0, 0), s=1.0, look=(0, 0), mood='calm', gap=.5):
    """Two shiny eyes and a mouth. mood: calm, scared, dead, smug"""
    w, k = kit.plastic('white', '#FFFFFF', rough=.12, coat=1), kit.plastic('black', '#120A14', rough=.1, coat=1)
    h = kit.empty('face', at, parent)
    h.scale = (s,) * 3
    for i in (-1, 1):
        if mood == 'dead':
            for a in (1, -1):
                kit.tube('x', [(-.17, 0, -.17 * a), (.17, 0, .17 * a)], .05, k, h, loc=(i * gap, -.1, 0))
            continue
        r = .34 if mood != 'scared' else .4
        kit.ball('e', r, w, h, (i * gap, 0, 0), (1, .55, 1.12), seg=28)
        kit.ball('p', r * (.56 if mood != 'scared' else .34), k, h, (i * gap + look[0] * .11, -r * .42, look[1] * .11), (1, .5, 1.1), seg=20)
        if mood == 'smug':
            kit.ball('lid', r * 1.06, goo(), h, (i * gap, -.0, .17), (1, .62, .6), seg=24)
    if mood == 'scared':
        kit.ball('m', .13, k, h, (0, -.08, -.42), (1, .5, 1.3), seg=20)
    elif mood == 'dead':
        kit.tube('m', kit.curve([(-.2, -.06, -.4), (-.07, -.08, -.34), (.07, -.08, -.42), (.2, -.06, -.36)]), .045, k, h)
    else:
        kit.tube('m', kit.curve([(-.17, -.05, -.32), (0, -.09, -.42), (.17, -.05, -.32)]), .045, k, h)
    return h
