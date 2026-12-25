import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/sniper/sim.js';
import { createBot, createWatcher, steer, watch } from '../js/sniper/bot.js';
import { createGuest, createHost, DT, sanitize } from '../js/duo3d-sync.js';
import { createInput } from '../js/duo3d-input.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });

/** A match in the first tick of play of its first half. */
function playing(seed = 1, round = 1) {
  const state = S.RULES.create(seeded(seed), round);
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  while (state.phase !== S.PLAY) S.step(state);
  state.events.length = 0;
  return state;
}
const tick = (state, c0 = {}, c1 = {}, seq = 1) => {
  S.control(state, 0, cmd(seq, c0));
  S.control(state, 1, cmd(seq, c1));
  S.step(state);
};
const put = (p, at) => Object.assign(p, { x: at.x, z: at.z });

function botMatch(n) {
  const state = S.RULES.create(seeded(n * 101), 1 + (n % 2));
  state.random = seeded(n * 31 + 5);
  const host = createHost(S.RULES, state);
  const bots = [createBot(0, seeded(n * 13 + 1)), createBot(1, seeded(n * 17 + 3))];
  const ends = [];
  let seq = 0;
  while (!state.over && seq < 60 * 400) {
    seq++;
    host.step(cmd(seq, bots[0](state)), cmd(seq, bots[1](state)));
    for (const e of state.events) if (e.k === 'end') ends.push(e.how);
    state.events.length = 0;
  }
  return { state, ends, seconds: seq / 60 };
}

test('hundreds of bot matches end in time and favour neither side', () => {
  const wins = [0, 0, 0];
  const how = { tag: 0, out: 0, time: 0 };
  for (let n = 1; n <= 200; n++) {
    const { state, ends, seconds } = botMatch(n);
    assert.ok(state.over, `match ${n} never ended`);
    assert.ok(seconds > 20 && seconds < 240, `${seconds}`);
    assert.equal(ends.length, 2);
    ends.forEach((h) => how[h]++);
    wins[state.over.winner < 0 ? 2 : state.over.winner]++;
    assert.ok(state.over.detail.length <= 120);
  }
  assert.ok(Math.abs(wins[0] - wins[1]) < 35 && wins[2] < 60, `${wins}`);
  assert.ok(how.out > 80 && how.tag > 130, JSON.stringify(how));
});

test('each player hides once and the better half wins', () => {
  for (const round of [1, 2]) {
    const state = playing(3, round);
    const first = (round - 1) % 2;
    assert.equal(S.hider(state), first);
    assert.equal(state.bodies[first].role, S.INF);
    state.timer = 1;
    tick(state);
    assert.equal(state.phase, S.REVEAL);
    for (let i = 0; i < S.REVEAL_TICKS + S.CARD_TICKS; i++) tick(state);
    assert.equal(S.hider(state), 1 - first);
    assert.equal(state.bodies[1 - first].role, S.INF);
    assert.equal(state.bodies[first].role, S.WATCH);
  }
  const t = (tasks, out, ticks) => ({ tasks, out, ticks });
  assert.equal(S.judge([t(4, 1, 3000), t(4, 0, 6000)]), 0);
  assert.equal(S.judge([t(1, 0, 100), t(2, 0, 100)]), 1);
  assert.equal(S.judge([t(4, 1, 3000), t(4, 1, 2000)]), 1);
  assert.equal(S.judge([t(4, 1, 3000), t(4, 1, 3030)]), -1);
  assert.equal(S.judge([t(2, 0, 400), t(2, 0, 2000)]), -1);
});

test('four jobs and the arch get you out, and a lamp lights late', () => {
  const state = playing(4);
  const me = state.bodies[0];
  let seq = 0;
  S.SPOTS.forEach((spot, i) => {
    put(me, spot);
    tick(state, { b: S.INTERACT }, {}, ++seq);
    assert.equal(me.g, 1);
    for (let n = 0; n < S.GESTURE; n++) tick(state, {}, {}, ++seq);
    assert.equal(state.done, (2 << i) - 1);
    assert.ok(!(state.lamps & (1 << i)), 'the lamp waits');
    for (let n = 0; n < S.LAMP_MAX; n++) tick(state, {}, {}, ++seq);
    assert.ok(state.lamps & (1 << i));
  });
  put(me, S.EXIT);
  tick(state);
  assert.equal(state.phase, S.REVEAL);
  assert.deepEqual([state.scores[0].tasks, state.scores[0].out], [4, 1]);
});

test('three shots: a wrong one paints and jams, the right one ends the half', () => {
  const state = playing(5);
  const watcher = state.bodies[1];
  const fire = (k) => {
    tick(state, {}, { b: 0 });
    tick(state, {}, { a: k + 1, b: S.FIRE });
  };
  const wrong = (state.me + 1) % S.DOLLS;
  fire(wrong);
  assert.deepEqual([state.shots, state.painted, state.reload > S.COOLDOWN], [2, [wrong], true]);
  fire(state.me);
  assert.equal(state.shots, 2, 'jammed');
  state.reload = 0;
  fire(wrong);
  assert.equal(state.shots, 1, 'paint on paint is a miss');
  state.reload = 0;
  fire(state.me);
  assert.equal(state.phase, S.REVEAL);
  assert.equal(state.reveal, state.me);
  assert.equal(state.scores[0].out, 0);
  assert.equal(watcher.on, 0);
});

test('with no shots left the infiltrator may run, and the scope finds what it points at', () => {
  const state = playing(6);
  state.shots = 0;
  tick(state);
  assert.equal(state.bodies[0].run, 1);
  const at = S.aimAt(state.bodies[2 + 7].x, state.bodies[2 + 7].z);
  const k = S.aimed(state.bodies, at.yaw, at.pitch);
  assert.ok(Math.hypot(state.bodies[2 + k].x - state.bodies[9].x, state.bodies[2 + k].z - state.bodies[9].z) < 1.5);
  // Every place a robot can stand is within reach of the scope.
  for (const x of [-S.HALF_X, S.HALF_X]) {
    for (const z of [-S.HALF_Z, S.HALF_Z]) {
      const a = S.aimAt(x, z);
      assert.ok(Math.abs(a.yaw) <= S.YAW_MAX && a.pitch >= S.PITCH[0] && a.pitch <= S.PITCH[1], `${x} ${z} ${a.yaw} ${a.pitch}`);
    }
  }
});

test('a walker gets round every prop to every spot and the arch', () => {
  const random = seeded(8);
  for (let n = 0; n < 300; n++) {
    const p = { ...S.freePoint(random), yaw: 0 };
    const to = n % 5 === 4 ? S.EXIT : S.SPOTS[n % 5];
    let i = 0;
    while (Math.hypot(to.x - p.x, to.z - p.z) > 0.4 && i++ < 60 * 30) {
      const s = steer(p, to.x, to.z);
      S.walk(p, s.x, -s.y, S.WALK);
    }
    assert.ok(i < 60 * 30, `stuck on the way to ${to.x},${to.z}`);
  }
});

/** A two phone match through the real netcode, with loss and delay. `seen` gets every message to the guest. */
function twoPhones(seed, round, seen, watchTick) {
  const rnd = seeded(seed + 9);
  const hs = S.RULES.create(seeded(seed), round);
  hs.random = seeded(seed * 31 + 5);
  const host = createHost(S.RULES, hs);
  const gs = S.RULES.create(seeded(seed), round);
  const guest = createGuest(S.RULES, gs);
  const bots = [createBot(0, seeded(seed * 13 + 1)), createBot(1, seeded(seed * 17 + 3))];
  const wire = [];
  const send = (to, msg, now) => {
    const data = JSON.stringify(msg);
    assert.ok(data.length < MAX_MESSAGE, `${data.length} bytes`);
    if (to === 'guest') seen(JSON.parse(data), hs);
    if (rnd() < 0.1 && msg.t !== 'd3-e') return;
    wire.push({ to, at: now + 3 + Math.floor(rnd() * 4), msg: JSON.parse(data) });
  };
  let outbox = [];
  for (let now = 1; now < 60 * 400 && !hs.over; now++) {
    for (let i = 0; i < wire.length; i++) {
      if (wire[i].at > now) continue;
      const { to, msg } = wire.splice(i--, 1)[0];
      if (to === 'host') host.receive(msg);
      else if (msg.t === 'd3-s') guest.receive(msg);
      else for (const e of msg.e) assert.ok(S.RULES.event(e), JSON.stringify(e));
    }
    guest.tick();
    if (guest.ready) guest.predict(cmd(now, bots[1](gs)));
    if (now % 2 === 0) send('host', guest.packet(), now);
    host.step(cmd(now, bots[0](hs)));
    watchTick?.(hs, gs, guest);
    outbox.push(...hs.events.filter((e) => e.for === undefined || e.for === 1));
    hs.events.length = 0;
    if (now % 2 === 0 || hs.over) {
      if (outbox.length) send('guest', { t: 'd3-e', e: outbox.splice(0, 30) }, now);
      send('guest', host.snapshot(), now);
    }
  }
  return { hs, gs };
}

test('nothing sent to a watching guest says which robot is the player', () => {
  const F = S.RULES.fields.length;
  let biggest = 0;
  let checked = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const picks = new Set();
    twoPhones(seed * 7, 1 + (seed % 2), (msg, hs) => {
      biggest = Math.max(biggest, JSON.stringify(msg).length);
      const guestHides = S.hider(hs) === 1;
      if (msg.t === 'd3-e') {
        for (const e of msg.e) {
          if (!guestHides) assert.ok(['card', 'go', 'lamp', 'shot', 'end'].includes(e.k), e.k);
        }
        return;
      }
      // The host's own body never travels, whatever its role.
      assert.deepEqual(msg.b[0], Array(F).fill(0));
      assert.equal(msg.b.length, 2 + S.DOLLS);
      if (guestHides) return;
      checked++;
      assert.deepEqual(Object.keys(msg.g).sort(), ['c', 'f', 'h', 'l', 'p', 'r', 's', 't', 'v', 'x'].sort());
      if (hs.phase !== S.REVEAL) assert.equal(msg.g.v, -1);
      else picks.add(msg.g.v);
      // Every robot has the same fields filled: a place, a heading and whether it is using something.
      msg.b.slice(2).forEach((b) => {
        S.RULES.fields.forEach((f, i) => { if (!['x', 'z', 'yaw', 'g'].includes(f)) assert.equal(b[i], 0, f); });
      });
    });
    assert.ok(picks.size >= 1);
  }
  assert.ok(checked > 3000, `${checked}`);
  assert.ok(biggest < MAX_MESSAGE, `${biggest}`);
});

test('the secret robot is any of them', () => {
  const seen = new Set();
  for (let n = 1; n < 600; n++) {
    const state = playing(1);
    Object.assign(state, { phase: S.SETUP, random: Math.random });
    S.step(state);
    seen.add(state.me);
  }
  assert.equal(seen.size, S.DOLLS);
});

test('a guest infiltrator moves as smoothly as the toy robots despite jitter and loss', () => {
  const rnd = seeded(3);
  const state = S.RULES.create(seeded(2), 2); // the guest hides first
  state.random = seeded(77);
  const host = createHost(S.RULES, state);
  const wire = [];
  const sent = [];
  let was = null;
  let same = 0;
  let longest = 0;
  let fastest = 0;
  let moving = 0;
  for (let now = 1; now < S.CARD_TICKS + 400; now++) {
    sent.push(cmd(now, { x: 1 }));
    if (now % 2 === 0 && rnd() > 0.1) wire.push({ at: now + 3 + Math.floor(rnd() * 4), c: sent.slice(-12) });
    for (let i = 0; i < wire.length; i++) if (wire[i].at <= now) host.receive({ c: wire.splice(i--, 1)[0].c.map((c) => [c.seq, c.x, c.y, c.yaw, c.pitch, c.b, c.a]) });
    if (state.phase === S.PLAY && moving === 0) {
      // Start in the open, far from the props.
      Object.assign(state.bodies[1], { x: -6, z: 2.5 });
      Object.assign(state.bodies[2 + state.me], { x: -6, z: 2.5 });
    }
    host.step(cmd(now));
    state.events.length = 0;
    if (state.phase !== S.PLAY) continue;
    moving++;
    const p = state.bodies[2 + state.me];
    if (was !== null && moving > 30 && moving < 330) {
      const d = p.x - was;
      fastest = Math.max(fastest, d);
      same = d < S.WALK * DT * 0.3 ? same + 1 : 0;
      longest = Math.max(longest, same);
    }
    was = p.x;
  }
  assert.ok(fastest < S.WALK * DT * 2, `${fastest / (S.WALK * DT)}`);
  assert.ok(longest < 6, `stalled for ${longest} ticks`);
});

test('the guest stays in step with the host in both roles', () => {
  for (const round of [1, 2]) {
    let worst = 0;
    let n = 0;
    const off = [];
    const { hs, gs } = twoPhones(21, round, () => {}, (h, g, guest) => {
      if (h.phase === S.PLAY && g.phase === S.PLAY && n++ > 60) off.push(Math.hypot(guest.offset.x, guest.offset.z));
      worst = Math.max(worst, ...off.slice(-1), 0);
    });
    assert.ok(hs.over);
    off.sort((a, b) => a - b);
    assert.ok(off[Math.floor(off.length * 0.95)] < 0.3, `${off[Math.floor(off.length * 0.95)]}`);
    assert.equal(gs.half, 1);
  }
});

test('the watcher bot sees only the crowd, and junk from the other phone is ignored', () => {
  const state = playing(9);
  const pub = watch(state);
  assert.deepEqual(Object.keys(pub).sort(), ['bodies', 'lamps', 'painted', 'phase', 'reload', 'shots', 'timer']);
  assert.deepEqual(pub.bodies.slice(0, 2), [null, null]);
  const bot = createWatcher(seeded(1));
  for (let i = 0; i < 600; i++) assert.ok(sanitize({ seq: i, ...bot(pub, state.bodies[1]) }));

  const good = S.save(state, 1);
  const guest = S.RULES.create(seeded(9), 1);
  assert.equal(S.load(guest, good), true);
  for (const bad of [null, {}, { ...good, h: 2 }, { ...good, p: 9 }, { ...good, t: -1 }, { ...good, l: 16 }, { ...good, x: [99] },
    { ...good, x: [1, 2, 3, 4] }, { ...good, v: 28 }, { ...good, c: [0] }, { ...good, c: [0, [9, 0, 0]] }, { ...good, m: '<b>' }, { ...good, d: 99 }]) {
    assert.equal(S.load(guest, bad), false, JSON.stringify(bad));
  }
  for (const bad of [{ k: 'end', how: '<img>' }, { k: 'shot', d: 99, hit: 0 }, { k: 'task', s: 9, for: 0 }, { k: 'lamp' }, {}]) assert.ok(!S.event(bad), JSON.stringify(bad));
  // A guest that claims wild aim or a robot that does not exist gets nothing for it.
  tick(state, {}, { yaw: 3, pitch: 1.4 });
  assert.ok(state.bodies[1].yaw <= S.YAW_MAX && state.bodies[1].pitch <= S.PITCH[1]);
  tick(state, {}, { a: 5000, b: S.FIRE });
  assert.equal(state.shots, 2);
  assert.deepEqual(state.painted, []);
});

test('look limits, look speed and a changing stick', () => {
  const handlers = {};
  const node = () => ({ append() {}, setAttribute() {}, classList: { toggle() {} }, style: {}, firstChild: { style: {} } });
  const el = {
    clientWidth: 800, append() {},
    addEventListener: (type, fn) => { handlers[type] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800 }),
  };
  const old = { document: globalThis.document, add: globalThis.addEventListener };
  globalThis.document = { createElement: node };
  globalThis.addEventListener = () => {};
  const spec = { stick: true, look: true, sens: 0.01, yaw: 0.5, pitch: [-0.2, 0.2] };
  const input = createInput(el, spec, () => false);
  const drag = (id, from, to) => {
    const e = ([clientX, clientY]) => ({ pointerId: id, clientX, clientY, preventDefault() {}, target: { closest: () => null } });
    handlers.pointerdown(e(from));
    handlers.pointermove(e(to));
    handlers.pointerup(e(to));
  };
  drag(1, [600, 100], [300, 400]);
  assert.deepEqual([input.cmd(1).yaw, input.cmd(2).pitch], [0.5, -0.2]);
  drag(2, [600, 100], [610, 90]);
  assert.deepEqual([input.cmd(3).yaw, input.cmd(4).pitch], [0.4, -0.1], 'dragging back answers at once');
  spec.stick = false;
  drag(3, [100, 100], [110, 100]);
  const c = input.cmd(5);
  assert.deepEqual([c.x, c.yaw], [0, 0.3], 'with no stick the left side looks too');
  Object.assign(globalThis, { document: old.document, addEventListener: old.add });
});
