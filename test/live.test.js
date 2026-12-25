import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../js/duo.js';
import { parseMessage } from '../js/net.js';
import WORDS from '../js/games/drawguess-words.js';
import drawguess, * as dg from '../js/games/drawguess.js';
import blockrush, * as br from '../js/games/blockrush.js';

/** Two matches joined by a queue that behaves like the shell: n-less JSON, host's verdict wins. */
function pair(factory, extra = () => ({})) {
  const queue = [];
  const results = [null, null];
  const sent = [[], []];
  const matches = [0, 1].map((mine) => factory({
    mine, round: 1, random: seeded(7),
    send(m) {
      const text = JSON.stringify({ ...m, n: 1 });
      sent[mine].push(JSON.parse(text));
      queue.push([1 - mine, text]);
    },
    end(winner, detail) {
      if (results[mine]) return;
      results[mine] = { winner, detail };
      queue.push([1 - mine, JSON.stringify({ t: 'over', winner, detail })]);
    },
    ...extra(mine),
  }));
  const deliver = () => {
    while (queue.length) {
      const [to, text] = queue.shift();
      const m = parseMessage(text);
      assert.ok(m, 'fits in one network message');
      if (m.t === 'over') { if (to === 1 || !results[to]) results[to] = { winner: m.winner, detail: m.detail }; }
      else if (!results[to]) matches[to].message(m);
    }
  };
  return { matches, results, sent, deliver };
}

test('registration data is within the menu limits', () => {
  for (const game of [drawguess, blockrush]) {
    assert.ok(game.help.length >= 3 && game.help.length <= 6);
    for (const line of game.help) assert.ok(line.length > 10 && line.length < 180, line);
  }
});

test('word list: at least 150 distinct drawable nouns', () => {
  assert.ok(WORDS.length >= 150, String(WORDS.length));
  assert.equal(new Set(WORDS.map(dg.normalise)).size, WORDS.length);
  for (const w of WORDS) assert.match(w, /^[a-záéíóúüñ ]{2,24}$/);
});

test('guesses ignore case, accents, spaces and articles, and spot one-letter slips', () => {
  for (const [g, w] of [['  ÁRBOL ', 'árbol'], ['arbol', 'árbol'], ['El  Árbol', 'árbol'], ['una piña', 'piña'], ['la mesa', 'mesa'], ['un muñeco de nieve', 'muñeco de nieve'], ['pinguino', 'pingüino']]) {
    assert.equal(dg.judge(g, w), 'right', g);
  }
  for (const [g, w] of [['gat', 'gato'], ['gatos', 'gato'], ['pato', 'gato'], ['gtao', 'gato'], ['arana', 'araña']]) assert.equal(dg.judge(g, w), 'close', g);
  for (const [g, w] of [['perro', 'gato'], ['ga', 'gato'], ['', 'sol'], ['la', 'sol'], ['ota', 'oso']]) assert.equal(dg.judge(g, w), 'no', g);
});

test('points reward speed and the drawer, turns are equal, hints stay partial', () => {
  assert.deepEqual(dg.points(dg.TURN, true), [100, 50]);
  assert.deepEqual(dg.points(0, true), [40, 20]);
  assert.deepEqual(dg.points(30, false), [0, 0]);
  for (const round of [1, 2, 3]) {
    const drawers = Array.from({ length: dg.TURNS }, (_, t) => dg.drawerOf(round, t));
    assert.equal(drawers.filter((d) => d === 0).length, dg.TURNS / 2);
    assert.equal(drawers[0], (round - 1) % 2);
  }
  assert.equal(dg.mask('gato', 0, [2, 0, 1, 3]), '____');
  assert.equal(dg.mask('gato', 0.5, [2, 0, 1, 3]), '__t_');
  assert.equal(dg.mask('gato', 0.9, [2, 0, 1, 3]), 'g_t_');
  assert.equal(dg.mask('sol', 0.9, [0, 1, 2]), 's__');
});

test('ink messages are validated', () => {
  const ok = { s: 0, c: 1, w: 2, p: [0, 1000] };
  assert.ok(dg.validInk(ok));
  for (const bad of [{ s: -1 }, { c: 6 }, { w: '1' }, { p: [1] }, { p: [1, 2, 3] }, { p: [1, 1001] }, { p: [1.5, 2] }, { p: 'ab' }, { p: Array(202).fill(1) }]) {
    assert.ok(!dg.validInk({ ...ok, ...bad }), JSON.stringify(bad).slice(0, 40));
  }
});

test('strokes, undo and clear reach the other phone, and the word does not leak', () => {
  const net = pair((o) => dg.createMatch(o));
  const [a, b] = net.matches;
  a.pick(1);
  net.deliver();
  const { word } = a.state;
  assert.equal(b.state.phase, 'draw');
  a.pen(0, 1, 10, 10, true);
  for (let i = 0; i < 150; i++) a.pen(0, 1, i * 5, 2000, false);
  a.tick(0.1);
  a.pen(2, 0, 500, 500, true);
  a.tick(0.1);
  net.deliver();
  assert.deepEqual(b.state.strokes, a.state.strokes);
  a.erase('undo');
  net.deliver();
  assert.equal(b.state.strokes.length, 1);
  a.erase('clear');
  net.deliver();
  assert.equal(b.state.strokes.length, 0);
  b.guess('zzz');
  net.deliver();
  for (let i = 0; i < 300; i++) a.tick(0.1);
  net.deliver();
  assert.ok(net.sent[0].every((m) => !JSON.stringify(m).includes(word)), 'secret stays on the drawer phone');
  assert.equal(b.state.feedback, 'no');
  b.guess(` El ${word.toUpperCase()} `);
  net.deliver();
  assert.equal(b.state.phase, 'reveal');
  assert.equal(b.state.result.word, word);
  assert.deepEqual(a.state.scores, b.state.scores);
  assert.ok(a.state.scores[1] > a.state.scores[0] && a.state.scores[0] > 0);
});

test('a skip needs both players and scores nothing', () => {
  const net = pair((o) => dg.createMatch(o));
  const [a, b] = net.matches;
  a.pick(0);
  net.deliver();
  b.skip();
  net.deliver();
  assert.equal(a.state.phase, 'draw');
  a.skip();
  net.deliver();
  assert.equal(a.state.phase, 'reveal');
  assert.equal(b.state.phase, 'reveal');
  assert.deepEqual(a.state.scores, [0, 0]);
});

test('malformed and out of place Draw & Guess messages are ignored', () => {
  const net = pair((o) => dg.createMatch(o));
  const [a, b] = net.matches;
  const snap = () => JSON.stringify([a.state, b.state]);
  let before = snap();
  b.message({ t: 'ink', turn: 0, s: 0, c: 0, w: 0, p: [1, 1] }); // nothing is being drawn yet
  b.message({ t: 'go', turn: 0, left: 999, mask: '___' });
  b.message({ t: 'go', turn: 0, left: 70, mask: '<img>' });
  b.message({ t: 'next', turn: 1 });
  a.message({ t: 'guess', turn: 0, text: 'gato' });
  a.message({ t: 'reveal', turn: 0, word: 'gato', left: 1, solved: true });
  assert.equal(snap(), before);
  a.pick(0);
  net.deliver();
  before = snap();
  for (const m of [{ t: 'guess', turn: 0, text: 5 }, { t: 'guess', turn: 0, text: 'x'.repeat(25) }, { t: 'guess', turn: 1, text: a.state.word }, { t: 'ink', turn: 0, s: 0, c: 0, w: 0, p: [1, 1] }]) a.message(m);
  for (const m of [{ t: 'reveal', turn: 0, word: 3, left: 1, solved: true }, { t: 'reveal', turn: 0, word: 'sol', left: 71, solved: true }, { t: 'said', turn: 0, close: 'yes' }, { t: 'guess', turn: 0, text: 'sol' }, { t: 'what', turn: 0 }]) b.message(m);
  assert.equal(snap(), before);
});

test('Draw & Guess always ends and both phones agree', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const rnd = seeded(seed);
    const net = pair((o) => dg.createMatch({ ...o, random: seeded(seed * 10 + o.mine) }));
    for (let i = 0; i < 20000 && !net.results[0]; i++) {
      net.matches.forEach((m) => {
        m.tick(0.1);
        const { phase, drawer } = m.state;
        if (phase === 'draw' && drawer !== net.matches.indexOf(m) && rnd() < 0.005) m.guess(net.matches[drawer].state.word);
      });
      net.deliver();
    }
    assert.ok(net.results[0], 'finished');
    assert.deepEqual(net.results[0], net.results[1]);
    assert.deepEqual(net.matches[0].state.scores, net.matches[1].state.scores);
    assert.equal(net.matches[0].state.turn, dg.TURNS - 1);
  }
});

const empty = () => br.createWell(seeded(1), () => 3);
const piece = (id, x, y) => ({ id, m: br.SHAPES[id - 1], x, y });

test('the bag deals each of the seven shapes once per seven, the same on both phones', () => {
  const [a, b] = [br.makeBag(seeded(5)), br.makeBag(seeded(5))];
  for (let i = 0; i < 10; i++) {
    const bag = Array.from({ length: 7 }, a);
    assert.deepEqual(bag, Array.from({ length: 7 }, b));
    assert.deepEqual([...bag].sort(), [1, 2, 3, 4, 5, 6, 7]);
  }
  for (const m of br.SHAPES) {
    assert.equal(m.flat().filter(Boolean).length, 4);
    assert.deepEqual(br.turned(br.turned(br.turned(br.turned(m)))), m);
  }
});

test('rotation kicks off walls and floor, and refuses when boxed in', () => {
  const w = empty();
  w.piece = { id: 1, m: br.turned(br.SHAPES[0]), x: -2, y: 5 }; // upright bar against the left wall
  assert.ok(br.fits(w.board, w.piece));
  assert.ok(br.rotate(w));
  assert.ok(br.fits(w.board, w.piece));
  w.piece = piece(1, 3, br.ROWS - 2); // flat bar on the floor
  assert.ok(br.rotate(w));
  assert.ok(br.fits(w.board, w.piece));
  w.piece = piece(3, 3, 10);
  for (const row of w.board) row.fill(8);
  for (const [x, y] of br.cells(w.piece)) w.board[y][x] = 0;
  assert.ok(!br.rotate(w));
});

test('hold swaps once per piece', () => {
  const w = empty();
  const first = w.piece.id;
  assert.ok(br.hold(w));
  assert.equal(w.hold, first);
  assert.ok(!br.hold(w));
  br.drop(w);
  assert.ok(br.hold(w));
  assert.equal(w.piece.id, first);
});

const fillRows = (w, k, gap) => { for (let i = 0; i < k; i++) w.board[br.ROWS - 1 - i] = Array.from({ length: 10 }, (_, x) => (x === gap ? 0 : 8)); };

test('clearing lines sends junk by the table, and cancels junk on its way first', () => {
  for (const [lines, sends] of [[1, 0], [2, 1], [3, 2], [4, 4]]) {
    const w = empty();
    fillRows(w, lines, 0);
    w.board[5][9] = 8; // something left over
    w.piece = { id: 1, m: br.turned(br.SHAPES[0]), x: -2, y: 2 };
    br.drop(w);
    assert.equal(w.lines, lines);
    assert.equal(w.out, sends);
    assert.equal(w.board[5 + lines][9], 8, 'rows above fall');
  }
  const pending = [{ k: 2, age: 0 }, { k: 3, age: 0 }];
  assert.equal(br.cancel(pending, 4), 0);
  assert.deepEqual(pending, [{ k: 1, age: 0 }]);
  assert.equal(br.cancel(pending, 4), 3);
  assert.deepEqual(pending, []);
});

test('junk lands after its warning with one shared hole, and can top you out', () => {
  const w = empty();
  w.pending.push({ k: 3, age: 0 });
  br.drop(w);
  assert.equal(w.pending.length, 1, 'too fresh');
  w.pending[0].age = 2;
  br.drop(w);
  assert.equal(w.pending.length, 0);
  for (const row of w.board.slice(-3)) assert.deepEqual(row, [8, 8, 8, 0, 8, 8, 8, 8, 8, 8]);
  assert.ok(br.addJunk(w.board, br.ROWS - 2, 0), 'blocks pushed off the top');
});

test('a blocked spawn is a top-out', () => {
  const w = empty();
  for (let i = 0; i < 40 && !w.over; i++) br.drop(w);
  assert.ok(w.over);
  assert.match(br.picture(w), /^[0-8]{200}$/);
});

test('malformed Block Rush messages are ignored', () => {
  const m = br.createMatch({ mine: 0, random: seeded(1), send() {}, end() {} });
  for (const bad of [{ t: 'junk', id: 1, k: 0 }, { t: 'junk', id: 1, k: 9 }, { t: 'junk', id: '1', k: 2 }, { t: 'junk', id: 1.5, k: 2 },
    { t: 'well', g: '1'.repeat(199), q: 0 }, { t: 'well', g: '9'.repeat(200), q: 0 }, { t: 'well', g: '1'.repeat(200), q: -1 }, { t: 'well', g: 7, q: 0 }, { t: 'zzz' }]) m.message(bad);
  assert.equal(m.junkTotal(), 0);
  assert.equal(m.state.rival, '0'.repeat(200));
  m.message({ t: 'junk', id: 1, k: 2 });
  m.message({ t: 'junk', id: 1, k: 2 }); // repeated
  assert.equal(m.junkTotal(), 2);
});

test('Block Rush always ends and both phones agree, even when nobody touches it', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const rnd = seeded(seed);
    const net = pair((o) => br.createMatch({ ...o, random: seeded(seed), hole: () => Math.floor(rnd() * 10) }));
    const idle = seed === 1;
    let i = 0;
    for (; i < 30000 && !(net.results[0] && net.results[1]); i++) {
      net.matches.forEach((m, k) => {
        if (net.results[k]) return;
        m.tick(0.05, false);
        if (!idle && rnd() < 0.2) m.act(['left', 'right', 'rotate', 'drop', 'hold', 'left', 'right'][Math.floor(rnd() * 7)]);
      });
      net.deliver();
    }
    assert.ok(net.results[0], 'finished');
    assert.deepEqual(net.results[0], net.results[1]);
    assert.ok(i * 0.05 < 400);
  }
});

test('even a perfect stack cannot survive sudden death', () => {
  let time = 150;
  let rows = 0;
  while (time < 400) { time += br.suddenGap(time); rows++; }
  assert.equal(br.suddenGap(400), 0.25);
  assert.ok(rows > 200);
});
