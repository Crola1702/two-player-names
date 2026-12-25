// Practice bot for either role. It only reads what a player in that role would have: its own body, the
// other one while it can be seen, and what save() hands to that side.
import { wrapAngle } from '../duo3d-sync.js';
import {
  cellAt, centre, EXIT, EXPLORER, FLARE, FLARE_RANGE, los, N, RADIUS, ROOTS, RUN, save, sides, START, steps, PLAY,
} from './sim.js';

/** Cheapest way between two cells; `cost(cell)` makes some worth avoiding. */
function route(maze, from, to, cost, shut) {
  const best = new Float64Array(N * N).fill(Infinity);
  const prev = new Int16Array(N * N).fill(-1);
  const done = new Uint8Array(N * N);
  best[from] = 0;
  for (;;) {
    let c = -1;
    for (let k = 0; k < N * N; k++) if (!done[k] && best[k] < Infinity && (c < 0 || best[k] < best[c])) c = k;
    if (c < 0 || c === to) break;
    done[c] = 1;
    for (const [n, e] of sides(c)) {
      if (n < 0 || maze.walls[e] || e === shut) continue;
      const d = best[c] + 1 + cost(n);
      if (d < best[n]) {
        best[n] = d;
        prev[n] = c;
      }
    }
  }
  const path = [to];
  while (prev[path[0]] >= 0) path.unshift(prev[path[0]]);
  return path[0] === from ? path : [from];
}

/** Wide enough a straight way from a to b for a body. */
function clear(maze, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const px = (-(b.z - a.z) / d) * RADIUS;
  const pz = ((b.x - a.x) / d) * RADIUS;
  return [-1, 1].every((s) => los(maze, a.x + px * s, a.z + pz * s, b.x + px * s, b.z + pz * s));
}

/** The point to head for: the farthest square along the way that can be reached in a straight line. */
function waypoint(maze, me, path, goal) {
  if (path.length < 2) return goal;
  for (let k = Math.min(3, path.length - 1); k > 0; k--) {
    const p = centre(path[k]);
    if (clear(maze, me, p)) return p;
  }
  return centre(path[0]);
}

export function createBot(i, random = Math.random) {
  let role = 0;
  let memory = null; // where the other one was last seen
  let goal = -1;
  let seen = 0; // ticks the other has been in sight
  let careful = 0;
  let taste = [];
  let heard = 0; // the last noise looked into
  let cut = 0; // and the last one headed off
  let t = 0;

  const still = { x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0 };

  return (state) => {
    const me = state.bodies[i];
    if (state.phase !== PLAY || !me.on) {
      role = 0;
      return { ...still, yaw: me.yaw };
    }
    if (role !== me.role) {
      role = me.role;
      memory = null;
      goal = -1;
      // Each half it fancies the relics in a different order.
      taste = [0, 1, 2, 3].map(() => random() * 7);
      seen = careful = heard = cut = 0;
    }
    t++;
    const { maze } = state;
    const g = save(state, i);
    const other = state.bodies[1 - i];
    const rival = other.vis ? { x: other.x, z: other.z, stun: other.stun } : null;
    seen = rival ? seen + 1 : 0;
    const here = cellAt(me.x, me.z);
    if (rival) memory = { x: rival.x, z: rival.z, t };

    let point;
    let b = 0;
    if (role === EXPLORER) {
      const left = maze.relics.map((c, k) => [c, taste[k]]).filter((_, k) => !(g.g & (1 << k)));
      const fear = memory && t - memory.t < 240 ? cellAt(memory.x, memory.z) : -1;
      if (g.b >= 2) careful = 90;
      else careful--;
      const cost = (c) => (fear < 0 ? 0 : [60, 30, 10, 3][steps(maze, c, fear)] || 0);
      let to = EXIT;
      if (left.length) {
        // The nearest relic, judged by the way there.
        let best = Infinity;
        for (const [c, liking] of left) {
          let d = steps(maze, here, c) + liking + (c === goal ? -2 : 0);
          if (fear >= 0 && steps(maze, c, fear) < 3) d += 8;
          if (d < best) { best = d; to = c; }
        }
      }
      goal = to;
      // Running from it: the neighbour that leads away, if the beast is close and in sight.
      const close = rival && Math.hypot(rival.x - me.x, rival.z - me.z);
      let path = route(maze, here, to, cost, me.wall - 1);
      if (rival && close < 7 && !rival.stun) {
        const them = cellAt(rival.x, rival.z);
        if (path.length > 1 && steps(maze, path[1], them) < steps(maze, here, them)) {
          let far = here;
          let score = -1;
          for (let c = 0; c < N * N; c++) {
            const s = steps(maze, c, them) - steps(maze, c, here) * 0.8;
            if (s > score) { score = s; far = c; }
          }
          path = route(maze, here, far, cost, me.wall - 1);
        }
        b |= RUN;
        if (seen > 25 && close < FLARE_RANGE - 0.5 && me.flares > 0 && t % 30 === 0) b |= FLARE;
      } else if (careful > 0 && me.stam > 120) b |= RUN;
      point = waypoint(maze, me, path, centre(path.at(-1)));
    } else {
      let to = -1;
      if (rival) {
        to = cellAt(rival.x, rival.z);
        goal = -1;
      } else if (memory && t - memory.t < 300 && cellAt(memory.x, memory.z) !== here) to = cellAt(memory.x, memory.z);
      else {
        memory = null;
        const fresh = g.n && g.n[4] < 240 && g.n[0] !== heard;
        if (fresh && g.n[0] !== cut) goal = -1;
        const print = g.q.length ? g.q.at(-1) : null;
        if (fresh) {
          to = cellAt(g.n[1], g.n[2]);
          if (to === here) heard = g.n[0];
        } else if (print && print[3] < 300) {
          // Follow the newest print the way it points.
          to = cellAt(print[0] - Math.sin(print[2]) * 3, print[1] - Math.cos(print[2]) * 3);
          if (to === here) to = -1;
        }
        if (to < 0 || to === here) {
          // Nothing to go on: guard what is still to be taken.
          if (goal < 0 || goal === here) {
            const places = maze.relics.filter((_, k) => !(g.g & (1 << k)));
            if (!places.length) places.push(EXIT);
            // Cut off the way from the last noise, or wander to any of them.
            if (g.n && g.n[0] !== cut && places.length > 1) {
              const from = cellAt(g.n[1], g.n[2]);
              places.sort((a, b) => steps(maze, a, from) - steps(maze, b, from));
              if (places[0] === from) places.shift();
              places.length = 1;
              cut = g.n[0];
            }
            goal = places[Math.floor(random() * places.length)];
            if (goal === here) goal = Math.floor(random() * N * N);
          }
          to = goal;
        }
        if (me.cool <= 0 && t % 90 === 0 && random() < 0.4) b |= ROOTS;
      }
      const path = route(maze, here, to, () => 0, -1);
      point = rival && los(maze, me.x, me.z, rival.x, rival.z) && Math.hypot(rival.x - me.x, rival.z - me.z) < 5
        ? rival : waypoint(maze, me, path, rival || centre(to));
      // It takes a moment to make out what it sees.
      if (rival && seen < 20) point = waypoint(maze, me, path, centre(to));
    }

    const yaw = Math.atan2(-(point.x - me.x), -(point.z - me.z));
    const near = Math.hypot(point.x - me.x, point.z - me.z) < 0.15;
    // Drawing a relic in takes a moment: stay, unless the beast is on top of it.
    const stay = role === EXPLORER && g.m > 0 && !(rival && !rival.stun && Math.hypot(rival.x - me.x, rival.z - me.z) < 5);
    if (role === EXPLORER) return { ...still, y: near || stay ? 0 : 1, yaw, b };
    // The beast slows for a sharp corner instead of grinding along the wall.
    const off = Math.abs(wrapAngle(yaw - me.yaw));
    return { ...still, y: near || (off > 1.3 && me.v > 1.5) ? 0 : 1, yaw: wrapAngle(yaw - me.turn), b };
  };
}

