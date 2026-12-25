import { ME, ROOMS, WORKS, type Room } from './content';
import { hex } from './gl';
import * as led from './led';
import { play, sounding, toggle } from './sound';
import { CUT, Stage, type Pose } from './stage';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const root = document.documentElement, still = matchMedia('(prefers-reduced-motion: reduce)');
const filmsA = import.meta.glob<string>('./media/film-*.avif', { query: '?url', import: 'default', eager: true });
const filmsW = import.meta.glob<string>('./media/film-*.webp', { query: '?url', import: 'default', eager: true });

const canvas = $<HTMLCanvasElement>('#stage'), press = $<HTMLButtonElement>('#press'), rail = [...document.querySelectorAll<HTMLAnchorElement>('#rail a')];
const works = $('#works'), log = $('#log'), collab = $('#collab'), paper = $('.paper'), feed = $('.feed'), articles = [...document.querySelectorAll<HTMLElement>('#works article')];
const stage = new Stage(canvas, 'NO SLOP PAST THIS POINT   ✕   AI ENGINEER   ✕   KLUNGKUNG, BALI   ✕   TEN PROJECTS   ✕   OPEN FOR COLLAB   ✕   ', ['#17152B', '#FFD84A', '#3A3560']);
stage.tints = WORKS.map((w) => hex(w.cart));

// ---------------------------------------------------------------- measures

let W = 0, H = 0, tall = false, low = false, step = 1, worksTop = 0, logTop = 0, logLen = 1, collabTop = 0, paperH = 0, slotY = 0, first = .45, titleEnd = 0, tallest = 0, linksEnd = 0;
type Place = 'home' | 'log' | 'collab' | number;
let place: Place | null = null, avif = true;

/** Where the machine stands in each part of the page, for lying and upright screens */
function poseFor(p: Place): Pose {
  if (p === 'home') {
    if (tall) { const wide = W > 600, u = Math.min(W / 11.2, (H - titleEnd) / (wide ? 13.4 : 15.2)); return { x: W * (wide ? .6 : .5) - u * .1, y: H - u * 7.6, u, yaw: -.34, pitch: .13, roll: .1 }; }
    const u = Math.min(H / (low ? 16.4 : 14.6), W / 21);
    return { x: W * .7, y: H * (low ? .6 : .57), u, yaw: -.42, pitch: .13, roll: .11 };
  }
  if (p === 'log') {
    const u = tall ? Math.min(W * .265, 150) : Math.max(Math.min(W / 9, H / 6.6), 84);
    return { x: tall ? W * .5 - u * .2 : W * .56, y: H * (tall ? .74 : .7) + u * 4.6, u, yaw: 0, pitch: .2, roll: 0 };
  }
  if (p === 'collab') {
    if (tall) { const u = Math.min(W / 11.5, (H - linksEnd) / 11.3); return { x: W * .54, y: H - u * 5.3, u, yaw: -.3, pitch: .12, roll: -.08 }; }
    const u = Math.min(H / 14.2, W / 19);
    return { x: W * .72, y: H * .52, u, yaw: -.36, pitch: .1, roll: -.07 };
  }
  const sway = p % 2 ? -1 : 1;
  if (tall) { const u = Math.min(W / 11.6, (H - 58 - tallest) / 13); return { x: W * .5 - u * .55, y: 58 + u * 7.4, u, yaw: -.24 * sway, pitch: .1, roll: .06 * sway }; }
  const u = Math.min(H / (low ? 16.2 : 14.4), W / 21);
  return { x: W * .705, y: H * (low ? .6 : .585), u, yaw: -.3 - .06 * sway, pitch: .11, roll: .07 * sway };
}

/** Puts the machine there; without WebGL its picture stands at the same place */
function stand(p: Place, jump: boolean) {
  const o = poseFor(p);
  stage.place(o, jump);
  for (const k of ['x', 'y', 'u'] as const) root.style.setProperty(`--m${k}`, `${o[k].toFixed(1)}px`);
}

const top = (e: HTMLElement) => e.getBoundingClientRect().top + scrollY;

function measure() {
  const probe = $('#probe');
  W = root.clientWidth; H = probe.offsetHeight; tall = matchMedia('(max-aspect-ratio: 85/100)').matches; low = !tall && H <= 560;
  step = H * (tall ? .8 : .9);
  works.style.height = `${step * (WORKS.length - 1) + H * 1.35}px`;
  // on upright screens the machine takes the room that the words leave
  titleEnd = $('#home h1').offsetTop + $('#home h1').offsetHeight - 14;
  tallest = Math.max(...articles.map((a) => a.offsetHeight));
  const links = $('.links');
  linksEnd = links.offsetTop + links.offsetHeight;
  const pose = poseFor('log');
  root.style.setProperty('--paper', `${Math.round(pose.u * 3.24)}px`);
  root.style.setProperty('--paper-x', `${Math.round(pose.x + pose.u * .2)}px`);
  paperH = paper.offsetHeight;
  slotY = pose.y - pose.u * 4.52;
  feed.style.height = `${Math.round(slotY)}px`;
  first = tall ? .3 : .45;
  logLen = paperH - slotY * first;
  log.style.height = `${logLen + H * 1.25}px`;
  worksTop = top(works); logTop = top(log); collabTop = top(collab);
  stage.size(W, canvas.offsetHeight);
  // the handwritten notes point at real places on the machine
  for (const [q, p, at] of [['.note.press', 'home', [2.5, -3.9, 2]], ['.note.who', 'home', [-4.9, 1.7, 1.75]], ['.note.mail', 'collab', [2.5, -3.9, 2]]] as Array<[string, Place, [number, number, number]]>) {
    const now = { ...stage.pose };
    stage.place(poseFor(p), true);
    const [x, y] = stage.spot(...at);
    $(q).style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    stage.place(now, true);
  }
  if (place !== null) stand(place, true);
  scrolled();
}

// ---------------------------------------------------------------- where we are

function whereAmI(): Place {
  const y = scrollY;
  if (y >= collabTop - H * .5) return 'collab';
  if (y >= logTop - H * .55) return 'log';
  if (y >= worksTop - H * .5) return Math.min(WORKS.length - 1, Math.max(0, Math.round((y - worksTop) / step)));
  return 'home';
}

const printed = () => Math.min(1, Math.max(0, (scrollY - logTop + H * .25) / (logLen + H * .25)));
let paperAt = 0, paperTo = 0, line = 0;

function scrolled() {
  const p = whereAmI();
  paperTo = printed();
  if (p !== place) enter(p);
}

const roomOf = (p: Place): Room => (typeof p === 'number' ? WORKS[p].room : ROOMS[p]);
const filmOf = (i: number) => { const n = `./media/film-${WORKS[i].slug}.`; return avif ? filmsA[`${n}avif`] : filmsW[`${n}webp`]; };

let filmTimer = 0;
function enter(p: Place) {
  const was = place, now = performance.now(), room = roomOf(p);
  place = p;
  root.style.setProperty('--wall', room.wall); root.style.setProperty('--ink', room.ink); root.style.setProperty('--pen', room.pen);
  $('meta[name=theme-color]').setAttribute('content', room.wall);
  document.body.dataset.place = typeof p === 'number' ? 'works' : p;
  stand(p, was === null);
  const [x, y] = stage.spot(0, 1.7, 2);
  stage.paint(room.wall, x, y, typeof p === 'number' ? WORKS[p].cart : room.ink);
  stage.ribbon(p === 'home');
  stage.slop(p === 'home');
  articles.forEach((a, i) => { a.classList.toggle('on', p === i); a.inert = p !== i; });
  rail.forEach((a, i) => (p === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  press.setAttribute('aria-label', p === 'collab' ? 'Email me' : p === 'home' ? 'Press the stop button and see the projects' : 'Next');
  clearTimeout(filmTimer);
  if (typeof p === 'number') {
    stage.insert(p); stage.turnDial(p);
    stage.led.show(led.film(WORKS[p].led), now);
    // whoever scrolls past quickly does not download every film
    filmTimer = window.setTimeout(() => {
      stage.film(filmOf(p), now + 950);
      filmTimer = window.setTimeout(() => { if (p + 1 < WORKS.length) void stage.fetchFilm(filmOf(p + 1)).catch(() => {}); }, 1200);
    }, was === null ? 0 : 160);
    if (was !== null) { play('eject'); play('flood'); setTimeout(() => play('cart'), 330); }
  } else if (p === 'log') { stage.eject(); stage.led.show(led.print(() => paperAt), now); play('flood'); }
  else if (p === 'collab') { stage.eject(); stage.led.show(led.hello(), now); play('flood'); }
  else { stage.insert(9); stage.turnDial(0); stage.led.show(led.home(), now); if (was !== null) play('flood'); }
  if (was === 'home') { stage.siren(1.1); play('fling'); }
}

const goTo = (y: number) => scrollTo({ top: y, behavior: still.matches ? 'auto' : 'smooth' });
const goWork = (i: number, smooth = true) => { const y = worksTop + i * step; if (smooth) goTo(y); else scrollTo(0, y); };

function follow(hash: string, smooth = true) {
  const i = WORKS.findIndex((w) => `#${w.slug}` === hash);
  if (i >= 0) goWork(i, smooth && Math.abs(worksTop + i * step - scrollY) < H * 3);
  else if (hash === '#works') goWork(0, smooth);
  else if (hash === '#log') { const y = logTop + (tall ? 4 : H * .12); smooth ? goTo(y) : scrollTo(0, y); }
  else if (hash === '#collab') smooth ? goTo(collabTop) : scrollTo(0, collabTop);
  else return false;
  return true;
}

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (a && follow(a.hash)) { e.preventDefault(); history.replaceState(null, '', a.hash); play('tick'); }
});
addEventListener('hashchange', () => follow(location.hash));

// ---------------------------------------------------------------- the stop button

function pressed() {
  stage.press(); stage.poke(); play('stop', 200);
  if (navigator.vibrate) navigator.vibrate(28);
  if (place === 'home') {
    stage.siren(1.6);
    stage.led.show(led.stop(), performance.now());
    setTimeout(() => goWork(0), still.matches ? 0 : 520);
  } else if (place === 'collab') { stage.siren(1); setTimeout(() => { location.href = `mailto:${ME.email}`; }, 260); }
  else if (typeof place === 'number') { const n = place + 1; setTimeout(() => (n < WORKS.length ? goWork(n) : follow('#log')), 120); }
}
press.addEventListener('click', pressed);

// ---------------------------------------------------------------- hands on the machine

const grab = $('#grab');
let hold: { x: number; y: number; id: number } | null = null;
grab.addEventListener('pointerdown', (e) => { if (e.button) return; hold = { x: e.clientX, y: e.clientY, id: e.pointerId }; grab.setPointerCapture(e.pointerId); });
grab.addEventListener('pointermove', (e) => { if (hold?.id === e.pointerId) stage.tilt(Math.max(-.8, Math.min(.8, (e.clientX - hold.x) / 260)), 0, true); });
const release = (e: PointerEvent, done: boolean) => {
  if (hold?.id !== e.pointerId) return;
  const dx = e.clientX - hold.x, small = Math.hypot(dx, e.clientY - hold.y) < 8;
  hold = null;
  stage.tilt(0, 0);
  if (!done) return;
  // a swipe over the machine changes the cartridge, a tap on Slop tickles it
  if (e.pointerType !== 'mouse' && typeof place === 'number' && Math.abs(dx) > 56) {
    const n = place + (dx < 0 ? 1 : -1);
    if (n >= 0 && n < WORKS.length) goWork(n);
  } else if (small && place === 'home') {
    const [x, y, k] = stage.spot(-3.05, 5.2, .8);
    if (Math.hypot(e.clientX - x, e.clientY - y) < k * 1.7) { stage.poke(); play('squish'); }
  }
};
grab.addEventListener('pointerup', (e) => release(e, true));
grab.addEventListener('pointercancel', (e) => release(e, false));
if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => {
  const [x, y] = stage.spot(-3.05, 5.4, 1.5);
  stage.gaze(Math.max(-1, Math.min(1, (e.clientX - x) / 260)), Math.max(-1, Math.min(1, (y - e.clientY) / 260)));
  if (!hold && !still.matches) stage.tilt((e.clientX / W - .5) * .16, (e.clientY / H - .5) * .1);
}, { passive: true });

// ---------------------------------------------------------------- sound

const speaker = $('#sound');
const showSound = () => speaker.setAttribute('aria-checked', String(sounding()));
speaker.addEventListener('click', () => { toggle(); showSound(); });
showSound();

// ---------------------------------------------------------------- every frame

function place2(e: HTMLElement, x: number, y: number, r: number) { e.style.transform = `translate(${(x - r).toFixed(1)}px, ${(y - r).toFixed(1)}px)`; e.style.width = e.style.height = `${(r * 2).toFixed(1)}px`; }

let last = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const dt = Math.min(now - last, 60) / 1000;
  last = now;
  const before = paperAt;
  paperAt += (paperTo - paperAt) * (still.matches ? 1 : Math.min(1, dt * 11));
  if (Math.abs(paperAt - before) > 1e-5 || !line) {
    const y = Math.max(0, paperAt * logLen + slotY * first);
    log.classList.toggle('covered', tall && y > slotY - W * .4);
    paper.style.transform = `translate3d(0, ${-y.toFixed(1)}px, 0)`;
    const n = Math.floor(y / 26) + 1;
    if (n !== line) { if (line && place === 'log') play('print', 90); line = n; }
  }
  stage.frame(now);
  const [x, y, k] = stage.buttonSpot();
  place2(press, x, y, k * 1.42);
  if (!hold) place2(grab, stage.pose.x, stage.pose.y - stage.pose.u, stage.pose.u * 5.6);
}

// ---------------------------------------------------------------- start

async function start() {
  const n = $('#load b'), lamps = [...document.querySelectorAll('#load u')];
  let real = 0, shown = 0;
  const count = () => {
    shown += Math.max((real - shown) * .16, .012);
    shown = Math.min(shown, real, 1);
    n.textContent = String(Math.round(shown * 100)).padStart(3, '0');
    lamps.forEach((l, i) => l.classList.toggle('on', i < Math.round(shown * 10)));
  };
  const ticking = window.setInterval(count, 40);
  avif = await new Promise<boolean>((r) => { const i = new Image(); i.onload = () => r(i.width === 1); i.onerror = () => r(false); i.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A='; });
  stage.calm = still.matches;
  still.addEventListener('change', () => (stage.calm = still.matches));
  root.classList.add('js');
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1800))]);
  measure();
  let fine = false;
  try { fine = await stage.start((k) => (real = k * .92)); } catch (e) { console.warn(e); }
  root.classList.toggle('flat', !fine);
  // some phones take the graphics away for good when they run short of memory
  let lost = 0;
  stage.gone = (g) => { clearTimeout(lost); if (g) lost = window.setTimeout(() => root.classList.add('flat'), 1500); else root.classList.remove('flat'); };
  if (location.hash && follow(location.hash, false)) scrolled();
  measure();
  addEventListener('scroll', scrolled, { passive: true });
  let size = `${W}`, timer = 0;
  addEventListener('resize', () => {
    // the address bar of a phone sliding away is not a new size
    const s = `${root.clientWidth}x${$('#probe').offsetHeight}`;
    if (s === size) return;
    size = s; clearTimeout(timer); timer = window.setTimeout(measure, 90);
  });
  document.fonts.ready.then(() => measure());
  real = 1;
  requestAnimationFrame(frame);
  if (CUT) {
    const s = document.createElement('style');
    s.textContent = 'html,body{background:none!important}body>*:not(#stage),body>*:not(#stage) *{visibility:hidden!important}';
    document.head.append(s);
    stage.calm = true;
    stage.led.show(led.bali, performance.now());
  }
  const t0 = performance.now();
  await new Promise<void>((r) => { const w = window.setInterval(() => { if (shown >= .995 || performance.now() - t0 > 900) { clearInterval(w); r(); } }, 40); });
  clearInterval(ticking);
  shown = 1; count();
  root.classList.add('ready');
  if (place === 'home') setTimeout(() => stage.poke(), 700);
  setTimeout(() => $('#load').remove(), 900);
}
void start();
