// Hedge Hunt: an explorer with a lantern against the beast of the maze, in two halves with the roles
// swapped. No DOM, so tests run it in Node. Yaw 0 looks towards -z.
//
// Secrets: the guest never receives the host's position unless its own role can see it (mask), and
// save() gives each role only what it may know. The host's screen follows the same `vis` flags.
import { DT, wrapAngle } from '../duo3d-sync.js';
import { createBot } from './bot.js';

export const VERSION = 1; // bump whenever rules or messages change
export const N = 9; // cells a side
export const CELL = 3;
export const WALL = 0.5; // thickness
export const HALF = (N * CELL) / 2;
export const RADIUS = 0.45;

export const WALK = 2.9;
export const SPRINT = 4.5;
export const BEAST = 3.9; // top speed, in a straight line
export const BEAST_TURNING = 3.2;
export const TURN = 3.6; // radians a second
export const STAMINA = 130; // ticks of sprint
export const TIRED = 60; // stamina needed again after running out
export const FLARES = 2;
export const FLARE_RANGE = 6;
export const STUN = 105;
export const WAKE = 180; // the beast sleeps this long at the start of a half
export const ROOTS_TICKS = 6 * 60;
export const ROOTS_COOL = 12 * 60;
export const SIGHT = [12, 14]; // how far the explorer and the beast see
export const GATHER = 54; // ticks beside a relic to draw it into the lantern
export const CATCH = 1.3;
export const PRINTS = 20;
export const PRINT_DELAY = 90; // a footprint shows this long after it was made
export const PRINT_LIFE = 600;
export const PLAY_TICKS = 100 * 60;
export const CARD_TICKS = 5 * 60;
export const REVEAL_TICKS = 4 * 60;

export const RUN = 1, FLARE = 2, ROOTS = 4; // button bits, in the order of the controls
export const SETUP = 0, CARD = 1, PLAY = 2, REVEAL = 3; // phases
export const EXPLORER = 1, MONSTER = 2; // body.role
export const PING_STEP = 1, PING_RELIC = 2, PING_FLARE = 3;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FIELDS = ['x', 'y', 'z', 'yaw', 'role', 'on', 'held', 'vis', 'v', 'turn', 'stam', 'tired', 'run', 'flares', 'stun', 'wall', 'fire', 'cool'];
const BLANK = Object.freeze(Object.fromEntries(FIELDS.map((f) => [f, 0])));
const body = () => ({ ...BLANK });

// ---------- the maze ----------
// Edges: vertical ones (between x neighbours) first, then horizontal ones.
const VERTICAL = (N + 1) * N;
export const EDGES = VERTICAL * 2;
const vertical = (i, j) => i + j * (N + 1);
const horizontal = (i, j) => VERTICAL + i + j * N;
export const centre = (c) => ({ x: ((c % N) + 0.5) * CELL - HALF, z: (Math.floor(c / N) + 0.5) * CELL - HALF });
export const cellAt = (x, z) => clamp(Math.floor((x + HALF) / CELL), 0, N - 1) + N * clamp(Math.floor((z + HALF) / CELL), 0, N - 1);
/** The four neighbours of a cell: [cell or -1, edge], in the order north, east, south, west. */
export function sides(c) {
  const i = c % N;
  const j = Math.floor(c / N);
  return [
    [j > 0 ? c - N : -1, horizontal(i, j)],
    [i < N - 1 ? c + 1 : -1, vertical(i + 1, j)],
    [j < N - 1 ? c + N : -1, horizontal(i, j + 1)],
    [i > 0 ? c - 1 : -1, vertical(i, j)],
  ];
}
export const HEADING = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // yaw towards each side
/** Ends and middle of an edge. */
export function edgeAt(e) {
  if (e < VERTICAL) {
    const x = (e % (N + 1)) * CELL - HALF;
    const z = (Math.floor(e / (N + 1)) + 0.5) * CELL - HALF;
    return { x, z, across: false };
  }
  const k = e - VERTICAL;
  return { x: ((k % N) + 0.5) * CELL - HALF, z: Math.floor(k / N) * CELL - HALF, across: true };
}
function boxOf(e) {
  const { x, z, across } = edgeAt(e);
  const long = (CELL + WALL) / 2;
  const thin = WALL / 2;
  return across ? [x - long, x + long, z - thin, z + thin] : [x - thin, x + thin, z - long, z + long];
}

export const START = 4 + N * (N - 1); // the explorer: bottom middle
export const EXIT = 4; // top middle
export const DEN = 4 + N * 3; // the beast

/** Loops everywhere: carve a tree, open every dead end, then knock down a few more walls. */
export function carve(random) {
  const walls = new Uint8Array(EDGES).fill(1);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const next = sides(stack.at(-1)).filter(([c]) => c >= 0 && !seen.has(c));
    if (!next.length) { stack.pop(); continue; }
    const [c, e] = pick(next);
    walls[e] = 0;
    seen.add(c);
    stack.push(c);
  }
  for (let c = 0; c < N * N; c++) {
    if (sides(c).filter(([, e]) => !walls[e]).length > 1) continue;
    walls[pick(sides(c).filter(([n, e]) => n >= 0 && walls[e]))[1]] = 0;
  }
  for (let left = 8, tries = 0; left && tries < 500; tries++) {
    const [n, e] = sides(Math.floor(random() * N * N))[Math.floor(random() * 4)];
    if (n < 0 || !walls[e]) continue;
    walls[e] = 0;
    left--;
  }
  return walls;
}

/** Steps through the maze between any two cells. */
function distances(walls) {
  const all = new Uint8Array(N * N * N * N).fill(255);
  for (let from = 0; from < N * N; from++) {
    all[from * N * N + from] = 0;
    const queue = [from];
    for (const c of queue) {
      for (const [n, e] of sides(c)) {
        if (n < 0 || walls[e] || all[from * N * N + n] !== 255) continue;
        all[from * N * N + n] = all[from * N * N + c] + 1;
        queue.push(n);
      }
    }
  }
  return all;
}
export const steps = (maze, a, b) => maze.dist[a * N * N + b];

export function buildMaze(random) {
  const walls = carve(random);
  // One relic in each quarter, towards its corner.
  const spread = () => Math.floor(random() * 3);
  const relics = [[0, 0], [6, 0], [0, 5], [6, 5]].map(([i, j]) => i + spread() + N * (j + spread()))
    .map((c) => (c === EXIT ? c + 1 : c));
  // The walls close enough to each cell to matter to someone standing in it.
  const near = Array.from({ length: N * N }, (_, c) => {
    const i = c % N;
    const j = Math.floor(c / N);
    const found = new Set();
    for (let x = Math.max(0, i - 1); x <= Math.min(N - 1, i + 1); x++) {
      for (let z = Math.max(0, j - 1); z <= Math.min(N - 1, j + 1); z++) {
        for (const [, e] of sides(x + N * z)) if (walls[e]) found.add(e);
      }
    }
    return [...found].map(boxOf);
  });
  return { walls, relics, near, dist: distances(walls) };
}

/** False if a wall stands between the two points. */
export function los(maze, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const line = (v) => Math.floor((v + HALF) / CELL);
  for (let i = line(Math.min(ax, bx)) + 1; i <= line(Math.max(ax, bx)); i++) {
    const t = (i * CELL - HALF - ax) / dx;
    if (maze.walls[vertical(i, clamp(line(az + dz * t), 0, N - 1))]) return false;
  }
  for (let j = line(Math.min(az, bz)) + 1; j <= line(Math.max(az, bz)); j++) {
    const t = (j * CELL - HALF - az) / dz;
    if (maze.walls[horizontal(clamp(line(ax + dx * t), 0, N - 1), j)]) return false;
  }
  return true;
}

/** Can a viewer at a see any of the body standing at b: its middle or either edge. */
export function sees(maze, a, b, range) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (los(maze, a.x, a.z, b.x, b.z)) return true;
  if (!d) return false;
  const px = (-dz / d) * 0.3;
  const pz = (dx / d) * 0.3;
  return los(maze, a.x, a.z, b.x + px, b.z + pz) || los(maze, a.x, a.z, b.x - px, b.z - pz);
}

function push(p, box) {
  const [x0, x1, z0, z1] = box;
  const dx = p.x - clamp(p.x, x0, x1);
  const dz = p.z - clamp(p.z, z0, z1);
  const d = Math.hypot(dx, dz);
  if (d >= RADIUS) return;
  if (d > 1e-9) {
    p.x += (dx / d) * (RADIUS - d);
    p.z += (dz / d) * (RADIUS - d);
    return;
  }
  // Inside: out through the nearest face.
  const out = [p.x - x0 + RADIUS, x1 - p.x + RADIUS, p.z - z0 + RADIUS, z1 - p.z + RADIUS];
  const k = out.indexOf(Math.min(...out));
  if (k < 2) p.x += k ? out[1] : -out[0];
  else p.z += k === 3 ? out[3] : -out[2];
}

function slide(maze, p, root) {
  for (let n = 0; n < 2; n++) {
    for (const box of maze.near[cellAt(p.x, p.z)]) push(p, box);
    if (root) push(p, boxOf(root - 1));
  }
  const edge = HALF - WALL / 2 - RADIUS;
  p.x = clamp(p.x, -edge, edge);
  p.z = clamp(p.z, -edge, edge);
}

// ---------- one body ----------
export function create(random, round = 1) {
  const first = (round - 1) % 2; // who explores first alternates between matches
  const state = {
    maze: buildMaze(random),
    bodies: [body(), body()],
    first, half: 0, phase: SETUP, timer: 0, used: 0,
    got: 0, last: 0, // relics taken and when the last one was
    gather: 0,
    root: 0, rootT: 0, known: false, // the roots the beast grew, as edge + 1
    ping: null, prints: [], trail: 0, mark: null, // host only
    beat: 0,
    scores: [null, null], // per player: { got, out, ticks }
    events: [],
    over: null,
    random,
  };
  state.bodies[first].role = EXPLORER;
  state.bodies[1 - first].role = MONSTER;
  place(state);
  return state;
}

function place(state) {
  for (const k of state.bodies) {
    const c = k.role === EXPLORER ? START : DEN;
    const open = sides(c).map(([n, e], i) => (n >= 0 && !state.maze.walls[e] ? i : -1)).filter((i) => i >= 0);
    const want = k.role === EXPLORER ? 0 : 2;
    Object.assign(k, BLANK, centre(c), { role: k.role, yaw: HEADING[open.includes(want) ? want : open[0]] });
    if (k.role === EXPLORER) Object.assign(k, { stam: STAMINA, flares: FLARES });
  }
}

/** One command for a player's own body. Deterministic: the guest replays it to predict. */
export function control(state, i, cmd) {
  const k = state.bodies[i];
  const pressed = cmd.b & ~k.held;
  k.held = cmd.b;
  if (!k.on) return;
  if (k.role === EXPLORER) {
    k.yaw = cmd.yaw;
    const m = Math.hypot(cmd.x, cmd.y);
    const moving = m > 0.2;
    k.run = cmd.b & RUN && moving && !k.tired && k.stam > 0 ? 1 : 0;
    if (k.run) {
      k.stam--;
      if (k.stam <= 0) k.tired = 1;
    } else {
      k.stam = Math.min(STAMINA, k.stam + 0.4);
      if (k.stam >= TIRED) k.tired = 0;
    }
    if (pressed & FLARE && k.flares > 0) k.fire = 1;
    if (!moving) return;
    const s = ((k.run ? SPRINT : WALK) * DT) / Math.max(1, m) * (cmd.y < -0.5 ? 0.7 : 1);
    const sin = Math.sin(k.yaw);
    const cos = Math.cos(k.yaw);
    k.x += (cos * cmd.x - sin * cmd.y) * s;
    k.z += (-sin * cmd.x - cos * cmd.y) * s;
    slide(state.maze, k, k.wall);
    return;
  }
  if (pressed & ROOTS && k.cool <= 0 && !k.stun) k.fire = 1;
  if (k.stun > 0) {
    k.stun--;
    k.v = 0;
    return;
  }
  // Wide turns: the body swings round at a fixed rate and loses speed while it does.
  k.turn = wrapAngle(k.turn - cmd.x * TURN * DT);
  const off = wrapAngle(cmd.yaw + k.turn - k.yaw);
  k.yaw = wrapAngle(k.yaw + clamp(off, -TURN * DT, TURN * DT));
  const sharp = Math.abs(off) > 0.6 || Math.abs(cmd.x) > 0.5;
  const top = cmd.y > 0.25 ? (sharp ? BEAST_TURNING : BEAST) : cmd.y < -0.25 ? -1.6 : 0;
  k.v += clamp(top - k.v, -9 * DT, 3.5 * DT);
  if (Math.abs(k.v) < 0.01) return;
  const [x, z] = [k.x, k.z];
  k.x -= Math.sin(k.yaw) * k.v * DT;
  k.z -= Math.cos(k.yaw) * k.v * DT;
  slide(state.maze, k, 0);
  // Running into a wall costs the run-up.
  const made = Math.hypot(k.x - x, k.z - z) / DT;
  if (made < Math.abs(k.v) - 0.8) k.v = Math.sign(k.v) * (made + 0.8);
}

// ---------- the world ----------
export const explorer = (state) => (state.half ? 1 - state.first : state.first);
export const count = (bits) => (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1) + ((bits >> 3) & 1);
export const points = (s) => s.got + (s.out ? 1 : 0);

function startHalf(state) {
  const e = explorer(state);
  state.bodies[e].role = EXPLORER;
  state.bodies[1 - e].role = MONSTER;
  place(state);
  Object.assign(state, {
    phase: CARD, timer: CARD_TICKS, used: 0, got: 0, last: 0, gather: 0, root: 0, rootT: 0, known: false, ping: null, prints: [], trail: 0, mark: null, beat: 0,
  });
  state.events.push({ k: 'card' });
}

function endHalf(state, how) {
  const e = explorer(state);
  const out = how === 'out' ? 1 : 0;
  state.scores[e] = { got: count(state.got), out, ticks: out ? state.used : state.last };
  for (const b of state.bodies) Object.assign(b, { on: 0, v: 0, run: 0, vis: 0 });
  Object.assign(state, { phase: REVEAL, timer: REVEAL_TICKS, ping: null, prints: [] });
  state.events.push({ k: 'end', how });
}

/** Most points (relics, one more for escaping); then whoever got there sooner. */
export function judge([a, b]) {
  const d = points(a) - points(b);
  if (d) return d > 0 ? 0 : 1;
  if (points(a) && Math.abs(a.ticks - b.ticks) >= 60) return a.ticks < b.ticks ? 0 : 1;
  return -1;
}
export const tell = (s) => `${s.got}/4 relics, ${s.out ? `escaped in ${Math.round(s.ticks * DT)} s` : 'did not escape'}`;

function ping(state, x, z, kind) {
  state.ping = { n: (state.ping?.n || 0) % 1000 + 1, x, z, kind, age: 0 };
}

/** Everything that involves both players, once per tick after control(). */
export function step(state) {
  if (state.phase === SETUP) return startHalf(state);
  if (state.phase !== PLAY) {
    if (--state.timer > 0) return undefined;
    if (state.phase === CARD) {
      state.phase = PLAY;
      state.timer = PLAY_TICKS;
      for (const b of state.bodies) Object.assign(b, { on: 1, fire: 0, stun: b.role === MONSTER ? WAKE : 0 });
      state.events.push({ k: 'go' });
      look(state);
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

  const e = explorer(state);
  const me = state.bodies[e];
  const beast = state.bodies[1 - e];
  const { maze } = state;
  state.used++;
  state.timer--;

  if (me.fire) {
    me.fire = 0;
    if (me.flares > 0) {
      me.flares--;
      const hit = sees(maze, me, beast, FLARE_RANGE) ? 1 : 0;
      if (hit) {
        beast.stun = STUN;
        beast.v = 0;
        state.events.push({ k: 'dazzled', for: 1 - e });
      } else ping(state, me.x, me.z, PING_FLARE);
      state.events.push({ k: 'flare', for: e, hit });
    }
  }

  if (beast.cool > 0) beast.cool--;
  if (beast.fire) {
    beast.fire = 0;
    // The passage ahead of the beast, if there is one.
    const side = HEADING.map((h, i) => [Math.cos(beast.yaw - h), i]).sort((a, b) => b[0] - a[0])[0][1];
    const [n, edge] = sides(cellAt(beast.x, beast.z))[side];
    if (beast.cool <= 0 && n >= 0 && !maze.walls[edge]) {
      beast.cool = ROOTS_COOL;
      Object.assign(state, { root: edge + 1, rootT: ROOTS_TICKS, known: false });
      me.wall = 0;
      state.events.push({ k: 'roots', for: 1 - e });
    }
  }
  if (state.root) {
    if (--state.rootT <= 0) {
      Object.assign(state, { root: 0, known: false });
      me.wall = 0;
    } else if (!state.known) {
      // The explorer learns of them only when close enough to hear or see them.
      const at = edgeAt(state.root - 1);
      const d = Math.hypot(at.x - me.x, at.z - me.z);
      const nudge = at.across ? [0, Math.sign(me.z - at.z) * 0.3] : [Math.sign(me.x - at.x) * 0.3, 0];
      if (d < 4 || (d < SIGHT[0] && los(maze, me.x, me.z, at.x + nudge[0], at.z + nudge[1]))) {
        state.known = true;
        me.wall = state.root;
        state.events.push({ k: 'rustle', for: e });
      }
    }
  }

  const here = cellAt(me.x, me.z);
  const at = maze.relics.findIndex((c, i) => !(state.got & (1 << i)) && Math.hypot(centre(c).x - me.x, centre(c).z - me.z) < 1);
  if (at < 0) state.gather = 0;
  else {
    const p = centre(maze.relics[at]);
    // The beast hears it as soon as the light starts to move.
    if (!state.gather++) ping(state, p.x, p.z, PING_RELIC);
    if (state.gather >= GATHER) {
      state.gather = 0;
      state.got |= 1 << at;
      state.last = state.used;
      state.events.push({ k: 'relic', n: count(state.got) });
    }
  }

  // Sprinting is heard once a second, only as the square it came from.
  if (me.run) {
    if (state.trail++ % 60 === 0) {
      const p = centre(here);
      ping(state, p.x, p.z, PING_STEP);
    }
  } else if (state.trail % 60) state.trail++; // the noise does not restart faster by tapping
  if (state.ping) state.ping.age++;

  if (!state.mark) state.mark = { x: me.x, z: me.z };
  if (Math.hypot(me.x - state.mark.x, me.z - state.mark.z) > 1.1) {
    state.prints.push({ x: me.x, z: me.z, yaw: Math.atan2(state.mark.x - me.x, state.mark.z - me.z), born: state.used });
    if (state.prints.length > PRINTS) state.prints.shift();
    state.mark = { x: me.x, z: me.z };
  }

  look(state);

  const way = steps(maze, here, cellAt(beast.x, beast.z));
  state.beat = way <= 1 ? 3 : way <= 3 ? 2 : way <= 6 ? 1 : 0;

  const door = centre(EXIT);
  if (!beast.stun && Math.hypot(me.x - beast.x, me.z - beast.z) < CATCH && los(maze, me.x, me.z, beast.x, beast.z)) endHalf(state, 'caught');
  else if (state.got === 15 && Math.hypot(me.x - door.x, me.z - door.z) < 1) endHalf(state, 'out');
  else if (state.timer <= 0) endHalf(state, 'time');
  return undefined;
}

/** body.vis: the other player can see this one. */
function look(state) {
  const e = explorer(state);
  const me = state.bodies[e];
  const beast = state.bodies[1 - e];
  beast.vis = sees(state.maze, me, beast, SIGHT[0]) ? 1 : 0;
  me.vis = sees(state.maze, beast, me, SIGHT[1]) ? 1 : 0;
}

// ---------- what each phone may know ----------
const tenth = (v) => Math.round(v * 10) / 10;

/** The footprints the beast can see now, as [x, z, yaw, age]. */
export function footprints(state) {
  const beast = state.bodies[1 - explorer(state)];
  return state.prints.filter((p) => {
    const age = state.used - p.born;
    return age >= PRINT_DELAY && age < PRINT_LIFE && sees(state.maze, beast, p, SIGHT[1]);
  }).map((p) => [tenth(p.x), tenth(p.z), tenth(p.yaw), state.used - p.born]);
}

export function save(state, i) {
  const g = {
    h: state.half, f: state.first, p: state.phase, t: state.timer, g: state.got, c: state.scores.map((s) => (s ? [s.got, s.out, s.ticks] : 0)),
  };
  if (i === explorer(state)) return Object.assign(g, { b: state.beat, m: state.gather });
  const q = state.ping;
  return Object.assign(g, { q: footprints(state), n: q ? [q.n, q.x, q.z, q.kind, q.age] : 0, w: state.root });
}

const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const list = (v, n, test) => Array.isArray(v) && v.length === n && test(v);
const validScore = (s) => s === 0 || list(s, 3, ([g, o, t]) => int(g, 0, 4) && int(o, 0, 1) && int(t, 0, PLAY_TICKS));
const validPrint = (p) => list(p, 4, ([x, z, yaw, age]) => num(x, -HALF, HALF) && num(z, -HALF, HALF) && num(yaw, -4, 4) && int(age, 0, PRINT_LIFE));
const validPing = (n) => n === 0 || list(n, 5, ([id, x, z, kind, age]) => int(id, 1, 1000) && num(x, -HALF, HALF) && num(z, -HALF, HALF) && int(kind, 1, 3) && int(age, 0, PLAY_TICKS));

export function load(state, g) {
  if (!g || !int(g.h, 0, 1) || !int(g.f, 0, 1) || !int(g.p, SETUP, REVEAL) || !int(g.t, 0, PLAY_TICKS) || !int(g.g, 0, 15)
    || !list(g.c, 2, (c) => c.every(validScore))
    || (g.b !== undefined && !int(g.b, 0, 3))
    || (g.m !== undefined && !int(g.m, 0, GATHER))
    || (g.q !== undefined && !(Array.isArray(g.q) && g.q.length <= PRINTS && g.q.every(validPrint)))
    || (g.n !== undefined && !validPing(g.n))
    || (g.w !== undefined && !int(g.w, 0, EDGES))) return false;
  Object.assign(state, { half: g.h, first: g.f, phase: g.p, timer: g.t, got: g.g, beat: g.b ?? 0, gather: g.m ?? 0, root: g.w ?? 0 });
  state.used = state.phase === PLAY ? PLAY_TICKS - g.t : 0;
  state.scores = g.c.map((s) => (s ? { got: s[0], out: s[1], ticks: s[2] } : null));
  state.prints = (g.q || []).map(([x, z, yaw, age]) => ({ x, z, yaw, born: state.used - age }));
  state.ping = g.n ? { n: g.n[0], x: g.n[1], z: g.n[2], kind: g.n[3], age: g.n[4] } : null;
  return true;
}

export function event(e) {
  return ['card', 'go', 'roots', 'rustle', 'dazzled'].includes(e.k) || (e.k === 'end' && ['caught', 'out', 'time'].includes(e.how))
    || (e.k === 'relic' && int(e.n, 1, 4)) || (e.k === 'flare' && int(e.hit, 0, 1));
}

// Where a body the guest cannot see is said to be: far outside, so that showing up is a jump.
const AWAY = Object.freeze({ ...BLANK, x: -100, z: -100 });

export function mask(state, n) {
  if (n !== 0) return undefined;
  const k = state.bodies[0];
  if (!k.vis) return { ...AWAY, role: k.role };
  return { ...BLANK, x: k.x, z: k.z, yaw: k.yaw, role: k.role, on: k.on, vis: 1, stun: k.role === MONSTER ? k.stun : 0 };
}

export const RULES = {
  countdown: 1, create, fields: FIELDS, control, step, save, load, event, mask, snap: 2,
  bot: (random) => createBot(1, random),
};
