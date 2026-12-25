// Shared by the turn-based side-view games: the scene turns to face whoever plays, so both see
// gravity pulling towards themselves, and aiming is a pull-back drag anywhere.
import { avatar, box, clamp, COLORS, disc, NAMES, stamp, text } from '../engine.js';

export const TURN = 20;

/** Pull-back from a drag in the viewer's frame: unit direction (y grows downwards) and power 0..1. */
export function pull({ sx, sy, x, y }) {
  const len = Math.hypot(sx - x, sy - y);
  return { dx: (sx - x) / (len || 1), dy: (sy - y) / (len || 1), power: clamp((len - 12) / 110, 0, 1) };
}

export function turnView(W, H, first) {
  let from = first;
  let to = first;
  let k = 1;
  let drag = null;
  const local = (e) => (to ? { x: W - e.x, y: H - e.y } : { x: e.x, y: e.y });
  return {
    turnTo(p) {
      drag = null;
      if (p === to) return;
      from = to;
      to = p;
      k = 0;
    },
    tick(dt) { k = Math.min(1, k + dt / 0.7); },
    get ready() { return k >= 1; },
    /** Whose picture to draw: it swaps halfway through the turn-around. */
    get side() { return k < 0.5 ? from : to; },
    cancel() { drag = null; },
    down(e) {
      if (k < 1 || drag) return;
      const q = local(e);
      drag = { id: e.id, sx: q.x, sy: q.y, ...q };
    },
    move(e) {
      if (drag?.id === e.id) Object.assign(drag, local(e));
    },
    /** Returns the shot on release, or null (too short or cancelled). */
    up(e) {
      if (drag?.id !== e.id) return null;
      const shot = e.cancelled ? null : pull(drag);
      drag = null;
      return shot?.power > 0 ? shot : null;
    },
    aim() {
      const a = drag && pull(drag);
      return a?.power > 0 ? a : null;
    },
    draw(g, paint) {
      g.save();
      g.translate(W / 2, H / 2);
      g.rotate((from + (to - from) * (0.5 - 0.5 * Math.cos(Math.PI * k))) * Math.PI);
      g.translate(-W / 2, -H / 2);
      paint(k < 0.5 ? from : to);
      g.restore();
    },
  };
}

/** Dotted start of the flight (wind left out on purpose) plus a power bar. */
export function drawAim(g, x, y, vx, vy, gravity, power, barY = y + 30) {
  for (let i = 1; i <= 7; i++) {
    const t = i * 0.055;
    disc(g, x + vx * t, y + vy * t + (gravity * t * t) / 2, 4.5 - i * 0.35, '#fff');
  }
  box(g, x - 25, barY, 50, 8, '#000a', 3);
  box(g, x - 25, barY, 50 * power, 8, power > 0.75 ? '#ff6b5e' : '#ffe36b', 3);
}

export function drawWind(g, x, y, wind, max) {
  box(g, x - 62, y - 15, 124, 30, '#0009', 8);
  const n = Math.round(Math.abs(wind / max) * 4);
  const arrows = n ? (wind > 0 ? '▶' : '◀').repeat(n) : 'calm';
  text(g, `WIND ${arrows}`, x, y + 1, 14, n ? '#bfe6ff' : '#fff');
}

/** One ridge of rolling hills down to a little below y; offset scrolls it. */
export function hills(g, W, y, offset, color, amp, wave) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-30, y + 40);
  for (let x = -30; x <= W + 30; x += 18) {
    g.lineTo(x, y - amp * (1.4 + Math.sin((x + offset) / wave) + 0.4 * Math.sin((x + offset) / (wave * 0.43))));
  }
  g.lineTo(W + 30, y + 40);
  g.fill();
}

const puffs = (c) => {
  for (const [color, dy] of [['#d5ecfb', 3], ['#ffffffee', 0]]) {
    for (const [x, y, r] of [[22, 24, 13], [40, 18, 17], [58, 25, 12]]) disc(c, x, y + dy, r, color);
    box(c, 22, 22 + dy, 36, 15, color, 7);
  }
};
export const cloud = (g, x, y) => stamp(g, 'ballistics-cloud', x, y, 80, 44, puffs);

/** Turn label and result of the last shot, upright in the current view. */
export function banner(g, W, y, p, clock, message) {
  box(g, W / 2 - 105, y - 17, 210, 34, '#000b', 10);
  avatar(g, W / 2 - 87, y, 10, p);
  text(g, message || `${NAMES[p]} shoots · ${Math.max(0, Math.ceil(clock))}s`, W / 2 + 12, y + 1, 15, message ? '#ffe36b' : COLORS[p]);
}
