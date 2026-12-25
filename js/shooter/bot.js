// Practice opponent. It produces the same commands a player does, so it obeys the same rules.
import { ITEMS, SOLIDS, SPAWNS, HX, HZ } from './map.js';
import { blocked, canSee, clamp, DT, movePlayer, SPEED, topAt, EYE } from './sim.js';

export const LEVELS = {
  easy: { react: 0.9, turn: 2.2, error: 0.11, hold: 0.35 },
  normal: { react: 0.5, turn: 4, error: 0.055, hold: 0.7 },
  hard: { react: 0.25, turn: 7, error: 0.025, hold: 1 },
};

/** Yaw that looks (and walks forward) from a to b. */
export const yawTo = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);

/** Walks in a straight line and reports whether that gets there. */
export function walks(from, to) {
  const p = { ...from, vy: 0, ground: true };
  const limit = (Math.hypot(to.x - from.x, to.z - from.z) / (SPEED * DT)) * 1.4 + 10;
  for (let i = 0; i < limit; i++) {
    const d = Math.hypot(to.x - p.x, to.z - p.z);
    if (d < 0.2) return Math.abs(p.y - to.y) < 0.4;
    movePlayer(p, { f: Math.min(1, d / (SPEED * DT)), s: 0, yaw: yawTo(p, to), j: false });
  }
  return false;
}

let graph = null;
/** Way points over every floor, linked where walking between them really works. */
export function navGraph() {
  if (graph) return graph;
  const nodes = [];
  const add = (x, y, z) => {
    if (!blocked(x, y, z) && !nodes.some((n) => Math.hypot(n.x - x, n.y - y, n.z - z) < 0.6)) nodes.push({ x, y, z, next: [] });
  };
  for (const item of ITEMS) add(...item.pos);
  for (const s of SPAWNS) add(...s);
  for (const s of SOLIDS.filter((q) => q.h0 !== undefined)) {
    for (const k of [0.02, 0.25, 0.5, 0.75, 0.98]) {
      const x = s.x0 + (s.x1 - s.x0) * k;
      add(x, topAt(s, x), (s.z0 + s.z1) / 2);
    }
  }
  for (let x = -HX + 1; x <= HX - 1; x += 1.7) {
    for (let z = -HZ + 0.8; z <= HZ - 0.8; z += 1.75) {
      add(x, 0, z);
      // Only where there is a deck to stand on.
      if (SOLIDS.some((s) => s.kind === 'deck' && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1)) add(x, 3, z);
    }
  }
  for (const a of nodes) {
    nodes.forEach((b, j) => {
      if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 3.6 && Math.abs(a.y - b.y) < 1.6 && walks(a, b)) a.next.push(j);
    });
  }
  graph = nodes;
  return graph;
}

const nearest = (nodes, p) => {
  let best = 0;
  let score = Infinity;
  nodes.forEach((n, i) => {
    const d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 4;
    if (d < score) { score = d; best = i; }
  });
  return best;
};

/** Shortest path as a list of nodes (Dijkstra, the graph is tiny). */
export function route(from, to) {
  const nodes = navGraph();
  const start = nearest(nodes, from);
  const goal = nearest(nodes, to);
  const cost = nodes.map(() => Infinity);
  const back = [];
  const open = new Set([start]);
  cost[start] = 0;
  while (open.size) {
    let i = -1;
    for (const j of open) if (i < 0 || cost[j] < cost[i]) i = j;
    open.delete(i);
    if (i === goal) break;
    for (const j of nodes[i].next) {
      const c = cost[i] + Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
      if (c < cost[j]) { cost[j] = c; back[j] = i; open.add(j); }
    }
  }
  const path = [];
  for (let i = goal; i !== undefined; i = back[i]) {
    path.unshift(nodes[i]);
    if (i === start) return path;
  }
  return [];
}

export function createBot(level = 'normal', random = Math.random) {
  const skill = LEVELS[level];
  let path = [];
  let think = 0;
  let stuck = 0;
  let seen = 0;
  let seq = 0;
  let noise = [0, 0];
  let strafe = 1;
  let yaw = null;
  let pitch = 0;

  /** Steers towards the next way point. Returns the world angle to walk in, or null. */
  const follow = (me) => {
    while (path.length && Math.hypot(path[0].x - me.x, path[0].z - me.z) < 0.45 && Math.abs(path[0].y - me.y) < 0.8) {
      path.shift();
      stuck = 0;
    }
    stuck += DT;
    if (stuck > 1.5) { path = []; think = 0; stuck = 0; return null; }
    return path.length ? yawTo(me, path[0]) : null;
  };

  const goalFor = (match, me, enemy) => {
    const want = (kinds) => ITEMS.map((item, i) => ({ item, i }))
      .filter(({ item, i }) => !match.items[i] && kinds.includes(item.kind))
      .map(({ item }) => ({ x: item.pos[0], y: item.pos[1], z: item.pos[2] }))
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    if (me.hp < 50) { const h = want(['health']); if (h) return h; }
    if (me.owned === 1) { const w = want(['shotgun', 'rifle']); if (w) return w; }
    return enemy.dead ? want(['armor', 'ammo', 'rifle']) || enemy : enemy;
  };

  return {
    /** `goal` overrides what the bot wants (used by tests). */
    cmd(match, i = 1, goal = null) {
      const me = match.players[i];
      const enemy = match.players[1 - i];
      if (yaw === null || me.dead) { yaw = me.yaw; pitch = 0; path = []; }
      const sees = !goal && !enemy.dead && !me.dead && canSee(me, enemy) && Math.hypot(enemy.x - me.x, enemy.z - me.z) < 30;
      seen = sees ? seen + DT : 0;
      think -= DT;
      if (think <= 0) {
        think = 0.6 + random() * 0.4;
        noise = [(random() - 0.5) * 2 * skill.error, (random() - 0.5) * skill.error];
        if (random() < 0.5) strafe = -strafe;
        const target = goal || goalFor(match, me, enemy);
        path = route(me, target);
        path.push({ x: target.x, y: target.y, z: target.z });
      }
      const heading = follow(me);
      let want = heading ?? yaw;
      let aim = 0;
      if (sees) {
        want = yawTo(me, enemy) + noise[0];
        aim = Math.atan2(enemy.y + 1.1 - me.y - EYE, Math.hypot(enemy.x - me.x, enemy.z - me.z)) + noise[1];
      }
      const turn = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
      yaw += clamp(turn, -skill.turn * DT, skill.turn * DT);
      pitch += clamp(aim - pitch, -skill.turn * DT, skill.turn * DT);
      let f = 0;
      let s = 0;
      if (heading !== null) {
        // Walk along the path while looking somewhere else.
        const rel = heading - yaw;
        f = Math.cos(rel);
        s = -Math.sin(rel);
      }
      const owned = [1, 2, 0].find((w) => me.owned & (1 << w) && (me.mag[w] || me.reserve[w] || !w));
      const best = owned === 1 && Math.hypot(enemy.x - me.x, enemy.z - me.z) > 9 ? (me.owned & 4 && me.mag[2] + me.reserve[2] ? 2 : 0) : owned;
      // Hovering on the spot it wants (the enemy's way point): keep strafing.
      if (sees && heading === null) s = strafe * 0.7;
      const fire = sees && seen > skill.react && Math.abs(turn) < 0.2 && (seen % 1.2) < 0.2 + skill.hold;
      return { seq: ++seq, f, s, yaw, pitch, j: stuck > 0.8, fire, r: !sees && me.mag[me.weapon] < 4, w: best, rt: 1e9 };
    },
  };
}
