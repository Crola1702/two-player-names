// Netcode: the host owns the match, the guest predicts its own player and interpolates the host's.
import { applyCmd, clamp, createPlayer, movePlayer, sanitize, stepMatch, stepWeapon } from './sim.js';
import { ITEMS } from './map.js';

export const VERSION = 1; // bump whenever rules, map or messages change
const REDUNDANT = 12; // recent commands repeated in every packet, to ride out loss
const INTERP = 6; // ticks the guest renders the host player in the past

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const nums = (list, n, a = -1e6, b = 1e6) => Array.isArray(list) && list.length === n && list.every((v) => num(v, a, b));

/** `n` is the round number, so packets still in flight from the last match are ignored. */
export const packCmds = (cmds, n = 1) => ({
  t: 'i', n, c: cmds.slice(-REDUNDANT).map((c) => [c.seq, c.f, c.s, c.yaw, c.pitch, (c.j ? 1 : 0) | (c.fire ? 2 : 0) | (c.r ? 4 : 0), c.w, c.rt]),
});

export function unpackCmds(msg) {
  if (!Array.isArray(msg?.c) || msg.c.length > REDUNDANT) return [];
  return msg.c.map((c) => (Array.isArray(c) && c.length === 8
    ? sanitize({ seq: c[0], f: c[1], s: c[2], yaw: c[3], pitch: c[4], j: c[5] & 1, fire: c[5] & 2, r: c[5] & 4, w: c[6], rt: c[7] })
    : null)).filter(Boolean);
}

export function createHost(match, n = 1) {
  const queue = new Map(); // seq -> command
  let ack = 0;
  let budget = 0;
  return {
    receive(msg) {
      if (msg?.n !== n) return;
      for (const c of unpackCmds(msg)) if (c.seq > ack && c.seq < ack + 1200) queue.set(c.seq, c);
    },
    /** One tick: the guest may only run as many commands as time has passed (no speed hacks). */
    tick(own) {
      if (own) applyCmd(match, 0, own);
      budget = Math.min(15, budget + 1);
      while (budget >= 1 && queue.size) {
        const seq = Math.min(...queue.keys());
        const cmd = queue.get(seq);
        queue.delete(seq);
        // Fallen far behind: skip to the newest commands.
        if (queue.size > 30) { ack = seq; continue; }
        applyCmd(match, 1, cmd);
        ack = seq;
        budget--;
      }
      stepMatch(match);
    },
    snapshot() {
      const g = match.players[1];
      return {
        t: 's', n, k: match.tick, a: ack, tm: r2(match.time),
        p: match.players.map((p) => [p.x, p.y, p.z, p.yaw, p.pitch, p.hp, p.armor, p.weapon, p.kills, p.dead, p.protect].map((v) => Math.round(v * 1000) / 1000)),
        me: [g.vy, g.ground ? 1 : 0, g.owned, ...g.mag, ...g.reserve, g.cool, g.reload],
        it: match.items.reduce((bits, wait, i) => bits | (wait ? 0 : 1 << i), 0),
      };
    },
  };
}

export function validSnapshot(s) {
  return Number.isSafeInteger(s?.k) && Number.isSafeInteger(s.a) && num(s.tm, 0, 1e4) && Number.isSafeInteger(s.it)
    && Array.isArray(s.p) && s.p.length === 2 && s.p.every((p) => nums(p, 11) && [0, 1, 2].includes(p[7])) && nums(s.me, 11);
}

const fill = (p, a) => {
  [p.x, p.y, p.z, p.yaw, p.pitch, p.hp, p.armor, p.weapon, p.kills, p.dead, p.protect] = a;
  return p;
};

export const validResult = (o) => [-1, 0, 1].includes(o?.winner) && nums(o.kills, 2, 0, 99);

export function createGuest(n = 1) {
  const me = createPlayer();
  const other = createPlayer();
  let pending = [];
  let buffer = [];
  let last = -1;
  let clock = 0; // host tick currently being rendered
  const offset = { x: 0, y: 0, z: 0 }; // visual correction that fades out
  const state = { me, other, offset, time: 300, items: (1 << ITEMS.length) - 1, over: null, ready: false };

  state.renderTick = () => clock;
  /** Runs a command locally at once. Returns true if it fired. */
  state.predict = (cmd) => {
    pending.push(cmd);
    if (pending.length > 120) pending.shift();
    if (me.dead || state.over) return false;
    me.yaw = cmd.yaw;
    me.pitch = cmd.pitch;
    movePlayer(me, cmd);
    return stepWeapon(me, cmd);
  };
  state.packet = () => packCmds(pending, n);
  state.receive = (s) => {
    if (!validSnapshot(s) || s.n !== n || s.k <= last) return; // late or reordered
    last = s.k;
    state.time = s.tm;
    state.items = s.it;
    buffer.push({ k: s.k, p: s.p[0] });
    if (buffer.length > 30) buffer.shift();
    pending = pending.filter((c) => c.seq > s.a);

    const before = { x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch, dead: me.dead };
    fill(me, s.p[1]);
    const [vy, ground, owned, m0, m1, m2, a0, a1, a2, cool, reload] = s.me;
    Object.assign(me, { vy, ground: !!ground, owned, mag: [m0, m1, m2], reserve: [a0, a1, a2], cool, reload });
    if (!me.dead && !state.over) {
      for (const c of pending) {
        me.yaw = c.yaw;
        me.pitch = c.pitch;
        movePlayer(me, c);
        stepWeapon(me, c);
      }
    }
    for (const k of ['x', 'y', 'z']) offset[k] += before[k] - me[k];
    // Respawns and big corrections snap.
    if (!state.ready || before.dead !== me.dead || Math.hypot(offset.x, offset.y, offset.z) > 3) offset.x = offset.y = offset.z = 0;
    state.ready = true;
  };
  /** Call once per tick: advances the interpolation clock and places the host player. */
  state.tick = () => {
    for (const k of ['x', 'y', 'z']) offset[k] *= 0.85;
    if (!buffer.length) return;
    const target = buffer.at(-1).k - INTERP;
    clock = Math.abs(target - clock) > 30 ? target : clock + 1 + clamp((target - clock) * 0.05, -0.5, 0.5);
    let a = buffer[0];
    let b = buffer[0];
    for (const s of buffer) {
      b = s;
      if (s.k >= clock) break;
      a = s;
    }
    const f = b.k > a.k ? clamp((clock - a.k) / (b.k - a.k), 0, 1) : 1;
    fill(other, b.p);
    if (Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) < 3) {
      other.x = a.p[0] + (b.p[0] - a.p[0]) * f;
      other.y = a.p[1] + (b.p[1] - a.p[1]) * f;
      other.z = a.p[2] + (b.p[2] - a.p[2]) * f;
      other.yaw = a.p[3] + Math.atan2(Math.sin(b.p[3] - a.p[3]), Math.cos(b.p[3] - a.p[3])) * f;
    }
  };
  return state;
}

/** Events from the host end up in sounds, tracers and HUD: keep only well formed ones. */
export function validEvents(msg) {
  const side = (v) => v === 0 || v === 1;
  return (Array.isArray(msg?.e) ? msg.e.slice(0, 40) : []).filter((e) => side(e?.by) && (
    (e.k === 'shot' && [0, 1, 2].includes(e.w) && Array.isArray(e.ends) && e.ends.length <= 8 && e.ends.every((p) => nums(p, 3, -200, 200)))
    || (e.k === 'hit' && side(e.to) && num(e.d, 0, 999))
    || (e.k === 'kill' && side(e.to))
    || (e.k === 'pick' && ['rifle', 'shotgun', 'health', 'armor', 'ammo'].includes(e.item))));
}
