// Procedural maps, enemy groups and rewards. Everything comes from a short seed code.
import { ABILITIES, BOSSES, CLASSES, ENEMIES, H, ITEMS, THEMES, TRAITS, TWISTS, W } from './data.js';
import { blocking, CARD, idx, inside, int, random, stepCost } from './rules.js';

export const FIGHTS = 5; // the last one is the boss
export const BUDGET = [11, 14, 17, 19, 12]; // enemy points per fight; the boss fight's buys its guards
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** A seeded random stream for one purpose, e.g. stream(code, 'map', 2). */
export function stream(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return { rng: h >>> 0 };
}

export const randomCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * 32)]).join('');
export const showCode = (c) => `${c.slice(0, 3)}-${c.slice(3)}`;
/** The code a person typed, or null if it is not one. */
export function readCode(text) {
  const c = String(text).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return c.length === 6 && [...c].every((x) => ALPHABET.includes(x)) ? c : null;
}

const pick = (r, list) => list[int(r, list.length)];
const shuffle = (r, list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(r, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const between = (r, a, b) => a + int(r, b - a + 1);
const blank = () => Array.from({ length: W * H }, () => ({ k: 'floor', z: 0, s: null, o: null }));

/** True when every walkable tile can be walked to from every other. */
export function connected(tiles) {
  const open = tiles.map((t, i) => (blocking(t) ? -1 : i)).filter((i) => i >= 0);
  if (!open.length) return false;
  const seen = new Set([open[0]]);
  for (const i of seen) {
    const [x, y] = [i % W, Math.floor(i / W)];
    for (const [dx, dy] of CARD) {
      const j = idx(x + dx, y + dy);
      if (inside(x + dx, y + dy) && stepCost(tiles[i], tiles[j]) < Infinity) seen.add(j);
    }
  }
  return seen.size === open.length;
}

/** Scatters terrain over the rows top..bottom. */
function decorate(r, tiles, top, bottom, plan) {
  const free = (x, y) => inside(x, y) && y >= top && y <= bottom && tiles[idx(x, y)].k === 'floor' && !tiles[idx(x, y)].o && !tiles[idx(x, y)].s;
  const spot = () => {
    for (let n = 0; n < 40; n++) {
      const x = int(r, W);
      const y = between(r, top, bottom);
      if (free(x, y)) return [x, y];
    }
    return null;
  };
  const blob = (size, set) => {
    let at = spot();
    for (let n = 0; at && n < size; n++) {
      set(tiles[idx(...at)]);
      const next = shuffle(r, CARD).map(([dx, dy]) => [at[0] + dx, at[1] + dy]).find(([x, y]) => free(x, y));
      at = next || spot();
    }
  };
  for (let i = 0; i < plan.hills; i++) {
    const x = between(r, 0, W - 3);
    const y = between(r, top, Math.max(top, bottom - 1));
    const w = between(r, 2, 3);
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < w; dx++) if (free(x + dx, y + dy)) tiles[idx(x + dx, y + dy)].z = 1;
    if (random(r) < 0.35 && free(x + 1, y)) tiles[idx(x + 1, y)].z = 2;
  }
  for (let i = 0; i < plan.walls; i++) blob(between(r, 1, 2), (t) => { t.k = 'wall'; t.z = 0; });
  for (let i = 0; i < plan.pits; i++) blob(between(r, 1, 2), (t) => { t.k = 'pit'; t.z = 0; });
  for (let i = 0; i < plan.water; i++) blob(between(r, 4, 7), (t) => { t.s = 'water'; t.z = 0; });
  for (let i = 0; i < plan.oil; i++) blob(between(r, 2, 4), (t) => { t.s = 'oil'; });
  for (const [kind, n] of [['barrel', plan.barrels], ['crate', plan.crates], ['rock', plan.rocks], ['spring', plan.springs]]) {
    for (let i = 0; i < n; i++) {
      const at = spot();
      if (at) tiles[idx(...at)].o = kind;
    }
  }
}

const planFor = (r, theme) => ({
  hills: between(r, 1, 3), walls: between(r, 1, 3), pits: between(r, 1, 2),
  water: theme === 'grotto' ? 2 : random(r) < 0.5 ? 1 : 0,
  oil: theme === 'forge' ? 2 : between(r, 0, 1), barrels: between(r, 1, 3), crates: between(r, 1, 3), rocks: between(r, 0, 2), springs: 0,
});

/** Retries until the map holds together; `make` fills a fresh set of tiles. */
function build(r, make) {
  for (let n = 0; n < 60; n++) {
    const tiles = blank();
    make(tiles);
    if (connected(tiles)) return tiles;
  }
  return blank();
}

/** Point symmetric arena: whatever one team sees, the other does too. */
export function duelMap(code) {
  const r = stream(code, 'duel');
  const theme = int(r, THEMES.length);
  const plan = planFor(r, THEMES[theme].id);
  for (const k of ['pits', 'walls', 'barrels', 'crates', 'rocks', 'hills']) plan[k] = Math.ceil(plan[k] / 2);
  plan.water = Math.min(1, plan.water);
  plan.oil = Math.min(1, plan.oil);
  const tiles = build(r, (t) => {
    decorate(r, t, 2, 4, plan);
    for (let i = 0; i < (W * H) / 2; i++) t[W * H - 1 - i] = { ...t[i] };
  });
  const spawns = [
    [2, 9], [4, 9], [6, 9],
  ].map(([x, y]) => ({ x, y }));
  return { tiles, theme, spawns: [spawns, spawns.map((p) => ({ x: W - 1 - p.x, y: H - 1 - p.y }))] };
}

/** Buys enemies until the budget is spent (at most six). */
function group(r, budget, fight) {
  const pool = ['gnasher', 'slinger', ...(fight > 0 ? ['brute', 'imp'] : []), ...(fight > 1 ? ['hexer', 'stalker'] : [])];
  const out = [];
  let left = budget;
  while (out.length < 6) {
    const can = pool.filter((k) => ENEMIES[k].cost <= left && !(k === 'hexer' && out.some((e) => e.type === 'hexer')));
    if (!can.length) break;
    const type = pick(r, can);
    out.push({ type, traits: [] });
    left -= ENEMIES[type].cost;
  }
  // Spare points, and some luck later on, become traits.
  for (const e of shuffle(r, out)) {
    if (left < 1 || random(r) > 0.3 + fight * 0.15) continue;
    e.traits.push(pick(r, Object.keys(TRAITS)));
    left -= 1;
  }
  return out;
}

export const costOf = (e) => ENEMIES[e.type].cost + e.traits.length;

export const bossOf = (code) => pick(stream(code, 'boss'), BOSSES);

export function dungeonFight(code, fight) {
  const r = stream(code, 'fight', fight);
  const boss = fight === FIGHTS - 1 ? bossOf(code) : null;
  const order = shuffle(stream(code, 'themes'), THEMES.map((_, i) => i));
  const theme = boss ? THEMES.findIndex((t) => t.id === { warden: 'crypt', kiln: 'forge', tide: 'grotto' }[boss]) : order[fight % order.length];
  // Each twist appears at most once per run; the first fight is plain.
  const twists = shuffle(stream(code, 'twists'), Object.keys(TWISTS).filter((t) => t !== 'none'));
  const twist = boss || fight === 0 ? 'none' : twists[fight - 1];
  const plan = planFor(r, THEMES[theme].id);
  if (boss === 'tide') plan.water = 3;
  if (boss === 'kiln') plan.oil = 3;
  if (twist === 'springs') plan.springs = 2;

  const tiles = build(r, (t) => {
    decorate(r, t, 2, 6, plan);
    if (twist === 'shrine') Object.assign(t[idx(between(r, 2, 5), 6)], { k: 'floor', z: 0, s: null, o: 'shrine', hp: 4 });
  });

  const heroes = shuffle(r, [2, 3, 4, 5]).map((x, i) => ({ x, y: i < 2 ? 9 : 8 }));
  const room = [];
  for (let y = 0; y <= 2; y++) for (let x = 0; x < W; x++) if (!blocking(tiles[idx(x, y)]) && !tiles[idx(x, y)].s && !tiles[idx(x, y)].o) room.push({ x, y });
  const spots = shuffle(r, room);
  const place = (e) => ({ ...e, ...spots.pop() });

  const list = group(r, BUDGET[fight], fight);
  const enemies = (boss ? [{ type: boss, traits: [] }, ...list] : list).map(place);
  const pending = twist === 'reinforce' ? [{ type: 'gnasher', traits: [] }, { type: 'slinger', traits: [] }].map(place) : [];
  return { tiles, theme, twist, boss, enemies, pending, heroes };
}

// ---------- rewards ----------
/** The ways an ability can be improved. */
function upgradesFor(id) {
  const a = ABILITIES[id];
  return [
    (a.dmg || a.heal) && { up: { dmg: 2 }, text: a.heal ? '+2 healing' : '+2 damage' },
    a.uses && { up: { uses: 1 }, text: '+1 use per fight' },
    a.cd > 1 && { up: { cd: 1 }, text: 'Ready one turn sooner' },
    a.range > 1 && { up: { range: 1 }, text: '+1 range' },
  ].filter(Boolean);
}

/** Three cards for one player, each for one of that player's heroes. */
export function rewardsFor(code, fight, player, heroes) {
  const r = stream(code, 'reward', fight, player);
  const mine = heroes.map((h, i) => ({ h, i })).filter((e) => e.h.owner === player);
  const cards = [];
  const upgrade = () => {
    const { h, i } = pick(r, mine);
    const id = pick(r, CLASSES[h.cls].abil.filter((a) => upgradesFor(a).length));
    const u = pick(r, upgradesFor(id));
    return { hero: i, kind: 'upgrade', ability: id, up: u.up, icon: ABILITIES[id].icon, title: ABILITIES[id].name, text: u.text };
  };
  const item = (ids) => {
    const { i } = pick(r, mine);
    const id = pick(r, ids);
    return { hero: i, kind: 'item', item: id, mod: ITEMS[id].mod, icon: ITEMS[id].icon, title: ITEMS[id].name, text: ITEMS[id].text };
  };
  const makers = [upgrade, () => item(Object.keys(ITEMS).filter((k) => k !== 'vigor')), () => (random(r) < 0.5 ? item(['vigor', 'tonic']) : upgrade())];
  for (const make of makers) {
    let card = make();
    for (let n = 0; n < 20 && cards.some((c) => c.hero === card.hero && c.title === card.title); n++) card = make();
    cards.push(card);
  }
  return cards;
}
