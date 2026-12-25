// A dungeon run or a duel: which fight, who the heroes are, rewards, recovery and the save slot.
import { ABILITIES, CLASSES, ENEMIES, H, THEMES, TRAITS, TWISTS, W } from './data.js';
import { duelMap, dungeonFight, FIGHTS, readCode, rewardsFor, stream } from './gen.js';
import { createBattle, int, makeUnit } from './rules.js';

export const SAVE_KEY = 'two-player-names:dungeon';
const VERSION = 1;

/** Hero entries for two players from class ids: [[blue...], [red...]]. */
export function party(code, classes) {
  const r = stream(code, 'names');
  const taken = new Set();
  return classes.flatMap((list, owner) => list.map((cls) => {
    const names = CLASSES[cls].names.filter((n) => !taken.has(n));
    const name = names[int(r, names.length)] || `${CLASSES[cls].names[0]} II`;
    taken.add(name);
    return { cls, name, owner, mods: {}, up: {}, frac: 1 };
  }));
}

export const surpriseClasses = (size, random = Math.random) => {
  const all = Object.keys(CLASSES);
  return [0, 1].map(() => Array.from({ length: size }, () => all[Math.floor(random() * all.length)]));
};

/** The opening state of the current fight. Returns { state, events }. */
export function startFight(run) {
  const f = dungeonFight(run.code, run.fight);
  const heroes = run.heroes.map((h, i) => {
    const u = makeUnit(i, h.cls, { side: 0, owner: h.owner, name: h.name, mods: h.mods, up: h.up, ...f.heroes[i] });
    u.hp = Math.max(1, Math.round(u.max * h.frac));
    return u;
  });
  const foes = f.enemies.map((e, i) => makeUnit(heroes.length + i, e.type, { side: 1, x: e.x, y: e.y, traits: e.traits }));
  return createBattle({ mode: 'dungeon', tiles: f.tiles, units: [...heroes, ...foes], twist: f.twist, pending: f.pending, seed: stream(run.code, 'dice', run.fight).rng });
}

export function newRun(code, classes) {
  const run = { v: VERSION, code, heroes: party(code, classes), fight: 0, phase: 'fight', picked: [false, false], battle: null };
  run.battle = startFight(run).state;
  return run;
}

/** The code picks the map; `dice` lets a rematch on the same map roll differently. */
export function newDuel(code, classes, dice = '') {
  const map = duelMap(code);
  const seen = [0, 0];
  const units = party(code, classes).map((h, i) => makeUnit(i, h.cls, { side: h.owner, owner: h.owner, name: h.name, ...map.spawns[h.owner][seen[h.owner]++] }));
  const battle = createBattle({ mode: 'duel', tiles: map.tiles, units, seed: stream(code, 'dice', dice).rng });
  return { code, theme: map.theme, ...battle };
}

/** Moves the run on once its battle is over. */
export function settle(run) {
  const b = run.battle;
  if (run.phase !== 'fight' || !b.over) return run;
  if (b.over.winner !== 0) run.phase = 'lost';
  else if (run.fight === FIGHTS - 1) run.phase = 'won';
  else {
    run.phase = 'reward';
    run.picked = [false, false];
    // Partial recovery: half of what was lost, and the fallen come back hurt.
    run.heroes.forEach((h, i) => {
      const u = b.units[i];
      h.frac = u.dead || u.down !== null ? 0.45 : (u.hp + (u.max - u.hp) * 0.6) / u.max;
    });
  }
  return run;
}

export const offers = (run, player) => rewardsFor(run.code, run.fight, player, run.heroes);

/** One player takes a reward; once both have, the next fight starts. */
export function choose(run, player, n) {
  if (run.phase !== 'reward' || run.picked[player]) return null;
  const card = offers(run, player)[n];
  if (!card) return null;
  const hero = run.heroes[card.hero];
  const add = (into, from) => { for (const [k, v] of Object.entries(from)) into[k] = (into[k] || 0) + v; };
  if (card.up) add((hero.up[card.ability] ||= {}), card.up);
  else add(hero.mods, card.mod);
  run.picked[player] = true;
  if (run.picked[0] && run.picked[1]) {
    run.fight++;
    run.phase = 'fight';
    const next = startFight(run);
    run.battle = next.state;
    return next.events;
  }
  return [];
}

// ---------- saving ----------
const num = (v) => Number.isFinite(v);
const int0 = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const nums = (v) => obj(v) && Object.values(v).every(num);
const has = (table, k) => Object.hasOwn(table, k);

// Names and reasons end up in innerHTML, and may come from the other phone: letters and punctuation only.
const text = (v) => typeof v === 'string' && /^[A-Za-z ,:'-]{0,80}$/.test(v);
const goodUp = (up) => obj(up) && Object.entries(up).every(([a, v]) => has(ABILITIES, a) && nums(v));
const STATUSES = ['burn', 'stun', 'slow', 'hidden', 'bless'];

const goodUnit = (u, i) => obj(u) && u.id === i && (has(CLASSES, u.type) || has(ENEMIES, u.type)) && int0(u.x, W) && int0(u.y, H)
  && int0(u.side, 2) && (u.owner === null || int0(u.owner, 2)) && text(u.name) && ['hp', 'max', 'def', 'atk', 'dmg', 'speed'].every((k) => num(u[k]))
  && Array.isArray(u.abil) && u.abil.every((a) => has(ABILITIES, a)) && goodUp(u.up) && nums(u.st) && Object.keys(u.st).every((k) => STATUSES.includes(k))
  && nums(u.cd) && nums(u.uses) && (u.down === null || num(u.down)) && typeof u.dead === 'boolean' && Array.isArray(u.traits) && u.traits.every((t) => has(TRAITS, t));

const goodTile = (t) => obj(t) && ['floor', 'wall', 'pit'].includes(t.k) && int0(t.z, 3) && [null, 'water', 'oil', 'fire'].includes(t.s)
  && [null, 'crate', 'barrel', 'rock', 'spring', 'shrine'].includes(t.o) && (t.hp === undefined || int0(t.hp, 10));

function goodBattle(b, mode = 'dungeon') {
  return obj(b) && b.mode === mode && Array.isArray(b.tiles) && b.tiles.length === W * H && b.tiles.every(goodTile)
    && Array.isArray(b.units) && b.units.length > 0 && b.units.length <= 40 && b.units.every(goodUnit)
    && Array.isArray(b.order) && b.order.length >= b.units.length && b.order.length <= b.units.length + 1 && b.order.every((i) => int0(i, b.units.length))
    && int0(b.turn, b.order.length) && ['round', 'move', 'rng', 'cap', 'hard', 'collapse'].every((k) => num(b[k]))
    && has(TWISTS, b.twist) && Array.isArray(b.warn) && b.warn.every((i) => int0(i, W * H))
    && Array.isArray(b.pending) && b.pending.every((p) => obj(p) && has(ENEMIES, p.type) && int0(p.x, W) && int0(p.y, H))
    && obj(b.stats) && (b.over === null || (obj(b.over) && [-1, 0, 1].includes(b.over.winner) && text(b.over.why)))
    && (b.over !== null || (!b.units[b.order[b.turn]].dead && b.units[b.order[b.turn]].down === null));
}

/** The saved run, or null if there is none or it cannot be trusted. `ended` also accepts a finished one. */
export function parseSave(json, ended = false) {
  try {
    const run = JSON.parse(json);
    const ok = obj(run) && run.v === VERSION && readCode(run.code) === run.code && int0(run.fight, FIGHTS)
      && (ended ? ['fight', 'reward', 'won', 'lost'] : ['fight', 'reward']).includes(run.phase) && Array.isArray(run.picked) && run.picked.length === 2
      && Array.isArray(run.heroes) && run.heroes.length === 4
      && run.heroes.every((h) => obj(h) && has(CLASSES, h.cls) && text(h.name) && int0(h.owner, 2) && num(h.frac) && nums(h.mods) && goodUp(h.up))
      && [0, 1].every((p) => run.heroes.some((h) => h.owner === p))
      && goodBattle(run.battle) && run.heroes.every((h, i) => run.battle.units[i]?.type === h.cls);
    return ok ? run : null;
  } catch {
    return null;
  }
}

/** A duel received from the other phone, or null. Duels are never saved. */
export function parseDuel(json) {
  try {
    const duel = JSON.parse(json);
    const ok = obj(duel) && readCode(duel.code) === duel.code && int0(duel.theme, THEMES.length) && goodBattle(duel.state, 'duel')
      && int0(duel.state.first, 2) && duel.state.units.length === 6 && duel.state.units.every((u) => has(CLASSES, u.type) && u.side === u.owner);
    return ok ? duel : null;
  } catch {
    return null;
  }
}

export function saveRun(run, storage = globalThis.localStorage, key = SAVE_KEY) {
  try {
    if (run.phase === 'won' || run.phase === 'lost') storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(run));
  } catch { /* private mode or full storage: play on without a save */ }
}
export function loadRun(storage = globalThis.localStorage, key = SAVE_KEY) {
  try {
    return parseSave(storage.getItem(key));
  } catch {
    return null;
  }
}

