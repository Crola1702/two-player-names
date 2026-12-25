// Practice opponent. It presses the same buttons a player does. As the seeker it only knows what the
// seeker's screen shows: the toys it has in sight, which way the whistles came from, and its own
// wrong guesses. As the hider it looks around the shop like the player in that role can.
import { COPY, DECOY, EYE, HX, HZ, KINDS, LOCK, RANGE, SEEK, SEEKER, STEP, TAG, BODY, aimed, free } from './sim.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CELL = 0.5;

/** Whether no furniture that hides a toy stands between two points. */
export function sees(room, ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3);
  for (let i = 1; i < n; i++) {
    const x = ax + ((bx - ax) * i) / n;
    const z = az + ((bz - az) * i) / n;
    for (const b of room) if (b.h > 1 && Math.abs(x - b.x) < b.hw && Math.abs(z - b.z) < b.hd) return false;
  }
  return true;
}

export function createBot(side, random) {
  // Read here: the rules and this file import each other.
  const NX = (HX * 2) / CELL;
  const NZ = (HZ * 2) / CELL;
  const from = new Int16Array(NX * NZ);
  const open = new Int16Array(NX * NZ);
  const floor = new Uint8Array(NX * NZ);
  const cx = (c) => (c % NX) * CELL + CELL / 2 - HX;
  const cz = (c) => ((c / NX) | 0) * CELL + CELL / 2 - HZ;
  const cell = (x, z) => clamp(Math.floor((z + HZ) / CELL), 0, NZ - 1) * NX + clamp(Math.floor((x + HX) / CELL), 0, NX - 1);
  let half = -1;
  let path = -1; // tick count until the floor is mapped again
  let goal = null;
  let pressed = 0;
  let yaw = 0;
  let pitch = 0;
  // Seeker.
  let memory = new Map(); // "x z" -> { x, z, t, score, out }
  let heard = 0;
  let wrong = null;
  let focus = null;
  let stare = 0;
  let wander = null;
  // Hider.
  let spot = null;
  let settled = 0;
  let decoyed = false;

  function map(room, toys, r) {
    for (let c = 0; c < NX * NZ; c++) floor[c] = free(cx(c), cz(c), r, room, toys) ? 1 : 0;
  }

  /** Stick towards (tx, tz) over the floor grid, for a body looking at `look`. */
  function walk(p, tx, tz, look, push = 1) {
    const start = cell(p.x, p.z);
    from.fill(-1);
    from[start] = start;
    open[0] = start;
    // Breadth first from here. The goal may be a toy or a shelf: head for the reachable cell nearest it.
    let end = start;
    let gap = Math.hypot(cx(start) - tx, cz(start) - tz);
    for (let head = 0, tail = 1; head < tail; head++) {
      const c = open[head];
      const x = c % NX;
      const g = Math.hypot(cx(c) - tx, cz(c) - tz);
      if (g < gap) { gap = g; end = c; }
      for (const d of [x > 0 ? c - 1 : -1, x < NX - 1 ? c + 1 : -1, c - NX, c + NX]) {
        if (d < 0 || d >= NX * NZ || from[d] >= 0 || !floor[d]) continue;
        from[d] = c;
        open[tail++] = d;
      }
    }
    let next = end;
    while (next !== start && from[next] !== start) next = from[next];
    // There, or as near as the grid gets: step straight at it.
    const near = next === end && gap < 0.8;
    const dx = (near ? tx : cx(next)) - p.x;
    const dz = (near ? tz : cz(next)) - p.z;
    const m = Math.hypot(dx, dz);
    if (m < 0.08) return { x: 0, y: 0 };
    const k = Math.min(push, m * 3) / m;
    return {
      x: Math.round((Math.cos(look) * dx - Math.sin(look) * dz) * k * 100) / 100,
      y: Math.round((-Math.sin(look) * dx - Math.cos(look) * dz) * k * 100) / 100,
    };
  }

  const turnTo = (want, rate) => { yaw = wrap(yaw + clamp(wrap(want - yaw), -rate, rate)); };
  const cmd = (move, b) => {
    const send = b & ~pressed; // a press is an edge
    pressed = send;
    return { x: move.x, y: move.y, yaw: Math.round(yaw * 1000) / 1000, pitch: Math.round(pitch * 1000) / 1000, b: send };
  };
  const still = { x: 0, y: 0 };

  function seek(state, p) {
    if (state.phase !== SEEK) return cmd(still, 0);
    const toys = state.list.map((t) => ({ t, x: t[1] / STEP, z: t[2] / STEP }));
    // What is in front of the eyes right now.
    const inView = (x, z) => Math.hypot(x - p.x, z - p.z) < 11 && Math.abs(wrap(Math.atan2(p.x - x, p.z - z) - yaw)) < 0.8
      && sees(state.room, p.x, p.z, x, z);
    const present = new Set();
    for (const { t, x, z } of toys) {
      const key = `${t[1]} ${t[2]}`;
      present.add(key);
      let m = memory.get(key);
      if (!m) {
        // A toy that was not here before: if it slid from next door while watched, that is the one.
        let moved = 0;
        for (const o of memory.values()) if (o.seen && Math.hypot(o.x - x, o.z - z) < 0.4) moved = Math.max(moved, o.score);
        const watched = memory.size > 0 && inView(x, z) && random() < 0.7;
        m = { x, z, score: moved + (watched ? 3 : 0), out: false };
        memory.set(key, m);
      }
      m.seen = inView(x, z);
    }
    for (const [key, m] of memory) if (!present.has(key)) memory.delete(key);
    if (state.wrong && state.wrong !== wrong) {
      wrong = state.wrong;
      const m = memory.get(`${wrong[0]} ${wrong[1]}`);
      if (m) { m.out = true; m.score = -100; }
      focus = null;
    }
    if (state.heard && state.heard.n !== heard) {
      heard = state.heard.n;
      const h = state.heard;
      const bearing = h.s * (Math.PI / 4);
      for (const m of memory.values()) {
        const off = Math.abs(wrap(Math.atan2(h.x - m.x, h.z - m.z) - bearing));
        // Older clues fade: the toy may have moved since.
        m.score = m.out ? m.score : m.score * 0.8 + Math.max(0, 1 - off / 0.8);
      }
      focus = null;
      wander = null;
    }
    if (p.stun > 0) return cmd(still, 0);

    if (!focus || !memory.has(focus) || memory.get(focus).out) {
      focus = null;
      let best = 0.9; // not sure enough to guess below this
      for (const [key, m] of memory) {
        const s = m.score - Math.hypot(m.x - p.x, m.z - p.z) * 0.06 + random() * 0.3;
        if (s > best) { best = s; focus = key; }
      }
      stare = 0;
    }
    if (--path <= 0) {
      path = 40;
      map(state.room, state.list, BODY * 0.9);
    }
    const m = focus && memory.get(focus);
    if (!m) {
      if (!wander || Math.hypot(wander.x - p.x, wander.z - p.z) < 1) {
        wander = { x: (random() * 2 - 1) * (HX - 1), z: (random() * 2 - 1) * (HZ - 1) };
      }
      const move = walk(p, wander.x, wander.z, yaw, 0.8);
      turnTo(Math.atan2(p.x - wander.x, p.z - wander.z) + Math.sin(state.timer / 30), 0.05);
      pitch = -0.3;
      return cmd(move, 0);
    }
    const dist = Math.hypot(m.x - p.x, m.z - p.z);
    const close = dist < RANGE - 2 && sees(state.room, p.x, p.z, m.x, m.z);
    const move = close ? still : walk(p, m.x, m.z, yaw);
    const toy = toys.find((q) => `${q.t[1]} ${q.t[2]}` === focus);
    turnTo(Math.atan2(p.x - m.x, p.z - m.z), 0.07);
    pitch = clamp(Math.atan2(KINDS[toy.t[0]].h / 2 - EYE, Math.max(0.4, dist)), -1.2, 0.3);
    let b = 0;
    if (close) {
      const i = aimed(state.room, state.list, { x: p.x, z: p.z, yaw, pitch });
      stare++;
      if (i >= 0 && `${state.list[i][1]} ${state.list[i][2]}` === focus && stare > 55 && !p.cool) b = TAG;
      // Something is in the way: give this one up for now.
      else if (stare > 200) { m.score -= 1; focus = null; }
    }
    return cmd(move, b);
  }

  function hide(state, p) {
    const s = state.bodies[1 - side];
    if (!spot) {
      // Somewhere next to another toy, away from the door.
      let best = -Infinity;
      for (const t of state.toys) {
        const a = random() * Math.PI * 2;
        const x = t[1] / STEP + Math.cos(a) * 0.8;
        const z = t[2] / STEP + Math.sin(a) * 0.8;
        if (!free(x, z, 0.4, state.room, state.toys)) continue;
        const open = sees(state.room, 0, HZ - 0.6, x, z) ? 0 : 3;
        const score = Math.hypot(x, z - HZ) * 0.3 + open + random() * 6;
        if (score > best) { best = score; spot = { x, z, t: t[0], face: random() * Math.PI * 2 }; }
      }
      spot ||= { x: p.x, z: p.z, t: p.type, face: 0 };
      settled = 0;
      map(state.room, state.toys, 0.3);
    }
    if (p.lock) {
      // Move away when the seeker is out of sight, sometimes leaving a copy behind.
      if (state.phase === SEEK && s.go && random() < 0.004 && state.next > 240
        && Math.hypot(s.x - p.x, s.z - p.z) > 4 && !sees(state.room, s.x, s.z, p.x, p.z)) {
        spot = null;
        return cmd(still, LOCK);
      }
      return cmd(still, 0);
    }
    settled++;
    const gap = Math.hypot(spot.x - p.x, spot.z - p.z);
    if (gap > 0.25 && settled < 480) {
      const move = walk(p, spot.x, spot.z, yaw);
      let b = 0;
      if (!decoyed && p.decoy && settled > 100 && random() < 0.03) { b = DECOY; decoyed = true; }
      return cmd(move, b);
    }
    if (p.type !== spot.t && settled < 600) return cmd(still, COPY);
    return cmd(still, LOCK);
  }

  return (state) => {
    const p = state.bodies[side];
    if (state.half !== half || state.phase === 0) {
      half = state.half;
      memory = new Map();
      heard = 0;
      wrong = focus = wander = spot = null;
      decoyed = false;
      yaw = p.cam;
      pitch = 0;
    }
    if (!state.ready || !p.go) return cmd(still, 0);
    return p.role === SEEKER ? seek(state, p) : hide(state, p);
  };
}
