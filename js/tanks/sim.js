// Tank rules for duo3d.js: maps, driving, shells, armour, mines, pickups. No DOM, so tests run it in Node.
import { DT } from '../duo3d-sync.js';
import { createBot } from './bot.js';

export const VERSION = 1; // bump whenever rules, maps or messages change
export const HALF = 20; // the yard is a square from -HALF to HALF
export const RADIUS = 1.15; // tank
export const KILLS = 3;
export const LIMIT = 210; // seconds
export const HP = 100;
export const TOP = 7;
export const SHELL_SPEED = 17;
export const SHELL_LIFE = 3; // seconds
export const RELOAD = 1.5;
export const RAPID_RELOAD = 0.6;
export const RAPID_TIME = 9;
export const REPAIR = 50;
export const MINE_WAIT = 10;
export const MINE_DAMAGE = 40;
export const DAMAGE = [17, 25, 40]; // front, side, rear
export const ZONES = ['FRONT', 'SIDE', 'REAR'];
export const FIRE = 1, MINE = 2; // button bits, in the order of CONTROLS
export const STONE = 0, LOW = 1, CRATE = 2;
const TOUGH = [9, 2, 1]; // hits to break; stone never does
const DEAD = 2.5; // seconds
const SAFE = 2;
const MINES = 2; // live per tank
// shortcut: fixed for a same room network (about 160 ms); measure the round trip if it is ever played further apart.
const LAG = 10; // ticks: how far in the past the guest sees the host's tank
const PICK_WAIT = 14;

export const CONTROLS = {
  stick: true,
  look: true,
  buttons: [
    { id: 'fire', label: 'FIRE', keys: ['Space'] },
    { id: 'mine', label: 'MINE', keys: ['KeyE', 'Enter'] },
  ],
};

export const forward = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

// ---------- maps ----------
// Each list is one half: [x, z, width, depth, kind]. The other half is the same turned half a circle,
// so neither player gets the better side.
const HALVES = [
  { name: 'Crossroads', list: [[0, 2.5, 7, 1.6, STONE], [-8, 9, 6, 1.4, LOW], [9, 10, 1.6, 6, STONE], [-14, 4, 5, 1.4, STONE],
    [3.8, 6.5, 2, 2, CRATE], [-4, 12.5, 2, 2, CRATE], [14, 4, 2, 2, CRATE], [6.5, 0.5, 2, 2, CRATE], [-9.5, 2, 2, 2, CRATE]] },
  { name: 'Long Walls', list: [[-7, 6, 12, 1.4, STONE], [8, 4, 1.4, 8, LOW], [13, 11, 6, 1.4, STONE], [0, 1.5, 3, 3, STONE],
    [3, 11, 2, 2, CRATE], [-14, 12, 2, 2, CRATE], [-1, 8.5, 2, 2, CRATE], [15, 3, 2, 2, CRATE]] },
  { name: 'Pillars', list: [[-6, 6, 3, 3, STONE], [6, 6, 3, 3, STONE], [-15, 9, 3, 3, STONE], [0, 11, 6, 1.2, LOW], [0, 2, 2, 2, STONE],
    [14, 12, 2, 2, CRATE], [-9, 0.5, 2, 2, CRATE], [6, 11.5, 2, 2, CRATE], [13, 5, 4, 1.2, LOW], [-3, 16, 1.2, 3, LOW]] },
];
export const MAPS = HALVES.map(({ name, list }) => ({
  name,
  blocks: list.flatMap(([x, z, w, d, kind]) => [1, -1].map((s) => ({ x: x * s, z: z * s, hw: w / 2, hd: d / 2, kind }))),
}));
// Both are as far from one start as from the other.
export const PICKUPS = [{ x: -16, z: 0, kind: 'repair' }, { x: 16, z: 0, kind: 'rapid' }];
export const SPAWNS = [[0, 17], [0, -17], [-16, 16], [16, -16], [16, 16], [-16, -16], [-17, -6], [17, 6]];

// ---------- geometry ----------
/** The first standing block within `r` of the point, or -1. */
export function blockAt(state, x, z, r = 0) {
  const blocks = MAPS[state.map].blocks;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (state.hard[i] && Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) return i;
  }
  return -1;
}

/** Keeps a circle out of the walls and blocks. */
export function collide(state, k) {
  const blocks = MAPS[state.map].blocks;
  for (let i = 0; i < blocks.length; i++) {
    if (!state.hard[i]) continue;
    const b = blocks[i];
    const dx = k.x - b.x;
    const dz = k.z - b.z;
    const px = b.hw + RADIUS - Math.abs(dx);
    const pz = b.hd + RADIUS - Math.abs(dz);
    if (px <= 0 || pz <= 0) continue;
    const cx = Math.abs(dx) - b.hw;
    const cz = Math.abs(dz) - b.hd;
    if (cx > 0 && cz > 0) {
      // Round a corner.
      const d = Math.hypot(cx, cz);
      if (d >= RADIUS) continue;
      k.x += (Math.sign(dx) * cx * (RADIUS - d)) / d;
      k.z += (Math.sign(dz) * cz * (RADIUS - d)) / d;
    } else if (px < pz) k.x += Math.sign(dx || 1) * px;
    else k.z += Math.sign(dz || 1) * pz;
  }
  const edge = HALF - RADIUS;
  k.x = clamp(k.x, -edge, edge);
  k.z = clamp(k.z, -edge, edge);
}

/**
 * One tick of a shell. Stone and the outer wall turn it once. Returns null while it flies, -1 when it
 * dies on a wall, or the index of the crate or low wall it struck.
 */
export function flyShell(state, s) {
  const blocks = MAPS[state.map].blocks;
  for (const axis of ['x', 'z']) {
    const v = axis === 'x' ? s.vx : s.vz;
    s[axis] += v * DT;
    let wall = Math.abs(s[axis]) > HALF;
    const hit = wall ? -1 : blockAt(state, s.x, s.z, 0.15);
    if (hit >= 0) {
      if (blocks[hit].kind !== STONE) return hit;
      wall = true;
    }
    if (!wall) continue;
    if (!s.left) return -1;
    s.left--;
    s[axis] -= v * DT;
    if (axis === 'x') s.vx = -v;
    else s.vz = -v;
  }
  return null;
}

/** Which armour a shell flying along (vx, vz) meets: 0 front, 1 side, 2 rear. */
export function zone(yaw, vx, vz) {
  const [fx, fz] = forward(yaw);
  const along = (fx * vx + fz * vz) / (Math.hypot(vx, vz) || 1);
  return along < -0.6 ? 0 : along > 0.6 ? 2 : 1;
}

// ---------- the match ----------
const FIELDS = ['x', 'y', 'z', 'yaw', 'turret', 'v', 'reload', 'rapid', 'hp', 'dead', 'safe', 'kills', 'shots', 'drops', 'wait', 'held', 'last'];

function tank(i) {
  const [x, z] = SPAWNS[i];
  const yaw = i ? Math.PI : 0;
  return { x, y: 0, z, yaw, turret: yaw, v: 0, reload: 0, rapid: 0, hp: HP, dead: 0, safe: 0, kills: 0, shots: 0, drops: 0, wait: 0, held: 0, last: 0 };
}

export function create(random) {
  const map = Math.floor(random() * MAPS.length);
  return {
    map,
    bodies: [tank(0), tank(1)],
    hard: MAPS[map].blocks.map((b) => TOUGH[b.kind]),
    shells: [], // { x, z, vx, vz, left, by, n, age }
    mines: [], // { x, z, by, age }
    picks: PICKUPS.map(() => 0), // seconds until it is back
    events: [],
    over: null,
    ack: 0, // guest: the last of its commands in the newest snapshot
    fired: [0, 0],
    dropped: [0, 0],
    trail: [], // where the host's tank was, to judge the guest's shells by what it saw
    bot: false,
    random,
  };
}

/** One tick of one tank. Deterministic: the guest replays it to predict its own. */
export function control(state, i, cmd) {
  const k = state.bodies[i];
  const pressed = cmd.b & ~k.held;
  k.held = cmd.b;
  k.last = cmd.seq;
  if (k.dead > 0) return;
  k.reload = Math.max(0, k.reload - DT);
  k.rapid = Math.max(0, k.rapid - DT);
  k.safe = Math.max(0, k.safe - DT);
  k.wait = Math.max(0, k.wait - DT);
  k.turret = wrap(k.turret + clamp(wrap(cmd.yaw - k.turret), -7 * DT, 7 * DT));

  // The stick points where to go, as seen on screen.
  const push = Math.min(1, Math.hypot(cmd.x, cmd.y));
  let want = 0;
  if (push > 0) {
    let diff = wrap(cmd.yaw + Math.atan2(-cmd.x, cmd.y) - k.yaw);
    // Pulling back reverses instead of turning round, so the front stays where it was.
    const back = Math.abs(diff) > (k.v < -0.5 ? 1.75 : 2.35);
    if (back) diff = wrap(diff + Math.PI);
    k.yaw = wrap(k.yaw + clamp(diff, -3 * DT, 3 * DT));
    want = push * Math.max(0, Math.cos(diff)) * (back ? -TOP * 0.7 : TOP);
  }
  k.v = approach(k.v, want, 20 * DT);
  const [fx, fz] = forward(k.yaw);
  k.x += fx * k.v * DT;
  k.z += fz * k.v * DT;
  collide(state, k);

  // Held FIRE shoots again as soon as the gun is ready.
  if (cmd.b & FIRE && k.reload <= 0) {
    k.reload = k.rapid > 0 ? RAPID_RELOAD : RELOAD;
    k.shots++;
    k.safe = 0;
  }
  if (pressed & MINE && k.wait <= 0) {
    k.wait = MINE_WAIT;
    k.drops++;
  }
}

function hurt(state, to, by, damage) {
  const k = state.bodies[to];
  k.hp = Math.max(0, k.hp - damage);
  if (k.hp > 0) return;
  k.dead = DEAD;
  k.v = 0;
  state.bodies[by].kills++;
  state.events.push({ k: 'kill', by, to, x: k.x, z: k.z });
}

/** The start furthest from the rival. */
function respawn(state, i) {
  const k = state.bodies[i];
  const rival = state.bodies[1 - i];
  let best = SPAWNS[0];
  let far = -1;
  for (const p of SPAWNS) {
    const d = Math.hypot(p[0] - rival.x, p[1] - rival.z) + state.random();
    if (d > far) { far = d; best = p; }
  }
  const [x, z] = best;
  const yaw = wrap(Math.atan2(x, z)); // facing the middle
  Object.assign(k, { x, z, yaw, turret: yaw, v: 0, hp: HP, dead: 0, safe: SAFE, reload: 0, rapid: 0, wait: 0 });
  state.events.push({ k: 'spawn', by: i, x, z, yaw });
}

function boom(state, s, x, z) {
  state.events.push({ k: 'boom', by: s.by, n: s.n, x: clamp(x, -HALF, HALF), z: clamp(z, -HALF, HALF) });
}

/** True while the shell goes on. */
function stepShell(state, s) {
  s.age += DT;
  const hit = flyShell(state, s);
  if (hit !== null) {
    boom(state, s, s.x, s.z);
    if (hit >= 0 && --state.hard[hit] <= 0) {
      const b = MAPS[state.map].blocks[hit];
      state.events.push({ k: 'break', x: b.x, z: b.z });
    }
    return false;
  }
  const mine = state.mines.findIndex((m) => Math.hypot(m.x - s.x, m.z - s.z) < 0.8);
  if (mine >= 0) {
    const [m] = state.mines.splice(mine, 1);
    state.events.push({ k: 'mine', x: m.x, z: m.z });
    boom(state, s, s.x, s.z);
    return false;
  }
  const to = 1 - s.by;
  const k = state.bodies[to];
  // The guest aimed at where it saw the host, a moment ago.
  const at = s.by === 1 && !state.bot ? state.trail[0] || k : k;
  if (k.dead <= 0 && Math.hypot(at.x - s.x, at.z - s.z) < RADIUS + 0.15) {
    boom(state, s, s.x, s.z);
    if (k.safe > 0) return false;
    const z = zone(at.yaw, s.vx, s.vz);
    state.events.push({ k: 'hit', to, by: s.by, d: DAMAGE[z], w: z });
    hurt(state, to, s.by, DAMAGE[z]);
    return false;
  }
  if (s.age < SHELL_LIFE) return true;
  boom(state, s, s.x, s.z);
  return false;
}

/** Everything that involves the world or both tanks, once per tick after control(). */
export function step(state) {
  const [a, b] = state.bodies;
  state.trail.push({ x: a.x, z: a.z, yaw: a.yaw });
  if (state.trail.length > LAG) state.trail.shift();

  if (a.dead <= 0 && b.dead <= 0) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < RADIUS * 2) {
      const nx = d > 0.01 ? (b.x - a.x) / d : 1;
      const nz = d > 0.01 ? (b.z - a.z) / d : 0;
      const push = (RADIUS * 2 - d) / 2;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      collide(state, a);
      collide(state, b);
    }
  }

  for (let i = 0; i < 2; i++) {
    const k = state.bodies[i];
    if (k.dead > 0) {
      k.dead -= DT;
      if (k.dead <= 0) respawn(state, i);
      continue;
    }
    while (state.fired[i] < k.shots) {
      state.fired[i]++;
      const [fx, fz] = forward(k.turret);
      state.shells.push({ x: k.x, z: k.z, vx: fx * SHELL_SPEED, vz: fz * SHELL_SPEED, left: 1, by: i, n: state.fired[i], age: 0 });
      state.events.push({ k: 'fire', by: i });
    }
    while (state.dropped[i] < k.drops) {
      state.dropped[i]++;
      const [fx, fz] = forward(k.yaw);
      const own = state.mines.filter((m) => m.by === i);
      if (own.length >= MINES) state.mines.splice(state.mines.indexOf(own[0]), 1);
      const m = { x: clamp(k.x - fx * 1.7, 0.5 - HALF, HALF - 0.5), z: clamp(k.z - fz * 1.7, 0.5 - HALF, HALF - 0.5), by: i, age: 0 };
      if (blockAt(state, m.x, m.z) >= 0) { m.x = k.x; m.z = k.z; }
      state.mines.push(m);
      state.events.push({ k: 'drop', by: i });
    }
  }

  state.shells = state.shells.filter((s) => stepShell(state, s));

  state.mines = state.mines.filter((m) => {
    m.age += DT;
    const k = state.bodies[1 - m.by];
    if (m.age > 0.8 && k.dead <= 0 && k.safe <= 0 && Math.hypot(k.x - m.x, k.z - m.z) < 1.8) {
      state.events.push({ k: 'mine', x: m.x, z: m.z }, { k: 'hit', to: 1 - m.by, by: m.by, d: MINE_DAMAGE, w: 3 });
      hurt(state, 1 - m.by, m.by, MINE_DAMAGE);
      return false;
    }
    return m.age < 45;
  });

  PICKUPS.forEach((p, n) => {
    if (state.picks[n] > 0) { state.picks[n] = Math.max(0, state.picks[n] - DT); return; }
    // Both on it: whoever is closer.
    const near = [0, 1].map((i) => {
      const k = state.bodies[i];
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      return k.dead <= 0 && d < 1.8 && (p.kind !== 'repair' || k.hp < HP) ? d : 99;
    });
    if (Math.min(...near) === 99) return;
    const i = near[0] <= near[1] ? 0 : 1;
    const k = state.bodies[i];
    if (p.kind === 'repair') k.hp = Math.min(HP, k.hp + REPAIR);
    else { k.rapid = RAPID_TIME; k.reload = Math.min(k.reload, RAPID_RELOAD); }
    state.picks[n] = PICK_WAIT;
    state.events.push({ k: 'pick', by: i, t: n });
  });

  const late = state.tick + 1 >= LIMIT * 60;
  if (a.kills < KILLS && b.kills < KILLS && !late) return;
  const lead = a.kills - b.kills || (a.dead > 0 ? 0 : a.hp) - (b.dead > 0 ? 0 : b.hp);
  const winner = lead > 0 ? 0 : lead < 0 ? 1 : -1;
  const score = `${a.kills} to ${b.kills}`;
  const timed = a.kills < KILLS && b.kills < KILLS;
  const why = winner < 0 ? `level at ${score}` : timed && a.kills === b.kills ? `${winner ? 'Red 2' : 'Blue 1'} had more armour left at ${score}` : `${winner ? 'Red 2' : 'Blue 1'} wins ${winner ? `${b.kills} to ${a.kills}` : score}`;
  state.over = { winner, detail: `${timed ? 'Time up: ' : ''}${why}.` };
}

// ---------- what the guest receives besides the tanks ----------
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const side = (v) => v === 0 || v === 1;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const r2 = (v) => Math.round(v * 100) / 100;
const list = (v, max, ok) => Array.isArray(v) && v.length <= max && v.every(ok);

export const save = (state) => ({
  a: state.bodies[1].last,
  o: state.hard.join(''),
  s: state.shells.slice(-16).map((s) => [r2(s.x), r2(s.z), r2(s.vx), r2(s.vz), s.left, s.by, s.n]),
  m: state.mines.map((m) => [r2(m.x), r2(m.z), m.by]),
  p: state.picks.map(Math.ceil),
});

export function load(state, g) {
  const blocks = MAPS[state.map].blocks;
  if (!g || !int(g.a, 0, 1e12) || typeof g.o !== 'string' || g.o.length !== blocks.length || !/^\d*$/.test(g.o)) return false;
  if (!list(g.s, 16, (s) => Array.isArray(s) && s.length === 7 && s.slice(0, 4).every((v) => num(v, -100, 100)) && side(s[4]) && side(s[5]) && int(s[6], 0, 1e6))) return false;
  if (!list(g.m, MINES * 2, (m) => Array.isArray(m) && m.length === 3 && num(m[0], -HALF, HALF) && num(m[1], -HALF, HALF) && side(m[2]))) return false;
  if (!list(g.p, PICKUPS.length, (v) => int(v, 0, PICK_WAIT)) || g.p.length !== PICKUPS.length) return false;
  state.ack = g.a;
  state.hard = [...g.o].map(Number);
  state.shells = g.s.map(([x, z, vx, vz, left, by, n]) => ({ x, z, vx, vz, left: left ? 1 : 0, by, n, age: 0 }));
  state.mines = g.m.map(([x, z, by]) => ({ x, z, by, age: 1 }));
  state.picks = [...g.p];
  return true;
}

export function event(e) {
  const at = () => num(e.x, -HALF, HALF) && num(e.z, -HALF, HALF);
  switch (e.k) {
    case 'fire': case 'drop': return side(e.by);
    case 'boom': return side(e.by) && int(e.n, 0, 1e6) && at();
    case 'hit': return side(e.to) && side(e.by) && int(e.d, 1, HP) && int(e.w, 0, 3);
    case 'kill': return side(e.by) && side(e.to) && at();
    case 'spawn': return side(e.by) && at() && num(e.yaw, -4, 4);
    case 'break': case 'mine': return at();
    case 'pick': return side(e.by) && int(e.t, 0, PICKUPS.length - 1);
    default: return false;
  }
}

export const RULES = {
  countdown: 180, create, fields: FIELDS, control, step, save, load, event,
  bot: (random) => createBot(1, random),
};
