// Practice opponent. It produces the same commands a player does, so it obeys the same rules.
import { aimed, BOOST, CLIMB, CRATES, FIRE, ground, RINGS, ROLL, wrap } from './sim.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v) => Math.round(clamp(v, -1, 1) * 100) / 100;

export function createBot(side, random) {
  let easy = 0; // ticks of flying lazily, so that it can be beaten and shaken off
  let away = 0; // ticks of flying straight on after a close pass, instead of circling for ever
  let trigger = 0; // reaction time before the guns open
  let wander = 0;

  return (state) => {
    const p = state.bodies[side];
    const rival = state.bodies[1 - side];
    if (easy > 0) easy--;
    else if (random() < 0.004) easy = 50 + random() * 90;
    if (random() < 0.02) wander = (random() - 0.5) * 0.5;

    let to = rival;
    const crate = CRATES.find((c, i) => state.taken[RINGS.length + i] <= 0);
    if (p.hp < 30 && crate) to = crate;
    const dx = to.x - p.x;
    const dz = to.z - p.z;
    const flat = Math.hypot(dx, dz);
    const diff = wrap(Math.atan2(-dx, -dz) + (easy > 0 ? wander * 2 : wander * 0.3) - p.yaw);
    if (away > 0) away--;
    else if (to === rival && flat < 16) away = 40 + random() * 50;
    let x = away > 0 ? wander : -diff * 2.2;
    x = clamp(x, -0.85, 0.85) * (easy > 0 ? 0.6 : 1);
    let y = Math.atan2(to.y - p.y, Math.max(8, flat)) / CLIMB;
    // Look ahead for the sea and the islands.
    for (const d of [10, 22]) {
      if (p.y < ground(p.x - Math.sin(p.yaw) * d, p.z - Math.cos(p.yaw) * d) + 5) y = 1;
    }

    let b = 0;
    trigger = rival.down <= 0 && aimed(p, rival) ? trigger + 1 : 0;
    if (trigger > 14 && easy <= 0) b |= FIRE;
    if (flat > 70 && Math.abs(diff) < 0.4 && p.fuel > 0.5) b |= BOOST;
    if (rival.fire && p.cool <= 0 && aimed(rival, p) && random() < 0.02) b |= ROLL;
    return { x: round(x), y: round(y), b };
  };
}
