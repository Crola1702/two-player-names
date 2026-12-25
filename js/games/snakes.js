import { avatar, box, COLORS, NAMES, text, W, winnerOf } from '../engine.js';

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
const CELL = 12;

/** Buffers up to two turns. Reversing or repeating the last planned direction is ignored. */
export function queueTurn(s, d) {
  const last = s.queue.at(-1) ?? s.dir;
  if (d === last || d === (last + 2) % 4 || s.queue.length >= 2) return false;
  s.queue.push(d);
  return true;
}

/** Moves every snake one cell at the same time. Returns who crashed. */
export function crawl(board, cols, rows, snakes) {
  const next = snakes.map((s) => {
    if (s.queue.length) s.dir = s.queue.shift();
    return [s.x + DIRS[s.dir][0], s.y + DIRS[s.dir][1]];
  });
  const meet = next[0][0] === next[1][0] && next[0][1] === next[1][1];
  const dead = next.map(([x, y]) => meet || x < 0 || y < 0 || x >= cols || y >= rows || !!board[y * cols + x]);
  snakes.forEach((s, p) => {
    if (dead[p]) return;
    [s.x, s.y] = next[p];
    board[s.y * cols + s.x] = p + 1;
  });
  return dead;
}

export default {
  id: 'snakes',
  name: 'Light Snakes',
  icon: '🐍',
  rule: 'Do not crash into a wall or a trail. First to 3 rounds.',
  control: 'Point the joystick: up, down, left or right.',
  help: [
    'Your snake never stops and leaves a solid trail behind it.',
    'Point the joystick up, down, left or right. You cannot turn straight back, and two quick turns are remembered.',
    'Hit a wall or any trail, your own included, and you lose the round.',
    'Both crashing at once, head-on included, is a drawn round. The snakes speed up.',
    'First to 3 rounds, at most 7. Then most rounds wins, or it is a draw.',
  ],
  controls: ['stick'],
  create(api) {
    const { H } = api;
    const cols = W / CELL;
    const rows = Math.floor(H / CELL);
    const top = (H - rows * CELL) / 2;
    const score = [0, 0];
    let round = 0;
    let board;
    let snakes;
    let time;
    let acc;
    let wait = 0;
    let message = '';
    const reset = () => {
      board = new Uint8Array(cols * rows);
      snakes = [0, 1].map((p) => {
        const x = p ? cols - 1 - 20 : 20;
        const y = p ? 4 : rows - 5;
        board[y * cols + x] = p + 1;
        return { x, y, dir: p ? 2 : 0, queue: [] };
      });
      time = 0;
      acc = -0.6; // short breather before moving
      message = '';
    };
    reset();
    return {
      update(dt) {
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (Math.max(...score) >= 3 || round >= 7) api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            else reset();
          }
          return;
        }
        snakes.forEach((s, p) => {
          const { x, y } = api.stick(p);
          if (Math.hypot(x, y) < 0.45) return;
          // A near diagonal is ignored, so a shaky thumb does not zigzag.
          if (Math.abs(x) > Math.abs(y) * 1.25) queueTurn(s, x > 0 ? 1 : 3);
          else if (Math.abs(y) > Math.abs(x) * 1.25) queueTurn(s, y > 0 ? 2 : 0);
        });
        time += dt;
        acc += dt;
        const tick = 1 / Math.min(20, 8 + time * 0.3);
        while (acc >= tick && wait <= 0) {
          acc -= tick;
          const dead = crawl(board, cols, rows, snakes);
          if (!dead[0] && !dead[1]) continue;
          const w = dead[0] && dead[1] ? -1 : dead[0] ? 1 : 0;
          if (w >= 0) score[w]++;
          message = w < 0 ? 'BOTH CRASHED' : `${NAMES[w]} +1`;
          round++;
          wait = 1.4;
          api.shake(8);
          api.sfx('boom');
          snakes.forEach((s, p) => dead[p] && api.burst((s.x + 0.5) * CELL, top + (s.y + 0.5) * CELL, COLORS[p], 24));
        }
        for (const p of [0, 1]) api.status(p, `${score[p]} of 3 rounds`);
      },
      draw(g) {
        box(g, 0, top, W, rows * CELL, '#0a0b1a', 0);
        g.strokeStyle = '#ffe36b';
        g.lineWidth = 2;
        g.strokeRect(1, top + 1, W - 2, rows * CELL - 2);
        for (let i = 0; i < board.length; i++) {
          if (!board[i]) continue;
          const x = (i % cols) * CELL;
          const y = top + Math.floor(i / cols) * CELL;
          box(g, x + 1, y + 1, CELL - 2, CELL - 2, COLORS[board[i] - 1], board[i] === 1 ? 5 : 1);
          if (board[i] === 2) box(g, x + 4, y + 4, CELL - 8, CELL - 8, '#fff', 0);
        }
        snakes.forEach((s, p) => avatar(g, (s.x + 0.5) * CELL, top + (s.y + 0.5) * CELL, 9, p));
        if (message) {
          text(g, message, W / 2, H / 2 + 30, 28);
          text(g, message, W / 2, H / 2 - 30, 28, '#fff', Math.PI);
        }
      },
    };
  },
};
