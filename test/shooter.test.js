import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HX, HZ, ITEMS, SOLIDS, SPAWNS } from '../js/shooter/map.js';
import * as S from '../js/shooter/sim.js';
import { createBot, navGraph } from '../js/shooter/bot.js';
import { createGuest, createHost, unpackCmds, validEvents, validSnapshot } from '../js/shooter/sync.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (o = {}) => ({ seq: 1, f: 0, s: 0, yaw: 0, pitch: 0, j: false, fire: false, r: false, w: 0, rt: 1e9, ...o });
const place = (match, i, x, y, z) => Object.assign(match.players[i], { x, y, z, vy: 0, ground: true, protect: 0 });
const walk = (p, ticks, o) => { for (let i = 0; i < ticks; i++) S.movePlayer(p, cmd(o)); };

test('the map is point symmetric and nothing starts inside a wall', () => {
  const key = (s) => [s.x0, s.x1, s.z0, s.z1, s.y0, s.y1].map((v) => +v.toFixed(3) + 0).join();
  const all = new Set(SOLIDS.map(key));
  for (const s of SOLIDS) assert.ok(all.has(key({ ...s, x0: -s.x1, x1: -s.x0, z0: -s.z1, z1: -s.z0 })), key(s));
  for (const [x, y, z] of [...SPAWNS, ...ITEMS.map((i) => i.pos)]) assert.ok(!S.blocked(x, y, z), `${x},${y},${z}`);
});

test('walls stop, ramps climb, crates can be jumped on, nobody leaves the arena', () => {
  const p = { ...S.createPlayer(), x: -8, z: 0 };
  walk(p, 120, { yaw: Math.PI / 2, f: 1 }); // yaw +90 looks to -x, into the wall at x -9.4
  assert.ok(Math.abs(p.x - (-9.4 + S.R)) < 0.1, `${p.x}`);
  Object.assign(p, { x: -13, y: 0, z: -8.25 });
  walk(p, 90, { yaw: -Math.PI / 2, f: 1 }); // up the north ramp
  assert.equal(p.y, 3);
  walk(p, 60, { yaw: 0, f: 1 });
  assert.ok(p.y === 3 && p.z < -9.5, 'onto the catwalk');
  Object.assign(p, { x: -5, y: 0, z: -1.2, vy: 0, ground: true });
  walk(p, 30, { yaw: 0, f: 1 });
  assert.ok(p.y === 0 && p.z > -2.4, 'the crate blocks a walker');
  S.movePlayer(p, cmd({ f: 1, j: true }));
  walk(p, 14, { f: 1 });
  walk(p, 30);
  assert.equal(p.y, 1.1);

  const rnd = seeded();
  const q = { ...S.createPlayer(), x: -16, z: -11 };
  let yaw = 0;
  for (let i = 0; i < 60000; i++) {
    if (i % 40 === 0) yaw = rnd() * 7;
    S.movePlayer(q, cmd({ yaw, f: 1, s: rnd() - 0.5, j: rnd() < 0.02 }));
    assert.ok(Math.abs(q.x) < HX && Math.abs(q.z) < HZ && q.y >= 0 && q.y < 6, `${q.x},${q.y},${q.z}`);
    assert.ok(!S.blocked(q.x, q.y, q.z) || !q.ground, `stuck at ${q.x},${q.y},${q.z}`);
  }
});

test('shots hit what is in sight, not what is behind a wall, and armour soaks damage', () => {
  const m = S.createMatch(seeded());
  place(m, 0, -16, 0, 9);
  place(m, 1, -16, 0, 3);
  S.applyCmd(m, 0, cmd({ fire: true }));
  assert.equal(m.players[1].hp, 80);
  assert.deepEqual(m.events.map((e) => e.k), ['shot', 'hit']);

  place(m, 0, -12, 0, 0);
  place(m, 1, -7, 0, 0); // the corridor wall at x -10 is between them
  Object.assign(m.players[0], { cool: 0 });
  S.applyCmd(m, 0, cmd({ seq: 2, fire: true, yaw: -Math.PI / 2 }));
  assert.equal(m.players[1].hp, 80);
  assert.ok(!S.canSee(m.players[0], m.players[1]));

  place(m, 0, -16, 0, 9);
  place(m, 1, -16, 0, 3);
  Object.assign(m.players[1], { armor: 50, hp: 100 });
  m.players[0].cool = 0;
  S.applyCmd(m, 0, cmd({ seq: 3, fire: true }));
  assert.deepEqual([m.players[1].armor, m.players[1].hp], [38, 92]);
});

test('lag compensation rewinds only so far', () => {
  const shootAt = (ago) => {
    const m = S.createMatch(seeded());
    place(m, 0, -16, 0, 9);
    place(m, 1, -16, 0, 3);
    for (let i = 0; i < 40; i++) {
      if (i === 40 - ago + 1) m.players[1].x = -13; // steps out of the line of fire
      S.stepMatch(m);
    }
    S.applyCmd(m, 0, cmd({ fire: true, rt: m.tick - ago }));
    return m.players[1].hp;
  };
  assert.equal(shootAt(10), 80);
  assert.equal(shootAt(30), 100, 'too old');
});

test('commands are clamped and fire rate, ammo and speed are enforced', () => {
  assert.equal(S.sanitize(null), null);
  assert.equal(S.sanitize({ ...cmd(), f: NaN }), null);
  assert.equal(S.sanitize({ ...cmd(), seq: 1.5 }), null);
  assert.equal(S.sanitize({ ...cmd(), yaw: '1' }), null);
  const c = S.sanitize({ ...cmd(), f: 99, s: -99, pitch: 9, w: 7, rt: -5 });
  assert.deepEqual([c.f, c.s, c.pitch, c.w, c.rt], [1, -1, 1.4, 0, 1e9]);

  const p = S.createPlayer();
  let fired = 0;
  for (let i = 0; i < 60; i++) fired += S.stepWeapon(p, cmd({ fire: true, w: 2 })); // does not own the rifle
  assert.equal(p.weapon, 0);
  assert.equal(fired, 4);
  for (let i = 0; i < 600; i++) fired += S.stepWeapon(p, cmd({ fire: true }));
  assert.ok(p.mag[0] >= 0 && fired < 36, `${fired}`);

  // A guest flooding 100 commands at once moves no faster than time allows.
  const m = S.createMatch(seeded());
  place(m, 1, -16, 0, 9);
  const host = createHost(m);
  host.receive({ n: 1, c: Array.from({ length: 12 }, (_, i) => [i + 1, 1, 0, 0, 0, 0, 0, 0]) });
  host.tick();
  assert.ok(9 - m.players[1].z < S.SPEED * S.DT * 1.5);
  for (let i = 0; i < 100; i++) host.receive({ n: 1, c: [[13 + i, 1, 0, 0, 0, 0, 0, 0]] });
  host.tick();
  assert.ok(9 - m.players[1].z < S.SPEED * S.DT * 4);
  assert.deepEqual(unpackCmds({ c: Array(99).fill([]) }), []);
  assert.deepEqual(unpackCmds({ c: [1, null, [1, 2]] }), []);
});

test('the guest stays in step with the host under loss, reordering and 150 ms latency', () => {
  const rnd = seeded(11);
  const m = S.createMatch(seeded(3));
  const host = createHost(m);
  const guest = createGuest();
  const wire = [];
  const send = (to, msg, now) => { if (rnd() > 0.2) wire.push({ to, at: now + 9 + Math.floor(rnd() * 5), msg: JSON.parse(JSON.stringify(msg)) }); };
  let yaw = 0;
  let worst = 0;
  for (let now = 1; now <= 900; now++) {
    for (let i = wire.length - 1; i >= 0; i--) {
      if (wire[i].at > now) continue;
      const { to, msg } = wire.splice(i, 1)[0];
      if (to === 'host') host.receive(msg);
      else {
        assert.ok(validSnapshot(msg));
        guest.receive(msg);
        worst = Math.max(worst, Math.hypot(guest.offset.x, guest.offset.z));
      }
    }
    if (guest.ready) {
      if (now % 50 === 0) yaw = rnd() * 7;
      guest.tick();
      guest.predict(S.sanitize(cmd({ seq: now, f: now < 800 ? 1 : 0, yaw, j: now % 90 === 0, fire: now % 7 === 0 })));
      if (now % 2 === 0) send('host', guest.packet(), now);
    }
    host.tick();
    if (now % 2 === 0) send('guest', host.snapshot(), now);
  }
  const [a, b] = [guest.me, m.players[1]];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.3, `${a.x},${a.z} vs ${b.x},${b.z}`);
  assert.equal(a.mag[0], b.mag[0]);
  assert.ok(worst < 1, `biggest visible correction ${worst}`);
  assert.ok(Math.hypot(guest.other.x - m.players[0].x, guest.other.z - m.players[0].z) < 0.3);
});

test('junk from the other phone is ignored', () => {
  const guest = createGuest();
  const good = createHost(S.createMatch()).snapshot();
  for (const bad of [{}, { ...good, p: [good.p[0]] }, { ...good, me: ['<b>'] }, { ...good, tm: Infinity }]) guest.receive({ ...bad, k: 5 });
  guest.receive({ ...good, k: 5, n: 9 }); // another round
  assert.ok(!guest.ready);
  assert.deepEqual(validEvents({ e: [null, { k: 'pick', by: 0, item: '<img>' }, { k: 'shot', by: 0, w: 0, ends: [['a', 1, 2]] }, { k: 'x', by: 1 }] }), []);
  assert.equal(validEvents({ e: [{ k: 'kill', by: 0, to: 1 }] }).length, 1);
});

test('first to ten wins, time decides otherwise, a tie is a draw', () => {
  const end = (kills, time) => {
    const m = S.createMatch(seeded());
    m.players.forEach((p, i) => { p.kills = kills[i]; });
    m.time = time;
    place(m, 0, -16, 0, 9);
    place(m, 1, -16, 0, 3);
    m.players[1].hp = 1;
    if (time > 1) S.applyCmd(m, 0, cmd({ fire: true }));
    S.stepMatch(m);
    return m.over;
  };
  assert.deepEqual(end([9, 4], 100), { winner: 0, kills: [10, 4] });
  assert.equal(end([3, 4], 0.001).winner, 1);
  assert.equal(end([4, 4], 0.001).winner, -1);
});

test('respawn is delayed, far from the enemy and briefly protected', () => {
  const m = S.createMatch(seeded());
  place(m, 0, -16, 0, 9);
  place(m, 1, -16, 0, 3);
  m.players[1].hp = 1;
  S.applyCmd(m, 0, cmd({ fire: true }));
  assert.ok(m.players[1].dead);
  for (let i = 0; i < 160; i++) S.stepMatch(m);
  const [a, b] = m.players;
  assert.ok(!b.dead && b.hp === 100 && b.protect > 0 && b.kills === 0);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 15, `${a.x},${a.z} ${b.x},${b.z}`);
});

test('the bot can walk from every spawn to every pickup', () => {
  assert.ok(navGraph().every((n) => n.next.length));
  for (const [x, y, z] of SPAWNS) {
    for (const item of ITEMS) {
      const m = S.createMatch(seeded());
      place(m, 1, x, y, z);
      m.items = m.items.map(() => 99);
      const bot = createBot('normal', seeded(5));
      const [gx, gy, gz] = item.pos;
      const p = m.players[1];
      let i = 0;
      while (i < 1500 && (Math.hypot(p.x - gx, p.z - gz) > 0.8 || Math.abs(p.y - gy) > 0.8)) {
        S.applyCmd(m, 1, S.sanitize(bot.cmd(m, 1, { x: gx, y: gy, z: gz })));
        i++;
      }
      assert.ok(i < 1500, `${x},${z} -> ${item.kind} ${item.pos}`);
    }
  }
});

test('two bots finish a match, and the harder one wins', () => {
  const m = S.createMatch(seeded());
  const bots = [createBot('hard', seeded(1)), createBot('easy', seeded(2))];
  while (!m.over) {
    for (const i of [0, 1]) S.applyCmd(m, i, S.sanitize(bots[i].cmd(m, i)));
    S.stepMatch(m);
    m.events.length = 0;
  }
  assert.equal(m.over.winner, 0);
});
