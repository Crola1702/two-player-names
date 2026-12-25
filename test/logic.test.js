import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { blast } from '../js/games/bomb.js';
import { carve, distances, fairMaze } from '../js/games/maze.js';
import { winLine } from '../js/games/tictactoe.js';
import { judge, makeDisc, POCKETS, step, S } from '../js/games/carrom.js';
import { quickest } from '../js/games/duel.js';
import { chart } from '../js/games/music.js';
import { GAMES, GROUPS } from '../js/games/index.js';
import { hockeyStep, RM, RP, VMAX } from '../js/games/hockey.js';
import { crawl, queueTurn } from '../js/games/snakes.js';
import { coverage, paint, WALL } from '../js/games/paint.js';
import { DEPTH, fourInRow, LANES } from '../js/games/connect.js';
import { BR, CAP, HOLES, roll, speedFor } from '../js/games/golf.js';
import { cached, clearStamps } from '../js/engine.js';
import { pixelRatio } from '../js/games/three-view.js';

test('the games keep their names and order', () => {
  assert.deepEqual(GAMES.map((g) => g.name), ['Survival Tile', 'Bomb Man', 'Matching País', 'Tic Tac Toe', 'Assault Survivor',
    'Musician vs Pianist', 'Italian Mafia Battle', 'Maze Runner', 'Crossy Road', 'Rhythm Hammer', 'Whirlwind Battle',
    'Mommy Attack', 'Meteor Fall', 'Duel', 'Ship Battle', 'Carrom', 'Air Hockey', 'Light Snakes', 'Paint War', 'Connect Four', 'Mini Golf',
    'Guard and Thief', 'Knife Fight', 'Fatal Siege', 'Spike Attacks',
    'Barrier', 'Checkers', 'Dots and Boxes', 'Hot Potato', 'Knife Thrower', 'Golf', 'Throw', 'Cannon Duel', 'Happy Birds', 'Bunker 1v1',
    'Ball Sumo', 'Bowling', 'Block Tower', 'Draw & Guess', 'Block Rush', 'Sea Battle', 'Liar\'s Dice', 'Lantern Deep', 'Kart Sprint', 'Island Aces', 'Iron Yard', 'Night Shift', 'Balcony Watch', 'Tick Talk', 'Glyph Duel', 'Toybox Hideout', 'Hedge Hunt']);
});

test('every game is in exactly one menu group', () => {
  assert.deepEqual(GROUPS.flatMap((g) => g.ids).sort(), GAMES.map((g) => g.id).sort());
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
  const added = ['js/net.js', 'js/games/index.js', ...readdirSync(new URL('js/shooter/', root)).map((f) => `js/shooter/${f}`)];
  for (const f of ['index.html', 'manifest.webmanifest', 'style.css', 'sw.js', 'js/main.js', ...added]) {
    assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /(src|href|url)\s*[=(:]\s*["']\/|\u2014/, f);
  }
});

test('every game has short instructions', () => {
  for (const g of GAMES) {
    assert.ok(g.help.length >= 3 && g.help.length <= 6, g.name);
    assert.ok(g.help.every((l) => l.length > 10 && l.length < 180 && !l.includes('\u2014')), g.name);
  }
});

test('light snakes buffer turns, never reverse, and crash together', () => {
  const s = { dir: 0, queue: [] };
  assert.equal(queueTurn(s, 2), false, 'no reverse');
  assert.ok(queueTurn(s, 1));
  assert.equal(queueTurn(s, 3), false, 'no reverse of the buffered turn');
  assert.ok(queueTurn(s, 2));
  assert.equal(queueTurn(s, 3), false, 'buffer holds two');
  const board = new Uint8Array(100);
  const snake = (x, y, dir) => ({ x, y, dir, queue: [] });
  assert.deepEqual(crawl(board, 10, 10, [snake(2, 5, 1), snake(4, 5, 3)]), [true, true], 'same cell');
  board[5 * 10 + 3] = 1;
  board[5 * 10 + 4] = 2;
  assert.deepEqual(crawl(board, 10, 10, [snake(3, 5, 1), snake(4, 5, 3)]), [true, true], 'head-on swap');
  assert.deepEqual(crawl(new Uint8Array(100), 10, 10, [snake(0, 0, 3), snake(5, 5, 0)]), [true, false], 'wall');
});

test('paint coverage ignores walls and contested cells keep their owner', () => {
  const cells = new Uint8Array(16);
  cells[15] = WALL;
  paint(cells, 4, [{ x: 7.5, y: 7.5, r: 5 }, null]);
  assert.deepEqual(coverage(cells), [1 / 15, 0]);
  paint(cells, 4, [{ x: 7.5, y: 7.5, r: 5 }, { x: 7.5, y: 7.5, r: 5 }]);
  assert.deepEqual(coverage(cells), [1 / 15, 0]);
  paint(cells, 4, [null, { x: 30, y: 30, r: 999 }]);
  assert.deepEqual(coverage(cells), [0, 1]);
});

test('connect four wins in every direction and a full board can be drawn', () => {
  const empty = () => Array.from({ length: LANES }, () => []);
  const put = (cells) => {
    const lanes = empty();
    for (const [l, d] of cells) lanes[l][d] = 0;
    return lanes;
  };
  for (const [dl, dd, l0, d0] of [[1, 0, 2, 1], [0, 1, 3, 2], [1, 1, 1, 0], [1, -1, 0, 4]]) {
    const cells = [0, 1, 2, 3].map((i) => [l0 + dl * i, d0 + dd * i]);
    assert.deepEqual(fourInRow(put(cells)), cells);
    assert.equal(fourInRow(put(cells.slice(1))), null);
  }
  const full = Array.from({ length: LANES }, (_, l) => Array.from({ length: DEPTH }, (_, d) => (l + (d >> 1)) % 2));
  assert.equal(fourInRow(full), null);
});

test('golf balls always come to rest and stay on the course', () => {
  for (const hole of HOLES) {
    for (let i = 0; i < 150; i++) {
      const b = { x: 180, y: 430, vx: Math.cos(i) * speedFor(1), vy: Math.sin(i) * speedFor(1) };
      let result = null;
      let t = i * 0.13;
      for (let f = 0; f < 600 && !result; f++, t += 1 / 30) {
        result = roll(b, hole, t, 1 / 30);
        assert.ok(b.x >= BR && b.x <= 360 - BR && b.y >= BR && b.y <= 480 - BR);
      }
      assert.ok(result, 'came to rest within 20s');
    }
  }
});

test('every golf hole can be finished within the stroke cap', () => {
  HOLES.forEach((hole, index) => {
    let spots = [{ x: 180, y: 430 }];
    const seen = new Set();
    let strokes = 0;
    let sunk = false;
    while (!sunk && strokes < CAP && spots.length) {
      strokes++;
      const next = [];
      for (const spot of spots) {
        for (let a = 0; a < 360 && !sunk; a += 4) {
          for (let power = 0.2; power <= 1.001 && !sunk; power += 0.1) {
            const rad = (a * Math.PI) / 180;
            const b = { ...spot, vx: Math.cos(rad) * speedFor(power), vy: Math.sin(rad) * speedFor(power) };
            let result = null;
            for (let f = 0; f < 600 && !result; f++) result = roll(b, hole, f / 30, 1 / 30);
            if (result === 'sunk') sunk = true;
            const key = `${Math.round(b.x / 40)},${Math.round(b.y / 40)}`;
            if (result === 'rest' && !seen.has(key)) { seen.add(key); next.push({ x: b.x, y: b.y }); }
          }
        }
        if (sunk) break;
      }
      spots = next;
    }
    assert.ok(sunk, `hole ${index + 1}`);
    console.log(`hole ${index + 1} finished in ${strokes}`);
  });
});

test('air hockey puck stays contained under fast mallets', () => {
  const H = 560;
  const mallet = (x, y) => ({ x, y, tx: x, ty: y, vx: 0, vy: 0 });
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const puck = { x: 15, y: H - 15, vx: 0, vy: 0 };
  const mallets = [mallet(180, 500), mallet(180, 60)];
  let goals = 0;
  for (let i = 0; i < 20000; i++) {
    for (const [p, m] of mallets.entries()) {
      // Mostly slam towards the puck, sometimes anywhere, including far outside the table.
      if (i % 7 === p) {
        const wild = rnd() < 0.4;
        m.tx = wild ? rnd() * 1000 - 300 : puck.x + (puck.x < 180 ? -40 : 40);
        m.ty = wild ? rnd() * 1400 - 400 : puck.y + (p ? -40 : 40);
      }
    }
    const scorer = hockeyStep(puck, mallets, H, 1 / 30);
    if (scorer >= 0) { goals++; Object.assign(puck, { x: 180, y: H / 2, vx: 0, vy: 0 }); continue; }
    assert.ok(puck.x >= RP && puck.x <= 360 - RP, `x ${puck.x}`);
    assert.ok(puck.y >= 0 && puck.y <= H, `y ${puck.y}`);
    assert.ok(Math.hypot(puck.vx, puck.vy) <= VMAX + 1);
    for (const m of mallets) assert.ok(Math.hypot(puck.x - m.x, puck.y - m.y) >= RP + RM - 1, 'no overlap');
  }
  assert.ok(goals > 0);
});

// A stand-in canvas: the cache only needs sizes, a transform and somewhere to scale.
const fakeGfx = (a, b = 0) => ({ canvas: { width: 4000, height: 4000 }, getTransform: () => ({ a, b, c: -b, d: a }) });
const withFakeDocument = (run) => {
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ scale() {} }) }) };
  try { run(); } finally { clearStamps(); delete globalThis.document; }
};

test('cached art is painted once per key and again at another scale', () => withFakeDocument(() => {
  let paints = 0;
  const paint = () => paints++;
  const first = cached(fakeGfx(2), 'k', 10, 10, paint);
  assert.equal(cached(fakeGfx(2), 'k', 10, 10, paint), first);
  assert.equal(cached(fakeGfx(0, 2), 'k', 10, 10, paint), first, 'rotation keeps the scale');
  assert.equal(cached(fakeGfx(-2), 'k', 10, 10, paint), first, 'so does a 180 degree turn');
  assert.equal(paints, 1);
  assert.equal(first.width, 20);
  cached(fakeGfx(3), 'k', 10, 10, paint);
  assert.equal(paints, 2);
}));

test('cached art is evicted, least recently used first, above the pixel budget', () => withFakeDocument(() => {
  let paints = 0;
  const get = (key) => cached(fakeGfx(1), key, 1000, 1500, () => paints++);
  const a = get('a');
  const b = get('b');
  get('a');
  get('c'); // 4.5M pixels: b goes
  assert.equal(b.width, 0);
  assert.equal(a.width, 1000);
  get('a');
  assert.equal(paints, 3);
  clearStamps();
  assert.equal(a.width, 0);
}));

test('3D views keep their pixel ratio when the context is turned for red', () => {
  assert.equal(pixelRatio({ a: 1.5, b: 0 }), 1.5);
  assert.equal(pixelRatio({ a: -1.5, b: 0 }), 1.5);
  assert.equal(pixelRatio({ a: 3, b: 0 }), 1.75);
  assert.equal(pixelRatio({ a: 0.5, b: 0 }), 1);
});
