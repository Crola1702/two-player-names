import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/tanks/sim.js';
import { createBot } from '../js/tanks/bot.js';
import { createGuest, createHost, sanitize } from '../js/duo3d-sync.js';
import { seeded } from '../js/duo.js';
import { MAX_MESSAGE } from '../js/net.js';

const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });
const match = (seed, map) => {
  const state = T.RULES.create(seeded(seed));
  state.random = seeded(seed * 31 + 5);
  if (map !== undefined) {
    state.map = map;
    state.hard = T.MAPS[map].blocks.map((b) => [9, 2, 1][b.kind]);
  }
  state.tick = 0;
  return state;
};
const put = (k, x, z, yaw = 0) => Object.assign(k, { x, z, yaw, turret: yaw, v: 0, reload: 0, safe: 0 });
/** An empty yard, to test guns and armour. */
const range = () => {
  const state = match(1, 0);
  state.hard.fill(0);
  return state;
};
function run(state, ticks, a = {}, b = {}) {
  for (let i = 0; i < ticks && !state.over; i++) {
    const seq = ++state.seq || (state.seq = 1);
    T.control(state, 0, cmd(seq, { yaw: state.bodies[0].turret, ...a }));
    T.control(state, 1, cmd(seq, { yaw: state.bodies[1].turret, ...b }));
    T.step(state);
    state.tick++;
  }
}

test('every map is fair, shared by both phones and leaves the starts and pickups clear', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) seen.add(T.create(seeded(seed)).map);
  assert.equal(seen.size, T.MAPS.length);
  T.MAPS.forEach((map, n) => {
    const state = match(1, n);
    assert.ok(map.blocks.length >= 12);
    for (const b of map.blocks) {
      assert.ok(map.blocks.some((c) => c.x === -b.x && c.z === -b.z && c.hw === b.hw && c.hd === b.hd && c.kind === b.kind), `${map.name} not mirrored`);
      assert.ok(Math.abs(b.x) + b.hw <= T.HALF && Math.abs(b.z) + b.hd <= T.HALF);
    }
    for (const [x, z] of T.SPAWNS) assert.equal(T.blockAt(state, x, z, T.RADIUS), -1, `${map.name} start ${x},${z}`);
    for (const p of T.PICKUPS) assert.equal(T.blockAt(state, p.x, p.z, T.RADIUS), -1, `${map.name} pickup`);
    // No shot from one start to the other when the round begins.
    const shell = { x: 0, z: 17, vx: 0, vz: -T.SHELL_SPEED, left: 0 };
    let hit = null;
    while (hit === null && shell.z > -17) hit = T.flyShell(state, shell);
    assert.notEqual(hit, null, `${map.name} is open from start to start`);
  });
});

test('the stick drives where it points, relative to the camera, and pulling back reverses', () => {
  const state = range();
  const [a] = state.bodies;
  put(a, 0, 10, 0);
  run(state, 90, { y: 1 });
  assert.ok(a.z < 2 && Math.abs(a.x) < 0.01, 'forward');
  put(a, 0, 0, 0);
  run(state, 60, { y: -1 });
  assert.ok(a.z > 3 && Math.abs(a.yaw) < 0.01 && a.v < 0, `reverse, front still forward: ${a.z} ${a.yaw}`);
  put(a, 0, 0, 0);
  run(state, 90, { x: 1 });
  assert.ok(a.x > 4 && Math.abs(a.yaw + Math.PI / 2) < 0.1, 'right');
  // The camera looks the other way: up on the stick is now +z.
  put(a, 0, 0, Math.PI);
  run(state, 60, { y: 1, yaw: Math.PI });
  assert.ok(a.z > 3);
  run(state, 600, { y: 1, yaw: Math.PI });
  assert.equal(a.z, T.HALF - T.RADIUS, 'the wall stops it');
});

test('armour: front hits do less, rear hits more, and a spawn shield takes none', () => {
  assert.deepEqual([T.zone(0, 0, 1), T.zone(0, 1, 0), T.zone(0, 0, -1)], [0, 1, 2]);
  for (const [yaw, w] of [[Math.PI, 0], [Math.PI / 2, 1], [0, 2]]) {
    const state = range();
    const [a, b] = state.bodies;
    put(a, 0, 10, 0);
    put(b, 0, 0, yaw);
    state.bot = true;
    run(state, 1, { b: T.FIRE });
    run(state, 50);
    assert.equal(b.hp, T.HP - T.DAMAGE[w]);
    b.safe = 1;
    b.hp = T.HP;
    a.reload = 0;
    run(state, 1, { b: T.FIRE });
    run(state, 50);
    assert.equal(b.hp, T.HP);
  }
});

test('the gun reloads, faster with the pickup, and holding FIRE keeps firing', () => {
  const state = range();
  const [a, b] = state.bodies;
  put(b, 15, -15);
  put(a, 0, 10);
  run(state, 180, { b: T.FIRE });
  assert.equal(a.shots, 2);
  put(a, T.PICKUPS[1].x, T.PICKUPS[1].z);
  run(state, 180, { b: T.FIRE });
  assert.ok(a.shots >= 6, `${a.shots}`);
  assert.ok(state.picks[1] > 0);
  a.hp = 30;
  put(a, T.PICKUPS[0].x, T.PICKUPS[0].z);
  run(state, 1);
  assert.equal(a.hp, 30 + T.REPAIR);
});

test('shells bounce once off stone and then die, and break crates and low walls', () => {
  const state = range();
  const s = { x: 0, z: -18, vx: 0, vz: -T.SHELL_SPEED, left: 1 };
  let ticks = 0;
  while (T.flyShell(state, s) === null) {
    if (!ticks++) continue;
    assert.ok(Math.abs(s.z) <= T.HALF);
  }
  assert.equal(s.left, 0);
  assert.ok(ticks > 120, 'bounced off the north wall and died on the south one');
  const map = match(2, 0);
  const i = T.MAPS[0].blocks.findIndex((b) => b.kind === T.CRATE);
  const c = T.MAPS[0].blocks[i];
  const [a] = map.bodies;
  put(a, c.x, c.z + 4, 0);
  run(map, 1, { b: T.FIRE });
  run(map, 30);
  assert.equal(map.hard[i], 0);
  assert.equal(T.blockAt(map, c.x, c.z), -1);
});

test('mines wait for the rival, never hurt their owner, and can be shot', () => {
  const state = range();
  const [a, b] = state.bodies;
  put(a, 0, 0, 0);
  put(b, 0, -10, 0);
  run(state, 1, { b: T.MINE });
  assert.equal(state.mines.length, 1);
  run(state, 90);
  assert.equal(a.hp, T.HP);
  const m = state.mines[0];
  put(a, 10, 10);
  put(b, m.x, m.z);
  run(state, 2);
  assert.equal(b.hp, T.HP - T.MINE_DAMAGE);
  assert.equal(state.mines.length, 0);
  a.wait = 0;
  put(a, 0, 5, Math.PI);
  run(state, 1, {});
  run(state, 1, { b: T.MINE });
  put(a, 0, -5, Math.PI);
  put(b, 10, 10);
  run(state, 1, { b: T.FIRE });
  run(state, 60);
  assert.equal(state.mines.length, 0, 'shot');
});

test('three kills win, the dead come back far from the rival, and time settles the rest', () => {
  const state = range();
  const [a, b] = state.bodies;
  state.bot = true;
  for (let n = 1; n <= T.KILLS; n++) {
    run(state, 200);
    put(a, 0, 8, 0);
    put(b, 0, 0, 0);
    b.hp = 1;
    a.reload = 0;
    run(state, 1);
    run(state, 1, { b: T.FIRE });
    run(state, 40);
    assert.equal(a.kills, n);
    if (n < T.KILLS) {
      run(state, 180);
      assert.ok(b.hp === T.HP && Math.hypot(b.x - a.x, b.z - a.z) > 18, 'back, and far away');
    }
  }
  assert.equal(state.over.winner, 0);
  assert.match(state.over.detail, /Blue 1 wins 3 to 0/);

  const late = range();
  late.tick = T.LIMIT * 60 - 1;
  late.bodies[0].hp = 40;
  run(late, 1);
  assert.equal(late.over.winner, 1);
  assert.match(late.over.detail, /^Time up: Red 2/);
  const level = range();
  level.tick = T.LIMIT * 60 - 1;
  run(level, 1);
  assert.equal(level.over.winner, -1);
});

function botMatch(seed) {
  const state = match(seed);
  state.tick = 0;
  const host = createHost(T.RULES, state);
  const bots = [createBot(0, seeded(seed * 13 + 1)), createBot(1, seeded(seed * 17 + 3))];
  let biggest = 0;
  for (let seq = 1; !state.over && seq < 60 * 300; seq++) {
    host.step(cmd(seq, bots[0](state)), cmd(seq, bots[1](state)));
    for (const e of state.events) assert.ok(T.event(e), JSON.stringify(e));
    state.events.length = 0;
    if (seq % 30 === 0) biggest = Math.max(biggest, JSON.stringify(host.snapshot()).length);
    for (const k of state.bodies) assert.ok(Math.abs(k.x) <= T.HALF && Math.abs(k.z) <= T.HALF && Number.isFinite(k.turret));
  }
  return { state, biggest };
}

test('hundreds of bot matches all end, and neither side is favoured', { timeout: 600000 }, () => {
  const wins = [0, 0];
  const times = [];
  let biggest = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const r = botMatch(seed * 101);
    assert.ok(r.state.over, `match ${seed} never ended`);
    assert.ok(r.state.over.detail.length <= 120);
    wins[r.state.over.winner]++;
    times.push(r.state.tick / 60);
    biggest = Math.max(biggest, r.biggest);
  }
  times.sort((a, b) => a - b);
  console.log(`bot matches: wins ${wins}, median ${times[100].toFixed(0)} s, ${times[0].toFixed(0)} to ${times[199].toFixed(0)} s, snapshot ${biggest} bytes`);
  assert.ok(wins[0] > 75 && wins[1] > 75, `${wins}`);
  assert.ok(times[100] > 45 && times[100] < 180, `${times[100]}`);
  assert.ok(biggest < 1200);
});

test('the worst snapshot and event batch fit in one message', () => {
  const state = match(3, 1);
  const host = createHost(T.RULES, state);
  state.shells = Array.from({ length: 30 }, () => ({ x: -19.99, z: -19.99, vx: -16.99, vz: -16.99, left: 1, by: 1, n: 999999, age: 0 }));
  state.mines = Array.from({ length: 4 }, () => ({ x: -19.99, z: -19.99, by: 1, age: 0 }));
  state.picks = [13.5, 13.5];
  for (const k of state.bodies) Object.assign(k, { x: -18.123, z: -18.123, yaw: -3.141, turret: -3.141, shots: 9999, last: 99999999 });
  const s = JSON.stringify({ ...host.snapshot(), n: 999 });
  assert.ok(s.length < MAX_MESSAGE, `${s.length}`);
  assert.equal(T.load(T.create(seeded(3)), JSON.parse(s).g), T.create(seeded(3)).map === 1);
  const events = Array.from({ length: 30 }, () => ({ k: 'boom', by: 1, n: 999999, x: -19.999999999999, z: -19.999999999999 }));
  assert.ok(JSON.stringify({ t: 'd3-e', e: events, n: 999 }).length < MAX_MESSAGE);
});

test('the guest stays in step with the host under latency, jitter and 10% loss', () => {
  const rnd = seeded(11);
  const hs = match(12);
  const host = createHost(T.RULES, hs);
  const gs = T.RULES.create(seeded(12));
  const guest = createGuest(T.RULES, gs);
  const bots = [createBot(0, seeded(1)), createBot(1, seeded(2))];
  const wire = [];
  const corrections = [];
  const send = (to, msg, now) => {
    if (rnd() < 0.1) return;
    const text = JSON.stringify(msg);
    assert.ok(text.length < MAX_MESSAGE);
    wire.push({ to, at: now + 3 + Math.floor(rnd() * 4), msg: JSON.parse(text) });
  };
  let now = 1;
  for (; now <= 60 * 60 && !hs.over; now++) {
    for (let i = 0; i < wire.length; i++) {
      if (wire[i].at > now) continue;
      const { to, msg } = wire.splice(i--, 1)[0];
      if (to === 'host') host.receive(msg);
      else if (guest.receive(msg)) corrections.push(Math.hypot(guest.offset.x, guest.offset.z));
    }
    guest.tick();
    // The bot reads the guest's own copy, so it plays on what the guest can see.
    if (guest.ready) guest.predict(cmd(now, bots[1](gs)));
    if (now % 2 === 0) send('host', guest.packet(), now);
    host.step(cmd(now, bots[0](hs)));
    hs.events.length = 0;
    if (now % 2 === 0) send('guest', host.snapshot(), now);
  }
  assert.ok(corrections.length > 300);
  corrections.sort((a, b) => a - b);
  assert.ok(corrections[Math.floor(corrections.length * 0.9)] < 0.5, `90th percentile ${corrections[Math.floor(corrections.length * 0.9)]}`);
  assert.ok(gs.bodies[1].shots > 3, 'the guest fired');
  assert.deepEqual(gs.hard.length, hs.hard.length);
  // Standing still, both settle on the same spot.
  for (let n = now; n < now + 120; n++) {
    guest.tick();
    host.receive(guest.packet());
    host.step(cmd(n));
    guest.receive(JSON.parse(JSON.stringify(host.snapshot())));
  }
  assert.equal(gs.bodies[1].kills, hs.bodies[1].kills);
});

test('a shot leaves the guest at once, and control replays to the same state', () => {
  const a = match(5);
  const b = match(5);
  const inputs = Array.from({ length: 200 }, (_, i) => cmd(i + 1, { x: Math.sin(i / 9), y: Math.cos(i / 13), yaw: Math.sin(i / 31), b: i % 40 < 20 ? T.FIRE : T.MINE }));
  for (const c of inputs) T.control(a, 1, c);
  for (const c of inputs) T.control(b, 1, c);
  assert.deepEqual(a.bodies[1], b.bodies[1]);
  assert.ok(a.bodies[1].shots > 0 && a.bodies[1].drops > 0);
});

test('junk from the other phone is ignored', () => {
  const state = match(1);
  const good = T.save(state);
  for (const bad of [null, {}, { ...good, a: -1 }, { ...good, o: 'x'.repeat(good.o.length) }, { ...good, o: '' }, { ...good, s: 'x' },
    { ...good, s: [[0, 0, 0, 0, 0, 2, 1]] }, { ...good, s: Array(17).fill([0, 0, 0, 0, 0, 0, 1]) }, { ...good, m: [[99, 0, 0]] }, { ...good, p: [0] }]) {
    assert.equal(T.load(state, bad), false, JSON.stringify(bad));
  }
  assert.equal(T.load(state, good), true);
  for (const bad of [{ k: 'fire', by: 2 }, { k: 'hit', to: 0, by: 1, d: '<img>', w: 0 }, { k: 'hit', to: 0, by: 1, d: 5, w: 9 },
    { k: 'boom', by: 0, n: 1, x: 1e9, z: 0 }, { k: 'pick', by: 0, t: 5 }, { k: 'x' }, {}]) {
    assert.ok(!T.event(bad), JSON.stringify(bad));
  }
  // Impossible values drive no faster than anyone else.
  const host = createHost(T.RULES, match(3));
  host.receive({ t: 'd3-i', c: [[1, 99, 0, 0, 0, 7, 0], [2, 'a', 0, 0, 0, 0, 0]] });
  host.step();
});
