// The practice partner. It produces the same commands a player does, so it obeys the same rules:
// it turns at a human pace, hesitates, stays near you, gets you up and leaves you plenty to shoot.
import { AMMO, BOARD, BOARDS, FIRE, GUNS, POOL, PRICE, READY, RIFLE, STACKS, pick } from './sim.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createBot(side, random) {
  let yaw = 0;
  let target = -1;
  let think = 0;
  let wobble = 0;
  let wait = 0; // ticks into the break
  let strafe = 1;

  return (state) => {
    const me = state.bodies[side];
    const mate = state.bodies[1 - side];
    let x = 0;
    let y = 0;
    let b = 0;
    let a = 0;
    const cmd = () => ({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, yaw: Math.round(wrap(yaw) * 1000) / 1000, b, a });
    if (me.down) return cmd();

    /** Walks towards a point, whatever way it is looking. */
    const go = (px, pz) => {
      let dx = px - me.x;
      let dz = pz - me.z;
      const d = Math.hypot(dx, dz) || 1;
      // Lean around a lumber stack that is just ahead.
      for (const s of STACKS) {
        const sx = me.x - s.x;
        const sz = me.z - s.z;
        const gap = Math.hypot(sx, sz);
        if (gap < s.r + 1.3) { dx += (sx / gap) * d * 1.2 - (sz / gap) * d * 0.6; dz += (sz / gap) * d * 1.2 + (sx / gap) * d * 0.6; }
      }
      const m = Math.hypot(dx, dz) || 1;
      x = clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / m, -1, 1);
      y = clamp((-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / m, -1, 1);
    };

    // The nearest threat to either of us, looked at again a few times a second.
    if (--think <= 0 || !state.bodies[2 + target]?.kind) {
      think = 20 + Math.floor(random() * 20);
      wobble = (random() - 0.5) * 0.1;
      if (random() < 0.05) strafe = -strafe;
      let best = Infinity;
      target = -1;
      for (let n = 0; n < POOL; n++) {
        const q = state.bodies[2 + n];
        if (!q.kind) continue;
        const d = Math.min(Math.hypot(q.x - me.x, q.z - me.z), Math.hypot(q.x - mate.x, q.z - mate.z) + 1.5);
        if (d < best) [target, best] = [n, d];
      }
    }
    const foe = target >= 0 ? state.bodies[2 + target] : null;
    const look = foe || (mate.down ? mate : null);
    let off = Math.PI;
    if (look) {
      const want = Math.atan2(me.x - look.x, me.z - look.z) + wobble;
      off = wrap(want - yaw);
      yaw += clamp(off, -0.06, 0.06);
    } else yaw += clamp(wrap(mate.yaw - yaw), -0.03, 0.03);

    const apart = Math.hypot(mate.x - me.x, mate.z - me.z);
    const close = foe ? Math.hypot(foe.x - me.x, foe.z - me.z) : Infinity;
    if (mate.down && close > 2.2) go(mate.x, mate.z);
    else if (close < 3.5) {
      // Back off, and sideways so as not to be cornered.
      go(me.x * 0.4 - (foe.x - me.x) + (foe.z - me.z) * strafe, me.z * 0.4 - (foe.z - me.z) - (foe.x - me.x) * strafe);
      if (Math.abs(me.x) > 9.5 || Math.abs(me.z) > 9.5) go(0, 0);
    } else if (apart > 4) go(mate.x, mate.z);
    else {
      // Out of your line of sight: nobody likes a partner standing in front.
      const fx = -Math.sin(mate.yaw);
      const fz = -Math.cos(mate.yaw);
      const off = (me.x - mate.x) * -fz + (me.z - mate.z) * fx; // to their right
      if ((me.x - mate.x) * fx + (me.z - mate.z) * fz > -0.6 && Math.abs(off) < 2.2) {
        const side = off < 0 ? -1 : 1;
        go(mate.x - fz * side * 2.6 - fx * 1.2, mate.z + fx * side * 2.6 - fz * 1.2);
      }
    }

    if (foe) {
      const hit = pick(state, side);
      if (hit && close < 16 && Math.abs(off) < 0.2 && random() < 0.75) b |= FIRE;
    } else if (me.ammo < GUNS[me.gun].mag * 0.6 && me.reload <= 0) b |= 2;
    // A full magazine of a pistol lasts; let go now and then like a thumb does.
    if (foe && random() < 0.05) b &= ~FIRE;

    if (state.rest) {
      wait++;
      if (wait % 30 === 20) {
        if (!me.rifle && me.pts >= PRICE[RIFLE]) a = RIFLE;
        else if (me.rifle && me.res < 40 && me.pts >= PRICE[AMMO]) a = AMMO;
        else if (state.boards.reduce((s, v) => s + v, 0) < BOARDS * 2.5 && me.pts >= PRICE[BOARD]) a = BOARD;
        else if (wait > 120 && !me.ready) a = READY;
      }
    } else wait = 0;
    return cmd();
  };
}
