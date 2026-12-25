"""Pictures for the site: small files in AVIF, with WebP next to them for older browsers.

    pack.py -- cache=folder out=folder
"""
import gzip
import json
import os
import struct
import sys

import numpy as np
import OpenImageIO as oiio

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

A = kit.args()
C, OUT = A['cache'], A['out']
ONLY = A.get('only', '').split(',') if 'only' in A else None


def load(p):
    b = oiio.ImageBuf(p)
    return b.get_pixels(oiio.FLOAT)


def resize(a, w, h):
    src = oiio.ImageBuf(oiio.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oiio.FLOAT))
    # colours must not bleed out of the see-through parts
    if a.shape[2] == 4:
        a = a.copy()
        a[..., :3] *= a[..., 3:]
    src.set_pixels(src.roi, np.ascontiguousarray(a, np.float32))
    d = oiio.ImageBufAlgo.resize(src, filtername='lanczos3', roi=oiio.ROI(0, w, 0, h, 0, 1, 0, a.shape[2])).get_pixels(oiio.FLOAT)
    if a.shape[2] == 4:
        d[..., :3] /= np.maximum(d[..., 3:], 1e-4)
        d[..., :3][d[..., 3] < .004] = 0
    return np.clip(d, 0, 1)


def save(name, a, avif=58, webp=80):
    for ext, q in (('avif', avif), ('webp', webp)):
        if q is None:
            continue
        p = os.path.join(OUT, f'{name}.{ext}')
        spec = oiio.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oiio.UINT8)
        if a.shape[2] == 4:
            spec.alpha_channel = 3
            spec['oiio:UnassociatedAlpha'] = 1
        spec['oiio:ColorSpace'] = 'srgb_rec709_scene'
        spec['Compression'] = f'{ext}:{q}'
        o = oiio.ImageOutput.create(p)
        if not o or not o.open(p, spec):
            raise SystemExit(f'{p}: {oiio.geterror()}')
        o.write_image((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
        o.close()
        print(f'{name}.{ext} {os.path.getsize(p) // 1024} KB')


def want(k):
    return ONLY is None or k in ONLY




def squeeze(path):
    """The points and triangles again at half the size: every byte as the step from the one before it, sorted by kind, then gzip.
    `unpack` in src/stopper/gl.ts puts them back; machine.bin itself is for browsers that cannot open gzip."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[4:8])[0]
    info = json.loads(raw[8:8 + n])
    points = sum(v[1] for v in info.values())
    q = np.frombuffer(raw, np.uint8, points * 20, 8 + n).reshape(-1, 20).copy()
    at, uv = q[:, :8].copy().view('<i2'), q[:, 12:16].copy().view('<u2')
    # finer than any screen can show
    q[:, :8] = (np.round(at / 2) * 2).astype('<i2').view(np.uint8)
    q[:, 12:16] = (np.minimum(np.round(uv / 4), 16383) * 4).astype('<u2').view(np.uint8)
    out = [np.diff(q[a:a + c], axis=0, prepend=np.zeros((1, 20), np.uint8)).astype(np.uint8).T.tobytes() for a, c, _, _ in info.values()]
    t = np.frombuffer(raw, '<u2', -1, 8 + n + points * 20)
    d = np.diff(t, prepend=np.zeros(1, '<u2')).astype('<i2')
    z = ((d.astype(np.int32) << 1) ^ (d.astype(np.int32) >> 31)).astype('<u2')
    out += [(z & 255).astype(np.uint8).tobytes(), (z >> 8).astype(np.uint8).tobytes()]
    b = gzip.compress(raw[:8 + n] + b''.join(out), 9, mtime=0)
    open(os.path.join(OUT, 'machine.bin'), 'wb').write(raw)
    open(os.path.join(OUT, 'machine.pack'), 'wb').write(b)
    print('machine', len(raw) // 1024, 'KB, packed', len(b) // 1024, 'KB')


os.makedirs(OUT, exist_ok=True)
names = sorted(os.listdir(os.path.join(C, 'film')))
if want('film'):
    for n in names:
        f = [load(os.path.join(C, 'film', n, f'{i:02d}.png'))[..., :3] for i in range(36)]
        save(f'film-{n}', np.concatenate([np.concatenate(f[r * 6:r * 6 + 6], 1) for r in range(6)], 0), 50, 74)
if want('toy'):
    order = [w for w in open(os.path.join(C, 'order.txt')).read().split()]
    toys = [load(os.path.join(C, 'toy', n + '.png')) for n in order]
    for n, t in zip(order, toys):
        save(f'toy-{n}', resize(t, 640, 640), 55, 80)
    save('icons', np.concatenate([resize(t, 96, 96) for t in toys], 1), 60, 82)
    # for the loading screen: every pixel becomes one lamp
    save('lamps', np.concatenate([resize(t, 30, 30) for t in toys], 1), None, 96)
if want('goo'):
    g = load(os.path.join(C, 'goo.png'))
    for w in (1400, 700):
        save(f'goo-{w}', resize(g, w, round(g.shape[0] * w / g.shape[1])), 56, 80)
if want('machine'):
    save('paint', load(os.path.join(C, 'machine.png'))[..., :3], 62, 84)
    save('shine', load(os.path.join(C, 'shine.png'))[..., :3], None, 92)
    save('decals', load(os.path.join(C, 'decals.png')), 64, 86)
    squeeze(os.path.join(C, 'machine.bin'))
if want('labels'):
    save('labels', load(os.path.join(C, 'labels.png'))[..., :3], 60, 82)
if want('share'):
    c = load(os.path.join(C, 'cut.png'))
    save('still', resize(c, round(c.shape[1] * 1000 / c.shape[0]), 1000), None, 82)
    g, p = load(os.path.join(C, 'og.png'))[..., :3], os.path.join(OUT, '../../../static/og.jpg')
    spec = oiio.ImageSpec(g.shape[1], g.shape[0], 3, oiio.UINT8)
    spec['Compression'] = 'jpeg:86'
    o = oiio.ImageOutput.create(p)
    if not o or not o.open(p, spec):
        raise SystemExit(f'{p}: {oiio.geterror()}')
    o.write_image((np.clip(g, 0, 1) * 255 + .5).astype(np.uint8))
    o.close()
    print('og.jpg', os.path.getsize(p) // 1024, 'KB')
