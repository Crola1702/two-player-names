// Wizard duel rules for duo3d.js: movement, mana, the five spells, rounds. No DOM, so tests run it
// in Node. Spells fly in straight lines from where and when they were cast, so a hit can be judged
// against what each player was looking at.
import { DT } from '../duo3d-sync.js';
import { FIRE, ICE, SHIELD, STORM, WAVE } from './glyph.js';
import { createBot } from './bot.js';

export { FIRE, ICE, SHIELD, STORM, WAVE };
export const VERSION = 1; // bump whenever rules or messages change
export const ROUNDS = 3; // rounds won to take the match
export const MOST = 7; // rounds played at most
export const LIMIT = 35; // seconds per round
export const HP = 100;
export const MANA = 100;
export const REGEN = 13; // mana a second
export const SPEED = 6;
export const COOL = 0.45;
export const SHIELD_TIME = 1.2;
export const SLOW_TIME = 2.5;
export const STUN_TIME = 0.7;
const JUMP_V = 7;
const GRAVITY = 20;
export const HOVER = 0.4; // higher than this and a shockwave passes under you
export const HALF_X = 7;
export const NEAR = 7; // each platform runs from NEAR to FAR metres from the middle
export const FAR = 15;
export const INTERP = 6; // ticks the guest sees the host in the past, as in duo3d-sync.js
export const MAX_LAG = 30;
const PAUSE = 150; // ticks between rounds
const READY = 60;
export const JUMP = 1;
export const CONTROLS = { stick: true, buttons: [{ id: 'jump', label: 'JUMP', keys: ['Space'] }] };

// Index by spell id. reach: hit radius, or half width of the wave; delay: seconds before a storm strikes.
export const SPELLS = [null,
  { name: 'FIRE BOLT', cost: 20, damage: 22, speed: 15, reach: 1.1 },
  { name: 'ICE SHARD', cost: 25, damage: 14, speed: 11, reach: 1.5 },
  { name: 'SHIELD', cost: 20 },
  { name: 'STORM', cost: 35, damage: 32, delay: 1.1, reach: 2 },
  { name: 'SHOCKWAVE', cost: 30, damage: 24, speed: 10, reach: 4.5 },
];

export const side = (i) => (i ? -1 : 1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FIELDS = ['x', 'y', 'z', 'yaw', 'vy', 'hang', 'hp', 'mana', 'shield', 'slow', 'stun', 'cool', 'still', 'nonce', 'casts', 'last', 'seen', 'held', 'wins'];

function reset(p, i) {
  Object.assign(p, { x: 0, y: 0, z: 11 * side(i), yaw: i ? Math.PI : 0, vy: 0, hang: 0, hp: HP, mana: 60, shield: 0, slow: 0, stun: 0, cool: 0 });
}

function wizard(i) {
  const p = Object.fromEntries(FIELDS.map((f) => [f, 0]));
  reset(p, i);
  return p;
}

export function create() {
  return {
    bodies: [wizard(0), wizard(1)],
    spells: [], // { k, by, c (cast number), x, z, dx, dz, born, r (reflected), a (age judged, host only) }
    round: 1,
    start: 0, // tick the round began
    pause: 0,
    made: [0, 0], // host only: casts already turned into spells
    trail: [[], []], // host only: where each wizard was, to lead shots and see what the guest saw
    events: [],
    over: null,
  };
}

/** One tick of one wizard. Deterministic: the guest replays it to predict its own. */
export function control(state, i, cmd) {
  const p = state.bodies[i];
  const pressed = cmd.b & ~p.held;
  p.held = cmd.b;
  if (cmd.a) p.seen = cmd.a >> 5; // the host tick the guest was looking at
  if (p.still > 0) return;
  const s = side(i);
  const v = SPEED * (p.slow > 0 ? 0.45 : 1) * DT;
  const m = Math.max(1, Math.hypot(cmd.x, cmd.y));
  p.x = clamp(p.x + (cmd.x / m) * s * v, -HALF_X, HALF_X);
  p.z = s * clamp(p.z * s - (cmd.y / m) * v, NEAR, FAR);
  if (pressed & JUMP && p.y <= 0) {
    p.vy = JUMP_V;
    p.hang = 0;
  }
  if (p.y > 0 || p.vy > 0) {
    p.vy -= GRAVITY * DT;
    p.y += p.vy * DT;
    if (p.y <= 0) p.y = p.vy = 0;
  }
  // A cast is a spell number with a two bit counter, repeated in every command until the next one.
  const nonce = (cmd.a >> 3) & 3;
  const spell = cmd.a & 7;
  if (!nonce || nonce === p.nonce) return;
  p.nonce = nonce;
  if (!canCast(p, spell)) return;
  p.mana -= SPELLS[spell].cost;
  p.cool = COOL;
  p.last = spell;
  p.casts = (p.casts + 1) % 1000;
  if (spell === SHIELD) p.shield = SHIELD_TIME;
}

export const canCast = (p, spell) => !!SPELLS[spell] && p.still <= 0 && p.stun <= 0 && p.cool <= 0 && p.mana >= SPELLS[spell].cost;

/** How many ticks late player i sees the world. The host never. */
export function lagOf(state, i) {
  const seen = state.bodies[i].seen;
  if (!i || !seen) return 0;
  const late = (state.tick - seen) & 2047;
  return late > 1000 ? 0 : clamp(late + INTERP, 0, MAX_LAG);
}

/** Where a travelling spell is `age` ticks after it was cast. */
export const place = (s, age) => {
  const d = (SPELLS[s.k].speed || 0) * age * DT;
  return { x: s.x + s.dx * d, z: s.z + s.dz * d };
};

export const LEAD = 0.9; // how much of the target's drift a bolt allows for
export const VEL = 8; // ticks over which that drift is measured

/** Where to send a travelling spell from p, at a target that was at `was` VEL ticks before `t`. */
export function aimAt(p, t, was, speed) {
  const eta = (Math.hypot(t.x - p.x, t.z - p.z) / speed) * LEAD;
  const x = clamp(t.x + ((t.x - was.x) / (VEL * DT)) * eta, -HALF_X, HALF_X) - p.x;
  const z = t.z + ((t.z - was.z) / (VEL * DT)) * eta - p.z;
  const d = Math.hypot(x, z) || 1;
  return { dx: x / d, dz: z / d };
}

function launch(state, by, spell) {
  if (spell === SHIELD) return;
  const p = state.bodies[by];
  // The guest aims at what it saw.
  const trail = state.trail[1 - by];
  const back = Math.max(0, trail.length - 1 - (by === 1 ? lagOf(state, 1) : 0));
  const t = trail[back] || state.bodies[1 - by];
  const at = { k: spell, by, c: p.casts, x: p.x, z: p.z, dx: 0, dz: -side(by), born: state.tick, r: 0, a: 0 };
  if (spell === STORM) Object.assign(at, { x: t.x, z: t.z });
  else if (spell === WAVE) at.x = t.x;
  else Object.assign(at, aimAt(p, t, trail[Math.max(0, back - VEL)] || t, SPELLS[spell].speed));
  if (state.spells.length < 12) state.spells.push(at);
}

function hurt(state, to, spell) {
  const p = state.bodies[to];
  p.hp = Math.max(0, p.hp - SPELLS[spell].damage);
  if (spell === ICE) p.slow = SLOW_TIME;
  state.events.push({ k: 'hit', to, s: spell });
}

/** Moves spell s up to the age its target sees. True once it is gone. */
function judge(state, s) {
  const to = 1 - s.by;
  const t = state.bodies[to];
  const spec = SPELLS[s.k];
  const until = state.tick - s.born - lagOf(state, to);
  while (s.a < until) {
    s.a++;
    if (s.k === STORM) {
      if (s.a < spec.delay / DT) continue;
      state.events.push({ k: 'strike', x: s.x, z: s.z });
      if (Math.hypot(t.x - s.x, t.z - s.z) < spec.reach) hurt(state, to, STORM);
      return true;
    }
    const now = place(s, s.a);
    if (s.k === WAVE) {
      const was = place(s, s.a - 1);
      if ((t.z - was.z) * (t.z - now.z) <= 0 && Math.abs(t.x - s.x) < spec.reach && t.y < HOVER) {
        if (t.shield > 0) {
          t.shield = 0;
          t.stun = STUN_TIME;
          state.events.push({ k: 'break', to });
        }
        hurt(state, to, WAVE);
        return true;
      }
    } else if (Math.hypot(t.x - now.x, t.z - now.z) < spec.reach) {
      if (t.shield > 0) {
        if (s.k === FIRE) {
          // Thrown back at whoever cast it, from the shield, from now.
          const p = state.bodies[s.by];
          const d = Math.hypot(p.x - t.x, p.z - t.z) || 1;
          Object.assign(s, { by: to, r: 1, x: t.x, z: t.z, dx: (p.x - t.x) / d, dz: (p.z - t.z) / d, born: state.tick, a: 0 });
          state.events.push({ k: 'reflect', to });
          return false;
        }
        state.events.push({ k: 'block', to });
      } else hurt(state, to, s.k);
      return true;
    }
    if (Math.abs(now.z) > FAR + 4 || Math.abs(now.x) > HALF_X + 7) return true;
  }
  return false;
}

/** A fire bolt and the other side's ice destroy each other. */
function clash(state) {
  for (const f of state.spells) {
    if (f.k !== FIRE || f.gone) continue;
    const a = place(f, state.tick - f.born);
    const ice = state.spells.find((s) => {
      if (s.k !== ICE || s.by === f.by || s.gone) return false;
      const b = place(s, state.tick - s.born);
      return Math.hypot(a.x - b.x, a.z - b.z) < 0.9;
    });
    if (!ice) continue;
    f.gone = ice.gone = true;
    state.events.push({ k: 'clash', x: a.x, z: a.z });
  }
  state.spells = state.spells.filter((s) => !s.gone);
}

function endRound(state) {
  const [a, b] = state.bodies;
  const w = a.hp > b.hp ? 0 : b.hp > a.hp ? 1 : -1;
  if (w >= 0) state.bodies[w].wins++;
  state.events.push({ k: 'round', w });
  state.spells.length = 0;
  const name = (i) => (i ? 'Red 2' : 'Blue 1');
  if (a.wins >= ROUNDS || b.wins >= ROUNDS || state.round >= MOST) {
    const top = a.wins > b.wins ? 0 : b.wins > a.wins ? 1 : -1;
    state.over = { winner: top, detail: top < 0 ? `A drawn duel, ${a.wins} rounds each.` : `${name(top)} wins the duel, ${state.bodies[top].wins} rounds to ${state.bodies[1 - top].wins}.` };
    return;
  }
  state.pause = PAUSE;
  for (const p of state.bodies) p.still = PAUSE;
}

/** Spells, timers and rounds, once per tick after control(). */
export function step(state) {
  const { bodies } = state;
  if (state.pause > 0) {
    bodies.forEach((p) => { p.still = state.pause + READY; });
    if (--state.pause > 0) return;
    state.round++;
    state.start = state.tick + READY;
    bodies.forEach((p, i) => {
      reset(p, i);
      p.still = READY;
    });
    state.trail.forEach((t) => { t.length = 0; });
    return;
  }
  bodies.forEach((p, i) => {
    state.trail[i].push({ x: p.x, z: p.z });
    if (state.trail[i].length > MAX_LAG + VEL + 1) state.trail[i].shift();
  });

  bodies.forEach((p, i) => {
    for (const k of ['shield', 'slow', 'stun', 'cool']) p[k] = Math.max(0, p[k] - DT);
    // A phone that stops sending commands cannot hang in the air.
    if (p.y > 0 && ++p.hang > 60) p.y = p.vy = 0;
    if (p.still > 0) p.still--;
    else p.mana = Math.min(MANA, p.mana + REGEN * DT);
    if (p.casts !== state.made[i]) {
      state.made[i] = p.casts;
      state.events.push({ k: 'cast', by: i, s: p.last });
      launch(state, i, p.last);
    }
  });

  clash(state);
  // Both are judged before anyone falls, so neither phone strikes first.
  state.spells = state.spells.filter((s) => !judge(state, s));

  if (bodies.some((p) => p.hp <= 0) || (state.tick - state.start) * DT >= LIMIT) endRound(state);
}

// ---------- what the guest receives besides the wizards ----------
const r2 = (v) => Math.round(v * 100) / 100;
export const save = (state) => ({
  r: state.round,
  t: state.start,
  p: state.pause,
  s: state.spells.map((s) => [s.k, s.by, s.c, r2(s.x), r2(s.z), Math.round(s.dx * 1000) / 1000, Math.round(s.dz * 1000) / 1000, s.born, s.r]),
});

const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
export function load(state, g) {
  if (!int(g?.r, 1, MOST) || !int(g.t, -1000, 1e8) || !int(g.p, 0, PAUSE) || !Array.isArray(g.s) || g.s.length > 12) return false;
  const ok = (s) => Array.isArray(s) && s.length === 9 && int(s[0], FIRE, WAVE) && s[0] !== SHIELD && int(s[1], 0, 1) && int(s[2], 0, 999)
    && num(s[3], -40, 40) && num(s[4], -40, 40) && num(s[5], -1, 1) && num(s[6], -1, 1) && int(s[7], 0, 1e8) && int(s[8], 0, 1);
  if (!g.s.every(ok)) return false;
  state.round = g.r;
  state.start = g.t;
  state.pause = g.p;
  state.spells = g.s.map(([k, by, c, x, z, dx, dz, born, r]) => ({ k, by, c, x, z, dx, dz, born, r }));
  return true;
}

export function event(e) {
  const who = (v) => v === 0 || v === 1;
  return (e.k === 'cast' && who(e.by) && int(e.s, FIRE, WAVE)) || (e.k === 'hit' && who(e.to) && int(e.s, FIRE, WAVE))
    || ((e.k === 'block' || e.k === 'reflect' || e.k === 'break') && who(e.to))
    || ((e.k === 'clash' || e.k === 'strike') && num(e.x, -40, 40) && num(e.z, -40, 40))
    || (e.k === 'round' && (who(e.w) || e.w === -1));
}

export const RULES = {
  countdown: 180, create, fields: FIELDS, control, step, save, load, event, snap: 3,
  bot: (random) => createBot(1, random),
};
