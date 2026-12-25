// Makes every picture of the site from nothing:  npm run render  [-- a part: toys, films, goo, machine, share]
// What is already in blender/.cache/stopper is kept. Delete a file there, or name its part, to make it again.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORKS } from '../../src/stopper/content.ts';
import { CHROME } from './decals.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..'), C = join(HERE, '../.cache/stopper'), OUT = join(ROOT, 'src/stopper/media');
const BLENDER = process.env.BLENDER ?? [join(homedir(), 'Applications/Blender.app/Contents/MacOS/Blender'), '/Applications/Blender.app/Contents/MacOS/Blender'].find(existsSync) ?? 'blender';
const parts = ['toys', 'films', 'goo', 'machine', 'share'], asked = process.argv.slice(2), names = WORKS.map((w) => w.slug);
for (const a of asked) if (!parts.includes(a)) { console.error(`There is no part "${a}". Choose from: ${parts.join(', ')}`); process.exit(1); }
/** Has to be made: not there yet, or named on the command line */
const due = (part, ...files) => (asked.length ? asked.includes(part) : !files.every((f) => existsSync(join(C, f))));
for (const d of ['toy', 'film']) mkdirSync(join(C, d), { recursive: true });

const blender = (script, ...args) => new Promise((yes, no) => {
  const p = spawn(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', join(HERE, script), '--', ...args]);
  let log = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (log = (log + d).slice(-6000)));
  p.on('error', no);
  p.on('close', (c) => (c ? no(new Error(`${script} ${args.join(' ')}\n${log}`)) : (console.log('made', script, args[0]), yes())));
});
const node = (script, ...args) => { const r = spawnSync(process.execPath, [join(HERE, script), ...args], { stdio: 'inherit' }); if (r.status) throw new Error(script); };
/** A running page -> png with a see-through background, two seconds after it says that it is ready */
async function live(url, w, h, out) {
  const dir = mkdtempSync(join(tmpdir(), 'live-')), port = 9400 + (process.pid % 500);
  const chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let tab;
    for (let i = 0; !tab && i < 100; i++) { await nap(150); tab = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null); }
    const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
    let id = 0;
    await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d.result); };
    const say = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    await say('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false });
    await say('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await say('Page.navigate', { url });
    for (let i = 0; i < 100; i++) { await nap(200); if ((await say('Runtime.evaluate', { expression: 'document.documentElement.classList.contains("ready")' })).result.value) break; }
    await nap(2000);
    writeFileSync(out, Buffer.from((await say('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    ws.close();
  } finally { chrome.kill(); await nap(500); rmSync(dir, { recursive: true, force: true }); }
}
/** A few at a time, so that the computer stays usable */
const some = async (list, job) => { const q = [...list]; await Promise.all(Array.from({ length: Math.max(1, Math.min(3, cpus().length >> 2)) }, async () => { while (q.length) await job(q.shift()); })); };

await some(names.filter((n) => due('toys', `toy/${n}.png`)), (n) => blender('toys.py', `toy=${n}`, `out=${join(C, 'toy')}`, 'size=900', 'spp=96'));
await some(names.filter((n) => due('films', `film/${n}/35.png`)), (n) => blender('toys.py', `film=${n}`, `out=${join(C, 'film')}`, 'spp=40'));
writeFileSync(join(C, 'order.txt'), names.join('\n'));
if (due('goo', 'goo.png')) await blender('goo.py', `out=${join(C, 'goo.png')}`, 'width=1500', 'spp=160');
if (due('machine', 'machine.bin', 'machine.png', 'shine.png')) await blender('export.py', `out=${C}`, 'size=2048', 'spp=160');
node('decals.mjs', join(C, 'decals.png'));
copyFileSync(join(HERE, 'decals.json'), join(OUT, 'decals.json'));
node('labels.mjs', join(C, 'labels.png'), join(C, 'toy'));
const pack = (only) => blender('pack.py', `only=${only}`, `cache=${C}`, `out=${OUT}`);
// the prints are drawn again every time, and the share picture shows them
await pack(asked.join() === 'share' ? 'machine,labels' : 'film,toy,goo,machine,labels');

if (due('share', 'cut.png', 'og.png', 'icon-96.png')) {
  if (due('share', 'icon.png')) await blender('icon.py', `out=${join(C, 'icon.png')}`);
  // the machine as the site itself draws it
  const { createServer } = await import('vite');
  const site = await createServer({ root: ROOT, logLevel: 'error', server: { port: 5199, host: '127.0.0.1' } });
  await site.listen();
  await live(`${site.resolvedUrls.local[0]}?cut`, 1440, 900, join(C, 'shot.png'));
  await site.close();
  await blender('trim.py', `in=${join(C, 'shot.png')}`, `out=${join(C, 'cut.png')}`);
  node('share.mjs', C);
  for (const n of readdirSync(C).filter((f) => /^icon-\d+\.png$/.test(f))) copyFileSync(join(C, n), join(OUT, n));
}
await pack('share');
console.log('The pictures are in src/stopper/media, the one for shared links in static/og.jpg');
