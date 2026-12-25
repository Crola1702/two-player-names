import { avatar, box, bump, cached, clamp, COLORS, disc, rand, shadow, text, W, winnerOf } from '../engine.js';

const CELL = 15;
const BRUSH = 15;
export const WALL = 3;

/** Paints each cell under exactly one brush. A cell under both keeps its owner. */
export function paint(cells, cols, brushes) {
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === WALL) continue;
    const x = ((i % cols) + 0.5) * CELL;
    const y = (Math.floor(i / cols) + 0.5) * CELL;
    const s = brushes[0];
    const t = brushes[1];
    // The box test first: most cells are far away, and hypot on each of them allocates.
    const a = !!s && Math.abs(s.x - x) < s.r && Math.abs(s.y - y) < s.r && Math.hypot(s.x - x, s.y - y) < s.r;
    const b = !!t && Math.abs(t.x - x) < t.r && Math.abs(t.y - y) < t.r && Math.hypot(t.x - x, t.y - y) < t.r;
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

/** One floor cell. Paint shines along the sides that meet anything else: a wet edge. */
function paintCell(c, cells, cols, i) {
  const v = cells[i];
  const x = (i % cols) * CELL;
  const y = Math.floor(i / cols) * CELL;
  if (v === WALL) {
    box(c, x, y, CELL, CELL, '#c28d4b', 0);
    box(c, x + 2, y + 2, CELL - 4, CELL - 4, '#a8743a', 2);
    disc(c, x + CELL / 2, y + CELL / 2, 1.5, '#f0d9a8');
    return;
  }
  c.fillStyle = v === 1 ? '#2a73c4' : v === 2 ? '#c33646' : '#2a2c44';
  c.fillRect(x, y, CELL, CELL);
  if (!v) {
    c.fillStyle = '#ffffff0d';
    c.fillRect(x, y, CELL, 1);
    c.fillRect(x, y, 1, CELL);
    return;
  }
  if (v === 1) disc(c, x + CELL / 2, y + CELL / 2, 2.2, '#ffffff66');
  else {
    c.strokeStyle = '#ffffff55';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + 2, y + CELL - 2);
    c.lineTo(x + CELL - 2, y + 2);
    c.stroke();
  }
  c.fillStyle = v === 1 ? '#79bcff' : '#ff8591';
  if (i >= cols && cells[i - cols] !== v) c.fillRect(x, y, CELL, 2);
  if (cells[i + cols] !== v) c.fillRect(x, y + CELL - 2, CELL, 2);
  if (i % cols && cells[i - 1] !== v) c.fillRect(x, y, 2, CELL);
  if (i % cols < cols - 1 && cells[i + 1] !== v) c.fillRect(x + CELL - 2, y, 2, CELL);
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
    // What the cached floor shows; only cells that differ are painted again.
    const shown = new Uint8Array(cells.length).fill(255);
    const dirty = new Uint8Array(cells.length);
    const look = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }]; // eyes only
    const forget = () => shown.fill(255);
    function floor(g) {
      const img = cached(g, 'paint|floor', W, height, forget, true);
      const n = cells.length;
      for (let i = 0; i < n; i++) {
        if (shown[i] === cells[i]) continue;
        shown[i] = cells[i];
        // The neighbours' wet edges change with it.
        dirty[i] = 1;
        if (i % cols) dirty[i - 1] = 1;
        if (i % cols < cols - 1) dirty[i + 1] = 1;
        if (i >= cols) dirty[i - cols] = 1;
        if (i + cols < n) dirty[i + cols] = 1;
      }
      const c = img.getContext('2d');
      for (let i = 0; i < n; i++) {
        if (!dirty[i]) continue;
        dirty[i] = 0;
        paintCell(c, cells, cols, i);
      }
      const smooth = g.imageSmoothingEnabled;
      g.imageSmoothingEnabled = false; // it maps 1:1, as layers do
      g.drawImage(img, 0, 0, W, height);
      g.imageSmoothingEnabled = smooth;
    }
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
          if (s.x || s.y) { look[p].dx = s.x; look[p].dy = s.y; }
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
        floor(g);
        for (const i of items) {
          shadow(g, i.x, i.y + 2, 14, 0.5);
          disc(g, i.x, i.y, 14, '#12132a');
          disc(g, i.x, i.y, 12.5, '#fff');
          text(g, i.kind, i.x, i.y + 1, 17);
        }
        players.forEach((pl, p) => {
          // The brush: what is painted right now.
          g.beginPath();
          g.arc(pl.x, pl.y, BRUSH, 0, 7);
          g.lineWidth = 4;
          g.strokeStyle = '#0b0c1a88';
          g.stroke();
          g.lineWidth = 2;
          g.strokeStyle = COLORS[p];
          g.stroke();
          avatar(g, pl.x, pl.y, 12, p, look[p]);
        });
        g.restore();
      },
    };
  },
};
