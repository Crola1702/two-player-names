import { test } from 'node:test';
import assert from 'node:assert/strict';
import thiefGame, { bank, CATCH, lightReach, museum, newMatch, nextTurn, rayRect, seen, thiefOf, TURNS } from '../js/games/thief.js';
import knife, { command, duelStep, MOVES, newFighter, outcome, REACH } from '../js/games/knifefight.js';
import siege, { BEATS, deploy, newSiege, siegeStep, TYPES, UNITS } from '../js/games/siege.js';
import spikes, { inGap, makeWave, PR, SPEED, struck, SUDDEN, DASH, waveEnd } from '../js/games/spikes.js';

const games = [thiefGame, knife, siege, spikes];

/** Runs a whole game headlessly; returns [winner, seconds] or null if it never ends. */
function play(def, H, drive, limit = 600) {
  let result = null;
  const sticks = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const api = { W: 360, H, stick: (p) => sticks[p], held: () => false, status() {}, sfx() {}, shake() {}, burst() {}, end: (w) => { result ??= w; } };
  const game = def.create(api);
  for (let i = 0; i < limit * 30; i++) {
    drive(game, sticks, i);
    game.update(1 / 30);
    if (result !== null) return [result, i / 30];
  }
  return null;
}

test('help text follows the contract', () => {
  for (const g of games) {
    assert.ok(g.help.length >= 3 && g.help.length <= 6, g.name);
    assert.ok(g.help.every((l) => l.length > 10 && l.length < 180 && !l.includes('\u2014')), g.name);
  }
});

test('every game ends, idle or mashed, on short and tall screens', () => {
  for (const def of games) {
    for (const H of [360, 390, 560, 760]) {
      assert.ok(play(def, H, () => {}), `${def.id} idle ${H}`);
      const mash = (game, sticks, i) => {
        if (i % 7) return;
        for (const p of [0, 1]) {
          sticks[p] = { x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 };
          const ids = def.controls.filter((c) => c.id);
          if (ids.length) game.press?.(p, ids[Math.floor(Math.random() * ids.length)].id);
          game.down?.({ id: p, x: Math.random() * 360, y: p ? Math.random() * H / 2 : H - Math.random() * H / 2 });
        }
      };
      assert.ok(play(def, H, mash), `${def.id} mashed ${H}`);
    }
  }
});

test('guard and thief: walls, smoke, range and angle block the light', () => {
  const guard = { x: 100, y: 100, a: 0 };
  const thief = { x: 180, y: 100 };
  assert.ok(seen(guard, thief, []));
  assert.ok(!seen(guard, thief, [[130, 80, 10, 40]]), 'wall');
  assert.ok(seen(guard, thief, [[200, 80, 10, 40]]), 'wall behind the thief');
  assert.ok(!seen(guard, thief, [], [{ x: 140, y: 100, r: 20 }]), 'smoke');
  assert.ok(!seen(guard, { x: 300, y: 100 }, []), 'out of range');
  assert.ok(!seen(guard, { x: 40, y: 100 }, []), 'behind');
  assert.ok(!seen(guard, { x: 130, y: 180 }, []), 'outside the cone');
  assert.ok(seen({ ...guard, a: Math.PI }, { x: 40, y: 100 }, []), 'angle wraps');
  assert.equal(rayRect(0, 0, 1, 0, [10, -5, 5, 10]), 10);
  assert.equal(rayRect(0, 20, 1, 0, [10, -5, 5, 10]), Infinity);
  assert.equal(lightReach(guard, 0, [[130, 80, 10, 40]]), 30);
  assert.ok(CATCH > 0.2 && CATCH < 1);
});

test('guard and thief: museum is mirrored both ways', () => {
  for (const H of [360, 560]) {
    const { walls, loot } = museum(H);
    const has = (list, a) => list.some((b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6));
    for (const [x, y, w, h] of walls) {
      assert.ok(has(walls, [360 - x - w, y, w, h]) && has(walls, [x, H - y - h, w, h]));
    }
    const pts = loot.map((l) => [l.x, l.y]);
    for (const [x, y] of pts) assert.ok(has(pts, [360 - x, H - y]));
    for (const [x, y] of pts) assert.ok(!walls.some(([a, b, w, h]) => x > a - 9 && x < a + w + 9 && y > b - 9 && y < b + h + 9), `loot in wall ${x},${y} H=${H}`);
  }
});

test('guard and thief: loot and turn accounting', () => {
  const m = newMatch();
  assert.equal(TURNS % 2, 0);
  m.carried = 3;
  assert.equal(bank(m), 3);
  m.carried = 5; // caught while carrying: lost
  assert.equal(nextTurn(m), null);
  assert.equal(thiefOf(m), 1);
  assert.deepEqual([m.carried, m.scores], [0, [3, 0]]);
  m.carried = 3;
  bank(m);
  nextTurn(m);
  nextTurn(m);
  assert.equal(nextTurn(m), -1, 'equal loot is a draw');
  assert.equal(nextTurn({ turn: 3, scores: [1, 4], carried: 9 }), 1);
});

const still = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
const pair = () => [newFighter(100, 148, -1), newFighter(100, 100, 1)];
/** Runs the duel for `secs`, applying [time, player, command, stick] entries. */
function fight(script, secs = 1.5) {
  const f = pair();
  const events = [];
  let t = 0;
  const todo = [...script];
  while (t < secs) {
    while (todo.length && todo[0][0] <= t) {
      const [, p, cmd, stick = { x: 0, y: 0 }] = todo.shift();
      command(f[p], f[1 - p], cmd, stick);
    }
    events.push(...duelStep(f, still, 170, 100, 120, 1 / 60));
    t += 1 / 60;
  }
  return { f, events };
}

test('knife fight: attack, parry, dodge outcome table', () => {
  const idle = fight([[0, 0, 'attack']]);
  assert.deepEqual([idle.f[1].hp, idle.events[0].kind], [2, 'hit'], 'attack beats waiting');

  const parried = fight([[0, 0, 'attack'], [0.15, 1, 'guard']], 0.45);
  assert.deepEqual([parried.events[0].kind, parried.f[0].state, parried.f[1].hp, parried.f[1].state], ['parry', 'stun', 3, 'idle']);
  const punish = fight([[0, 0, 'attack'], [0.15, 1, 'guard'], [0.45, 1, 'attack']]);
  assert.equal(punish.f[0].hp, 2, 'a stunned attacker cannot escape the reply');

  // Waiting beats parry: the whiff outlasts a whole wind-up.
  assert.ok(MOVES.whiff[0] > MOVES.windup[0]);
  const baited = fight([[0, 1, 'guard'], [0.26, 0, 'attack']]);
  assert.equal(baited.f[1].hp, 2);

  const back = { x: 0, y: -1 };
  const dodged = fight([[0, 0, 'attack'], [0.25, 1, 'guard', back]]);
  assert.equal(dodged.f[1].hp, 3, 'dodge avoids the strike');
  for (const x of [1, -1]) {
    const caught = fight([[0, 1, 'guard', { x, y: 0 }], [0.2, 0, 'attack']]);
    assert.equal(caught.f[1].hp, 2, 'attack beats dodge recovery');
  }
  const away = fight([[0, 0, 'attack'], [0.2, 1, 'guard', { x: 1, y: 0 }]]);
  assert.equal(away.f[1].hp, 3, 'sidestep during the wind-up escapes the lunge');
});

test('knife fight: stick direction picks parry or dodge, and no commands mid-move', () => {
  const [a, b] = pair();
  command(a, b, 'guard', { x: 0, y: -1 });
  assert.equal(a.state, 'parry', 'towards the rival');
  assert.equal(command(a, b, 'attack', still[0]), false);
  command(b, a, 'guard', { x: 1, y: 0 });
  assert.equal(b.state, 'dash');
});

test('knife fight: simultaneous strikes trade, range and facing matter, no stunlock', () => {
  const both = fight([[0, 0, 'attack'], [0, 1, 'attack']]);
  assert.deepEqual(both.f.map((f) => f.hp), [2, 2]);
  const [a, b] = pair();
  Object.assign(a, { state: 'strike', fx: 0, fy: -1 });
  assert.equal(outcome(a, b), 'hit');
  assert.equal(outcome(a, { ...b, y: a.y - REACH - 1 }), null);
  assert.equal(outcome(a, { ...b, y: a.y + 30 }), null, 'behind');
  assert.equal(outcome(a, { ...b, inv: 0.3 }), 'evade');
  assert.equal(outcome({ ...a, done: true }, b), null, 'one hit per stab');
  assert.ok(0.7 > MOVES.hurt[0] + MOVES.windup[0], 'the victim can act before being hittable again');
});

const counter = Object.fromEntries(Object.entries(BEATS).map(([a, b]) => [b, a]));
/** Simple siege strategies, each deciding one deployment. */
const spam = (type, lanes) => () => { let i = 0; return (s, p) => { if (deploy(s, p, type, lanes === 1 ? 1 : i % 3)) i++; }; };
const reply = () => (s, p) => {
  const foes = s.units.filter((u) => u.p !== p).sort((a, b) => b.d - a.d);
  for (const f of foes) {
    const count = (who, type) => s.units.filter((u) => u.p === who && u.lane === f.lane && u.type === type).length;
    if (count(p, counter[f.type]) < count(1 - p, f.type)) return void deploy(s, p, counter[f.type], f.lane);
  }
  if (s.energy[p] >= 9) deploy(s, p, 'ram', Math.floor(s.t) % 3);
};
const STRATEGIES = { reply, ...Object.fromEntries(TYPES.flatMap((t) => [[`${t} mid`, spam(t, 1)], [`${t} all`, spam(t, 3)]])) };
function battle(a, b) {
  const s = newSiege();
  const brains = [a(), b()];
  for (let i = 0; s.winner === null && i < 30 * 400; i++) {
    if (i % 8 === 0) { const p = (i / 8) % 2; brains[p](s, p); }
    siegeStep(s, 1 / 30);
    assert.ok([0, 1].every((p) => s.units.filter((u) => u.p === p).length <= 8), 'unit cap');
  }
  return s;
}

test('siege: every battle ends and no single unit spam dominates', () => {
  const names = Object.keys(STRATEGIES);
  for (const a of names) {
    const lost = names.filter((b) => {
      const one = battle(STRATEGIES[a], STRATEGIES[b]);
      assert.ok(one.winner !== null && one.t < 160, `${a} v ${b}`);
      return one.winner === 1 && battle(STRATEGIES[b], STRATEGIES[a]).winner === 0;
    });
    if (a !== 'reply') assert.ok(lost.length > 0, `nothing beats ${a} from both sides`);
  }
});

test('siege: counters, costs and simultaneous gate falls', () => {
  assert.deepEqual(Object.values(BEATS).sort(), [...TYPES].sort(), 'each unit beats one and is beaten by one');
  for (const [a, b] of Object.entries(BEATS)) {
    const s = newSiege();
    s.energy = [10, 10];
    deploy(s, 0, a, 0);
    deploy(s, 1, b, 0);
    for (let i = 0; i < 900 && s.units.length === 2; i++) siegeStep(s, 1 / 30);
    assert.deepEqual(s.units.map((u) => u.p), [0], `${a} beats ${b}`);
  }
  const s = newSiege();
  assert.ok(!deploy({ ...s, energy: [1, 1] }, 0, 'runner', 0));
  assert.ok(deploy(s, 0, 'runner', 0));
  assert.equal(s.energy[0], 4 - UNITS.runner.cost);
  s.hp = [3, 3];
  s.units = [0, 1].map((p) => ({ p, type: 'runner', lane: p, d: 399.9, hp: 5 }));
  siegeStep(s, 1 / 30);
  assert.equal(s.winner, -1);
});

test('spikes: every wave before sudden death leaves a reachable gap from anywhere', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [w, h] of [[336, 336], [336, 366], [336, 536], [336, 736]]) {
    for (let n = 0; n < 60; n++) {
      const wave = makeWave(n, false, w, h, rnd);
      for (const axis of ['x', 'y']) {
        const len = axis === 'x' ? h : w;
        for (const c of wave.gaps[axis]) assert.ok(c - wave.gapW / 2 >= 0 && c + wave.gapW / 2 <= len);
        if (wave.gaps[axis].length) assert.ok(Math.abs(wave.gaps[axis][0] + wave.gaps[axis][1] - len) < 1e-6, 'symmetric');
      }
      // Walk straight to the nearest gaps before the first spikes move, then stand still.
      for (let x = PR; x <= w - PR; x += 27) {
        for (let y = PR; y <= h - PR; y += 27) {
          const to = (at, axis) => wave.gaps[axis].reduce((best, c) => (Math.abs(c - at) < Math.abs(best - at) ? c : best), Infinity);
          const goal = { x: wave.gaps.y.length ? to(x, 'y') : x, y: wave.gaps.x.length ? to(y, 'x') : y };
          assert.ok(Math.hypot(goal.x - x, goal.y - y) <= SPEED * wave.warn, `n=${n} unreachable`);
          assert.ok(wave.lines.every((l) => inGap(wave, l.axis, l.axis === 'x' ? goal.y : goal.x)));
          for (let t = wave.warn; t < waveEnd(wave, w, h); t += 0.05) assert.ok(!wave.lines.some((l) => struck(wave, l, t, goal, w, h)));
        }
      }
    }
  }
});

test('spikes: sudden death cannot be dodged with one leap, and lives decide draws', () => {
  const wave = makeWave(9, true, 336, 500);
  assert.equal(wave.gapW, 0);
  const gaps = wave.lines.map((l) => l.delay);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > DASH.time && Math.max(...gaps) < DASH.cool);
  const [winner, secs] = play(spikes, 500, () => {});
  assert.ok(winner >= -1 && secs < SUDDEN + 30);
});
