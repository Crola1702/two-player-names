// Practice opponent. It produces the same commands a player does, so it obeys the same rules.
import { point, sampleAt, wrapS } from './track.js';
import { BOXES, BRAKE, DRIFT, ITEM, PUCK, SHIELD, SLICK, TURBO } from './sim.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBot(side, random) {
  let wander = 0;
  let wanderTo = 0;
  let hold = 0; // ticks before the next item use
  let slack = 0; // ticks of easing off, so that it can be caught
  let drifting = false;
  let pressed = false;

  return (state) => {
    const k = state.bodies[side];
    const rival = state.bodies[1 - side];
    if (random() < 0.01) wanderTo = (random() - 0.5) * 3.5;
    wander += (wanderTo - wander) * 0.02;
    const ahead = k.s + 5 + Math.max(0, k.v) * 0.35;
    // Without an item, lean towards the next box on the way.
    let lat = sampleAt(ahead).line + wander;
    if (!k.item) {
      const box = BOXES.find((b, i) => !state.boxes[i] && wrapS(b.s - k.s) < 25 && Math.abs(b.lat - lat) < 3);
      if (box) lat = box.lat;
    }
    const to = point(ahead, clamp(lat, -5.5, 5.5));
    const diff = wrap(Math.atan2(k.x - to.x, k.z - to.z) - k.yaw);
    let x = clamp(-diff * 3, -1, 1);
    let b = 0;

    const bend = sampleAt(k.s + 9).curve;
    if (!drifting && Math.abs(bend) > 0.035 && k.v > 13 && Math.abs(x) > 0.3 && Math.sign(x) === -Math.sign(bend)) drifting = true;
    if (drifting && (Math.abs(sampleAt(k.s + 6).curve) < 0.022 || Math.abs(diff) > 0.9 || (k.drift && Math.sign(x) === -k.drift && Math.abs(x) > 0.7) || k.v < 9)) drifting = false;
    if (drifting) {
      b |= DRIFT;
      // While drifting the stick only tightens or widens the arc.
      if (k.drift) x = clamp((-diff * 2.6 * k.drift - 1.45) / 0.95, -1, 1) * k.drift;
    }
    if (Math.abs(diff) > 1.1 && k.v > 11) b |= BRAKE;

    if (slack > 0) slack--;
    else if (random() < 0.002) slack = 50 + random() * 90;
    if (slack > 0 && k.v > 16 && k.boost <= 0) b |= BRAKE;

    if (hold > 0) hold--;
    const gap = rival.dist - k.dist;
    const facing = Math.abs(wrap(Math.atan2(k.x - rival.x, k.z - rival.z) - k.yaw));
    const use = k.item && hold <= 0 && (
      k.item === SHIELD ? random() < 0.01 || state.bodies[2 + 1 - side].on
        : k.item === TURBO ? Math.abs(sampleAt(k.s + 14).curve) < 0.015 && Math.abs(diff) < 0.2
          : k.item === SLICK ? (gap < -3 && gap > -30) || random() < 0.004
            : k.item === PUCK && gap > 4 && gap < 40 && facing < 0.2);
    if (use && !pressed) {
      b |= ITEM;
      hold = 90 + random() * 90;
    }
    pressed = !!use;
    return { x: Math.round(x * 100) / 100, b };
  };
}
