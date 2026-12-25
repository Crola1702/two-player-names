import { avatar, box, COLORS, NAMES, stamp, text, winnerOf } from '../engine.js';

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** Returns the winning line or null. */
export const winLine = (b) => LINES.find(([a, c, d]) => b[a] !== null && b[a] === b[c] && b[a] === b[d]) || null;

const DRAW_ON = 0.2; // seconds a fresh mark takes to appear

/** Outline of a mark in a cell of size c centred on x, y, drawn up to t (0..1). */
function markPath(g, x, y, cross, c, t) {
  g.beginPath();
  if (!cross) return g.arc(x, y, c / 2 - 25, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2);
  const d = c / 2 - 24;
  for (const [i, s] of [1, -1].entries()) {
    const u = Math.min(1, t * 2 - i);
    if (u <= 0) return;
    g.moveTo(x - d * s, y - d);
    g.lineTo(x + d * s * (2 * u - 1), y - d + 2 * d * u);
  }
}
/** A thick token lying in its cell: soft shadow, dark side, face and a light edge. */
const token = (p, c) => (k) => {
  k.translate(c / 2, c / 2);
  k.lineCap = 'round';
  for (const [dy, width, color] of [[7, 16, '#0005'], [3.5, 14, COLORS[p]], [3.5, 14, '#0007'], [0, 14, COLORS[p]], [-2.5, 4, '#ffffff59']]) {
    k.lineWidth = width;
    k.strokeStyle = color;
    markPath(k, 0, dy, p, c, 1);
    k.stroke();
  }
};

/**
 * Nine carved cells in a wooden frame. Built from strips around the cells, so no large area is filled
 * twice: that, and wide rounded strokes, are what cost frame time.
 */
function board3x3(g, x, y, S, rim) {
  const c = S / 3;
  const strips = (color, w, ...rects) => {
    g.fillStyle = color;
    for (const r of rects) g.fillRect(...r);
  };
  const out = S + rim * 2;
  strips('#7a5030', rim, [x - rim, y - rim, out, rim], [x - rim, y + S, out, rim], [x - rim, y, rim, S], [x + S, y, rim, S]);
  if (rim > 3) strips('#c28d4b', 2, [x - rim, y - rim, out, 2], [x - rim, y - rim, 2, out], [x - rim, y + S + rim - 2, out, 2], [x + S + rim - 2, y - rim, 2, out]);
  // The grooves between the cells.
  for (let i = 0; i <= 3; i++) {
    const at = i * c - (i ? 4 : 0);
    const thick = i === 0 || i === 3 ? 4 : 8;
    strips('#0b0c1a', thick, [x + at, y, thick, S], [x, y + at, S, thick]);
  }
  for (let i = 0; i < 9; i++) {
    const cx = x + (i % 3) * c + 4;
    const cy = y + Math.floor(i / 3) * c + 4;
    box(g, cx, cy, c - 8, c - 8, '#2a2f5e', 8);
    g.fillStyle = '#4a4f86'; // light lower lip
    g.fillRect(cx + 8, cy + c - 10, c - 24, 2);
  }
}

export default {
  id: 'tictactoe',
  name: 'Tic Tac Toe',
  icon: '❌',
  rule: 'Three in a row wins the round. First to 3, at most 5 rounds.',
  control: 'Blue draws O, red draws X. Tap a square on your turn.',
  help: [
    'Blue is O, red is X. Tap a square on your turn.',
    'Three in a row wins the round. A full board is a drawn round.',
    'The starter alternates. After 10 seconds idle a random square is played.',
    'First to 3 rounds, at most 5. Then most rounds wins, or it is a draw.',
  ],
  create(api) {
    const { W, H } = api;
    const S = 312;
    const x0 = (W - S) / 2;
    const y0 = (H - S) / 2;
    const c = S / 3;
    const score = [0, 0];
    let round = 0;
    let starter = Math.random() < 0.5 ? 0 : 1;
    let turn = starter;
    let board = Array(9).fill(null);
    let line = null;
    let wait = 0;
    let clock = 10;
    let message = '';
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let now = 0; // for drawing only
    const born = Array(9).fill(null);
    let wonAt = null;
    const centre = (i) => [x0 + ((i % 3) + 0.5) * c, y0 + (Math.floor(i / 3) + 0.5) * c];
    const age = (since, span) => (still ? 1 : Math.min(1, (now - since) / span));
    function place(i) {
      if (wait > 0 || board[i] !== null) return;
      board[i] = turn;
      api.sfx('tap');
      api.burst(x0 + ((i % 3) + 0.5) * c, y0 + (Math.floor(i / 3) + 0.5) * c, COLORS[turn], 8);
      line = winLine(board);
      if (line) {
        score[turn]++;
        message = `${NAMES[turn]} takes it`;
        wait = 1.3;
        api.sfx('good');
        for (const k of line) api.burst(...centre(k), '#fff', 1, 'ring');
      } else if (board.every((v) => v !== null)) {
        message = 'Round drawn';
        wait = 1.3;
      } else turn = 1 - turn;
      clock = 10;
    }
    return {
      down({ x, y }) {
        const cx = Math.floor((x - x0) / c);
        const cy = Math.floor((y - y0) / c);
        if (cx >= 0 && cx < 3 && cy >= 0 && cy < 3) place(cy * 3 + cx);
      },
      update(dt) {
        now += dt;
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            round++;
            if (Math.max(...score) >= 3 || round >= 5) return api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            starter = 1 - starter;
            turn = starter;
            board = Array(9).fill(null);
            line = null;
            message = '';
            clock = 10;
          }
        } else {
          clock -= dt;
          // Idle turns play a random square so the match always ends.
          if (clock <= 0) {
            const free = board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
            place(free[Math.floor(Math.random() * free.length)]);
          }
        }
        for (const p of [0, 1]) api.status(p, `${p ? 'X' : 'O'} · ${score[p]} won · ${message || (turn === p ? `YOUR TURN ${Math.ceil(clock)}s` : 'wait')}`);
      },
      draw(g) {
        board3x3(g, x0, y0, S, Math.max(0, Math.min(10, y0 - 24)));
        for (let i = 0; i < 9; i++) {
          const [x, y] = centre(i);
          if (line?.includes(i)) box(g, x - c / 2 + 4, y - c / 2 + 4, c - 8, c - 8, '#ffe36b40', 14);
          if (board[i] === null) {
            born[i] = null;
            continue;
          }
          born[i] ??= now;
          const t = age(born[i], DRAW_ON);
          if (t === 1) {
            // The art maps 1:1 onto the screen, where filtering shows nothing and costs a lot.
            g.imageSmoothingEnabled = false;
            stamp(g, `tictactoe-mark|${board[i]}`, x, y, c, c, token(board[i], c));
            g.imageSmoothingEnabled = true;
            continue;
          }
          g.lineCap = 'round';
          g.lineWidth = 14;
          g.strokeStyle = COLORS[board[i]];
          markPath(g, x, y, board[i], c, t);
          g.stroke();
        }
        if (!line) wonAt = null;
        else {
          wonAt ??= now;
          const [ax, ay] = centre(line[0]);
          const [bx, by] = centre(line[2]);
          const t = age(wonAt, 0.25);
          const ux = (bx - ax) * 0.14;
          const uy = (by - ay) * 0.14;
          g.lineCap = 'round';
          for (const [width, color] of [[13, '#0009'], [7, '#ffe36b']]) {
            g.lineWidth = width;
            g.strokeStyle = color;
            g.beginPath();
            g.moveTo(ax - ux, ay - uy);
            g.lineTo(ax - ux + (bx - ax + ux * 2) * t, ay - uy + (by - ay + uy * 2) * t);
            g.stroke();
          }
        }
        // Turn marker on the side of the player who moves.
        const edge = (H - S) / 2;
        const msg = message || 'YOUR TURN';
        if (edge <= 16) return;
        const size = Math.min(20, edge - 8);
        const h = Math.min(40, edge - 2);
        g.save();
        g.translate(W / 2, turn ? edge / 2 : H - edge / 2);
        if (turn) g.rotate(Math.PI);
        box(g, -106, -h / 2, 212, h, '#000c', h / 2);
        // A drawn round belongs to nobody.
        if (line || !message) avatar(g, -82, 0, Math.min(12, h / 2 - 4), turn);
        text(g, msg, line || !message ? 12 : 0, 1, size, line || !message ? COLORS[turn] : '#fff');
        g.restore();
      },
    };
  },
};
