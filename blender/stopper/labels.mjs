// The stickers on the ten cartridges, in one picture (5 x 2):  node labels.mjs out.png folder-with-toys
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { photo } from './decals.mjs';
import { WORKS } from '../../src/stopper/content.ts';

export const W = 400, H = 304;
const [out, toys] = process.argv.slice(2);
photo(WORKS.map((w, i) => `<div style="position:absolute;left:${(i % 5) * W}px;top:${Math.floor(i / 5) * H}px;width:${W}px;height:${H}px;background:${w.room.wall};color:${w.room.ink};overflow:hidden">
<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,#ffffff55 0 38%,transparent 38.6%);transform:translate(78px,18px) scale(1.25)"></div>
<img src="${pathToFileURL(resolve(join(toys, w.slug + '.png')))}" style="position:absolute;right:-14px;bottom:-26px;width:282px">
<div style="position:absolute;left:16px;top:8px;font:${w.name.length > 12 ? 46 : 60}px/0.86 G;letter-spacing:-.5px">${w.lines.join('<br>')}</div>
<div style="position:absolute;left:16px;bottom:12px;font:800 34px/1 T">No. ${i + 1}</div></div>`).join(''), W * 5, H * 2, out);
