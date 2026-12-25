import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../js/bomb/sim.js';
import { partAt, SIZE } from '../js/bomb/art.js';
import { createGuest, createHost, sanitize } from '../js/duo3d-sync.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });

// ---------- an expert that knows nothing but the manual's words ----------
const nameOf = (text) => text.replace(/\{c(\d)\}/g, (m, i) => B.COLOURS[i].name).replace(/\{s(\d)\}/g, (m, i) => B.SYMBOLS[i].name);
const lines = (page) => page.blocks.filter((b) => b[0] === 'p').map((b) => nameOf(b[1]));
const table = (page, n = 0) => page.blocks.filter((b) => b[0] === 'table')[n][2].map((row) => row.map(nameOf));

/** Is this sentence from the manual true, going by what the defuser says? */
function truth(sentence, seen) {
  const digit = Number(seen.serial.at(-1));
  let m;
  if ((m = /^the serial number ends in an (odd|even) digit$/.exec(sentence))) return digit % 2 === (m[1] === 'odd' ? 1 : 0);
  if (sentence === 'the serial number has a vowel (A, E or U)') return /[AEU]/.test(seen.serial);
  if ((m = /^there are (\d) or more batteries$/.exec(sentence))) return seen.batteries >= Number(m[1]);
  if ((m = /^there is no (\w+) wire$/.exec(sentence))) return !seen.wires.includes(m[1]);
  if ((m = /^there are 2 or more (\w+) wires$/.exec(sentence))) return seen.wires.filter((w) => w === m[1]).length >= 2;
  if ((m = /^the last wire is (\w+)$/.exec(sentence))) return seen.wires.at(-1) === m[1];
  throw new Error(`unreadable: ${sentence}`);
}

/** What the defuser would say about a module: only what is painted on it. */
function describe(dev, m) {
  const seen = { serial: dev.serial, batteries: dev.batt };
  const colour = (c) => B.COLOURS[c].name;
  if (m.k === 'wires') seen.wires = m.w.map(colour);
  if (m.k === 'keys') seen.buttons = m.sym.map((s, i) => ({ rune: B.SYMBOLS[s].name, colour: colour(m.col[i]) }));
  if (m.k === 'dial') Object.assign(seen, { lamp: colour(m.lamp), pointer: m.pos });
  if (m.k === 'switches') Object.assign(seen, { lit: [0, 1, 2, 3].map((i) => !!(m.lamps & (1 << i))), up: [0, 1, 2, 3].map((i) => !!(m.up & (1 << i))) });
  if (m.k === 'beacon') Object.assign(seen, { flashes: m.seq.map((p) => colour(B.PADS[p])), pads: B.PADS.map(colour) });
  return seen;
}

/** The parts to tap, in order. */
function expert(book, kind, seen) {
  const page = book.find((p) => p.id === kind);
  if (kind === 'wires') {
    const list = page.blocks.find((b) => b[0] === 'ol')[1].map(nameOf);
    let action = null;
    for (const line of list) {
      const m = /^If (.*), (cut .*)\.$/.exec(line);
      if (!m) action = /^Otherwise, (cut .*)\.$/.exec(line)[1];
      else if (truth(m[1], seen)) action = m[2];
      if (action) break;
    }
    const place = /^cut the (first|second|third|last) wire$/.exec(action);
    if (place) return [{ first: 0, second: 1, third: 2, last: seen.wires.length - 1 }[place[1]]];
    const [, end, colour] = /^cut the (first|last) (\w+) wire$/.exec(action);
    const at = end === 'first' ? seen.wires.indexOf(colour) : seen.wires.lastIndexOf(colour);
    assert.ok(at >= 0, `no ${colour} wire to cut`);
    return [at];
  }
  if (kind === 'keys') {
    const rune = Object.fromEntries(table(page, 0));
    const tint = Object.fromEntries(table(page, 1));
    const values = seen.buttons.map((b) => Number(rune[b.rune]) + Number(tint[b.colour]));
    assert.equal(new Set(values).size, 4, 'two buttons tie');
    const [, flip] = /But if (.*), from the HIGHEST to the lowest\.$/.exec(lines(page).find((l) => l.includes('HIGHEST')));
    const down = truth(flip, seen);
    return [0, 1, 2, 3].sort((a, b) => (down ? values[b] - values[a] : values[a] - values[b]));
  }
  if (kind === 'dial') {
    const base = Number(Object.fromEntries(table(page))[seen.lamp]);
    const [, cond, add] = /^If (.*), add (\d) more\.$/.exec(lines(page).find((l) => l.startsWith('If ')));
    const target = (base + Number(seen.serial.at(-1)) + (truth(cond, seen) ? Number(add) : 0)) % 10;
    return [...Array((target - seen.pointer + 10) % 10).fill(B.UP), B.OK];
  }
  if (kind === 'switches') {
    const toggles = [];
    table(page).forEach(([, lit, dark], i) => {
      const cell = seen.lit[i] ? lit : dark;
      const m = /^UP if (.*), else DOWN$/.exec(cell);
      const up = m ? truth(m[1], seen) : cell === 'UP';
      if (up !== seen.up[i]) toggles.push(i);
    });
    return [...toggles, B.OK];
  }
  const tie = lines(page).find((l) => l.startsWith('Two colours tie')).split(': ')[1].replace('.', '').split(', ');
  const [, cond] = /But if (.*), the colour with the FEWEST first\.$/.exec(lines(page).find((l) => l.includes('FEWEST')));
  const sign = truth(cond, seen) ? 1 : -1;
  const count = (c) => seen.flashes.filter((f) => f === c).length;
  return [...seen.pads].sort((a, b) => sign * (count(a) - count(b)) || tie.indexOf(a) - tie.indexOf(b)).map((c) => seen.pads.indexOf(c));
}

const match = (seed, level = 0, round = 1) => {
  const state = B.RULES.create(seeded(seed), round);
  state.level = level;
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  B.step(state);
  return state;
};
const tap = (state, n, part, i = state.defuser) => {
  B.control(state, i, cmd(1, { a: B.code(n, part) }));
  B.step(state);
};

test('every generated device is solved by reading only the manual, with no mistake', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 6000; seed++) {
    const state = match(seed, seed % 5);
    const book = B.pages(state.man);
    state.dev.mods.forEach((m, n) => {
      seen.add(m.k);
      for (const part of expert(book, m.k, describe(state.dev, m))) tap(state, n, part);
      assert.ok(state.done & (1 << n), `seed ${seed}: ${m.k} not solved`);
    });
    assert.equal(state.strikes, 0, `seed ${seed}`);
    assert.equal(state.end, 1, `seed ${seed}`);
    assert.ok(B.validDevice(state.dev) && B.validRules(state.man), `seed ${seed}`);
  }
  assert.equal(seen.size, B.KINDS.length);
});

test('rules change from match to match', () => {
  const books = new Set();
  for (let seed = 1; seed <= 500; seed++) books.add(JSON.stringify(B.pages(match(seed).man)));
  assert.equal(books.size, 500);
});

test('a wrong tap is a strike, the clock speeds up, and three strikes lose', () => {
  const state = match(11, 2);
  const before = state.left;
  B.step(state);
  assert.equal(before - state.left, 1);
  const n = 0;
  const book = B.pages(state.man);
  const wrong = () => {
    const m = state.dev.mods[n];
    const right = expert(book, m.k, describe(state.dev, m));
    if (m.k === 'dial' || m.k === 'switches') {
      if (right.length === 1) tap(state, n, m.k === 'dial' ? B.UP : 0); // make it wrong first
      return tap(state, n, B.OK);
    }
    const options = m.k === 'wires' ? m.w.map((_, i) => i) : m.k === 'keys' ? [0, 1, 2, 3] : [0, 1, 2];
    return tap(state, n, options.find((p) => p !== right[0]));
  };
  for (let s = 1; s <= 3; s++) {
    wrong();
    assert.equal(state.strikes, s);
    const left = state.left;
    if (s < 3) {
      B.step(state);
      assert.equal(left - state.left, B.SPEED[s]);
    }
  }
  assert.equal(state.end, 2);
  for (let i = 0; i < B.ENDING; i++) B.step(state);
  assert.deepEqual(state.over, { winner: 0, detail: 'Three mistakes. Puff!' });
  assert.equal(B.apply(match(3), B.code(4, 15)), null, 'a module that is not there');
});

test('time runs out, and only the defuser can touch the device', () => {
  const state = match(5);
  const serial = JSON.stringify(state.dev);
  for (let part = 0; part < 16; part++) for (let n = 0; n < 5; n++) tap(state, n, part, 1 - state.defuser);
  assert.equal(JSON.stringify(state.dev), serial);
  assert.equal(state.strikes, 0);
  assert.equal(match(5, 0, 2).defuser, 1, 'roles swap on the rematch');
  while (!state.over) B.step(state);
  assert.equal(state.over.winner, 0);
  assert.ok(state.tick === 0 && state.over.detail.length <= 120);
});

test('a win makes the next device harder, a new pairing starts over', () => {
  const state = B.RULES.create(seeded(1), 1);
  assert.equal(state.level, 0);
  Object.assign(state, { random: seeded(2) });
  B.step(state);
  state.done = (1 << state.dev.mods.length) - 1;
  while (!state.over) B.step(state);
  assert.equal(B.RULES.create(seeded(1), 2).level, 1);
  assert.equal(B.RULES.create(seeded(1), 1).level, 0);
  assert.deepEqual([0, 1, 2, 9].map((l) => B.settings(l).modules), [3, 4, 5, 5]);
  for (let l = 0; l < 12; l++) assert.ok(B.settings(l).seconds >= 180 && B.settings(l).seconds <= 300);
});

test('each phone is sent only its own half, in small messages, and the guest plays through loss', () => {
  for (const round of [1, 2]) {
    const rnd = seeded(40 + round);
    B.RULES.create(seeded(1), 1);
    const hs = B.RULES.create(seeded(1), round);
    hs.level = 9;
    hs.random = seeded(77);
    const host = createHost(B.RULES, hs);
    const gs = B.RULES.create(seeded(1), round);
    const guest = createGuest(B.RULES, gs);
    let book = null;
    let biggest = 0;
    let steps = [];
    let seq = 0;
    for (let now = 0; now < 60 * 200 && !hs.over; now++) {
      guest.tick();
      // The guest taps when it defuses, the host when the guest has the manual.
      let mine = 0;
      let theirs = 0;
      const playing = round === 2 ? gs : hs;
      if (now % 20 === 0 && hs.tick > 0 && !hs.end) {
        const dev = playing.dev;
        const man = round === 2 ? hs.man : gs.man;
        if (dev && man) {
          book ||= B.pages(man);
          const n = dev.mods.findIndex((m, i) => !(playing.done & (1 << i)));
          if (n >= 0) {
            if (!steps.length || steps[0].n !== n) steps = expert(book, dev.mods[n].k, describe(dev, dev.mods[n])).map((part) => ({ n, part }));
            const s = steps.shift();
            if (round === 2) theirs = B.code(s.n, s.part);
            else mine = B.code(s.n, s.part);
          }
        }
      }
      if (guest.ready) guest.predict(cmd(++seq, { a: theirs }));
      if (rnd() > 0.1) host.receive(guest.packet());
      host.step(cmd(seq, { a: mine }));
      hs.events.length = 0;
      if (now % 2 === 0) {
        const text = JSON.stringify(host.snapshot());
        biggest = Math.max(biggest, text.length);
        const g = JSON.parse(text).g;
        if (g.w) {
          assert.deepEqual(Object.keys(g).filter((k) => k === 'dev' || k === 'man'), [round === 2 ? 'dev' : 'man']);
          if (g.dev) assert.doesNotMatch(text, /"(rows|base|rank|flip|sym":\[\d+,\d+,\d+,\d+,\d+)/, 'a rule reached the defuser');
          else assert.doesNotMatch(text, /"(serial|batt|mods|w\":\[|lamp|lamps|seq|done|cut|pos)":/, 'the device reached the expert');
        }
        if (rnd() > 0.1) assert.ok(guest.receive(JSON.parse(text)));
      }
    }
    assert.ok(biggest < MAX_MESSAGE / 2, `${biggest}`);
    assert.equal(hs.over?.winner, 1, `round ${round}`);
    assert.equal(hs.strikes, 0);
  }
});

test('junk from the other phone is ignored', () => {
  const host = match(8, 2);
  for (const round of [1, 2]) {
    const gs = B.RULES.create(seeded(1), round);
    host.defuser = round - 1;
    const good = JSON.parse(JSON.stringify(B.save(host, 1)));
    const bad = [null, {}, { w: 2 }, { ...good, t: -1 }, { ...good, s: 'x' }, { ...good, d: 99 }, { ...good, dev: undefined, man: undefined }];
    if (round === 2) {
      bad.push({ ...good, dev: { ...good.dev, serial: '<img>' } }, { ...good, dev: { ...good.dev, mods: [{ k: 'bomb' }] } }, { ...good, dev: { ...good.dev, batt: 99 } });
      for (const m of good.dev.mods) for (const key of Object.keys(m)) bad.push({ ...good, dev: { ...good.dev, mods: [{ ...m, [key]: '<b>' }] } });
    } else {
      for (const key of Object.keys(good.man)) bad.push({ ...good, man: { ...good.man, [key]: { x: '<b>' } } });
      bad.push({ ...good, man: { ...good.man, wires: { list: [{ if: { k: '<img>' }, do: { a: 'pos', n: 0 } }], else: { a: 'pos', n: 0 } } } });
    }
    for (const g of bad) assert.equal(B.load(gs, g), false, JSON.stringify(g));
    assert.equal(B.load(gs, good), true);
    assert.equal(B.load(gs, { w: 0 }), true);
  }
  for (const e of [{ k: 'end', win: 2 }, { k: 'good', m: 9 }, { k: 'x', m: 0 }, {}]) assert.ok(!B.event(e), JSON.stringify(e));
  assert.ok(B.event({ k: 'bad', m: 4 }) && B.event({ k: 'end', win: 0 }));
});

test('alone, one phone has both halves and can finish', () => {
  const state = B.RULES.create(seeded(1), 2);
  state.random = seeded(9);
  const host = createHost(B.RULES, state);
  const bot = B.RULES.bot(seeded(1));
  let steps = [];
  for (let seq = 1; seq < 60 * 200 && !state.over; seq++) {
    let a = 0;
    if (state.tick > 0 && !state.end && seq % 10 === 0) {
      const n = state.dev.mods.findIndex((m, i) => !(state.done & (1 << i)));
      if (n >= 0) {
        if (!steps.length) steps = expert(B.pages(state.man), state.dev.mods[n].k, describe(state.dev, state.dev.mods[n])).map((part) => B.code(n, part));
        a = steps.shift();
      }
    }
    host.step(cmd(seq, { a }), cmd(seq, bot(state)));
  }
  assert.equal(state.over?.winner, 1);
});

test('every part of every module has a big tap area', () => {
  for (let seed = 1; seed <= 100; seed++) {
    for (const m of match(seed, seed % 4).dev.mods) {
      const area = new Map();
      for (let y = 4; y < SIZE; y += 8) for (let x = 4; x < SIZE; x += 8) {
        const p = partAt(m, x, y);
        if (p !== null) area.set(p, (area.get(p) || 0) + 64);
      }
      const parts = { wires: m.w?.length, keys: 4, dial: 3, switches: 5, beacon: 3 }[m.k];
      assert.equal(area.size, parts, m.k);
      for (const [p, size] of area) assert.ok(size > 10000, `${m.k} ${p}: ${size}`);
    }
  }
});
