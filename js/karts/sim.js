// Kart rules for duo3d.js: physics, laps, items. No DOM, so tests run it in Node.
import { DT } from '../duo3d-sync.js';
import { HALF, LENGTH, locate, point, sampleAt, WALL } from './track.js';
import { createBot } from './bot.js';

export const VERSION = 1; // bump whenever rules, track or messages change
export const LAPS = 3;
export const TOP = 19;
const BOOSTED = 28;
const GRASS = 10;
const EDGE = WALL - 0.95; // the middle of a kart stops here, so its wheels never enter the wall
export const DRIFT = 1, BRAKE = 2, ITEM = 4; // button bits, in the order of CONTROLS
export const NONE = 0, TURBO = 1, SHIELD = 2, SLICK = 3, PUCK = 4;
export const ITEM_NAMES = ['', 'Turbo', 'Shield', 'Slick', 'Puck'];
export const CHARGE = [0.9, 2.1]; // seconds of drifting for a small and a big boost
export const CONTROLS = {
  stick: true,
  buttons: [
    { id: 'drift', label: 'DRIFT', keys: ['Space', 'ShiftLeft'] },
    { id: 'brake', label: 'BRAKE', keys: ['KeyS', 'ArrowDown'] },
    { id: 'item', label: 'ITEM', keys: ['KeyE', 'Enter'] },
  ],
};

export const BOXES = [0.13, 0.36, 0.61, 0.84].flatMap((f) => [-3.6, 0, 3.6].map((lat) => ({ s: Math.round(f * LENGTH), lat })))
  .map((b) => ({ ...b, ...point(b.s, b.lat) }));
export const PADS = [[0.06, 0], [0.47, -2.5], [0.72, 2.5]].map(([f, lat]) => ({ s: f * LENGTH, lat, ...point(f * LENGTH, lat) }));
export const MUD = [[0.21, 3.6], [0.55, -3.8], [0.93, 3.4]].map(([f, lat]) => ({ s: f * LENGTH, lat, r: 3, ...point(f * LENGTH, lat) }));
const SLICKS = 6;
const BOX_WAIT = 4;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const FIELDS = ['x', 'y', 'z', 'yaw', 'v', 's', 'lat', 'dist', 'drift', 'charge', 'boost', 'spin', 'safe', 'shield', 'item', 'held', 'use',
  'mark', 'stall', 'wrong', 'lap', 'lapStart', 'on', 'ttl'];
const blank = () => Object.fromEntries(FIELDS.map((f) => [f, 0]));

function kart(lat) {
  const s = LENGTH - 5;
  const p = point(s, lat);
  return Object.assign(blank(), { x: p.x, y: p.y, z: p.z, yaw: p.yaw, s, lat, dist: -5, mark: -5, on: 1 });
}

/** Bodies 0 and 1 are the karts, 2 and 3 the puck each of them may have in flight. */
export function create(random) {
  const side = random() < 0.5 ? -3 : 3; // nobody keeps the inside of the first bend
  return {
    bodies: [kart(side), kart(-side), blank(), blank()],
    boxes: BOXES.map(() => 0),
    slicks: [], // { x, y, z, ttl, by }
    events: [],
    over: null,
    random,
  };
}

/** Puts a kart back on the middle of the road, facing the right way. */
function respawn(k) {
  const p = point(k.s);
  Object.assign(k, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, lat: 0, v: 0, drift: 0, charge: 0, boost: 0, spin: 0, safe: 2, stall: 0, wrong: 0, mark: k.dist });
}

/** Follows the track: distance covered, walls. Returns false if the kart was not against a wall. */
function place(k) {
  const at = locate(k.x, k.z, k.s);
  let ds = at.s - k.s;
  if (ds > LENGTH / 2) ds -= LENGTH;
  else if (ds < -LENGTH / 2) ds += LENGTH;
  k.dist += ds;
  k.s = at.s;
  k.y = at.y;
  k.lat = at.lat;
  if (Math.abs(at.lat) <= EDGE) return false;
  const over = at.lat - Math.sign(at.lat) * EDGE;
  k.x += at.p.tz * over;
  k.z -= at.p.tx * over;
  k.lat -= over;
  return true;
}

/** One tick of one kart. Deterministic: the guest replays it to predict its own. */
export function control(state, i, cmd) {
  const k = state.bodies[i];
  const pressed = cmd.b & ~k.held;
  k.held = cmd.b;
  k.safe = Math.max(0, k.safe - DT);
  k.shield = Math.max(0, k.shield - DT);
  k.boost = Math.max(0, k.boost - DT);

  if (pressed & ITEM && k.item && k.spin <= 0) {
    if (k.item === TURBO) k.boost = 1.6;
    else if (k.item === SHIELD) k.shield = 7;
    else k.use = k.item; // needs the world: step() does it
    k.item = NONE;
  }

  const road = sampleAt(k.s);
  const grass = Math.abs(k.lat) > HALF && k.boost <= 0;
  const mud = k.boost <= 0 && MUD.some((m) => (m.x - k.x) ** 2 + (m.z - k.z) ** 2 < m.r * m.r);
  if (PADS.some((p) => (p.x - k.x) ** 2 + (p.z - k.z) ** 2 < 7)) k.boost = Math.max(k.boost, 0.6);

  let steer = cmd.x;
  if (k.spin > 0) {
    k.spin = Math.max(0, k.spin - DT);
    k.v = approach(k.v, 3, 18 * DT);
    k.drift = k.charge = 0;
    steer = 0;
  } else if (cmd.b & BRAKE) {
    k.v = approach(k.v, -6, (k.v > 0 ? 26 : 9) * DT);
    k.drift = k.charge = 0;
  } else {
    // Uphill is a little slower, downhill a little faster.
    const top = (k.boost > 0 ? BOOSTED : mud ? 8 : grass ? GRASS : TOP) * clamp(1 - road.slope * (road.tx * -Math.sin(k.yaw) + road.tz * -Math.cos(k.yaw)) * 0.8, 0.85, 1.12);
    const rate = k.v > top ? (grass || mud ? 26 : 9) : k.boost > 0 ? 30 : k.v < 8 ? 14 : 8;
    k.v = approach(k.v, top, rate * DT);
  }

  if (!k.drift) {
    if (pressed & DRIFT && Math.abs(steer) > 0.2 && k.v > 9 && k.spin <= 0) {
      k.drift = Math.sign(steer);
      k.charge = 0;
    }
  } else if (!(cmd.b & DRIFT) || k.v < 8) {
    if (k.charge >= CHARGE[0] && k.v >= 8) k.boost = Math.max(k.boost, k.charge >= CHARGE[1] ? 1.3 : 0.6);
    k.drift = k.charge = 0;
  } else if (!grass) k.charge += DT * (0.75 + 0.6 * Math.max(0, steer * k.drift));

  // A drift always turns into the bend; the stick only tightens or widens it.
  const turn = k.drift ? k.drift * (1.45 + 0.95 * steer * k.drift) : steer * 2.1;
  k.yaw = wrap(k.yaw - turn * Math.min(1, Math.abs(k.v) / 7) * Math.sign(k.v || 1) * DT);
  const heading = k.yaw + k.drift * 0.2; // the tail slides out
  k.x -= Math.sin(heading) * k.v * DT;
  k.z -= Math.cos(heading) * k.v * DT;

  if (place(k)) {
    // Slide along the wall instead of sticking to it: turn towards the nearer way along the track.
    const p = sampleAt(k.s);
    const ahead = wrap(p.yaw - k.yaw);
    const to = Math.abs(ahead) < Math.PI / 2 ? ahead : wrap(ahead + Math.PI);
    k.yaw = wrap(k.yaw + clamp(to, -2.6 * DT, 2.6 * DT));
    if (Math.abs(k.v) > 8) k.v = approach(k.v, 8 * Math.sign(k.v), (10 + 30 * Math.abs(Math.sin(to))) * DT);
    k.drift = k.charge = 0;
  }

  k.wrong = Math.cos(k.yaw - sampleAt(k.s).yaw) < -0.3 && k.v > 3 ? k.wrong + 1 : 0;
  // Stuck, going round in circles or back the way you came: after a while you are put right.
  if (k.dist > k.mark + 4) {
    k.mark = k.dist;
    k.stall = 0;
  } else if (++k.stall > 360) respawn(k);
}

function spinOut(state, i, by, kind) {
  const k = state.bodies[i];
  if (k.safe > 0 || k.spin > 0) return;
  if (k.shield > 0) {
    k.shield = 0;
    k.safe = 0.6;
    state.events.push({ k: 'block', to: i });
    return;
  }
  k.spin = 1.1;
  k.safe = 2.6;
  k.v *= 0.35;
  state.events.push({ k: 'hit', to: i, by, w: kind });
}

/** Items for a kart `behind` metres behind its rival (negative when ahead). */
export function roll(behind, random) {
  const odds = behind > 25 ? [0.62, 0.05, 0.03, 0.3] : behind > 6 ? [0.42, 0.13, 0.1, 0.35]
    : behind > -6 ? [0.25, 0.25, 0.25, 0.25] : behind > -25 ? [0.12, 0.33, 0.42, 0.13] : [0.05, 0.37, 0.5, 0.08];
  let r = random();
  for (let i = 0; i < 4; i++) if ((r -= odds[i]) < 0) return i + 1;
  return PUCK;
}

function stepPuck(state, i) {
  const q = state.bodies[2 + i];
  if (!q.on) return;
  q.ttl -= DT;
  q.x -= Math.sin(q.yaw) * q.v * DT;
  q.z -= Math.cos(q.yaw) * q.v * DT;
  const at = locate(q.x, q.z, q.s);
  q.s = at.s;
  q.y = at.y;
  if (Math.abs(at.lat) > WALL - 0.6) {
    // Bounce: mirror the heading about the wall.
    q.yaw = wrap(2 * at.p.yaw - q.yaw);
    const over = at.lat - Math.sign(at.lat) * (WALL - 0.6);
    q.x += at.p.tz * over;
    q.z -= at.p.tx * over;
  }
  for (let j = 0; j < 2; j++) {
    const k = state.bodies[j];
    if ((j !== i || q.ttl < 4.2) && (k.x - q.x) ** 2 + (k.z - q.z) ** 2 < 4) {
      spinOut(state, j, i, PUCK);
      q.ttl = 0;
    }
  }
  if (q.ttl <= 0) q.on = 0;
}

/** Everything that involves the world or both karts, once per tick after control(). */
export function step(state) {
  const [a, b] = state.bodies;
  const events = state.events;

  // Bumps: push apart, and the faster kart hands over some speed.
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d < 2.1) {
    const nx = d > 0.01 ? (b.x - a.x) / d : 1;
    const nz = d > 0.01 ? (b.z - a.z) / d : 0;
    const push = (2.1 - d) / 2;
    const share = a.shield > 0 === b.shield > 0 ? [1, 1] : a.shield > 0 ? [0, 2] : [2, 0];
    a.x -= nx * push * share[0];
    a.z -= nz * push * share[0];
    b.x += nx * push * share[1];
    b.z += nz * push * share[1];
    const swap = (a.v - b.v) * 0.25;
    if (share[0]) a.v -= swap;
    if (share[1]) b.v += swap;
    place(a);
    place(b);
    if (Math.abs(swap) > 0.6) events.push({ k: 'bump' });
  }

  state.boxes.forEach((wait, n) => {
    if (wait > 0) { state.boxes[n] = Math.max(0, wait - DT); return; }
    const box = BOXES[n];
    for (let i = 0; i < 2; i++) {
      const k = state.bodies[i];
      if (state.boxes[n] || (k.x - box.x) ** 2 + (k.z - box.z) ** 2 > 3.6) continue;
      state.boxes[n] = BOX_WAIT;
      if (!k.item) {
        k.item = roll(state.bodies[1 - i].dist - k.dist, state.random);
        events.push({ k: 'pick', for: i, item: k.item });
      }
    }
  });

  for (let i = 0; i < 2; i++) {
    const k = state.bodies[i];
    if (k.use === SLICK) {
      const x = k.x + Math.sin(k.yaw) * 2.8;
      const z = k.z + Math.cos(k.yaw) * 2.8;
      if (state.slicks.length >= SLICKS) state.slicks.shift();
      state.slicks.push({ x, y: locate(x, z, k.s).y, z, ttl: 25, by: i });
    } else if (k.use === PUCK) {
      Object.assign(state.bodies[2 + i], { x: k.x - Math.sin(k.yaw) * 2, y: k.y, z: k.z - Math.cos(k.yaw) * 2, s: k.s, yaw: k.yaw, v: Math.max(36, k.v + 18), ttl: 4.5, on: 1 });
    }
    if (k.use) events.push({ k: 'use', by: i, item: k.use });
    k.use = 0;
    stepPuck(state, i);
  }

  state.slicks = state.slicks.filter((o) => {
    o.ttl -= DT;
    for (let i = 0; i < 2; i++) {
      const k = state.bodies[i];
      if ((i !== o.by || o.ttl < 23.8) && (k.x - o.x) ** 2 + (k.z - o.z) ** 2 < 3.2) {
        spinOut(state, i, o.by, SLICK);
        return false;
      }
    }
    return o.ttl > 0;
  });

  // Laps count the furthest distance reached, so reversing over the line earns nothing.
  for (let i = 0; i < 2; i++) {
    const k = state.bodies[i];
    if (k.lap < LAPS && k.dist >= (k.lap + 1) * LENGTH) {
      k.lap++;
      events.push({ k: 'lap', by: i, lap: k.lap, ticks: state.tick + 1 - k.lapStart });
      k.lapStart = state.tick + 1;
    }
  }
  const done = [a.lap >= LAPS, b.lap >= LAPS];
  if (done[0] || done[1]) {
    const winner = done[0] && done[1] ? (a.dist >= b.dist ? 0 : 1) : done[0] ? 0 : 1;
    const behind = Math.max(0, Math.round(state.bodies[winner].dist - state.bodies[1 - winner].dist));
    state.over = { winner, detail: `${winner ? 'Red 2' : 'Blue 1'} wins in ${clock(state.tick + 1)}, ${behind} m ahead.` };
  }
}

export const clock = (ticks) => {
  const t = Math.max(0, ticks) * DT;
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
};

// ---------- what the guest receives besides the karts ----------
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;

export const save = (state) => ({
  x: state.boxes.reduce((bits, wait, i) => bits | (wait > 0 ? 0 : 1 << i), 0),
  o: state.slicks.map((o) => [o.x, o.y, o.z].map((v) => Math.round(v * 100) / 100)),
});

export function load(state, g) {
  if (!Number.isInteger(g?.x) || !num(g.x, 0, (1 << BOXES.length) - 1) || !Array.isArray(g.o) || g.o.length > SLICKS
    || !g.o.every((o) => Array.isArray(o) && o.length === 3 && o.every((v) => num(v, -1000, 1000)))) return false;
  state.boxes = BOXES.map((_, i) => (g.x & (1 << i) ? 0 : 1));
  state.slicks = g.o.map(([x, y, z]) => ({ x, y, z, ttl: 1, by: 0 }));
  return true;
}

export function event(e) {
  const side = (v) => v === 0 || v === 1;
  const item = (v) => Number.isInteger(v) && v >= TURBO && v <= PUCK;
  return (e.k === 'pick' && side(e.for) && item(e.item)) || (e.k === 'use' && side(e.by) && item(e.item))
    || (e.k === 'hit' && side(e.to) && side(e.by) && item(e.w)) || (e.k === 'block' && side(e.to)) || e.k === 'bump'
    || (e.k === 'lap' && side(e.by) && num(e.lap, 1, LAPS) && num(e.ticks, 1, 1e6));
}

export const RULES = {
  countdown: 200, create, fields: FIELDS, control, step, save, load, event, snap: 5,
  bot: (random) => createBot(1, random),
};

export { LENGTH };
