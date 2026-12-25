import { avatar, box, bump, COLORS, disc, rand, text, W, winnerOf } from '../engine.js';
import { banner, drawAim, TURN, turnView } from './ballistics.js';

export const G = 400;
export const C = 20; // tower cell
export const COLS = 5;
export const TX = W - COLS * C - 8; // rival tower, in the shooter's view
export const SLING = { x: 134, y: -58 };
const TICK = 0.09;

// Same order for both players.
export const BIRDS = [
  { kind: 'zip', name: 'Zip', tip: 'tap: dash', color: '#ffd23f', r: 9 },
  { kind: 'trio', name: 'Trio', tip: 'tap: split in 3', color: '#37c8ab', r: 9 },
  { kind: 'anvil', name: 'Plum', tip: 'tap: slam down', color: '#a56cf0', r: 12 },
];
export const SHOTS = 6;

const HPS = { wood: 1.2, stone: 2.6, egg: 0.4 };
/** Grid pieces [column, row from the ground, width, height, kind]. */
const PLAN = [
  [0, 0, 1, 2, 'stone'], [1, 0, 1, 1, 'egg'], [2, 0, 1, 2, 'wood'], [3, 0, 1, 1, 'egg'], [4, 0, 1, 2, 'stone'],
  [0, 2, 3, 1, 'wood'], [3, 2, 2, 1, 'wood'],
  [1, 3, 1, 2, 'wood'], [2, 3, 1, 1, 'egg'], [3, 3, 1, 2, 'wood'],
  [1, 5, 3, 1, 'stone'], [2, 6, 1, 1, 'egg'],
];
export const tower = () => PLAN.map(([x, y, w, h, kind]) => ({ x, y, w, h, kind, hp: HPS[kind], fell: 0 }));

/** A piece stands if it is on the ground or what is under it spans its centre. */
export function supported(p, pieces) {
  if (p.y === 0) return true;
  let lo = Infinity;
  let hi = -Infinity;
  for (let x = p.x; x < p.x + p.w; x++) {
    if (pieces.some((q) => q !== p && q.hp > 0 && x >= q.x && x < q.x + q.w && p.y - 1 >= q.y && p.y - 1 < q.y + q.h)) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x + 1);
    }
  }
  return lo <= p.x + p.w / 2 && p.x + p.w / 2 <= hi;
}

/** One row of collapse. Returns false once everything is still. Every true call lowers or breaks a piece. */
export function settle(pieces) {
  let changed = false;
  for (const p of pieces.filter((q) => q.hp > 0).sort((a, b) => a.y - b.y)) {
    if (!supported(p, pieces)) {
      p.y--;
      p.fell++;
      changed = true;
    } else if (p.fell) {
      // Landing: eggs never survive a fall, long drops break anything, and falling weight crushes eggs.
      if (p.kind === 'egg' || p.fell >= 3) p.hp = 0;
      for (const q of pieces) {
        if (q.kind === 'egg' && q.y + 1 === p.y && q.x >= p.x && q.x < p.x + p.w) q.hp = 0;
      }
      p.fell = 0;
      changed = true;
    }
  }
  return changed;
}

export const rect = (p) => [TX + p.x * C, -(p.y + p.h) * C, p.w * C, p.h * C];
export const score = (pieces) => pieces.reduce((n, p) => n + (p.hp > 0 ? 0 : p.kind === 'egg' ? 5 : 1), 0);
const eggs = (pieces) => pieces.filter((p) => p.kind === 'egg' && p.hp > 0).length;

export const launch = (dx, dy, power) => {
  const v = 130 + power * 330;
  return { x: SLING.x, y: SLING.y, vx: dx * v, vy: dy * v };
};

/** Advances one bird against the rival tower. Returns true when it is spent. */
export function soar(b, pieces, dt, onHit) {
  b.t = (b.t || 0) + dt;
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 4));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    b.vy += G * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    if (b.y > -b.r) {
      b.y = -b.r;
      b.vy *= -0.3;
      b.vx *= 0.9;
    }
    for (const p of pieces) {
      if (p.hp <= 0) continue;
      const normal = bump(b, b.r, rect(p));
      if (!normal) continue;
      const into = b.vx * normal[0] + b.vy * normal[1];
      if (into >= 0) continue;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > 60) p.hp -= (speed / 260) * (b.heavy ? 2 : 1);
      b.hits = (b.hits || 0) + 1;
      if (p.hp <= 0) {
        b.vx *= 0.6;
        b.vy *= 0.6;
      } else {
        b.vx = (b.vx - 1.4 * into * normal[0]) * 0.8;
        b.vy = (b.vy - 1.4 * into * normal[1]) * 0.8;
      }
      onHit?.(b, p, speed);
    }
  }
  b.slow = Math.hypot(b.vx, b.vy) < 45 && b.y > -b.r - 3 ? (b.slow || 0) + dt : 0;
  return b.slow > 0.2 || b.t > 5 || b.hits >= 8 || b.x > W + 30 || b.x < -30;
}

export function ability(b, kind) {
  if (kind === 'zip') return [{ ...b, vx: b.vx * 1.8, vy: b.vy * 1.8 }];
  if (kind === 'anvil') return [{ ...b, vx: b.vx * 0.15, vy: 450, heavy: true }];
  return [-90, 0, 90].map((d) => ({ ...b, vy: b.vy + d, r: 7 }));
}

function drawBird(g, x, y, r, color) {
  // A round, cheerful chick: tuft, closed smiling eyes and a small beak.
  disc(g, x, y, r, color);
  disc(g, x - r * 0.1, y - r, r * 0.25, color);
  disc(g, x + r * 0.2, y + r * 0.35, r * 0.5, '#fff6');
  g.strokeStyle = '#222';
  g.lineWidth = 1.6;
  for (const dx of [0.05, 0.6]) {
    g.beginPath();
    g.arc(x + r * dx, y - r * 0.15, r * 0.2, Math.PI, 0);
    g.stroke();
  }
  g.fillStyle = '#ff8a2a';
  g.beginPath();
  g.moveTo(x + r * 0.8, y);
  g.lineTo(x + r * 1.45, y + r * 0.2);
  g.lineTo(x + r * 0.75, y + r * 0.45);
  g.fill();
}

function drawTower(g, pieces, p) {
  for (const q of pieces) {
    if (q.hp <= 0) continue;
    const [x, y, w, h] = rect(q);
    if (q.kind === 'egg') {
      box(g, x + 1, y + h - 5, w - 2, 5, '#8a5a2b', 2);
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(x + w / 2, y + h / 2 - 1, 7, 9, 0, 0, 7);
      g.fill();
      if (p) box(g, x + w / 2 - 3, y + h / 2 - 3, 6, 6, COLORS[p], 1);
      else disc(g, x + w / 2, y + h / 2, 3.5, COLORS[p]);
    } else {
      box(g, x + 0.5, y + 0.5, w - 1, h - 1, q.kind === 'wood' ? '#c98d4a' : '#8d93a6', 3);
      box(g, x + 4, y + 4, w - 8, h - 8, q.kind === 'wood' ? '#a86f34' : '#73798c', 2);
      if (q.hp < HPS[q.kind]) text(g, '⚡', x + w / 2, y + h / 2, 13);
    }
  }
}

export default {
  id: 'birds',
  name: 'Happy Birds',
  icon: '🐦',
  rule: `Sling ${SHOTS} birds each at the rival nest tower. Break more to win.`,
  control: 'Drag anywhere, pull back and release. Tap in flight for the trick.',
  help: [
    'Your tower is on the left and the rival tower on the right. The scene turns to face whoever shoots.',
    'Drag anywhere, pull back and release to sling your bird. Tap once while it flies to use its trick.',
    'Zip dashes forward, Trio splits into three, Plum slams straight down with double force.',
    'Eggs break when hit, crushed or dropped. Blocks that lose their support fall down.',
    'A broken block is 1 point and an egg is 5. More points wins, equal points is a draw.',
    `${SHOTS} birds each, fewer if a nest runs out of eggs after equal turns. After ${TURN} seconds the game shoots for you.`,
  ],
  create(api) {
    const { H } = api;
    const floor = Math.round(H * 0.72);
    const first = Math.random() < 0.5 ? 0 : 1;
    const view = turnView(W, H, first);
    const towers = [tower(), tower()]; // towers[p] belongs to p
    let round = 0;
    let second = false;
    let turn = first;
    let flock = [];
    let flying = false;
    let used = false;
    let clock = TURN;
    let tick = 0;
    let wait = 0;
    let message = '';
    const bird = () => BIRDS[round % BIRDS.length];
    const points = (p) => score(towers[1 - p]);
    function shoot({ dx, dy, power }) {
      flock = [{ ...launch(dx, dy, power), r: bird().r }];
      flying = true;
      used = false;
      view.cancel();
      api.sfx('shot');
    }
    function next() {
      if (second) {
        if (round + 1 >= SHOTS || !eggs(towers[0]) || !eggs(towers[1])) {
          return api.end(winnerOf(points(0), points(1)), `Points ${points(0)} to ${points(1)}`);
        }
        round++;
      }
      second = !second;
      turn = (first + round + (second ? 1 : 0)) % 2;
      view.turnTo(turn);
      message = '';
      clock = TURN;
    }
    function onHit(b, p, speed) {
      if (speed < 90) return;
      const [x, y, w, h] = rect(p);
      const sx = x + w / 2;
      const sy = floor + y + h / 2;
      api.burst(turn ? W - sx : sx, turn ? H - sy : sy, p.kind === 'egg' ? '#fff7d0' : '#d9a468', p.hp <= 0 ? 12 : 4);
      api.sfx(p.hp <= 0 ? 'boom' : 'hit');
      if (p.hp <= 0) api.shake(5);
    }
    return {
      down(e) {
        if (flying) {
          if (!used && flock.length) {
            used = true;
            flock = ability(flock[0], bird().kind);
            api.sfx('good');
          }
        } else if (wait <= 0) view.down(e);
      },
      move(e) { view.move(e); },
      up(e) {
        const s = view.up(e);
        if (s && !flying && wait <= 0) shoot(s);
      },
      update(dt) {
        view.tick(dt);
        const target = towers[1 - turn];
        // The tower keeps collapsing row by row while and after the birds fly.
        tick += dt;
        let moving = true;
        if (tick >= TICK) {
          tick = 0;
          moving = settle(target);
        }
        if (flying) {
          flock = flock.filter((b) => !soar(b, target, dt, onHit));
          if (!flock.length && !moving) {
            flying = false;
            wait = 1.2;
            message = `${points(turn)} POINTS`;
          }
        } else if (wait > 0) {
          wait -= dt;
          if (wait <= 0) next();
        } else if (view.ready) {
          clock -= dt;
          if (clock <= 0) {
            const a = rand(0.45, 0.8);
            shoot({ dx: Math.cos(a), dy: -Math.sin(a), power: rand(0.45, 0.8) });
          }
        }
        for (const p of [0, 1]) api.status(p, `${points(p)} pts · ${eggs(towers[p])} eggs safe · bird ${round + 1}/${SHOTS}`);
      },
      draw(g) {
        view.draw(g, (side) => {
          box(g, 0, 0, W, H, '#9fdcff', 0);
          disc(g, 70, floor + 30, 120, '#8fd17a');
          disc(g, 270, floor + 50, 130, '#7fc56c');
          box(g, 0, floor, W, H - floor, '#5d9c4a', 0);
          box(g, 0, floor + 14, W, H - floor, '#7a5433', 0);
          g.save();
          g.translate(0, floor);
          // My own tower, mirrored on the left.
          g.save();
          g.translate(W, 0);
          g.scale(-1, 1);
          drawTower(g, towers[side], side);
          g.restore();
          drawTower(g, towers[1 - side], 1 - side);
          const me = bird();
          const aim = view.aim();
          const loaded = !flying && wait <= 0;
          const at = aim ? { x: SLING.x - aim.dx * aim.power * 26, y: SLING.y - aim.dy * aim.power * 26 } : SLING;
          box(g, SLING.x - 4, SLING.y + 20, 8, -SLING.y - 20, '#6d4724', 3);
          box(g, SLING.x - 14, SLING.y - 2, 6, 26, '#6d4724', 3);
          box(g, SLING.x + 8, SLING.y - 2, 6, 26, '#6d4724', 3);
          box(g, SLING.x - 14, SLING.y + 18, 28, 6, '#6d4724', 3);
          if (loaded) {
            g.strokeStyle = '#3a2416';
            g.lineWidth = 3;
            g.beginPath();
            g.moveTo(SLING.x - 11, SLING.y);
            g.lineTo(at.x, at.y);
            g.lineTo(SLING.x + 11, SLING.y);
            g.stroke();
            drawBird(g, at.x, at.y, me.r, me.color);
            if (aim) {
              const v = launch(aim.dx, aim.dy, aim.power);
              drawAim(g, v.x, v.y, v.vx, v.vy, G, aim.power, 6);
            }
          }
          for (const b of flock) drawBird(g, b.x, b.y, b.r, me.color);
          avatar(g, 30, 34, 11, side);
          avatar(g, W - 30, 34, 11, 1 - side);
          text(g, 'YOU', 30, 56, 12, '#fff');
          g.restore();
          const me2 = bird();
          box(g, W / 2 - 112, 10, 224, 30, '#0009', 8);
          drawBird(g, W / 2 - 92, 25, 9, me2.color);
          text(g, `${me2.name} · ${me2.tip}`, W / 2 + 10, 26, 14);
          banner(g, W, H - 28, turn, clock, message);
        });
      },
    };
  },
};
