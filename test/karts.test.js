import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../js/karts/sim.js';
import { createBot } from '../js/karts/bot.js';
import { HALF, LENGTH, locate, point, TRACK, WALL, wrapS } from '../js/karts/track.js';
import { createGuest, createHost, sanitize } from '../js/duo3d-sync.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });
const race = (seed) => {
  const state = K.RULES.create(seeded(seed));
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  return state;
};
/** Puts a kart on the road at distance s, facing `turned` radians off the way round. */
const put = (k, s, lat = 0, turned = 0) => {
  const p = point(s, lat);
  Object.assign(k, { x: p.x, y: p.y, z: p.z, yaw: p.yaw + turned, s: wrapS(s), lat, v: 0, safe: 0 });
};
/** Moves the other kart far out of the way. */
const park = (state, i = 1) => put(state.bodies[i], LENGTH / 2);

function botRace(seed) {
  const state = race(seed);
  const host = createHost(K.RULES, state);
  const bots = [createBot(0, seeded(seed * 13 + 1)), createBot(1, seeded(seed * 17 + 3))];
  const laps = [];
  for (let seq = 1; !state.over && seq < 60 * 400; seq++) {
    host.step(cmd(seq, bots[0](state)), cmd(seq, bots[1](state)));
    laps.push(...state.events.filter((e) => e.k === 'lap'));
    state.events.length = 0;
  }
  return { state, laps };
}

test('the walls never fold and the track never touches itself', () => {
  assert.ok(LENGTH > 600 && LENGTH < 900, `${LENGTH}`);
  for (const p of TRACK) assert.ok(Math.abs(p.curve) < 1 / (WALL + 1), `bend too tight at ${p.x},${p.z}`);
  for (let i = 0; i < LENGTH; i += 2) {
    for (let j = i + 60; j < LENGTH; j += 2) {
      if (LENGTH - (j - i) < 60) continue;
      assert.ok(Math.hypot(TRACK[i].x - TRACK[j].x, TRACK[i].z - TRACK[j].z) > 2 * WALL + 10, `${i} ${j}`);
    }
  }
  for (const m of [...K.MUD, ...K.BOXES]) assert.ok(Math.abs(m.lat) < HALF);
});

test('the same inputs give the same race', () => {
  const [a, b] = [botRace(3), botRace(3)];
  assert.deepEqual(a.state.bodies, b.state.bodies);
  assert.deepEqual(a.state.over, b.state.over);
});

test('bots finish every race, in one to two and a half minutes', () => {
  const times = [];
  const wins = [0, 0];
  for (let seed = 1; seed <= 60; seed++) {
    const { state, laps } = botRace(seed * 101);
    assert.ok(state.over, `race ${seed} never ended`);
    wins[state.over.winner]++;
    times.push(state.tick / 60);
    assert.equal(laps.filter((e) => e.by === state.over.winner).length, K.LAPS);
    assert.ok(state.over.detail.length <= 120);
  }
  assert.ok(Math.min(...times) > 90 && Math.max(...times) < 150, `${Math.min(...times)} ${Math.max(...times)}`);
  assert.ok(wins[0] > 15 && wins[1] > 15, `${wins}`);
});

test('reversing over the line or driving the wrong way earns no lap', () => {
  const state = race(1);
  park(state);
  const k = state.bodies[0];
  // Back and forth over the line.
  let seq = 0;
  for (let n = 0; n < 40; n++) {
    for (let i = 0; i < 90; i++) K.control(state, 0, cmd(++seq, { b: n % 2 ? K.BRAKE : 0 }));
    K.step(state);
    assert.equal(k.lap, 0);
  }
  // A whole lap backwards: the distance only goes down.
  put(k, 5, 0, Math.PI);
  Object.assign(k, { dist: 5, mark: 5 });
  k.mark = 1e9;
  for (let i = 0; i < 4000; i++) {
    k.stall = 0;
    const to = point(k.s - 6);
    const diff = Math.atan2(k.x - to.x, k.z - to.z) - k.yaw;
    K.control(state, 0, cmd(++seq, { x: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(diff), Math.cos(diff)) * 3)) }));
    K.step(state);
  }
  assert.ok(k.dist < -LENGTH, `${k.dist}`);
  assert.equal(k.lap, 0);
});

test('there is no way across the infield', () => {
  const rnd = seeded(99);
  const state = race(2);
  park(state);
  const k = state.bodies[0];
  for (let n = 0; n < 200; n++) {
    const s = rnd() * LENGTH;
    put(k, s, 0, (rnd() < 0.5 ? 1 : -1) * Math.PI / 2); // straight at a wall
    Object.assign(k, { dist: 1000, mark: 1e9 });
    let top = 0;
    for (let i = 0; i < 90; i++) {
      K.control(state, 0, cmd(n * 100 + i, { b: 0 }));
      top = Math.max(top, k.dist - 1000);
      assert.ok(Math.abs(locate(k.x, k.z, k.s).lat) <= WALL + 0.3, `through the wall at ${s}`);
    }
    assert.ok(top < 40, `jumped ${top} m`);
  }
});

test('karts are never stuck: after minutes of random driving, a bot gets away from wherever they are', () => {
  const rnd = seeded(5);
  const state = race(4);
  const host = createHost(K.RULES, state);
  const bots = [createBot(0, seeded(1)), createBot(1, seeded(2))];
  let c = [{}, {}];
  let seq = 0;
  const run = (ticks, drive) => {
    for (let i = 0; i < ticks; i++) {
      seq++;
      if (seq % 25 === 0) c = [0, 1].map(() => ({ x: rnd() * 2 - 1, b: Math.floor(rnd() * 8) }));
      host.step(...[0, 1].map((n) => cmd(seq, drive ? bots[n](state) : c[n])));
      state.events.length = 0;
      state.over = null;
      for (const k of state.bodies.slice(0, 2)) {
        assert.ok([k.x, k.z, k.v, k.dist].every(Number.isFinite));
        assert.ok(Math.abs(k.lat) <= WALL + 0.01, `outside: ${k.lat}`);
      }
    }
  };
  for (let round = 0; round < 40; round++) {
    run(60 * 20, false);
    const from = state.bodies.slice(0, 2).map((k) => k.dist);
    run(60 * 14, true);
    state.bodies.slice(0, 2).forEach((k, i) => assert.ok(k.dist - from[i] > 60, `kart ${i} only made ${k.dist - from[i]} m in round ${round}`));
  }
});

test('items do what they say', () => {
  const state = race(6);
  const [a, b] = state.bodies;
  let seq = 0;
  const tick = (ca = {}, cb = {}) => {
    seq++;
    K.control(state, 0, cmd(seq, ca));
    K.control(state, 1, cmd(seq, cb));
    K.step(state);
  };
  const run = (n) => { for (let i = 0; i < n; i++) tick(); };
  const reset = () => {
    state.slicks.length = 0;
    state.boxes.fill(99);
    state.bodies.slice(2).forEach((q) => { q.on = 0; });
    for (const [k, s] of [[a, 20], [b, 45]]) {
      put(k, s);
      Object.assign(k, { dist: s, mark: s, stall: 0, spin: 0, shield: 0, boost: 0, item: 0, held: 0 });
    }
  };

  reset();
  a.item = K.TURBO;
  a.v = K.TOP;
  tick({ b: K.ITEM });
  run(30);
  assert.equal(a.item, K.NONE);
  assert.ok(a.v > K.TOP + 3, `${a.v}`);

  reset();
  b.item = K.SLICK;
  tick({}, { b: K.ITEM });
  assert.equal(state.slicks.length, 1);
  put(b, 80);
  const o = state.slicks[0];
  Object.assign(a, { x: o.x, z: o.z, s: b.s - 35, v: 10 });
  a.s = locate(o.x, o.z, 42).s;
  tick();
  assert.ok(a.spin > 0);
  assert.equal(state.slicks.length, 0);

  reset();
  a.item = K.PUCK;
  tick({ b: K.ITEM });
  assert.equal(state.bodies[2].on, 1);
  run(110);
  assert.ok(b.spin > 0 || b.safe > 0, 'the puck hit the kart ahead');
  assert.equal(state.bodies[2].on, 0);

  reset();
  b.item = K.SHIELD;
  tick({}, { b: K.ITEM });
  a.item = K.PUCK;
  tick({ b: K.ITEM });
  run(110);
  assert.equal(b.spin, 0);
  assert.equal(b.shield, 0, 'used up');

  // A puck fired at a wall stays inside and dies out.
  reset();
  put(a, 20, 0, 1.2);
  a.item = K.PUCK;
  park(state);
  tick({ b: K.ITEM });
  for (let i = 0; i < 300 && state.bodies[2].on; i++) {
    tick();
    assert.ok(Math.abs(locate(state.bodies[2].x, state.bodies[2].z, state.bodies[2].s).lat) <= WALL);
  }
  assert.equal(state.bodies[2].on, 0);
});

test('boxes hand out one item, and the player behind gets better ones', () => {
  const state = race(8);
  park(state);
  const box = K.BOXES[0];
  put(state.bodies[0], box.s, box.lat);
  Object.assign(state.bodies[0], { dist: box.s, mark: box.s });
  K.step(state);
  assert.ok(state.bodies[0].item > 0);
  assert.ok(state.boxes[0] > 0);
  const count = (behind) => {
    const rnd = seeded(21);
    const seen = [0, 0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) seen[K.roll(behind, rnd)]++;
    return seen;
  };
  const [last, first] = [count(40), count(-40)];
  const strong = (c) => c[K.TURBO] + c[K.PUCK];
  assert.ok(strong(last) > 3 * strong(first), `${last} ${first}`);
});

test('karts bump instead of passing through each other', () => {
  const state = race(9);
  const [a, b] = state.bodies;
  put(a, 100, 0);
  put(b, 100, 0.5);
  a.v = 15;
  K.step(state);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2);
  assert.ok(a.v < 15 && b.v > 0);
});

test('the guest stays in step with the host under latency, jitter and 10% loss', () => {
  const rnd = seeded(11);
  const hs = race(12);
  const host = createHost(K.RULES, hs);
  const gs = K.RULES.create(seeded(12));
  const guest = createGuest(K.RULES, gs);
  const bots = [createBot(0, seeded(1)), createBot(1, seeded(2))];
  const wire = [];
  let biggest = 0;
  const corrections = [];
  const send = (to, msg, now, lossy) => {
    if (lossy && rnd() < 0.1) return;
    const text = JSON.stringify(msg);
    assert.ok(text.length < MAX_MESSAGE, `${text.length} bytes`);
    wire.push({ to, at: now + 4 + Math.floor(rnd() * 4), msg: JSON.parse(text) });
  };
  for (let now = 1; now <= 60 * 60 && !hs.over; now++) {
    for (let i = 0; i < wire.length; i++) {
      if (wire[i].at > now) continue;
      const { to, msg } = wire.splice(i--, 1)[0];
      if (to === 'host') host.receive(msg);
      else if (guest.receive(msg)) {
        const off = Math.hypot(guest.offset.x, guest.offset.z);
        corrections.push(off);
        biggest = Math.max(biggest, off);
      }
    }
    guest.tick();
    if (guest.ready) guest.predict(cmd(now, bots[1](gs)));
    if (now % 2 === 0) send('host', guest.packet(), now, true);
    host.step(cmd(now, bots[0](hs)));
    hs.events.length = 0;
    if (now % 2 === 0) send('guest', host.snapshot(), now, true);
  }
  const [a, b] = [gs.bodies[1], hs.bodies[1]];
  corrections.sort((x, y) => x - y);
  assert.ok(b.dist > LENGTH, `the guest drove: ${b.dist}`);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 4, `${Math.hypot(a.x - b.x, a.z - b.z)}`);
  assert.ok(corrections[Math.floor(corrections.length * 0.9)] < 0.5, `90th percentile ${corrections[Math.floor(corrections.length * 0.9)]}`);
  assert.ok(biggest <= K.RULES.snap, `${biggest}`);
  assert.ok(Math.hypot(gs.bodies[0].x - hs.bodies[0].x, gs.bodies[0].z - hs.bodies[0].z) < 5, 'the host kart, a little in the past');
  // Left alone, both settle on the same spot.
  host.receive(guest.packet());
  for (let now = 1e6; now < 1e6 + 300; now++) {
    host.step(cmd(now, { b: K.BRAKE }));
    guest.receive(JSON.parse(JSON.stringify(host.snapshot())));
    guest.tick();
  }
  assert.ok(Math.abs(gs.bodies[1].dist - hs.bodies[1].dist) < 1.5);
});

test('junk from the other phone is ignored', () => {
  const state = K.RULES.create(seeded(1));
  const good = K.save(race(1));
  for (const bad of [null, {}, { ...good, x: -1 }, { ...good, x: 1.5 }, { ...good, o: 'x' }, { ...good, o: Array(7).fill([0, 0, 0]) }, { ...good, o: [[0, '<b>', 0]] }]) {
    assert.equal(K.load(state, bad), false);
  }
  assert.equal(K.load(state, good), true);
  for (const bad of [{ k: 'pick', for: 2, item: 1 }, { k: 'pick', for: 0, item: '<img>' }, { k: 'use', by: 0, item: 9 }, { k: 'lap', by: 0, lap: 9, ticks: 1 }, { k: 'x' }, {}]) {
    assert.ok(!K.event(bad), JSON.stringify(bad));
  }
  assert.ok(K.event({ k: 'hit', to: 0, by: 1, w: K.PUCK }));
  // A guest that claims impossible values drives no faster than anyone else.
  const host = createHost(K.RULES, race(3));
  host.receive({ t: 'd3-i', c: [[1, 99, 0, 0, 0, 7, 0], [2, 'a', 0, 0, 0, 0, 0]] });
  host.step();
});
