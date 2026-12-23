/// <reference types="vite/client" />
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { PROFILE } from '../data/content';
import { detectLowPower } from '../lib/settings';
import { clamp } from '../lib/math';
import { Score } from './audio';
import { CALLOUTS, CALLOUT_WINDOW, CHAPTERS, FINALE, FOOTER_AT, JOBS, STORY_VH, WORKS, toMoment, toScroll } from './content';
import { Engine, chapterAt } from './engine/Engine';
import { usePointer } from './usePointer';

const two = (n: number) => String(n).padStart(2, '0');
const inside = (s: number, [a, b]: [number, number]) => s >= a && s <= b;
/** Where a moment sits on the rail, 0..1 from the first chapter to the end */
const onRail = (s: number) => clamp((toScroll(s) - toScroll(CHAPTERS[0].at)) / (1 - toScroll(CHAPTERS[0].at)));
const Arrow = () => <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 9.5l7-7M4 2.5h5.500V8" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>;

/** Letters resolve one by one out of a blur */
function Letters({ text, on }: { text: string; on: boolean }) {
  let i = 0;
  return (
    <span className={`letters${on ? ' on' : ''}`} aria-label={text.replace(/\n/g, ' ')}>
      {text.split('\n').map((line, l) => (
        <span key={l} className="line" aria-hidden="true">
          {line.split(' ').map((word, w) => (
            <span key={w} className="word">{[...word].map((c, k) => <i key={k} style={{ '--i': i++ } as CSSProperties}>{c}</i>)}</span>
          ))}
        </span>
      ))}
    </span>
  );
}

interface View { chapter: number; title: number; work: number; job: number; intro: boolean; callouts: boolean; finale: boolean; footer: boolean; }
const START: View = { chapter: -1, title: -1, work: -1, job: -1, intro: true, callouts: false, finale: false, footer: false };

export function Story() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const score = useRef<Score | null>(null);
  const pins = useRef<Array<HTMLDivElement | null>>([]);
  const cursor = useRef<HTMLDivElement>(null);
  const hot = useRef(-1);
  const tween = useRef(0);
  const [load, setLoad] = useState(0);
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>(START);
  const viewRef = useRef(view);

  useEffect(() => {
    history.scrollRestoration = 'manual';
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // development only: /?s=0.42 jumps straight to that moment
    const jump = import.meta.env.DEV ? new URLSearchParams(location.search).get('s') : null;
    const max = () => document.documentElement.scrollHeight - innerHeight;
    let eng: Engine, gone = false;
    try {
      eng = new Engine(canvas.current!, {
        high: !detectLowPower(),
        still,
        onBlow: (force) => score.current?.blow(force),
        onSwing: () => score.current?.swing(),
        onFrame: ({ s, velocity, project, hot: under }) => {
          hot.current = under;
          root.current?.style.setProperty('--s', onRail(s).toFixed(4));
          score.current?.move(s, velocity);
          const next: View = {
            chapter: chapterAt(s), title: CHAPTERS.findIndex((c) => inside(s, c.show)), work: WORKS.findIndex((w) => inside(s, w.show)), job: JOBS.findIndex((j) => inside(s, j.show)),
            intro: s < 0.018, callouts: inside(s, CALLOUT_WINDOW), finale: inside(s, FINALE.show), footer: s > FOOTER_AT,
          };
          if (next.callouts) CALLOUTS.forEach((_, i) => {
            const el = pins.current[i];
            if (!el) return;
            const p = project(i), room = (el.lastElementChild as HTMLElement).offsetWidth + (innerWidth < 760 ? 40 : 84);
            const x = i % 2 ? Math.min(p.x, innerWidth - room) : Math.max(p.x, room);
            el.style.transform = `translate(${x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
          });
          const old = viewRef.current;
          if ((Object.keys(next) as Array<keyof View>).some((k) => next[k] !== old[k])) {
            if (next.chapter > old.chapter) score.current?.hit();
            viewRef.current = next;
            setView(next);
          }
        },
      });
    } catch (e) {
      console.error('The story could not start WebGL:', e);
      setFailed(true);
      return;
    }
    engine.current = eng;
    score.current = new Score();
    const onScroll = () => { eng.target = clamp(toMoment(scrollY / Math.max(1, max()))); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    if (jump === null) scrollTo(0, 0);
    // canvas textures use the web font, so wait for it — but never for long
    const fonts = Promise.race([Promise.all([document.fonts.load('600 20px "Mona Sans"'), document.fonts.load('20px "Geist Mono"')]), new Promise((r) => setTimeout(r, 2500))]).catch(() => undefined);
    void fonts.then(() => eng.build(setLoad)).then(() => {
      if (gone) return;
      eng.start();
      document.documentElement.classList.add('entered');
      if (jump !== null) { scrollTo(0, max() * toScroll(Number(jump))); onScroll(); }
      eng.enter(jump !== null);
      setOpen(true);
    });
    return () => { gone = true; removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); eng.dispose(); score.current?.dispose(); };
  }, []);

  usePointer({ root, cursor, hot, drop: (x, y, click) => { if (click) score.current?.drop(); else engine.current?.drop(x, y, 0.04, 0.5); } });

  const travel = useCallback((s: number) => {
    const from = scrollY, to = toScroll(s) * (document.documentElement.scrollHeight - innerHeight), t0 = performance.now(), ms = clamp(Math.abs(to - from) / 6, 700, 2400);
    cancelAnimationFrame(tween.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { scrollTo(0, to); return; }
    const step = (now: number) => { const t = clamp((now - t0) / ms), e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; scrollTo(0, from + (to - from) * e); if (t < 1) tween.current = requestAnimationFrame(step); };
    tween.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => { const stop = () => cancelAnimationFrame(tween.current); addEventListener('wheel', stop, { passive: true }); addEventListener('touchstart', stop, { passive: true }); return () => { removeEventListener('wheel', stop); removeEventListener('touchstart', stop); }; }, []);

  const rail = (s: number) => `${(onRail(s) * 100).toFixed(2)}%`;
  const { chapter, title, work, job } = view;

  return (
    <div ref={root} className={`story${open ? ' open' : ''}${view.footer ? ' at-end' : ''}`}>
      <div className="track" style={{ height: `${STORY_VH}vh` }} aria-hidden="true" />
      <canvas ref={canvas} className="stage" aria-hidden="true" onClick={() => { if (hot.current >= 0) window.open(WORKS[hot.current].href, '_blank', 'noopener'); }} />

      <main className="ui" {...(open ? {} : { inert: '' })}>
        <h1 className="sr">I Putu Andika Prasetya, AI engineer and automation specialist</h1>
        <header className="top">
          <a className="who" href={PROFILE.linkedinUrl} target="_blank" rel="noreferrer" aria-label="Andika Prasetya on LinkedIn"><span className="face" aria-hidden="true">AP</span>Andika Prasetya<Arrow /></a>
          <p className="count" aria-hidden="true"><b>{two(Math.max(0, chapter + 1))}</b><span>/</span>{two(CHAPTERS.length)}</p>
          <button type="button" className={`sound${sound ? ' on' : ''}`} aria-pressed={sound} onClick={() => { setSound(!sound); score.current?.set(!sound); }}>
            <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>Sound <em>{sound ? 'on' : 'off'}</em>
          </button>
        </header>

        <nav className="chapters" aria-label="Chapters">
          <ol>{CHAPTERS.map((c, i) => <li key={c.title}><button type="button" className={i === chapter ? 'on' : ''} aria-current={i === chapter ? 'step' : undefined} onClick={() => travel((c.show[0] + c.show[1]) / 2)}><span>{two(i + 1)}</span>{c.title.replace('\n', ' ')}</button></li>)}</ol>
          <div className="rail" aria-hidden="true">
            <i className="fill" />
            {CHAPTERS.map((c, i) => <u key={c.title} style={{ top: rail(c.at) }} className={i === chapter ? 'on' : ''}><span>{two(i + 1)} {c.title.replace('\n', ' ')}</span></u>)}
          </div>
        </nav>

        <section className={`intro${view.intro && open ? ' on' : ''}`} aria-hidden={!view.intro}><p><Letters text={'Stopping human slop\nwith automation.'} on={view.intro && open} /></p></section>
        <div className={`cue${view.intro && open ? ' on' : ''}`} aria-hidden="true">Scroll</div>

        {CHAPTERS.map((c, i) => (
          <section key={c.title} className={`block${title === i ? ' on' : ''}`} aria-hidden={title !== i}>
            <p className="tag"><b>{two(i + 1)}</b><s />Chapter</p>
            <h2><Letters text={c.title} on={title === i} /></h2>
            {c.stats && <dl>{c.stats.map((x) => <div key={x.label}><dd>{x.value}</dd><dt>{x.label}</dt></div>)}</dl>}
          </section>
        ))}

        {WORKS.map((w, i) => (
          <section key={w.name} className={`block work${work === i ? ' on' : ''}`} aria-hidden={work !== i} style={{ '--c': w.color } as CSSProperties}>
            <p className="tag"><b>{two(i + 1)}</b><s />{w.stack}</p>
            <h2><Letters text={w.name} on={work === i} /></h2>
            <a href={w.href} target="_blank" rel="noreferrer" tabIndex={work === i ? 0 : -1}>View repo <Arrow /></a>
          </section>
        ))}

        {JOBS.map((j, i) => (
          <section key={j.company} className={`block work job${job === i ? ' on' : ''}`} aria-hidden={job !== i} style={{ '--c': j.color } as CSSProperties}>
            <p className="tag"><b>{j.period}</b>{j.now && <mark>Current</mark>}</p>
            <h2><Letters text={j.role} on={job === i} /></h2>
            <p className="at">{j.company}</p>
            <p className="tools">{j.tools}</p>
          </section>
        ))}

        <div className={`pins${view.callouts ? ' on' : ''}`} aria-hidden="true">{CALLOUTS.map((c, i) => <div key={c} ref={(el) => { pins.current[i] = el; }} className={i % 2 ? 'r' : 'l'} style={{ '--i': i } as CSSProperties}><i /><span>{c}</span></div>)}</div>

        <section className={`finale${view.finale ? ' on' : ''}`} aria-hidden={!view.finale}><p>{FINALE.kicker}</p><h2><Letters text={FINALE.lines[0]} on={view.finale} /> <em><Letters text={FINALE.lines[1]} on={view.finale} /></em></h2></section>

        <div className="cta">
          <a className="icon" href={PROFILE.githubUrl} target="_blank" rel="noreferrer" aria-label="GitHub"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.290 6.530 5.470 7.590.4.070.55-.17.55-.38 0-.19-.01-.82-.01-1.490-2.010.37-2.530-.49-2.690-.94-.09-.23-.48-.94-.82-1.130-.28-.15-.68-.52-.01-.53.63-.01 1.080.58 1.230.82.72 1.210 1.870.87 2.330.66.07-.52.28-.87.51-1.070-1.780-.2-3.640-.89-3.640-3.950 0-.87.31-1.590.82-2.150-.08-.2-.36-1.020.08-2.120 0 0 .67-.21 2.200.82a7.650 7.650 0 0 1 4 0c1.530-1.040 2.200-.82 2.200-.82.44 1.100.16 1.920.08 2.120.51.56.82 1.270.82 2.150 0 3.070-1.870 3.750-3.650 3.950.29.25.54.73.54 1.480 0 1.070-.01 1.930-.01 2.200 0 .21.15.46.55.38A8.010 8.010 0 0 0 16 8c0-4.420-3.580-8-8-8z" /></svg></a>
          <a href={`mailto:${PROFILE.email}`}>Email me</a>
          <a href={PROFILE.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <Arrow /></a>
        </div>

        <footer className={`end${view.footer ? ' on' : ''}`} aria-hidden={!view.footer}>
          <div className="row">
            <div><small>Open for collab · 2026</small><h2>Let’s build <em>something intelligent.</em></h2></div>
            <div className="links">
              <a className="mail" href={`mailto:${PROFILE.email}`}>{PROFILE.email}<span aria-hidden="true">→</span></a>
              <a className="solid" href={PROFILE.cvUrl} target="_blank" rel="noreferrer">Resume</a>
              <p><a href={PROFILE.githubUrl} target="_blank" rel="noreferrer">GitHub <Arrow /></a><a href={PROFILE.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <Arrow /></a></p>
            </div>
          </div>
          <div className="base"><span>© 2026 I Putu Andika Prasetya</span><button type="button" onClick={() => travel(0)}>Back to the start ↑</button></div>
        </footer>
      </main>

      <div className={`gate${open ? ' gone' : ''}`} role="status" aria-hidden={open}>
        {failed ? (
          <div className="ask"><p>This story needs WebGL, which is not available here.</p><a href={PROFILE.cvUrl} target="_blank" rel="noreferrer">Resume</a><a href={PROFILE.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn</a><a href={PROFILE.githubUrl} target="_blank" rel="noreferrer">GitHub</a><a href={`mailto:${PROFILE.email}`}>Email me</a></div>
        ) : (
          <>
            <p>Warming up the signal</p>
            <div className="wire"><i style={{ transform: `scaleX(${load})` }} /></div>
          </>
        )}
      </div>
      <div ref={cursor} className="cursor" aria-hidden="true"><b><Arrow /></b><i /></div>
    </div>
  );
}
