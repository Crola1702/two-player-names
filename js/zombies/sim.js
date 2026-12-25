// Co-op zombie waves for duo3d.js: two defenders, a fixed pool of zombies, four boarded gates.
// No DOM, so tests run it in Node. Yaw 0 looks towards -z; the stick is relative to the look.
import { DT } from '../duo3d-sync.js';
import { createBot } from './bot.js';

export const VERSION = 1; // bump whenever rules, map or messages change
export const HALF = 12; // the yard is 2 * HALF metres square
export const GATE = 1.6; // half width of each gate
export const EYE = 1.6;
export const RADIUS = 0.45;
const SPEED = 4.6;
export const WAVES = 6;
export const POOL = 14;
const PLAYERS = 2;
export const BREAK = 14; // seconds between waves
const REVIVE = 2.5;
const REACH = 2.3; // how close you stand to revive
export const BOARDS = 100;
export const PARK = 200; // dead slots wait far away, so a reused slot jumps instead of sliding
const HISTORY = 24; // ticks of zombie positions kept for the guest's late view
const LATE = [0, 6, 12, 18]; // ticks back at which the guest may have seen its target

export const FIRE = 1, RELOAD = 2; // button bits, in the order of CONTROLS
export const CONTROLS = {
  stick: true,
  look: true,
  buttons: [
    { id: 'fire', label: 'FIRE', keys: ['Space'] },
    { id: 'reload', label: 'RELOAD', keys: ['KeyR'] },
  ],
};

export const GUNS = [
  { name: 'Pistol', damage: 24, every: 0.27, mag: 12, reload: 1.1 },
  { name: 'Rifle', damage: 22, every: 0.12, mag: 30, reload: 1.5 },
];
const RESERVE = 90;

export const WALKER = 1, RUNNER = 2, BRUTE = 3;
export const KINDS = [null,
  { hp: 70, speed: 1.8, r: 0.45, h: 1.8, damage: 18, every: 1.1, chew: 11, pts: 10 },
  { hp: 46, speed: 4, r: 0.35, h: 1.5, damage: 14, every: 0.9, chew: 9, pts: 15 },
  { hp: 380, speed: 1.25, r: 0.8, h: 2.6, damage: 45, every: 1.6, chew: 34, pts: 40 },
];
// [walkers, runners, brutes, seconds between arrivals]
export const PLAN = [[8, 0, 0, 1.6], [10, 4, 0, 1.3], [11, 6, 1, 1.1], [12, 11, 2, 0.9], [15, 12, 3, 0.75], [18, 16, 5, 0.6]];

export const AMMO = 1, RIFLE = 2, BOARD = 3, READY = 4; // one-off choices
export const PRICE = [0, 40, 120, 60];

// Gates on the north, east, south and west sides: the point in the fence and the way out.
export const GATES = [{ x: 0, z: -HALF, ox: 0, oz: -1 }, { x: HALF, z: 0, ox: 1, oz: 0 }, { x: 0, z: HALF, ox: 0, oz: 1 }, { x: -HALF, z: 0, ox: -1, oz: 0 }];
// Lumber stacks: round for collision, drawn as piles of planks low enough to see and shoot over.
export const STACKS = [{ x: -6.5, z: -6, r: 1.3 }, { x: 7, z: -5.5, r: 1.1 }, { x: 6, z: 6.5, r: 1.3 }, { x: -7, z: 6, r: 1.1 }];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;

const FIELDS = ['x', 'y', 'z', 'yaw', 'pitch', 'kind', 'hp', 'gun', 'rifle', 'ammo', 'res', 'cool', 'reload', 'shots', 'held',
  'down', 'rev', 'safe', 'pts', 'kills', 'want', 'ready'];
const blank = () => Object.fromEntries(FIELDS.map((f) => [f, 0]));

/** Bodies 0 and 1 are the defenders, the rest the zombie pool (kind 0 = free slot). */
export function create(random) {
  const bodies = Array.from({ length: PLAYERS + POOL }, (_, i) => Object.assign(blank(), { x: PARK + i * 5, z: PARK }));
  const side = random() < 0.5 ? -1.4 : 1.4;
  [side, -side].forEach((x, i) => Object.assign(bodies[i], { x, z: 1.5, hp: 100, ammo: GUNS[0].mag }));
  return {
    bodies,
    boards: GATES.map(() => BOARDS),
    wave: 0, // 0 until the first wave starts
    rest: 2, // seconds left of the break; 0 while a wave is on
    queue: [], // host only: kinds still to come
    spawn: 0,
    left: 0,
    brain: Array.from({ length: POOL }, () => ({ gate: 0, stage: 0, side: 1, hit: 0 })),
    done: [0, 0], // shots already resolved
    hist: new Float32Array(HISTORY * POOL * 2),
    events: [],
    over: null,
    random,
  };
}

/** Keeps a circle inside the yard and out of the lumber stacks. */
function collide(p, r) {
  p.x = clamp(p.x, -HALF + r, HALF - r);
  p.z = clamp(p.z, -HALF + r, HALF - r);
  for (const s of STACKS) {
    const dx = p.x - s.x;
    const dz = p.z - s.z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (d >= s.r + r) continue;
    p.x = s.x + (dx / d) * (s.r + r);
    p.z = s.z + (dz / d) * (s.r + r);
  }
}

/** One tick of one defender: looking, walking, the gun. Deterministic: the guest replays it. */
export function control(state, i, cmd) {
  const p = state.bodies[i];
  const pressed = cmd.b & ~p.held;
  p.held = cmd.b;
  p.yaw = cmd.yaw;
  p.pitch = clamp(cmd.pitch, -0.9, 0.9);
  p.cool = Math.max(0, p.cool - DT);
  p.safe = Math.max(0, p.safe - DT);
  if (cmd.a) p.want = cmd.a; // needs the world: step() does it
  if (p.down) return;

  const m = Math.max(1, Math.hypot(cmd.x, cmd.y));
  const step = (SPEED * DT) / m;
  p.x += (Math.cos(p.yaw) * cmd.x - Math.sin(p.yaw) * cmd.y) * step;
  p.z += (-Math.sin(p.yaw) * cmd.x - Math.cos(p.yaw) * cmd.y) * step;
  collide(p, RADIUS);

  if (p.gun && p.ammo <= 0 && p.res <= 0) Object.assign(p, { gun: 0, ammo: GUNS[0].mag, reload: 0 });
  const gun = GUNS[p.gun];
  if (p.reload > 0) {
    p.reload -= DT;
    if (p.reload > 0) return;
    p.reload = 0;
    const need = gun.mag - p.ammo;
    const take = p.gun ? Math.min(need, p.res) : need;
    p.ammo += take;
    if (p.gun) p.res -= take;
  }
  if (p.ammo <= 0 || (pressed & RELOAD && p.ammo < gun.mag && (!p.gun || p.res > 0))) {
    p.reload = gun.reload;
  } else if (cmd.b & FIRE && p.cool <= 0) {
    p.cool = gun.every;
    p.ammo--;
    p.shots++;
  }
}

/**
 * The zombie a shot from player i would hit, with generous aim assist for thumbs: the nearest one
 * within its own width plus a cone. `late` lists how many ticks ago it may also have been seen.
 * Returns { n, d } or null.
 */
export function pick(state, i, late = [0]) {
  const p = state.bodies[i];
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const climb = Math.tan(p.pitch);
  let best = null;
  for (let n = 0; n < POOL; n++) {
    const q = state.bodies[PLAYERS + n];
    if (!q.kind) continue;
    const kind = KINDS[q.kind];
    for (const ago of late) {
      let { x, z } = q;
      if (ago) {
        const at = ((state.tick - ago + HISTORY * 100) % HISTORY) * POOL * 2 + n * 2;
        x = state.hist[at];
        z = state.hist[at + 1];
        if (x > 100) continue; // not there yet
      }
      const dx = x - p.x;
      const dz = z - p.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > 30) continue;
      const off = Math.abs(dx * fz - dz * fx);
      if (off > kind.r + 0.2 + ahead * 0.045) continue;
      const y = EYE + climb * ahead;
      if (y < -0.7 || y > kind.h + 0.8) continue;
      // Nearest first, but a target on the crosshair beats one at the edge of the cone.
      const score = ahead + off * 4;
      if (!best || score < best.score) best = { n, d: ahead, score };
    }
  }
  return best;
}

function free(state, n) {
  Object.assign(state.bodies[PLAYERS + n], { kind: 0, hp: 0, x: PARK + n * 5, z: PARK, cool: 0 });
}

function shoot(state, i) {
  const p = state.bodies[i];
  const gun = GUNS[p.gun];
  const hit = pick(state, i, i ? LATE : [0]);
  let x, y, z;
  if (hit) {
    const q = state.bodies[PLAYERS + hit.n];
    const kind = KINDS[q.kind];
    [x, y, z] = [q.x, clamp(EYE + Math.tan(p.pitch) * hit.d, 0.4, kind.h * 0.8), q.z];
    q.hp -= gun.damage;
    if (q.kind !== BRUTE) { // small ones are knocked back
      const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      q.x += ((q.x - p.x) / d) * 0.12;
      q.z += ((q.z - p.z) / d) * 0.12;
    }
    if (q.hp <= 0) {
      // Both are paid for every kill, so nobody has to steal one.
      for (let k = 0; k < PLAYERS; k++) state.bodies[k].pts += kind.pts;
      p.kills++;
      state.left--;
      state.events.push({ k: 'die', w: q.kind, x: r2(q.x), z: r2(q.z), by: i });
      free(state, hit.n);
    }
  } else {
    const d = 24;
    [x, y, z] = [p.x - Math.sin(p.yaw) * d, clamp(EYE + Math.tan(p.pitch) * d, 0, 6), p.z - Math.cos(p.yaw) * d];
  }
  state.events.push({ k: 'shot', by: i, x: r2(x), y: r2(y), z: r2(z), hit: hit ? 1 : 0 });
}

function buy(state, i, item) {
  const p = state.bodies[i];
  if (!state.rest) return;
  if (item === READY) { p.ready = 1; return; }
  const useless = item === AMMO ? !p.rifle || p.res >= RESERVE : item === RIFLE ? p.rifle : state.boards.every((b) => b >= BOARDS);
  if (!PRICE[item] || useless || p.pts < PRICE[item]) return;
  p.pts -= PRICE[item];
  if (item === BOARD) state.boards.fill(BOARDS);
  else Object.assign(p, { rifle: 1, gun: 1, ammo: GUNS[1].mag, res: RESERVE, reload: 0 });
  state.events.push({ k: 'buy', by: i, item });
}

function startWave(state) {
  state.wave++;
  state.rest = 0;
  const [w, r, b] = PLAN[state.wave - 1];
  const queue = [...Array(w).fill(WALKER), ...Array(r).fill(RUNNER), ...Array(b).fill(BRUTE)];
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(state.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  state.queue = queue;
  state.left = queue.length;
  state.spawn = 0.5;
  state.events.push({ k: 'wave', n: state.wave });
}

function arrive(state) {
  state.spawn -= DT;
  if (state.spawn > 0 || !state.queue.length) return;
  const n = state.bodies.findIndex((q, i) => i >= PLAYERS && !q.kind) - PLAYERS;
  if (n < 0) return;
  state.spawn = PLAN[state.wave - 1][3];
  const kind = state.queue.pop();
  const gate = Math.floor(state.random() * 4);
  const g = GATES[gate];
  const out = 7 + state.random() * 3;
  const along = (state.random() - 0.5) * 5;
  Object.assign(state.bodies[PLAYERS + n], {
    kind, hp: KINDS[kind].hp, x: g.x + g.ox * out + g.oz * along, z: g.z + g.oz * out + g.ox * along, yaw: Math.atan2(g.ox, g.oz), cool: 0,
  });
  Object.assign(state.brain[n], { gate, stage: 0, side: state.random() < 0.5 ? -1 : 1, hit: 0 });
  // Forget where the last zombie of this slot walked, so a late shot cannot reach the new one there.
  for (let t = 0; t < HISTORY; t++) state.hist[(t * POOL + n) * 2] = PARK;
}

function walk(q, x, z, step) {
  const d = Math.hypot(x - q.x, z - q.z);
  if (d < 0.01) return d;
  q.yaw = Math.atan2(q.x - x, q.z - z);
  const s = Math.min(step, d);
  q.x += ((x - q.x) / d) * s;
  q.z += ((z - q.z) / d) * s;
  return d - s;
}

function stepZombie(state, n) {
  const q = state.bodies[PLAYERS + n];
  const brain = state.brain[n];
  const kind = KINDS[q.kind];
  const g = GATES[brain.gate];
  const step = kind.speed * DT;
  q.cool = Math.max(0, q.cool - DT);
  if (brain.stage === 0) { // to the gate, then through its boards
    const lane = (n % 3 - 1) * 0.7;
    walk(q, g.x + g.ox * 0.7 + g.oz * lane, g.z + g.oz * 0.7 + g.ox * lane, step);
    // Near enough is enough: a crowd never lets everyone reach the same spot.
    if ((q.x - g.x) * g.ox + (q.z - g.z) * g.oz > 1.2 || Math.abs((q.x - g.x) * g.oz - (q.z - g.z) * g.ox) > GATE) return;
    if (state.boards[brain.gate] > 0) {
      q.yaw = Math.atan2(g.ox, g.oz);
      if (q.cool <= 0) {
        q.cool = kind.every;
        state.boards[brain.gate] = Math.max(0, state.boards[brain.gate] - kind.chew);
        state.events.push({ k: 'chew', g: brain.gate, gone: state.boards[brain.gate] ? 0 : 1 });
      }
    } else brain.stage = 1;
    return;
  }
  if (brain.stage === 1) {
    walk(q, g.x - g.ox * 1.2, g.z - g.oz * 1.2, step);
    if ((q.x - g.x) * g.ox + (q.z - g.z) * g.oz < -0.8) brain.stage = 2;
    return;
  }
  let target = -1;
  let near = Infinity;
  for (let i = 0; i < PLAYERS; i++) {
    const p = state.bodies[i];
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (!p.down && d < near) [target, near] = [i, d];
  }
  if (target < 0) return;
  const p = state.bodies[target];
  const reach = kind.r + RADIUS + 0.45;
  q.yaw = Math.atan2(q.x - p.x, q.z - p.z);
  if (brain.hit > 0) { // the swing: it lands only if you are still there
    brain.hit -= DT;
    if (brain.hit <= 0 && near <= reach + 0.35 && p.safe <= 0) {
      p.hp = Math.max(0, p.hp - kind.damage);
      state.events.push({ k: 'hurt', to: target, x: r2(q.x), z: r2(q.z) });
      if (p.hp <= 0) {
        Object.assign(p, { down: 1, rev: 0, reload: 0 });
        state.events.push({ k: 'down', who: target });
      }
    }
    return;
  }
  if (near <= reach) {
    if (q.cool <= 0) {
      q.cool = kind.every;
      brain.hit = 0.45;
    }
    return;
  }
  const fromX = q.x;
  const fromZ = q.z;
  walk(q, p.x, p.z, step);
  collide(q, kind.r);
  // Head on into a stack: go round it.
  if (Math.hypot(q.x - fromX, q.z - fromZ) < step * 0.6) {
    q.x += ((p.z - fromZ) / near) * step * brain.side;
    q.z -= ((p.x - fromX) / near) * step * brain.side;
    collide(q, kind.r);
  }
}

/** Zombies keep their distance from each other and from the defenders. */
function crowd(state) {
  for (let n = 0; n < POOL; n++) {
    const a = state.bodies[PLAYERS + n];
    if (!a.kind) continue;
    for (let m = 0; m < PLAYERS + POOL; m++) {
      if (m >= PLAYERS && m - PLAYERS <= n) continue;
      const b = state.bodies[m];
      if (m >= PLAYERS ? !b.kind : b.down) continue;
      const room = KINDS[a.kind].r + (m >= PLAYERS ? KINDS[b.kind].r : RADIUS);
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const d = Math.hypot(dx, dz);
      if (d >= room || d < 0.001) continue;
      const push = ((room - d) / d) * (m >= PLAYERS ? 0.25 : 0.5);
      a.x += dx * push;
      a.z += dz * push;
      if (m >= PLAYERS) {
        b.x -= dx * push;
        b.z -= dz * push;
      }
    }
  }
}

function revive(state) {
  for (let i = 0; i < PLAYERS; i++) {
    const p = state.bodies[i];
    if (!p.down) continue;
    const mate = state.bodies[1 - i];
    const close = !mate.down && Math.hypot(p.x - mate.x, p.z - mate.z) < REACH;
    p.rev = clamp(p.rev + (close ? DT / REVIVE : -DT / 4), 0, 1);
    if (p.rev >= 1) {
      Object.assign(p, { down: 0, rev: 0, hp: 60, safe: 2.5 });
      state.events.push({ k: 'up', who: i });
    }
  }
}

/** Everything that involves the world, once per tick after control(). */
export function step(state) {
  const players = state.bodies.slice(0, PLAYERS);
  for (let i = 0; i < PLAYERS; i++) {
    const p = players[i];
    if (p.want) buy(state, i, p.want);
    p.want = 0;
    for (let k = Math.min(2, p.shots - state.done[i]); k > 0; k--) shoot(state, i);
    state.done[i] = p.shots;
  }
  if (state.rest) {
    state.rest = Math.max(0, state.rest - DT);
    if (players.every((p) => p.ready)) state.rest = 0;
    if (!state.rest) startWave(state);
  } else {
    arrive(state);
    for (let n = 0; n < POOL; n++) if (state.bodies[PLAYERS + n].kind) stepZombie(state, n);
    crowd(state);
  }
  revive(state);
  const at = ((state.tick + HISTORY * 100) % HISTORY) * POOL * 2;
  for (let n = 0; n < POOL; n++) {
    const q = state.bodies[PLAYERS + n];
    state.hist[at + n * 2] = q.x;
    state.hist[at + n * 2 + 1] = q.z;
  }

  const kills = players[0].kills + players[1].kills;
  if (players.every((p) => p.down)) {
    state.over = { winner: 0, detail: `Overrun in wave ${state.wave} of ${WAVES}. Zombies stopped: ${kills}.` };
  } else if (!state.rest && !state.left) {
    if (state.wave >= WAVES) {
      state.over = { winner: 1, detail: `Sunrise! ${kills} zombies: Blue 1 got ${players[0].kills}, Red 2 got ${players[1].kills}.` };
      return;
    }
    state.rest = BREAK;
    for (let i = 0; i < PLAYERS; i++) {
      const p = players[i];
      if (p.down) state.events.push({ k: 'up', who: i });
      Object.assign(p, { down: 0, rev: 0, hp: 100, ready: 0, pts: p.pts + 20 });
    }
    state.events.push({ k: 'clear', n: state.wave });
  }
}

// ---------- what the guest receives besides the bodies ----------
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export const save = (state) => ({ w: state.wave, r: r2(state.rest), l: state.left, b: [...state.boards] });

export function load(state, g) {
  if (!int(g?.w, 0, WAVES) || !num(g.r, 0, BREAK) || !int(g.l, 0, 99) || !Array.isArray(g.b) || g.b.length !== GATES.length
    || !g.b.every((b) => int(b, 0, BOARDS))) return false;
  state.wave = g.w;
  state.rest = g.r;
  state.left = g.l;
  state.boards = [...g.b];
  return true;
}

export function event(e) {
  const side = (v) => v === 0 || v === 1;
  const at = (v) => num(v, -60, 60);
  switch (e.k) {
    case 'shot': return side(e.by) && at(e.x) && at(e.z) && num(e.y, 0, 6) && side(e.hit);
    case 'die': return side(e.by) && int(e.w, WALKER, BRUTE) && at(e.x) && at(e.z);
    case 'hurt': return side(e.to) && at(e.x) && at(e.z);
    case 'down':
    case 'up': return side(e.who);
    case 'chew': return int(e.g, 0, 3) && side(e.gone);
    case 'buy': return side(e.by) && int(e.item, AMMO, BOARD);
    case 'wave':
    case 'clear': return int(e.n, 1, WAVES);
    default: return false;
  }
}

export const RULES = {
  countdown: 180, create, fields: FIELDS, control, step, save, load, event, snap: 2,
  bot: (random) => createBot(1, random),
};

export { RESERVE, REACH };
