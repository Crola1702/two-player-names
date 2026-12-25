import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { blast } from '../js/games/bomb.js';
import { carve, distances, fairMaze } from '../js/games/maze.js';
import { winLine } from '../js/games/tictactoe.js';
import { judge, makeDisc, POCKETS, step, S } from '../js/games/carrom.js';
import { quickest } from '../js/games/duel.js';
import { chart } from '../js/games/music.js';
import { GAMES } from '../js/games/index.js';

test('the 16 games keep their names and order', () => {
  assert.deepEqual(GAMES.map((g) => g.name), ['Survival Tile', 'Bomb Man', 'Matching País', 'Tic Tac Toe', 'Assault Survivor',
    'Musician vs Pianist', 'Italian Mafia Battle', 'Maze Runner', 'Crossy Road', 'Rhythm Hammer', 'Whirlwind Battle',
    'Mommy Attack', 'Meteor Fall', 'Duel', 'Ship Battle', 'Carrom']);
});

test('maze is perfect, solvable and fair', () => {
  for (let i = 0; i < 200; i++) {
    const open = carve(9, 11);
    assert.ok(distances(open, 9, 0).every(Number.isFinite));
    const passages = open.reduce((n, bits) => n + [1, 2, 4, 8].filter((b) => bits & b).length, 0) / 2;
    assert.equal(passages, 9 * 11 - 1);
    const m = fairMaze(9, 9 + 2 * (i % 3));
    const d = distances(m.open, 9, m.exit);
    assert.equal(d[m.starts[0]], d[m.starts[1]]);
    assert.ok(d[m.starts[0]] > 0);
  }
});

test('tic tac toe win detection', () => {
  const _ = null;
  assert.deepEqual(winLine([0, 0, 0, _, _, _, _, _, _]), [0, 1, 2]);
  assert.deepEqual(winLine([_, _, 1, _, 1, _, 1, _, _]), [2, 4, 6]);
  assert.equal(winLine([0, 1, 0, 0, 1, 1, 1, 0, 0]), null);
  assert.equal(winLine(Array(9).fill(_)), null);
});

test('bomb blast stops at walls and crates and chains', () => {
  const grid = Array.from({ length: 5 }, () => Array(5).fill(0));
  grid[0][1] = 1;
  grid[0][3] = 2;
  const bombs = [{ x: 0, y: 0, range: 4 }, { x: 0, y: 2, range: 2 }, { x: 4, y: 4, range: 1 }];
  const r = blast(grid, bombs, bombs[0]);
  assert.ok(!r.cells.has('1,0'), 'wall blocks');
  assert.ok(r.cells.has('2,2'), 'chained bomb explodes');
  assert.ok(r.exploded.has(bombs[1]) && !r.exploded.has(bombs[2]));
  const s = blast(grid, [], { x: 2, y: 0, range: 3 });
  assert.ok(s.crates.has('3,0') && !s.cells.has('4,0'), 'crate absorbs the blast');
});

test('carrom collision conserves direction and discs stop', () => {
  const a = makeDisc(100, 180, 0);
  const b = makeDisc(140, 180, 1);
  a.vx = 300;
  for (let i = 0; i < 600; i++) step([a, b], 1 / 60);
  assert.ok(b.x > 140, 'target was pushed');
  assert.ok(a.x < b.x);
  assert.ok([a.vx, a.vy, b.vx, b.vy].every((v) => v === 0));
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= a.r + b.r - 0.01);
});

test('carrom pockets a disc in every corner and never leaks off the board', () => {
  for (const [px, py] of POCKETS) {
    const d = makeDisc(S / 2, S / 2, 0);
    const len = Math.hypot(px - d.x, py - d.y);
    d.vx = ((px - d.x) / len) * 500;
    d.vy = ((py - d.y) / len) * 500;
    let got = [];
    for (let i = 0; i < 300 && !d.out; i++) got = got.concat(step([d], 1 / 60));
    assert.deepEqual(got, [d]);
  }
  const wild = makeDisc(100, 200, 's');
  wild.vx = 5000;
  wild.vy = 3100;
  for (let i = 0; i < 600; i++) {
    step([wild], 1 / 30);
    assert.ok(wild.x > 0 && wild.x < S && wild.y > 0 && wild.y < S);
  }
});

test('carrom turn rules', () => {
  const shot = (o) => ({ p: 0, coins: [0, 0], queen: false, striker: false, ...o });
  assert.equal(judge(null, [8, 9], shot({ coins: [1, 0] })).again, true);
  assert.equal(judge(null, [9, 8], shot({ coins: [0, 1] })).again, false);
  assert.deepEqual(judge(null, [6, 9], shot({ coins: [1, 0], striker: true })).back, [2, 0]);
  const pending = judge(null, [9, 9], shot({ queen: true }));
  assert.deepEqual([pending.queen, pending.again], ['p0', true]);
  assert.equal(judge('p0', [8, 9], shot({ coins: [1, 0] })).queen, 0);
  assert.equal(judge('p0', [9, 9], shot()).queenBack, true);
  const early = judge(null, [0, 5], shot({ coins: [1, 0] }));
  assert.deepEqual([early.winner, early.back[0], early.again], [null, 1, false]);
  assert.equal(judge(1, [0, 5], shot({ coins: [1, 0] })).winner, 0);
  assert.equal(judge(null, [0, 5], shot({ coins: [1, 0], queen: true })).winner, 0);
  assert.equal(judge(0, [4, 0], shot({ coins: [0, 1] })).winner, 1);
});

test('duel picks the earlier timestamp', () => {
  assert.equal(quickest([10, 12]), 0);
  assert.equal(quickest([12, 10]), 1);
  assert.equal(quickest([undefined, 10]), 1);
  assert.equal(quickest([10, 10]), -1);
});

test('rhythm chart is ordered, uses all lanes and is short', () => {
  const notes = chart();
  assert.ok(notes.every((n, i) => !i || n.t > notes[i - 1].t));
  assert.deepEqual([...new Set(notes.map((n) => n.lane))].sort(), [0, 1, 2]);
  assert.ok(notes.at(-1).t < 60);
});

test('service worker precache list equals the files on disk', () => {
  const root = new URL('..', import.meta.url);
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const listed = sw.match(/const FILES = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1)).filter((f) => f !== './');
  const walk = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [`./${dir.slice(2)}${e.name}`]));
  const disk = ['./index.html', './style.css', './manifest.webmanifest', ...walk('./js/'), ...walk('./icons/')];
  assert.deepEqual(listed.sort(), disk.map((f) => f.replace('././', './')).sort());
});

test('no absolute URLs and no em dashes', () => {
  const root = new URL('..', import.meta.url);
  for (const f of ['index.html', 'manifest.webmanifest', 'style.css', 'sw.js', 'js/main.js']) {
    assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /(src|href|url)\s*[=(:]\s*["']\/|\u2014/, f);
  }
});
