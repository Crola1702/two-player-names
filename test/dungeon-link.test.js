import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../js/dungeon/ai.js';
import { apply, clean, createPeer, hashOf, isOver, packSnapshot, parseSnapshot, stateOf } from '../js/dungeon/link.js';
import { active, random } from '../js/dungeon/rules.js';
import { loadRun, newDuel, newRun, offers, SAVE_KEY, saveRun } from '../js/dungeon/run.js';
import { LINKED_SAVE_KEY } from '../js/dungeon/link.js';
import { MAX_MESSAGE, parseMessage } from '../js/net.js';

const CLASSES_D = [['bulwark', 'lampkeeper'], ['prowler', 'sparkwright']];
const CLASSES_P = [['bulwark', 'prowler', 'lampkeeper'], ['bulwark', 'sparkwright', 'lampkeeper']];
const dungeon = (code = 'K7QF2M') => ({ kind: 'dungeon', run: newRun(code, CLASSES_D) });
const duel = (code = 'K7QF2M') => ({ kind: 'duel', duel: newDuel(code, CLASSES_P) });
const same = (a, b) => assert.deepEqual(JSON.parse(packSnapshot(a)), JSON.parse(packSnapshot(b)));

/** Two peers joined by ordered queues that deliver when told to, through the real message parser. */
function pairUp(options = {}) {
  const wires = [[], []]; // to host, to guest
  const seen = [[], []];
  const made = (host) => createPeer({
    host,
    send: (m) => {
      const data = JSON.stringify(m);
      assert.ok(data.length <= MAX_MESSAGE, `${m.t} is ${data.length} bytes`);
      wires[host ? 1 : 0].push(data);
    },
    onChange: (what) => seen[host ? 0 : 1].push(what),
    ...options[host ? 'host' : 'guest'],
  });
  const host = made(true);
  const guest = made(false);
  const deliver = (to, n = Infinity) => {
    while (n-- > 0 && wires[to].length) (to ? guest : host).receive(parseMessage(wires[to].shift()));
  };
  const flush = () => { while (wires[0].length || wires[1].length) { deliver(0); deliver(1); } };
  return { host, guest, wires, seen, deliver, flush };
}

/**
 * Plays until the match ends or `stop` says so. Each phone only acts when it has seen everything
 * it is waiting for, and messages arrive late and in bursts.
 */
function play(net, dice, stop = () => false) {
  const { host, guest } = net;
  for (let i = 0; i < 20000; i++) {
    // Sometimes a little arrives, sometimes a lot, sometimes nothing.
    for (const to of [0, 1]) if (random(dice) < 0.4) net.deliver(to, 1 + Math.floor(random(dice) * 6));
    const s = host.session;
    if (stop(s)) return i;
    if (isOver(s)) {
      net.flush();
      return i;
    }
    for (const peer of [host, guest]) {
      if (!peer.session) continue;
      while (random(dice) < 0.6 && peer.next()); // playback drains at its own pace
      if (peer.session.kind === 'dungeon' && peer.session.run.phase === 'reward') {
        const { run } = peer.session;
        if (!run.picked[peer.me] && random(dice) < 0.3) peer.submit({ t: 'take', n: Math.floor(random(dice) * offers(run, peer.me).length) });
        continue;
      }
      const state = stateOf(peer.session);
      if (state.over) continue;
      const u = active(state);
      const human = peer.session.kind === 'duel' || u.side === 0;
      if (!human) {
        if (peer.host) assert.ok(peer.foe(decide(state)), 'the foe action is legal');
      } else if (u.owner === peer.me && !peer.pending) {
        if (peer.session.undo.length && random(dice) < 0.1) peer.submit({ t: 'undo' });
        else peer.submit(decide(state));
      }
    }
  }
  assert.fail('the match never ended');
  return 0;
}

for (const code of ['K7QF2M', 'BASS22', 'BAAM22']) {
  test(`two phones play dungeon ${code} to the same end over a slow link`, () => {
    const net = pairUp();
    net.host.setup('dungeon', code);
    net.flush();
    net.host.pick(CLASSES_D[0], true);
    net.guest.pick(CLASSES_D[1], true);
    net.flush();
    assert.ok(net.guest.session, 'both ready starts the match');
    play(net, { rng: 5 });
    assert.ok(isOver(net.host.session));
    same(net.host.session, net.guest.session);
  });
}

test('two phones play duels and agree on a rematch or a new one', () => {
  const net = pairUp();
  net.host.setup('duel', 'K7QF2M');
  net.flush();
  net.host.pick(CLASSES_P[0], true);
  net.guest.pick(CLASSES_P[1], true);
  net.flush();
  for (let i = 0; i < 4; i++) {
    play(net, { rng: 11 + i });
    same(net.host.session, net.guest.session);
    net.guest.want('same');
    net.flush();
    assert.ok(isOver(net.host.session), 'one vote does nothing');
    net.host.want('same');
    net.flush();
    assert.ok(!isOver(net.guest.session));
    same(net.host.session, net.guest.session);
  }
  play(net, { rng: 3 });
  net.host.want('new');
  net.guest.want('same');
  net.flush();
  assert.ok(net.host.session, 'different votes do nothing');
  net.guest.want('new');
  net.flush();
  assert.equal(net.host.session, null);
  assert.equal(net.guest.party.kind, 'duel');
  assert.deepEqual(net.guest.party.picks, CLASSES_P);
});

test('the party: live picks, both must be ready, a stale or odd choice is ignored', () => {
  const { host, guest, flush } = pairUp();
  host.setup(null);
  flush();
  assert.equal(guest.party.kind, null);
  host.setup('dungeon', 'K7QF2M');
  flush();
  guest.pick(['prowler', 'prowler'], false);
  flush();
  assert.deepEqual(host.party.picks[1], ['prowler', 'prowler']);
  host.pick(['bulwark', 'bulwark'], true);
  flush();
  assert.deepEqual(guest.party.picks[0], ['bulwark', 'bulwark']);
  assert.equal(guest.party.ready[0], true);
  const s = host.party.s;
  for (const m of [{ t: 'dd-party', s: s - 1, picks: ['prowler', 'prowler'], ready: true },
    { t: 'dd-party', s, picks: ['prowler'], ready: true }, { t: 'dd-party', s, picks: ['<img>', 'prowler'], ready: true },
    { t: 'dd-party', s, picks: ['constructor', 'prowler'], ready: true }, { t: 'dd-party', s, picks: ['prowler', 'prowler'], ready: 'yes' }]) host.receive(m);
  assert.equal(host.session, null);
  host.setup('duel', 'K7QF2M'); // a new setup clears the ready marks
  assert.deepEqual(host.party.ready, [false, false]);
});

/** A started match where the guest's hero is next, both sides caught up. */
function guestTurn(kind = 'duel') {
  const net = pairUp();
  net.host.start(kind === 'duel' ? duel() : dungeon());
  net.flush();
  for (let i = 0; i < 200; i++) {
    const u = active(stateOf(net.host.session));
    if (u.owner === 1) return net;
    if (u.owner === 0) net.host.submit({ t: 'end' });
    else net.host.foe(decide(stateOf(net.host.session)));
    net.flush();
  }
  return assert.fail('no guest turn');
}

test('forged, malformed, out of turn, duplicated and stale messages change nothing', () => {
  for (const kind of ['duel', 'dungeon']) {
    const net = guestTurn(kind);
    const { host, guest, flush } = net;
    const before = hashOf(host.session);
    const good = () => {
      guest.submit({ t: 'end' });
      return JSON.parse(net.wires[0].pop());
    };
    const real = good();
    guest.pending = false;
    for (const m of [{ ...real, m: 99 }, { ...real, n: real.n - 1 }, { ...real, n: real.n + 1 }, { ...real, a: null }, { ...real, a: { t: 'win' } },
      { ...real, a: { t: 'use', a: '__proto__', x: 0, y: 0 } }, { ...real, a: { t: 'move', x: 1.5, y: 2 } }, { ...real, a: { t: 'move', x: '1', y: '2' } },
      { ...real, a: { t: 'move', x: 99, y: 0 } }, { ...real, a: { t: 'use', a: 'hurl', x: 0, y: 0 } }, { ...real, a: { t: 'take', n: 0 } }, { ...real, a: { t: 'undo' } },
      { t: 'dd-act', m: real.m, n: real.n + 1, by: 0, a: { t: 'end' }, h: 0 }, { t: 'dd-snap', m: real.m, n: 0, p: 0, i: 0, of: 1, d: '{}' },
      { t: 'dd-again', m: real.m, w: 'same' }]) host.receive(m);
    assert.equal(hashOf(host.session), before);
    assert.ok(host.session && !isOver(host.session));

    host.receive(real);
    const after = hashOf(host.session);
    assert.notEqual(after, before);
    host.receive(real); // duplicated
    assert.equal(hashOf(host.session), after);
    flush();
    same(host.session, guest.session);
  }
});

test('a guest can never act for foes or for the host', () => {
  const net = pairUp();
  net.host.start(dungeon());
  net.flush();
  const { host, guest } = net;
  let forged = 0;
  for (let i = 0; i < 40; i++) {
    const state = stateOf(host.session);
    const u = active(state);
    if (u.owner !== 1) {
      const before = hashOf(host.session);
      host.receive({ t: 'dd-do', m: 1, n: i, h: before, a: { t: 'end' }, by: u.owner });
      assert.equal(hashOf(host.session), before);
      assert.equal(JSON.parse(net.wires[1].pop()).t, 'dd-no');
      forged++;
    }
    if (u.owner === null) host.foe(decide(state));
    else if (u.owner === 0) host.submit({ t: 'end' });
    else guest.submit({ t: 'end' });
    net.flush();
  }
  assert.ok(forged > 10);
  assert.equal(apply(host.session, null, { t: 'take', n: 0 }), null);
  assert.equal(clean({ t: 'use', a: 'toString', x: 0, y: 0 }), null);
});

test('a phone that diverged gets the host state again, in chunks', () => {
  for (const kind of ['duel', 'dungeon']) {
    const net = guestTurn(kind);
    const { host, guest, flush } = net;
    stateOf(guest.session).units[0].hp -= 1;
    guest.submit({ t: 'end' }); // the host sees the hash differ and resends instead of applying
    assert.equal(net.wires[0].length, 1);
    net.deliver(0);
    assert.ok(net.wires[1].length > 1, 'sent in pieces');
    flush();
    same(host.session, guest.session);
    assert.equal(guest.pending, false);

    stateOf(guest.session).units[0].hp -= 1;
    guest.submit({ t: 'end' });
    flush();
    guest.submit({ t: 'end' });
    flush();
    same(host.session, guest.session);
  }
  // The other direction: the guest notices on the host's next action.
  const net = pairUp();
  net.host.start(duel());
  net.flush();
  stateOf(net.guest.session).units[3].hp -= 1;
  const u = active(stateOf(net.host.session));
  if (u.owner === 0) net.host.submit({ t: 'end' });
  else net.guest.submit({ t: 'end' });
  net.flush();
  same(net.host.session, net.guest.session);
});

test('snapshots round trip, and bad or oversized ones are refused', () => {
  for (const s of [dungeon(), duel()]) {
    const back = parseSnapshot(packSnapshot(s));
    assert.equal(hashOf(back), hashOf(s));
  }
  const evil = (session, edit) => {
    const copy = JSON.parse(packSnapshot(session));
    edit(copy.data);
    return parseSnapshot(JSON.stringify(copy));
  };
  for (const s of [dungeon(), duel()]) {
    const field = s.kind === 'duel' ? (d) => d.state : (d) => d.battle;
    assert.equal(evil(s, (d) => { field(d).units[0].name = '<img src=x onerror=alert(1)>'; }), null);
    assert.equal(evil(s, (d) => { field(d).over = { winner: 0, why: '<b>' }; }), null);
    assert.equal(evil(s, (d) => { field(d).units[0].st = { nope: 1 }; }), null);
    assert.equal(evil(s, (d) => { field(d).units[0].traits = ['nope']; }), null);
    assert.equal(evil(s, (d) => { field(d).units[0].owner = 7; }), null);
    assert.equal(evil(s, (d) => { field(d).tiles.pop(); }), null);
    assert.equal(evil(s, (d) => { field(d).mode = 'other'; }), null);
  }
  assert.equal(parseSnapshot('nope'), null);
  assert.equal(parseSnapshot('{"kind":"duel","data":null}'), null);

  const guest = createPeer({ host: false, send: () => {} });
  const chunk = { t: 'dd-snap', m: 1, n: 0, p: 0, i: 0, of: 2, d: 'x' };
  for (const m of [{ ...chunk, of: 65 }, { ...chunk, d: 'x'.repeat(1501) }, { ...chunk, i: 2 }, { ...chunk, d: 7 }, chunk, { ...chunk, i: 1, of: 3 }, { ...chunk, i: 1 }]) guest.receive(m);
  assert.equal(guest.session, null);
});

/** Drops the connection (messages in flight are lost) and pairs again, both keeping what they held. */
function reconnect(old, swap = false) {
  const [keep, other] = swap ? [old.guest, old.host] : [old.host, old.guest];
  const net = pairUp({ host: { me: keep.me }, guest: {} });
  if (keep.session) net.host.start(keep.session);
  else net.host.setup(keep.party.kind, keep.party.code, keep.party.picks);
  net.flush();
  assert.equal(net.guest.me, other.me, 'each phone keeps its colour');
  return net;
}

test('play resumes after a drop mid-party, mid-fight and mid-reward', () => {
  let net = pairUp();
  net.host.setup('dungeon', 'K7QF2M');
  net.flush();
  net.guest.pick(['sparkwright', 'sparkwright'], true);
  net.flush();
  net = reconnect(net);
  assert.deepEqual(net.guest.party.picks[1], ['sparkwright', 'sparkwright']);
  net.host.pick(CLASSES_D[0], true);
  net.guest.pick(CLASSES_D[1], true);
  net.flush();

  const dice = { rng: 8 };
  let steps = 0;
  play(net, dice, () => ++steps > 25);
  assert.ok(!isOver(net.host.session));
  net = reconnect(net);
  same(net.host.session, net.guest.session);

  play(net, dice, (s) => s.run.phase === 'reward');
  net.host.submit({ t: 'take', n: 0 });
  assert.equal(net.host.session.run.picked[0], true);
  net.flush();
  net = reconnect(net, true); // the other phone creates the match this time
  assert.equal(net.host.me, 1);
  assert.equal(net.host.session.run.phase, 'reward');
  play(net, dice, (s) => s.run.fight === 1);
  net.flush();
  same(net.host.session, net.guest.session);

  let fight = pairUp();
  fight.host.start(duel());
  fight.flush();
  let n = 0;
  play(fight, dice, () => ++n > 15);
  fight = reconnect(fight);
  same(fight.host.session, fight.guest.session);
  play(fight, dice);
});

test('a linked run is saved apart from the phone\'s own one-phone run', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const own = dungeon('BASS22').run;
  saveRun(own, storage);
  const shared = dungeon('BAAM22').run;
  saveRun(shared, storage, LINKED_SAVE_KEY);
  assert.notEqual(LINKED_SAVE_KEY, SAVE_KEY);
  assert.equal(loadRun(storage).code, 'BASS22');
  assert.equal(loadRun(storage, LINKED_SAVE_KEY).code, 'BAAM22');
  saveRun({ ...shared, phase: 'won' }, storage, LINKED_SAVE_KEY);
  assert.equal(loadRun(storage, LINKED_SAVE_KEY), null);
  assert.equal(loadRun(storage).code, 'BASS22');
});

test('one phone uses the same path: both players, foes and undo', () => {
  const session = dungeon();
  const peer = createPeer({ session });
  for (let i = 0; i < 60 && !stateOf(session).over; i++) {
    const u = active(stateOf(session));
    assert.ok(u.side === 0 ? peer.submit(decide(stateOf(session))) : peer.foe(decide(stateOf(session))));
    assert.ok(peer.next());
    if (session.undo.length) {
      const moved = hashOf(session);
      assert.ok(peer.submit({ t: 'undo' }));
      assert.notEqual(hashOf(session), moved);
      peer.next();
    }
  }
});
