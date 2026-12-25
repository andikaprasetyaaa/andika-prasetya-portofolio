"""Slop on its own, for the icon in the browser tab.   icon.py -- out=icon.png"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
import slop

A = kit.args()
kit.reset(160)
r = kit.empty('r')
b = [(0, 0, .8, 1.0), (0, 0, 1.75, .72), (-.75, -.05, .35, .6), (.8, 0, .33, .6), (0, -.3, .3, .7), (-.55, -.2, -.35, .27), (.35, -.25, -.55, .3), (1.0, -.1, -.2, .22)]
slop.surface('slop', b, .4, .06, slop.goo(), r, smooth=3)
slop.face(r, (0, -.92, 1.5), 1.12, look=(.35, -.2), mood='calm', gap=.52)
kit.world('#FFF8F0', .7)
kit.area((-6, -9, 10), (0, 0, 1), 4, 1100, '#FFF4E6')
kit.area((8, -8, 3), (0, 0, 1), 3, 300, '#FFE9D2')
kit.area((2, 6, 8), (0, 0, 1), 5, 500, '#EAF2FF')
kit.camera((0, -16, 1.5), (0, 0, .85), 125)
kit.shoot(A['out'], 512, 512)
