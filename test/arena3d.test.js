import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sumo, { createSumo, dash, innerRadius, R, roundResult, sumoStep, supported } from '../js/games/sumo.js';
import bowling, { AUTO, fallen, frameState, FRAMES, launch, marks, rack, rollStep, swipeThrow, total } from '../js/games/bowling.js';
import tower, { bestSlot, canPull, createTower, extract, newHold, place, pullStep, safePulls, stability, START_LEVELS, topSlots, TURN_CAP } from '../js/games/tower.js';

const IDLE = [{ x: 0, y: 0 }, { x: 0, y: 0 }];

test('sumo, bowling and tower have short instructions and no em dashes', () => {
  for (const g of [sumo, bowling, tower]) {
    assert.ok(g.help.length >= 3 && g.help.length <= 6, g.id);
    assert.ok(g.help.every((l) => l.length > 10 && l.length < 180), g.id);
  }
  for (const f of ['sumo', 'bowling', 'tower', 'three-view']) {
    assert.ok(!readFileSync(new URL(`../js/games/${f}.js`, import.meta.url), 'utf8').includes('\u2014'), f);
  }
});

test('sumo: mirrored input gives a mirrored match', () => {
  const s = createSumo();
  for (let i = 0; i < 600; i++) {
    const stick = { x: Math.sin(i / 30) * 0.6, y: -Math.cos(i / 45) };
    if (i === 100) { dash(s.balls[0], stick); dash(s.balls[1], { x: -stick.x, y: -stick.y }); }
    sumoStep(s, [stick, { x: -stick.x, y: -stick.y }], 1 / 60);
    const [a, b] = s.balls;
    assert.ok(Math.abs(a.x + b.x) < 1e-9 && Math.abs(a.z + b.z) < 1e-9, `step ${i}`);
    assert.equal(a.out, b.out);
  }
});

test('sumo: balls stay on until they cross an edge, then fall', () => {
  const s = createSumo();
  for (let i = 0; i < 300; i++) sumoStep(s, IDLE, 1 / 60);
  assert.equal(roundResult(s), null);
  for (let i = 0; i < 240; i++) sumoStep(s, [{ x: 0, y: 1 }, IDLE[1]], 1 / 60);
  assert.ok(s.balls[0].out && s.balls[0].y < -1);
  assert.equal(roundResult(s), 1);
});

test('sumo: pieces break in opposite pairs, the middle shrinks and every round ends', () => {
  const s = createSumo([0, 1, 2, 3]);
  const at = (angle) => supported(s, Math.cos(angle) * 4, Math.sin(angle) * 4);
  s.t = 7.9;
  assert.ok(at(0.3) && at(0.3 + Math.PI));
  s.t = 8.1;
  assert.ok(!at(0.3) && !at(0.3 + Math.PI) && at(1.2));
  s.t = 30;
  assert.ok(innerRadius(s) < 2 && !supported(s, R - 0.5, 0));
  for (let k = 0; k < 20; k++) {
    const m = createSumo();
    let steps = 0;
    while (roundResult(m) === null) {
      sumoStep(m, IDLE, 1 / 30);
      assert.ok(++steps <= 46 * 30, 'round never ended');
    }
  }
});

test('bowling: scoring', () => {
  const strikes = [[10], [10], [10], [10], [10, 10, 10]];
  assert.equal(total(strikes), 30 * FRAMES);
  assert.equal(marks(strikes[4]), 'X X X');
  assert.equal(total([[5, 5], [5, 5], [5, 5], [5, 5], [5, 5, 5]]), 75);
  assert.equal(total([[10], [3, 4], [0, 0], [0, 0], [0, 0]]), 24);
  assert.equal(total([[6, 4], [3, 0], [0, 0], [0, 0], [0, 0]]), 16);
  assert.equal(total([[0, 0], [0, 0], [0, 0], [10], [7, 2]]), 28);
  assert.equal(marks([0, 10]), '- /');
  assert.equal(marks([10, 7, 3]), 'X 7 /');
});

test('bowling: the last frame gives the right bonus balls on the right rack', () => {
  assert.deepEqual(frameState([10], false), { done: true, fresh: false });
  assert.deepEqual(frameState([3, 4], true), { done: true, fresh: true });
  assert.deepEqual(frameState([3, 7], true), { done: false, fresh: true });
  assert.deepEqual(frameState([10], true), { done: false, fresh: true });
  assert.deepEqual(frameState([10, 4], true), { done: false, fresh: false });
  assert.deepEqual(frameState([10, 10], true), { done: false, fresh: true });
  assert.equal(frameState([10, 10, 10], true).done, true);
});

const roll = (how, dt = 1 / 60) => {
  const shot = launch(rack(), how);
  let n = 0;
  while (!rollStep(shot, dt)) assert.ok(++n < 9 / dt, 'never settled');
  return shot;
};
const strikeRate = (spin, offset) => {
  let strikes = 0;
  let n = 0;
  for (const speed of [5, 5.5, 6, 6.5, 7]) {
    for (let k = -3; k <= 3; k++) {
      for (const angle of [-0.002, 0, 0.002]) {
        n++;
        if (fallen(roll({ x: offset + k * 0.01, angle, speed, spin })) === 10) strikes++;
      }
    }
  }
  return strikes / n;
};

test('bowling: every throw settles, gutters miss, the same throw gives the same pins', () => {
  for (let x = -0.4; x <= 0.4; x += 0.1) for (const spin of [-1, 0, 1]) for (const speed of [4.5, 8]) roll({ x, angle: 0.03, speed, spin });
  assert.equal(fallen(roll({ x: 0.4, angle: 0.05, speed: 6, spin: 0 })), 0);
  assert.ok(fallen(roll(AUTO)) > 0);
  assert.equal(fallen(roll(AUTO)), fallen(roll(AUTO)));
});

test('bowling: dead centre rarely strikes, the pocket does better and a hook better still', () => {
  const centre = strikeRate(0, 0);
  const pocket = strikeRate(0, 0.09);
  const hook = strikeRate(1, 0.1);
  assert.ok(centre < 0.45, `centre ${centre}`);
  assert.ok(pocket > centre + 0.1, `pocket ${pocket}`);
  assert.ok(hook > pocket + 0.05 && hook < 0.9, `hook ${hook}`);
});

test('bowling: swipes', () => {
  const line = (bow) => Array.from({ length: 11 }, (_, i) => ({ x: 180 + Math.sin((i / 10) * Math.PI) * bow, y: 500 - i * 25, t: i * 20 }));
  assert.equal(swipeThrow(line(0)).spin, 0);
  assert.equal(swipeThrow(line(60)).spin, 1);
  assert.equal(swipeThrow(line(-60)).spin, -1);
  assert.equal(swipeThrow([{ x: 0, y: 0, t: 0 }, { x: 0, y: 30, t: 100 }]), null);
});

const full = () => createTower(() => 0.5);
const without = (...cells) => {
  const t = full();
  for (const [i, k] of cells) t.levels[i][k] = null;
  return t;
};

test('tower: support and centre of mass', () => {
  assert.ok(stability(full()).margin > 1);
  assert.ok(stability(without([3, 0])).margin > 0.4, 'one side gone');
  assert.ok(stability(without([3, 1])).margin > 1, 'middle gone, the sides still bridge');
  assert.ok(Math.abs(stability(without([3, 0], [3, 2])).margin - 0.5) < 1e-9, 'lone middle block');
  const falls = stability(without([3, 0], [3, 1]));
  assert.ok(falls.margin < 0 && falls.level === 3 && falls.side === -1);
  assert.ok(stability(without([3, 0], [3, 1], [3, 2])).margin < 0, 'empty level');
  assert.ok(!canPull(full(), START_LEVELS - 1, 0) && canPull(full(), START_LEVELS - 2, 0));
});

test('tower: placing on top opens a level and locks the two below it', () => {
  const t = full();
  const hold = newHold(2, 0, 1);
  place(t, extract(t, hold), 1);
  assert.equal(t.levels.length, START_LEVELS + 1);
  assert.deepEqual(topSlots(t), { level: START_LEVELS, free: [0, 2] });
  assert.ok(!canPull(t, START_LEVELS - 1, 0) && canPull(t, START_LEVELS - 2, 0));
});

const pull = (t, i, k, seconds) => {
  const hold = newHold(i, k, 1);
  const dt = 1 / 60;
  for (let n = 1; hold.p < 1; n++) if (pullStep(t, hold, n * (dt / seconds), 0, dt)) return 'fell';
  return extract(t, hold);
};

test('tower: a slow pull is safe, a yank on a tight block on a thin level is not, and it repeats', () => {
  const tight = () => createTower(() => 0.99);
  const thin = () => { const t = tight(); t.levels[3][0] = null; return t; };
  for (let n = 0; n < 2; n++) {
    assert.notEqual(pull(tight(), 3, 0, 2), 'fell');
    assert.notEqual(pull(thin(), 3, 2, 2), 'fell');
    assert.equal(pull(thin(), 3, 2, 0.02), 'fell');
    assert.equal(pull(without([3, 0]), 3, 1, 5), 'fell', 'no support left, however gentle');
  }
});

test('tower: the safest moves alone always end the game', () => {
  for (let game = 0; game < 30; game++) {
    const t = createTower();
    let turns = 0;
    while (turns < TURN_CAP) {
      const [best] = safePulls(t);
      if (!best) break;
      const block = extract(t, newHold(best.i, best.k, 1));
      place(t, block, bestSlot(t, block));
      turns++;
      assert.ok(stability(t).margin > 0, 'the automatic move keeps the tower up');
    }
    assert.ok(turns > 10 && turns <= TURN_CAP);
  }
});

test('all three end in a fair draw when 3D cannot start', async () => {
  for (const g of [sumo, bowling, tower]) {
    let result = null;
    const api = { W: 360, H: 500, stick: () => ({ x: 0, y: 0 }), status() {}, sfx() {}, shake() {}, end: (winner, detail) => { result ||= { winner, detail }; } };
    const game = g.create(api); // node has no WebGL
    for (let i = 0; i < 2000 && !result; i++) {
      game.update(1 / 30);
      await new Promise(setImmediate);
    }
    assert.equal(result?.winner, -1, g.id);
    assert.match(result.detail, /3D is not available/);
  }
});
