import { avatar, backdrop, box, COLORS, disc, glow, layer, text, W, winnerOf } from '../engine.js';

const SIDES = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]]; // dx, dy, bit, opposite bit

/** Perfect maze as a bitmask of open sides per cell. */
export function carve(cols, rows, rng = Math.random) {
  const open = Array(cols * rows).fill(0);
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const c = stack.at(-1);
    const next = SIDES.map(([dx, dy, bit, back]) => {
      const x = (c % cols) + dx;
      const y = Math.floor(c / cols) + dy;
      return x >= 0 && x < cols && y >= 0 && y < rows && !seen.has(y * cols + x) ? [y * cols + x, bit, back] : null;
    }).filter(Boolean);
    if (!next.length) { stack.pop(); continue; }
    const [n, bit, back] = next[Math.floor(rng() * next.length)];
    open[c] |= bit;
    open[n] |= back;
    seen.add(n);
    stack.push(n);
  }
  return open;
}

export function distances(open, cols, from) {
  const d = Array(open.length).fill(Infinity);
  d[from] = 0;
  const queue = [from];
  for (const c of queue) {
    for (const [dx, dy, bit] of SIDES) {
      const n = c + dx + dy * cols;
      if (open[c] & bit && d[n] === Infinity) { d[n] = d[c] + 1; queue.push(n); }
    }
  }
  return d;
}

/** Exit in the centre, one start per half, both exactly the same path length away. */
export function fairMaze(cols, rows, rng = Math.random) {
  const exit = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  for (let tries = 0; ; tries++) {
    const open = carve(cols, rows, rng);
    const d = distances(open, cols, exit);
    const top = new Map();
    open.forEach((_, c) => { if (Math.floor(c / cols) < 2) top.set(d[c], c); });
    let best = null;
    open.forEach((_, c) => {
      if (Math.floor(c / cols) >= rows - 2 && top.has(d[c]) && (!best || d[c] > d[best[0]])) best = [c, top.get(d[c])];
    });
    if (best && (d[best[0]] > rows || tries > 50)) return { open, exit, starts: best };
  }
}

/** Paved floor with the walls as hedges on the same centre lines. */
function paintMaze(c, H, { open }, cols, rows, size, top) {
  backdrop(c, W, H, '#171a36', '#141730', () => {
    for (let i = 0; i < cols * rows; i++) {
      const x = (i % cols) * size;
      const y = top + Math.floor(i / cols) * size;
      c.fillStyle = (i % cols + Math.floor(i / cols)) % 2 ? '#232850' : '#262b55';
      c.beginPath();
      c.roundRect(x + 1.5, y + 1.5, size - 3, size - 3, 5);
      c.fill();
    }
  });
  const walls = new Path2D();
  const wall = (x, y, x2, y2) => { walls.moveTo(x, y); walls.lineTo(x2, y2); };
  open.forEach((bits, i) => {
    const x = (i % cols) * size;
    const y = top + Math.floor(i / cols) * size;
    if (!(bits & 1)) wall(x, y, x + size, y);
    if (!(bits & 8)) wall(x, y, x, y + size);
    if (!(bits & 2) && i % cols === cols - 1) wall(x + size, y, x + size, y + size);
    if (!(bits & 4) && i >= cols * (rows - 1)) wall(x, y + size, x + size, y + size);
  });
  c.lineCap = 'round';
  for (const [width, color] of [[8, '#0007'], [4, '#3f9e62'], [1.5, '#9fe88f']]) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke(walls);
  }
}

export default {
  id: 'maze',
  name: 'Maze Runner',
  icon: '🌀',
  rule: 'Race to the star in the middle. Best of 3.',
  control: 'Steer with your joystick. Both start equally far away.',
  help: [
    'Steer with your joystick. Be first to the star in the middle.',
    'Both starts are the same number of steps from the star.',
    'A round lasts 45 seconds. Then whoever is closer by path scores.',
    'First to 2 rounds, at most 3. Equal rounds is a draw.',
  ],
  controls: ['stick'],
  opaque: true,
  create(api) {
    const { H } = api;
    const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const cols = 9;
    const size = W / cols;
    let rows = Math.floor(H / size);
    if (rows % 2 === 0) rows--;
    const top = (H - rows * size) / 2;
    const score = [0, 0];
    let round = 0;
    let maze;
    let players;
    let time;
    let wait = 0;
    let message = '';
    const reset = () => {
      maze = fairMaze(cols, rows);
      maze.key = `maze|${maze.open.join('.')}`;
      players = maze.starts.map((c) => ({ cell: c, from: c, t: 1, trail: [], look: { dx: 0, dy: 0 } }));
      time = 45;
      message = '';
    };
    reset();
    const pos = (c) => [((c % cols) + 0.5) * size, top + (Math.floor(c / cols) + 0.5) * size];
    return {
      update(dt) {
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (Math.max(...score) >= 2 || round >= 3) api.end(winnerOf(...score), `Rounds ${score[0]} to ${score[1]}`);
            else reset();
          }
          return;
        }
        time -= dt;
        players.forEach((pl, p) => {
          pl.t = Math.min(1, pl.t + dt / 0.14);
          const s = api.stick(p);
          if (pl.t < 1 || Math.hypot(s.x, s.y) < 0.35) return;
          // Try the dominant axis first, then the other one, so corners are forgiving.
          const h = [s.x > 0 ? 1 : 3, Math.abs(s.x)];
          const v = [s.y > 0 ? 2 : 0, Math.abs(s.y)];
          for (const [i, strength] of h[1] > v[1] ? [h, v] : [v, h]) {
            const [dx, dy, bit] = SIDES[i];
            if (strength < 0.35 || !(maze.open[pl.cell] & bit)) continue;
            pl.trail.push(pl.cell);
            if (pl.trail.length > 8) pl.trail.shift();
            pl.look.dx = dx;
            pl.look.dy = dy;
            pl.from = pl.cell;
            pl.cell += dx + dy * cols;
            pl.t = 0;
            break;
          }
        });
        const arrived = players.map((pl) => pl.cell === maze.exit && pl.t === 1);
        if (arrived[0] || arrived[1] || time <= 0) {
          let won = arrived;
          if (time <= 0 && !arrived[0] && !arrived[1]) {
            const d = distances(maze.open, cols, maze.exit);
            const w = winnerOf(d[players[1].cell], d[players[0].cell]);
            won = [w === 0, w === 1];
          }
          won.forEach((yes, p) => { if (yes) { score[p]++; api.burst(...pos(players[p].cell), COLORS[p], 20); } });
          message = `${score[0]} - ${score[1]}`;
          round++;
          wait = 1.3;
          api.sfx('good');
        }
        for (const p of [0, 1]) api.status(p, `Round ${Math.min(3, round + 1)} · ${score[p]} won · ${Math.max(0, Math.ceil(time))}s`);
      },
      draw(g) {
        layer(g, maze.key, H, (c) => paintMaze(c, H, maze, cols, rows, size, top), true);
        const [ex, ey] = pos(maze.exit);
        const pulse = still ? 0 : Math.sin(time * 4);
        glow(g, ex, ey, 30 + pulse * 4, '#ffd23f88');
        text(g, '⭐', ex, ey, 24 + pulse * 2);
        // Footprints keep the player's shape.
        players.forEach((pl, p) => {
          g.fillStyle = COLORS[p];
          pl.trail.forEach((cell, i) => {
            const x = (cell % cols + 0.5) * size + (p ? 3 : -3);
            const y = top + (Math.floor(cell / cols) + 0.5) * size;
            g.globalAlpha = (0.5 * (i + 9 - pl.trail.length)) / 8;
            if (p) g.fillRect(x - 3, y - 3, 6, 6);
            else disc(g, x, y, 3.5, COLORS[p]);
          });
          g.globalAlpha = 1;
        });
        players.forEach((pl, p) => {
          const [ax, ay] = pos(pl.from);
          const [bx, by] = pos(pl.cell);
          avatar(g, ax + (bx - ax) * pl.t + (p ? 3 : -3), ay + (by - ay) * pl.t, 12, p, pl.look);
        });
        if (message) {
          box(g, W / 2 - 60, H / 2 - 50, 120, 100, '#000c', 12);
          text(g, message, W / 2, H / 2 + 24, 26);
          text(g, `${score[1]} - ${score[0]}`, W / 2, H / 2 - 24, 26, '#fff', Math.PI);
        }
      },
    };
  },
};
