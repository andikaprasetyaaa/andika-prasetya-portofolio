import { useEffect, type RefObject } from 'react';

interface Options {
  root: RefObject<HTMLDivElement>;
  cursor: RefObject<HTMLDivElement>;
  /** Index of the project screen under the pointer, or -1 */
  hot: RefObject<number>;
  /** The pointer landed on a link, or clicked anywhere */
  drop: (x: number, y: number, click: boolean) => void;
}

const MAGNETS = '.cta a, .solid, .who, .sound';
const LETTERS = '.intro.on i, .block.on h2 i, .finale.on i';

/** Everything the overlay does in answer to the pointer: trailing cursor, magnetic buttons, title letters that ride the wave. */
export function usePointer({ root, cursor, hot, drop }: Options) {
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const tap = (e: PointerEvent) => drop(e.clientX, e.clientY, true);
      addEventListener('pointerdown', tap, { passive: true });
      return () => removeEventListener('pointerdown', tap);
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = cursor.current!, dot = el.querySelector('i')!, ring = el.querySelector('b')!;
    const pull = new Map<HTMLElement, [number, number]>();
    let x = -99, y = -99, rx = x, ry = y, size = 1, raf = 0, last = performance.now(), link: Element | null = null, lit: HTMLElement[] = [];

    const move = (e: PointerEvent) => {
      if (x < -50) { rx = e.clientX; ry = e.clientY; }
      x = e.clientX; y = e.clientY;
      el.dataset.on = '1';
      const over = (e.target as Element).closest?.('a, button') ?? null;
      if (over !== link) {
        link = over;
        if (over) {
          const r = over.getBoundingClientRect(), s = (over as HTMLElement).style;
          // the fill grows from where the pointer came in
          s.setProperty('--x', `${x - r.left}px`);
          s.setProperty('--y', `${y - r.top}px`);
          drop(r.left + r.width / 2, r.top + r.height / 2, false);
        }
      }
    };
    const press = (e: PointerEvent) => { drop(e.clientX, e.clientY, true); el.dataset.down = '1'; };
    const lift = () => { delete el.dataset.down; };
    const leave = () => { delete el.dataset.on; };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000), k = still ? 1 : 1 - Math.exp(-dt * 13);
      last = now;
      const work = (hot.current ?? -1) >= 0 && !link;
      root.current?.classList.toggle('hot', work);
      el.dataset.hot = work ? 'work' : link ? 'link' : '';
      const vx = x - rx, vy = y - ry;
      rx += vx * k; ry += vy * k;
      const speed = Math.min(0.42, Math.hypot(vx, vy) / 210), turn = Math.atan2(vy, vx);
      size += ((el.dataset.down ? 0.72 : work ? 2.1 : link ? 1.6 : 1) - size) * k;
      dot.style.transform = `translate(${x}px,${y}px)`;
      ring.style.transform = `translate(${rx.toFixed(1)}px,${ry.toFixed(1)}px) rotate(${turn.toFixed(3)}rad) scale(${(size * (1 + speed)).toFixed(3)},${(size * (1 - speed * 0.55)).toFixed(3)}) rotate(${(-turn).toFixed(3)}rad)`;
      if (still || !root.current) return;

      root.current.querySelectorAll<HTMLElement>(MAGNETS).forEach((m) => {
        const [px, py] = pull.get(m) ?? [0, 0], r = m.getBoundingClientRect();
        const cx = r.left + r.width / 2 - px, cy = r.top + r.height / 2 - py, near = Math.abs(x - cx) < r.width / 2 + 16 && Math.abs(y - cy) < r.height / 2 + 16;
        const nx = px + ((near ? (x - cx) * 0.22 : 0) - px) * k, ny = py + ((near ? (y - cy) * 0.34 : 0) - py) * k;
        if (Math.abs(nx) + Math.abs(ny) < 0.05) { if (px || py) { m.style.translate = ''; pull.delete(m); } return; }
        pull.set(m, [nx, ny]);
        m.style.translate = `${nx.toFixed(2)}px ${ny.toFixed(2)}px`;
      });

      const next: HTMLElement[] = [];
      root.current.querySelectorAll<HTMLElement>(LETTERS).forEach((c) => {
        const r = c.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2), f = Math.exp(-(dx * dx) / 5200 - (dy * dy) / 3800);
        const was = Number(c.style.getPropertyValue('--w')) || 0, w = was + (f - was) * k;
        if (w > 0.01) { c.style.setProperty('--w', w.toFixed(3)); next.push(c); } else if (was) c.style.removeProperty('--w');
      });
      lit.forEach((c) => { if (!next.includes(c)) c.style.removeProperty('--w'); });
      lit = next;
    };

    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', press, { passive: true });
    addEventListener('pointerup', lift, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move); removeEventListener('pointerdown', press); removeEventListener('pointerup', lift);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
    // the refs are stable and `drop` only reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
