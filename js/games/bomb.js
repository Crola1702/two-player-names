import { avatar, backdrop, box, disc, layer, shadow, stamp, text } from '../engine.js';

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

/** Checkered floor with the fixed pillars already standing. */
function paintFloor(c, W, H, C, R, size, top) {
  backdrop(c, W, H, '#14152c', '#14152c', () => {
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < C; x++) {
        c.fillStyle = (x + y) % 2 ? '#22264d' : '#272b55';
        c.fillRect(x * size, top + y * size, size, size);
        if (!(x % 2 && y % 2)) continue;
        c.translate(x * size, top + y * size);
        paintPillar(c, size);
        c.translate(-x * size, -top - y * size);
      }
    }
  });
}

function paintPillar(c, s) {
  box(c, 1, 1, s - 2, s - 2, '#454b86', 6);
  box(c, 1, 1, s - 2, s - 8, '#6c74b8', 6);
  box(c, 5, 4, s - 10, s - 15, '#7f87cc', 4);
  c.fillStyle = '#ffffff55';
  c.fillRect(6, 2.5, s - 12, 1.5);
}

function paintCrate(c, s) {
  box(c, 2, 2, s - 4, s - 4, '#6b4522', 4);
  box(c, 3, 3, s - 6, s - 9, '#a8743a', 3);
  box(c, 7, 7, s - 14, s - 17, '#c28d4b', 2);
  c.fillStyle = '#6b452288';
  for (let y = 13; y < s - 12; y += 7) c.fillRect(7, y, s - 14, 1.5);
  c.strokeStyle = '#8a5c2c';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(8, s - 12);
  c.lineTo(s - 8, 8);
  c.stroke();
  for (const x of [6, s - 6]) for (const y of [6, s - 9]) disc(c, x, y, 1.6, '#f0d9a8');
}

/** Body of radius 18 in a square of side 44. The owner mark keeps the player's shape. */
function paintBomb(c, owner) {
  c.translate(22, 22);
  disc(c, 0, 0, 18, '#05050a');
  c.lineWidth = 1.5;
  c.strokeStyle = '#8890c066';
  c.beginPath();
  c.arc(0, 0, 17, 0, 7);
  c.stroke();
  disc(c, -7, -8, 4, '#ffffff55');
  disc(c, -8, -9, 1.6, '#fff');
  box(c, 4, -17, 9, 7, '#6c74b8', 2);
  if (owner) box(c, -6, -5, 12, 12, '#ff4d5e', 2);
  else disc(c, 0, 1, 6.5, '#3b9dff');
}

/** Fire reaching the edges of its cell. */
function paintFlame(c, s) {
  const m = s / 2;
  const burst = (outer, inner, points, turn, color) => {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = turn + (i * Math.PI) / points;
      const r = i % 2 ? inner : outer;
      c.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
    }
    c.fill();
  };
  box(c, 2, 2, s - 4, s - 4, '#ff5b2e', 12);
  burst(m * 0.98, m * 0.62, 8, 0, '#ff8a1f');
  burst(m * 0.74, m * 0.42, 6, 0.3, '#ffb020');
  disc(c, m, m, m * 0.34, '#ffe36b');
  disc(c, m, m, m * 0.16, '#fff8d0');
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
  opaque: true,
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
    const look = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }]; // eyes only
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
      for (const k of res.crates) {
        const [x, y] = k.split(',').map(Number);
        grid[y][x] = 0;
        api.burst((x + 0.5) * size, top + (y + 0.5) * size, '#c28d4b', 6, 'chip');
      }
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
          const s = api.stick(p);
          if (s.x || s.y) { look[p].dx = s.x; look[p].dy = s.y; }
          walk(pl, s, 3.2 * dt);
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
        layer(g, `bomb|floor|${R}`, H, (c) => paintFloor(c, W, H, C, R, size, top), true);
        const tile = (key, x, y, paint) => stamp(g, key, px(x), py(y), size, size, (c) => paint(c, size));
        const smooth = g.imageSmoothingEnabled;
        g.imageSmoothingEnabled = false; // tiles map 1:1, as layers do
        grid.forEach((row, y) => row.forEach((v, x) => {
          if (v === 2) tile('bomb|crate', x, y, paintCrate);
          else if (v === 1 && !(x % 2 && y % 2)) tile('bomb|pillar', x, y, paintPillar); // closed in
        }));
        g.imageSmoothingEnabled = smooth;
        for (const [k, kind] of items) {
          const [x, y] = k.split(',').map(Number);
          if (grid[y][x]) continue;
          shadow(g, px(x), py(y) + 2, 14);
          disc(g, px(x), py(y), 14, '#17663c');
          disc(g, px(x), py(y), 12, '#2fbf71');
          text(g, kind === 'range' ? '🔥' : '+💣', px(x), py(y), 13);
        }
        for (const b of bombs) {
          const r = 18 + Math.sin(b.t * 14) * 1.5; // wider than the avatar, so it shows underfoot
          const d = (44 * r) / 18;
          stamp(g, `bomb|bomb|${b.owner}`, px(b.x), py(b.y), d, d, (c) => paintBomb(c, b.owner));
          const lit = Math.floor(b.t * 16) % 2;
          disc(g, px(b.x) + 12, py(b.y) - 17, lit ? 4.5 : 3, '#ff8a1f');
          disc(g, px(b.x) + 12, py(b.y) - 17, lit ? 2 : 1.5, '#fff8d0');
        }
        g.imageSmoothingEnabled = false;
        for (const f of flames) {
          for (const k of f.cells) {
            const [x, y] = k.split(',').map(Number);
            tile('bomb|flame', x, y, paintFlame);
          }
        }
        g.imageSmoothingEnabled = smooth;
        players.forEach((pl, p) => pl.alive && avatar(g, px(pl.x), py(pl.y), 13, p, look[p]));
      },
    };
  },
};
