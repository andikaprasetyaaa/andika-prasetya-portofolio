/** What the machine's screen shows: 96 x 54 lamps. Letters and drawings live here; the films come from Blender and shine through where a lamp is see-through. */
export const COLS = 96, ROWS = 54;

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 246, 228], YELLOW: Rgb = [255, 200, 30], RED: Rgb = [255, 66, 40], PINK: Rgb = [255, 120, 180], GREEN: Rgb = [80, 255, 140], CYAN: Rgb = [90, 230, 255];
const COLORS: Record<string, Rgb> = { w: WHITE, y: YELLOW, r: RED, p: PINK, g: GREEN, c: CYAN, k: [30, 16, 30], d: [170, 50, 110], o: [255, 140, 40] };

/** Slop in lamps, two moods, and a few signs */
const ART: Record<string, string> = {
  slop: '......pppp......|....pppppppp....|...pwpppppppp...|...pppppppppp...|..pwwwppwwwppp..|..pwkkppwkkppp..|..pwkkppwkkpppp.|.ppwwwppwwwpppp.|.pppppppppppppp.|.pppppkkkkppppp.|pppppppkkpppppp.|pppppppppppppppp|pppppppppppppppp|ppp.pppppp.ppppp|ppp..pppp...ppp.|.p....pp.....p..',
  oops: '......pppp......|....pppppppp....|...pppppppppp...|..pwwwwppwwwwp..|..pwwwwppwwwwp..|..pwkwwppwkwwp..|..pwwwwppwwwwpp.|.ppppppppppppppp|.pppppppppppppp.|.ppppppkkpppppp.|ppppppkkkkppppp.|ppppppkkkkpppppp|pppppppkkppppppp|ppp.pppppp.ppppp|ppp..pppp...ppp.|.p....pp.....p..',
  mail: 'wwwwwwwwwwwwwwwwwwww|wrrwwwwwwwwwwwwwwrrw|wwrrwwwwwwwwwwwwrrww|wwwrrwwwwwwwwwwrrwww|wwwwrrwwwwwwwwrrwwww|wwwwwrrwwwwwwrrwwwww|wwwwwwrrwwwwrrwwwwww|wwwwwwwrrwwrrwwwwwww|wwwwwwwwrrrrwwwwwwww|wwwwwwwwwrrwwwwwwwww|wwwwwwwwwwwwwwwwwwww|wwwwwwwwwwwwwwwwwwww|wwwwwwwwwwwwwwwwwwww',
  heart: '.rr.rr.|rrrrrrr|rrrrrrr|.rrrrr.|..rrr..|...r...',
  sun: '.....y.....|.y...y...y.|..y.....y..|....yyy....|...yyyyy...|yy.yyyyy.yy|...yyyyy...|....yyy....|..y.....y..|.y...y...y.|.....y.....',
};

const noise = new Float32Array(COLS * ROWS).map((_, i) => { const s = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); });

type Paint = (l: Led, t: number) => void;

export class Led {
  /** Red, green, blue, and how much of the film is covered (255: all of it) */
  readonly px = new Uint8Array(COLS * ROWS * 4);
  private from = new Uint8Array(COLS * ROWS * 4);
  private to = new Uint8Array(COLS * ROWS * 4);
  private buf = this.to;
  private words = new Map<string, Uint8Array>();
  private pen = Object.assign(document.createElement('canvas'), { width: COLS, height: ROWS }).getContext('2d', { willReadFrequently: true })!;
  private now: Paint = () => {};
  private born = 0;
  private swap = -1;

  constructor() { this.px.fill(0); for (let i = 3; i < this.px.length; i += 4) this.px[i] = 255; }

  /** Fonts have arrived: letters drawn before that looked different */
  fresh() { this.words.clear(); }

  show(p: Paint, now: number) {
    this.from.set(this.px);
    this.now = p; this.born = now; this.swap = now;
  }

  tick(now: number) {
    this.buf = this.to;
    this.buf.fill(0);
    for (let i = 3; i < this.buf.length; i += 4) this.buf[i] = 255;
    this.now(this, now - this.born);
    // the new picture eats its way in from the left, lamp by lamp
    const k = this.swap < 0 ? 2 : (now - this.swap) / 420;
    if (k >= 1.6) { this.px.set(this.to); this.swap = -1; return; }
    for (let y = 0, i = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++, i++) {
      const d = k * 1.6 - x / COLS - noise[i] * .5, j = i * 4;
      if (d > .12) { this.px[j] = this.to[j]; this.px[j + 1] = this.to[j + 1]; this.px[j + 2] = this.to[j + 2]; this.px[j + 3] = this.to[j + 3]; }
      else if (d > 0) { this.px[j] = 255; this.px[j + 1] = 240; this.px[j + 2] = 210; this.px[j + 3] = 255; }
      else { this.px[j] = this.from[j]; this.px[j + 1] = this.from[j + 1]; this.px[j + 2] = this.from[j + 2]; this.px[j + 3] = this.from[j + 3]; }
    }
  }

  dot(x: number, y: number, c: Rgb, a = 1) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
    const j = (y * COLS + x) * 4;
    this.buf[j] = c[0] * a; this.buf[j + 1] = c[1] * a; this.buf[j + 2] = c[2] * a; this.buf[j + 3] = 255;
  }

  /** Lets the film through everywhere */
  window() { for (let i = 3; i < this.buf.length; i += 4) this.buf[i] = 0; }

  art(name: string, x: number, y: number, size = 1) {
    ART[name].split('|').forEach((row, j) => [...row].forEach((ch, i) => {
      const c = COLORS[ch];
      if (c) for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) this.dot(x + i * size + a, y + j * size + b, c);
    }));
  }

  /** Fat letters cut down to lamps, as large as the box allows */
  text(s: string, c: Rgb, cy = ROWS / 2, width = 84, height = 34, dx = 0) {
    const key = `${s}|${width}|${height}`;
    let m = this.words.get(key);
    if (!m) {
      const g = this.pen, face = (n: number) => `900 ${n}px Golos, Arial, sans-serif`;
      // one dark lamp between all letters, or they melt into one another
      g.font = face(100);
      const wide = g.measureText(s).width, gaps = [...s].length - 1, gap = height > 22 ? 2 : 1;
      const size = Math.min((100 * (width - gaps * gap)) / wide, height / .72);
      g.clearRect(0, 0, COLS, ROWS);
      g.font = face(size);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
      const all = [...s].map((c) => Math.round(g.measureText(c).width) + gap);
      let x = Math.round((COLS - all.reduce((u, v) => u + v, -gap)) / 2);
      [...s].forEach((c, i) => { g.fillText(c, x, Math.round(ROWS / 2 + size * .355)); x += all[i]; });
      const d = g.getImageData(0, 0, COLS, ROWS).data;
      m = new Uint8Array(COLS * ROWS);
      for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 118 ? 1 : 0;
      this.words.set(key, m);
    }
    const dy = Math.round(cy - ROWS / 2);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
      if (m[y * COLS + x]) this.dot(x + dx, y + dy, c, .82 + .18 * noise[y * COLS + x]);
  }
}

/** Shows several paints one after the other, for ever */
const reel = (list: Array<[number, Paint]>): Paint => {
  const all = list.reduce((s, [d]) => s + d, 0);
  let last = -1;
  return (l, t) => {
    let k = t % all, i = 0;
    while (k >= list[i][0]) k -= list[i++][0];
    if (last >= 0 && last !== i) l['swap'] = l['born'] + t, l['from'].set(l.px);
    last = i;
    list[i][1](l, k);
  };
};

const line = (l: Led, y: number, c: Rgb, t: number) => { for (let x = 18; x < COLS - 5; x += 4) if (((x >> 2) + ((t / 90) | 0)) % 5 < 3) { l.dot(x, y, c); l.dot(x + 1, y, c); } };

const creep: Paint = (l, t) => {
  const x = -34 + t / 26, hop = Math.abs(Math.sin(t / 150)) * 5;
  l.art(t % 1900 > 1750 ? 'oops' : 'slop', x, 11 - hop, 2);
  for (let i = 0; i < x; i += 3) l.dot(i, 46 + (noise[i * 7 % 900] > .5 ? 1 : 0), PINK, .7);
};

export const bali: Paint = (l, t) => { l.text('BALI', GREEN, 37, 60, 24, 7); l.art('sun', 50, 4 + Math.round(Math.sin(t / 260) * 1.4)); };

/** Slop hangs over the left edge of the screen, so everything stands a little to the right */
export const home = (): Paint => reel([
  [1500, (l) => { l.text('HI!', WHITE, 27, 60, 34, 7); }],
  [2100, (l, t) => { l.text("I'M", YELLOW, 14, 40, 17, 7); l.text('ANDIKA', YELLOW, 37, 74, 24, 7); line(l, 51, RED, t); }],
  [2100, (l) => { l.text('AI', CYAN, 15, 40, 20, 7); l.text('ENGINEER', WHITE, 38, 74, 20, 7); }],
  [1900, bali],
  [4600, creep],
  [2200, (l, t) => { if (t % 560 < 400) l.text('PRESS', WHITE, 15, 66, 20, 7); l.text('STOP', RED, 38, 66, 24, 7); }],
]);

export const stop = (): Paint => (l, t) => {
  const on = t % 170 < 100;
  if (t < 900) {
    if (on) for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (y < 4 || y >= ROWS - 4 || x < 4 || x >= COLS - 4) l.dot(x, y, RED);
    l.text('STOP!', on ? WHITE : RED, 27, 76, 32);
  } else l.text('STOP!', WHITE, 27, 76, 32);
};

/** The word on the cartridge, then its film */
export const film = (word: string, hold = 950): Paint => (l, t) => {
  if (t < hold) { l.text(word, WHITE, 27, 86, 32); return; }
  l.window();
  const k = (t - hold) / 420;
  if (k < 1.6) for (let y = 0, i = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++, i++) {
    const d = k * 1.6 - x / COLS - noise[i] * .5;
    if (d < 0) l.dot(x, y, [0, 0, 0]);
    else if (d < .1) l.dot(x, y, WHITE);
  }
};

/** Everything sits at the top: on a phone that is all there is to see of the screen */
export const print = (progress: () => number): Paint => (l, t) => {
  l.text('PRINTING', WHITE, 9, 48, 12, 3);
  const p = progress(), x = 24 + 54 * (.5 + .5 * Math.sin(t / 130));
  for (let i = 0; i < 54; i++) for (let j = 0; j < 3; j++) l.dot(24 + i, 19 + j, i / 54 < p ? GREEN : [58, 58, 80]);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) l.dot(x - 3 + i, 28 + j, YELLOW);
  for (let i = 0; i < 54; i++) l.dot(24 + i, 34, [120, 120, 140]);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 54; i += 2) if (noise[(r * 97 + i + ((t / 260) | 0) * 31) % noise.length] > .42) l.dot(24 + i, 39 + r * 3, WHITE, .75);
};

export const hello = (): Paint => reel([
  [1700, (l) => { l.text('SAY HI', WHITE, 27, 84, 32); }],
  [2600, (l, t) => {
    l.art('mail', 28, 7 + Math.round(Math.abs(Math.sin(t / 300)) * -3 + 3), 2);
    for (let i = 0; i < 4; i++) l.art('heart', 8 + i * 25 - (i > 1 ? -2 : 0), 44 - ((t / 40 + i * 17) % 60));
  }],
  [2100, (l, t) => { if (t % 560 < 400) l.text('PRESS', WHITE, 16, 70, 22); l.text('MAIL', YELLOW, 39, 70, 24); }],
]);

export const dark = (): Paint => () => {};
