import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/planes/sim.js';
import { createBot } from '../js/planes/bot.js';
import def from '../js/planes/index.js';
import { createGuest, createHost, DT, sanitize } from '../js/duo3d-sync.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });
const match = (seed = 1) => {
  const state = P.RULES.create(seeded(seed));
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  return state;
};
/** Plane 0 high over open sea, plane 1 `d` metres ahead of its nose, flying the same way. */
const chase = (state, d = 30) => {
  Object.assign(state.bodies[0], { x: -100, y: 45, z: 0, yaw: -Math.PI / 2, pitch: 0 });
  Object.assign(state.bodies[1], { x: -100 + d, y: 45, z: 0, yaw: -Math.PI / 2, pitch: 0 });
};
const run = (state, a, b, ticks = 1) => {
  const host = createHost(P.RULES, state);
  state.tick = 0;
  const events = [];
  for (let i = 1; i <= ticks && !state.over; i++) {
    host.step(cmd(i, a), cmd(i, b));
    events.push(...state.events.splice(0));
  }
  return events;
};

test('a plane left alone levels out and keeps flying', () => {
  const state = match();
  chase(state, 60);
  run(state, { y: 1 }, {}, 30);
  assert.ok(state.bodies[0].pitch > 0.5 && state.bodies[0].y > 45);
  run(state, {}, {}, 60);
  assert.equal(state.bodies[0].pitch, 0);
});

test('the sea and the islands bounce you, and never shoot you down', () => {
  for (const at of [{ x: -100, z: 0 }, { x: P.ISLANDS[0].x, z: P.ISLANDS[0].z + 30 }]) {
    const state = match();
    const p = state.bodies[0];
    Object.assign(p, at, { y: 8, yaw: 0, hp: 5 });
    const events = run(state, { y: -1 }, {}, 120);
    assert.ok(events.some((e) => e.k === 'bump' && e.to === 0));
    assert.ok(p.y >= P.ground(p.x, p.z) + 1.19, `${p.y}`);
    assert.equal(p.hp, 1);
    assert.equal(p.down, 0);
  }
});

test('the edge of the map turns a plane back', () => {
  const state = match();
  const p = state.bodies[0];
  Object.assign(p, { x: 140, y: 45, z: 0, yaw: -Math.PI / 2 });
  let far = 0;
  const host = createHost(P.RULES, state);
  state.tick = 0;
  for (let i = 1; i < 600; i++) {
    host.step(cmd(i), cmd(i));
    far = Math.max(far, Math.hypot(p.x, p.z));
  }
  assert.ok(far < P.RADIUS + 40, `${far}`);
});

test('guns hit what is in front, not what is behind, and a roll dodges them', () => {
  let state = match();
  chase(state);
  run(state, { b: P.FIRE }, { b: P.FIRE }, 30);
  assert.ok(state.bodies[1].hp < P.HP);
  assert.equal(state.bodies[0].hp, P.HP, 'the one in front cannot shoot backwards');
  state = match();
  chase(state);
  run(state, { b: P.FIRE }, { b: P.ROLL }, 40);
  assert.equal(state.bodies[1].hp, P.HP);
});

test('three shoot-downs win, a parachute and a respawn in between', () => {
  const state = match();
  state.bodies[0].kills = 2;
  chase(state);
  state.bodies[1].hp = 1;
  const events = run(state, { b: P.FIRE }, {}, 1);
  assert.ok(events.some((e) => e.k === 'down' && e.to === 1));
  assert.equal(state.over.winner, 0);
  assert.match(state.over.detail, /Blue 1 wins 3 to 0/);

  const again = match();
  chase(again);
  again.bodies[1].hp = 1;
  run(again, { b: P.FIRE }, {}, 1);
  assert.ok(again.bodies[1].down > 0);
  run(again, {}, {}, Math.ceil(P.DOWN_TIME / DT) + 2);
  assert.equal(again.bodies[1].down, 0);
  assert.equal(again.bodies[1].hp, P.HP);
  assert.ok(again.bodies[1].safe > 0);
});

test('time runs out: most shoot-downs, then the sturdier plane, else a draw', () => {
  for (const [kills, hp, winner] of [[[1, 0], [10, 100], 0], [[1, 1], [10, 20], 1], [[0, 0], [100, 100], -1]]) {
    const state = match();
    state.bodies.forEach((p, i) => { p.kills = kills[i]; p.hp = hp[i]; });
    const host = createHost(P.RULES, state);
    state.tick = P.LIMIT - 1;
    host.step(cmd(1), cmd(1));
    assert.equal(state.over.winner, winner);
  }
});

test('both guns count before anyone falls', () => {
  const state = match();
  state.bodies.forEach((p) => { p.hp = 1; });
  Object.assign(state.bodies[0], { x: -100, y: 45, z: 0, yaw: -Math.PI / 2 });
  Object.assign(state.bodies[1], { x: -70, y: 45, z: 0, yaw: Math.PI / 2 });
  run(state, { b: P.FIRE }, { b: P.FIRE }, 1);
  assert.deepEqual(state.bodies.map((p) => p.kills), [1, 1]);
});

test('a late view is made up for, and no further than half a second', () => {
  const shoot = (seen) => {
    const state = match();
    chase(state);
    // The rival has just jinked away: 20 ticks ago it was still dead ahead.
    state.trail[1] = Array.from({ length: 33 }, (_, i) => ({ x: -70, y: 45, z: i < 25 ? 0 : 40, hide: false }));
    state.bodies[1].z = 40;
    state.tick = 100;
    Object.assign(state.bodies[0], { fire: 1, seen });
    P.step(state);
    return state.bodies[1].hp < P.HP;
  };
  assert.equal(shoot(0), false, 'the host sees the present');
  assert.equal(shoot(100 - 20 + P.INTERP), true);
  assert.equal(shoot(1), true, 'a silly claim is clamped to the oldest allowed');
});

test('load and event refuse hostile data', () => {
  const state = match();
  assert.ok(P.load(state, P.save(state)));
  for (const g of [null, {}, { x: -1 }, { x: 1.5 }, { x: 1 << 30 }, { x: '3' }]) assert.equal(P.load(state, g), false);
  for (const e of [{ k: 'hit', to: 0, by: 1 }, { k: 'down', to: 1, by: 0 }, { k: 'bump', to: 0 }, { k: 'pick', for: 1, ring: 0 }]) assert.ok(P.event(e));
  for (const e of [{}, { k: 'hit', to: 2, by: 0 }, { k: 'down', to: '<b>', by: 0 }, { k: 'pick', for: 0 }, { k: 'x' }]) assert.equal(P.event(e), false);
  const guest = createGuest(P.RULES, P.RULES.create(seeded()));
  assert.equal(guest.receive({ t: 'd3-s', k: 1, a: 0, b: [[1], [2]], g: { x: 0 } }), false);
  assert.equal(def.id, 'planes');
});

test('replaying the same commands predicts the same plane, and messages stay small', () => {
  const random = seeded(9);
  const a = match(3);
  const b = match(3);
  for (let i = 1; i < 2000; i++) {
    const c = cmd(i, { x: random() * 2 - 1, y: random() * 2 - 1, b: Math.floor(random() * 8), a: i });
    P.control(a, 1, c);
    P.control(b, 1, c);
    a.events.length = b.events.length = 0;
  }
  assert.deepEqual(a.bodies[1], b.bodies[1]);
  a.bodies.forEach((p) => P.RULES.fields.forEach((f) => { p[f] = -12345.678; }));
  a.taken.fill(0);
  const events = Array.from({ length: 30 }, () => ({ k: 'pick', for: 1, ring: 1 }));
  const host = createHost(P.RULES, match());
  assert.ok(JSON.stringify(host.snapshot()).length < MAX_MESSAGE);
  assert.ok(JSON.stringify({ t: 'd3-s', b: a.bodies.map((p) => P.RULES.fields.map((f) => p[f])), g: P.save(a) }).length < 1000);
  assert.ok(JSON.stringify({ t: 'd3-e', n: 1e6, e: events }).length < MAX_MESSAGE);
});

/**
 * Bot against bot through the real host and guest: the guest bot sees what the guest phone would,
 * `lag` ticks late each way, with lost packets.
 */
function netMatch(seed, lag, { loss = 0.02, compensate = true } = {}) {
  const state = match(seed);
  const view = P.RULES.create(seeded(seed));
  const host = createHost(P.RULES, state);
  const guest = createGuest(P.RULES, view);
  const bots = [createBot(0, seeded(seed * 13 + 1)), createBot(1, seeded(seed * 17 + 3))];
  const drop = seeded(seed * 7 + 11);
  const down = [];
  const up = [];
  const hits = [0, 0];
  for (let seq = 1; !state.over && seq < P.LIMIT + 1000; seq++) {
    while (up[0]?.at <= seq) host.receive(up.shift().m);
    while (down[0]?.at <= seq) guest.receive(down.shift().m);
    host.step(cmd(seq, bots[0](state)), lag === null ? cmd(seq, bots[1](state)) : null);
    for (const e of state.events.splice(0)) if (e.k === 'hit') hits[e.by]++;
    if (lag === null) continue;
    if (seq % 2 === 0 && drop() >= loss) down.push({ at: seq + lag, m: structuredClone(host.snapshot()) });
    guest.tick();
    const c = cmd(seq, guest.ready ? { ...bots[1](view), a: compensate && view.tick > 0 ? view.tick : 0 } : {});
    guest.predict(c);
    if (seq % 2 === 0 && drop() >= loss) up.push({ at: seq + lag, m: structuredClone(guest.packet()) });
  }
  return { state, hits };
}

function series(n, lag, options) {
  const wins = [0, 0, 0];
  const hits = [0, 0];
  const times = [];
  let onTime = 0;
  for (let seed = 1; seed <= n; seed++) {
    const r = netMatch(seed, lag, options);
    const { winner } = r.state.over;
    wins[winner < 0 ? 2 : winner]++;
    times.push(r.state.tick * DT);
    if (r.state.bodies.every((p) => p.kills < P.GOAL)) onTime++;
    hits[0] += r.hits[0];
    hits[1] += r.hits[1];
  }
  times.sort((a, b) => a - b);
  return { wins, hits, onTime, median: times[n >> 1], min: times[0], max: times.at(-1) };
}

test('300 bot matches: a sensible length and no side favoured', (t) => {
  const r = series(300, null);
  t.diagnostic(JSON.stringify(r));
  assert.ok(r.median > 60 && r.median < 175, `${r.median}`);
  assert.ok(r.max <= 180);
  assert.ok(Math.abs(r.wins[0] - r.wins[1]) < 45, `${r.wins}`);
});

test('a guest that sees the past lands as many shots as the host', (t) => {
  for (const lag of [2, 6]) {
    const fair = series(60, lag);
    const unfair = series(60, lag, { compensate: false });
    t.diagnostic(`lag ${lag}: compensated ${JSON.stringify(fair)} without ${JSON.stringify(unfair)}`);
    const share = (r) => r.hits[1] / (r.hits[0] + r.hits[1]);
    assert.ok(share(fair) > 0.45 && share(fair) < 0.55, `${share(fair)}`);
    assert.ok(share(fair) > share(unfair));
  }
});
