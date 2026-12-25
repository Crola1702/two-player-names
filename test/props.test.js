import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/props/sim.js';
import { createBot } from '../js/props/bot.js';
import { createGuest, createHost, packCmds, sanitize } from '../js/duo3d-sync.js';
import { seeded } from '../js/duo.js';
import { MAX_MESSAGE } from '../js/net.js';

const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });

/** A match. `round` 1: the host hides first. Round 2: the guest hides first. */
function match(seed = 7, round = 1) {
  const state = P.RULES.create(seeded(seed), round);
  state.random = seeded(seed + 1000);
  const host = createHost(P.RULES, state);
  const g = P.RULES.create(seeded(seed), round);
  const client = createGuest(P.RULES, g);
  return { state, host, g, client, seq: 0 };
}
/** One host tick with a command for each; returns the events. */
function tick(m, a = {}, b = {}) {
  m.seq++;
  m.host.step(cmd(m.seq, a), cmd(m.seq, b));
  return m.state.events.splice(0);
}
function until(m, phase, half = m.state.half) {
  const events = [];
  for (let i = 0; i < 20000 && !(m.state.ready && m.state.phase === phase && m.state.half === half); i++) events.push(...tick(m));
  return events;
}
const toy = (state, p) => P.entry(p.type, p.x, p.z, p.yaw);
const same = (a, b) => a.every((v, i) => v === b[i]);
/** Puts the seeker a short way from a point, looking at it, on a clear floor. */
function face(state, seeker, x, z, height) {
  state.room.length = 0;
  Object.assign(seeker, { x, z: z + 2, yaw: 0, pitch: Math.atan2(height / 2 - P.EYE, 2), stun: 0, cool: 0 });
}
const press = (m, side, b) => {
  const look = { yaw: m.state.bodies[side].yaw, pitch: m.state.bodies[side].pitch };
  const one = side ? tick(m, {}, { ...look, b }) : tick(m, { ...look, b });
  return [...one, ...tick(m, look, look)];
};
/** Moves every loose toy but the first out of the way. */
const clear = (state) => { state.toys = [P.entry(0, 6, -5, 0)]; };

test('hiders alternate, and a match is two halves with a role card each', () => {
  const m = match();
  const seen = [];
  let last = '';
  while (!m.state.over && m.seq < 30000) {
    tick(m);
    const key = `${m.state.half} ${m.state.phase} ${P.hiderSide(m.state)}`;
    if (key !== last) seen.push(last = key);
  }
  assert.deepEqual(seen, ['0 0 0', '0 1 0', '0 2 0', '0 3 0', '1 0 1', '1 1 1', '1 2 1', '1 3 1']);
  assert.equal(P.RULES.create(seeded(1), 2).bodies[1].role, P.HIDER);
  // Nobody was found: an equal score is a draw.
  assert.deepEqual(m.state.over, { winner: -1, detail: 'Time hidden: Blue 90 s, Red 90 s.' });
  assert.ok(m.seq / 60 < 240, `${m.seq / 60}`);
});

test('the layout is public and shuffled, the loose toys are not', () => {
  assert.deepEqual(P.RULES.create(seeded(5), 1).room, P.RULES.create(seeded(5), 1).room);
  assert.notDeepEqual(P.RULES.create(seeded(5), 1).room, P.RULES.create(seeded(6), 1).room);
  const [a, b] = [match(5), match(5)];
  b.state.random = seeded(99);
  until(a, P.CARD);
  until(b, P.CARD);
  assert.notDeepEqual(a.state.toys, b.state.toys);
  for (let seed = 1; seed <= 200; seed++) {
    const m = match(seed);
    until(m, P.CARD);
    assert.equal(m.state.toys.length, P.TOYS, `seed ${seed}`);
  }
});

test('a wrong toy stuns, a miss only jams briefly, the right one ends the half', () => {
  const m = match();
  until(m, P.SEEK);
  const { state } = m;
  const [hider, seeker] = state.bodies;
  clear(state);
  face(state, seeker, 6, -5, 0.6);
  let events = press(m, 1, P.TAG);
  assert.ok(events.some((e) => e.k === 'wrong' && e.d === 0));
  assert.ok(seeker.stun > P.WRONG_STUN - 3);
  const from = seeker.x;
  tick(m, {}, { x: 1, b: 0 });
  assert.equal(seeker.x, from, 'stunned seekers stand still');
  assert.ok(!press(m, 1, P.TAG).some((e) => e.k === 'wrong'), 'and cannot tag');

  Object.assign(seeker, { stun: 0, cool: 0, pitch: 0.6 });
  assert.ok(press(m, 1, P.TAG).some((e) => e.k === 'miss'));
  assert.equal(seeker.stun, 0);

  Object.assign(hider, { x: -3, z: 0, type: 2 });
  for (let i = 0; i < 20; i++) tick(m);
  face(state, seeker, -3, 0, P.KINDS[2].h);
  events = press(m, 1, P.TAG);
  assert.ok(events.some((e) => e.k === 'found'));
  assert.equal(state.phase, P.REVEAL);
  assert.equal(state.scores[0], 0);
});

test('furniture blocks the tagger', () => {
  const room = [{ x: 0, z: 1, hw: 1, hd: 0.3, h: 1.45 }];
  const toys = [P.entry(0, 0, 0, 0)];
  const p = { x: 0, z: 2.2, yaw: 0, pitch: Math.atan2(0.3 - P.EYE, 2.2) };
  assert.equal(P.aimed(room, toys, p), -1);
  assert.equal(P.aimed([], toys, p), 0);
  assert.equal(P.aimed([], toys, { ...p, z: 9, pitch: -0.13 }), -1, 'out of range');
});

test('copy takes the shape next to you, lock freezes, turn only when free', () => {
  const m = match();
  until(m, P.HIDE);
  const { state } = m;
  const [hider, seeker] = state.bodies;
  clear(state);
  Object.assign(hider, { x: 6 - 0.8, z: -5, type: 3 });
  press(m, 0, P.COPY);
  assert.equal(hider.type, 0);
  Object.assign(hider, { x: 0, z: 0, type: 3 });
  press(m, 0, P.COPY);
  assert.equal(hider.type, 3, 'nothing near');
  press(m, 0, P.LOCK);
  const before = { x: hider.x, z: hider.z, yaw: hider.yaw };
  for (let i = 0; i < 30; i++) tick(m, { x: 1, b: P.TURN });
  assert.deepEqual({ x: hider.x, z: hider.z, yaw: hider.yaw }, before);
  press(m, 0, P.LOCK);
  for (let i = 0; i < 30; i++) tick(m, { b: P.TURN });
  assert.notEqual(hider.yaw, before.yaw);
  const z = seeker.z;
  tick(m, {}, { y: 1 });
  assert.equal(seeker.z, z, 'the seeker waits while you hide');
});

test('one decoy: it takes the next two whistles and costs the seeker more', () => {
  const m = match();
  until(m, P.SEEK);
  const { state } = m;
  const [hider, seeker] = state.bodies;
  clear(state);
  Object.assign(hider, { x: -3, z: 2, type: 1, cam: 0 });
  press(m, 0, P.DECOY);
  assert.ok(state.decoy);
  assert.equal(state.list.length, 3);
  press(m, 0, P.DECOY);
  assert.equal(state.list.length, 3, 'only one');
  Object.assign(hider, { x: 4, z: 2 });
  Object.assign(seeker, { x: -3, z: 5 });
  const heard = [];
  for (let i = 0; i < 3; i++) {
    state.next = 1;
    const events = tick(m);
    heard.push(events.find((e) => e.k === 'whistled').d);
    assert.equal(events.find((e) => e.k === 'whistle').for, 1);
  }
  assert.deepEqual(heard, [1, 1, 0]);
  // Past the lag window: the tagger looks a moment back for a guest.
  for (let i = 0; i < 20; i++) tick(m);
  face(state, seeker, state.decoy[1] / P.STEP, state.decoy[2] / P.STEP, P.KINDS[1].h);
  assert.ok(press(m, 1, P.TAG).some((e) => e.k === 'wrong' && e.d === 1));
  assert.ok(seeker.stun > P.WRONG_STUN);
  assert.equal(state.decoy, null);
});

// ---------- what reaches the seeker's phone ----------

const seekerData = (m) => JSON.parse(JSON.stringify(m.host.snapshot()));
const FIELD = (name) => P.RULES.fields.indexOf(name);

test('a seeking guest gets nothing about the hider before the search', () => {
  const m = match(11);
  const events = [];
  for (let i = 0; i < P.TIMES[P.CARD] + P.TIMES[P.HIDE] - 10; i++) {
    events.push(...tick(m, { x: i % 200 < 100 ? 1 : -1, y: 0.5, b: i % 90 === 0 ? P.COPY : 0 }));
    if (i % 100) continue;
    const s = seekerData(m);
    assert.deepEqual(s.g.l, []);
    assert.deepEqual(Object.keys(s.g).sort(), ['h', 'l', 'p', 's', 't']);
    assert.ok(s.b[0].every((v, f) => v === 0 || (f === FIELD('role') && v === P.HIDER)));
  }
  assert.deepEqual(events.filter((e) => e.for !== 0), [], 'no event for the seeker says anything');
});

test('during the search the hider is one more toy among the others', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const m = match(seed);
    until(m, P.SEEK);
    const { state } = m;
    const hider = state.bodies[0];
    const s = seekerData(m);
    assert.deepEqual(Object.keys(s.g).sort(), ['h', 'l', 'p', 's', 't']);
    assert.ok(s.b[0].every((v, f) => v === 0 || (f === FIELD('role') && v === P.HIDER)));
    const list = [];
    for (let i = 0; i < s.g.l.length; i += 4) list.push(s.g.l.slice(i, i + 4));
    assert.equal(list.length, P.TOYS + 1);
    assert.ok(list.every((t) => t.every(Number.isInteger)), 'same precision for all');
    assert.equal(list.filter((t) => same(t, toy(state, hider))).length, 1);
    // Sorted by position only: the slot says nothing and follows the spot.
    assert.deepEqual(list, [...list].sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0] || a[3] - b[3]));
    // A locked hider: the message does not change at all from one tick to the next.
    for (let i = 0; i < 60; i++) tick(m);
    assert.deepEqual(seekerData(m).g.l, s.g.l);
    assert.deepEqual(seekerData(m).b[0], s.b[0]);
  }
});

test('no event for the seeker carries the hider, and the sound is only a rough direction', () => {
  const m = match(21);
  until(m, P.SEEK);
  const { state } = m;
  const events = [];
  for (let i = 0; i < P.TIMES[P.SEEK] - 1; i++) events.push(...tick(m, { x: 1, y: i % 120 < 60 ? 1 : -1, b: i === 100 ? P.DECOY : 0 }));
  const mine = events.filter((e) => e.for === undefined || e.for === 1);
  assert.ok(mine.length >= 6);
  for (const e of mine) {
    assert.ok(e.k === 'whistle', e.k);
    assert.deepEqual(Object.keys(e).sort(), ['for', 'k', 's']);
    assert.ok(e.s >= 0 && e.s < 8);
  }
  assert.equal(state.phase, P.SEEK);
});

test('the guest who hides is told everything, the seeking host nothing extra is drawn from', () => {
  const m = match(3, 2);
  until(m, P.SEEK);
  const s = seekerData(m);
  assert.equal(s.g.o.length, P.TOYS * 4);
  assert.equal(s.g.l, undefined);
});

// ---------- netcode ----------

test('the guest builds the same list and predicts its own body', () => {
  for (const round of [1, 2]) {
    const m = match(31, round);
    let rnd = seeded(8);
    let c = {};
    for (let i = 0; i < P.TIMES[P.CARD] + P.TIMES[P.HIDE] + 900; i++) {
      m.client.tick();
      if (i % 40 === 0) c = { x: Math.round((rnd() * 2 - 1) * 100) / 100, y: Math.round((rnd() * 2 - 1) * 100) / 100, yaw: Math.round(rnd() * 3000) / 1000 };
      const mine = cmd(i + 1, c);
      m.client.predict(mine);
      m.host.receive(packCmds([mine]));
      m.host.step(cmd(i + 1), null);
      m.state.events.length = 0;
      if (i % 2) assert.ok(m.client.receive(JSON.parse(JSON.stringify(m.host.snapshot()))));
    }
    const [a, b] = [m.state.bodies[1], m.g.bodies[1]];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.15, `${a.x},${a.z} ${b.x},${b.z}`);
    if (round === 1) assert.deepEqual(m.g.list, m.state.list);
    else assert.deepEqual(m.g.toys, m.state.toys);
  }
});

test('hostile snapshots, commands and events are rejected', () => {
  const m = match();
  until(m, P.SEEK);
  const good = m.host.snapshot().g;
  assert.ok(P.RULES.load(m.g, good));
  const hider = { p: 2, t: 10, h: 0, s: [0, 0], o: [0, 0, 0, 0], d: [], n: 5 };
  assert.ok(P.RULES.load(m.g, hider));
  for (const bad of [null, 5, {}, { ...good, p: 9 }, { ...good, t: -1 }, { ...good, s: [0, 'a'] }, { ...good, l: [0, 0, 0] },
    { ...good, l: [99, 0, 0, 0] }, { ...good, l: [0, 1e9, 0, 0] }, { ...good, l: Array(4000).fill(0) }, { ...good, l: 'x' },
    { ...hider, d: [0, 0, 0, 0, 0, 0, 0, 0] }, { ...hider, o: undefined }, { ...hider, n: 1.5 }]) {
    assert.equal(P.RULES.load(m.g, bad), false, JSON.stringify(bad)?.slice(0, 60));
  }
  for (const bad of [{ k: 'whistle', s: 8 }, { k: 'whistled' }, { k: 'wrong', x: 'a', z: 0, d: 0 }, { k: 'found', x: 1e9, z: 0 }, { k: '<b>' }]) {
    assert.equal(P.RULES.event(bad), false, JSON.stringify(bad));
  }
  for (const e of [{ k: 'go' }, { k: 'whistle', s: 0 }, { k: 'wrong', x: -160, z: 120, d: 1 }, { k: 'time', x: 0, z: 0 }]) assert.ok(P.RULES.event(e));
});

test('the biggest message fits', () => {
  for (const round of [1, 2]) {
    const m = match(4, round);
    until(m, P.SEEK);
    const [wide, deep] = [-P.HX * P.STEP, -P.HZ * P.STEP];
    const full = Array.from({ length: P.TOYS + 2 }, () => [7, wide, deep, 63]);
    m.state.list = full;
    m.state.toys = full.slice(0, P.TOYS);
    m.state.decoy = full[0];
    for (const p of m.state.bodies) for (const f of P.RULES.fields) p[f] = -123.456;
    m.state.bodies[0].role = P.HIDER;
    m.state.bodies[1].role = round === 1 ? P.SEEKER : P.HIDER;
    const size = JSON.stringify({ ...m.host.snapshot(), n: 999 }).length;
    assert.ok(size < MAX_MESSAGE, `${size}`);
  }
});

// ---------- bots ----------

test('bot matches end in time, the hider often survives and often is found', () => {
  const times = [];
  const wins = [0, 0, 0];
  for (let seed = 1; seed <= 100; seed++) {
    const m = match(seed * 7, 1 + (seed % 2));
    const bots = [createBot(0, seeded(seed)), createBot(1, seeded(seed + 500))];
    while (!m.state.over && m.seq < 20000) {
      const [a, b] = bots.map((bot) => bot(m.state));
      for (const e of tick(m, a, b)) if (e.k === 'found' || e.k === 'time') times.push(m.state.scores[P.hiderSide(m.state)]);
    }
    assert.ok(m.state.over, `match ${seed}`);
    wins[m.state.over.winner < 0 ? 2 : m.state.over.winner]++;
  }
  times.sort((a, b) => a - b);
  const full = times.filter((t) => t === 90).length / times.length;
  assert.ok(times[100] > 30 && times[100] < 80, `median ${times[100]}`);
  assert.ok(full > 0.2 && full < 0.55, `${full}`);
  assert.ok(wins[0] > 25 && wins[1] > 25, `${wins}`);
});
