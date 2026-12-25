import { avatar, box, bump, clamp, COLORS, disc, text, W, winnerOf } from '../engine.js';

export const R = 6;
export const SPEED = 330;
export const LIFE = 4.5;
export const WINS = 5;
export const TIME = 90;
const COOL = 0.8;
const BODY = 17;
const EDGE = 26; // cannon centre from its own edge
const RAIL = 56; // strip where a finger moves the cannon instead of aiming
const MAX_AIM = 1.25;

/** Point-symmetric obstacles, so both sides get the same table. */
export function arena(H) {
  const w = 96;
  const y = Math.round(H * 0.33);
  return {
    walls: [[0, y, w, 14], [W - w, H - y - 14, w, 14]],
    pegs: [[W / 2, H / 2, 30], [W * 0.82, H * 0.3, 15], [W * 0.18, H * 0.7, 15]],
  };
}

export const muzzle = (c, p, H) => {
  const s = p ? -1 : 1;
  const dx = s * Math.sin(c.a);
  const dy = -s * Math.cos(c.a);
  const y = p ? EDGE : H - EDGE;
  return { x: c.x + dx * 22, y: y + dy * 22, vx: dx * SPEED, vy: dy * SPEED, p, life: LIFE };
};

/** Moves every ball with substeps so none can pass through anything. Returns nothing, edits in place. */
export function stepBalls(balls, { walls, pegs }, dt) {
  const n = Math.max(1, Math.ceil((SPEED * 2 * dt) / 4));
  const h = dt / n;
  const reflect = (b, nx, ny) => {
    const dot = b.vx * nx + b.vy * ny;
    if (dot < 0) {
      b.vx -= 2 * dot * nx;
      b.vy -= 2 * dot * ny;
    }
  };
  for (let k = 0; k < n; k++) {
    for (const b of balls) {
      b.x += b.vx * h;
      b.y += b.vy * h;
      if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); }
      if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx); }
      for (const w of walls) {
        const normal = bump(b, R, w);
        if (normal) reflect(b, ...normal);
      }
      for (const [x, y, r] of pegs) {
        const d = Math.hypot(b.x - x, b.y - y);
        if (d >= r + R || !d) continue;
        const nx = (b.x - x) / d;
        const ny = (b.y - y) / d;
        b.x = x + nx * (r + R);
        b.y = y + ny * (r + R);
        reflect(b, nx, ny);
      }
    }
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i];
        const b = balls[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= R * 2 || !d) continue;
        // Equal masses: swap the speed along the line between centres.
        const rel = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / d;
        if (rel <= 0) continue;
        a.vx -= (rel * dx) / d;
        a.vy -= (rel * dy) / d;
        b.vx += (rel * dx) / d;
        b.vy += (rel * dy) / d;
      }
    }
  }
  for (const b of balls) b.life -= dt;
}

export default {
  id: 'cannon',
  name: 'Cannon Duel',
  icon: '💥',
  rule: `Bank your shots off the walls. First to ${WINS} hits, ${TIME}s limit.`,
  control: 'Touch your half to aim, drag your rail to move, 💥 to fire.',
  help: [
    'Touch your half of the field and the barrel points at your finger.',
    'Drag along the rail at your edge to slide your cannon left and right.',
    'Press or hold 💥 to fire, with a short reload.',
    'Balls bounce off the side walls, bars and pegs, and knock into each other.',
    'A ball vanishes after a few seconds or when it leaves an end. Your own balls never hurt you.',
    `First to ${WINS} hits wins. After ${TIME} seconds more hits wins, and equal hits is a draw.`,
  ],
  controls: [{ id: 'fire', label: '💥 FIRE', aria: 'fire cannon' }],
  create(api) {
    const { H } = api;
    const map = arena(H);
    const cannons = [0, 1].map(() => ({ x: W / 2, a: 0, cool: 0, hits: 0, safe: 0 }));
    const fingers = new Map(); // pointer id -> { p, move }
    let balls = [];
    let time = 0;
    const cy = (p) => (p ? EDGE : H - EDGE);
    function fire(p) {
      const c = cannons[p];
      if (c.cool > 0) return;
      c.cool = COOL;
      balls.push(muzzle(c, p, H));
      api.sfx('shot');
    }
    function apply(f, e) {
      const c = cannons[f.p];
      if (f.move) c.x = clamp(e.x, 22, W - 22);
      else {
        const s = f.p ? -1 : 1;
        const forward = Math.max(1, (cy(f.p) - e.y) * s);
        c.a = clamp(Math.atan2((e.x - c.x) * s, forward), -MAX_AIM, MAX_AIM);
      }
    }
    return {
      press: (p) => fire(p),
      down(e) {
        const p = e.y < H / 2 ? 1 : 0;
        const f = { p, move: Math.abs(e.y - (p ? 0 : H)) < RAIL };
        fingers.set(e.id, f);
        apply(f, e);
      },
      move(e) {
        const f = fingers.get(e.id);
        if (f) apply(f, e);
      },
      up(e) { fingers.delete(e.id); },
      update(dt) {
        time += dt;
        cannons.forEach((c, p) => {
          c.cool -= dt;
          c.safe -= dt;
          if (api.held(p, 'fire')) fire(p);
        });
        stepBalls(balls, map, dt);
        for (const b of balls) {
          const foe = cannons[1 - b.p];
          if (Math.hypot(b.x - foe.x, b.y - cy(1 - b.p)) < BODY + R) {
            b.life = 0;
            if (foe.safe > 0) continue;
            foe.safe = 0.8;
            cannons[b.p].hits++;
            api.burst(b.x, b.y, '#ffe36b', 18);
            api.shake(7);
            api.sfx('boom');
          }
        }
        balls = balls.filter((b) => b.life > 0 && b.y > -R && b.y < H + R);
        const [a, b] = cannons;
        if (a.hits >= WINS || b.hits >= WINS || time >= TIME) api.end(winnerOf(a.hits, b.hits), `Hits ${a.hits} to ${b.hits}`);
        cannons.forEach((c, p) => api.status(p, `Hits ${c.hits}/${WINS} · rival ${cannons[1 - p].hits} · ${Math.max(0, Math.ceil(TIME - time))}s`));
      },
      draw(g) {
        box(g, 0, 0, W, H, '#1d2b3a', 0);
        for (const p of [0, 1]) {
          box(g, 0, p ? 0 : H - RAIL, W, RAIL, `${COLORS[p]}22`, 0);
          if (time < 6) text(g, '◀ drag to move ▶', p ? W - 70 : 70, p ? 10 : H - 9, 11, '#ffffff80', p ? Math.PI : 0);
          text(g, String(cannons[p].hits), 30, H / 2 + (p ? -28 : 28), 34, COLORS[p], p ? Math.PI : 0);
        }
        box(g, 0, H / 2 - 1, W, 2, '#ffffff18', 0);
        for (const w of map.walls) {
          box(g, ...w, '#9fb4c8', 5);
          box(g, w[0] + 6, w[1] + 5, w[2] - 12, 4, '#dfeaf5', 2);
        }
        for (const [x, y, r] of map.pegs) {
          disc(g, x, y, r, '#9fb4c8');
          disc(g, x, y, r * 0.6, '#ffe36b');
        }
        cannons.forEach((c, p) => {
          const y = cy(p);
          const m = muzzle(c, p, H);
          const ux = m.vx / SPEED;
          const uy = m.vy / SPEED;
          for (let i = 1; i <= 6; i++) disc(g, m.x + ux * i * 11, m.y + uy * i * 11, 2, `${COLORS[p]}aa`);
          g.lineCap = 'round';
          g.strokeStyle = '#d7dee8';
          g.lineWidth = 11;
          g.beginPath();
          g.moveTo(c.x, y);
          g.lineTo(m.x, m.y);
          g.stroke();
          g.globalAlpha = c.safe > 0 && Math.floor(time * 12) % 2 ? 0.35 : 1;
          avatar(g, c.x, y, BODY, p);
          g.globalAlpha = 1;
          box(g, c.x - 16, y + (p ? -24 : 20), 32 * clamp(1 - c.cool / COOL, 0, 1), 4, '#ffe36b', 2);
        });
        for (const b of balls) {
          disc(g, b.x, b.y, R + 1.5, '#fff');
          disc(g, b.x, b.y, R - 0.5, COLORS[b.p]);
        }
      },
    };
  },
};
