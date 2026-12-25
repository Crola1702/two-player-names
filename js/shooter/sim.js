// Game rules with no rendering and no network, so host, guest, bot and tests share them.
import { ITEMS, SOLIDS, SPAWNS } from './map.js';

export const DT = 1 / 60;
export const R = 0.4;
export const HEIGHT = 1.7;
export const EYE = 1.55;
export const STEP = 0.45;
export const SPEED = 5.6;
const GRAVITY = 18;
const JUMP = 6.2;
export const KILLS = 10;
export const MATCH_TIME = 300;
const RESPAWN = 2.5;
const PROTECT = 1.5;
const MAX_REWIND = 18; // ticks: how far back a shot may look to see what the shooter saw

export const WEAPONS = [
  { name: 'Pistol', damage: 20, every: 0.3, mag: 12, reserve: 0, max: 0, reload: 1.1, spread: 0.006, pellets: 1, range: 60, unlimited: true },
  { name: 'Scatter', damage: 10, every: 0.85, mag: 6, reserve: 12, max: 24, reload: 1.8, spread: 0.075, pellets: 8, range: 24 },
  { name: 'Rifle', damage: 13, every: 0.11, mag: 25, reserve: 50, max: 100, reload: 1.6, spread: 0.018, pellets: 1, range: 60 },
];

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;

// ---------- collision ----------
const overlaps = (s, x, z) => x + R > s.x0 && x - R < s.x1 && z + R > s.z0 && z - R < s.z1;

/** Height of a solid under a player standing at x (ramps: at the uphill edge of the feet). */
export function topAt(s, x) {
  if (s.h0 === undefined) return s.y1;
  const u = clamp(x + (s.h1 > s.h0 ? R : -R), s.x0, s.x1);
  return s.h0 + ((s.h1 - s.h0) * (u - s.x0)) / (s.x1 - s.x0);
}

/** True if a player with feet at y cannot stand at x, z. */
export function blocked(x, y, z) {
  let feet = y;
  for (const s of SOLIDS) {
    if (!overlaps(s, x, z)) continue;
    const top = topAt(s, x);
    if (top <= y + STEP) feet = Math.max(feet, top);
    else if (s.y0 < y + HEIGHT) return true;
  }
  return SOLIDS.some((s) => overlaps(s, x, z) && s.y0 >= y + HEIGHT && s.y0 < feet + HEIGHT);
}

/** One tick of walking, jumping and gravity. Deterministic: the guest replays it. */
export function movePlayer(p, cmd) {
  const m = Math.max(1, Math.hypot(cmd.f, cmd.s));
  const sin = Math.sin(cmd.yaw);
  const cos = Math.cos(cmd.yaw);
  const step = (SPEED * DT) / m;
  const nx = p.x + (-sin * cmd.f + cos * cmd.s) * step;
  if (!blocked(nx, p.y, p.z)) p.x = nx;
  const nz = p.z + (-cos * cmd.f - sin * cmd.s) * step;
  if (!blocked(p.x, p.y, nz)) p.z = nz;

  if (cmd.j && p.ground) p.vy = JUMP;
  p.vy = Math.max(-20, p.vy - GRAVITY * DT);
  let y = p.y + p.vy * DT;
  let floor = -1;
  for (const s of SOLIDS) {
    if (!overlaps(s, p.x, p.z)) continue;
    const top = topAt(s, p.x);
    if (top <= p.y + STEP) floor = Math.max(floor, top);
    else if (p.vy > 0 && s.y0 < y + HEIGHT) { y = s.y0 - HEIGHT; p.vy = 0; }
  }
  // Stay glued to ramps and small ledges while walking down.
  const snap = p.ground && p.vy <= 0 && p.y - floor <= STEP;
  p.ground = y <= floor || snap;
  if (p.ground) { y = floor; p.vy = 0; }
  p.y = y;
}

// ---------- rays ----------
/** Distance along a ray to a convex solid, or Infinity. */
function rayBox(o, d, x0, x1, y0, y1, z0, z1, slope) {
  let near = 0;
  let far = Infinity;
  const planes = [[-1, 0, 0, -x0], [1, 0, 0, x1], [0, -1, 0, -y0], slope || [0, 1, 0, y1], [0, 0, -1, -z0], [0, 0, 1, z1]];
  for (const [nx, ny, nz, k] of planes) {
    const speed = nx * d[0] + ny * d[1] + nz * d[2];
    const gap = k - (nx * o[0] + ny * o[1] + nz * o[2]);
    if (speed === 0) {
      if (gap < 0) return Infinity;
      continue;
    }
    const t = gap / speed;
    if (speed < 0) near = Math.max(near, t);
    else far = Math.min(far, t);
    if (near > far) return Infinity;
  }
  return near;
}

export function rayWorld(o, d, max = 100) {
  let best = max;
  for (const s of SOLIDS) {
    let slope = null;
    if (s.h0 !== undefined) {
      const m = (s.h1 - s.h0) / (s.x1 - s.x0);
      slope = [-m, 1, 0, s.h0 - m * s.x0];
    }
    best = Math.min(best, rayBox(o, d, s.x0, s.x1, s.y0, s.y1, s.z0, s.z1, slope));
  }
  return best;
}

export const rayPlayer = (o, d, p) => rayBox(o, d, p.x - R, p.x + R, p.y, p.y + 1.85, p.z - R, p.z + R);

export const direction = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

export function canSee(a, b) {
  const o = [a.x, a.y + EYE, a.z];
  const v = [b.x - o[0], b.y + 1.2 - o[1], b.z - o[2]];
  const len = Math.hypot(...v);
  return rayWorld(o, v.map((c) => c / len), len) >= len - 0.05;
}

/** Pellet directions for shot number `seq`: seeded, so the shooter's tracers match the host's hits. */
export function spread(p, weapon, seq) {
  const w = WEAPONS[weapon];
  let seed = ((seq + 1) * 2654435761) >>> 0;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  return Array.from({ length: w.pellets }, () => direction(p.yaw + rnd() * w.spread * 2, p.pitch + rnd() * w.spread * 2));
}

// ---------- players and commands ----------
export function createPlayer() {
  return {
    x: 0, y: 0, z: 0, vy: 0, ground: true, yaw: 0, pitch: 0, hp: 100, armor: 0, dead: 0, protect: 0, kills: 0,
    weapon: 0, owned: 1, mag: WEAPONS.map((w) => w.mag), reserve: WEAPONS.map(() => 0), cool: 0, reload: 0,
  };
}

/** Commands arrive from the other phone: reject garbage, clamp the rest. */
export function sanitize(c) {
  if (!c || !Number.isSafeInteger(c.seq) || c.seq < 0 || !num(c.f, -1e9, 1e9) || !num(c.s, -1e9, 1e9)
    || !num(c.yaw, -1e6, 1e6) || !num(c.pitch, -1e6, 1e6)) return null;
  return {
    seq: c.seq, f: clamp(c.f, -1, 1), s: clamp(c.s, -1, 1), yaw: wrap(c.yaw), pitch: clamp(c.pitch, -1.4, 1.4),
    j: !!c.j, fire: !!c.fire, r: !!c.r, w: [0, 1, 2].includes(c.w) ? c.w : 0,
    rt: num(c.rt, 0, 1e9) ? c.rt : 1e9,
  };
}

/** Switching, reloading and fire rate. Returns true when a shot leaves the barrel. */
export function stepWeapon(p, cmd) {
  p.cool = Math.max(0, p.cool - DT);
  if (cmd.w !== p.weapon && p.owned & (1 << cmd.w)) {
    p.weapon = cmd.w;
    p.reload = 0;
    p.cool = 0.35;
  }
  const w = WEAPONS[p.weapon];
  const i = p.weapon;
  const canReload = p.mag[i] < w.mag && (w.unlimited || p.reserve[i] > 0);
  if (p.reload > 0) {
    p.reload -= DT;
    if (p.reload <= 0) {
      p.reload = 0;
      const take = w.unlimited ? w.mag - p.mag[i] : Math.min(w.mag - p.mag[i], p.reserve[i]);
      p.mag[i] += take;
      if (!w.unlimited) p.reserve[i] -= take;
    }
    return false;
  }
  if (canReload && (cmd.r || (cmd.fire && !p.mag[i]))) {
    p.reload = w.reload;
    return false;
  }
  if (!cmd.fire || p.cool > 0 || !p.mag[i]) return false;
  p.mag[i]--;
  p.cool = w.every;
  return true;
}

// ---------- match ----------
export function createMatch(random = Math.random) {
  const match = {
    tick: 0, time: MATCH_TIME, over: null, random,
    players: [createPlayer(), createPlayer()], items: ITEMS.map(() => 0), history: [], events: [],
  };
  match.players[0].x = 1e3; // not placed yet: spawn() keeps away from the other player
  match.players[1].x = 1e3;
  spawn(match, 0);
  spawn(match, 1);
  return match;
}

export const facingCentre = (p) => Math.atan2(p.x, p.z);

/** Picks one of the two spawn points that are farthest from (and out of sight of) the enemy. */
export function spawn(match, i) {
  const enemy = match.players[1 - i];
  const placed = enemy.x < 100;
  const ranked = SPAWNS.map(([x, y, z]) => {
    const far = Math.hypot(x - enemy.x, z - enemy.z);
    const score = placed ? far - (canSee(enemy, { x, y, z }) ? 12 : 0) - (far < 14 ? 100 : 0) : match.random();
    return { x, y, z, score };
  }).sort((a, b) => b.score - a.score);
  const at = ranked[placed ? Math.floor(match.random() * 2) : 0];
  const fresh = createPlayer();
  Object.assign(match.players[i], fresh, { x: at.x, y: at.y, z: at.z, kills: match.players[i].kills, protect: PROTECT });
  match.players[i].yaw = facingCentre(at);
}

/** Where the shooter saw player i: at tick `rt`, never further back than MAX_REWIND. */
function rewound(match, i, rt) {
  const now = match.players[i];
  if (rt >= match.tick) return now;
  const t = Math.max(rt, match.tick - MAX_REWIND);
  const past = match.history.find((h) => h.tick >= t);
  return past ? past.at[i] : now;
}

function hurt(match, by, to, damage) {
  const p = match.players[to];
  if (p.dead || p.protect > 0 || match.over) return;
  const soaked = Math.min(p.armor, Math.round(damage * 0.6));
  p.armor -= soaked;
  p.hp = Math.max(0, p.hp - (damage - soaked));
  match.events.push({ k: 'hit', by, to, d: damage });
  if (p.hp) return;
  p.dead = RESPAWN;
  match.players[by].kills++;
  match.events.push({ k: 'kill', by, to });
  if (match.players[by].kills >= KILLS) finish(match);
}

function finish(match) {
  const [a, b] = match.players.map((p) => p.kills);
  match.over = { winner: a > b ? 0 : b > a ? 1 : -1, kills: [a, b] };
}

function shoot(match, i, cmd) {
  const p = match.players[i];
  const w = WEAPONS[p.weapon];
  p.protect = 0;
  const o = [p.x, p.y + EYE, p.z];
  const target = match.players[1 - i];
  const seen = rewound(match, 1 - i, cmd.rt);
  let damage = 0;
  const ends = spread(p, p.weapon, cmd.seq).map((d) => {
    const wall = rayWorld(o, d, w.range);
    const body = target.dead ? Infinity : rayPlayer(o, d, seen);
    if (body < wall) {
      const head = o[1] + d[1] * body > seen.y + 1.6;
      damage += w.damage * (head ? 1.5 : 1);
    }
    const t = Math.min(wall, body);
    return o.map((c, k) => Math.round((c + d[k] * t) * 100) / 100);
  });
  match.events.push({ k: 'shot', by: i, w: p.weapon, ends });
  if (damage) hurt(match, i, 1 - i, Math.round(damage));
}

/** Gives the item to p if it is useful to them. */
export function take(p, kind) {
  const add = (i, n) => {
    const before = p.reserve[i];
    p.reserve[i] = Math.min(WEAPONS[i].max, before + n);
    return p.reserve[i] > before;
  };
  if (kind === 'health') {
    if (p.hp >= 100) return false;
    p.hp = Math.min(100, p.hp + 40);
  } else if (kind === 'armor') {
    if (p.armor >= 100) return false;
    p.armor = Math.min(100, p.armor + 50);
  } else if (kind === 'ammo') {
    const a = add(1, 6);
    const b = add(2, 25);
    return a || b;
  } else {
    const i = kind === 'shotgun' ? 1 : 2;
    if (p.owned & (1 << i)) return add(i, WEAPONS[i].reserve);
    p.owned |= 1 << i;
    p.mag[i] = WEAPONS[i].mag;
    add(i, WEAPONS[i].reserve);
  }
  return true;
}

/** Applies one sanitized command of player i. */
export function applyCmd(match, i, cmd) {
  const p = match.players[i];
  if (p.dead || match.over) return;
  p.yaw = cmd.yaw;
  p.pitch = cmd.pitch;
  movePlayer(p, cmd);
  if (stepWeapon(p, cmd)) shoot(match, i, cmd);
  ITEMS.forEach((item, k) => {
    const [x, y, z] = item.pos;
    if (match.items[k] > 0 || Math.hypot(p.x - x, p.z - z) > 0.9 || Math.abs(p.y - y) > 1) return;
    if (!take(p, item.kind)) return;
    match.items[k] = item.wait;
    match.events.push({ k: 'pick', by: i, item: item.kind });
  });
}

/** Advances clocks by one tick. Call after the commands of that tick. */
export function stepMatch(match) {
  if (match.over) return;
  match.tick++;
  match.time = Math.max(0, match.time - DT);
  match.items = match.items.map((t) => Math.max(0, t - DT));
  match.players.forEach((p, i) => {
    p.protect = Math.max(0, p.protect - DT);
    if (!p.dead) return;
    p.dead = Math.max(0, p.dead - DT);
    if (!p.dead) spawn(match, i);
  });
  match.history.push({ tick: match.tick, at: match.players.map(({ x, y, z }) => ({ x, y, z })) });
  if (match.history.length > MAX_REWIND + 2) match.history.shift();
  if (!match.time) finish(match);
}
