/** The words of the page as HTML. Put into index.html when the site is built, so they are there before any script has run. */
import { COLLAB, JOBS, ME, WORKS } from './content';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const out = 'target="_blank" rel="noopener"';

/** About how wide a line of the title is, in times its size (Gasoek: capitals are wide, i and l are narrow) */
const ems = (s: string) => [...s].reduce((n, c) => n + (/[ilIj\-. ]/.test(c) ? .4 : /[A-Zmw]/.test(c) ? .74 : .6), 0);

/** Arrows drawn by hand */
const arrow = {
  up: '<svg class="arrow" viewBox="0 0 90 90" aria-hidden="true"><path d="M74 84C78 52 58 26 20 14"/><path d="M40 6 17 13l9 24"/></svg>',
  left: '<svg class="arrow" viewBox="0 0 110 60" aria-hidden="true"><path d="M104 12C76 46 44 50 10 38"/><path d="M27 20 8 37l22 13"/></svg>',
  right: '<svg class="arrow" viewBox="0 0 110 60" aria-hidden="true"><path d="M6 50C34 14 66 10 100 24"/><path d="M82 6l19 18-23 13"/></svg>',
};

const works = WORKS.map((w, i) => `
      <article id="${w.slug}" data-i="${i}" style="--ink:${w.room.ink};--pen:${w.room.pen};--wall:${w.room.wall};--long:${(Math.max(...w.lines.map(ems))).toFixed(2)}" aria-labelledby="t-${w.slug}">
        <h2 id="t-${w.slug}">${w.lines.map((l) => `<span class="row"><span>${esc(l)}</span></span>`).join('')}</h2>
        <p class="stops"><span>stops</span> ${esc(w.stops)}</p>
        <p class="say">${esc(w.text)}</p>
        <dl class="facts">${w.facts.map(([n, t]) => `<div><dt>${esc(n)}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl>
        <p class="stack">${w.stack.map(esc).join(', ')}</p>
        <a class="key" href="${w.repo}" ${out}><span>Open the code</span></a>
        <picture class="toy"><source type="image/avif" srcset="__TOYA:${w.slug}__"><img src="__TOYW:${w.slug}__" width="640" height="640" alt="${esc(w.alt)}" loading="lazy"></picture>
        <p class="hidden">${esc(w.alt)}</p>
      </article>`).join('');

const jobs = JOBS.map((j, i) => `
          <section class="job">
            <p class="time"><span>IN</span> ${j.from} <i></i> <span>${/^\w+ \d{4}$|NOW/.test(j.to) ? 'OUT ' : ''}</span>${j.to}</p>
            <h3>${esc(j.company)}</h3>
            <p class="role">${esc(j.role)}</p>
            <p>${esc(j.text)}</p>
            <p class="note n${i}">${esc(j.note)}</p>
          </section>`).join('');

const bars = Array.from({ length: 46 }, (_, i) => `<i style="width:${[2, 1, 3, 1, 1, 4, 2, 1, 2, 3][(i * 7) % 10]}px"></i>`).join('');

export const page = `
    <canvas id="stage" aria-hidden="true"></canvas>
    <img class="still" src="__STILL__" width="900" height="1080" alt="" loading="lazy">
    <a class="skip" href="#works">Skip to the projects</a>
    <header id="top">
      <a class="me" href="${ME.linkedin}" ${out}><b>${ME.name}</b></a>
      <nav aria-label="Pages"><a href="#works">Projects</a><a href="#log">Work log</a><a href="#collab">Collab</a></nav>
      <nav aria-label="Contact" class="out"><a href="${ME.github}" ${out}>GitHub</a><a href="mailto:${ME.email}">Email me</a><a href="${ME.linkedin}" ${out}>LinkedIn</a></nav>
      <button id="sound" type="button" role="switch" aria-checked="false"><i aria-hidden="true"></i><span>Sound</span></button>
    </header>
    <div id="grab" aria-hidden="true"></div>
    <button id="press" type="button" aria-label="Press the stop button"></button>
    <nav id="rail" aria-label="The ten projects">${WORKS.map((w, i) => `<a href="#${w.slug}" data-i="${i}" style="--c:${w.room.wall};--k:${i}" aria-label="${esc(w.name)}"><i></i></a>`).join('')}</nav>
    <main>
      <section id="home">
        <h1><span class="solid">Stopping<br>human</span> <picture class="goo"><source type="image/avif" srcset="__GOO700A__ 700w, __GOO1400A__ 1400w" sizes="(max-aspect-ratio: 4/5) 90vw, 42vw"><img src="__GOO700W__" srcset="__GOO700W__ 700w, __GOO1400W__ 1400w" sizes="(max-aspect-ratio: 4/5) 90vw, 42vw" width="1400" height="848" alt="slop" fetchpriority="high"></picture> <span class="hand">with automation.</span></h1>
        <p class="note press">go on, press it${arrow.up}</p>
        <p class="note who">this is Slop${arrow.right}</p>
        <p class="foot"><a href="#works">Ten projects</a><a href="#log">Four jobs</a><a href="#collab">Open for collab</a></p>
      </section>
      <section id="works" aria-label="Projects">
        <div class="pin">${works}
        </div>
      </section>
      <section id="log" aria-labelledby="t-log">
        <div class="pin">
          <h2 id="t-log">Work<br>log</h2>
          <p class="hand">keep scrolling,<br>it is still printing</p>
          <div class="feed"><div class="paper">
          <div class="head"><b>slopstop</b><p>AP-10, KLUNGKUNG, BALI</p><p>OPERATOR: ${ME.name.toUpperCase()}</p></div>${jobs}
          <div class="sum"><p><span>JOBS</span><span>4</span></p><p><span>PROJECTS</span><span>10</span></p><p class="big"><span>SLOP LEFT</span><span>0</span></p></div>
          <a class="cv" href="${ME.cv}" ${out}>Get the full CV</a>
          <div class="bars" aria-hidden="true">${bars}</div>
          <p class="end">THANK YOU, COME AGAIN</p>
          </div></div>
        </div>
      </section>
      <section id="collab" aria-labelledby="t-collab">
        <h2 id="t-collab">Open for<br>collab</h2>
        <p class="hand">bring me your slop</p>
        <ul>${COLLAB.map(([t, d]) => `<li><b>${t}</b> ${esc(d)}</li>`).join('')}</ul>
        <p class="links"><a class="key" href="mailto:${ME.email}"><span>Email me</span></a><a href="${ME.linkedin}" ${out}>LinkedIn</a><a href="${ME.github}" ${out}>GitHub</a><a href="${ME.cv}" ${out}>CV</a></p>
        <p class="note mail">or press this${arrow.left}</p>
        <p class="small">Machine, toys and films modelled in Blender. The pink one was harmed ten times.</p>
      </section>
    </main>`;
