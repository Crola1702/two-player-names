import { avatar, box, bump, clamp, COLORS, disc, rand, text, W, winnerOf } from '../engine.js';

const CELL = 15;
const BRUSH = 15;
export const WALL = 3;

/** Paints each cell under exactly one brush. A cell under both keeps its owner. */
export function paint(cells, cols, brushes) {
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === WALL) continue;
    const x = ((i % cols) + 0.5) * CELL;
    const y = (Math.floor(i / cols) + 0.5) * CELL;
    const [a, b] = brushes.map((s) => !!s && Math.hypot(s.x - x, s.y - y) < s.r);
    if (a !== b) cells[i] = a ? 1 : 2;
  }
}

/** Share of the paintable floor held by each player. */
export function coverage(cells) {
  const n = [0, 0, 0, 0];
  for (const c of cells) n[c]++;
  const floor = cells.length - n[WALL] || 1;
  return [n[1] / floor, n[2] / floor];
}

export default {
  id: 'paint',
  name: 'Paint War',
  icon: '🎨',
  rule: 'Paint more floor than your rival in 60s.',
  control: 'Move with your joystick. Grab ⚡ and 💥.',
  help: [
    'Move with your joystick to paint the floor. You can paint over your rival.',
    'Blue paint has dots, red paint has stripes.',
    '⚡ makes you faster for 4 seconds. 💥 splashes a big blot around you. They appear in mirrored pairs.',
    'Crates block the way and cannot be painted.',
    'After 60 seconds the larger share of floor wins. Exactly equal is a draw.',
  ],
  controls: ['stick'],
  create(api) {
    const { H } = api;
    const cols = W / CELL;
    const rows = Math.floor(H / CELL);
    const top = (H - rows * CELL) / 2;
    const height = rows * CELL;
    const cells = new Uint8Array(cols * rows);
    // Obstacles in cells, each mirrored through the centre.
    const walls = [[4, Math.round(rows * 0.24), 5, 2], [15, Math.round(rows * 0.36), 2, 5]]
      .flatMap(([x, y, w, h]) => [[x, y, w, h], [cols - x - w, rows - y - h, w, h]]);
    for (const [x, y, w, h] of walls) {
      for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) cells[cy * cols + cx] = WALL;
    }
    const rects = walls.map((r) => r.map((v) => v * CELL));
    const players = [0, 1].map((p) => ({ x: W / 2, y: p ? 30 : height - 30, fast: 0 }));
    let items = [];
    let time = 60;
    let next = 4;
    return {
      update(dt) {
        time -= dt;
        next -= dt;
        if (next <= 0 && items.length < 4) {
          next = 7;
          const kind = Math.random() < 0.5 ? '⚡' : '💥';
          for (let tries = 0; tries < 20; tries++) {
            const x = rand(30, W - 30);
            const y = rand(30, height / 2 - 20);
            if (rects.some((r) => bump({ x, y }, 16, r))) continue;
            items.push({ x, y, kind }, { x: W - x, y: height - y, kind });
            break;
          }
        }
        players.forEach((pl, p) => {
          const s = api.stick(p);
          pl.fast -= dt;
          const v = pl.fast > 0 ? 210 : 135;
          pl.x = clamp(pl.x + s.x * v * dt, 10, W - 10);
          pl.y = clamp(pl.y + s.y * v * dt, 10, height - 10);
          for (const r of rects) bump(pl, 10, r);
        });
        const splash = [null, null];
        players.forEach((pl, p) => {
          const item = items.find((i) => Math.hypot(i.x - pl.x, i.y - pl.y) < 22);
          if (!item) return;
          items = items.filter((i) => i !== item);
          if (item.kind === '⚡') pl.fast = 4;
          else splash[p] = { x: pl.x, y: pl.y, r: 60 };
          api.burst(pl.x, pl.y + top, COLORS[p], 24);
          api.sfx('good');
        });
        paint(cells, cols, players.map((pl) => ({ x: pl.x, y: pl.y, r: BRUSH })));
        if (splash[0] || splash[1]) paint(cells, cols, splash);
        const share = coverage(cells);
        if (time <= 0) {
          const pct = share.map((v) => (v * 100).toFixed(1));
          api.end(winnerOf(...share), `Floor ${pct[0]}% to ${pct[1]}%`);
        }
        for (const p of [0, 1]) api.status(p, `You ${Math.round(share[p] * 100)}% · Rival ${Math.round(share[1 - p] * 100)}% · ${Math.max(0, Math.ceil(time))}s`);
      },
      draw(g) {
        g.save();
        g.translate(0, top);
        box(g, 0, 0, W, height, '#2a2c44', 0);
        for (let i = 0; i < cells.length; i++) {
          const c = cells[i];
          if (!c) continue;
          const x = (i % cols) * CELL;
          const y = Math.floor(i / cols) * CELL;
          if (c === WALL) {
            box(g, x, y, CELL, CELL, '#c28d4b', 0);
            box(g, x + 2, y + 2, CELL - 4, CELL - 4, '#a8743a', 2);
            continue;
          }
          box(g, x, y, CELL, CELL, c === 1 ? '#2a73c4' : '#c33646', 0);
          if (c === 1) disc(g, x + CELL / 2, y + CELL / 2, 2.2, '#ffffff66');
          else {
            g.strokeStyle = '#ffffff55';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(x + 2, y + CELL - 2);
            g.lineTo(x + CELL - 2, y + 2);
            g.stroke();
          }
        }
        for (const i of items) {
          disc(g, i.x, i.y, 14, '#fff');
          text(g, i.kind, i.x, i.y + 1, 17);
        }
        players.forEach((pl, p) => avatar(g, pl.x, pl.y, 12, p));
        g.restore();
      },
    };
  },
};
