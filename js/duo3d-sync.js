// Netcode for duo3d.js: the host owns the match, the guest predicts its own body and interpolates
// the rest. No DOM, so tests run it in Node. The rules object is described in duo3d.js.
export const DT = 1 / 60;
const REDUNDANT = 12; // recent commands repeated in every packet, to ride out loss
const INTERP = 6; // ticks the guest renders everything else in the past
const CATCH_UP = 6; // queued commands above this are run two a tick

const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A well formed command with every value in range, or null. */
export function sanitize(c) {
  if (!c || !Number.isSafeInteger(c.seq) || c.seq < 0) return null;
  if (![c.x, c.y, c.yaw, c.pitch].every((v) => num(v, -10, 10))) return null;
  if (!Number.isInteger(c.b) || !num(c.b, 0, 0xffff) || !Number.isInteger(c.a) || !num(c.a, 0, 0xffff)) return null;
  return { seq: c.seq, x: clamp(c.x, -1, 1), y: clamp(c.y, -1, 1), yaw: wrapAngle(c.yaw), pitch: clamp(c.pitch, -1.4, 1.4), b: c.b, a: c.a };
}

export const packCmds = (cmds) => ({ t: 'd3-i', c: cmds.slice(-REDUNDANT).map((c) => [c.seq, c.x, c.y, c.yaw, c.pitch, c.b, c.a]) });

export function unpackCmds(msg) {
  if (!Array.isArray(msg?.c) || msg.c.length > REDUNDANT) return [];
  return msg.c.map((c) => (Array.isArray(c) && c.length === 7
    ? sanitize({ seq: c[0], x: c[1], y: c[2], yaw: c[3], pitch: c[4], b: c[5], a: c[6] }) : null)).filter(Boolean);
}

export function createHost(rules, state) {
  const queue = new Map(); // seq -> command from the guest
  let ack = 0;
  let budget = 0;
  state.tick = -rules.countdown;
  return {
    receive(msg) {
      for (const c of unpackCmds(msg)) if (c.seq > ack) queue.set(c.seq, c);
      // Bounded even while nothing is being run, such as before the match starts.
      while (queue.size > 60) queue.delete(Math.min(...queue.keys()));
    },
    /** One tick. `second` is the bot's command in practice; otherwise the guest's queue is used. */
    step(own, second) {
      if (state.over) return;
      const live = state.tick >= 0;
      if (live && own) rules.control(state, 0, own);
      if (second) {
        if (live) rules.control(state, 1, second);
      } else {
        // The guest may only run as many commands as time has passed (no speed hacks).
        budget = Math.min(15, budget + 1);
        let take = queue.size > CATCH_UP ? 2 : 1;
        while (take-- > 0 && budget >= 1 && queue.size) {
          let seq = Infinity;
          for (const k of queue.keys()) if (k < seq) seq = k;
          const cmd = queue.get(seq);
          queue.delete(seq);
          ack = seq;
          // Fallen far behind: drop old commands instead of running them.
          if (queue.size > 30) { take++; continue; }
          if (live) rules.control(state, 1, cmd);
          budget--;
        }
      }
      if (live) rules.step(state);
      state.tick++;
    },
    snapshot() {
      const b = state.bodies.map((p, n) => {
        const shown = rules.mask?.(state, n) || p;
        return rules.fields.map((f) => r3(shown[f]));
      });
      return { t: 'd3-s', k: state.tick, a: ack, b, g: rules.save(state, 1) };
    },
  };
}

export function createGuest(rules, state) {
  let pending = [];
  const buffer = [];
  let last = -Infinity;
  let clock = null; // host tick being rendered for everything but our own body
  const offset = { x: 0, y: 0, z: 0, yaw: 0 }; // visual correction that fades out
  const fill = (body, values) => rules.fields.forEach((f, i) => { body[f] = values[i]; });
  const at = (f) => rules.fields.indexOf(f);
  const [X, Y, Z, YAW] = [at('x'), at('y'), at('z'), at('yaw')];
  const snap = rules.snap ?? 4;
  state.tick = -rules.countdown;

  return {
    offset,
    ready: false,
    packet: () => packCmds(pending),
    /** False if the snapshot was late or malformed. */
    receive(s) {
      if (!Number.isSafeInteger(s?.k) || !num(s.k, -rules.countdown, 1e8) || s.k <= last || !Number.isSafeInteger(s.a)) return false;
      if (!Array.isArray(s.b) || s.b.length !== state.bodies.length
        || !s.b.every((b) => Array.isArray(b) && b.length === rules.fields.length && b.every((v) => num(v, -1e7, 1e7)))) return false;
      if (!rules.load(state, s.g)) return false;
      last = s.k;
      state.tick = s.k;
      buffer.push({ k: s.k, b: s.b });
      if (buffer.length > 30) buffer.shift();
      pending = pending.filter((c) => c.seq > s.a);

      const me = state.bodies[1];
      const [x, y, z, yaw] = [me.x, me.y, me.z, me.yaw];
      fill(me, s.b[1]);
      if (s.k >= 0) for (const c of pending) rules.control(state, 1, c);
      state.events.length = 0; // only the host's events count
      offset.x += x - me.x;
      offset.y += y - me.y;
      offset.z += z - me.z;
      offset.yaw = wrapAngle(offset.yaw + yaw - me.yaw);
      // The first state and respawns jump instead of sliding.
      if (!this.ready || Math.hypot(offset.x, offset.y, offset.z) > snap) offset.x = offset.y = offset.z = offset.yaw = 0;
      this.ready = true;
      return true;
    },
    /** Once per tick, before predict: places everything that is not ours. */
    tick() {
      offset.x *= 0.85;
      offset.y *= 0.85;
      offset.z *= 0.85;
      offset.yaw *= 0.85;
      if (!buffer.length) return;
      const target = buffer.at(-1).k - INTERP;
      clock = clock === null || Math.abs(target - clock) > 30 ? target : clock + 1 + clamp((target - clock) * 0.05, -0.5, 0.5);
      let a = buffer[0];
      let b = buffer[0];
      for (const s of buffer) {
        b = s;
        if (s.k >= clock) break;
        a = s;
      }
      const f = b.k > a.k ? clamp((clock - a.k) / (b.k - a.k), 0, 1) : 1;
      state.bodies.forEach((body, i) => {
        if (i === 1) return;
        const p = a.b[i];
        const q = b.b[i];
        fill(body, q);
        if (Math.hypot(q[X] - p[X], q[Z] - p[Z]) > snap) return;
        body.x = p[X] + (q[X] - p[X]) * f;
        body.y = p[Y] + (q[Y] - p[Y]) * f;
        body.z = p[Z] + (q[Z] - p[Z]) * f;
        body.yaw = p[YAW] + wrapAngle(q[YAW] - p[YAW]) * f;
      });
    },
    /** Runs our own command at once. */
    predict(cmd) {
      pending.push(cmd);
      if (pending.length > 90) pending.shift();
      if (this.ready && state.tick >= 0) rules.control(state, 1, cmd);
      state.events.length = 0;
    },
  };
}
