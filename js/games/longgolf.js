import { box, clamp, COLORS, disc, NAMES, rand, shadow, text, W, winnerOf } from '../engine.js';
import { banner, cloud, drawAim, drawWind, hills, TURN, turnView } from './ballistics.js';

export const G = 400;
export const CAP = 8;
export const WIND = 45;
const CUP = 10;

// Terrain is [x, height] points. sand and water are [from, to] stretches; water lies below height 0.
export const HOLES = [
  { pts: [[0, 20], [160, 20], [330, 75], [480, 20], [640, 20], [800, 42], [1000, 42]], sand: [[500, 590]], water: [], cup: 885 },
  { pts: [[0, 40], [220, 40], [340, 20], [400, -30], [520, -30], [600, 20], [760, 62], [900, 32], [1150, 32]], sand: [[910, 965]], water: [[350, 590]], cup: 1045 },
  { pts: [[0, 60], [120, 60], [300, 20], [520, 20], [640, 75], [720, 75], [840, 20], [900, -30], [1010, -30], [1070, 30], [1300, 30]], sand: [[390, 470], [1085, 1130]], water: [[870, 1050]], cup: 1205 },
].map((h) => ({ ...h, len: h.pts.at(-1)[0] }));

export function ground({ pts }, x) {
  let i = 1;
  while (i < pts.length - 1 && x > pts[i][0]) i++;
  const [ax, ay] = pts[i - 1];
  const [bx, by] = pts[i];
  const slope = (by - ay) / (bx - ax);
  return { h: ay + slope * (clamp(x, ax, bx) - ax), slope };
}
const within = (x, spans) => spans.some(([a, b]) => x > a && x < b);
export const inSand = (hole, x) => within(x, hole.sand);

export const launch = (hole, x, dx, dy, power) => {
  const v = (60 + power * 460) * (inSand(hole, x) ? 0.65 : 1);
  return { x, y: ground(hole, x).h, vx: dx * v, vy: dy * v, air: true, slow: 0 };
};

/** Advances a ball (y is height, up is positive). Returns 'sunk', 'water', 'rest' or null. */
export function fly(b, hole, wind, dt) {
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 3));
  const step = dt / n;
  for (let i = 0; i < n; i++) {
    const sand = inSand(hole, b.x);
    if (b.air) {
      b.vx += wind * step;
      b.vy -= G * step;
      b.x += b.vx * step;
      b.y += b.vy * step;
      const { h, slope } = ground(hole, b.x);
      if (b.y <= h) {
        b.y = h;
        const c = 1 / Math.hypot(1, slope);
        const s = slope * c;
        const into = -b.vx * s + b.vy * c; // speed along the ground normal
        if (into < 0) {
          const keep = inSand(hole, b.x) ? 0.25 : 0.75;
          const along = (b.vx * c + b.vy * s) * keep;
          let out = -into * (inSand(hole, b.x) ? 0 : 0.35);
          if (out < 35) { out = 0; b.air = false; }
          b.vx = along * c - out * s;
          b.vy = along * s + out * c;
        }
      }
    } else {
      const { slope } = ground(hole, b.x);
      const c = 1 / Math.hypot(1, slope);
      const s = slope * c;
      let v = b.vx * c + b.vy * s - G * s * step;
      v = Math.sign(v) * Math.max(0, Math.abs(v) - (sand ? 600 : 150) * step);
      b.vx = v * c;
      b.vy = v * s;
      b.x += b.vx * step;
      b.y = ground(hole, b.x).h;
    }
    if (b.x < 6 || b.x > hole.len - 6) {
      b.x = clamp(b.x, 6, hole.len - 6);
      b.vx *= -0.4;
    }
    if (b.y < 0 && within(b.x, hole.water)) return 'water';
    const speed = Math.hypot(b.vx, b.vy);
    if (Math.abs(b.x - hole.cup) < CUP && b.y - ground(hole, b.x).h < 5 && speed < 230) return 'sunk';
    // Staying slow on the ground ends the shot, so a ball can never creep for ever.
    b.slow = !b.air && speed < 9 ? b.slow + step : 0;
    if (b.slow > 0.25) return 'rest';
  }
  return null;
}

export default {
  id: 'longgolf',
  name: 'Golf',
  icon: '🏌️',
  rule: `3 long holes, fewest strokes wins. ${CAP} shots per hole at most.`,
  control: 'The course turns to face you. Drag anywhere, pull back and release.',
  help: [
    'Three long holes seen from the side. The fewest total strokes wins and equal totals are a draw.',
    'You take turns and the scene turns to face you. Drag anywhere, pull away from where you want to hit, and release.',
    'Watch the wind arrows. Both players get the same wind for the same stroke number on a hole.',
    'Sand stops the ball and weakens the next shot. Water costs one extra stroke and you shoot again from before.',
    `Still not in after ${CAP} strokes: you score ${CAP + 1} for that hole.`,
    `After ${TURN} seconds without a shot the game shoots for you.`,
  ],
  create(api) {
    const { H } = api;
    const base = Math.round(H * 0.72);
    const starter = Math.random() < 0.5 ? 0 : 1;
    const view = turnView(W, H, starter);
    const totals = [0, 0];
    let index = 0;
    let turn = starter;
    let balls;
    let winds;
    let flying = null;
    let clock;
    let wait = 0;
    let time = 0;
    let message = '';
    let messageTime = 0;
    let cam = 0;
    const tee = () => {
      balls = [0, 1].map(() => ({ x: 60, strokes: 0, done: false }));
      winds = [];
      turn = index % 2 ? 1 - starter : starter;
      view.turnTo(turn);
      clock = TURN;
      say(`HOLE ${index + 1} of ${HOLES.length}`);
    };
    const say = (m) => { message = m; messageTime = 1.6; };
    tee();
    const windFor = (strokes) => (winds[strokes] ??= Math.round(rand(-WIND, WIND)));
    function shoot({ dx, dy, power }) {
      const b = balls[turn];
      message = '';
      flying = { ...launch(HOLES[index], b.x, dx, -dy, power), wind: windFor(b.strokes), from: b.x, t: 0 };
      b.strokes++;
      view.cancel();
      api.sfx('shot');
    }
    function settle(result) {
      const b = balls[turn];
      const at = flying;
      flying = null;
      if (result === 'water') {
        b.x = at.from;
        b.strokes++;
        say('SPLASH! +1');
        api.sfx('bad');
      } else b.x = at.x;
      if (result === 'sunk') {
        b.done = true;
        say(b.strokes === 1 ? 'HOLE IN ONE!' : `IN, ${b.strokes} STROKES`);
        api.sfx('good');
      } else if (b.strokes >= CAP) {
        b.done = true;
        b.strokes = CAP + 1;
        say('STROKE LIMIT');
      }
      wait = 1.3;
    }
    function next() {
      if (balls[0].done && balls[1].done) {
        totals[0] += balls[0].strokes;
        totals[1] += balls[1].strokes;
        if (index + 1 === HOLES.length) return api.end(winnerOf(totals[1], totals[0]), `Strokes ${totals[0]} to ${totals[1]}`);
        index++;
        return tee();
      }
      if (!balls[1 - turn].done) turn = 1 - turn;
      view.turnTo(turn);
      clock = TURN;
    }
    return {
      down(e) { if (!flying && wait <= 0) view.down(e); },
      move(e) { view.move(e); },
      up(e) {
        const shot = view.up(e);
        if (shot && !flying && wait <= 0) shoot(shot);
      },
      update(dt) {
        time += dt;
        view.tick(dt);
        const hole = HOLES[index];
        if (flying) {
          flying.t += dt;
          const result = fly(flying, hole, flying.wind, dt);
          if (result || flying.t > 15) settle(result || 'rest');
        } else if (wait > 0) {
          wait -= dt;
          if (wait <= 0) next();
        } else if (view.ready) {
          messageTime -= dt;
          clock -= dt;
          if (clock <= 0) {
            const dir = hole.cup > balls[turn].x ? 1 : -1;
            const a = rand(0.6, 1);
            shoot({ dx: dir * Math.cos(a), dy: -Math.sin(a), power: clamp(Math.sqrt(Math.abs(hole.cup - balls[turn].x) / 700), 0.15, 1) });
          }
        }
        for (const p of [0, 1]) {
          const b = balls[p];
          api.status(p, `Hole ${index + 1}/${HOLES.length} · total ${totals[p]} +${b.strokes} · ${b.done ? 'done' : turn === p ? 'YOU' : `${NAMES[turn]} plays`}`);
        }
        const focus = flying ? flying.x : balls[view.side].done ? HOLES[index].cup : balls[view.side].x;
        const goal = clamp(focus - (hole.cup > focus ? 110 : W - 110), 0, hole.len - W);
        cam = view.ready || !time ? cam + (goal - cam) * Math.min(1, 6 * dt) : goal;
      },
      draw(g) {
        const hole = HOLES[index];
        view.draw(g, (side) => {
          box(g, 0, 0, W, H, '#5aa9e6', 0);
          // The camera also climbs with a very high ball.
          const lift = flying ? Math.max(0, flying.y - (base - 110)) : 0;
          // Far things scroll slower, which gives the course depth.
          for (let x = 40; x < hole.len; x += 230) {
            const at = x - cam * 0.5;
            if (at > -60 && at < W + 60) cloud(g, at, base + lift * 0.5 - 250 - (x % 90));
          }
          hills(g, W, base + lift * 0.6, cam * 0.2, '#8cc7d8', 34, 96);
          hills(g, W, base + lift * 0.8, cam * 0.45 + 90, '#6fb58a', 20, 71);
          g.save();
          g.translate(-cam, base + lift);
          for (const [a, b] of hole.water) box(g, a, 0, b - a, H, '#1f6fc4', 0);
          const earth = (from, to, top, depth, color) => {
            g.fillStyle = color;
            g.beginPath();
            g.moveTo(from, depth);
            g.lineTo(from, -ground(hole, from).h + top);
            for (const [x, h] of hole.pts) if (x > from && x < to) g.lineTo(x, -h + top);
            g.lineTo(to, -ground(hole, to).h + top);
            g.lineTo(to, depth);
            g.fill();
          };
          earth(0, hole.len, 0, H, '#3f9b54');
          earth(0, hole.len, 14, H, '#6d4a2c');
          earth(0, hole.len, 52, H, '#5c3d25');
          earth(0, hole.len, 110, H, '#4d321f');
          earth(hole.cup - 60, hole.cup + 60, 0, -ground(hole, hole.cup).h + 9, '#7fd86b');
          for (const [a, b] of hole.sand) earth(a, b, 0, -Math.min(ground(hole, a).h, ground(hole, b).h) + 12, '#ecd592');
          for (const [a, b] of hole.water) {
            g.fillStyle = '#2d8ae0cc';
            const left = a + (b - a) * 0.04;
            g.fillRect(left, 0, b - left - 6, 12);
            text(g, '〰 〰 〰', (a + b) / 2, 8, 16, '#dff0ff');
          }
          const c = -ground(hole, hole.cup).h;
          box(g, hole.cup - CUP, c, CUP * 2, 14, '#14210f', 3);
          box(g, hole.cup - 1, c - 56, 3, 62, '#fff', 1);
          // The flag flutters with the wind of this shot.
          const blow = Math.sign(flying ? flying.wind : windFor(balls[side].strokes)) || 1;
          const flap = Math.sin(time * 5) * 2.5;
          g.fillStyle = '#ffe36b';
          g.beginPath();
          g.moveTo(hole.cup, c - 56);
          g.lineTo(hole.cup + blow * 26, c - 50 + flap);
          g.lineTo(hole.cup, c - 41);
          g.fill();
          const marker = (p, x, y, alpha) => {
            g.globalAlpha = alpha;
            disc(g, x, y - 6, 7, '#fff');
            if (p) box(g, x - 3.5, y - 9.5, 7, 7, COLORS[p], 1);
            else disc(g, x, y - 6, 4, COLORS[p]);
            g.globalAlpha = 1;
          };
          [1 - turn, turn].forEach((p) => {
            const b = balls[p];
            if (b.done || (flying && p === turn)) return;
            marker(p, b.x, -ground(hole, b.x).h, p === turn ? 1 : 0.5);
          });
          if (flying) {
            // The shadow on the ground shows where a high ball is.
            const floor = ground(hole, flying.x).h;
            const fade = Math.max(0.3, 1 - (flying.y - floor) / 260);
            shadow(g, flying.x, -floor, 8 * fade, 0.5 * fade);
            marker(turn, flying.x, -flying.y, 1);
          }
          const b = balls[turn];
          const aim = view.aim();
          if (!b.done && !flying) {
            const y = -ground(hole, b.x).h;
            text(g, '▼', b.x, y - 26 - Math.sin(time * 6) * 3, 14, COLORS[turn]);
            if (aim) {
              const v = launch(hole, b.x, aim.dx, -aim.dy, aim.power);
              drawAim(g, b.x, y - 6, v.vx, -v.vy, G, aim.power);
            }
          }
          g.restore();
          // Whole-course map with both balls and the flag.
          const k = (W - 24) / hole.len;
          box(g, 6, 6, W - 12, 42, '#0007', 8);
          g.strokeStyle = '#9be08a';
          g.lineWidth = 2;
          g.beginPath();
          hole.pts.forEach(([x, h], i) => g[i ? 'lineTo' : 'moveTo'](12 + x * k, 36 - h * 0.18));
          g.stroke();
          for (const [a, b2] of hole.water) box(g, 12 + a * k, 36, (b2 - a) * k, 5, '#4fb0ff', 2);
          text(g, '⛳', 12 + hole.cup * k, 22, 14);
          for (const p of [0, 1]) {
            const x = flying && p === turn ? flying.x : balls[p].x;
            if (balls[p].done) continue;
            if (p) box(g, 8 + x * k, 24 - p * 8, 8, 8, COLORS[p], 1);
            else disc(g, 12 + x * k, 30, 4.5, COLORS[p]);
          }
          drawWind(g, W / 2, 68, flying ? flying.wind : windFor(balls[side].strokes), WIND);
          const left = Math.round(Math.abs(hole.cup - (flying ? flying.x : b.x)) / 4);
          text(g, `${left} yd to the cup`, W / 2, 94, 13, '#062a4a');
          banner(g, W, H - 28, turn, clock, messageTime > 0 || wait > 0 ? message : '');
        });
      },
    };
  },
};
