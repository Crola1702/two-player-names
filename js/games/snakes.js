import { avatar, backdrop, box, COLORS, disc, glow, layer, NAMES, text, W, winnerOf } from '../engine.js';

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

/** Dim circuit board at cell pitch, with the deadly wall glowing around it. */
function paintBoard(c, H, top, height) {
  backdrop(c, W, H, '#0d0f22', '#0a0b1a', () => {
    c.strokeStyle = '#8f9cff';
    c.globalAlpha = 0.06;
    c.lineWidth = 1;
    for (let x = CELL; x < W; x += CELL) c.strokeRect(x, top, 0, height);
    for (let y = top + CELL; y < top + height; y += CELL) c.strokeRect(0, y, W, 0);
    c.globalAlpha = 0.12;
    c.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      // Fixed scatter: a painter must not draw game random numbers.
      const x = (((i * 11) % 28) + 1) * CELL + CELL / 2;
      const y = top + (((i * 17) % Math.floor(height / CELL - 6)) + 2) * CELL + CELL / 2;
      const run = (i % 2 ? 1 : -1) * CELL * (2 + (i % 3));
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + run / 2, y);
      c.lineTo(x + run / 2 + CELL, y + CELL);
      c.lineTo(x + run / 2 + CELL, y + CELL * (2 + (i % 2)));
      c.stroke();
      disc(c, x, y, 2.5, '#8f9cff');
    }
  });
  c.strokeStyle = '#ffe36b';
  for (const [width, alpha] of [[14, 0.08], [8, 0.16], [2, 1]]) {
    c.lineWidth = width;
    c.globalAlpha = alpha;
    c.strokeRect(1, top + 1, W - 2, height - 2);
  }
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
  opaque: true,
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
    let paths; // cells of each trail in order, for drawing only
    const reset = () => {
      board = new Uint8Array(cols * rows);
      snakes = [0, 1].map((p) => {
        const x = p ? cols - 1 - 20 : 20;
        const y = p ? 4 : rows - 5;
        board[y * cols + x] = p + 1;
        return { x, y, dir: p ? 2 : 0, queue: [] };
      });
      paths = snakes.map((s) => [s.x, s.y]);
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
          snakes.forEach((s, p) => dead[p] || paths[p].push(s.x, s.y));
          if (!dead[0] && !dead[1]) continue;
          const w = dead[0] && dead[1] ? -1 : dead[0] ? 1 : 0;
          if (w >= 0) score[w]++;
          message = w < 0 ? 'BOTH CRASHED' : `${NAMES[w]} +1`;
          round++;
          wait = 1.4;
          api.shake(8);
          api.sfx('boom');
          snakes.forEach((s, p) => {
            if (!dead[p]) return;
            const x = (s.x + 0.5) * CELL;
            const y = top + (s.y + 0.5) * CELL;
            api.burst(x, y, COLORS[p], 24, 'spark');
            api.burst(x, y, '#fff', 0, 'ring');
          });
        }
        for (const p of [0, 1]) api.status(p, `${score[p]} of 3 rounds`);
      },
      draw(g) {
        layer(g, 'snakes|board', H, (c) => paintBoard(c, H, top, rows * CELL), true);
        paths.forEach((path, p) => {
          g.beginPath();
          for (let i = 0; i < path.length; i += 2) g.lineTo((path[i] + 0.5) * CELL, top + (path[i + 1] + 0.5) * CELL);
          g.lineCap = p ? 'square' : 'round';
          g.lineJoin = p ? 'miter' : 'round';
          g.strokeStyle = COLORS[p];
          g.lineWidth = 10;
          g.stroke();
          g.strokeStyle = p ? '#ff8a95' : '#86c4ff';
          g.lineWidth = 4;
          g.stroke();
          // Dots for blue, squares for red: trails differ by more than colour.
          g.fillStyle = '#fff';
          g.beginPath();
          for (let i = 0; i < path.length - 2; i += 2) {
            const x = (path[i] + 0.5) * CELL;
            const y = top + (path[i + 1] + 0.5) * CELL;
            if (p) g.rect(x - 2, y - 2, 4, 4);
            else {
              g.moveTo(x + 2, y);
              g.arc(x, y, 2, 0, 7);
            }
          }
          g.fill();
        });
        snakes.forEach((s, p) => {
          const x = (s.x + 0.5) * CELL;
          const y = top + (s.y + 0.5) * CELL;
          const [dx, dy] = DIRS[s.dir];
          glow(g, x, y, 20, p ? '#ff4d5e66' : '#3b9dff66');
          avatar(g, x, y, 9, p);
          for (const side of [-4.5, 4.5]) {
            const ex = x + dx * 8 - dy * side;
            const ey = y + dy * 8 + dx * side;
            disc(g, ex, ey, 2.8, '#fff');
            disc(g, ex + dx, ey + dy, 1.4, '#0b0c1a');
          }
        });
        if (message) {
          for (const p of [0, 1]) {
            const y = H / 2 + (p ? -30 : 30);
            box(g, W / 2 - 126, y - 24, 252, 48, '#000c', 12);
            text(g, message, W / 2, y, 28, '#fff', p ? Math.PI : 0);
          }
        }
      },
    };
  },
};
