// Practice opponent. It produces the same commands a player does, so it obeys the same rules.
// It hides while reloading, comes out to shoot, leads its shots a little short and fetches pickups.
import { DT } from '../duo3d-sync.js';
import { blockAt, FIRE, forward, HALF, MINE, PICKUPS, RADIUS, SHELL_SPEED, STONE, MAPS } from './sim.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CELL = 2;

/** Whether nothing stands between two points. */
export function sees(state, ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.6);
  for (let i = 1; i < n; i++) if (blockAt(state, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.2) >= 0) return false;
  return true;
}

export function createBot(side, random) {
  // Read here: the rules and this file import each other.
  const N = (HALF * 2) / CELL;
  const at = (c) => c * CELL + CELL / 2 - HALF;
  const cell = (v) => clamp(Math.floor((v + HALF) / CELL), 0, N - 1);
  const free = new Uint8Array(N * N);
  const from = new Int16Array(N * N);
  const open = new Int16Array(N * N);
  let known = -1;
  let goal = -1;
  let item = null; // the pickup it is after
  let think = 0;
  let aim = null;
  let error = 0;
  let ready = 0; // ticks the rival has been in sight
  let pressed = 0;

  /** Breadth first from `start`; returns the cells in order of distance. */
  function flood(state, start) {
    // The free cells only change when something breaks.
    let standing = state.map;
    for (let i = 0; i < state.hard.length; i++) standing = (standing * 31 + (state.hard[i] > 0)) % 1000000007;
    if (standing !== known) {
      known = standing;
      for (let i = 0; i < N * N; i++) free[i] = blockAt(state, at(i % N), at((i / N) | 0), RADIUS * 0.8) < 0 ? 1 : 0;
    }
    from.fill(-1);
    from[start] = start;
    open[0] = start;
    let tail = 1;
    for (let head = 0; head < tail; head++) {
      const c = open[head];
      const x = c % N;
      for (const d of [x > 0 ? c - 1 : -1, x < N - 1 ? c + 1 : -1, c - N, c + N]) {
        if (d < 0 || d >= N * N || from[d] >= 0 || !free[d]) continue;
        from[d] = c;
        open[tail++] = d;
      }
    }
    return tail;
  }

  function choose(state, k, rival, count) {
    const [repair, rapid] = PICKUPS;
    item = k.hp <= 60 && !state.picks[0] ? repair : !state.picks[1] && !k.rapid && Math.hypot(rapid.x - k.x, rapid.z - k.z) < 20 ? rapid : null;
    if (item) return cell(item.z) * N + cell(item.x);
    const hide = rival.dead <= 0 && k.reload > 0.6;
    let best = goal;
    let score = -Infinity;
    for (let n = 0; n < count; n++) {
      const c = open[n];
      const x = at(c % N);
      const z = at((c / N) | 0);
      const far = Math.hypot(x - rival.x, z - rival.z);
      const walk = Math.hypot(x - k.x, z - k.z);
      let s = -walk * 0.3 - Math.abs(far - 12) * 0.6 + (c === goal ? 2 : 0) + random() * 2;
      if (rival.dead <= 0 && sees(state, x, z, rival.x, rival.z) === !hide) s += 14;
      if (s > score) { score = s; best = c; }
    }
    return best;
  }

  return (state) => {
    state.bot = true;
    const k = state.bodies[side];
    const rival = state.bodies[1 - side];
    if (aim === null || k.dead > 0) {
      aim = k.turret;
      goal = -1;
      ready = 0;
      return { x: 0, y: 0, yaw: aim, b: 0 };
    }
    const dist = Math.hypot(rival.x - k.x, rival.z - k.z);
    const visible = rival.dead <= 0 && sees(state, k.x, k.z, rival.x, rival.z);
    ready = visible ? ready + 1 : 0;

    // Where to drive: a path over a coarse grid, rethought a few times a second.
    const here = cell(k.z) * N + cell(k.x);
    const count = flood(state, here);
    if (--think <= 0 || goal < 0) {
      think = 30;
      goal = choose(state, k, rival, count);
    }
    let next = from[goal] >= 0 ? goal : here;
    while (from[next] !== here && next !== here) next = from[next];
    // In the last cell, drive onto the pickup itself.
    const onto = here === goal && item;
    const tx = onto ? item.x : at(next % N);
    const tz = onto ? item.z : at((next / N) | 0);
    const push = here === goal && !onto ? 0 : clamp(Math.hypot(tx - k.x, tz - k.z), 0, 1) * 0.85;

    // Aim where the rival will be, but not quite: it leads short and its hand is not steady.
    if (random() < 0.03) error = (random() - 0.5) * 0.28;
    const lead = (dist / SHELL_SPEED) * 0.7;
    const [rx, rz] = forward(rival.yaw);
    const px = rival.x + rx * rival.v * lead;
    const pz = rival.z + rz * rival.v * lead;
    const want = visible ? Math.atan2(k.x - px, k.z - pz) + error : Math.atan2(k.x - tx, k.z - tz);
    aim = wrap(aim + clamp(wrap(want - aim), -2.4 * DT, 2.4 * DT));

    let b = 0;
    if (visible && ready > 35 && dist < 28 && Math.abs(wrap(want - k.turret)) < 0.08) b |= FIRE;
    // A crate in the way of the gun: now and then, shoot it down.
    else if (!visible && !k.reload && random() < 0.01) {
      const [ax, az] = forward(k.turret);
      const hit = blockAt(state, k.x + ax * 4, k.z + az * 4);
      if (hit >= 0 && MAPS[state.map].blocks[hit].kind !== STONE) b |= FIRE;
    }
    if (!pressed && dist < 9 && k.wait <= 0 && random() < 0.02) b |= MINE;
    pressed = b & MINE;

    const move = Math.atan2(k.x - tx, k.z - tz) - aim;
    return { x: Math.round(-Math.sin(move) * push * 100) / 100, y: Math.round(Math.cos(move) * push * 100) / 100, yaw: Math.round(aim * 1000) / 1000, b };
  };
}
