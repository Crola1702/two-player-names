import { avatar, box, disc, text } from '../engine.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Cross blast with chain reactions. grid: 0 free, 1 wall, 2 crate. */
export function blast(grid, bombs, first) {
  const cells = new Set();
  const crates = new Set();
  const exploded = new Set([first]);
  const queue = [first];
  while (queue.length) {
    const b = queue.pop();
    const hit = (x, y) => {
      cells.add(`${x},${y}`);
      for (const o of bombs) if (!exploded.has(o) && o.x === x && o.y === y) { exploded.add(o); queue.push(o); }
    };
    hit(b.x, b.y);
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= b.range; i++) {
        const x = b.x + dx * i;
        const y = b.y + dy * i;
        const v = grid[y]?.[x];
        if (v === undefined || v === 1) break;
        hit(x, y);
        if (v === 2) { crates.add(`${x},${y}`); break; }
      }
    }
  }
  return { cells, crates, exploded };
}

export default {
  id: 'bomb',
  name: 'Bomb Man',
  icon: '💣',
  rule: 'Blow up crates and your rival. Last alive wins. Walls close in after 60s.',
  control: 'Joystick to move, 💣 to drop a bomb.',
  help: [
    'Move with your joystick and drop bombs with 💣. Last one alive wins.',
    'Blasts spread in a cross, stop at walls and at the first crate, and set off other bombs. Your own blast hurts you too.',
    'Some crates hide power-ups: 🔥 longer blasts (up to 5), +💣 more bombs at once (up to 4). Flames destroy loose ones.',
    'After 60 seconds walls close in from the edges and crush anyone under them.',
    'Both caught at once is a draw.',
  ],
  controls: ['stick', { id: 'bomb', label: '💣', aria: 'drop bomb' }],
  create(api) {
    const { W, H } = api;
    const C = 9;
    const size = W / C;
    let R = Math.floor(H / size);
    if (R % 2 === 0) R--;
    const top = (H - R * size) / 2;
    const grid = Array.from({ length: R }, () => Array(C).fill(0));
    const items = new Map();
    const spawns = [[C - 1, R - 1], [0, 0]];
    const nearSpawn = (x, y) => spawns.some(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) < 3);
    for (let i = 0; i < Math.ceil((C * R) / 2); i++) {
      const x = i % C;
      const y = Math.floor(i / C);
      const mx = C - 1 - x;
      const my = R - 1 - y;
      if (x % 2 && y % 2) { grid[y][x] = grid[my][mx] = 1; continue; }
      if (nearSpawn(x, y) || Math.random() > 0.7) continue;
      grid[y][x] = grid[my][mx] = 2;
      if (Math.random() < 0.35) {
        const kind = Math.random() < 0.5 ? 'range' : 'count';
        items.set(`${x},${y}`, kind);
        items.set(`${mx},${my}`, kind);
      }
    }
    const players = spawns.map(([x, y]) => ({ x, y, range: 2, count: 1, alive: true }));
    let bombs = [];
    let flames = [];
    let time = 0;
    let drop = 0;
    let closing = 0;
    // Sudden death order: outer ring first, cells closed in mirrored pairs.
    const order = Array.from({ length: Math.ceil((C * R) / 2) }, (_, i) => [i % C, Math.floor(i / C)])
      .sort((a, b) => Math.min(a[0], a[1], C - 1 - a[0]) - Math.min(b[0], b[1], C - 1 - b[0]) || a[1] - b[1] || a[0] - b[0]);

    const blocked = (x, y) => grid[y]?.[x] !== 0 || bombs.some((b) => b.x === x && b.y === y);
    function walk(p, s, step) {
      if (!s.x && !s.y) return;
      const horiz = Math.abs(s.x) > Math.abs(s.y);
      const a = horiz ? 'x' : 'y';
      const o = horiz ? 'y' : 'x';
      const dir = Math.sign(s[a]);
      const lane = Math.round(p[o]);
      const off = p[o] - lane;
      if (Math.abs(off) > 0.001) { p[o] -= Math.sign(off) * Math.min(step, Math.abs(off)); return; }
      const c = Math.round(p[a]);
      let n = p[a] + dir * step;
      if (blocked(horiz ? c + dir : lane, horiz ? lane : c + dir)) n = dir > 0 ? Math.min(n, c) : Math.max(n, c);
      p[a] = n;
    }
    function explode(first) {
      const res = blast(grid, bombs, first);
      for (const k of res.cells) if (!res.crates.has(k)) items.delete(k);
      for (const k of res.crates) { const [x, y] = k.split(',').map(Number); grid[y][x] = 0; }
      bombs = bombs.filter((b) => !res.exploded.has(b));
      flames.push({ cells: res.cells, t: 0.45 });
      api.shake(6);
      api.sfx('boom');
    }
    return {
      press(p) {
        const pl = players[p];
        const x = Math.round(pl.x);
        const y = Math.round(pl.y);
        if (!pl.alive || bombs.filter((b) => b.owner === p).length >= pl.count || blocked(x, y)) return;
        bombs.push({ x, y, owner: p, range: pl.range, t: 2.2 });
        api.sfx('tap');
      },
      update(dt) {
        time += dt;
        players.forEach((pl, p) => {
          walk(pl, api.stick(p), 3.2 * dt);
          const k = `${Math.round(pl.x)},${Math.round(pl.y)}`;
          const item = items.get(k);
          if (item && grid[Math.round(pl.y)][Math.round(pl.x)] === 0) {
            pl[item] = Math.min(pl[item] + 1, item === 'range' ? 5 : 4);
            items.delete(k);
            api.sfx('good');
          }
        });
        bombs.forEach((b) => { b.t -= dt; });
        for (let due = bombs.find((b) => b.t <= 0); due; due = bombs.find((b) => b.t <= 0)) explode(due);
        flames.forEach((f) => { f.t -= dt; });
        flames = flames.filter((f) => f.t > 0);
        if (time > 60) {
          drop -= dt;
          if (drop <= 0 && closing < order.length) {
            drop = 0.45;
            const [x, y] = order[closing++];
            for (const [cx, cy] of [[x, y], [C - 1 - x, R - 1 - y]]) {
              grid[cy][cx] = 1;
              items.delete(`${cx},${cy}`);
              bombs = bombs.filter((b) => b.x !== cx || b.y !== cy);
            }
            api.sfx('hit');
          }
        }
        const dead = players.map((pl) => {
          const x = Math.round(pl.x);
          const y = Math.round(pl.y);
          return grid[y][x] === 1 || flames.some((f) => f.cells.has(`${x},${y}`));
        });
        if (dead[0] || dead[1]) {
          dead.forEach((d, p) => {
            if (!d) return;
            players[p].alive = false;
            api.burst((players[p].x + 0.5) * size, top + (players[p].y + 0.5) * size, '#ffb020', 24);
          });
          api.end(dead[0] && dead[1] ? -1 : dead[0] ? 1 : 0, 'Kaboom!');
        }
        players.forEach((pl, p) => api.status(p, `💣${pl.count} 🔥${pl.range}${time > 60 ? '  SUDDEN DEATH' : `  ${Math.ceil(60 - time)}s`}`));
      },
      draw(g) {
        const px = (x) => (x + 0.5) * size;
        const py = (y) => top + (y + 0.5) * size;
        box(g, 0, top, W, R * size, '#22264d', 0);
        grid.forEach((row, y) => row.forEach((v, x) => {
          if (v === 1) box(g, x * size + 1, top + y * size + 1, size - 2, size - 2, '#6c74b8');
          if (v === 2) {
            box(g, x * size + 2, top + y * size + 2, size - 4, size - 4, '#a8743a');
            box(g, x * size + 7, top + y * size + 7, size - 14, size - 14, '#c28d4b', 3);
          }
        }));
        for (const [k, kind] of items) {
          const [x, y] = k.split(',').map(Number);
          if (grid[y][x]) continue;
          disc(g, px(x), py(y), 14, '#2fbf71');
          text(g, kind === 'range' ? '🔥' : '+💣', px(x), py(y), 13);
        }
        for (const b of bombs) {
          disc(g, px(b.x), py(b.y), 18 + Math.sin(b.t * 14) * 1.5, '#000'); // wider than the avatar, so it shows underfoot
          disc(g, px(b.x), py(b.y), 5, b.owner ? '#ff4d5e' : '#3b9dff');
        }
        for (const f of flames) {
          for (const k of f.cells) {
            const [x, y] = k.split(',').map(Number);
            box(g, x * size + 3, top + y * size + 3, size - 6, size - 6, '#ff8a1f', 12);
            disc(g, px(x), py(y), 8, '#ffe36b');
          }
        }
        players.forEach((pl, p) => pl.alive && avatar(g, px(pl.x), py(pl.y), 13, p));
      },
    };
  },
};
