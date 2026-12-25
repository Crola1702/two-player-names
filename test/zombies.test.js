import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Z from '../js/zombies/sim.js';
import { createBot } from '../js/zombies/bot.js';
import { createGuest, createHost, sanitize } from '../js/duo3d-sync.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });
const match = (seed = 1) => {
  const state = Z.RULES.create(seeded(seed));
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  return state;
};
let seq = 0;
/** Runs n ticks with fixed commands for both defenders. */
function run(state, n, a = {}, b = {}) {
  const events = [];
  for (let i = 0; i < n && !state.over; i++) {
    seq++;
    Z.control(state, 0, cmd(seq, a));
    Z.control(state, 1, cmd(seq, b));
    Z.step(state);
    state.tick++;
    events.push(...state.events.splice(0));
  }
  return events;
}
/** Puts a zombie in the yard, chasing. */
function spawn(state, n, kind, x, z, hp = Z.KINDS[kind].hp) {
  Object.assign(state.bodies[2 + n], { kind, hp, x, z, cool: 0 });
  Object.assign(state.brain[n], { stage: 2, hit: 0 });
}
/** A wave that stays open with nothing left to arrive. */
function quiet(state) {
  Object.assign(state, { rest: 0, wave: 1, queue: [], left: 9 });
  Object.assign(state.bodies[0], { x: 0, z: 4 });
  Object.assign(state.bodies[1], { x: 8, z: 9 });
  return state;
}

test('a shot with a little error hits, pays both, and a far miss does not', () => {
  const state = quiet(match());
  spawn(state, 0, Z.WALKER, 0.5, -4);
  assert.ok(Z.pick(state, 0));
  assert.equal(Z.pick(Object.assign(state, {}), 1), null);
  run(state, 80, { b: Z.FIRE }, {});
  assert.equal(state.bodies[2].kind, 0);
  assert.equal(state.bodies[0].kills, 1);
  assert.equal(state.bodies[0].pts, Z.KINDS[Z.WALKER].pts);
  assert.equal(state.bodies[1].pts, Z.KINDS[Z.WALKER].pts);
  spawn(state, 1, Z.WALKER, 6, -4);
  assert.equal(Z.pick(state, 0), null);
});

test('the guest may hit where the zombie was a moment ago, but not in a slot that was refilled', () => {
  const state = quiet(match());
  Object.assign(state.bodies[1], { x: 0, z: 6 });
  spawn(state, 0, Z.RUNNER, 0, -4, 500);
  run(state, 20);
  const q = state.bodies[2];
  const was = { x: q.x, z: q.z };
  Object.assign(state.brain[0], { stage: 9 });
  q.x += 4;
  const aim = Math.atan2(state.bodies[1].x - was.x, state.bodies[1].z - was.z);
  state.bodies[1].yaw = aim;
  assert.equal(Z.pick(state, 1), null);
  assert.ok(Z.pick(state, 1, [0, 6, 12, 18]));
  q.kind = 0;
  Object.assign(state, { queue: [Z.WALKER], spawn: 0, left: 1 });
  run(state, 1);
  assert.equal(state.bodies[2].kind, Z.WALKER);
  state.bodies[1].yaw = aim;
  assert.equal(Z.pick(state, 1, [6, 12, 18]), null);
});

test('a downed partner is revived by standing close, and both down loses', () => {
  const state = quiet(match());
  Object.assign(state.bodies[1], { down: 1, hp: 0, x: 0, z: 7 });
  run(state, 200);
  assert.equal(state.bodies[1].down, 1);
  state.bodies[1].z = 5.5;
  run(state, 200);
  assert.equal(state.bodies[1].down, 0);
  assert.ok(state.bodies[1].hp > 0);
  for (const p of state.bodies.slice(0, 2)) Object.assign(p, { down: 1, hp: 0 });
  run(state, 1);
  assert.equal(state.over.winner, 0);
});

test('clearing the last wave wins; earlier ones open the shop and both ready skips the break', () => {
  const state = quiet(match());
  state.left = 0;
  Object.assign(state.bodies[1], { down: 1, hp: 0, pts: 200 });
  run(state, 1);
  assert.ok(state.rest > 10);
  assert.equal(state.bodies[1].down, 0);
  run(state, 1, { a: Z.READY }, { a: Z.RIFLE });
  assert.equal(state.bodies[1].gun, 1);
  assert.equal(state.bodies[1].pts, 220 - Z.PRICE[Z.RIFLE]);
  state.boards[2] = 0;
  run(state, 1, {}, { a: Z.BOARD });
  assert.equal(state.boards[2], Z.BOARDS);
  assert.equal(state.wave, 1);
  run(state, 2, {}, { a: Z.READY });
  assert.equal(state.wave, 2);
  run(state, 1, { a: Z.RIFLE }, {});
  assert.equal(state.bodies[0].gun, 0, 'no shopping during a wave');

  Object.assign(state, { wave: Z.WAVES, queue: [], left: 0 });
  run(state, 1);
  assert.equal(state.over.winner, 1);
});

test('buying with too few points does nothing, and an empty rifle falls back to the pistol', () => {
  const state = match();
  run(state, 1, { a: Z.RIFLE });
  assert.equal(state.bodies[0].rifle, 0);
  Object.assign(quiet(state).bodies[0], { rifle: 1, gun: 1, ammo: 1, res: 0 });
  run(state, 60, { b: Z.FIRE });
  assert.equal(state.bodies[0].gun, 0);
  assert.ok(state.bodies[0].ammo > 0);
});

test('zombies chew through a gate before they get in', () => {
  const state = quiet(match());
  Object.assign(state.bodies[2], { kind: Z.BRUTE, hp: 999, x: 0, z: -18 });
  Object.assign(state.brain[0], { gate: 0, stage: 0 });
  state.bodies[0].safe = 1e9;
  const events = run(state, 60 * 5.5);
  assert.ok(events.some((e) => e.k === 'chew'));
  assert.ok(state.bodies[2].z < -12, 'still outside');
  run(state, 60 * 8);
  assert.equal(state.boards[0], 0);
  assert.ok(state.bodies[2].z > -11);
});

/** Bots for both sides; `idle` leaves player 0 standing still. */
function botMatch(seed, idle = false) {
  const state = match(seed);
  const host = createHost(Z.RULES, state);
  const bots = [createBot(0, seeded(seed * 13 + 1)), createBot(1, seeded(seed * 17 + 3))];
  for (let n = 1; !state.over && n < 60 * 600; n++) {
    host.step(cmd(n, idle ? {} : bots[0](state)), cmd(n, bots[1](state)));
    state.events.length = 0;
  }
  return state;
}

test('hundreds of bot matches end in two to five minutes, fair to both, and the partner cannot carry you', () => {
  const kills = [0, 0];
  let wins = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const state = botMatch(seed * 7);
    assert.ok(state.over, `match ${seed} never ended`);
    assert.ok(state.tick > 60 * 100 && state.tick < 60 * 300, `${state.tick / 60} s`);
    wins += state.over.winner;
    kills.forEach((_, i) => { kills[i] += state.bodies[i].kills; });
  }
  assert.ok(wins > 150, `${wins}`);
  assert.ok(Math.abs(kills[0] - kills[1]) < (kills[0] + kills[1]) * 0.05, `${kills}`);
  let alone = 0;
  for (let seed = 1; seed <= 60; seed++) alone += botMatch(seed * 11, true).over.winner;
  assert.ok(alone < 10, `the bot wins ${alone} of 60 on its own`);
});

/** A real guest behind `delay` ticks of latency each way, played by a bot. */
function linked(seed, delay, { idleHost = false, check } = {}) {
  const hs = match(seed);
  const gs = Z.RULES.create(seeded(seed));
  const host = createHost(Z.RULES, hs);
  const guest = createGuest(Z.RULES, gs);
  const bots = [createBot(0, seeded(seed * 13 + 1)), createBot(1, seeded(seed * 17 + 3))];
  const up = [];
  const down = [];
  const hits = { shots: 0, hit: 0 };
  for (let n = 1; !hs.over && n < 60 * 600; n++) {
    while (up.length && up[0][0] <= n) host.receive(up.shift()[1]);
    while (down.length && down[0][0] <= n) guest.receive(down.shift()[1]);
    host.step(n > 180 && !idleHost ? cmd(n, bots[0](hs)) : null);
    for (const e of hs.events.splice(0)) {
      assert.ok(Z.event(JSON.parse(JSON.stringify(e))), JSON.stringify(e));
      if (e.k === 'shot' && e.by === 1) {
        hits.shots++;
        hits.hit += e.hit;
      }
    }
    guest.tick();
    guest.predict(cmd(n, guest.ready ? bots[1](gs) : {}));
    if (n % 2 === 0) {
      down.push([n + delay, JSON.parse(JSON.stringify(host.snapshot()))]);
      up.push([n + delay, guest.packet()]);
    }
    check?.(hs, gs, n);
  }
  return { state: hs, ...hits };
}

test('a guest with latency predicts its own body and its shots land', () => {
  const kills = [0, 0];
  const own = [];
  let shots = 0;
  let hit = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { state } = linked(seed, 5, {
      check(hs, gs, n) {
        if (n === 1200) own.push(Math.hypot(hs.bodies[1].x - gs.bodies[1].x, hs.bodies[1].z - gs.bodies[1].z));
      },
    });
    kills.forEach((_, i) => { kills[i] += state.bodies[i].kills; });
    // Alone, nobody takes its targets first: what misses then is down to the latency handling.
    const alone = linked(seed, 5, { idleHost: true });
    shots += alone.shots;
    hit += alone.hit;
  }
  assert.ok(Math.max(...own) < 1.5, `${Math.max(...own)}`);
  assert.ok(hit > shots * 0.9, `${hit} of ${shots}`);
  // The host sees zombies a little sooner, so it wins some of the races to a kill.
  assert.ok(kills[1] > kills[0] * 0.7, `${kills}`);
});

test('replaying the same commands from a snapshot gives the same body', () => {
  const a = quiet(match());
  Object.assign(a.bodies[0], { rifle: 1, gun: 1, ammo: 5, res: 40 });
  const b = structuredClone({ bodies: a.bodies });
  const rnd = seeded(3);
  for (let n = 1; n < 600; n++) {
    const c = cmd(n, { x: rnd() * 2 - 1, y: rnd() * 2 - 1, yaw: rnd() * 6 - 3, b: Math.floor(rnd() * 4) });
    Z.control(a, 0, c);
    Z.control(b, 0, c);
  }
  assert.deepEqual(a.bodies[0], b.bodies[0]);
  assert.ok(Math.abs(a.bodies[0].x) <= Z.HALF && Math.abs(a.bodies[0].z) <= Z.HALF);
});

test('bad data from the other phone is refused', () => {
  const state = match();
  const good = Z.save(state);
  assert.ok(Z.load(state, good));
  for (const bad of [null, 3, {}, { ...good, w: 99 }, { ...good, r: -1 }, { ...good, l: 'x' }, { ...good, b: [1, 2] }, { ...good, b: [1, 2, 3, 1e9] }]) {
    assert.ok(!Z.load(state, bad), JSON.stringify(bad));
  }
  for (const bad of [{}, { k: 'nope' }, { k: 'die', by: 0, w: 4, x: 0, z: 0 }, { k: 'shot', by: 2 }, { k: 'chew', g: 4, gone: 0 },
    { k: 'buy', by: 0, item: 4 }, { k: 'wave', n: '1' }, { k: 'hurt', to: 0, x: 1e9, z: 0 }]) assert.ok(!Z.event(bad), JSON.stringify(bad));
});

test('the worst snapshot and event packet fit in a message', () => {
  const state = match();
  state.tick = 123456;
  state.wave = Z.WAVES;
  state.boards = [100, 100, 100, 100];
  for (const [i, p] of state.bodies.entries()) {
    for (const f of Z.RULES.fields) p[f] = -12.345;
    if (i > 1) Object.assign(p, { pitch: 0, gun: 0, rifle: 0, ammo: 0, res: 0, reload: 0, shots: 0, held: 0, down: 0, rev: 0, safe: 0, pts: 0, kills: 0, want: 0, ready: 0 });
    else Object.assign(p, { shots: 99999, pts: 99999, kills: 999, held: 65535 });
  }
  const host = createHost(Z.RULES, state);
  state.tick = 123456;
  const size = JSON.stringify({ ...host.snapshot(), n: 99 }).length;
  assert.ok(size < MAX_MESSAGE, `${size}`);
  const e = Array.from({ length: 30 }, () => ({ k: 'shot', by: 1, x: -22.22, y: 1.99, z: -22.22, hit: 1 }));
  assert.ok(JSON.stringify({ t: 'd3-e', e, n: 99 }).length < MAX_MESSAGE);
});

test('a dead or reused zombie slot jumps instead of sliding on the guest', () => {
  const state = quiet(match());
  assert.ok(state.bodies.slice(2).every((z) => z.x >= Z.PARK));
  spawn(state, 0, Z.WALKER, 0, -4, 1);
  run(state, 30, { b: Z.FIRE });
  assert.equal(state.bodies[2].kind, 0);
  assert.ok(state.bodies[2].x >= Z.PARK);
});
