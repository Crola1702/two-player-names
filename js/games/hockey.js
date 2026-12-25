import { avatar, box, clamp, COLORS, disc, rand, text, W, winnerOf } from '../engine.js';

export const RP = 15; // puck
export const RM = 30; // mallet
const GOAL = 130;
export const VMAX = 800;
const MSPEED = 1500;
const WIN = 7;

/**
 * Advances puck and mallets. Mallets chase their finger target inside their own half.
 * Returns the scoring player, or -1.
 */
export function hockeyStep(puck, mallets, H, dt) {
  const n = Math.max(1, Math.ceil(((VMAX + MSPEED) * dt) / 8));
  const h = dt / n;
  const min = RP + RM;
  const normal = (m, p) => {
    const dx = puck.x - m.x;
    const dy = puck.y - m.y;
    const d = Math.hypot(dx, dy);
    return d >= min ? null : d ? [dx / d, dy / d] : [0, p ? 1 : -1];
  };
  for (let i = 0; i < n; i++) {
    mallets.forEach((m, p) => {
      const dx = clamp(m.tx, RM, W - RM) - m.x;
      const dy = clamp(m.ty, p ? RM : H / 2 + RM, p ? H / 2 - RM : H - RM) - m.y;
      const k = Math.min(1, (MSPEED * h) / (Math.hypot(dx, dy) || 1));
      m.x += dx * k;
      m.y += dy * k;
      m.vx = (dx * k) / h;
      m.vy = (dy * k) / h;
    });
    const drag = Math.exp(-0.25 * h);
    puck.vx *= drag;
    puck.vy *= drag;
    puck.x += puck.vx * h;
    puck.y += puck.vy * h;
    mallets.forEach((m, p) => {
      const c = normal(m, p);
      if (!c) return;
      const [nx, ny] = c;
      puck.x = m.x + nx * min;
      puck.y = m.y + ny * min;
      const rel = (puck.vx - m.vx) * nx + (puck.vy - m.vy) * ny;
      if (rel < 0) {
        puck.vx -= 1.85 * rel * nx;
        puck.vy -= 1.85 * rel * ny;
      }
    });
    const speed = Math.hypot(puck.vx, puck.vy);
    if (speed > VMAX) {
      puck.vx *= VMAX / speed;
      puck.vy *= VMAX / speed;
    }
    if (puck.x < RP) { puck.x = RP; puck.vx = Math.abs(puck.vx) * 0.9; }
    if (puck.x > W - RP) { puck.x = W - RP; puck.vx = -Math.abs(puck.vx) * 0.9; }
    const mouth = Math.abs(puck.x - W / 2) < GOAL / 2 - RP / 2;
    if (mouth && puck.y < 0) return 0;
    if (mouth && puck.y > H) return 1;
    if (!mouth && puck.y < RP) { puck.y = RP; puck.vy = Math.abs(puck.vy) * 0.9; }
    if (!mouth && puck.y > H - RP) { puck.y = H - RP; puck.vy = -Math.abs(puck.vy) * 0.9; }
    // A wall wins over a mallet: the mallet yields, so the puck is never squeezed through or trapped.
    mallets.forEach((m, p) => {
      const c = normal(m, p);
      if (c) { m.x = puck.x - c[0] * min; m.y = puck.y - c[1] * min; }
    });
  }
  return -1;
}

export default {
  id: 'hockey',
  name: 'Air Hockey',
  icon: '🏒',
  rule: `Knock the puck into the other goal. First to ${WIN}. 90s limit.`,
  control: 'Drag your mallet with a finger, on your own half.',
  help: [
    `Score in the goal on your rival's side. First to ${WIN} goals wins.`,
    'Put a finger on your half and drag: your mallet follows it and cannot cross the middle line.',
    'After a goal the player who conceded gets the puck.',
    'A puck left still for 5 seconds gets a nudge.',
    'After 90 seconds the higher score wins. Equal scores are a draw.',
  ],
  early: true,
  create(api) {
    const { H } = api;
    const mallets = [0, 1].map((p) => ({ x: W / 2, y: p ? 60 : H - 60, tx: W / 2, ty: p ? 60 : H - 60, vx: 0, vy: 0, finger: null }));
    const score = [0, 0];
    const puck = {};
    const serve = (p) => Object.assign(puck, { x: W / 2, y: H / 2 + (p ? -80 : 80), vx: 0, vy: 0 });
    serve(Math.random() < 0.5 ? 0 : 1);
    let time = 90;
    let wait = 0;
    let idle = 0;
    let conceded = 0;
    const aim = (m, e) => { m.tx = e.x; m.ty = e.y; };
    return {
      down(e) {
        const m = mallets[e.y < H / 2 ? 1 : 0];
        if (m.finger === null) { m.finger = e.id; aim(m, e); }
      },
      move(e) { mallets.forEach((m) => m.finger === e.id && aim(m, e)); },
      up(e) { mallets.forEach((m) => { if (m.finger === e.id) m.finger = null; }); },
      update(dt) {
        time -= dt;
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) serve(conceded);
        } else {
          const before = Math.hypot(puck.vx, puck.vy);
          const scorer = hockeyStep(puck, mallets, H, dt);
          const speed = Math.hypot(puck.vx, puck.vy);
          if (speed > before + 60) api.sfx('hit');
          idle = speed < 30 ? idle + dt : 0;
          if (idle > 5) {
            idle = 0;
            puck.vx = rand(-90, 90);
            puck.vy = puck.y < H / 2 ? 160 : -160;
          }
          if (scorer >= 0) {
            score[scorer]++;
            conceded = 1 - scorer;
            wait = 1;
            api.burst(puck.x, scorer ? H - 6 : 6, COLORS[scorer], 30);
            api.shake(8);
            api.sfx('good');
          }
        }
        if (Math.max(...score) >= WIN || time <= 0) api.end(winnerOf(...score), `Goals ${score[0]} to ${score[1]}`);
        for (const p of [0, 1]) api.status(p, `${score[p]} : ${score[1 - p]} · ${Math.max(0, Math.ceil(time))}s`);
      },
      draw(g) {
        box(g, 0, 0, W, H, '#10324a', 0);
        box(g, 0, H / 2 - 1.5, W, 3, '#ffffff55', 0);
        g.strokeStyle = '#ffffff55';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(W / 2, H / 2, 55, 0, 7);
        g.stroke();
        box(g, W / 2 - GOAL / 2, -8, GOAL, 16, COLORS[1], 6);
        box(g, W / 2 - GOAL / 2, H - 8, GOAL, 16, COLORS[0], 6);
        text(g, String(score[0]), W - 30, H / 2 + 28, 30, COLORS[0]);
        text(g, String(score[1]), 30, H / 2 - 28, 30, COLORS[1], Math.PI);
        if (wait <= 0) {
          disc(g, puck.x, puck.y, RP, '#f4f4f4');
          disc(g, puck.x, puck.y, RP - 5, '#22243a');
        }
        mallets.forEach((m, p) => {
          disc(g, m.x, m.y, RM, `${COLORS[p]}88`);
          avatar(g, m.x, m.y, 18, p);
        });
      },
    };
  },
};
