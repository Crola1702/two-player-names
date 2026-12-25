// Pure, deterministic combat rules: state + action -> new state + events. No DOM, no Math.random.
// Side 0 is the heroes (Blue in a duel), side 1 the foes (Red in a duel).
import { ABILITIES, CLASSES, ENEMIES, H, TRAITS, W } from './data.js';

export const DOWN_TURNS = 3;
export const AVG = true; // resolve with every attack hitting for average damage (previews and AI)
export const CARD = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Mulberry32 step on `o.rng`, so the whole state can be saved and replayed. */
export function random(o) {
  o.rng = (o.rng + 0x6d2b79f5) >>> 0;
  let t = o.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (o, n) => Math.floor(random(o) * n);

export const idx = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const tileAt = (s, x, y) => s.tiles[idx(x, y)];
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const unit = (s, id) => s.units.find((u) => u.id === id);
export const active = (s) => unit(s, s.order[s.turn]);
export const standing = (u) => !u.dead && u.down === null;
/** The unit (standing or downed) on a tile. */
export const unitAt = (s, x, y) => s.units.find((u) => !u.dead && u.x === x && u.y === y);
export const blocking = (t) => t.k !== 'floor' || (!!t.o && t.o !== 'spring');
const isCover = (t) => t.o === 'crate' || t.o === 'barrel' || t.o === 'rock';
const breakable = (t) => t.o === 'crate' || t.o === 'barrel' || t.o === 'shrine';
/** Tiles of the closing ring once a fight runs long. */
export const closed = (s, x, y) => Math.min(x, y, W - 1 - x, H - 1 - y) < s.collapse;

const stats = (a, u) => {
  const base = ABILITIES[a];
  const up = u.up?.[a];
  if (!up) return base;
  return {
    ...base,
    range: base.range + (up.range || 0),
    uses: base.uses && base.uses + (up.uses || 0),
    cd: base.cd && Math.max(1, base.cd - (up.cd || 0)),
    dmg: base.dmg && [base.dmg[0], base.dmg[1], base.dmg[2] + (up.dmg || 0)],
    heal: base.heal && [base.heal[0], base.heal[1], base.heal[2] + (up.dmg || 0)],
  };
};
export const ability = stats;

/** A fresh unit. `mods` come from rewards, `traits` from the generator. */
export function makeUnit(id, type, { side, owner = null, x = 0, y = 0, name, mods = {}, up = {}, traits = [], hp }) {
  const hero = !!CLASSES[type];
  const d = CLASSES[type] || ENEMIES[type];
  const t = traits.map((k) => TRAITS[k]);
  const sum = (k) => (mods[k] || 0) + t.reduce((n, v) => n + (v[k] || 0), 0);
  const max = Math.round(d.hp * t.reduce((n, v) => n * (v.hpx || 1), 1)) + (mods.hp || 0);
  const abil = [...d.abil];
  if (hero) abil.push('aid');
  if (hero && mods.tonic) abil.push('quaff');
  const uses = {};
  for (const a of abil) {
    const n = ABILITIES[a].uses;
    if (n) uses[a] = n + (up[a]?.uses || 0) + (a === 'quaff' ? mods.tonic - 1 : 0);
  }
  return {
    id, type, hero, side, owner, x, y, name: name || d.name, traits,
    hp: Math.min(max, hp ?? max), max,
    def: d.def + sum('def'), atk: d.atk + sum('atk'), dmg: mods.dmg || 0,
    speed: d.speed + sum('speed'), init: d.init,
    abil, up, uses, cd: {}, st: {}, down: null, dead: false, reacted: false,
  };
}

export function clone(s) {
  return {
    ...s,
    tiles: s.tiles.slice(), // tiles are copied on write, see edit()
    units: s.units.map((u) => ({ ...u, st: { ...u.st }, cd: { ...u.cd }, uses: { ...u.uses } })),
    order: s.order.slice(),
    warn: s.warn.slice(),
    pending: s.pending.slice(),
    stats: { ...s.stats },
  };
}
const edit = (s, x, y) => (s.tiles[idx(x, y)] = { ...s.tiles[idx(x, y)] });

// ---------- dice ----------
const die = (s, n, sides, mode) => {
  if (mode) return (n * (sides + 1)) / 2;
  let total = 0;
  for (let i = 0; i < n; i++) total += 1 + int(s, sides);
  return total;
};
const roll = (s, [n, sides, plus], mode) => die(s, n, sides, mode) + plus;

/** Chance of rolling at least `need` on a d20 with advantage (1), disadvantage (-1) or neither. */
export function chanceOf(need, adv) {
  const p = (21 - need) / 20;
  return adv > 0 ? 1 - (1 - p) ** 2 : adv < 0 ? p * p : p;
}

/** Everything about an attack from `from` on `v`, for the die roll, the preview and the AI. */
export function attackInfo(s, u, a, v, from = u) {
  const ab = stats(a, u);
  const d = dist(from, v);
  const zu = tileAt(s, from.x, from.y).z;
  const zv = tileAt(s, v.x, v.y).z;
  const plus = [];
  const minus = [];
  const foes = s.units.filter((o) => o.side !== u.side && standing(o));
  const allies = s.units.filter((o) => o.side === u.side && o.id !== u.id && standing(o));
  if (zu > zv) plus.push('high ground');
  if (d === 1 && allies.some((o) => o.x === 2 * v.x - from.x && o.y === 2 * v.y - from.y)) plus.push('flanking');
  if (u.st.hidden) plus.push('unseen');
  if (v.st.stun) plus.push('stunned target');
  if (zv > zu && d > 1) minus.push('target is higher');
  if (s.twist === 'dark' && d > 2) minus.push('darkness');
  if (d > 1 && foes.some((o) => dist(o, from) === 1)) minus.push('foe next to you');
  const adv = Math.sign((plus.length ? 1 : 0) - (minus.length ? 1 : 0));
  const sides = [[Math.sign(from.x - v.x), 0], [0, Math.sign(from.y - v.y)]];
  const cover = d > 1 && zu <= zv && sides.some(([dx, dy]) => (dx || dy) && inside(v.x + dx, v.y + dy) && isCover(tileAt(s, v.x + dx, v.y + dy))) ? 2 : 0;
  const def = v.def + cover;
  const bonus = u.atk + (u.st.bless ? 2 : 0);
  const critFrom = u.st.hidden ? 19 : 20;
  const need = Math.min(critFrom, Math.max(2, def - bonus));
  const sneak = ab.sneak && (adv > 0 || allies.some((o) => dist(o, v) === 1)) ? ab.sneak : null;
  const chance = chanceOf(need, adv);
  const crit = chanceOf(critFrom, adv);
  let average = 0;
  let expected = 0;
  if (ab.dmg) {
    const dice = (ab.dmg[0] * (ab.dmg[1] + 1)) / 2 + (sneak ? (sneak[0] * (sneak[1] + 1)) / 2 : 0);
    average = dice + ab.dmg[2] + u.dmg;
    expected = chance * average + crit * dice;
  }
  return { bonus, def, cover, adv, plus, minus, need, critFrom, sneak, chance, crit, average, expected };
}

/** Rolls the d20 for an attack. */
export function attackRoll(s, info) {
  const rolls = [1 + int(s, 20)];
  if (info.adv) rolls.push(1 + int(s, 20));
  const pick = info.adv < 0 ? Math.min(...rolls) : Math.max(...rolls);
  const fumble = pick === 1;
  const hit = !fumble && pick >= info.need;
  return { rolls, pick, fumble, hit, crit: hit && pick >= info.critFrom };
}

// ---------- damage and the world ----------
function hurt(s, v, amount, type, ev) {
  if (!standing(v)) return;
  const d = ENEMIES[v.type];
  if ((type === 'fire' && d?.fireproof) || (type === 'shock' && d?.shockproof)) {
    ev.push({ e: 'text', x: v.x, y: v.y, text: 'Immune' });
    return;
  }
  let n = Math.max(1, Math.round(amount));
  if (d?.weakTo === type) n *= 2;
  v.hp = Math.max(0, v.hp - n);
  delete v.st.hidden;
  ev.push({ e: 'dmg', id: v.id, n, hp: v.hp, type });
  if (v.hp) return;
  v.st = {};
  if (v.hero) {
    v.down = DOWN_TURNS;
    ev.push({ e: 'down', id: v.id });
  } else {
    v.dead = true;
    ev.push({ e: 'die', id: v.id });
  }
}

const burn = (s, v, ev, mode) => {
  if (ENEMIES[v.type]?.fireproof || !standing(v)) return;
  hurt(s, v, die(s, 1, 4, mode), 'fire', ev);
  if (standing(v)) v.st.burn = 2;
};

/** Oil catches, spreads to the oil beside it and burns whoever stands there. */
function ignite(s, x, y, ev, mode, force = false) {
  const t = tileAt(s, x, y);
  if (t.k !== 'floor' || t.s === 'water' || t.s === 'fire' || (t.s !== 'oil' && !force)) return;
  const oil = t.s === 'oil';
  Object.assign(edit(s, x, y), { s: 'fire', t: oil ? 3 : 1 });
  ev.push({ e: 'ignite', x, y });
  const v = unitAt(s, x, y);
  if (v) burn(s, v, ev, mode);
  if (!oil) return;
  for (const [dx, dy] of CARD) {
    if (inside(x + dx, y + dy) && tileAt(s, x + dx, y + dy).s === 'oil') ignite(s, x + dx, y + dy, ev, mode);
  }
}

function smash(s, x, y, ev, mode) {
  const t = tileAt(s, x, y);
  if (!breakable(t)) return;
  if (t.o === 'shrine') {
    const hp = t.hp - 1;
    Object.assign(edit(s, x, y), hp ? { hp } : { o: null, hp: 0 });
    ev.push({ e: 'shrine', x, y, hp });
    return;
  }
  edit(s, x, y).o = null;
  if (t.o === 'crate') {
    ev.push({ e: 'break', x, y });
    return;
  }
  ev.push({ e: 'explode', x, y });
  const n = roll(s, [2, 6, 1], mode);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const [px, py] = [x + dx, y + dy];
      if (!inside(px, py)) continue;
      const v = unitAt(s, px, py);
      if (v) hurt(s, v, n, 'fire', ev);
      smash(s, px, py, ev, mode); // chain reaction
      ignite(s, px, py, ev, mode);
    }
  }
}

/** Every tile of water connected to (x, y). */
export function waterBody(s, x, y) {
  if (tileAt(s, x, y).s !== 'water') return [];
  const seen = new Set([idx(x, y)]);
  const out = [{ x, y }];
  for (const at of out) {
    for (const [dx, dy] of CARD) {
      const [px, py] = [at.x + dx, at.y + dy];
      if (inside(px, py) && !seen.has(idx(px, py)) && tileAt(s, px, py).s === 'water') {
        seen.add(idx(px, py));
        out.push({ x: px, y: py });
      }
    }
  }
  return out;
}

/** Forced movement: walls and bodies hurt, ledges hurt more, pits are worse. */
function shove(s, v, dx, dy, steps, ev, mode) {
  for (let i = 0; i < steps && standing(v); i++) {
    const [x, y] = [v.x + dx, v.y + dy];
    const here = tileAt(s, v.x, v.y);
    const t = inside(x, y) ? tileAt(s, x, y) : null;
    const other = t && unitAt(s, x, y);
    if (!t || t.k === 'wall' || other || (t.k === 'floor' && (blocking(t) || t.z > here.z))) {
      const n = die(s, 1, 4, mode);
      ev.push({ e: 'bump', id: v.id, x, y });
      hurt(s, v, n, 'hit', ev);
      if (other) hurt(s, other, n, 'hit', ev);
      else if (t && t.k === 'floor') smash(s, x, y, ev, mode);
      return;
    }
    if (t.k === 'pit') {
      ev.push({ e: 'fall', id: v.id, x, y });
      if (v.hero || ENEMIES[v.type].boss) hurt(s, v, roll(s, [1, 6, 6], mode), 'fall', ev);
      else {
        v.hp = 0;
        v.dead = true;
        ev.push({ e: 'die', id: v.id, pit: true });
      }
      return;
    }
    ev.push({ e: 'push', id: v.id, from: [v.x, v.y], to: [x, y] });
    v.x = x;
    v.y = y;
    if (here.z > t.z) hurt(s, v, die(s, here.z - t.z, 6, mode) + 2, 'fall', ev);
    if (t.s === 'fire') burn(s, v, ev, mode);
  }
}

/** Direction from `a` to `b` along the longer axis. */
const toward = (a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy) || 1];
};

// ---------- targeting ----------
export function sees(s, a, b) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4;
  for (let i = 1; i < n; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / n);
    const y = Math.round(a.y + ((b.y - a.y) * i) / n);
    if ((x !== a.x || y !== a.y) && (x !== b.x || y !== b.y) && tileAt(s, x, y).k === 'wall') return false;
  }
  return true;
}

/** Tiles an ability affects when aimed at `at`. */
export function areaOf(s, u, a, at, from = u) {
  const ab = stats(a, u);
  const around = (c, r, plus) => {
    const out = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (inside(c.x + dx, c.y + dy) && (!plus || Math.abs(dx) + Math.abs(dy) <= r)) out.push({ x: c.x + dx, y: c.y + dy });
      }
    }
    return out;
  };
  if (ab.shape === 'blast') return around(at, 1, true);
  if (ab.shape === 'around') return around(from, 1).filter((p) => p.x !== from.x || p.y !== from.y);
  if (ab.shape === 'near') return around(from, 2, true).filter((p) => p.x !== from.x || p.y !== from.y);
  return [{ x: at.x, y: at.y }];
}

/** Whether `u` standing at `from` may use ability `a` on tile `at`. */
export function canTarget(s, u, a, at, from = u) {
  const ab = stats(a, u);
  if (!inside(at.x, at.y)) return false;
  if (ab.aim === 'self') return at.x === from.x && at.y === from.y && (!ab.summon || s.units.filter((o) => o.side === u.side && standing(o)).length < 6);
  const d = dist(from, at);
  if (d > ab.range) return false;
  const t = tileAt(s, at.x, at.y);
  const v = unitAt(s, at.x, at.y);
  if (ab.leap) return !blocking(t) && !v;
  if (d > 1 && !sees(s, from, at)) return false;
  if (ab.range === 1 && Math.abs(t.z - tileAt(s, from.x, from.y).z) > 1) return false;
  if (ab.aim === 'tile') return t.k === 'floor';
  if (ab.aim === 'ally') {
    if (!v || v.side !== u.side) return false;
    if (v.down !== null) return !!ab.revives;
    if (ab.downOnly) return false;
    return ab.heal ? v.hp < v.max : true;
  }
  if (v && v.id !== u.id) return v.side !== u.side && standing(v) && !v.st.hidden;
  return !!ab.dmg && (t.o === 'barrel' || t.o === 'crate' || (t.o === 'shrine' && u.side === 1));
}

export function targets(s, u, a, from = u) {
  const out = [];
  const ab = stats(a, u);
  if (ab.aim === 'self') return canTarget(s, u, a, from, from) ? [{ x: from.x, y: from.y }] : [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (canTarget(s, u, a, { x, y }, from)) out.push({ x, y });
  return out;
}

/** Whether the ability can be used at all this turn (slot, cooldown, uses). */
export function ready(s, u, a) {
  const ab = ABILITIES[a];
  return !(ab.slot === 'a' ? s.acted : s.bonus) && !u.cd[a] && u.uses[a] !== 0;
}

// ---------- resolving an ability ----------
function strike(s, u, a, v, from, ev, mode) {
  const ab = stats(a, u);
  let amount = 0;
  if (ab.roll) {
    const info = attackInfo(s, u, a, v, from);
    let res = { hit: true, crit: false };
    if (!mode) {
      res = attackRoll(s, info);
      ev.push({ e: 'roll', id: u.id, on: v.id, a, ...res, bonus: info.bonus, def: info.def, adv: info.adv, why: [...info.plus, ...info.minus], chance: info.chance });
    }
    if (!res.hit) return false;
    if (ab.dmg) {
      amount = roll(s, ab.dmg, mode) + u.dmg;
      if (info.sneak) amount += die(s, info.sneak[0], info.sneak[1], mode);
      if (res.crit) amount += die(s, ab.dmg[0], ab.dmg[1], mode) + (info.sneak ? die(s, info.sneak[0], info.sneak[1], mode) : 0);
    }
  } else if (ab.dmg) amount = roll(s, ab.dmg, mode) + u.dmg;

  const water = ab.element === 'shock' ? waterBody(s, v.x, v.y) : [];
  if (amount) hurt(s, v, amount, ab.element || 'hit', ev);
  if (water.length) {
    ev.push({ e: 'zap', tiles: water });
    for (const p of water) {
      const o = unitAt(s, p.x, p.y);
      if (!o) continue;
      if (o.id !== v.id) hurt(s, o, amount, 'shock', ev);
      if (standing(o) && !ENEMIES[o.type]?.shockproof) {
        o.st.stun = 1;
        ev.push({ e: 'status', id: o.id, s: 'stun' });
      }
    }
  }
  if (ab.element === 'fire') ignite(s, v.x, v.y, ev, mode);
  if (ab.status && standing(v)) {
    v.st[ab.status] = 1;
    ev.push({ e: 'status', id: v.id, s: ab.status });
  }
  return true;
}

function resolve(s, u, a, x, y, ev, mode = false) {
  const ab = stats(a, u);
  const at = { x, y };
  ev.push({ e: 'use', id: u.id, a, x, y });
  if (ab.leap) {
    ev.push({ e: 'leap', id: u.id, from: [u.x, u.y], to: [x, y] });
    u.x = x;
    u.y = y;
    if (tileAt(s, x, y).s === 'fire') burn(s, u, ev, mode);
    return;
  }
  if (ab.summon) {
    for (let n = 0; n < ab.count; n++) spawn(s, ab.summon, u, ev);
    return;
  }
  if (ab.aim === 'self' && !ab.shape) {
    if (ab.heal) heal(s, u, roll(s, ab.heal, mode), ev);
    if (ab.status) {
      u.st[ab.status] = 2;
      ev.push({ e: 'status', id: u.id, s: ab.status });
    }
    return;
  }
  if (ab.aim === 'ally') {
    const v = unitAt(s, x, y);
    if (v.down !== null) {
      v.down = null;
      v.hp = 0;
      ev.push({ e: 'revive', id: v.id });
      heal(s, v, ab.heal ? roll(s, ab.heal, mode) : Math.round(v.max * 0.3), ev);
    } else if (ab.heal) heal(s, v, roll(s, ab.heal, mode), ev);
    if (ab.status) {
      v.st[ab.status] = 3;
      ev.push({ e: 'status', id: v.id, s: ab.status });
    }
    return;
  }
  const from = { x: u.x, y: u.y };
  const area = areaOf(s, u, a, at);
  // Choose the victims first: a shove must not move someone into a second hit.
  const victims = area.map((p) => unitAt(s, p.x, p.y)).filter((v) => v && standing(v) && v.id !== u.id && (!ab.foes || v.side !== u.side));
  const things = area.filter((p) => breakable(tileAt(s, p.x, p.y)) && (!ab.foes || u.side === 1 || tileAt(s, p.x, p.y).o !== 'shrine'));
  for (const v of victims) {
    if (!standing(v)) continue;
    const hit = strike(s, u, a, v, from, ev, mode);
    if (hit && ab.push && standing(v)) {
      const [dx, dy] = ab.push > 0 ? toward(from, v) : toward(v, from);
      // A pull stops next to whoever is pulling.
      shove(s, v, dx, dy, ab.push > 0 ? ab.push : Math.min(-ab.push, dist(v, from) - 1), ev, mode);
    }
  }
  if (ab.dmg) {
    for (const p of things) smash(s, p.x, p.y, ev, mode);
    if (ab.element === 'fire') for (const p of area) ignite(s, p.x, p.y, ev, mode);
  }
}

function heal(s, v, amount, ev) {
  const n = Math.min(v.max - v.hp, Math.max(1, Math.round(amount)));
  v.hp += n;
  delete v.st.burn;
  ev.push({ e: 'heal', id: v.id, n, hp: v.hp });
}

/** Adds a foe on the free tile closest to `near`. */
function spawn(s, type, near, ev) {
  let best = null;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tileAt(s, x, y);
      if (blocking(t) || t.s === 'fire' || unitAt(s, x, y)) continue;
      const d = dist(near, { x, y });
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  if (!best) return;
  const u = makeUnit(s.units.length, type, { side: 1, x: best.x, y: best.y });
  s.units.push(u);
  s.order.push(u.id);
  ev.push({ e: 'spawn', unit: { ...u, st: {} } });
}

// ---------- movement ----------
export function stepCost(a, b) {
  if (blocking(b) || Math.abs(b.z - a.z) > 1) return Infinity;
  return 1 + (b.z > a.z ? 1 : 0) + (b.s === 'water' ? 1 : 0);
}

/**
 * Tiles `u` can end a walk on with `budget` points: Map of tile index -> { x, y, cost, path }.
 * Allies can be walked through, foes and downed bodies cannot be ended on.
 */
export function reachable(s, u, budget = s.move) {
  const start = { x: u.x, y: u.y, cost: 0, path: [] };
  const seen = new Map([[idx(u.x, u.y), start]]);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const at = queue.shift();
    if (at !== seen.get(idx(at.x, at.y))) continue;
    for (const [dx, dy] of CARD) {
      const [x, y] = [at.x + dx, at.y + dy];
      if (!inside(x, y)) continue;
      const v = unitAt(s, x, y);
      if (v && v.id !== u.id && v.side !== u.side) continue;
      const cost = at.cost + stepCost(tileAt(s, at.x, at.y), tileAt(s, x, y));
      const known = seen.get(idx(x, y));
      if (cost > budget || (known && known.cost <= cost)) continue;
      const next = { x, y, cost, path: [...at.path, [x, y]] };
      seen.set(idx(x, y), next);
      queue.push(next);
    }
  }
  seen.delete(idx(u.x, u.y));
  for (const [i, r] of seen) if (unitAt(s, r.x, r.y)) seen.delete(i);
  return seen;
}

/** The melee attack a unit can make at someone leaving its side, or null. */
const reaction = (u) => u.abil.find((a) => ABILITIES[a].slot === 'a' && ABILITIES[a].aim === 'foe' && ABILITIES[a].range === 1 && ABILITIES[a].dmg);

/** Foes that would get a free swing at `u` walking along `path`. */
export function opportunities(s, u, path) {
  if (u.st.hidden) return [];
  const out = [];
  let at = u;
  for (const [x, y] of path) {
    const to = { x, y };
    for (const o of s.units) {
      if (o.side === u.side || !standing(o) || o.reacted || o.st.stun || out.includes(o)) continue;
      if (reaction(o) && dist(o, at) === 1 && dist(o, to) !== 1 && Math.abs(tileAt(s, o.x, o.y).z - tileAt(s, at.x, at.y).z) <= 1) out.push(o);
    }
    at = to;
  }
  return out;
}

function walk(s, u, dest, ev) {
  let free = [u.x, u.y];
  const path = [];
  for (const [x, y] of dest.path) {
    for (const o of opportunities(s, u, [[x, y]])) {
      if (!standing(u)) break;
      o.reacted = true;
      ev.push({ e: 'move', id: u.id, path: path.splice(0) });
      ev.push({ e: 'opportunity', id: o.id, on: u.id });
      strike(s, o, reaction(o), u, o, ev, false);
    }
    if (!standing(u)) break;
    const from = [u.x, u.y];
    const t = tileAt(s, x, y);
    u.x = x;
    u.y = y;
    path.push([x, y]);
    if (!unitAt({ units: s.units.filter((o) => o.id !== u.id) }, x, y)) free = [x, y];
    if (t.s === 'fire' && from) {
      ev.push({ e: 'move', id: u.id, path: path.splice(0) });
      burn(s, u, ev, false);
    }
  }
  // Fallen while passing through a friend: stay on the last free tile.
  if (!standing(u)) [u.x, u.y] = free;
  ev.push({ e: 'move', id: u.id, path: path.splice(0), end: [u.x, u.y] });
}

// ---------- turn order ----------
export const speedOf = (u) => (u.st.slow ? Math.ceil(u.speed / 2) : u.speed);
const count = (s, side) => s.units.filter((u) => u.side === side && standing(u)).length;

function finish(s, winner, why, ev) {
  s.over = { winner, why };
  ev.push({ e: 'over', winner, why });
}

function judge(s, ev) {
  if (s.over) return true;
  if (s.twist === 'shrine' && !s.tiles.some((t) => t.o === 'shrine')) {
    finish(s, 1, 'The shrine was destroyed', ev);
    return true;
  }
  if (!count(s, 1) && s.pending.length) arrive(s, ev);
  const [a, b] = [count(s, 0), count(s, 1)];
  if (a && b) return false;
  if (!a && !b) finish(s, s.mode === 'duel' ? -1 : 1, 'Nobody is left standing', ev);
  else finish(s, a ? 0 : 1, a ? (s.mode === 'duel' ? 'The last team standing' : 'Every foe is down') : (s.mode === 'duel' ? 'The last team standing' : 'Your heroes are down'), ev);
  return true;
}

function arrive(s, ev) {
  ev.push({ e: 'note', text: 'Reinforcements arrive!' });
  for (const p of s.pending.splice(0)) spawn(s, p.type, p, ev);
}

/** Picks the tiles that will catch fire next round, away from where the fight starts. */
function warnTiles(s) {
  s.warn = [];
  for (let tries = 0; s.warn.length < 4 && tries < 60; tries++) {
    const i = int(s, W * H);
    const t = s.tiles[i];
    if (t.k === 'floor' && !t.s && !t.o && !s.warn.includes(i)) s.warn.push(i);
  }
}

function newRound(s, ev) {
  s.round++;
  ev.push({ e: 'round', n: s.round });
  s.tiles.forEach((t, i) => {
    if (t.s !== 'fire') return;
    const next = edit(s, i % W, Math.floor(i / W));
    next.t--;
    if (next.t <= 0) next.s = null;
  });
  if (s.twist === 'embers') {
    for (const i of s.warn) ignite(s, i % W, Math.floor(i / W), ev, false, true);
    warnTiles(s);
  }
  if (s.round === 3 && s.pending.length) arrive(s, ev);
  if (s.round > s.hard) {
    const hp = [0, 1].map((side) => s.units.filter((u) => u.side === side && standing(u)).reduce((n, u) => n + u.hp / u.max, 0));
    finish(s, s.mode !== 'duel' ? 1 : hp[0] === hp[1] ? -1 : hp[0] > hp[1] ? 0 : 1, s.mode === 'duel' ? 'Time is up: the healthier team wins' : 'The dungeon collapsed', ev);
  } else if (s.round > s.cap) {
    s.collapse = s.round - s.cap;
    ev.push({ e: 'note', text: 'The floor is giving way at the edges!' });
    for (const u of s.units) if (standing(u) && closed(s, u.x, u.y)) hurt(s, u, 3 * s.collapse, 'fall', ev);
  }
}

/** Moves on until a unit can act, applying start of turn effects. */
function nextTurn(s, ev) {
  while (!judge(s, ev)) {
    s.turn++;
    if (s.turn >= s.order.length) {
      s.turn = 0;
      newRound(s, ev);
      if (s.over) return;
    }
    if (startTurn(s, ev)) return;
  }
}

function startTurn(s, ev) {
  const u = active(s);
  if (u.dead) return false;
  if (u.down !== null) {
    u.down--;
    if (u.down <= 0) {
      u.dead = true;
      ev.push({ e: 'die', id: u.id });
    } else ev.push({ e: 'note', text: `${u.name} needs help (${u.down} ${u.down === 1 ? 'turn' : 'turns'} left)` });
    return false;
  }
  u.reacted = false;
  for (const a of Object.keys(u.cd)) if (u.cd[a] > 0) u.cd[a]--;
  const t = tileAt(s, u.x, u.y);
  if (t.s === 'fire') burn(s, u, ev, false);
  if (u.st.burn && standing(u)) {
    hurt(s, u, die(s, 1, 4, false), 'fire', ev);
    if (--u.st.burn <= 0) delete u.st.burn;
  }
  if (!standing(u)) return false;
  if (t.o === 'spring' && u.hp < u.max) heal(s, u, 4, ev);
  if (u.st.stun) {
    delete u.st.stun;
    ev.push({ e: 'text', x: u.x, y: u.y, text: 'Stunned' });
    return false;
  }
  s.move = speedOf(u);
  s.moved = s.acted = s.bonus = false;
  ev.push({ e: 'turn', id: u.id });
  return true;
}

function endTurn(u) {
  for (const k of ['bless', 'slow', 'hidden']) if (u.st[k] && --u.st[k] <= 0) delete u.st[k];
}

// ---------- the public engine ----------
/**
 * tiles: W*H tiles. units: from makeUnit. In a duel the two teams alternate; in the dungeon
 * everyone rolls initiative together.
 */
export function createBattle({ mode = 'dungeon', tiles, units, twist = 'none', seed = 1, pending = [], cap, hard }) {
  const s = {
    mode, tiles: tiles.map((t) => ({ k: 'floor', z: 0, s: null, o: null, ...t })), units: units.map((u, i) => ({ ...u, id: i })),
    order: [], turn: -1, round: 1, move: 0, moved: false, acted: false, bonus: false, rng: seed >>> 0, twist,
    cap: cap ?? (mode === 'duel' ? 8 : 10), hard: hard ?? (mode === 'duel' ? 14 : 18), collapse: 0, warn: [], pending, over: null, stats: {},
  };
  const rolled = s.units.map((u) => ({ u, n: 1 + int(s, 20) + u.init + random(s) / 2 })).sort((a, b) => b.n - a.n).map((r) => r.u);
  if (mode === 'duel') {
    const first = int(s, 2);
    const teams = [rolled.filter((u) => u.side === first), rolled.filter((u) => u.side !== first)];
    for (let i = 0; i < Math.max(teams[0].length, teams[1].length); i++) for (const t of teams) if (t[i]) s.order.push(t[i].id);
    // Acting first is a real edge: the other team starts inspired to make up for it.
    for (const u of teams[1]) u.st.bless = 1;
    s.first = first;
  } else {
    s.order = rolled.map((u) => u.id);
    // Bosses act twice a round, so four heroes cannot simply swamp them.
    for (const u of rolled) if (ENEMIES[u.type]?.boss) s.order.splice((s.order.indexOf(u.id) + Math.ceil(s.order.length / 2)) % (s.order.length + 1), 0, u.id);
  }
  if (twist === 'embers') warnTiles(s);
  const events = [{ e: 'round', n: 1 }];
  nextTurn(s, events);
  return { state: s, events };
}

/** Applies one action of the active unit. Returns { state, events }, or null if it is not allowed. */
export function step(state, action) {
  if (state.over) return null;
  const s = clone(state);
  const u = active(s);
  const events = [];
  if (action.t === 'move') {
    const dest = reachable(s, u).get(idx(action.x, action.y));
    if (!dest || !inside(action.x, action.y)) return null;
    s.move -= dest.cost;
    s.moved = true;
    walk(s, u, dest, events);
    if (!standing(u)) nextTurn(s, events);
  } else if (action.t === 'use') {
    const a = action.a;
    if (!u.abil.includes(a) || !ready(s, u, a) || !canTarget(s, u, a, action)) return null;
    const ab = stats(a, u);
    if (ab.slot === 'a') s.acted = true;
    else s.bonus = true;
    if (ab.cd) u.cd[a] = ab.cd + 1; // counted down at the start of the user's turns
    if (u.uses[a]) u.uses[a]--;
    const wasHidden = u.st.hidden;
    resolve(s, u, a, action.x, action.y, events);
    if (wasHidden && ab.dmg) delete u.st.hidden;
    if (!standing(u)) nextTurn(s, events);
    else judge(s, events);
  } else if (action.t === 'end') {
    endTurn(u);
    nextTurn(s, events);
  } else return null;
  return { state: s, events };
}

/** What an ability would do if it hit: the state afterwards and the events. No dice are used. */
export function simulate(state, a, x, y, from) {
  const s = clone(state);
  const u = active(s);
  if (from) {
    u.x = from.x;
    u.y = from.y;
  }
  const events = [];
  resolve(s, u, a, x, y, events, AVG);
  return { state: s, events };
}

/** Numbers to show before confirming: each victim with chance, expected damage and fate. */
export function preview(s, a, x, y) {
  const u = active(s);
  const ab = stats(a, u);
  const after = simulate(s, a, x, y);
  const victims = [];
  for (const v of s.units) {
    if (v.dead) continue;
    const w = after.state.units[v.id];
    const moved = w.x !== v.x || w.y !== v.y;
    const delta = w.hp - v.hp;
    if (!delta && !moved && !(ab.status && ab.aim !== 'self' && v.x === x && v.y === y)) continue;
    const direct = ab.roll && areaOf(s, u, a, { x, y }).some((p) => p.x === v.x && p.y === v.y) && v.id !== u.id;
    const info = direct ? attackInfo(s, u, a, v) : null;
    victims.push({
      id: v.id, name: v.name, friend: v.side === u.side, delta, moved, info,
      chance: info ? info.chance : null,
      expected: info && ab.dmg ? info.expected : Math.abs(delta),
      fate: w.dead ? (after.events.some((e) => e.e === 'fall' && e.id === v.id) ? 'falls into the pit' : 'drops') : w.down !== null && v.down === null ? 'is knocked down' : '',
    });
  }
  const has = (k) => after.events.some((e) => e.e === k);
  const notes = [];
  if (has('explode')) notes.push('Barrel explodes');
  if (has('ignite')) notes.push('Sets the floor on fire');
  if (has('zap')) notes.push('Lightning runs through the water');
  if (has('bump')) notes.push('Collision damage');
  if (has('shrine')) notes.push('Damages the shrine');
  if (has('break')) notes.push('Breaks a crate');
  return { victims, notes, area: areaOf(s, u, a, { x, y }), after: after.state };
}
