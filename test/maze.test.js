import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/maze/sim.js';
import { createBot } from '../js/maze/bot.js';
import { createGuest, createHost, sanitize } from '../js/duo3d-sync.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });
const match = (seed, round = 1) => {
  const state = M.RULES.create(seeded(seed), round);
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  return state;
};
/** A match in play, past the card and with the beast awake. */
function playing(seed = 1, round = 1) {
  const state = match(seed, round);
  M.step(state);
  while (state.phase !== M.PLAY) M.step(state);
  const e = M.explorer(state);
  state.bodies[1 - e].stun = 0;
  state.events.length = 0;
  return { state, me: state.bodies[e], beast: state.bodies[1 - e], e };
}
const at = (k, c, o) => Object.assign(k, M.centre(c), o);
/** Two cells with no line of sight between them. */
function hidden(state) {
  for (let a = 0; a < 81; a++) {
    for (let b = 80; b >= 0; b--) {
      if (M.steps(state.maze, a, b) > 8 && !M.sees(state.maze, M.centre(a), M.centre(b), M.SIGHT[1])) return [a, b];
    }
  }
  throw new Error('no hidden pair');
}
/** Two neighbouring cells with an open passage. */
function neighbours(state) {
  for (let c = 0; c < 81; c++) {
    for (let d = 0; d < 4; d++) {
      const [n, e] = M.sides(c)[d];
      if (n >= 0 && !state.maze.walls[e]) return [c, n, d, e];
    }
  }
  throw new Error('no passage');
}

test('the maze has loops, few dead ends, everything reachable and one relic a quarter', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const state = M.create(seeded(seed));
    const { walls, relics, dist } = state.maze;
    let open = 0;
    let dead = 0;
    for (let c = 0; c < 81; c++) {
      const n = M.sides(c).filter(([to, e]) => to >= 0 && !walls[e]).length;
      M.sides(c).forEach(([to, e]) => assert.ok(to >= 0 || walls[e], 'the outer wall is whole'));
      open += n;
      if (n < 2) dead++;
    }
    assert.ok(open / 2 >= 80 + 8, `loops: ${open / 2 - 80}`);
    assert.equal(dead, 0);
    assert.ok(dist.every((d) => d < 40));
    assert.equal(new Set(relics).size, 4);
    for (const c of relics) assert.ok(![M.START, M.EXIT, M.DEN].includes(c), `${c}`);
  }
  // Both phones build the same one.
  assert.deepEqual(M.create(seeded(5)).maze.walls, M.create(seeded(5)).maze.walls);
});

test('nobody walks through a hedge or out of the maze', () => {
  const rnd = seeded(3);
  const { state } = playing(3);
  const walls = [];
  for (let e = 0; e < M.EDGES; e++) if (state.maze.walls[e]) walls.push(M.edgeAt(e));
  let c = [{}, {}];
  for (let seq = 1; seq < 40000; seq++) {
    if (seq % 40 === 0) c = [0, 1].map(() => ({ x: rnd() * 2 - 1, y: rnd() < 0.8 ? 1 : -1, yaw: rnd() * 6 - 3, b: rnd() < 0.5 ? M.RUN : 0 }));
    for (const i of [0, 1]) {
      M.control(state, i, cmd(seq, c[i]));
      const k = state.bodies[i];
      assert.ok(Math.abs(k.x) < M.HALF && Math.abs(k.z) < M.HALF);
      for (const w of walls) {
        const along = w.across ? k.x - w.x : k.z - w.z;
        const off = w.across ? k.z - w.z : k.x - w.x;
        assert.ok(Math.abs(along) > 1.5 || Math.abs(off) > 0.6, `inside a wall at ${k.x},${k.z}`);
      }
    }
  }
});

test('the beast is faster in a straight line and swings wide', () => {
  const { state, me, beast, e } = playing(1);
  state.maze = { ...state.maze, near: Array(81).fill([]) };
  Object.assign(me, { x: 0, z: 12, yaw: 0 });
  Object.assign(beast, { x: 0, z: 12, yaw: 0, v: 0, turn: 0 });
  for (let n = 1; n <= 240; n++) {
    M.control(state, e, cmd(n, { y: 1 }));
    M.control(state, 1 - e, cmd(n, { y: 1 }));
  }
  assert.ok(beast.z < me.z - 1, `${beast.z} ${me.z}`);
  M.control(state, 1 - e, cmd(241, { y: 1, yaw: 3 }));
  assert.ok(Math.abs(beast.yaw) < 0.1, 'cannot turn on the spot');
  for (let n = 242; n < 270; n++) M.control(state, 1 - e, cmd(n, { y: 1, yaw: 3 }));
  assert.ok(beast.v < M.BEAST - 0.4, `${beast.v}`);
});

test('sprinting runs out and comes back', () => {
  const { state, me, e } = playing(2);
  let n = 0;
  const run = (ticks, b) => { for (let i = 0; i < ticks; i++) M.control(state, e, cmd(++n, { y: i % 80 < 40 ? 1 : -1, b })); };
  run(M.STAMINA + 5, M.RUN);
  assert.equal(me.tired, 1);
  assert.equal(me.run, 0);
  run(400, 0);
  assert.equal(me.tired, 0);
  assert.equal(me.stam, M.STAMINA);
});

test('relics take a moment, then the gate opens', () => {
  const { state, me, beast } = playing(4);
  at(beast, M.DEN);
  state.maze.relics.forEach((c, i) => {
    at(me, c);
    for (let n = 0; n < M.GATHER - 1; n++) M.step(state);
    assert.equal(M.count(state.got), i);
    assert.equal(state.ping.kind, M.PING_RELIC, 'heard as the light starts to move');
    beast.stun = 9999;
    M.step(state);
    assert.equal(M.count(state.got), i + 1);
  });
  assert.equal(state.got, 15);
  at(me, M.EXIT);
  const used = state.used;
  M.step(state);
  assert.equal(state.phase, M.REVEAL);
  assert.deepEqual(state.scores[M.explorer(state)], { got: 4, out: 1, ticks: used + 1 });
});

test('the gate stays shut without all four', () => {
  const { state, me, beast } = playing(4);
  at(beast, M.DEN);
  state.got = 7;
  at(me, M.EXIT);
  M.step(state);
  assert.equal(state.phase, M.PLAY);
});

test('touching catches, unless the beast is dazed or a hedge is between', () => {
  const { state, me, beast } = playing(5);
  const [a, b] = neighbours(state);
  const p = M.centre(a);
  Object.assign(me, p);
  Object.assign(beast, { x: p.x + 0.5, z: p.z, stun: 10 });
  M.step(state);
  assert.equal(state.phase, M.PLAY);
  beast.stun = 0;
  M.step(state);
  assert.equal(state.phase, M.REVEAL);
  assert.ok(b >= 0);

  const two = playing(5);
  // Either side of a wall.
  let wall = null;
  for (let c = 0; c < 81 && !wall; c++) M.sides(c).forEach(([n, e]) => { if (n === c + 1 && two.state.maze.walls[e]) wall = M.edgeAt(e); });
  Object.assign(two.me, { x: wall.x - 0.5, z: wall.z });
  Object.assign(two.beast, { x: wall.x + 0.5, z: wall.z });
  M.step(two.state);
  assert.equal(two.state.phase, M.PLAY);
});

test('a flare dazes only a beast in sight and in range, twice a half', () => {
  const { state, me, beast, e } = playing(6);
  const [a, b] = neighbours(state);
  const [h1, h2] = hidden(state);
  state.got = 15; // no relic noises here
  const flare = (seq) => {
    M.control(state, e, cmd(seq, { b: 0 }));
    M.control(state, e, cmd(seq + 1, { b: M.FLARE }));
    M.step(state);
  };
  at(me, h1);
  at(beast, h2);
  flare(1);
  assert.equal(beast.stun, 0);
  assert.equal(state.ping.kind, M.PING_FLARE);
  at(me, a);
  at(beast, b);
  flare(3);
  assert.equal(beast.stun, M.STUN);
  assert.equal(me.flares, 0);
  beast.stun = 0;
  at(me, a);
  at(beast, b);
  me.x += 0.01;
  M.control(state, e, cmd(5, { b: 0 }));
  M.control(state, e, cmd(6, { b: M.FLARE }));
  assert.equal(me.fire, 0, 'none left');
});

test('roots block the explorer for a few seconds, and it learns of them only nearby', () => {
  const { state, me, beast, e } = playing(7);
  const [a, , d, edge] = neighbours(state);
  const [h1] = hidden(state);
  // An explorer far away and out of sight of the passage.
  let far = h1;
  const mid = M.edgeAt(edge);
  for (let c = 0; c < 81; c++) {
    const p = M.centre(c);
    if (Math.hypot(p.x - mid.x, p.z - mid.z) > 13) far = c;
  }
  at(beast, a, { yaw: M.HEADING[d], turn: 0 });
  at(me, far);
  M.control(state, 1 - e, cmd(1, { b: M.ROOTS }));
  M.step(state);
  assert.equal(state.root, edge + 1);
  assert.equal(me.wall, 0);
  assert.equal(M.save(state, e).w, undefined);
  at(me, a);
  M.step(state);
  assert.equal(me.wall, edge + 1);
  // Walking at it goes nowhere.
  at(beast, far);
  me.yaw = M.HEADING[d];
  for (let n = 0; n < 120; n++) M.control(state, e, cmd(10 + n, { y: 1, yaw: me.yaw }));
  assert.equal(M.cellAt(me.x, me.z), a);
  for (let n = 0; n < M.ROOTS_TICKS; n++) M.step(state);
  assert.equal(me.wall, 0);
  assert.equal(state.root, 0);
});

test('two halves with the roles swapped, the same maze, and a judge', () => {
  const state = match(9, 2);
  M.step(state);
  assert.equal(state.first, 1);
  const walls = [...state.maze.walls];
  while (state.phase !== M.PLAY) M.step(state);
  state.bodies[0].stun = 1e6;
  while (state.phase === M.PLAY) M.step(state);
  while (state.phase === M.REVEAL) M.step(state);
  assert.equal(state.half, 1);
  assert.equal(M.explorer(state), 0);
  assert.equal(state.got, 0);
  assert.deepEqual([...state.maze.walls], walls);
  while (!state.over) M.step(state);
  assert.equal(state.over.winner, -1);
  assert.ok(state.over.detail.length <= 120, state.over.detail);
  const s = (got, out, ticks) => ({ got, out, ticks });
  assert.equal(M.judge([s(4, 1, 3000), s(4, 0, 100)]), 0);
  assert.equal(M.judge([s(2, 0, 100), s(3, 0, 5000)]), 1);
  assert.equal(M.judge([s(4, 1, 3000), s(4, 1, 2000)]), 1);
  assert.equal(M.judge([s(4, 1, 3000), s(4, 1, 3030)]), -1);
  assert.equal(M.judge([s(0, 0, 0), s(0, 0, 0)]), -1);
});

test('no message tells a phone where the unseen other one is, whichever role it has', () => {
  let checked = [0, 0, 0]; // by the guest's role
  let shown = 0;
  let longest = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const state = match(seed * 11, seed % 2 + 1);
    const host = createHost(M.RULES, state);
    const bots = [createBot(0, seeded(seed)), createBot(1, seeded(seed + 99))];
    for (let seq = 1; !state.over; seq++) {
      host.step(cmd(seq, bots[0](state)), cmd(seq, bots[1](state)));
      for (const e of state.events) {
        assert.ok(M.event(JSON.parse(JSON.stringify(e))));
        assert.deepEqual(Object.keys(e).filter((k) => !['k', 'for', 'n', 'hit', 'how'].includes(k)), [], 'events carry no places');
      }
      state.events.length = 0;
      if (seq % 3) continue;
      const msg = host.snapshot();
      const text = JSON.stringify(msg);
      longest = Math.max(longest, text.length);
      const [them, mine] = state.bodies;
      const field = (b, f) => b[M.RULES.fields.indexOf(f)];
      const role = mine.role;
      if (state.phase !== M.PLAY) continue;
      const seen = M.sees(state.maze, mine, them, M.SIGHT[role === M.EXPLORER ? 0 : 1]);
      assert.equal(!!them.vis, seen, 'sight is up to date');
      if (seen) {
        shown++;
        assert.ok(Math.abs(field(msg.b[0], 'x') - them.x) < 0.01);
        for (const f of ['stam', 'flares', 'cool', 'turn', 'held', 'wall', 'v']) assert.equal(field(msg.b[0], f), 0, f);
        continue;
      }
      checked[role]++;
      assert.equal(field(msg.b[0], 'x'), -100);
      assert.equal(field(msg.b[0], 'z'), -100);
      assert.equal(field(msg.b[0], 'yaw'), 0);
      if (role === M.EXPLORER) {
        assert.deepEqual(Object.keys(msg.g).sort(), ['b', 'c', 'f', 'g', 'h', 'm', 'p', 't'], 'the explorer gets only a level');
      } else {
        assert.deepEqual(Object.keys(msg.g).sort(), ['c', 'f', 'g', 'h', 'n', 'p', 'q', 't', 'w']);
        for (const [x, z, , age] of msg.g.q) {
          assert.ok(age >= M.PRINT_DELAY, 'a footprint is old news');
          assert.ok(state.prints.some((p) => Math.hypot(p.x - x, p.z - z) < 0.08 && M.sees(state.maze, mine, p, M.SIGHT[1])), 'and in sight');
        }
        // The last noise is a square, a relic or where a flare went off, never a live position.
        const n = msg.g.n;
        if (n && n[3] !== M.PING_FLARE) {
          const p = M.centre(M.cellAt(n[1], n[2]));
          assert.deepEqual([n[1], n[2]], [p.x, p.z]);
        }
      }
    }
  }
  assert.ok(checked[M.EXPLORER] > 1000 && checked[M.MONSTER] > 1000 && shown > 500, `${checked} ${shown}`);
  assert.ok(longest < MAX_MESSAGE, `${longest}`);
});

test('footprints come late, fade and need a line of sight', () => {
  const { state, me, beast } = playing(8);
  const [a, b] = neighbours(state);
  const [, h] = hidden(state);
  at(beast, b);
  at(me, a);
  state.prints = [{ ...M.centre(a), yaw: 0, born: state.used }];
  assert.equal(M.footprints(state).length, 0);
  state.used += M.PRINT_DELAY;
  assert.equal(M.footprints(state).length, 1);
  at(beast, h);
  assert.equal(M.footprints(state).length, M.sees(state.maze, beast, M.centre(a), M.SIGHT[1]) ? 1 : 0);
  at(beast, b);
  state.used += M.PRINT_LIFE;
  assert.equal(M.footprints(state).length, 0);
});

test('the biggest state fits in a message', () => {
  const { state } = playing(1, 2);
  const e = M.explorer(state);
  for (const i of [0, 1]) state.bodies[i].vis = 1;
  Object.assign(state, {
    scores: [{ got: 4, out: 1, ticks: 6000 }, { got: 4, out: 1, ticks: 6000 }], root: 180,
    ping: { n: 1000, x: -13.33, z: -13.33, kind: 3, age: 6000 },
    prints: Array.from({ length: M.PRINTS }, () => ({ ...state.bodies[1 - e], yaw: -3.14159, born: -100 })),
  });
  for (const b of state.bodies) for (const f of M.RULES.fields) b[f] = -12345.678;
  assert.ok(JSON.stringify(createHost(M.RULES, state).snapshot()).length < MAX_MESSAGE);
});

test('junk from the other phone is ignored', () => {
  const state = M.create(seeded(1));
  const { state: from, e } = playing(1);
  from.prints = [{ x: 1, z: 1, yaw: 0, born: 0 }];
  for (const i of [0, 1]) {
    const good = JSON.parse(JSON.stringify(M.save(from, i)));
    assert.equal(M.load(state, good), true);
    for (const bad of [null, {}, { ...good, h: 2 }, { ...good, g: 16 }, { ...good, t: -1 }, { ...good, c: [0] }, { ...good, c: [0, [9, 0, 0]] },
      { ...good, b: 9 }, { ...good, m: '<b>' }, { ...good, q: [[1, 2]] }, { ...good, q: [[99, 0, 0, 100]] }, { ...good, q: 'x' }, { ...good, w: 999 }, { ...good, n: [1, 0, 0, 7, 0] }]) {
      assert.equal(M.load(state, bad), false, JSON.stringify(bad));
    }
  }
  assert.ok(e === 0);
  for (const bad of [{}, { k: 'relic', n: '<img>' }, { k: 'end', how: 'x' }, { k: 'flare', hit: 7 }]) assert.ok(!M.event(bad));
  const host = createHost(M.RULES, match(3));
  host.receive({ t: 'd3-i', c: [[1, 99, 0, 0, 0, 7, 0], [2, 'a', 0, 0, 0, 0, 0]] });
  host.step();
});

function botMatch(seed) {
  const state = match(seed * 101 + 1, (seed % 2) + 1);
  const host = createHost(M.RULES, state);
  const bots = [createBot(0, seeded(seed * 13)), createBot(1, seeded(seed * 17))];
  const halves = [];
  let seq = 0;
  while (!state.over && seq < 60 * 300) {
    seq++;
    host.step(cmd(seq, bots[0](state)), cmd(seq, bots[1](state)));
    for (const e of state.events) if (e.k === 'end') halves.push({ how: e.how, got: M.count(state.got) });
    state.events.length = 0;
  }
  return { state, halves, seconds: seq / 60 };
}

test('hundreds of bot matches end, and both roles get their share', () => {
  const how = { caught: 0, out: 0, time: 0 };
  const wins = [0, 0, 0];
  let relics = 0;
  const lengths = [];
  for (let seed = 1; seed <= 200; seed++) {
    const { state, halves, seconds } = botMatch(seed);
    assert.ok(state.over, `match ${seed} never ended`);
    assert.equal(halves.length, 2);
    for (const h of halves) { how[h.how]++; relics += h.got; }
    wins[state.over.winner < 0 ? 2 : state.over.winner]++;
    lengths.push(seconds);
  }
  assert.ok(how.out > 140 && how.caught > 140, JSON.stringify(how)); // 35% to 65%
  assert.ok(relics / 400 > 2.5, `${relics / 400}`);
  assert.ok(wins[0] > 55 && wins[1] > 55, `${wins}`);
  assert.ok(Math.min(...lengths) > 25 && Math.max(...lengths) < 220, `${Math.min(...lengths)} ${Math.max(...lengths)}`);
  console.log('# halves', how, 'relics a half', relics / 400, 'wins', wins, 'seconds', Math.min(...lengths), Math.max(...lengths));
});

test('the guest stays in step with the host under latency, jitter and 10% loss, in both roles', () => {
  for (const round of [1, 2]) {
    const rnd = seeded(11);
    const hs = match(12, round);
    const host = createHost(M.RULES, hs);
    const gs = M.RULES.create(seeded(12), round);
    const guest = createGuest(M.RULES, gs);
    const bots = [createBot(0, seeded(1)), createBot(1, seeded(2))];
    const wire = [];
    const corrections = [];
    let popped = 0;
    const send = (to, msg, now) => {
      if (rnd() < 0.1) return;
      wire.push({ to, at: now + 4 + Math.floor(rnd() * 4), msg: JSON.parse(JSON.stringify(msg)) });
    };
    for (let now = 1; now <= 60 * 40 && !hs.over; now++) {
      for (let i = 0; i < wire.length; i++) {
        if (wire[i].at > now) continue;
        const { to, msg } = wire.splice(i--, 1)[0];
        if (to === 'host') host.receive(msg);
        else if (guest.receive(msg)) corrections.push(Math.hypot(guest.offset.x, guest.offset.z));
      }
      const was = gs.bodies[0].vis;
      guest.tick();
      // A body that shows up is where it is, never on the way there from nowhere.
      if (!was && gs.bodies[0].vis) { popped++; assert.ok(Math.abs(gs.bodies[0].x) < M.HALF && Math.abs(gs.bodies[0].z) < M.HALF); }
      if (!gs.bodies[0].vis && guest.ready) assert.equal(gs.bodies[0].x, -100);
      if (guest.ready) guest.predict(cmd(now, bots[1](gs)));
      if (now % 2 === 0) send('host', guest.packet(), now);
      host.step(cmd(now, bots[0](hs)));
      hs.events.length = 0;
      if (now % 2 === 0) send('guest', host.snapshot(), now);
    }
    corrections.sort((x, y) => x - y);
    assert.ok(popped > 0);
    assert.ok(corrections[Math.floor(corrections.length * 0.9)] < 0.3, `90th percentile ${corrections[Math.floor(corrections.length * 0.9)]}`);
  }
});
