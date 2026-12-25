import { avatar, box, cached, COLORS, disc, NAMES, shadow, stamp, text, W, winnerOf } from '../engine.js';

export const COLS = 5;
export const ROWS = 6;
const HORIZONTAL = COLS * (ROWS + 1);
export const EDGES = HORIZONTAL + (COLS + 1) * ROWS;
const TURN = 15;

/** Edge endpoints in grid units: horizontal edges first, then vertical ones. */
export function ends(e) {
  if (e < HORIZONTAL) {
    const x = e % COLS;
    const y = Math.floor(e / COLS);
    return [x, y, x + 1, y];
  }
  const x = (e - HORIZONTAL) % (COLS + 1);
  const y = Math.floor((e - HORIZONTAL) / (COLS + 1));
  return [x, y, x, y + 1];
}
export function sides(b) {
  const x = b % COLS;
  const y = Math.floor(b / COLS);
  const v = HORIZONTAL + y * (COLS + 1) + x;
  return [y * COLS + x, (y + 1) * COLS + x, v, v + 1];
}
export const newState = (turn = 0) => ({ lines: Array(EDGES).fill(null), boxes: Array(COLS * ROWS).fill(null), turn });

/** Draws an edge. Returns the boxes it closed (the player moves again), or null if already taken. */
export function claim(s, e) {
  if (s.lines[e] !== null) return null;
  s.lines[e] = s.turn;
  const closed = s.boxes.map((_, b) => b).filter((b) => s.boxes[b] === null && sides(b).every((i) => s.lines[i] !== null));
  for (const b of closed) s.boxes[b] = s.turn;
  if (!closed.length) s.turn = 1 - s.turn;
  return closed;
}
export const count = (s, p) => s.boxes.filter((o) => o === p).length;
export const done = (s) => s.lines.every((v) => v !== null);

/** Nearest edge to a point in grid units, or -1 if it is too far from every edge (the middle of a box). */
export function nearest(x, y) {
  let best = -1;
  let d = 0.45;
  for (let e = 0; e < EDGES; e++) {
    const [ax, ay, bx, by] = ends(e);
    const q = Math.hypot(x - Math.max(ax, Math.min(bx, x)), y - Math.max(ay, Math.min(by, y)));
    if (q < d) { best = e; d = q; }
  }
  return best;
}

let opener = Math.random() < 0.5 ? 0 : 1;

const GROW = 0.12; // seconds a new line takes to reach the other dot
/** A sheet of graph paper pinned to a wooden board. Opaque: it is blitted without blending. */
const paper = (w, h) => (k) => {
  k.fillStyle = '#8a5a34';
  k.fillRect(0, 0, w, h);
  k.fillStyle = '#c28d4b';
  k.fillRect(0, 0, w, 2);
  k.fillStyle = '#1b1d3a';
  k.fillRect(5, 5, w - 10, h - 10);
  k.fillStyle = '#ffffff0d';
  for (let x = 20; x < w - 5; x += 15.5) k.fillRect(x, 5, 1, h - 10);
  for (let y = 20; y < h - 5; y += 15.5) k.fillRect(5, y, w - 10, 1);
};
const peg = (k) => {
  shadow(k, 10, 12.5, 7, 0.6);
  disc(k, 10, 10, 6.5, '#aab0d8');
  disc(k, 10, 9, 5.5, '#fff');
};

export default {
  id: 'dots',
  name: 'Dots and Boxes',
  icon: '🔲',
  rule: 'Close more boxes than your rival. A closed box gives another turn.',
  control: 'Touch near a line, slide to adjust, lift to draw it.',
  help: [
    'Take turns drawing one line between two dots. Touch near it, slide to adjust, lift to draw.',
    'Draw the fourth side of a box to own it, then you move again.',
    'Blue boxes show a circle 1, red boxes a square 2.',
    `After ${TURN} seconds a random line is drawn for you.`,
    'When every line is drawn, most boxes wins. 15 each is a draw. The starter alternates.',
  ],
  create(api) {
    const { H } = api;
    const c = Math.min(62, Math.floor((H - 96) / ROWS));
    const x0 = (W - COLS * c) / 2;
    const y0 = (H - ROWS * c) / 2;
    const s = newState(opener);
    opener = 1 - opener;
    let finger = null; // {id, e}
    let last = -1;
    let clock = TURN;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let now = 0; // for drawing only
    let drawnAt = 0;
    let owned = new Map(); // box -> when it was closed
    const age = (since, span) => (still ? 1 : Math.min(1, (now - since) / span));
    const pick = ({ x, y }) => {
      const e = nearest((x - x0) / c, (y - y0) / c);
      return e >= 0 && s.lines[e] === null ? e : -1;
    };
    function take(e) {
      const closed = claim(s, e);
      if (!closed) return;
      last = e;
      drawnAt = now;
      for (const b of closed) owned.set(b, now);
      finger = null;
      clock = TURN;
      api.sfx(closed.length ? 'good' : 'tap');
      for (const b of closed) {
        const at = [x0 + ((b % COLS) + 0.5) * c, y0 + (Math.floor(b / COLS) + 0.5) * c];
        api.burst(...at, COLORS[s.turn], 14);
        api.burst(...at, '#fff', 1, 'ring');
      }
      if (done(s)) api.end(winnerOf(count(s, 0), count(s, 1)), `Boxes ${count(s, 0)} to ${count(s, 1)}`);
    }
    return {
      // The newest finger wins, so one resting on the screen cannot lock the board.
      down(pt) { finger = { id: pt.id, e: pick(pt) }; },
      move(pt) { if (pt.id === finger?.id) finger.e = pick(pt); },
      up(pt) {
        if (pt.id !== finger?.id) return;
        const e = pt.cancelled ? -1 : pick(pt);
        finger = null;
        if (e >= 0) take(e);
      },
      update(dt) {
        now += dt;
        clock -= dt;
        if (clock <= 0 && !done(s)) {
          const free = s.lines.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
          take(free[Math.floor(Math.random() * free.length)]);
        }
        for (const p of [0, 1]) api.status(p, `${count(s, p)} boxes · ${s.turn === p ? `YOUR TURN ${Math.ceil(clock)}s` : 'wait'}`);
      },
      draw(g) {
        const w = COLS * c + 32;
        const h = ROWS * c + 32;
        g.imageSmoothingEnabled = false;
        stamp(g, 'dots-paper', W / 2, H / 2, w, h, paper(w, h), 0, true);
        g.imageSmoothingEnabled = true;
        s.boxes.forEach((o, b) => {
          if (o === null) return;
          const x = x0 + (b % COLS) * c;
          const y = y0 + Math.floor(b / COLS) * c;
          // A freshly closed box pops into place.
          const t = age(owned.get(b) ?? -1, 0.2);
          const grow = t < 1 ? 0.6 + 0.4 * t + Math.sin(t * Math.PI) * 0.2 : 1;
          const side = (c - 8) * grow;
          box(g, x + c / 2 - side / 2, y + c / 2 - side / 2, side, side, `${COLORS[o]}55`, 8);
          avatar(g, x + c / 2, y + c / 2, c * 0.22 * grow, o);
        });
        const line = (e, color, w, grow = 1, dy = 0) => {
          const [ax, ay, ex, ey] = ends(e);
          const bx = ax + (ex - ax) * grow;
          const by = ay + (ey - ay) * grow;
          g.strokeStyle = color;
          g.lineWidth = w;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(x0 + ax * c, y0 + ay * c + dy);
          g.lineTo(x0 + bx * c, y0 + by * c + dy);
          g.stroke();
        };
        const grow = age(drawnAt, GROW);
        s.lines.forEach((o, e) => {
          if (o === null) return line(e, '#ffffff1c', 3);
          const t = e === last ? grow : 1;
          line(e, '#0008', 7, t, 3);
          line(e, COLORS[o], 7, t);
        });
        if (last >= 0) line(last, '#fff', 2, grow);
        if (finger?.e >= 0) line(finger.e, '#ffe36b', 10);
        // One sprite for all 42 pegs: a lookup per peg would allocate its key every frame.
        const sprite = cached(g, 'dots-peg', 20, 20, peg);
        g.imageSmoothingEnabled = false;
        for (let x = 0; x <= COLS; x++) for (let y = 0; y <= ROWS; y++) g.drawImage(sprite, x0 + x * c - 10, y0 + y * c - 10, 20, 20);
        g.imageSmoothingEnabled = true;
        for (const p of [0, 1]) {
          g.save();
          if (p) {
            g.translate(W, H);
            g.rotate(Math.PI);
          }
          text(g, p === s.turn ? 'YOUR TURN' : `${NAMES[s.turn]} to draw`, W / 2, H - y0 / 2 + 6, 17, p === s.turn ? COLORS[p] : '#8890c0');
          g.restore();
        }
      },
    };
  },
};
