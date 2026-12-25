import { box, bump, COLORS, disc, rand, shadow, text, W, winnerOf } from '../engine.js';
import { banner, cloud, drawAim, drawWind, hills, TURN, turnView } from './ballistics.js';

export const G = 500;
export const ROUNDS = 8;
export const HP = 100;
export const WIND = 60;
// Coordinates are the thrower's own view: ground at y = 0, thrower left, rival right.
export const HOME = 42;
export const FOE = W - HOME;
export const BODY = 22;
export const WALL = [W / 2 - 9, -150, 18, 150];
const SPLASH = 26;
// Same order for both players. drift scales the wind, heavy things barely notice it.
export const ITEMS = [
  { name: 'tomato', icon: '🍅', r: 8, dmg: 18, drift: 1 },
  { name: 'sandal', icon: '🩴', r: 9, dmg: 20, drift: 0.8 },
  { name: 'rubber duck', icon: '🦆', r: 11, dmg: 24, drift: 1.5 },
  { name: 'fish', icon: '🐟', r: 10, dmg: 22, drift: 0.9 },
  { name: 'watermelon', icon: '🍉', r: 15, dmg: 30, drift: 0.3 },
];

export const launch = (dx, dy, power) => {
  const v = 170 + power * 430;
  return { x: HOME, y: -52, vx: dx * v, vy: dy * v, t: 0 };
};

/** Advances a projectile. Returns { damage } once it lands or leaves, else null. */
export function lob(s, item, wind, dt) {
  const n = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * dt) / 4));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    s.vx += wind * item.drift * h;
    s.vy += G * h;
    s.x += s.vx * h;
    s.y += s.vy * h;
    s.t += h;
    const off = Math.hypot(s.x - FOE, s.y + BODY);
    if (off < BODY + item.r) return { damage: item.dmg };
    if (bump(s, item.r, WALL)) return { damage: 0 };
    if (s.y > -item.r) return { damage: Math.abs(s.x - FOE) < BODY + item.r + SPLASH ? Math.round(item.dmg / 2) : 0 };
    if (s.x < -60 || s.x > W + 60 || s.t > 8) return { damage: 0 };
  }
  return null;
}

/** Only checked after both have thrown, so the starter gets no edge. Returns winner, -1, or null to go on. */
export function verdict(hp, round) {
  if (hp[0] > 0 && hp[1] > 0 && round < ROUNDS) return null;
  return winnerOf(Math.max(0, hp[0]), Math.max(0, hp[1]));
}

/** The thrower's head: smug at rest, scared under fire, sore when hurt, out cold at zero. */
function head(g, x, y, mood) {
  disc(g, x, y, 14.5, '#3a2418');
  disc(g, x, y, 13, '#ffd2a1');
  g.strokeStyle = g.fillStyle = '#2b1a12';
  g.lineWidth = 1.8;
  g.lineCap = 'round';
  g.beginPath();
  for (const s of [-1, 1]) {
    const ex = x + s * 5;
    if (mood === 'out') {
      g.moveTo(ex - 2.5, y - 6);
      g.lineTo(ex + 2.5, y - 1);
      g.moveTo(ex + 2.5, y - 6);
      g.lineTo(ex - 2.5, y - 1);
    } else if (mood !== 'scared') {
      g.moveTo(ex - 3, y - (mood === 'sore' ? 3 + s * 1.5 : 4));
      g.lineTo(ex + 3, y - (mood === 'sore' ? 3 - s * 1.5 : 4));
    }
  }
  if (mood === 'smug') {
    g.moveTo(x - 4, y + 5);
    g.quadraticCurveTo(x + 2, y + 9, x + 7, y + 3);
  } else if (mood === 'sore') {
    g.moveTo(x - 5, y + 7);
    g.quadraticCurveTo(x, y + 2, x + 5, y + 7);
  } else if (mood === 'out') {
    g.moveTo(x - 4, y + 6);
    g.lineTo(x + 4, y + 6);
  }
  g.stroke();
  if (mood === 'smug' || mood === 'sore') for (const s of [-1, 1]) disc(g, x + s * 5, y - 2, 1.6, '#2b1a12');
  if (mood === 'sore') box(g, x - 4, y - 13, 12, 5, '#fff', 2); // plaster
  if (mood !== 'scared') return;
  for (const s of [-1, 1]) {
    disc(g, x + s * 5, y - 3, 3.6, '#fff');
    disc(g, x + s * 5, y - 2.5, 1.7, '#2b1a12');
  }
  disc(g, x, y + 6, 3, '#5a2a1c');
}

export default {
  id: 'throw',
  name: 'Throw',
  icon: '🍅',
  rule: 'Lob silly things over the wall at your rival. Most health left wins.',
  control: 'The scene turns to face you. Drag anywhere, pull back and release.',
  help: [
    'You throw from the left and your rival stands on the right. The scene turns to face whoever throws.',
    'Drag anywhere, pull away from where you want to throw, and release. The wall blocks everything.',
    'A direct hit does full damage and a near miss on the ground does half. Bigger things hit harder.',
    'The wind changes every round and pushes both throwers the same way. Heavy things drift less.',
    `Both always get the same number of throws. It ends after a knockout round or ${ROUNDS} rounds.`,
    `Most health left wins, equal health is a draw. After ${TURN} seconds the game throws for you.`,
  ],
  create(api) {
    const { H } = api;
    const floor = Math.round(H * 0.77);
    const first = Math.random() < 0.5 ? 0 : 1;
    const view = turnView(W, H, first);
    const hp = [HP, HP];
    let round = 0;
    let second = false;
    let turn = first;
    let wind = Math.round(rand(-WIND, WIND));
    let shot = null;
    let landed = null;
    let clock = TURN;
    let wait = 0;
    let message = '';
    const item = () => ITEMS[round % ITEMS.length];
    function shoot({ dx, dy, power }) {
      shot = launch(dx, dy, power);
      message = '';
      view.cancel();
      api.sfx('shot');
    }
    function resolve({ damage }) {
      const target = 1 - turn;
      hp[target] = Math.max(0, hp[target] - damage);
      landed = { x: shot.x, y: Math.min(shot.y, -item().r), icon: item().icon };
      shot = null;
      message = damage >= item().dmg ? `SPLAT! -${damage}` : damage ? `CLOSE! -${damage}` : 'MISSED';
      api.sfx(damage ? 'boom' : 'tap');
      if (damage) api.shake(damage / 3);
      wait = 1.6;
    }
    function next() {
      if (second) {
        const winner = verdict(hp, round + 1);
        if (winner !== null) return api.end(winner, `Health ${hp[0]} to ${hp[1]}`);
        round++;
        wind = Math.round(rand(-WIND, WIND));
      }
      second = !second;
      turn = (first + round + (second ? 1 : 0)) % 2;
      view.turnTo(turn);
      landed = null;
      message = '';
      clock = TURN;
    }
    return {
      down(e) { if (!shot && wait <= 0) view.down(e); },
      move(e) { view.move(e); },
      up(e) {
        const s = view.up(e);
        if (s && !shot && wait <= 0) shoot(s);
      },
      update(dt) {
        view.tick(dt);
        if (shot) {
          const result = lob(shot, item(), wind, dt);
          if (result) resolve(result);
        } else if (wait > 0) {
          wait -= dt;
          if (wait <= 0) next();
        } else if (view.ready) {
          clock -= dt;
          if (clock <= 0) {
            const a = rand(1.05, 1.3);
            shoot({ dx: Math.cos(a), dy: -Math.sin(a), power: rand(0.45, 0.75) });
          }
        }
        for (const p of [0, 1]) api.status(p, `HP ${hp[p]} · rival ${hp[1 - p]} · round ${round + 1}/${ROUNDS}`);
      },
      draw(g) {
        view.draw(g, (side) => {
          box(g, 0, 0, W, H, '#7cc4f0', 0);
          disc(g, 290, 140, 36, '#ffe36b40');
          disc(g, 290, 140, 26, '#ffe36b');
          cloud(g, 80, 130);
          cloud(g, 210, 205);
          hills(g, W, floor, 30, '#a7d5c9', 46, 88);
          hills(g, W, floor, 160, '#83c07c', 24, 66);
          box(g, 0, floor, W, H - floor, '#5d9c4a', 0);
          box(g, 0, floor, W, 3, '#8fd06f', 0);
          box(g, 0, floor + 18, W, H - floor, '#7a5433', 0);
          box(g, 0, floor + 62, W, H - floor, '#65442a', 0);
          g.save();
          g.translate(0, floor);
          const [wx, wy, ww, wh] = WALL;
          // The shadow on the grass shows where a flying thing is.
          if (shot) {
            const near = Math.max(0.35, 1 + shot.y / 500);
            shadow(g, shot.x, 3, item().r * 1.4 * near, 0.5 * near);
          }
          shadow(g, wx + ww / 2, 2, 14, 0.3);
          box(g, wx, wy, ww, wh, '#b5533c', 3);
          g.strokeStyle = '#f0d9c8';
          g.lineWidth = 1.5;
          for (let y = wy + 15; y < 0; y += 15) {
            g.beginPath();
            g.moveTo(wx, y);
            g.lineTo(wx + ww, y);
            g.stroke();
          }
          box(g, wx + ww - 5, wy, 5, wh, '#0003', 0);
          box(g, wx - 2, wy - 2, ww + 4, 6, '#d9775c', 2);
          [[HOME, side], [FOE, 1 - side]].forEach(([x, p], right) => {
            const mood = hp[p] <= 0 ? 'out' : hp[p] < 40 ? 'sore' : right ? 'scared' : 'smug';
            shadow(g, x, 1, 18, 0.3);
            box(g, x - 16, -34, 32, 34, COLORS[p], p ? 3 : 16);
            g.strokeStyle = '#fff';
            g.lineWidth = 2;
            g.beginPath();
            g.roundRect(x - 16, -34, 32, 34, p ? 3 : 16);
            g.stroke();
            text(g, p ? '■ 2' : '● 1', x, -15, 12);
            head(g, x, -46, mood);
            box(g, x - 34, -86, 68, 11, '#0009', 4);
            box(g, x - 33, -85, 66 * (hp[p] / HP), 9, COLORS[p], 3);
            text(g, String(hp[p]), x, -98, 15, '#06283d');
          });
          const it = item();
          if (shot) {
            g.save();
            g.translate(shot.x, shot.y);
            g.rotate(shot.t * 7);
            text(g, it.icon, 0, 1, it.r * 2.4);
            g.restore();
            if (shot.y < -floor + 120) text(g, '▲', shot.x, -floor + 125, 18, '#fff');
          } else if (landed) text(g, landed.icon, landed.x, landed.y, it.r * 2.4);
          else {
            text(g, it.icon, HOME + 16, -56, it.r * 2.4);
            const aim = view.aim();
            if (aim) {
              const v = launch(aim.dx, aim.dy, aim.power);
              drawAim(g, v.x, v.y, v.vx, v.vy, G, aim.power, 6);
            }
          }
          g.restore();
          drawWind(g, W / 2, 26, wind, WIND);
          text(g, `Now: ${it.name} · ${it.dmg} damage`, W / 2, 58, 14, '#06283d');
          banner(g, W, H - 28, turn, clock, message);
        });
      },
    };
  },
};
