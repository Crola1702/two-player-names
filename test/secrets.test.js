import test from 'node:test';
import assert from 'node:assert/strict';
import { N, FLEET, allSunk, cellsOf, commitment, honest, moveShip, randomFleet, randomHex, resolveShot, rotateShip, seaClient, validFleet } from '../js/games/seabattle.js';
import { challenge, diceClient, legalBid, lowestBid, roll } from '../js/games/liarsdice.js';

const fleet = [{ x: 0, y: 0, len: 4, v: false }, { x: 0, y: 2, len: 3, v: false }, { x: 0, y: 4, len: 3, v: false }, { x: 0, y: 6, len: 2, v: false }];

test('fleet placement is validated', () => {
  assert.ok(validFleet(fleet));
  for (let i = 0; i < 500; i++) assert.ok(validFleet(randomFleet()));
  const bad = (i, change) => fleet.map((s, j) => (j === i ? { ...s, ...change } : s));
  for (const ships of [bad(0, { x: 5 }), bad(1, { y: 0 }), bad(3, { y: 7, v: true }), bad(0, { len: 3 }), bad(0, { x: -1 }), bad(0, { x: 0.5 }),
    bad(0, { v: 1 }), fleet.slice(1), [null, null, null, null], 'fleet']) assert.equal(validFleet(ships), false);
});

test('ships move and rotate without leaving the sea or overlapping', () => {
  assert.equal(moveShip(fleet, 0, 0, 2), null);
  assert.deepEqual(moveShip(fleet, 0, 99, 7)[0], { x: 4, y: 7, len: 4, v: false });
  for (let i = 0; i < 300; i++) {
    const ships = randomFleet();
    const k = i % FLEET.length;
    const turned = rotateShip(ships, k, cellsOf(ships[k])[i % ships[k].len]);
    assert.ok(validFleet(turned));
    assert.notEqual(turned[k].v, ships[k].v);
  }
});

test('shots, sunk ships and the win', () => {
  const shots = new Set([0, 1, 2]);
  assert.deepEqual(resolveShot(fleet, shots, 2), { hit: true, sunk: null });
  assert.deepEqual(resolveShot(fleet, shots.add(3), 3), { hit: true, sunk: [0, 1, 2, 3] });
  assert.deepEqual(resolveShot(fleet, shots.add(63), 63), { hit: false, sunk: null });
  assert.equal(allSunk(fleet, shots), false);
  for (const c of fleet.flatMap(cellsOf)) shots.add(c);
  assert.ok(allSunk(fleet, shots));
});

test('a commitment verifies and a tampered reveal does not', async () => {
  const salt = randomHex();
  const secret = JSON.stringify(fleet);
  const h = await commitment(secret, salt);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(await commitment(secret, salt), h);
  assert.notEqual(await commitment(JSON.stringify(randomFleet()), salt), h);
  assert.notEqual(await commitment(secret, randomHex()), h);
  assert.ok(honest(fleet, new Map([[0, true], [63, false]]), []));
  assert.equal(honest(fleet, new Map([[0, false]]), []), false);
  assert.equal(honest(fleet, new Map([[48, true], [49, true]]), []), false, 'a sinking was hidden');
});

test('dice come from both phones and are fair dice', async () => {
  const [a, b] = [await roll('a', 'n', 5), await roll('a', 'm', 5)];
  assert.equal(a.length, 5);
  assert.ok([...a, ...b].every((d) => d >= 1 && d <= 6));
  assert.deepEqual(await roll('a', 'n', 5), a);
  assert.notDeepEqual(a, b);
});

test('bids only go up and stop at every die on the table', () => {
  const bid = { q: 3, f: 4 };
  assert.ok(legalBid(3, 5, 10, bid) && legalBid(4, 2, 10, bid));
  for (const [q, f] of [[3, 4], [3, 3], [2, 6], [11, 2], [4, 1], [4, 7], [0, 2], [3.5, 5], ['4', 5]]) assert.equal(legalBid(q, f, 10, bid), false);
  let at = null;
  let steps = 0;
  for (let next = lowestBid(10); next; next = lowestBid(10, at)) {
    assert.ok(legalBid(next.q, next.f, 10, at));
    at = next;
    steps++;
  }
  assert.deepEqual(at, { q: 10, f: 6 });
  assert.equal(steps, 50);
});

test('a call is resolved with and without wild ones', () => {
  const hands = [[4, 4, 2, 3, 6], [5, 5, 6, 2, 2]];
  assert.deepEqual(challenge(hands, { q: 2, f: 4, by: 0 }), { count: 2, loser: 1 });
  assert.deepEqual(challenge(hands, { q: 3, f: 4, by: 0 }), { count: 2, loser: 0 });
  const wild = [[4, 1, 2, 3, 6], [1, 5, 6, 2, 2]];
  assert.deepEqual(challenge(wild, { q: 3, f: 4, by: 1 }), { count: 3, loser: 0 });
  assert.deepEqual(challenge(wild, { q: 4, f: 4, by: 1 }), { count: 3, loser: 1 });
});

/** Two clients joined by ordered in-memory queues. */
function table(make, round, tamper = (m) => m) {
  const wires = [[], []];
  const ends = [];
  const log = [];
  const clients = [0, 1].map((mine) => make({
    mine, round,
    send: (m) => { const copy = JSON.parse(JSON.stringify(m)); log.push([mine, copy]); wires[1 - mine].push(tamper(copy, mine)); },
    end: (winner, detail) => ends.push({ mine, winner, detail }),
  }));
  const pump = async () => {
    do {
      for (const p of [0, 1]) wires[p].splice(0).forEach((m) => clients[p].message(m));
      await clients[0].idle();
      await clients[1].idle();
    } while (wires[0].length || wires[1].length);
  };
  return { clients, ends, log, pump };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

async function playSea(t) {
  await t.pump();
  const [a, b] = t.clients;
  a.ready();
  b.ready();
  for (let i = 0; i < 400 && !t.ends.length; i++) {
    await t.pump();
    const p = t.clients[a.state.turn];
    if (a.state.phase === 'reveal') { a.done(); b.done(); } else p.shoot(pick([...Array(N * N).keys()].filter((c) => !p.state.shots.has(c))));
    await t.pump();
  }
}

test('hundreds of Sea Battle rounds end with both phones agreeing', async () => {
  for (let i = 0; i < 300; i++) {
    const t = table(seaClient, i + 1);
    await playSea(t);
    const [a, b] = t.clients.map((c) => c.state);
    assert.equal(t.ends.length, 1);
    assert.equal(t.ends[0].mine, 0);
    assert.equal(t.ends[0].winner, a.winner);
    assert.equal(a.winner, b.winner);
    assert.equal(t.ends[0].detail, 'The whole fleet was sunk.');
    assert.deepEqual([...a.shots], [...b.incoming]);
    assert.deepEqual([...b.shots], [...a.incoming]);
    assert.deepEqual(a.rival, b.ships);
    assert.deepEqual(b.rival, a.ships);
  }
});

test('nothing secret is sent before the reveal', async () => {
  const t = table(seaClient, 1);
  await playSea(t);
  const reveal = t.log.findIndex(([, m]) => m.t === 'sea-reveal');
  for (const [, m] of t.log.slice(0, reveal)) assert.deepEqual(Object.keys(m).filter((k) => k === 'f' || k === 'salt'), []);
});

test('a lying phone loses when the fleets are revealed', async () => {
  for (const tamper of [
    (m, from) => (from === 1 && m.t === 'sea-reveal' ? { ...m, f: JSON.stringify(randomFleet()) } : m),
    (m, from) => (from === 1 && m.t === 'sea-commit' ? { ...m, h: 'f'.repeat(64) } : m),
  ]) {
    const t = table(seaClient, 1, tamper);
    await playSea(t);
    assert.equal(t.ends[0].mine, 0);
    assert.equal(t.ends[0].winner, 0);
    assert.match(t.ends[0].detail, /does not match/);
  }
});

test('Sea Battle ignores out of turn and malformed messages', async () => {
  const t = table(seaClient, 1);
  const [a, b] = t.clients;
  a.message({ t: 'sea-shot', c: 0 });
  a.message({ t: 'sea-commit', h: '<img>' });
  a.ready();
  b.ready();
  await t.pump();
  assert.equal(b.shoot(0), false, 'not the starter');
  const before = JSON.stringify([a.state, [...a.state.incoming]]);
  for (const m of [{ t: 'sea-shot', c: 3 }, { t: 'sea-answer', c: 3, hit: true, sunk: null }, { t: 'sea-reveal', f: '[]', salt: randomHex() },
    { t: 'sea-done' }, { t: 'sea-commit', h: '0'.repeat(64) }, { t: 'nonsense' }]) a.message(m);
  await a.idle();
  assert.equal(JSON.stringify([a.state, [...a.state.incoming]]), before);
  assert.ok(a.shoot(5));
  for (const m of [{ c: 6, hit: true, sunk: null }, { c: 5, hit: 'yes', sunk: null }, { c: 5, hit: true, sunk: [5, 6] }, { c: 5, hit: false, sunk: [5] }, { c: 5, hit: true }]) {
    a.message({ t: 'sea-answer', ...m });
  }
  await a.idle();
  assert.equal(a.state.pending, 5);
  for (const c of [-1, 64, 1.5, '2']) b.message({ t: 'sea-shot', c });
  await b.idle();
  assert.equal(b.state.incoming.size, 0);
  assert.equal(t.ends.length, 0);
});

async function playDice(t) {
  const [a, b] = t.clients;
  const results = [];
  for (let i = 0; i < 2000 && !t.ends.length; i++) {
    await t.pump();
    const x = a.state;
    if (x.phase === 'show') {
      assert.deepEqual(x.result, b.state.result);
      assert.deepEqual(x.counts, b.state.counts);
      results.push(x.result);
      a.next();
      b.next();
    } else if (x.phase === 'bid') {
      assert.equal(b.state.phase, 'bid');
      assert.equal(x.turn, b.state.turn);
      const p = t.clients[x.turn];
      const s = p.state;
      if (s.bid && (Math.random() < 0.25 || !lowestBid(p.total(), s.bid))) assert.ok(p.call());
      else {
        const all = [];
        for (let q = 1; q <= p.total(); q++) for (let f = 2; f <= 6; f++) if (legalBid(q, f, p.total(), s.bid)) all.push([q, f]);
        assert.ok(p.bid(...all[Math.floor(Math.random() ** 3 * all.length)]));
      }
    }
    await t.pump();
  }
  return results;
}

test('hundreds of Liar\'s Dice matches end with both phones agreeing', async () => {
  for (let i = 0; i < 300; i++) {
    const t = table(diceClient, i + 1);
    const results = await playDice(t);
    const [a, b] = t.clients.map((c) => c.state);
    assert.equal(t.ends.length, 1);
    assert.equal(t.ends[0].mine, 0);
    assert.deepEqual(a.counts, b.counts);
    assert.equal(a.counts[1 - t.ends[0].winner], 0);
    assert.ok(a.counts[t.ends[0].winner] > 0);
    assert.ok(results.length >= 5 && results.length <= 9);
  }
});

test('changed dice are caught', async () => {
  const t = table(diceClient, 1, (m, from) => (from === 1 && m.s ? { ...m, s: randomHex() } : m));
  await playDice(t);
  assert.deepEqual([t.ends[0].mine, t.ends[0].winner], [0, 0]);
  assert.match(t.ends[0].detail, /do not match/);
});

test('Liar\'s Dice ignores out of turn and malformed messages', async () => {
  const t = table(diceClient, 1);
  const [a, b] = t.clients;
  await t.pump();
  assert.equal(b.bid(1, 2), false, 'not the starter');
  assert.equal(a.call(), false, 'nothing to call');
  const before = JSON.stringify(a.state);
  for (const m of [{ t: 'dice-bid', g: 1, q: 1, f: 2 }, { t: 'dice-call', g: 1, s: randomHex(), salt: randomHex() }, { t: 'dice-reveal', g: 1 },
    { t: 'dice-done', g: 1 }, { t: 'dice-commit', g: 1, h: '0'.repeat(64) }, { t: 'dice-commit', g: 2, h: '0'.repeat(64) }]) a.message(m);
  await a.idle();
  assert.equal(JSON.stringify(a.state), before);
  assert.ok(a.bid(2, 3));
  await t.pump();
  for (const m of [{ q: 3, f: 3 }]) a.message({ t: 'dice-bid', g: 0, ...m });
  for (const m of [{ q: 2, f: 3 }, { q: 11, f: 2 }, { q: 3, f: 1 }, { q: '3', f: 4 }, {}]) b.message({ t: 'dice-bid', g: 1, ...m });
  await t.pump();
  assert.deepEqual(b.state.bid, { q: 2, f: 3, by: 0 });
  assert.equal(b.state.turn, 1);
  assert.equal(t.ends.length, 0);
});

test('help text stays short', async () => {
  for (const name of ['seabattle', 'liarsdice']) {
    const { default: game } = await import(`../js/games/${name}.js`);
    assert.ok(game.help.length >= 3 && game.help.length <= 6);
    for (const line of game.help) assert.ok(line.length >= 11 && line.length < 180, line);
  }
});
