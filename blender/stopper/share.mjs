// The picture for shared links, and the icons:  node share.mjs folder-with-pictures
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { photo } from './decals.mjs';

const dir = resolve(process.argv[2]), src = (n) => pathToFileURL(join(dir, n)).href;
const wall = 'background:#A9D4F7 radial-gradient(circle,#7fb0d8 0 2.6px,transparent 3.4px) 0 0/32px 32px';
photo(`<div style="position:absolute;inset:0;${wall}"></div>
<div style="position:absolute;left:44px;top:58px;font:127px/.84 G;letter-spacing:-1.6px;color:#17152B">Stopping<br>human</div>
<img src="${src('goo.png')}" style="position:absolute;left:22px;top:236px;width:452px">
<div style="position:absolute;left:176px;top:470px;font:66px/1 C;color:#D9230F;transform:rotate(-5deg)">with automation.</div>
<img src="${src('cut.png')}" style="position:absolute;right:20px;top:8px;height:640px">
<div style="position:absolute;left:48px;bottom:24px;font:34px/1 G;color:#17152B">Andika Prasetya</div>`, 1200, 630, join(dir, 'og.png'));
for (const [n, r] of [[96, 22], [180, 0]]) photo(`<div style="position:absolute;inset:0;border-radius:${r}px;background:#FFCB12;overflow:hidden"><img src="${src('icon.png')}" style="position:absolute;inset:3%;width:94%"></div>`, n, n, join(dir, `icon-${n}.png`));
