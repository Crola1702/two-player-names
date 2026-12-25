import { avatar, box, bump, clamp, COLORS, disc, NAMES, rand, text, W, winnerOf } from '../engine.js';

const CW = 360; // course size
const CH = 480;
export const BR = 7;
const CUP = 12;
const EDGE = 8;
export const CAP = 6;
const TEE = { x: 180, y: 430 };

// Rectangles are [x, y, width, height]. Walls are at least 16 thick.
export const HOLES = [
  { cup: [180, 80], walls: [[60, 220, 80, 16], [220, 220, 80, 16]] },
  { cup: [80, 90], walls: [[0, 230, 250, 20]] },
  { cup: [180, 80], walls: [[165, 290, 30, 30]], sand: [[60, 150, 110, 70], [210, 190, 100, 70]] },
  { cup: [270, 90], walls: [], water: [[0, 220, 135, 60], [225, 220, 135, 60]] },
  { cup: [180, 75], walls: [[0, 270, 110, 18], [250, 270, 110, 18]], mover: { y: 190, w: 70, h: 16, from: 50, to: 240, period: 3.6 } },
];

const inside = (b, rects = []) => rects.some(([x, y, w, h]) => b.x > x && b.x < x + w && b.y > y && b.y < y + h);
export function moverRect({ mover: m }, t) {
  return [m.from + (m.to - m.from) * (0.5 - 0.5 * Math.cos((t / m.period) * Math.PI * 2)), m.y, m.w, m.h];
}
function bounce(b, n) {
  const dot = n ? b.vx * n[0] + b.vy * n[1] : 0;
  if (dot < 0) {
    b.vx -= 1.75 * dot * n[0];
    b.vy -= 1.75 * dot * n[1];
  }
}
function keepIn(b) {
  const x = clamp(b.x, EDGE + BR, CW - EDGE - BR);
  const y = clamp(b.y, EDGE + BR, CH - EDGE - BR);
  if (x !== b.x) b.vx *= -0.75;
  if (y !== b.y) b.vy *= -0.75;
  b.x = x;
  b.y = y;
}

/** Advances a rolling ball. Returns 'sunk', 'water', 'rest' or null while still rolling. */
export function roll(b, hole, t, dt) {
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 3));
  const h = dt / n;
  const walls = hole.mover ? [...hole.walls, moverRect(hole, t)] : hole.walls;
  for (let i = 0; i < n; i++) {
    const v = Math.hypot(b.vx, b.vy);
    const next = v - (90 + v * 0.7) * (inside(b, hole.sand) ? 4 : 1) * h;
    if (next < 6) {
      b.vx = b.vy = 0;
      return 'rest';
    }
    b.vx *= next / v;
    b.vy *= next / v;
    b.x += b.vx * h;
    b.y += b.vy * h;
    for (const w of walls) bounce(b, bump(b, BR, w));
    keepIn(b);
    if (inside(b, hole.water)) return 'water';
    if (Math.hypot(b.x - hole.cup[0], b.y - hole.cup[1]) < CUP && next < 260) return 'sunk';
  }
  return null;
}

export const speedFor = (power) => 80 + power * 540;

export default {
  id: 'golf',
  name: 'Mini Golf',
  icon: '⛳',
  rule: `5 holes, fewest strokes wins. ${CAP} shots per hole at most.`,
  control: 'On your turn drag anywhere, pull back and release.',
  help: [
    'Five holes. The fewest total strokes wins. Equal totals are a draw.',
    'You take turns, one shot each. On your turn drag anywhere, pull away from where you want to go, and release.',
    'Each player has a ball, and the balls pass through each other. A ball that is too fast rolls over the cup.',
    'Sand slows the ball. Water sends it back and costs one extra stroke. The bar on hole 5 moves.',
    `Still not in after ${CAP} strokes: you score ${CAP + 1} for that hole.`,
    'After 20 seconds without a shot the game shoots for you.',
  ],
  create(api) {
    const { H } = api;
    const s = Math.min(1, H / CH);
    const ox = (W - CW * s) / 2;
    const oy = (H - CH * s) / 2;
    const totals = [0, 0];
    let index = 0;
    let turn = Math.random() < 0.5 ? 0 : 1;
    const starter = turn;
    let balls;
    let rolling = false;
    let from;
    let drag = null;
    let clock;
    let time = 0;
    let shotTime = 0;
    let wait = 0;
    let message = '';
    let messageTime = 0;
    const tee = () => {
      balls = [0, 1].map(() => ({ ...TEE, vx: 0, vy: 0, strokes: 0, done: false }));
      turn = index % 2 ? 1 - starter : starter;
      clock = 20;
      drag = null;
    };
    tee();
    const say = (m) => { message = m; messageTime = 1.5; };
    const screen = (b) => [ox + b.x * s, oy + b.y * s];
    function shoot(dx, dy, power) {
      const b = balls[turn];
      from = { x: b.x, y: b.y };
      b.vx = dx * speedFor(power);
      b.vy = dy * speedFor(power);
      b.strokes++;
      rolling = true;
      shotTime = 0;
      api.sfx('shot');
    }
    function settle(result) {
      const b = balls[turn];
      rolling = false;
      b.vx = b.vy = 0;
      if (result === 'sunk') {
        b.done = true;
        say(b.strokes === 1 ? 'HOLE IN ONE!' : `IN, ${b.strokes} STROKES`);
        api.sfx('good');
        api.burst(...screen(b), '#ffe36b', 24);
      } else {
        if (result === 'water') {
          Object.assign(b, from);
          b.strokes++;
          say('SPLASH! +1');
          api.sfx('bad');
        }
        if (b.strokes >= CAP) {
          b.done = true;
          b.strokes = CAP + 1;
          say('STROKE LIMIT');
        }
      }
      if (balls[0].done && balls[1].done) {
        totals[0] += balls[0].strokes;
        totals[1] += balls[1].strokes;
        wait = 1.8;
      } else if (!balls[1 - turn].done) turn = 1 - turn;
      clock = 20;
    }
    const pull = () => {
      const dx = drag.sx - drag.x;
      const dy = drag.sy - drag.y;
      const len = Math.hypot(dx, dy);
      return { dx: dx / (len || 1), dy: dy / (len || 1), power: clamp((len - 12) / 110, 0, 1) };
    };
    return {
      down(e) {
        if (!rolling && wait <= 0 && !drag) drag = { id: e.id, sx: e.x, sy: e.y, x: e.x, y: e.y };
      },
      move(e) {
        if (drag?.id === e.id) Object.assign(drag, { x: e.x, y: e.y });
      },
      up(e) {
        if (drag?.id !== e.id) return;
        if (!e.cancelled) {
          const { dx, dy, power } = pull();
          if (power > 0) shoot(dx, dy, power);
        }
        drag = null;
      },
      update(dt) {
        time += dt;
        messageTime -= dt;
        const hole = HOLES[index];
        if (wait > 0) {
          wait -= dt;
          if (wait <= 0) {
            if (++index < HOLES.length) tee();
            else {
              index--;
              api.end(winnerOf(totals[1], totals[0]), `Strokes ${totals[0]} to ${totals[1]}`);
            }
          }
        } else if (rolling) {
          shotTime += dt;
          const result = roll(balls[turn], hole, time, dt);
          // Hard cap so a shot can never hang.
          if (result || shotTime > 10) settle(result || 'rest');
        } else {
          clock -= dt;
          if (clock <= 0) {
            drag = null;
            const b = balls[turn];
            const a = Math.atan2(hole.cup[1] - b.y, hole.cup[0] - b.x) + rand(-0.5, 0.5);
            shoot(Math.cos(a), Math.sin(a), rand(0.3, 0.9));
          }
        }
        // The moving bar shoves a resting ball aside instead of passing through it.
        if (hole.mover) {
          balls.forEach((b, p) => {
            if (!b.done && !(rolling && p === turn) && bump(b, BR, moverRect(hole, time))) keepIn(b);
          });
        }
        for (const p of [0, 1]) {
          const now = balls[p].strokes;
          api.status(p, `Hole ${index + 1}/${HOLES.length} · score ${totals[p] + (wait > 0 ? 0 : now)} · ${turn === p && !balls[p].done ? (rolling ? 'rolling' : `SHOOT ${Math.ceil(clock)}s`) : balls[p].done ? 'done' : `${NAMES[turn]} plays`}`);
        }
      },
      draw(g) {
        const hole = HOLES[index];
        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        box(g, 0, 0, CW, CH, '#6d4a2c', 14);
        box(g, EDGE, EDGE, CW - EDGE * 2, CH - EDGE * 2, '#2f8f54', 6);
        for (const r of hole.sand || []) box(g, ...r, '#e3cd8a', 18);
        for (const r of hole.water || []) {
          box(g, ...r, '#2477c9', 8);
          text(g, '〰 〰', r[0] + r[2] / 2, r[1] + r[3] / 2, 20, '#bfe0ff');
        }
        for (const r of hole.walls) box(g, ...r, '#c28d4b', 4);
        if (hole.mover) box(g, ...moverRect(hole, time), '#ffe36b', 6);
        box(g, TEE.x - 24, TEE.y - 10, 48, 20, '#ffffff22', 6);
        disc(g, hole.cup[0], hole.cup[1], CUP, '#0c1a10');
        box(g, hole.cup[0] - 1, hole.cup[1] - 34, 3, 34, '#fff', 1);
        box(g, hole.cup[0] + 2, hole.cup[1] - 34, 18, 12, '#ffe36b', 2);
        [1 - turn, turn].forEach((p) => {
          const b = balls[p];
          if (b.done) return;
          g.globalAlpha = p === turn ? 1 : 0.45;
          disc(g, b.x, b.y, BR + 2, COLORS[p]);
          if (p) box(g, b.x - 4, b.y - 4, 8, 8, '#fff', 1);
          else disc(g, b.x, b.y, 4.5, '#fff');
          g.globalAlpha = 1;
        });
        const b = balls[turn];
        if (drag) {
          const { dx, dy, power } = pull();
          if (power > 0) {
            g.setLineDash([6, 6]);
            g.strokeStyle = power > 0.75 ? '#ff8a80' : '#fff';
            g.lineWidth = 3;
            g.beginPath();
            g.moveTo(b.x, b.y);
            g.lineTo(b.x + dx * (30 + power * 130), b.y + dy * (30 + power * 130));
            g.stroke();
            g.setLineDash([]);
          }
        }
        g.restore();
        avatar(g, turn ? 22 : W - 22, turn ? 22 : H - 22, 13, turn);
        if (messageTime > 0 && message) {
          box(g, W / 2 - 95, H / 2 - 36, 190, 72, '#000d', 10);
          text(g, message, W / 2, H / 2 + 16, 17);
          text(g, message, W / 2, H / 2 - 16, 17, '#fff', Math.PI);
        }
      },
    };
  },
};
