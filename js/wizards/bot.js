// Practice opponent. It produces the same commands a player does: it notices a spell after a human
// reaction time, picks a counter (not always the right one) and otherwise draws a spell now and then.
import { DT } from '../duo3d-sync.js';
import { canCast, FIRE, ICE, JUMP, SHIELD, side, SPELLS, STORM, WAVE, HALF_X, place } from './sim.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBot(me, random) {
  const s = side(me);
  let nonce = 0;
  let word = 0; // the cast now being sent
  let queued = null; // { spell, at } a glyph being drawn
  let next = 60;
  let tick = 0;
  let drift = 0;
  let depth = 11;
  const plans = new Map(); // spell key -> what to do about it, and when it was noticed

  const draw = (spell, seconds) => {
    if (!queued) queued = { spell, at: tick + Math.round(seconds / DT) };
  };

  function plan(state, p, spell) {
    const r = random();
    const react = tick + Math.round((0.28 + random() * 0.3) / DT);
    const can = (k) => p.mana >= SPELLS[k].cost;
    let act = 'none';
    if (r > 0.18) { // the rest of the time it simply misjudges
      if (spell.k === FIRE) act = can(SHIELD) && random() < 0.55 ? 'shield' : 'dodge';
      else if (spell.k === ICE) act = can(FIRE) && random() < 0.35 ? 'burn' : can(SHIELD) && random() < 0.6 ? 'shield' : 'dodge';
      else if (spell.k === STORM) act = 'dodge';
      else act = 'jump';
    }
    return { act, react, way: p.x > 3 ? -1 : p.x < -3 ? 1 : random() < 0.5 ? -1 : 1, done: false };
  }

  return (state) => {
    tick++;
    const p = state.bodies[me];
    const rival = state.bodies[1 - me];
    if (p.still > 0 || state.tick < 0) {
      queued = null;
      plans.clear();
      next = tick + 40 + Math.round(random() * 50);
      return { x: 0, y: 0, b: 0, a: word };
    }
    let x = 0;
    let b = 0;
    const live = new Set();
    for (const spell of state.spells) {
      if (spell.by === me) continue;
      const key = `${spell.c}.${spell.r}`;
      live.add(key);
      if (!plans.has(key)) plans.set(key, plan(state, p, spell));
      const q = plans.get(key);
      if (tick < q.react) continue;
      const speed = SPELLS[spell.k].speed;
      // Seconds until it arrives.
      const eta = spell.k === STORM ? SPELLS[STORM].delay - (state.tick - spell.born) * DT
        : Math.abs(place(spell, state.tick - spell.born).z - p.z) / (speed || 1);
      if (q.act === 'dodge') {
        if (spell.k === STORM) {
          if (Math.hypot(p.x - spell.x, p.z - spell.z) < SPELLS[STORM].reach + 0.5) x = q.way;
        } else if (eta < 1.2) x = q.way;
      } else if (q.act === 'shield' && !q.done && eta < 0.75) {
        draw(SHIELD, 0.2);
        q.done = true;
      } else if (q.act === 'burn' && !q.done) {
        draw(FIRE, 0.15);
        q.done = true;
      } else if (q.act === 'jump' && eta < 0.33 && eta > 0.05 && Math.abs(p.x - spell.x) < SPELLS[WAVE].reach) b = JUMP;
    }
    for (const key of plans.keys()) if (!live.has(key)) plans.delete(key);

    if (tick >= next && !queued) {
      next = tick + Math.round((0.9 + random() * 1.3) / DT);
      // A shield up is an invitation to break it.
      const spell = rival.shield > 0.4 && p.mana >= SPELLS[WAVE].cost ? WAVE
        : [FIRE, FIRE, ICE, ICE, STORM, STORM, WAVE][Math.floor(random() * 7)];
      if (p.mana >= SPELLS[spell].cost + (spell === FIRE ? 0 : 8)) draw(spell, 0.3 + random() * 0.25);
    }
    if (queued && tick >= queued.at && (canCast(p, queued.spell) || tick > queued.at + 30)) {
      nonce = (nonce % 3) + 1;
      word = (nonce << 3) | queued.spell;
      queued = null;
    }
    if (tick % 70 === 1) {
      drift = clamp((random() * 2 - 1) * HALF_X * 0.8, -5, 5);
      depth = 9 + random() * 4;
    }
    if (!x) x = Math.abs(drift - p.x) > 0.5 ? Math.sign(drift - p.x) * 0.6 : 0;
    const back = p.z * s - depth;
    return { x: x * s, y: Math.abs(back) > 0.5 ? Math.sign(back) * 0.5 : 0, b, a: word };
  };
}
