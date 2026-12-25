import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuest, createHost, packCmds, sanitize, unpackCmds } from '../js/duo3d-sync.js';
import { MAX_MESSAGE, parseMessage } from '../js/net.js';

const cmd = (o = {}) => ({ seq: 1, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });

/** The smallest possible game: two dots that walk. */
const RULES = {
  countdown: 10,
  fields: ['x', 'y', 'z', 'yaw'],
  create: () => ({ bodies: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: 0, yaw: 0 }], events: [], over: null }),
  control(state, i, c) { state.bodies[i].x += c.x * 0.1; state.bodies[i].z -= c.y * 0.1; },
  step() {},
  save: () => ({}),
  load: (state, g) => !!g && typeof g === 'object',
};

test('commands are validated and clamped', () => {
  for (const bad of [null, cmd({ seq: 1.5 }), cmd({ seq: -1 }), cmd({ x: NaN }), cmd({ y: '1' }), cmd({ yaw: Infinity }), cmd({ b: -1 }), cmd({ b: 1.5 }), cmd({ a: 1e9 })]) {
    assert.equal(sanitize(bad), null);
  }
  const c = sanitize(cmd({ x: 9, y: -9, pitch: 9, extra: 1 }));
  assert.deepEqual([c.x, c.y, c.pitch, c.extra], [1, -1, 1.4, undefined]);
  assert.equal(unpackCmds(packCmds([cmd(), cmd({ seq: 2 })])).length, 2);
  assert.deepEqual(unpackCmds({ c: Array(99).fill([]) }), []);
  assert.deepEqual(unpackCmds({ c: [1, null, [1, 2], 'x'] }), []);
  assert.deepEqual(unpackCmds(null), []);
});

test('nothing moves during the countdown, and a flood of commands buys no speed', () => {
  const state = RULES.create();
  const host = createHost(RULES, state);
  for (let i = 1; i <= 10; i++) {
    host.receive(packCmds([cmd({ seq: i, x: 1 })]));
    host.step(sanitize(cmd({ seq: i, x: 1 })));
  }
  assert.deepEqual(state.bodies.map((p) => p.x), [0, 0]);
  assert.equal(state.tick, 0);
  for (let i = 0; i < 100; i++) host.receive(packCmds([cmd({ seq: 11 + i, x: 1 })]));
  host.step();
  assert.ok(state.bodies[1].x <= 0.2 + 1e-9);
  for (let i = 0; i < 9; i++) host.step();
  assert.ok(state.bodies[1].x <= 2 + 1e-9, `${state.bodies[1].x}`);
  assert.equal(host.snapshot().a <= 110, true);
});

test('late, repeated and malformed snapshots are ignored', () => {
  const host = createHost(RULES, RULES.create());
  const guest = createGuest(RULES, RULES.create());
  host.step();
  const good = host.snapshot();
  for (const bad of [null, {}, { ...good, k: 1.5 }, { ...good, k: -999 }, { ...good, a: 'x' }, { ...good, b: [good.b[0]] },
    { ...good, b: [good.b[0], [1, 2, 3]] }, { ...good, b: [good.b[0], [1, 2, '<b>', 4]] }, { ...good, b: [good.b[0], [1, 2, 3, 1e9]] }, { ...good, g: null }]) {
    assert.equal(guest.receive(bad), false, JSON.stringify(bad));
  }
  assert.ok(!guest.ready);
  assert.equal(guest.receive(good), true);
  assert.equal(guest.receive(good), false, 'repeated');
  assert.ok(guest.ready);
  assert.ok(parseMessage(JSON.stringify({ ...good, n: 3 })), `under ${MAX_MESSAGE} bytes`);
});
