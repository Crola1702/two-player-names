// Rules of Toybox Hideout for duo3d.js. No DOM, so tests run it in Node.
//
// Secrecy: the furniture comes from the shared `random` (public). The loose toys are placed with
// state.random, which only the host has, so the seeker's phone cannot tell which toy is extra. A
// seeker only ever gets `list`: every toy, the hider's included, as the same four integers, sorted
// by position so that the order says nothing. It is empty until the search starts.
import { DT, wrapAngle } from '../duo3d-sync.js';
import { createBot } from './bot.js';

export const VERSION = 1;
export const HX = 8; // the shop is 2*HX by 2*HZ metres
export const HZ = 6;
export const CARD = 0, HIDE = 1, SEEK = 2, REVEAL = 3;
export const HIDER = 0, SEEKER = 1;
export const TIMES = [240, 900, 5400, 270]; // ticks per phase
export const TAG = 1, COPY = 2, TURN = 4, LOCK = 8, DECOY = 16; // button bits, in the order of CONTROLS
export const TOYS = 34;
export const EYE = 1.5;
export const RANGE = 6;
export const SEEK_SPEED = 3.6;
export const HIDE_SPEED = 2.6;
export const BODY = 0.3; // radius of the seeker
export const STEP = 20; // positions on the wire: 1/STEP metres
export const TURNS = 64; // yaw on the wire
export const FIRST_WHISTLE = 10 * 60;
export const MISS_COOL = 45;
export const WRONG_STUN = 180, WRONG_COOL = 270;
export const DECOY_STUN = 240, DECOY_COOL = 300;
export const DOOR = { x: 0, z: HZ - 0.6 };
// shortcut: fixed for a same room network; measure the round trip if it is ever played further apart.
const LAG = 9; // ticks: how far in the past the guest sees the toys
// Rounding can bring the hider's entry this much closer to things than collision allows, so loose
// toys are allowed just as close: otherwise a tight pair would point at the hider.
const ROUND = 0.04;

export const KINDS = [
  { name: 'Block', r: 0.34, h: 0.6 },
  { name: 'Ball', r: 0.34, h: 0.66 },
  { name: 'Teddy', r: 0.36, h: 0.95 },
  { name: 'Drum', r: 0.38, h: 0.55 },
  { name: 'Rocket', r: 0.3, h: 1.15 },
  { name: 'Duck', r: 0.36, h: 0.68 },
  { name: 'Rings', r: 0.34, h: 0.75 },
  { name: 'Robot', r: 0.32, h: 1.0 },
];

export const CONTROLS = {
  stick: true,
  look: true,
  buttons: [
    { id: 'tag', label: 'TAG', keys: ['Space'] },
    { id: 'copy', label: 'COPY', keys: ['KeyE'] },
    { id: 'turn', label: 'TURN', keys: ['KeyR'] },
    { id: 'lock', label: 'LOCK', keys: ['KeyF', 'Enter'] },
    { id: 'decoy', label: 'DECOY', keys: ['KeyQ'] },
  ],
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- the room ----------
/** Shelves and counters: one in each of five cells of a 3 by 2 grid, never against each other. */
function furnish(random) {
  const cells = [[-5, -3], [0, -3], [5, -3], [-5, 1.8], [0, 0.8], [5, 1.8]];
  cells.splice(Math.floor(random() * cells.length), 1);
  return cells.map(([x, z]) => {
    const long = 1 + random() * 0.5;
    const flat = random() < 0.6;
    return {
      x: x + (random() - 0.5) * 1.2, z: z + (random() - 0.5),
      hw: flat ? long : 0.4, hd: flat ? 0.4 : long,
      h: random() < 0.5 ? 1.45 : 0.85,
    };
  });
}

/** Keeps a circle out of the walls, the furniture and the toys. */
export function collide(p, r, room, toys, extra) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < toys.length + (extra ? 1 : 0); i++) {
      const t = i < toys.length ? toys[i] : extra;
      const dx = p.x - t[1] / STEP;
      const dz = p.z - t[2] / STEP;
      const min = r + KINDS[t[0]].r;
      const d = Math.hypot(dx, dz);
      if (d >= min) continue;
      p.x += d ? (dx / d) * (min - d) : min;
      p.z += d ? (dz / d) * (min - d) : 0;
    }
    for (const b of room) {
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const px = b.hw + r - Math.abs(dx);
      const pz = b.hd + r - Math.abs(dz);
      if (px <= 0 || pz <= 0) continue;
      if (px < pz) p.x += Math.sign(dx || 1) * px;
      else p.z += Math.sign(dz || 1) * pz;
    }
    p.x = clamp(p.x, r - HX, HX - r);
    p.z = clamp(p.z, r - HZ, HZ - r);
  }
}

/** Whether a toy of radius r fits there without touching anything. */
export function free(x, z, r, room, toys) {
  if (Math.abs(x) > HX - r || Math.abs(z) > HZ - r) return false;
  for (const b of room) if (Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) return false;
  return toys.every((t) => Math.hypot(x - t[1] / STEP, z - t[2] / STEP) >= r + KINDS[t[0]].r);
}

export const entry = (type, x, z, yaw) => [type, Math.round(x * STEP), Math.round(z * STEP),
  ((Math.round((yaw / (2 * Math.PI)) * TURNS) % TURNS) + TURNS) % TURNS];
const order = (a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0] || a[3] - b[3];

/** Loose toys in little groups along walls and shelves, a few alone: places a hider could also pick. */
function scatter(state) {
  const { random, room } = state;
  const toys = [];
  let group = null;
  let left = 0;
  for (let tries = 0; toys.length < TOYS && tries < 4000; tries++) {
    const type = toys.length % KINDS.length;
    const r = KINDS[type].r;
    let x;
    let z;
    if (left > 0 && group) {
      const a = random() * Math.PI * 2;
      const d = 0.75 + random() * 0.5;
      x = group.x + Math.cos(a) * d;
      z = group.z + Math.sin(a) * d;
      left--;
    } else {
      x = (random() * 2 - 1) * (HX - 0.5);
      z = (random() * 2 - 1) * (HZ - 0.5);
    }
    const toy = entry(type, x, z, random() * Math.PI * 2);
    if (Math.hypot(x - DOOR.x, z - DOOR.z) < 0.9 || !free(toy[1] / STEP, toy[2] / STEP, r - ROUND, room, toys)) continue;
    toys.push(toy);
    if (left <= 0) {
      group = { x, z };
      left = Math.floor(random() * 4);
    }
  }
  return toys;
}

export const hiderSide = (state, half = state.half) => (half + state.round + 1) % 2;
export const hider = (state) => state.bodies[hiderSide(state)];

/** Everything the seeker sees on the floor. */
function toyList(state) {
  const p = hider(state);
  const list = [...state.toys, entry(p.type, p.x, p.z, p.yaw)];
  if (state.decoy) list.push(state.decoy);
  return list.sort(order);
}

const body = (role) => ({ x: 0, y: 0, z: DOOR.z, yaw: 0, cam: 0, pitch: 0, role, go: 0, type: 0, lock: 0, b: 0, stun: 0, cool: 0, decoy: 0, fire: 0, drop: 0 });
const FIELDS = Object.keys(body(0));
const HIDDEN = Object.fromEntries(FIELDS.map((f) => [f, 0]));

function startHalf(state, half) {
  state.half = half;
  state.phase = CARD;
  state.timer = TIMES[CARD];
  state.list = [];
  state.decoy = null;
  state.decoyCalls = 0;
  state.heard = null;
  state.wrong = null;
  state.trail = [];
  const hide = hiderSide(state, half);
  state.bodies.forEach((p, i) => Object.assign(p, body(i === hide ? HIDER : SEEKER), { b: p.b }));
  state.toys = scatter(state);
  const h = state.bodies[hide];
  h.type = Math.floor(state.random() * KINDS.length);
  h.decoy = 1;
  for (let tries = 0; tries < 500; tries++) {
    const x = (state.random() * 2 - 1) * (HX - 0.5);
    const z = (state.random() * 2 - 1) * (HZ - 0.5);
    if (Math.hypot(x - DOOR.x, z - DOOR.z) < 3 || !free(x, z, KINDS[h.type].r, state.room, state.toys)) continue;
    Object.assign(h, { x, z, yaw: wrapAngle(state.random() * Math.PI * 2) });
    break;
  }
}

/** Distance along a ray to a box standing on the floor, or Infinity. */
function rayBox(o, d, b) {
  let near = 0;
  let far = Infinity;
  for (const [p, v, lo, hi] of [[o.x, d.x, b.x - b.hw, b.x + b.hw], [o.y, d.y, 0, b.h], [o.z, d.z, b.z - b.hd, b.z + b.hd]]) {
    if (!v) {
      if (p < lo || p > hi) return Infinity;
      continue;
    }
    const t1 = (lo - p) / v;
    const t2 = (hi - p) / v;
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
  }
  return near <= far ? near : Infinity;
}

/** Distance along a ray to an upright cylinder (side or top), or Infinity. */
function rayToy(o, d, x, z, r, h) {
  const a = d.x * d.x + d.z * d.z;
  const b = (o.x - x) * d.x + (o.z - z) * d.z;
  const c = (o.x - x) ** 2 + (o.z - z) ** 2 - r * r;
  const q = b * b - a * c;
  if (q < 0 || !a) return Infinity;
  const enter = (-b - Math.sqrt(q)) / a;
  const leave = (-b + Math.sqrt(q)) / a;
  if (leave < 0) return Infinity;
  const t = Math.max(0, enter);
  const y = o.y + d.y * t;
  if (y >= 0 && y <= h) return t;
  if (y > h && d.y < 0) {
    const top = (h - o.y) / d.y;
    if (top <= leave) return top;
  }
  return Infinity;
}

/** Index in `toys` of the toy under the crosshair of seeker `p`, or -1. Furniture blocks the view. */
export function aimed(room, toys, p) {
  const o = { x: p.x, y: EYE, z: p.z };
  const d = { x: -Math.sin(p.yaw) * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * Math.cos(p.pitch) };
  let best = RANGE;
  for (const b of room) best = Math.min(best, rayBox(o, d, b));
  let hit = -1;
  toys.forEach((t, i) => {
    const k = KINDS[t[0]];
    const at = rayToy(o, d, t[1] / STEP, t[2] / STEP, k.r + 0.06, k.h + 0.06);
    if (at < best) { best = at; hit = i; }
  });
  return hit;
}

function reveal(state, found) {
  const side = hiderSide(state);
  const p = hider(state);
  state.scores[side] = found ? Math.floor((TIMES[SEEK] - state.timer) / 60) : TIMES[SEEK] / 60;
  state.phase = REVEAL;
  state.timer = TIMES[REVEAL];
  for (const q of state.bodies) q.go = 0;
  state.events.push({ k: found ? 'found' : 'time', x: Math.round(p.x * STEP), z: Math.round(p.z * STEP) });
}

function finish(state) {
  const [a, b] = state.scores;
  state.over = {
    winner: a > b ? 0 : b > a ? 1 : -1,
    detail: `Time hidden: Blue ${a} s, Red ${b} s.`,
  };
}

function tag(state, seeker, side) {
  const p = hider(state);
  // The guest aimed at where the toy was a moment ago.
  const seen = side === 1 && !state.bot ? state.trail[Math.max(0, state.trail.length - LAG)] || p : p;
  const toys = [...state.toys, [p.type, seen.x * STEP, seen.z * STEP, 0]];
  if (state.decoy) toys.push(state.decoy);
  const i = aimed(state.room, toys, seeker);
  if (i < 0) {
    seeker.cool = MISS_COOL;
    state.events.push({ k: 'miss', for: side });
  } else if (i === state.toys.length) {
    reveal(state, true);
  } else {
    const fake = i > state.toys.length;
    seeker.stun = fake ? DECOY_STUN : WRONG_STUN;
    seeker.cool = fake ? DECOY_COOL : WRONG_COOL;
    state.wrong = [toys[i][1], toys[i][2]];
    state.events.push({ k: 'wrong', x: toys[i][1], z: toys[i][2], d: fake ? 1 : 0 });
    if (fake) {
      state.decoy = null;
      state.decoyCalls = 0;
    }
  }
}

function dropDecoy(state, p, side) {
  p.drop = 0;
  if (!p.decoy) return;
  const r = KINDS[p.type].r;
  const d = r * 2 + 0.1;
  const x = p.x - Math.sin(p.cam) * d;
  const z = p.z - Math.cos(p.cam) * d;
  const toy = entry(p.type, x, z, p.yaw);
  if (!free(toy[1] / STEP, toy[2] / STEP, r, state.room, state.toys)) {
    state.events.push({ k: 'nospace', for: side });
    return;
  }
  p.decoy = 0;
  state.decoy = toy;
  state.decoyCalls = 2;
  state.events.push({ k: 'decoy', for: side });
}

/** The hider whistles: the seeker learns roughly which way, to the nearest eighth of a turn. */
function whistle(state, seeker, side) {
  const fake = state.decoyCalls > 0 && !!state.decoy;
  const from = fake ? { x: state.decoy[1] / STEP, z: state.decoy[2] / STEP } : hider(state);
  if (fake) state.decoyCalls--;
  const bearing = Math.atan2(seeker.x - from.x, seeker.z - from.z) + (state.random() - 0.5) * 0.7;
  const s = ((Math.round(bearing / (Math.PI / 4)) % 8) + 8) % 8;
  state.heard = { s, x: seeker.x, z: seeker.z, n: (state.heard?.n || 0) + 1 };
  state.next = Math.round((11 + state.random() * 3) * 60);
  state.events.push({ k: 'whistle', s, for: side });
  state.events.push({ k: 'whistled', d: fake ? 1 : 0, for: 1 - side });
}

function move(p, cmd, speed) {
  const x = cmd.x;
  const y = cmd.y;
  const m = Math.max(1, Math.hypot(x, y));
  p.x += ((Math.cos(cmd.yaw) * x - Math.sin(cmd.yaw) * y) / m) * speed * DT;
  p.z += ((-Math.sin(cmd.yaw) * x - Math.cos(cmd.yaw) * y) / m) * speed * DT;
}

const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const MAX_TOYS = TOYS + 2;
function readToys(flat) {
  if (!Array.isArray(flat) || flat.length % 4 || flat.length > MAX_TOYS * 4) return null;
  const toys = [];
  for (let i = 0; i < flat.length; i += 4) {
    const [t, x, z, w] = [flat[i], flat[i + 1], flat[i + 2], flat[i + 3]];
    if (!int(t, 0, KINDS.length - 1) || !int(x, -HX * STEP, HX * STEP) || !int(z, -HZ * STEP, HZ * STEP) || !int(w, 0, TURNS - 1)) return null;
    toys.push([t, x, z, w]);
  }
  return toys;
}

export const RULES = {
  countdown: 30,
  fields: FIELDS,
  snap: 2,

  create(random, round) {
    const state = {
      round, room: furnish(random), half: 0, phase: CARD, timer: TIMES[CARD], scores: [0, 0], ready: false,
      toys: [], list: [], decoy: null, decoyCalls: 0, heard: null, wrong: null, next: 0, trail: [],
      bodies: [], events: [], over: null,
    };
    state.bodies = [0, 1].map((i) => body(i === hiderSide(state) ? HIDER : SEEKER));
    return state;
  },

  control(state, i, cmd) {
    const p = state.bodies[i];
    const press = cmd.b & ~p.b;
    p.b = cmd.b;
    p.cam = cmd.yaw;
    p.pitch = cmd.pitch;
    if (p.role === SEEKER) {
      p.yaw = cmd.yaw;
      if (!p.go || p.stun > 0) return;
      if (press & TAG && !p.cool) p.fire = 1;
      move(p, cmd, SEEK_SPEED);
      collide(p, BODY, state.room, state.list);
      return;
    }
    if (!p.go) return;
    if (press & LOCK) p.lock = p.lock ? 0 : 1;
    if (p.lock) return;
    if (press & COPY) {
      let best = 0.55; // gap to the nearest toy
      for (const t of state.toys) {
        const gap = Math.hypot(p.x - t[1] / STEP, p.z - t[2] / STEP) - KINDS[t[0]].r - KINDS[p.type].r;
        if (gap < best) { best = gap; p.copy = t[0]; }
      }
      if (p.copy !== undefined) p.type = p.copy;
      delete p.copy;
    }
    if (cmd.b & TURN) p.yaw = wrapAngle(p.yaw + 1.8 * DT);
    if (press & DECOY && p.decoy) p.drop = 1;
    move(p, cmd, HIDE_SPEED);
    collide(p, KINDS[p.type].r, state.room, state.toys, state.decoy);
  },

  step(state) {
    if (!state.ready) {
      state.ready = true;
      startHalf(state, 0);
      return;
    }
    const side = hiderSide(state);
    const h = state.bodies[side];
    const s = state.bodies[1 - side];
    if (s.stun > 0) s.stun--;
    if (s.cool > 0) s.cool--;
    state.timer--;
    if (state.phase === CARD) {
      if (state.timer > 0) return;
      state.phase = HIDE;
      state.timer = TIMES[HIDE];
      h.go = 1;
    } else if (state.phase === HIDE) {
      if (h.drop) dropDecoy(state, h, side);
      if (state.timer > 0) return;
      state.phase = SEEK;
      state.timer = TIMES[SEEK];
      state.next = FIRST_WHISTLE;
      s.go = 1;
      s.fire = 0;
      state.list = toyList(state);
      state.events.push({ k: 'go' });
    } else if (state.phase === SEEK) {
      if (h.drop) dropDecoy(state, h, side);
      state.trail.push({ x: h.x, z: h.z });
      if (state.trail.length > 30) state.trail.shift();
      if (s.fire) {
        s.fire = 0;
        tag(state, s, 1 - side);
      }
      if (state.phase === SEEK) {
        if (--state.next <= 0) whistle(state, s, 1 - side);
        if (state.timer <= 0) reveal(state, false);
      }
      state.list = toyList(state);
    } else if (state.timer <= 0) {
      if (state.half === 0) startHalf(state, 1);
      else {
        state.timer = 0;
        finish(state);
      }
    }
  },

  mask(state, n) {
    const p = state.bodies[n];
    return n === 0 && p.role === HIDER && state.phase !== REVEAL ? { ...HIDDEN, role: HIDER } : undefined;
  },

  save(state, i) {
    const data = { p: state.phase, t: state.timer, h: state.half, s: state.scores };
    // The seeker gets the toys and nothing that tells them apart, and only once the search is on.
    if (state.bodies[i].role === SEEKER) data.l = state.list.flat();
    else {
      data.o = state.toys.flat();
      data.d = state.decoy || [];
      data.n = state.next;
    }
    return data;
  },

  load(state, d) {
    if (!d || !int(d.p, CARD, REVEAL) || !int(d.t, 0, TIMES[SEEK]) || !int(d.h, 0, 1)
      || !Array.isArray(d.s) || d.s.length !== 2 || !d.s.every((v) => int(v, 0, TIMES[SEEK] / 60))) return false;
    let list = [];
    let toys = [];
    let decoy = null;
    let next = 0;
    if (d.l !== undefined) {
      list = readToys(d.l);
      if (!list) return false;
    } else {
      toys = readToys(d.o);
      const one = readToys(d.d);
      if (!toys || !one || one.length > 1 || !int(d.n, 0, TIMES[SEEK])) return false;
      decoy = one[0] || null;
      next = d.n;
    }
    Object.assign(state, { phase: d.p, timer: d.t, half: d.h, scores: [d.s[0], d.s[1]], list, toys, decoy, next });
    return true;
  },

  event(e) {
    const at = () => int(e.x, -HX * STEP, HX * STEP) && int(e.z, -HZ * STEP, HZ * STEP);
    if (e.k === 'go' || e.k === 'miss' || e.k === 'decoy' || e.k === 'nospace') return true;
    if (e.k === 'whistle') return int(e.s, 0, 7);
    if (e.k === 'whistled') return int(e.d, 0, 1);
    if (e.k === 'wrong') return at() && int(e.d, 0, 1);
    return (e.k === 'found' || e.k === 'time') && at();
  },

  bot(random) {
    const play = createBot(1, random);
    // The bot sees the present, so its aim is not rewound.
    return (state) => { state.bot = true; return play(state); };
  },
};
