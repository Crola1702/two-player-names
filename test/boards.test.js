import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as barrier from '../js/games/barrier.js';
import * as checkers from '../js/games/checkers.js';
import * as dots from '../js/games/dots.js';
import { catchFuse, FUSE_MAX, FUSE_MIN, GRACE, newFuse, taskAt, TASKS } from '../js/games/potato.js';
import { angleGap, ENTRY, GAP, scoreFor, spin, strike } from '../js/games/knives.js';

let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const any = (list) => list[Math.floor(rnd() * list.length)];
const sorted = (cells) => cells.map(String).sort();

test('every new game follows the instruction limits', async () => {
  for (const id of ['barrier', 'checkers', 'dots', 'potato', 'knives']) {
    const { default: g } = await import(`../js/games/${id}.js`);
    assert.equal(g.id, id);
    assert.ok(g.help.length >= 3 && g.help.length <= 6, g.name);
    assert.ok(g.help.every((l) => l.length > 10 && l.length < 180 && !l.includes('\u2014')), g.name);
  }
});

test('barrier walls block, never overlap and never seal a path', () => {
  const s = barrier.newState();
  assert.equal(barrier.pathLength([], [3, 6], 0), 6);
  barrier.play(s, { wall: { x: 3, y: 5, o: 'h' } });
  assert.ok(!barrier.pawnMoves({ ...s, turn: 0 }).some(([x, y]) => x === 3 && y === 5), 'wall blocks the step');
  for (const w of [{ x: 3, y: 5, o: 'v' }, { x: 2, y: 5, o: 'h' }, { x: 4, y: 5, o: 'h' }]) assert.equal(barrier.wallError(s, w), 'OVERLAPS A WALL');
  assert.equal(barrier.wallError(s, { x: 6, y: 0, o: 'h' }), 'OFF THE BOARD');
  // A row of walls with one gap: the wall that would close the gap is refused.
  const t = barrier.newState();
  for (const x of [0, 2, 4]) barrier.play(t, { wall: { x, y: 2, o: 'h' } });
  barrier.play(t, { wall: { x: 5, y: 1, o: 'v' } });
  assert.equal(barrier.wallError(t, { x: 5, y: 1, o: 'h' }), 'OVERLAPS A WALL');
  barrier.play(t, { wall: { x: 5, y: 3, o: 'v' } });
  assert.equal(barrier.wallError(t, { x: 0, y: 0, o: 'h' }), '');
  assert.equal(barrier.wallError(t, { x: 5, y: 0, o: 'h' }), 'BLOCKS A PATH', 'shuts the column that leads to the only gap');
  const sealed = [{ x: 0, y: 2, o: 'h' }, { x: 2, y: 2, o: 'h' }, { x: 4, y: 2, o: 'h' }, { x: 5, y: 2, o: 'v' }];
  assert.equal(barrier.wallError({ ...barrier.newState(), walls: sealed }, { x: 5, y: 3, o: 'h' }), 'BLOCKS A PATH');
  const none = barrier.newState();
  none.left = [0, 6];
  assert.equal(barrier.wallError(none, { x: 0, y: 0, o: 'h' }), 'NO WALLS LEFT');
});

test('barrier straight and diagonal jumps', () => {
  const s = barrier.newState();
  s.pawns = [[3, 3], [3, 2]];
  assert.deepEqual(sorted(barrier.pawnMoves(s)), sorted([[3, 1], [4, 3], [3, 4], [2, 3]]));
  s.walls = [{ x: 3, y: 1, o: 'h' }];
  assert.deepEqual(sorted(barrier.pawnMoves(s)), sorted([[4, 2], [2, 2], [4, 3], [3, 4], [2, 3]]), 'wall behind: diagonals');
  s.walls.push({ x: 3, y: 2, o: 'v' });
  assert.deepEqual(sorted(barrier.pawnMoves(s)), sorted([[2, 2], [3, 4], [2, 3]]), 'walled diagonal');
  s.pawns = [[3, 0], [3, 1]];
  s.turn = 1;
  s.walls = [];
  assert.deepEqual(sorted(barrier.pawnMoves(s)), sorted([[2, 0], [4, 0], [3, 2], [2, 1], [4, 1]]), 'board edge behind: diagonals');
});

test('barrier turn cap goes to the shorter path, equal paths draw', () => {
  const s = barrier.newState();
  s.plies = barrier.CAP;
  assert.equal(barrier.result(s), -1);
  s.pawns[1] = [3, 2];
  assert.equal(barrier.result(s), 1);
});

test('barrier random games keep both paths open and end', () => {
  for (let n = 0; n < 200; n++) {
    const s = barrier.newState(n % 2);
    while (barrier.result(s) === null) {
      const walls = [];
      if (rnd() < 0.3) {
        for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) for (const o of 'hv') if (!barrier.wallError(s, { x, y, o })) walls.push({ x, y, o });
      }
      const moves = barrier.pawnMoves(s);
      barrier.play(s, walls.length ? { wall: any(walls) } : moves.length ? (rnd() < 0.5 ? barrier.autoAction(s) : { to: any(moves) }) : {});
      for (const p of [0, 1]) {
        assert.ok(Number.isFinite(barrier.pathLength(s.walls, s.pawns[p], p)));
        assert.ok(s.pawns[p].every((v) => v >= 0 && v < barrier.N) && s.left[p] >= 0);
      }
      assert.notDeepEqual(s.pawns[0], s.pawns[1]);
      assert.ok(s.plies <= barrier.CAP);
    }
  }
});

const position = (pieces, turn = 0) => {
  const s = checkers.newState(turn);
  s.b.fill(null);
  s.seen.clear();
  for (const [x, y, p, k] of pieces) s.b[y * 8 + x] = { p, k: !!k };
  return s;
};
const sq = (x, y) => y * 8 + x;

test('checkers start, mandatory capture and multi jump', () => {
  assert.equal(checkers.legal(checkers.newState()).length, 7);
  const s = position([[2, 5, 0], [6, 7, 0], [3, 4, 1], [5, 2, 1], [0, 1, 1]]);
  assert.deepEqual(checkers.legal(s), [{ from: sq(2, 5), to: sq(4, 3), cap: sq(3, 4) }]);
  checkers.play(s, checkers.legal(s)[0]);
  assert.equal(s.turn, 0);
  assert.equal(s.chain, sq(4, 3));
  assert.deepEqual(checkers.legal(s).map((m) => m.to), [sq(6, 1)]);
  assert.equal(checkers.result(s), null);
  checkers.play(s, checkers.legal(s)[0]);
  assert.equal(s.turn, 1);
  assert.equal(s.b.filter((q) => q?.p === 1).length, 1);
});

test('checkers promotion ends the move and kings step one square any way', () => {
  const s = position([[2, 2, 0], [3, 1, 1], [5, 1, 1], [0, 1, 1]]);
  checkers.play(s, checkers.legal(s)[0]);
  assert.ok(s.b[sq(4, 0)].k);
  assert.equal(s.chain, null, 'no further jump as a fresh king');
  assert.equal(s.turn, 1);
  const k = position([[3, 3, 0, 1], [7, 0, 1]]);
  assert.deepEqual(checkers.legal(k).map((m) => m.to).sort((a, b) => a - b), [sq(2, 2), sq(4, 2), sq(2, 4), sq(4, 4)]);
  const back = position([[3, 3, 0, 1], [4, 4, 1]]);
  assert.deepEqual(checkers.legal(back), [{ from: sq(3, 3), to: sq(5, 5), cap: sq(4, 4) }]);
  assert.equal(checkers.legal(position([[3, 3, 0], [4, 4, 1], [2, 4, 1]])).every((m) => m.cap === null), true, 'men never jump backwards');
});

test('checkers no moves loses, repetition and 40 moves draw', () => {
  assert.equal(checkers.result(position([[0, 1, 0], [1, 0, 1]])).winner, 1);
  assert.equal(checkers.result(position([[3, 3, 0]], 1)).winner, 0);
  const s = position([[1, 0, 0, 1], [6, 7, 1, 1]]);
  const go = (a, b) => checkers.play(s, checkers.legal(s).find((m) => m.from === a && m.to === b));
  const loop = () => { go(sq(1, 0), sq(0, 1)); go(sq(6, 7), sq(7, 6)); go(sq(0, 1), sq(1, 0)); go(sq(7, 6), sq(6, 7)); };
  s.seen.set(`0${s.b.map((q) => (q ? (q.p ? 'r' : 'b') + (q.k ? 'k' : 'm') : '.')).join('')}`, 1);
  loop();
  assert.equal(checkers.result(s), null);
  loop();
  assert.equal(checkers.result(s).winner, -1);
  const q = position([[1, 0, 0, 1], [6, 7, 1, 1]]);
  q.quiet = checkers.QUIET - 1;
  checkers.play(q, checkers.legal(q)[0]);
  assert.match(checkers.result(q).why, /40 moves/);
  const man = position([[1, 6, 0], [6, 1, 1]]);
  man.quiet = 50;
  checkers.play(man, checkers.legal(man)[0]);
  assert.equal(man.quiet, 0);
});

test('checkers random games end with consistent material', () => {
  const winners = new Set();
  for (let n = 0; n < 300; n++) {
    const s = checkers.newState(n % 2);
    let r;
    let steps = 0;
    while (!(r = checkers.result(s))) {
      const before = s.b.filter(Boolean).length;
      const moves = checkers.legal(s);
      assert.ok(moves.every((m) => m.cap === null) || moves.every((m) => m.cap !== null));
      const m = any(moves);
      checkers.play(s, m);
      assert.equal(s.b.filter(Boolean).length, before - (m.cap === null ? 0 : 1));
      assert.ok(s.b.every((v, i) => !v || ((i % 8) + (i >> 3)) % 2 === 1));
      assert.ok(++steps < 4000, 'game ends');
    }
    winners.add(r.winner);
  }
  assert.ok(winners.has(0) && winners.has(1) && winners.has(-1));
});

test('dots closing boxes, two at once, and snapping', () => {
  const s = dots.newState();
  const [top, bottom, left, shared] = dots.sides(0);
  const second = dots.sides(1);
  for (const e of [top, bottom, left, ...second.filter((e) => e !== shared)]) assert.deepEqual(dots.claim(s, e), []);
  const turn = s.turn;
  assert.deepEqual(dots.claim(s, shared), [0, 1]);
  assert.equal(s.turn, turn, 'another turn');
  assert.equal(dots.count(s, turn), 2);
  assert.equal(dots.claim(s, shared), null);
  assert.equal(dots.nearest(0.5, 0.05), top);
  assert.equal(dots.nearest(0.95, 0.5), shared);
  assert.equal(dots.nearest(0.5, 0.5), -1);
  assert.equal(dots.nearest(-2, 3), -1);
});

test('dots random games fill every box', () => {
  for (let n = 0; n < 200; n++) {
    const s = dots.newState(n % 2);
    let moves = 0;
    while (!dots.done(s)) {
      dots.claim(s, any(s.lines.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0)));
      moves++;
    }
    assert.equal(moves, dots.EDGES);
    assert.equal(dots.count(s, 0) + dots.count(s, 1), dots.COLS * dots.ROWS);
  }
});

test('potato fuse stays in bounds, a catch never explodes at once and rounds end', () => {
  assert.equal(newFuse(0), FUSE_MIN);
  assert.equal(newFuse(1), FUSE_MAX);
  assert.deepEqual(catchFuse(9, 0), [9, 0]);
  assert.deepEqual(catchFuse(0.01, 0), [GRACE, 1]);
  // Instant throws forever: the fuse still runs out.
  let fuse = FUSE_MAX;
  let rescues = 0;
  let spent = 0;
  while (fuse > 0 && spent < 100) {
    fuse -= 0.05;
    spent += 0.05;
    if (fuse > 0) [fuse, rescues] = catchFuse(fuse, rescues);
  }
  assert.ok(spent <= FUSE_MAX + GRACE / 0.15, `${spent}`);
  const order = [];
  const kinds = Array.from({ length: 40 }, (_, k) => taskAt(order, k, rnd));
  for (let i = 0; i < 40; i += TASKS.length) assert.deepEqual(kinds.slice(i, i + TASKS.length).sort(), [...TASKS].sort());
});

test('knives collide across the angle wrap, apples pay, strikes are symmetric', () => {
  assert.ok(Math.abs(angleGap(Math.PI - 0.05, -Math.PI + 0.05) - 0.1) < 1e-9);
  assert.ok(Math.abs(angleGap(0.1, 0.1 + 6 * Math.PI)) < 1e-9);
  const knives = [{ a: Math.PI - 0.05 }];
  assert.equal(strike(knives, [], -Math.PI + 0.05).hit, false);
  assert.equal(strike(knives, [], -Math.PI + 0.05 + GAP).hit, true);
  const apples = [1];
  assert.deepEqual(strike(knives, apples, 1.1), { hit: true, apple: true });
  assert.equal(apples.length, 0);
  assert.equal(scoreFor(0, { hit: false }), 0);
  assert.equal(scoreFor(4, { hit: false }), 3);
  assert.equal(scoreFor(4, { hit: true, apple: true }), 7);
  assert.ok(angleGap(ENTRY[0], ENTRY[1]) > GAP);
  for (let stage = 0; stage < 3; stage++) for (let t = 0; t < 20; t += 0.1) assert.ok(Math.abs(spin(stage, t)) <= 4.5);
});
