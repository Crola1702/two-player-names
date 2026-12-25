import { box, COLORS, disc, NAMES, shadow, stamp, text, W } from '../engine.js';

export const QUIET = 80; // turns in total without a capture or a man move: 40 each
const TURN = 30;
const key = (s) => `${s.turn}${s.b.map((q) => (q ? (q.p ? 'r' : 'b') + (q.k ? 'k' : 'm') : '.')).join('')}`;

export function newState(turn = 0) {
  const b = Array.from({ length: 64 }, (_, i) => {
    const y = i >> 3;
    return ((i % 8) + y) % 2 && (y < 3 || y > 4) ? { p: y < 3 ? 1 : 0, k: false } : null;
  });
  const s = { b, turn, quiet: 0, chain: null, fresh: false, seen: new Map() };
  s.seen.set(key(s), 1);
  return s;
}

function movesOf(s, from, jumps) {
  const { p, k } = s.b[from];
  const x = from % 8;
  const y = from >> 3;
  const out = [];
  for (const dy of k ? [-1, 1] : [p ? 1 : -1]) {
    for (const dx of [-1, 1]) {
      const step = jumps ? 2 : 1;
      const tx = x + dx * step;
      const ty = y + dy * step;
      if (tx < 0 || tx > 7 || ty < 0 || ty > 7 || s.b[ty * 8 + tx]) continue;
      const cap = jumps ? (y + dy) * 8 + x + dx : null;
      if (jumps && !(s.b[cap] && s.b[cap].p !== p)) continue;
      out.push({ from, to: ty * 8 + tx, cap });
    }
  }
  return out;
}

/** Legal single steps for the player to move. Captures are mandatory and a chain must continue with the same piece. */
export function legal(s) {
  const mine = s.chain !== null ? [s.chain] : s.b.map((q, i) => (q?.p === s.turn ? i : -1)).filter((i) => i >= 0);
  const jumps = mine.flatMap((i) => movesOf(s, i, true));
  return jumps.length || s.chain !== null ? jumps : mine.flatMap((i) => movesOf(s, i, false));
}

export function play(s, { from, to, cap }) {
  const piece = s.b[from];
  if (s.chain === null) s.fresh = false;
  if (cap !== null || !piece.k) s.fresh = true; // irreversible
  s.b[from] = null;
  s.b[to] = piece;
  if (cap !== null) s.b[cap] = null;
  const crowned = !piece.k && to >> 3 === (piece.p ? 7 : 0);
  if (crowned) piece.k = true;
  s.chain = cap !== null && !crowned && movesOf(s, to, true).length ? to : null;
  if (s.chain !== null) return;
  s.turn = 1 - s.turn;
  s.quiet = s.fresh ? 0 : s.quiet + 1;
  if (s.fresh) s.seen.clear();
  s.seen.set(key(s), (s.seen.get(key(s)) || 0) + 1);
}

/** null while running, else {winner, why}. */
export function result(s) {
  if (s.chain !== null) return null;
  if (!legal(s).length) return { winner: 1 - s.turn, why: s.b.some((q) => q?.p === s.turn) ? `${NAMES[s.turn]} cannot move` : `${NAMES[s.turn]} has no pieces left` };
  if ((s.seen.get(key(s)) || 0) >= 3) return { winner: -1, why: 'Same position three times' };
  if (s.quiet >= QUIET) return { winner: -1, why: '40 moves each without progress' };
  return null;
}

let opener = Math.random() < 0.5 ? 0 : 1;

const SLIDE = 0.15; // seconds a moved piece is on its way
const dark = (i) => ((i % 8) + (i >> 3)) % 2;

/** Wooden frame and squares. Opaque: it is blitted without blending. */
const wooden = (c) => (k) => {
  const side = 8 * c + 8;
  k.fillStyle = '#8a5a34';
  k.fillRect(0, 0, side, side);
  k.fillStyle = '#c28d4b';
  k.fillRect(0, 0, side, 1.5);
  k.fillRect(0, 0, 1.5, side);
  for (let i = 0; i < 64; i++) {
    const x = 4 + (i % 8) * c;
    const y = 4 + (i >> 3) * c;
    k.fillStyle = dark(i) ? '#2a2f5e' : '#cfb98d';
    k.fillRect(x, y, c, c);
    k.fillStyle = dark(i) ? '#0004' : '#8a5a2b22';
    k.fillRect(x, y + (dark(i) ? 0 : c * 0.55), c, dark(i) ? 2 : 1);
  }
};
/** A thick piece of side c, seen by its owner: dark flank below, ring on top, crown for a king. */
const piece = (p, king, c) => (k) => {
  const r = c * 0.38;
  k.translate(c / 2, c / 2);
  if (p) k.rotate(Math.PI);
  const shape = (dy, size) => {
    k.beginPath();
    if (p) k.roundRect(-size * 0.95, dy - size * 0.95, size * 1.9, size * 1.9, size * 0.4);
    else k.arc(0, dy, size, 0, 7);
  };
  shadow(k, 0, 3, r, 0.5);
  shape(2, r);
  k.fillStyle = COLORS[p];
  k.fill();
  k.fillStyle = '#0006';
  k.fill();
  shape(-2, r);
  k.fillStyle = COLORS[p];
  k.fill();
  k.lineWidth = 2;
  k.strokeStyle = '#fff';
  k.stroke();
  shape(-2, r * 0.62);
  k.lineWidth = 1.5;
  k.strokeStyle = '#ffffff66';
  k.stroke();
  if (!king) return;
  const s = r * 0.66;
  k.beginPath();
  for (const [x, y] of [[-1, 0.55], [-1, -0.55], [-0.45, 0], [0, -0.75], [0.45, 0], [1, -0.55], [1, 0.55]]) k.lineTo(x * s, y * s - 2);
  k.closePath();
  k.fillStyle = '#ffe36b';
  k.fill();
  k.lineWidth = 1.5;
  k.strokeStyle = '#4a3000';
  k.stroke();
};

export default {
  id: 'checkers',
  name: 'Checkers',
  icon: '🏁',
  rule: 'English draughts. Jump every rival piece, or leave them no move.',
  control: 'Tap one of your marked pieces, then a marked square.',
  help: [
    'Tap one of your marked pieces, then a marked square. Blue moves up, red moves down.',
    'If you can capture you must, and you keep jumping with the same piece while it can.',
    'Reach the far row to be crowned, which ends the turn. Kings step and jump one square any way.',
    'A player with no move loses. Three times the same position is a draw.',
    '40 moves each without a capture or a man moving is a draw. The starter alternates.',
    `After ${TURN} seconds a random legal move is played.`,
  ],
  create(api) {
    const { H } = api;
    const c = Math.min(44, Math.floor((H - 90) / 8));
    const x0 = (W - 8 * c) / 2;
    const y0 = (H - 8 * c) / 2;
    const s = newState(opener);
    opener = 1 - opener;
    let picked = null;
    let clock = TURN;
    let over = false;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let now = 0; // for drawing only
    let slide = null; // the last move, to draw the piece on its way
    const at = (i) => [x0 + ((i % 8) + 0.5) * c, y0 + ((i >> 3) + 0.5) * c];
    function step(m) {
      const turn = s.turn;
      play(s, m);
      slide = { to: m.to, from: at(m.from), start: now };
      api.sfx(m.cap === null ? 'tap' : 'hit');
      if (m.cap !== null) api.burst(...at(m.cap), COLORS[1 - turn], 14);
      picked = s.chain;
      if (s.turn !== turn) clock = TURN;
      const r = result(s);
      if (r) {
        over = true;
        api.end(r.winner, r.why);
      }
    }
    return {
      down({ x, y }) {
        const cx = Math.floor((x - x0) / c);
        const cy = Math.floor((y - y0) / c);
        if (over || cx < 0 || cx > 7 || cy < 0 || cy > 7) return;
        const i = cy * 8 + cx;
        const moves = legal(s);
        const m = moves.find((v) => v.from === picked && v.to === i);
        if (m) step(m);
        else if (moves.some((v) => v.from === i)) {
          picked = i;
          api.sfx('tap');
        }
      },
      update(dt) {
        now += dt;
        clock -= dt;
        if (clock <= 0) {
          const moves = legal(s);
          step(moves[Math.floor(Math.random() * moves.length)]);
        }
        for (const p of [0, 1]) api.status(p, `${s.b.filter((q) => q?.p === p).length} pieces · ${s.turn === p ? `YOUR TURN ${Math.ceil(clock)}s` : 'wait'}`);
      },
      draw(g) {
        const moves = over ? [] : legal(s);
        // The art maps 1:1 onto the screen, where filtering shows nothing and costs a lot.
        g.imageSmoothingEnabled = false;
        stamp(g, 'checkers-board', x0 + 4 * c, y0 + 4 * c, 8 * c + 8, 8 * c + 8, wooden(c), 0, true);
        if (picked !== null && !over) box(g, x0 + (picked % 8) * c, y0 + (picked >> 3) * c, c, c, '#ffe36b55', 0);
        for (let i = 0; i < 64; i++) {
          const q = s.b[i];
          if (!q) continue;
          let [x, y] = at(i);
          if (slide?.to === i && !still && now - slide.start < SLIDE) {
            const left = 1 - (now - slide.start) / SLIDE;
            x += (slide.from[0] - x) * left;
            y += (slide.from[1] - y) * left;
          }
          stamp(g, `checkers-piece|${q.p}|${q.k ? 1 : 0}`, x, y, c, c, piece(q.p, q.k, c));
          if (moves.some((m) => m.from === i)) {
            g.strokeStyle = '#ffe36b';
            g.lineWidth = 3;
            g.beginPath();
            g.arc(x, y, c * 0.47, 0, 7);
            g.stroke();
          }
        }
        g.imageSmoothingEnabled = true;
        for (const m of moves) {
          if (m.from !== picked) continue;
          disc(g, ...at(m.to), c * 0.17, '#ffe36b');
        }
        const must = moves[0]?.cap != null;
        const msg = s.chain !== null ? 'KEEP JUMPING' : must ? 'YOU MUST CAPTURE' : 'YOUR TURN';
        for (const p of [0, 1]) {
          g.save();
          if (p) {
            g.translate(W, H);
            g.rotate(Math.PI);
          }
          text(g, p === s.turn ? msg : `${NAMES[s.turn]} to move`, W / 2, H - y0 / 2, 18, p === s.turn ? COLORS[p] : '#8890c0');
          g.restore();
        }
      },
    };
  },
};
