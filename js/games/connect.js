import { box, COLORS, disc, NAMES, text, W, winnerOf } from '../engine.js';

export const LANES = 7;
export const DEPTH = 6;
const WINS = 2;
const ROUNDS = 3;

/** lanes[l][d] is 0 or 1, filled from depth 0. Returns the four winning [l, d] cells or null. */
export function fourInRow(lanes) {
  for (let l = 0; l < LANES; l++) {
    for (let d = 0; d < DEPTH; d++) {
      const p = lanes[l][d];
      if (p === undefined) continue;
      for (const [dl, dd] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const cells = [0, 1, 2, 3].map((i) => [l + dl * i, d + dd * i]);
        if (cells.every(([a, b]) => lanes[a]?.[b] === p)) return cells;
      }
    }
  }
  return null;
}

export default {
  id: 'connect',
  name: 'Connect Four',
  icon: '🔴',
  rule: 'Line up four discs. Gravity pulls SIDEWAYS, towards the yellow wall.',
  control: 'Take turns tapping a row. First to 2 rounds.',
  help: [
    'Line up four of your discs: across, up and down, or diagonally.',
    'Gravity pulls sideways, towards the yellow wall, so both players read the board the same way.',
    'Take turns: tap any row and your disc slides to the far end of it.',
    'After 12 seconds without a tap a disc is dropped at random.',
    'A full board is a drawn round. The starter alternates.',
    `First to ${WINS} rounds, at most ${ROUNDS}. Then most rounds wins, or it is a draw.`,
  ],
  create(api) {
    const { H } = api;
    const c = Math.min(52, (H - 70) / LANES);
    const x0 = (W - DEPTH * c) / 2;
    const y0 = (H - LANES * c) / 2;
    const at = (l, d) => [x0 + (d + 0.5) * c, y0 + (l + 0.5) * c];
    const score = [0, 0];
    let round = 0;
    let starter = Math.random() < 0.5 ? 0 : 1;
    let turn = starter;
    let lanes;
    let line;
    let slide;
    let clock;
    let wait = 0;
    let message = '';
    const reset = () => {
      lanes = Array.from({ length: LANES }, () => []);
      line = null;
      slide = null;
      clock = 12;
      message = '';
      turn = starter;
    };
    reset();
    function drop(l) {
      if (wait > 0 || slide || !lanes[l] || lanes[l].length >= DEPTH) return;
      lanes[l].push(turn);
      slide = { l, d: lanes[l].length - 1, x: x0 + (DEPTH + 0.5) * c };
      api.sfx('tap');
    }
    function landed() {
      slide = null;
      line = fourInRow(lanes);
      if (line) {
        score[turn]++;
        message = `${NAMES[turn]} takes it`;
        wait = 1.8;
        api.sfx('good');
        for (const [l, d] of line) api.burst(...at(l, d), COLORS[turn], 8);
      } else if (lanes.every((l) => l.length === DEPTH)) {
        message = 'Board full';
        wait = 1.8;
      } else turn = 1 - turn;
      clock = 12;
    }
    return {
      down({ y }) { drop(Math.floor((y - y0) / c)); },
      update(dt) {
        if (slide) {
          slide.x -= 900 * dt;
          if (slide.x <= at(slide.l, slide.d)[0]) landed();
        } else if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            round++;
            if (Math.max(...score) >= WINS || round >= ROUNDS) return api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            starter = 1 - starter;
            reset();
          }
        } else {
          clock -= dt;
          if (clock <= 0) {
            const free = lanes.map((l, i) => (l.length < DEPTH ? i : -1)).filter((i) => i >= 0);
            drop(free[Math.floor(Math.random() * free.length)]);
          }
        }
        for (const p of [0, 1]) api.status(p, `${p ? '■' : '●'} discs · ${score[p]} won · ${message || (turn === p ? `YOUR TURN ${Math.ceil(clock)}s` : 'wait')}`);
      },
      draw(g) {
        box(g, x0 - 6, y0 - 6, DEPTH * c + 12, LANES * c + 12, '#2c3380', 12);
        box(g, x0 - 16, y0 - 6, 10, LANES * c + 12, '#ffe36b', 4);
        const piece = (x, y, p) => {
          disc(g, x, y, c * 0.4, COLORS[p]);
          if (p) box(g, x - 7, y - 7, 14, 14, '#fff', 2);
          else disc(g, x, y, 8, '#fff');
        };
        for (let l = 0; l < LANES; l++) {
          for (let d = 0; d < DEPTH; d++) {
            const [x, y] = at(l, d);
            disc(g, x, y, c * 0.42, '#0d0e22');
            const p = lanes[l][d];
            if (p !== undefined && !(slide?.l === l && slide.d === d)) piece(x, y, p);
          }
          text(g, '◀', x0 + DEPTH * c + 14, at(l, 0)[1], 12, '#ffffff66');
        }
        if (slide) piece(slide.x, at(slide.l, 0)[1], lanes[slide.l][slide.d]);
        if (line) {
          g.strokeStyle = '#ffe36b';
          g.lineWidth = 5;
          for (const [l, d] of line) {
            g.beginPath();
            g.arc(...at(l, d), c * 0.42, 0, 7);
            g.stroke();
          }
        }
        const msg = message || 'YOUR TURN';
        text(g, msg, W / 2, turn ? y0 / 2 : H - y0 / 2, 18, COLORS[turn], turn ? Math.PI : 0);
      },
    };
  },
};
