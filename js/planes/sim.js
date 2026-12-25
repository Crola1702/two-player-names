// Plane rules for duo3d.js: flight, guns, pickups, score. No DOM, so tests run it in Node.
import { DT } from '../duo3d-sync.js';
import { createBot } from './bot.js';

export const VERSION = 1; // bump whenever rules, map or messages change
export const GOAL = 3; // shoot-downs
export const LIMIT = 180 * 60; // ticks
export const RADIUS = 150; // the edge of the map starts turning you back here
export const CEILING = 55;
export const SPEED = 24;
export const FAST = 38;
export const TURN = 1.5;
export const CLIMB = 0.55; // steepest pitch, radians
export const RANGE = 75;
export const BULLET = 150; // only for the lead point
export const HP = 100;
const DAMAGE = 9;
const RELOAD = 8 * DT;
export const ROLL_TIME = 0.8;
export const ROLL_WAIT = 4;
export const DOWN_TIME = 3;
export const INTERP = 6; // ticks the guest sees the host in the past, as in duo3d-sync.js
const REWIND = 30; // half a second: the most a late view is made up for
export const FIRE = 1, BOOST = 2, ROLL = 4; // button bits, in the order of CONTROLS
export const CONTROLS = {
  stick: true,
  buttons: [
    { id: 'fire', label: 'FIRE', keys: ['Space'] },
    { id: 'boost', label: 'BOOST', keys: ['ShiftLeft', 'ShiftRight'] },
    { id: 'roll', label: 'ROLL', keys: ['KeyE', 'Enter'] },
  ],
};

// Everything on the map comes in pairs turned half way round, so neither start is better.
const pair = (list) => list.flatMap((o) => [o, { ...o, x: -o.x, z: -o.z }]);
export const ISLANDS = pair([{ x: 14, z: 20, r: 30, h: 20 }, { x: 78, z: -46, r: 24, h: 13 }, { x: -52, z: -96, r: 20, h: 16 }, { x: 120, z: 40, r: 16, h: 9 }]);
export const CLOUDS = pair([{ x: 40, y: 30, z: 62 }, { x: -70, y: 34, z: 20 }, { x: 14, y: 36, z: -66 }, { x: 104, y: 26, z: -8 }, { x: 66, y: 40, z: 98 }]);
export const RINGS = pair([{ x: 48, y: 22, z: 0 }, { x: -20, y: 28, z: 78 }]).map((r) => ({ ...r, yaw: Math.atan2(r.z, -r.x) }));
export const CRATES = pair([{ x: -46, y: 12, z: 46 }]);
const RING_WAIT = 8;
const CRATE_WAIT = 20;

export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

/** Height of the sea or an island. Islands are cones with their tops cut flat. */
export function ground(x, z) {
  let y = 0;
  for (const i of ISLANDS) {
    const d = Math.hypot(x - i.x, z - i.z);
    if (d < i.r) y = Math.max(y, i.h * Math.min(1, (1 - d / i.r) * 1.4));
  }
  return y;
}

const FIELDS = ['x', 'y', 'z', 'yaw', 'pitch', 'hp', 'fuel', 'boost', 'roll', 'cool', 'safe', 'down', 'held', 'fire', 'gun', 'seen', 'kills', 'bumped'];

function spawn(p, x, z) {
  Object.assign(p, { x, y: 26, z, yaw: Math.atan2(x, z), pitch: 0, hp: HP, fuel: 1, boost: 0, roll: 0, cool: 0, down: 0, gun: 0, bumped: 0 });
}

function plane(x, z) {
  const p = Object.fromEntries(FIELDS.map((f) => [f, 0]));
  spawn(p, x, z);
  return p;
}

export function create(random) {
  const side = random() < 0.5 ? -1 : 1;
  return {
    bodies: [plane(95 * side, 30 * side), plane(-95 * side, -30 * side)],
    taken: [...RINGS, ...CRATES].map(() => 0), // seconds until it is back
    trail: [[], []], // host only: where each plane was, for late views
    events: [],
    over: null,
    random,
  };
}

/** One tick of one plane. Deterministic: the guest replays it to predict its own. */
export function control(state, i, cmd) {
  const p = state.bodies[i];
  const pressed = cmd.b & ~p.held;
  p.held = cmd.b;
  if (cmd.a) p.seen = cmd.a; // the host tick the guest was looking at
  p.safe = Math.max(0, p.safe - DT);
  p.roll = Math.max(0, p.roll - DT);
  p.cool = Math.max(0, p.cool - DT);
  p.bumped = Math.max(0, p.bumped - DT);
  p.fire = 0;
  if (p.down > 0) {
    p.boost = 0;
    p.pitch = approach(p.pitch, -0.9, 2 * DT);
    p.y = Math.max(ground(p.x, p.z), p.y - 9 * DT);
    p.x -= Math.sin(p.yaw) * 8 * DT;
    p.z -= Math.cos(p.yaw) * 8 * DT;
    return;
  }
  p.fire = cmd.b & FIRE ? 1 : 0;
  if (pressed & ROLL && p.cool <= 0) {
    p.roll = ROLL_TIME;
    p.cool = ROLL_WAIT;
  }
  p.boost = cmd.b & BOOST && p.fuel > 0 ? 1 : 0;
  p.fuel = clamp(p.fuel + (p.boost ? -0.4 : 0.09) * DT, 0, 1);

  p.yaw = wrap(p.yaw - cmd.x * TURN * DT);
  // Past the edge the nose is brought round to the middle, harder the farther out.
  const out = Math.hypot(p.x, p.z) - RADIUS;
  if (out > 0) {
    const home = wrap(Math.atan2(p.x, p.z) - p.yaw);
    const by = Math.min(1, 0.25 + out / 25) * 2 * DT;
    p.yaw = wrap(p.yaw + clamp(home, -by, by));
  }
  let want = cmd.y * CLIMB;
  if (p.y > CEILING) want = Math.min(want, -0.2);
  if (p.bumped > 0) want = CLIMB;
  p.pitch = approach(p.pitch, want, (p.bumped > 0 ? 4 : 1.6) * DT);
  const v = (p.boost ? FAST : SPEED) * DT;
  p.x -= Math.sin(p.yaw) * Math.cos(p.pitch) * v;
  p.z -= Math.cos(p.yaw) * Math.cos(p.pitch) * v;
  p.y += Math.sin(p.pitch) * v;

  const floor = ground(p.x, p.z) + 1.2;
  if (p.y < floor) {
    p.y = floor;
    p.pitch = Math.max(p.pitch, 0.3);
    if (p.bumped <= 0) {
      if (p.safe <= 0) p.hp = Math.max(1, p.hp - 12); // the scenery never shoots you down
      state.events.push({ k: 'bump', to: i });
    }
    p.bumped = 0.7;
  }
}

/** Where a plane was `lag` ticks ago. */
function past(state, i, lag) {
  const trail = state.trail[i];
  return trail[Math.max(0, trail.length - 1 - lag)];
}

/** Does the gun of `p` reach the plane at `t`, or the point ahead of it that a bullet would meet? */
export function aimed(p, t, vx = 0, vy = 0, vz = 0) {
  const d = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
  if (d > RANGE) return false;
  const nx = -Math.sin(p.yaw) * Math.cos(p.pitch);
  const ny = Math.sin(p.pitch);
  const nz = -Math.cos(p.yaw) * Math.cos(p.pitch);
  const cone = 0.1 + Math.atan(1.8 / Math.max(2, d));
  const within = (x, y, z) => (x * nx + y * ny + z * nz) / (Math.hypot(x, y, z) || 1) > Math.cos(cone);
  const lead = d / BULLET;
  return within(t.x - p.x, t.y - p.y, t.z - p.z) || within(t.x + vx * lead - p.x, t.y + vy * lead - p.y, t.z + vz * lead - p.z);
}

/** Everything that involves the world or both planes, once per tick after control(). */
export function step(state) {
  const { bodies, events } = state;
  bodies.forEach((p, i) => {
    state.trail[i].push({ x: p.x, y: p.y, z: p.z, hide: p.roll > 0 || p.safe > 0 || p.down > 0 });
    if (state.trail[i].length > REWIND + 3) state.trail[i].shift();
  });

  // Both guns are tried before anything dies, so neither phone shoots first.
  const hurt = [0, 0];
  bodies.forEach((p, i) => {
    p.gun = Math.max(0, p.gun - DT);
    if (!p.fire || p.gun > 1e-6) return;
    p.gun = RELOAD;
    const j = 1 - i;
    // The guest shoots at what it saw: the rival as it was when that picture was made.
    const lag = p.seen ? clamp(state.tick - p.seen + INTERP, 0, REWIND) : 0;
    const t = past(state, j, lag);
    const before = past(state, j, lag + 3);
    const span = 3 * DT;
    if (t.hide || bodies[j].down > 0 || bodies[j].safe > 0) return;
    if (!aimed(p, t, (t.x - before.x) / span, (t.y - before.y) / span, (t.z - before.z) / span)) return;
    hurt[j] += DAMAGE;
    events.push({ k: 'hit', to: j, by: i });
  });
  bodies.forEach((p, i) => { p.hp = Math.max(0, p.hp - hurt[i]); });

  bodies.forEach((p, i) => {
    if (p.down > 0) {
      p.down -= DT;
      if (p.down > 0) return;
      // Back on the side of the map away from the rival.
      const r = bodies[1 - i];
      const a = Math.atan2(-r.x, -r.z);
      spawn(p, Math.sin(a) * 110, Math.cos(a) * 110);
      p.safe = 2.5;
      state.trail[i].length = 0;
      state.trail[i].push({ x: p.x, y: p.y, z: p.z, hide: true });
    } else if (p.hp <= 0) {
      p.down = DOWN_TIME;
      p.fire = 0;
      bodies[1 - i].kills++;
      events.push({ k: 'down', to: i, by: 1 - i });
    }
  });

  state.taken.forEach((wait, n) => {
    if (wait > 0) { state.taken[n] = Math.max(0, wait - DT); return; }
    const ring = n < RINGS.length;
    const at = ring ? RINGS[n] : CRATES[n - RINGS.length];
    const near = bodies.map((p) => (p.down <= 0 && (ring || p.hp < HP) && Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) < (ring ? 6 : 5)));
    // Both at once: host-only chance decides.
    const i = near[0] && near[1] ? (state.random() < 0.5 ? 0 : 1) : near.indexOf(true);
    if (i < 0) return;
    const p = bodies[i];
    if (ring) p.fuel = 1;
    else p.hp = Math.min(HP, p.hp + 35);
    state.taken[n] = ring ? RING_WAIT : CRATE_WAIT;
    events.push({ k: 'pick', for: i, ring: ring ? 1 : 0 });
  });

  const [a, b] = bodies;
  const full = a.kills >= GOAL || b.kills >= GOAL;
  if (full || state.tick + 1 >= LIMIT) {
    const lead = a.kills - b.kills || (full || a.kills || b.kills || a.hp !== b.hp ? a.hp - b.hp : 0);
    const winner = lead > 0 ? 0 : lead < 0 ? 1 : -1;
    const score = `${a.kills} to ${b.kills}`;
    const name = winner ? 'Red 2' : 'Blue 1';
    const why = full ? `in ${clock(state.tick + 1)}` : a.kills === b.kills ? 'on time, with the sturdier plane' : 'on time';
    state.over = { winner, detail: winner < 0 ? `Time is up, ${score}.` : `${name} wins ${winner ? `${b.kills} to ${a.kills}` : score} ${why}.` };
  }
}

export const clock = (ticks) => {
  const t = Math.max(0, Math.ceil(ticks * DT));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// ---------- what the guest receives besides the planes ----------
export const save = (state) => ({ x: state.taken.reduce((bits, wait, i) => bits | (wait > 0 ? 0 : 1 << i), 0) });

export function load(state, g) {
  const n = state.taken.length;
  if (!Number.isInteger(g?.x) || g.x < 0 || g.x >= 1 << n) return false;
  state.taken = state.taken.map((_, i) => (g.x & (1 << i) ? 0 : 1));
  return true;
}

export function event(e) {
  const side = (v) => v === 0 || v === 1;
  return (e.k === 'hit' && side(e.to) && side(e.by)) || (e.k === 'down' && side(e.to) && side(e.by))
    || (e.k === 'bump' && side(e.to)) || (e.k === 'pick' && side(e.for) && side(e.ring));
}

export const RULES = {
  countdown: 180, create, fields: FIELDS, control, step, save, load, event, snap: 8,
  bot: (random) => createBot(1, random),
};
