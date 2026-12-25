// Balcony Watch: one player hides in a crowd of toy robots, the other has a paint scope and three shots.
// Two halves with the roles swapped. No DOM, so tests run it in Node.
//
// Secrets: bodies[0] and bodies[1] are the players' own bodies (the base predicts them). The crowd the
// watcher sees is bodies[2..], one of which is the infiltrator's puppet, chosen with the host's own
// random every half. The guest never receives bodies[0] (mask) and is told which robot it is only while
// it is the infiltrator.
import { DT, wrapAngle } from '../duo3d-sync.js';
import { createBot } from './bot.js';

export const VERSION = 1; // bump whenever rules or messages change
export const DOLLS = 28;
export const WALK = 1.5; // metres a second, for everyone in the plaza
export const SHOTS = 3;
export const HALF_X = 12;
export const HALF_Z = 8;
export const GESTURE = 120; // ticks
export const LAMP_MIN = 120; // a lamp lights this long after its task, at least
export const LAMP_MAX = 300;
export const PLAY_TICKS = 100 * 60;
export const CARD_TICKS = 5 * 60;
export const REVEAL_TICKS = 4 * 60;
export const COOLDOWN = 60;
export const RELOAD = 4 * 60; // after a wrong shot
export const INTERACT = 1, ZOOM = 2, FIRE = 4; // button bits, in the order of the controls
export const NOTHING = 255; // cmd.a when no robot is under the crosshair
export const SETUP = 0, CARD = 1, PLAY = 2, REVEAL = 3; // phases
export const INF = 1, WATCH = 2; // body.role

export const SPOTS = [
  { x: -9, z: -5, name: 'Post letter', prop: { x: -10.3, z: -5.8 } },
  { x: 9, z: -5, name: 'Water flowers', prop: { x: 10.3, z: -5.8 } },
  { x: -9, z: 4.5, name: 'Wind music box', prop: { x: -10.3, z: 5.3 } },
  { x: 9, z: 4.5, name: 'Buy lemonade', prop: { x: 10.3, z: 5.3 } },
];
export const EXIT = { x: 0, z: -7.4, r: 1.1 };
export const ROCKS = [{ x: 0, z: 0, r: 2.3 }, ...SPOTS.map((s) => ({ ...s.prop, r: 0.8 }))];
const REACH = 1.5;
const RADIUS = 0.35;

// The balcony. yaw and pitch of the scope are relative to looking straight down the plaza.
export const CAM = { x: 0, y: 9.5, z: 16.5 };
export const TILT = -0.52;
export const YAW_MAX = 1;
export const PITCH = [-0.42, 0.22];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FIELDS = ['x', 'y', 'z', 'yaw', 'g', 'role', 'on', 'pitch', 'zoom', 'held', 'aim', 'fire', 'busy', 'spot', 'run'];
const BLANK = Object.freeze(Object.fromEntries(FIELDS.map((f) => [f, 0])));
const body = () => ({ ...BLANK });

/** Keeps a point inside the plaza and out of the props. Sliding keeps walkers from sticking. */
function keepOut(p, step) {
  p.x = clamp(p.x, -HALF_X, HALF_X);
  p.z = clamp(p.z, -HALF_Z, HALF_Z);
  for (const o of ROCKS) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const d = Math.hypot(dx, dz);
    const min = o.r + RADIUS;
    if (d >= min) continue;
    const nx = d > 1e-6 ? dx / d : 1;
    const nz = d > 1e-6 ? dz / d : 0;
    p.x = o.x + nx * min - nz * step * 0.5;
    p.z = o.z + nz * min + nx * step * 0.5;
  }
}

/** One step of one walker in the direction (dx, dz). Robots and the infiltrator move by the same rule. */
export function walk(p, dx, dz, speed) {
  const d = Math.hypot(dx, dz);
  if (!d) return;
  const step = speed * DT;
  p.x += (dx / d) * step;
  p.z += (dz / d) * step;
  p.yaw = Math.atan2(-dx, -dz);
  keepOut(p, step);
}

export const spotAt = (x, z, reach = REACH) => SPOTS.findIndex((s) => Math.hypot(s.x - x, s.z - z) < reach);

/** A free place to stand. */
export function freePoint(random) {
  for (let n = 0; n < 20; n++) {
    const x = (random() * 2 - 1) * (HALF_X - 0.5);
    const z = (random() * 2 - 1) * (HALF_Z - 0.5);
    if (ROCKS.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + 0.6)) return { x, z };
  }
  return { x: 4, z: 4 };
}

export function create(random, round = 1) {
  const inf = (round - 1) % 2; // who hides first alternates between matches
  const state = {
    bodies: [body(), body(), ...Array.from({ length: DOLLS }, () => {
      const p = freePoint(random);
      return Object.assign(body(), p, { yaw: wrapAngle(random() * 7) });
    })],
    inf, half: 0, phase: SETUP, timer: 0, used: 0,
    me: -1, // which robot is the infiltrator: host only
    npc: [], done: 0, lamps: 0, due: [], shots: SHOTS, reload: 0, painted: [], reveal: -1,
    scores: [null, null], // per player: { tasks, out, ticks }
    events: [],
    over: null,
    random,
  };
  state.bodies[inf].role = INF;
  state.bodies[1 - inf].role = WATCH;
  return state;
}

/** One command for a player's own body. Deterministic: the guest replays it to predict. */
export function control(state, i, cmd) {
  const k = state.bodies[i];
  const pressed = cmd.b & ~k.held;
  k.held = cmd.b;
  if (k.role === WATCH) {
    k.yaw = clamp(cmd.yaw, -YAW_MAX, YAW_MAX);
    k.pitch = clamp(cmd.pitch, PITCH[0], PITCH[1]);
    if (cmd.a) k.aim = cmd.a; // the robot the watcher's own screen shows under the crosshair
    if (pressed & ZOOM) k.zoom = k.zoom ? 0 : 1;
    if (pressed & FIRE && k.on) k.fire = k.aim || NOTHING;
    return;
  }
  if (!k.on) return;
  if (k.busy > 0) {
    if (!--k.busy) k.g = 0;
    return;
  }
  if (pressed & INTERACT) {
    k.busy = GESTURE;
    k.g = 1;
    const s = spotAt(k.x, k.z);
    k.spot = s + 1;
    if (s >= 0) k.yaw = Math.atan2(-(SPOTS[s].prop.x - k.x), -(SPOTS[s].prop.z - k.z));
    return;
  }
  // Any push of the stick walks at the crowd's pace: a half pushed stick must not give you away.
  if (Math.hypot(cmd.x, cmd.y) > 0.25) walk(k, cmd.x, -cmd.y, k.run ? WALK * 2 : WALK);
}

/** A toy robot's plans: go somewhere, maybe use the thing there, pause, change its mind. */
function think(state, n) {
  const random = state.random;
  const r = random();
  let goal;
  let act = 0;
  if (r < 0.7) {
    const s = SPOTS[Math.floor(random() * 4)];
    goal = { x: s.x + random() * 1.4 - 0.7, z: s.z + random() * 1.4 - 0.7 };
    act = random() < 0.85 ? 1 : 0;
  } else if (r < 0.78) goal = { x: EXIT.x + random() * 2 - 1, z: EXIT.z + random() * 0.8 };
  else {
    goal = freePoint(random);
    act = random() < 0.08 ? 1 : 0; // some gesture at nothing
  }
  Object.assign(n, { tx: goal.x, tz: goal.z, act, ttl: 60 * 22 });
}

function stepNpc(state, n) {
  if (n.busy > 0) {
    if (!--n.busy) n.wait = Math.floor(state.random() * 40);
    n.g = n.busy > 0 ? 1 : 0;
    return;
  }
  if (n.wait > 0) { n.wait--; return; }
  if (--n.ttl <= 0 || state.random() < 0.0012) think(state, n); // changes its mind
  const dx = n.tx - n.x;
  const dz = n.tz - n.z;
  if (Math.hypot(dx, dz) > 0.15) {
    walk(n, dx, dz, WALK);
    if (state.random() < 0.0015) n.wait = 20 + Math.floor(state.random() * 80); // stops to look
    return;
  }
  if (n.act) {
    n.busy = GESTURE - 6 + Math.floor(state.random() * 13);
    n.g = 1;
    const s = spotAt(n.x, n.z);
    if (s >= 0) n.yaw = Math.atan2(-(SPOTS[s].prop.x - n.x), -(SPOTS[s].prop.z - n.z));
  } else n.wait = 15 + Math.floor(state.random() * 150);
  think(state, n);
}

function startHalf(state) {
  const inf = state.half ? 1 - state.inf : state.inf;
  state.me = Math.floor(state.random() * DOLLS);
  state.npc = [];
  for (let k = 0; k < DOLLS; k++) {
    const p = freePoint(state.random);
    const n = { x: p.x, z: p.z, yaw: wrapAngle(state.random() * 7), g: 0, busy: 0, wait: Math.floor(state.random() * 200) };
    think(state, n);
    state.npc.push(n);
    Object.assign(state.bodies[2 + k], { x: n.x, z: n.z, yaw: n.yaw, g: 0 });
  }
  const start = state.npc[state.me];
  Object.assign(state.bodies[inf], BLANK, { role: INF, x: start.x, z: start.z, yaw: start.yaw });
  Object.assign(state.bodies[1 - inf], BLANK, { role: WATCH });
  Object.assign(state, { phase: CARD, timer: CARD_TICKS, used: 0, done: 0, lamps: 0, due: [], shots: SHOTS, reload: 0, painted: [], reveal: -1 });
  state.events.push({ k: 'card' });
}

/** Who is hiding in this half. */
export const hider = (state) => (state.half ? 1 - state.inf : state.inf);
export const count = (bits) => (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1) + ((bits >> 3) & 1);
export const points = (score) => score.tasks + (score.out ? 1 : 0);

function endHalf(state, how) {
  const inf = hider(state);
  state.scores[inf] = { tasks: count(state.done), out: how === 'out' ? 1 : 0, ticks: state.used };
  state.bodies.forEach((b, i) => { if (i < 2) b.on = 0; });
  Object.assign(state, { phase: REVEAL, timer: REVEAL_TICKS, reveal: state.me });
  state.events.push({ k: 'end', how });
}

/** Most points (tasks, one more for getting out); then the faster way out. */
export function judge(scores) {
  const [a, b] = scores;
  const d = points(a) - points(b);
  if (d) return d > 0 ? 0 : 1;
  if (a.out && b.out && Math.abs(a.ticks - b.ticks) >= 60) return a.ticks < b.ticks ? 0 : 1;
  return -1;
}
export const tell = (s) => `${s.tasks}/4 tasks, ${s.out ? `out in ${Math.round(s.ticks * DT)} s` : 'stayed in'}`;

/** The robot under the scope, or -1. Shared by the watcher's screen, the bot and the tests. */
export function aimed(bodies, yaw, pitch) {
  const tilt = TILT + pitch;
  const dx = -Math.sin(yaw) * Math.cos(tilt);
  const dy = Math.sin(tilt);
  const dz = -Math.cos(yaw) * Math.cos(tilt);
  let best = -1;
  let miss = 0.6;
  for (let k = 0; k < DOLLS; k++) {
    const p = bodies[2 + k];
    let off = 9;
    for (let h = 0.3; h <= 1.21; h += 0.3) {
      const ox = p.x - CAM.x;
      const oy = h - CAM.y;
      const oz = p.z - CAM.z;
      const t = ox * dx + oy * dy + oz * dz;
      off = Math.min(off, Math.hypot(ox - dx * t, oy - dy * t, oz - dz * t));
    }
    if (off < miss) {
      miss = off;
      best = k;
    }
  }
  return best;
}

/** Scope angles that put the crosshair on a robot standing at (x, z). */
export function aimAt(x, z) {
  const ox = x - CAM.x;
  const oz = z - CAM.z;
  return { yaw: Math.atan2(-ox, -oz), pitch: Math.atan2(0.75 - CAM.y, Math.hypot(ox, oz)) - TILT };
}

function shoot(state, watcher) {
  const k = watcher.fire === NOTHING ? -1 : watcher.fire - 1;
  watcher.fire = 0;
  if (state.reload > 0 || state.shots <= 0) return;
  state.shots--;
  const real = k >= 0 && k < DOLLS && !state.painted.includes(k);
  const tagged = real && k === state.me;
  if (real) state.painted.push(k);
  state.reload = tagged ? COOLDOWN : RELOAD;
  watcher.zoom = 0;
  state.events.push({ k: 'shot', d: real ? k : -1, hit: tagged ? 1 : 0 });
  if (tagged) endHalf(state, 'tag');
}

/** Everything that involves the world, once per tick after control(). */
export function step(state) {
  if (state.phase === SETUP) return startHalf(state);
  if (state.phase !== PLAY) {
    if (--state.timer > 0) return undefined;
    if (state.phase === CARD) {
      state.phase = PLAY;
      state.timer = PLAY_TICKS;
      // Presses and aim from the card are forgotten.
      for (let i = 0; i < 2; i++) Object.assign(state.bodies[i], { on: 1, fire: 0 });
      state.events.push({ k: 'go' });
    } else if (!state.half) {
      state.half = 1;
      startHalf(state);
    } else {
      const winner = judge(state.scores);
      const [a, b] = state.scores;
      state.over = { winner, detail: `Blue 1: ${tell(a)}. Red 2: ${tell(b)}.` };
    }
    return undefined;
  }

  const inf = hider(state);
  const me = state.bodies[inf];
  const watcher = state.bodies[1 - inf];
  state.used++;
  state.timer--;

  // The crowd. The infiltrator's robot is driven by its player, and every robot, that one included,
  // eases towards where it should be, so network jitter does not make one of them stutter.
  for (let k = 0; k < DOLLS; k++) {
    let want = state.npc[k];
    if (k === state.me) want = me;
    else stepNpc(state, want);
    const p = state.bodies[2 + k];
    p.x += (want.x - p.x) * 0.2;
    p.z += (want.z - p.z) * 0.2;
    p.yaw = wrapAngle(p.yaw + wrapAngle(want.yaw - p.yaw) * 0.2);
    p.g = want.g;
  }

  if (state.reload > 0) state.reload--;
  if (watcher.fire) shoot(state, watcher);
  if (state.phase !== PLAY) return undefined;

  if (me.spot && !me.busy) {
    const s = me.spot - 1;
    me.spot = 0;
    if (!(state.done & (1 << s))) {
      state.done |= 1 << s;
      state.due.push({ s, t: LAMP_MIN + Math.floor(state.random() * (LAMP_MAX - LAMP_MIN)) });
      state.events.push({ k: 'task', for: inf, s });
    }
  }
  state.due = state.due.filter((d) => {
    if (--d.t > 0) return true;
    state.lamps |= 1 << d.s;
    state.events.push({ k: 'lamp', s: d.s });
    return false;
  });
  if (state.shots === 0) me.run = 1;

  if (state.done === 15 && Math.hypot(me.x - EXIT.x, me.z - EXIT.z) < EXIT.r) endHalf(state, 'out');
  else if (state.timer <= 0) endHalf(state, 'time');
  return undefined;
}

// ---------- what the guest receives besides the two bodies and the crowd ----------
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const score = (s) => (s ? [s.tasks, s.out, s.ticks] : 0);
const validScore = (s) => s === 0 || (Array.isArray(s) && s.length === 3 && int(s[0], 0, 4) && int(s[1], 0, 1) && int(s[2], 0, PLAY_TICKS));

export function save(state, i) {
  const hidden = i === hider(state);
  return {
    h: state.half, f: state.inf, p: state.phase, t: state.timer, l: state.lamps, s: state.shots, r: state.reload, x: state.painted,
    v: state.reveal, c: state.scores.map(score),
    // Only the infiltrator hears which robot it is and what it has done.
    ...(hidden ? { m: state.me, d: state.done } : null),
  };
}

export function load(state, g) {
  if (!g || !int(g.h, 0, 1) || !int(g.f, 0, 1) || !int(g.p, SETUP, REVEAL) || !int(g.t, 0, PLAY_TICKS) || !int(g.l, 0, 15)
    || !int(g.s, 0, SHOTS) || !int(g.r, 0, RELOAD) || !int(g.v, -1, DOLLS - 1)
    || !Array.isArray(g.x) || g.x.length > SHOTS || !g.x.every((k) => int(k, 0, DOLLS - 1))
    || !Array.isArray(g.c) || g.c.length !== 2 || !g.c.every(validScore)
    || (g.m !== undefined && !int(g.m, 0, DOLLS - 1)) || (g.d !== undefined && !int(g.d, 0, 15))) return false;
  Object.assign(state, { half: g.h, inf: g.f, phase: g.p, timer: g.t, lamps: g.l, shots: g.s, reload: g.r, painted: [...g.x], reveal: g.v, me: g.m ?? -1, done: g.d ?? 0 });
  state.scores = g.c.map((s) => (s ? { tasks: s[0], out: s[1], ticks: s[2] } : null));
  return true;
}

export function event(e) {
  return e.k === 'card' || e.k === 'go' || (e.k === 'end' && ['tag', 'out', 'time'].includes(e.how))
    || (e.k === 'shot' && int(e.d, -1, DOLLS - 1) && int(e.hit, 0, 1))
    || (e.k === 'task' && int(e.s, 0, 3) && num(e.for, 0, 1)) || (e.k === 'lamp' && int(e.s, 0, 3));
}

export const RULES = {
  countdown: 1, create, fields: FIELDS, control, step, save, load, event, snap: 4,
  mask: (state, n) => (n === 0 ? BLANK : undefined),
  bot: (random) => createBot(1, random),
};
