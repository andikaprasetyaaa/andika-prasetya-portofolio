"""Cuts the empty margin off the still picture of the machine:   trim.py -- in=shot.png out=cut.png"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit

A = kit.args()
i = bpy.data.images.load(A['in'])
w, h = i.size
a = np.empty(w * h * 4, np.float32)
i.pixels.foreach_get(a)
a = a.reshape(h, w, 4)
ys, xs = np.where(a[..., 3] > .02)
a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
o = bpy.data.images.new('o', a.shape[1], a.shape[0], alpha=True)
o.pixels.foreach_set(a.ravel())
o.filepath_raw, o.file_format = A['out'], 'PNG'
o.save()
print('CUT', a.shape)
