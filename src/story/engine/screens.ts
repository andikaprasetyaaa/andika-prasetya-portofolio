import type { Emblem } from '../content';
import { mulberry32 } from '../../lib/math';

/* The lit wall behind each project's emblem: one quiet, moving motif in the project's colour. */

type Ctx = CanvasRenderingContext2D;
export const SCREEN_W = 1024;
export const SCREEN_H = 600;
const CX = SCREEN_W / 2, CY = SCREEN_H / 2, TAU = Math.PI * 2;

const rnd = mulberry32(12);
const ROWS = Array.from({ length: 66 }, () => 0.5 + rnd() * 0.5);
const DOTS = Array.from({ length: 46 }, () => ({ x: rnd() * SCREEN_W, y: rnd() * SCREEN_H, r: 1.5 + rnd() * 3, o: rnd() * TAU }));

const MOTIF: Partial<Record<Emblem, (c: Ctx, t: number) => void>> = {
  // the octagon, echoing outwards, with loose facts around it
  octagon: (c, t) => {
    for (let k = 0; k < 9; k++) {
      const R = ((k + (t * 0.16) % 1) / 9) * 760 + 60;
      c.globalAlpha = 0.34 * Math.min(1, R / 260) * (1 - R / 900); c.lineWidth = 2; c.beginPath();
      for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 8) * TAU; c.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R * 0.92); }
      c.stroke();
    }
    DOTS.forEach((d) => { c.globalAlpha = 0.25 + 0.3 * Math.sin(t * 1.5 + d.o) ** 2; c.beginPath(); c.arc(d.x, d.y, d.r, 0, 7); c.fill(); });
  },
  // columns of text, rolling past
  paper: (c, t) => {
    for (let col = 0; col < 6; col++) for (let i = 0; i < 11; i++) {
      const y = ((i * 62 + (col % 2 ? -1 : 1) * t * 16) % 682 + 682) % 682 - 40;
      c.globalAlpha = (i + col) % 7 === 0 ? 0.5 : 0.15;
      c.beginPath(); c.roundRect(34 + col * 164, y, 136 * ROWS[col * 11 + i], 14, 7); c.fill();
    }
  },
  // a voice
  companion: (c, t) => {
    for (let k = 0; k < 8; k++) { const R = ((k + (t * 0.3) % 1) / 8) * 680 + 40; c.globalAlpha = 0.3 * (1 - R / 760); c.lineWidth = 2.5; c.beginPath(); c.arc(CX, CY, R, 0, 7); c.stroke(); }
    for (let i = 0; i < 74; i++) { const h = Math.abs(Math.sin(i * 0.5 + t * 4) * Math.sin(i * 0.13 - t * 1.4)) * 96 + 6; c.globalAlpha = 0.38; c.beginPath(); c.roundRect(20 + i * 13.4, CY - h / 2, 5, h, 2.5); c.fill(); }
  },
  // cloth on the loom
  garment: (c, t) => {
    c.lineCap = 'round';
    for (let i = -8; i < 22; i++) {
      const x = i * 62;
      c.globalAlpha = 0.16; c.lineWidth = 2; c.setLineDash([]); c.beginPath(); c.moveTo(x, SCREEN_H); c.lineTo(x + 420, 0); c.stroke();
      c.globalAlpha = i % 3 === 0 ? 0.6 : 0.26; c.lineWidth = 4; c.setLineDash([20, 15]); c.lineDashOffset = (i % 2 ? 1 : -1) * t * 26; c.beginPath(); c.moveTo(x + 26, SCREEN_H); c.lineTo(x + 446, 0); c.stroke();
    }
    c.setLineDash([]);
  },
};

export function drawScreen(c: Ctx, emblem: Emblem, color: string, t: number) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  const g = c.createRadialGradient(CX, CY * 0.92, 20, CX, CY, 640);
  g.addColorStop(0, `color-mix(in srgb, ${color} 86%, white)`);
  g.addColorStop(0.32, color);
  g.addColorStop(0.72, `color-mix(in srgb, ${color} 34%, #050308)`);
  g.addColorStop(1, '#050308');
  c.fillStyle = g;
  c.fillRect(0, 0, SCREEN_W, SCREEN_H);
  c.strokeStyle = c.fillStyle = '#ffffff';
  MOTIF[emblem]?.(c, t);
  // the emblem's soft shadow on the wall
  c.globalAlpha = 1;
  const s = c.createRadialGradient(CX + 14, CY + 34, 30, CX + 14, CY + 34, 270);
  s.addColorStop(0, 'rgba(4,2,8,.66)');
  s.addColorStop(0.55, 'rgba(4,2,8,.34)');
  s.addColorStop(1, 'transparent');
  c.fillStyle = s;
  c.fillRect(0, 0, SCREEN_W, SCREEN_H);
}
