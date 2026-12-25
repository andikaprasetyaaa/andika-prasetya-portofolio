// Prints and stickers of the machine, drawn as vectors and photographed by Chrome:  node decals.mjs out.png
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** html -> png with a see-through background */
export function photo(html, w, h, out) {
  const dir = mkdtempSync(join(tmpdir(), 'decal-')), page = join(dir, 'p.html');
  const face = (n, f) => `@font-face{font-family:${n};src:url(${pathToFileURL(join(HERE, 'font', f))});font-weight:100 900}`;
  writeFileSync(page, `<!doctype html><meta charset=utf-8><style>${face('G', 'gasoek.ttf')}${face('C', 'caveatb.ttf')}${face('T', 'golos.ttf')}${face('M', 'sometype.ttf')}*{box-sizing:border-box}body{margin:0;width:${w}px;height:${h}px;position:relative;overflow:hidden}</style>${html}`);
  const r = spawnSync(CHROME, ['--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000', '--force-device-scale-factor=1', `--user-data-dir=${join(dir, 'u')}`, `--screenshot=${join(dir, 'o.png')}`, `--window-size=${w},${h}`, '--virtual-time-budget=1500', pathToFileURL(page).href], { timeout: 30000 });
  if (r.error) throw r.error;
  writeFileSync(out, readFileSync(join(dir, 'o.png')));
  rmSync(dir, { recursive: true, force: true });
}

const oct = (r) => Array.from({ length: 8 }, (_, i) => [r * Math.cos((i + .5) * Math.PI / 4), r * Math.sin((i + .5) * Math.PI / 4)].map((v) => v.toFixed(1)).join()).join(' ');
/** Slop as a drawing, in a box of about 100 x 100 around the middle */
export const slop = (eyes = true) => `<path fill="#FF7FB4" d="M-44 22c-2-20 8-22 14-36C-24-34-16-46 0-46s25 12 31 32c5 14 15 16 13 36-1 9-5 13-9 13s-7-4-8-9c-2-6-8-6-9 1l-1 17c-1 7-5 10-9 10s-8-3-9-10l-1-9c-1-6-8-6-9 0-1 7-5 10-9 10-5 0-8-4-9-9-1-6-6-4-10-3-3 0-4-4-5-11z"/><path fill="#fff" opacity=".55" d="M-17-33c5-6 12-8 18-6-7 1-12 5-16 11-3 3-6 0-2-5z"/>${eyes ? '<g><ellipse cx="-12" cy="-12" rx="11" ry="12" fill="#fff"/><ellipse cx="13" cy="-12" rx="11" ry="12" fill="#fff"/><circle cx="-9" cy="-10" r="5.6" fill="#17152B"/><circle cx="16" cy="-10" r="5.6" fill="#17152B"/><path d="M-7 8q8 6 15 0" fill="none" stroke="#17152B" stroke-width="3.6" stroke-linecap="round"/></g>' : ''}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { size, items } = JSON.parse(readFileSync(join(HERE, 'decals.json'), 'utf8'));
  const ink = '#17152B', red = '#F0301C';
  const svg = (w, h, body, vb = `0 0 ${w} ${h}`) => `<svg width="${w}" height="${h}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const draw = {
    logo: (w, h) => svg(w, h, `<text x="2" y="88" font-family="G" font-size="96" letter-spacing="-1" fill="${ink}">slopstop</text><g transform="translate(470 58)"><rect x="0" y="-38" width="122" height="54" rx="12" fill="${ink}"/><text x="61" y="2" text-anchor="middle" font-family="T" font-weight="800" font-size="34" fill="#FFC21A">AP-10</text></g>`),
    plate: (w, h) => svg(w, h, `<defs><path id="c" d="M0-229a229 229 0 1 1-.1 0"/></defs><g font-family="T" font-weight="800" font-size="29" letter-spacing="3.35" fill="${ink}"><text><textPath href="#c" textLength="1420">PRESS TO STOP SLOP  ■  PRESS TO STOP SLOP  ■  PRESS TO STOP SLOP  ■  </textPath></text></g>`, `-${w / 2} -${h / 2} ${w} ${h}`),
    ticks: (w, h) => svg(w, h, Array.from({ length: 10 }, (_, i) => { const a = (-135 + i * 30) * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a); return `<path d="M${s * 176} ${c * 176}L${s * 192} ${c * 192}" stroke="${ink}" stroke-width="8" stroke-linecap="round"/><text x="${s * 215}" y="${c * 215 + 10}" text-anchor="middle" font-family="T" font-weight="800" font-size="29" fill="${ink}">${i + 1}</text>`; }).join(''), `-${w / 2} -${h / 2} ${w} ${h}`),
    stop: (w, h) => svg(w, h, `<text x="${w / 2}" y="100" text-anchor="middle" font-family="G" font-size="116" letter-spacing="1" fill="#FFF6E4">STOP</text>`),
    bali: (w, h) => svg(w, h, `<rect x="6" y="16" width="428" height="166" rx="83" fill="#fff"/><rect x="18" y="28" width="404" height="142" rx="71" fill="#12A06A"/><text x="220" y="84" text-anchor="middle" font-family="C" font-size="46" fill="#fff">made in</text><text x="214" y="138" text-anchor="middle" font-family="G" font-size="39" fill="#FFE04A">Klungkung, Bali</text>`),
    press: (w, h) => svg(w, h, `<rect x="4" y="6" width="322" height="104" rx="30" fill="#fff"/><text x="128" y="80" text-anchor="middle" font-family="G" font-size="60" fill="${ink}">PRESS</text><path d="M252 58h44m-19-20 20 20-20 20" fill="none" stroke="${red}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`),
    sign: (w, h) => svg(w, h, `<polygon points="${oct(146)}" fill="#fff"/><polygon points="${oct(134)}" fill="${red}"/><polygon points="${oct(104)}" fill="#fff"/><g transform="translate(0 6) scale(1.42)">${slop()}</g><path d="M-74 74 74-74" stroke="${red}" stroke-width="27"/><polygon points="${oct(119)}" fill="none" stroke="${red}" stroke-width="30"/>`, `-${w / 2} -${h / 2} ${w} ${h}`),
    side: (w, h) => svg(w, h, `<text x="4" y="66" font-family="T" font-weight="800" font-size="34" letter-spacing="1" fill="${ink}">ONE HUMAN INSIDE</text><text x="4" y="112" font-family="T" font-weight="500" font-size="31" fill="${ink}">Keep away from slop.</text><path d="M560 30v90M582 30v90M598 30v90M622 30v90M634 30v90" stroke="${ink}" stroke-width="9"/>`),
    // cut off where the flat front of the machine ends, or it would hang in the air
    shade: (w, h) => `<div style="clip-path:inset(97px 0 0 75px round 62px 0 0 0)"><div style="width:${w}px;height:${h}px;filter:blur(16px);opacity:.42">${svg(w, h, `<g fill="#7a2c00"><ellipse cx="146" cy="68" rx="112" ry="66"/><rect x="92" y="60" width="66" height="222" rx="33"/><rect x="158" y="50" width="52" height="160" rx="26"/><rect x="36" y="40" width="44" height="284" rx="22"/></g>`)}</div></div>`,
  };
  photo(Object.entries(items).map(([k, { box: [x, y, w, h] }]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden">${draw[k](w, h)}</div>`).join(''), ...size, process.argv[2]);
}
