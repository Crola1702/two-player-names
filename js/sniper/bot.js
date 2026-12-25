// Practice partner, both roles. As watcher it only reads what the watcher's screen shows (watch());
// as infiltrator it reads its own body and task list, like a player does.
import { aimAt, aimed, count, DOLLS, EXIT, FIRE, freePoint, INF, INTERACT, LAMP_MAX, LAMP_MIN, NOTHING, PITCH, PLAY, ROCKS, spotAt, SPOTS, WATCH, YAW_MAX, ZOOM } from './sim.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MIXUP = 0.5;
const idle = () => ({ x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0 });

/** The public picture: robots, lamps, paint and the shot count. No secret is in here. */
export const watch = (state) => ({
  // The players' own bodies are cut off: only the crowd.
  bodies: [null, null, ...state.bodies.slice(2)], lamps: state.lamps, painted: state.painted, shots: state.shots, reload: state.reload, phase: state.phase, timer: state.timer,
});

export function createWatcher(random) {
  let t = 0;
  let lamps = 0;
  let suspect = [];
  let visits = []; // per robot: tick of the last gesture at each spot
  let trail = [];
  const near = [];
  let goal = -1;
  let settle = 0;
  let yaw = 0;
  let pitch = 0;
  const reset = () => {
    t = lamps = settle = 0;
    goal = -1;
    suspect = Array(DOLLS).fill(0);
    visits = Array.from({ length: DOLLS }, () => Array(4).fill(-1e9));
    trail = Array.from({ length: DOLLS }, () => null);
  };
  reset();

  return (pub, own) => {
    const cmd = idle();
    if (pub.phase !== PLAY) {
      if (t) reset();
      return cmd;
    }
    t++;
    for (let k = 0; k < DOLLS; k++) {
      const p = pub.bodies[2 + k];
      const s = p.g ? spotAt(p.x, p.z, 1.9) : -1;
      // Attention is limited: a gesture is sometimes missed, all of it.
      if (s >= 0 && t - visits[k][s] > 200) visits[k][s] = random() < 0.65 ? t : -1e9;
      else if (s >= 0 && visits[k][s] > 0) visits[k][s] = Math.max(visits[k][s], t - 1);
      // Odd walking: many sharp turns in a short time.
      if (t % 30 === 0) {
        const was = trail[k];
        if (was) {
          const dx = p.x - was.x;
          const dz = p.z - was.z;
          const moved = Math.hypot(dx, dz) > 0.3;
          if (moved && was.dx !== undefined && (dx * was.dx + dz * was.dz) / (Math.hypot(dx, dz) * Math.hypot(was.dx, was.dz)) < 0.5) suspect[k] += 0.04;
          trail[k] = { x: p.x, z: p.z, ...(moved ? { dx, dz } : null) };
        } else trail[k] = { x: p.x, z: p.z };
        suspect[k] *= 0.995;
      }
    }
    // Two robots that brush past each other are easy to mix up.
    for (let k = 1; k < DOLLS && t % 6 === 0; k++) {
      for (let j = 0; j < k; j++) {
        const a = pub.bodies[2 + k];
        const b = pub.bodies[2 + j];
        const close = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.z - b.z) < 0.5;
        if (close && !near[k * DOLLS + j] && random() < MIXUP) {
          [suspect[k], suspect[j]] = [suspect[j], suspect[k]];
          [visits[k], visits[j]] = [visits[j], visits[k]];
        }
        near[k * DOLLS + j] = close;
      }
    }
    for (let s = 0; s < 4; s++) {
      if (!(pub.lamps & (1 << s)) || lamps & (1 << s)) continue;
      // Whoever finished gesturing there just before the lamp came on.
      const who = [];
      for (let k = 0; k < DOLLS; k++) if (t - visits[k][s] > LAMP_MIN - 20 && t - visits[k][s] < LAMP_MAX + 20) who.push(k);
      for (const k of who) suspect[k] += 1 / who.length + 0.05;
    }
    lamps = pub.lamps;

    if (t % 20 === 0 || goal < 0) {
      let best = -1;
      for (let k = 0; k < DOLLS; k++) {
        if (pub.painted.includes(k)) continue;
        if (best < 0 || suspect[k] > suspect[best]) best = k;
      }
      // Shoot once reasonably sure, or gamble as the clues and the time run out.
      const lit = count(pub.lamps);
      const need = lit >= 4 ? 0.5 : lit >= 3 ? 0.85 : lit >= 2 ? 1.1 : 1.3;
      const next = best >= 0 && suspect[best] > need && pub.shots > 0 && !pub.reload ? best : -1;
      if (next !== goal) settle = 0;
      goal = next;
    }

    // Look at the suspect, or sweep the plaza slowly.
    const p = goal >= 0 ? pub.bodies[2 + goal] : null;
    const to = p ? aimAt(p.x, p.z) : { yaw: Math.sin(t / 130) * 0.45, pitch: Math.sin(t / 83) * 0.12 };
    yaw += clamp(to.yaw - yaw, -0.012, 0.012);
    pitch += clamp(to.pitch - pitch, -0.008, 0.008);
    cmd.yaw = clamp(yaw, -YAW_MAX, YAW_MAX);
    cmd.pitch = clamp(pitch, PITCH[0], PITCH[1]);
    const seen = aimed(pub.bodies, cmd.yaw, cmd.pitch);
    cmd.a = seen < 0 ? NOTHING : seen + 1;
    if (p && !own.zoom && t % 40 === 0) cmd.b |= ZOOM;
    if (goal >= 0 && seen === goal) settle++;
    // A moment to make sure, then fire. A crowd in the way can make it hit a neighbour.
    if (settle > 75 && seen >= 0 && !own.held) {
      cmd.b |= FIRE;
      suspect[goal] *= 0.3;
      goal = -1;
      settle = 0;
    }
    return cmd;
  };
}

/** Stick that leads from p towards (x, z), around the props. */
export function steer(p, x, z) {
  let dx = x - p.x;
  let dz = z - p.z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d;
  dz /= d;
  for (const o of ROCKS) {
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const along = ox * dx + oz * dz;
    if (along < 0 || along > Math.min(d, o.r + 2)) continue;
    const side = ox * -dz + oz * dx;
    if (Math.abs(side) > o.r + 0.5) continue;
    const turn = side > 0 ? -1 : 1;
    [dx, dz] = [dx - dz * turn * 1.2, dz + dx * turn * 1.2];
    break;
  }
  const m = Math.hypot(dx, dz) || 1;
  return { x: dx / m, y: -dz / m };
}

export function createInfiltrator(random) {
  let plan = null;
  let wait = 100;
  let stuck = 0;
  return (state, me) => {
    const cmd = idle();
    if (state.phase !== PLAY) {
      plan = null;
      wait = 40 + Math.floor(random() * 160);
      return cmd;
    }
    if (me.busy > 0) return cmd;
    if (wait > 0) { wait--; return cmd; }
    if (!plan || ++stuck > 1200) {
      stuck = 0;
      const left = [0, 1, 2, 3].filter((s) => !(state.done & (1 << s)));
      if (!me.run && random() < 0.35) plan = { ...freePoint(random), task: -1 }; // blends in
      else if (left.length) {
        // Mostly the nearest one left.
        left.sort((a, b) => Math.hypot(SPOTS[a].x - me.x, SPOTS[a].z - me.z) - Math.hypot(SPOTS[b].x - me.x, SPOTS[b].z - me.z));
        const s = left[random() < 0.7 ? 0 : Math.floor(random() * left.length)];
        plan = { x: SPOTS[s].x + random() * 1.2 - 0.6, z: SPOTS[s].z + random() * 1.2 - 0.6, task: s };
      } else plan = { x: EXIT.x, z: EXIT.z, task: -1 };
    }
    if (Math.hypot(plan.x - me.x, plan.z - me.z) > 0.3) return Object.assign(cmd, steer(me, plan.x, plan.z));
    if (plan.task >= 0 && !me.held) cmd.b = INTERACT;
    wait = me.run ? 0 : Math.floor(random() * 150);
    plan = null;
    return cmd;
  };
}

/** The bot as player `i`, whichever role the half gives it. */
export function createBot(i, random) {
  const watcher = createWatcher(random);
  const infiltrator = createInfiltrator(random);
  return (state) => {
    const own = state.bodies[i];
    if (own.role === WATCH) return watcher(watch(state), own);
    watcher({ phase: 0 }, own);
    return own.role === INF ? infiltrator(state, own) : idle();
  };
}
