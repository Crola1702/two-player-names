import { test } from 'node:test';
import assert from 'node:assert/strict';
import longgolf, { CAP, fly, ground, HOLES, launch, WIND } from '../js/games/longgolf.js';
import throwGame, * as thr from '../js/games/throw.js';
import birds, * as brd from '../js/games/birds.js';
import cannon, * as can from '../js/games/cannon.js';
import { pull, turnView } from '../js/games/ballistics.js';

const DT = 1 / 30; // the largest step the engine ever passes

test('aiming games follow the contract', () => {
  for (const def of [longgolf, throwGame, birds, cannon]) {
    for (const key of ['id', 'name', 'icon', 'rule', 'control', 'create']) assert.ok(def[key], `${def.id} ${key}`);
    assert.ok(def.help.length >= 3 && def.help.length <= 6);
    for (const line of def.help) assert.ok(line.length > 10 && line.length < 180, line);
  }
});

test('the turned view gives both players the same aim', () => {
  const shot = (p) => {
    const view = turnView(360, 600, p);
    const at = (x, y) => (p ? { id: 1, x: 360 - x, y: 600 - y } : { id: 1, x, y });
    view.down(at(100, 300));
    view.move(at(40, 360));
    return view.up(at(40, 360));
  };
  assert.deepEqual(shot(0), shot(1));
  assert.ok(shot(0).dx > 0 && shot(0).dy < 0);
  assert.equal(pull({ sx: 0, sy: 0, x: 5, y: 0 }).power, 0);
  const view = turnView(360, 600, 0);
  view.down({ id: 1, x: 100, y: 100 });
  view.move({ id: 1, x: 0, y: 200 });
  assert.equal(view.up({ id: 1, cancelled: true }), null);
});

function golfShot(hole, x, angle, power, wind) {
  const b = launch(hole, x, Math.cos(angle), Math.sin(angle), power);
  for (let t = 0; t < 15; t += DT) {
    const r = fly(b, hole, wind, DT);
    assert.ok(b.x >= 0 && b.x <= hole.len && Number.isFinite(b.y), 'stays on the course');
    if (r) return { r, x: b.x };
  }
  assert.fail(`ball never stopped from ${x} angle ${angle} power ${power}`);
}

test('golf balls always come to rest, at full power and any wind', () => {
  for (const hole of HOLES) {
    for (let x = 20; x < hole.len; x += 45) {
      if (ground(hole, x).h < 0) continue;
      for (const angle of [0.2, 0.9, 1.5, 2.6]) for (const power of [0.1, 1]) for (const wind of [-WIND, WIND]) golfShot(hole, x, angle, power, wind);
    }
  }
});

test('every golf hole can be finished within the cap in any wind', () => {
  for (const [i, hole] of HOLES.entries()) {
    for (const wind of [-WIND, 0, WIND]) {
      let x = 60;
      let strokes = 0;
      let done = false;
      while (!done && strokes < CAP) {
        let best = { d: Infinity };
        for (let angle = 0.35; angle < 1.4 && best.d > 0; angle += 0.1) {
          for (let power = 0.04; power <= 1.001; power += 0.02) {
            const res = golfShot(hole, x, angle, power, wind);
            const d = res.r === 'sunk' ? 0 : res.r === 'water' ? Infinity : Math.abs(res.x - hole.cup);
            if (d < best.d) best = { d, x: res.x };
          }
        }
        strokes++;
        done = best.d === 0;
        x = best.x;
      }
      assert.ok(done, `hole ${i + 1} wind ${wind}`);
    }
  }
});

function lobShot(item, angle, power, wind) {
  const s = thr.launch(Math.cos(angle), -Math.sin(angle), power);
  for (let t = 0; t < 10; t += DT) {
    const r = thr.lob(s, item, wind, DT);
    if (r) return { ...r, x: s.x };
  }
  assert.fail('projectile never landed');
}

test('every throw item can hit the rival in any wind, and the wall blocks', () => {
  for (const item of thr.ITEMS) {
    for (const wind of [-thr.WIND, 0, thr.WIND]) {
      let hits = 0;
      for (let angle = 0.8; angle < 1.45; angle += 0.05) {
        for (let power = 0.2; power <= 1; power += 0.02) if (lobShot(item, angle, power, wind).damage === item.dmg) hits++;
      }
      assert.ok(hits > 3, `${item.name} wind ${wind}: ${hits}`);
    }
    const flat = lobShot(item, 0.1, 1, thr.WIND);
    assert.equal(flat.damage, 0);
    assert.ok(flat.x < thr.FOE - 100, 'stopped at the wall');
  }
});

test('throw ends only on level turns, with draws', () => {
  assert.equal(thr.verdict([100, 40], 1), null);
  assert.equal(thr.verdict([0, 0], 3), -1);
  assert.equal(thr.verdict([20, 0], 3), 0);
  assert.equal(thr.verdict([60, 60], thr.ROUNDS), -1);
  assert.equal(thr.verdict([10, 30], thr.ROUNDS), 1);
});

function sling(pieces, angle, power, kind, tapAt) {
  let flock = [{ ...brd.launch(Math.cos(angle), -Math.sin(angle), power), r: kind.r }];
  let t = 0;
  let used = false;
  let tick = 0;
  let moving = true;
  while (flock.length || moving) {
    assert.ok(t < 12, 'shot settles in bounded time');
    if (!used && t >= tapAt && flock.length) { flock = brd.ability(flock[0], kind.kind); used = true; }
    tick += DT;
    moving = true;
    if (tick >= 0.09) { tick = 0; moving = brd.settle(pieces); }
    flock = flock.filter((b) => !brd.soar(b, pieces, DT));
    t += DT;
  }
}

test('bird tower stands untouched and collapses when a pillar goes', () => {
  const pieces = brd.tower();
  assert.equal(brd.settle(pieces), false);
  assert.equal(brd.score(pieces), 0);
  pieces.find((p) => p.x === 1 && p.y === 3).hp = 0;
  let ticks = 0;
  while (brd.settle(pieces)) assert.ok(++ticks < 50);
  assert.ok(brd.score(pieces) > 1, 'the roof came down');
});

test('every bird shot settles, the tower can be hit, and equal shots score equally', () => {
  for (const kind of brd.BIRDS) {
    let hits = 0;
    for (let angle = 0.1; angle < 1.4; angle += 0.1) {
      for (const power of [0.2, 0.5, 0.8, 1]) {
        for (const tapAt of [99, 0.3]) {
          const a = brd.tower();
          sling(a, angle, power, kind, tapAt);
          const b = brd.tower();
          sling(b, angle, power, kind, tapAt);
          assert.deepEqual(a, b);
          if (brd.score(a)) hits++;
        }
      }
    }
    assert.ok(hits > 10, `${kind.name}: ${hits}`);
  }
});

test('all four eggs can be broken with the shots available', () => {
  const pieces = brd.tower();
  for (let shot = 0; shot < brd.SHOTS; shot++) {
    let best = null;
    for (let angle = 0.1; angle < 1.3; angle += 0.05) {
      for (let power = 0.4; power <= 1; power += 0.05) {
        const trial = pieces.map((p) => ({ ...p }));
        sling(trial, angle, power, brd.BIRDS[shot % brd.BIRDS.length], 99);
        if (!best || brd.score(trial) > brd.score(best)) best = trial;
      }
    }
    pieces.splice(0, pieces.length, ...best);
  }
  assert.equal(pieces.filter((p) => p.kind === 'egg' && p.hp > 0).length, 0);
});

test('cannon balls never leave the sides or tunnel into obstacles', () => {
  for (const H of [360, 390, 560, 760]) {
    const map = can.arena(H);
    for (let a = -1.25; a <= 1.25; a += 0.05) {
      const balls = [0, 1].map((p) => can.muzzle({ x: p ? 30 : 250, a }, p, H));
      while (balls[0].life > 0) {
        can.stepBalls(balls, map, DT);
        for (const b of balls) {
          assert.ok(b.x >= can.R - 1 && b.x <= 360 - can.R + 1, 'inside the side walls');
          for (const [x, y, w, h] of map.walls) assert.ok(!(b.x > x && b.x < x + w && b.y > y && b.y < y + h), 'not inside a bar');
          for (const [x, y, r] of map.pegs) assert.ok(Math.hypot(b.x - x, b.y - y) > r, 'not inside a peg');
          assert.ok(Math.hypot(b.vx, b.vy) <= can.SPEED * 2 + 1);
        }
      }
    }
  }
});

test('cannon table and shots are mirrored', () => {
  const H = 500;
  const { walls, pegs } = can.arena(H);
  for (const [x, y, w, h] of walls) assert.ok(walls.some((o) => o[0] === 360 - x - w && o[1] === H - y - h));
  for (const [x, y, r] of pegs) assert.ok(pegs.some((o) => Math.abs(o[0] - (360 - x)) < 1e-9 && Math.abs(o[1] - (H - y)) < 1e-9 && o[2] === r));
  const a = [can.muzzle({ x: 100, a: 0.4 }, 0, H)];
  const b = [can.muzzle({ x: 260, a: 0.4 }, 1, H)];
  for (let i = 0; i < 60; i++) { can.stepBalls(a, { walls, pegs }, DT); can.stepBalls(b, { walls, pegs }, DT); }
  assert.ok(Math.abs(a[0].x + b[0].x - 360) < 0.01 && Math.abs(a[0].y + b[0].y - H) < 0.01);
});

test('a cannon can hit a rival anywhere on their rail, mostly by bouncing', () => {
  for (const H of [390, 560, 718]) {
    const map = can.arena(H);
    const open = new Set();
    let banked = 0;
    for (let x = 22; x <= 338; x += 40) {
      for (let a = -1.25; a <= 1.25; a += 0.05) {
        const b = can.muzzle({ x, a }, 0, H);
        const vx = b.vx;
        while (b.life > 0 && b.y > 0 && b.y < H) {
          can.stepBalls([b], map, 1 / 60);
          for (let t = 22; t <= 338; t += 40) if (Math.hypot(b.x - t, b.y - 26) < 23) { open.add(t); if (b.vx !== vx) banked++; }
        }
      }
    }
    assert.equal(open.size, 8, `H ${H}`);
    assert.ok(banked > 0);
  }
});
