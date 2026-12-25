import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import menu from '../js/dungeon/index.js';
import { decide } from '../js/dungeon/ai.js';
import { ABILITIES, BOSSES, CLASSES, ENEMIES, H, W } from '../js/dungeon/data.js';
import { BUDGET, connected, costOf, duelMap, dungeonFight, FIGHTS, readCode, rewardsFor, showCode, stream } from '../js/dungeon/gen.js';
import {
  active, attackInfo, attackRoll, chanceOf, createBattle, dist, idx, makeUnit, preview, step,
} from '../js/dungeon/rules.js';
import { choose, loadRun, newDuel, newRun, offers, parseSave, party, SAVE_KEY, saveRun, settle } from '../js/dungeon/run.js';

const KINDS = Object.keys(CLASSES);
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const code = (i) => `T${ALPHABET[i % 32]}${ALPHABET[(i >> 5) % 32]}${ALPHABET[(i >> 10) % 32]}AA`;

/** A flat battle where the unit listed first acts. units: [type, side, x, y]. */
function arena(units, tiles = {}, extra = {}) {
  const map = Array.from({ length: W * H }, () => ({}));
  for (const [key, t] of Object.entries(tiles)) {
    const [x, y] = key.split(',').map(Number);
    map[idx(x, y)] = t;
  }
  const list = units.map(([type, side, x, y], i) => makeUnit(i, type, { side, owner: CLASSES[type] ? side : null, x, y }));
  const { state } = createBattle({ tiles: map, units: list, seed: 7, ...extra });
  state.turn = state.order.indexOf(0);
  Object.assign(state, { move: state.units[0].speed, moved: false, acted: false, bonus: false });
  return state;
}
const use = (s, a, x, y) => {
  const r = step(s, { t: 'use', a, x, y });
  assert.ok(r, `${a} on ${x},${y} should be allowed`);
  return r;
};
/** Tries dice seeds until the events match. */
function until(s, action, match) {
  for (let seed = 1; seed < 500; seed++) {
    const r = step({ ...s, rng: seed }, action);
    if (match(r)) return r;
  }
  throw new Error('no seed matched');
}
const hits = (r) => r.events.some((e) => e.e === 'roll' && e.hit);

test('the shown hit chance equals the measured frequency, with advantage and disadvantage', () => {
  assert.equal(chanceOf(11, 0), 0.5);
  assert.equal(chanceOf(11, 1), 0.75);
  assert.equal(chanceOf(11, -1), 0.25);
  const flat = arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]]);
  const high = arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]], { '3,5': { z: 1 } });
  const low = arena([['prowler', 0, 3, 7], ['brute', 1, 3, 4]], { '3,4': { z: 1 } });
  for (const [s, adv] of [[flat, 0], [high, 1], [low, -1]]) {
    const info = attackInfo(s, s.units[0], adv < 0 ? 'knife' : 'hack', s.units[1]);
    assert.equal(info.adv, adv);
    const dice = { rng: 99 };
    let hit = 0;
    let crit = 0;
    const n = 60000;
    for (let i = 0; i < n; i++) {
      const r = attackRoll(dice, info);
      hit += r.hit;
      crit += r.crit;
    }
    assert.ok(Math.abs(hit / n - info.chance) < 0.008, `hit ${hit / n} vs ${info.chance}`);
    assert.ok(Math.abs(crit / n - info.crit) < 0.005, `crit ${crit / n} vs ${info.crit}`);
  }
});

test('flanking, cover and darkness show up in the numbers', () => {
  const flank = arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4], ['prowler', 0, 3, 3]]);
  assert.deepEqual(attackInfo(flank, flank.units[0], 'hack', flank.units[1]).plus, ['flanking']);
  const cover = arena([['prowler', 0, 3, 7], ['brute', 1, 3, 4]], { '3,5': { o: 'crate' } });
  assert.equal(attackInfo(cover, cover.units[0], 'knife', cover.units[1]).def, ENEMIES.brute.def + 2);
  const dark = arena([['prowler', 0, 3, 7], ['brute', 1, 3, 4]], {}, { twist: 'dark' });
  assert.deepEqual(attackInfo(dark, dark.units[0], 'knife', dark.units[1]).minus, ['darkness']);
});

test('a fumble misses, a natural twenty doubles the dice', () => {
  const s = arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]]);
  const attack = { t: 'use', a: 'hack', x: 3, y: 4 };
  const roll = (r) => r.events.find((e) => e.e === 'roll');
  const fumble = until(s, attack, (r) => roll(r).pick === 1);
  assert.equal(roll(fumble).hit, false);
  assert.equal(fumble.state.units[1].hp, s.units[1].hp);
  const damage = (r) => r.events.find((e) => e.e === 'dmg').n;
  const crit = until(s, attack, (r) => roll(r).crit && damage(r) > 11);
  assert.equal(roll(crit).pick, 20);
  assert.equal(until(s, attack, (r) => roll(r).hit && !roll(r).crit && damage(r) === 11).state.units[1].hp, s.units[1].hp - 11);
});

test('push: walls hurt, ledges hurt, pits take foes but only wound heroes', () => {
  const push = { t: 'use', a: 'shove', x: 3, y: 4 };
  const open = until(arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]]), push, hits).state;
  assert.deepEqual([open.units[1].x, open.units[1].y, open.units[1].hp], [3, 2, 22]);
  const wall = until(arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]], { '3,3': { k: 'wall' } }), push, hits).state;
  assert.ok(wall.units[1].y === 4 && wall.units[1].hp < 22);
  const ledge = until(arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]], { '3,5': { z: 1 }, '3,4': { z: 1 } }), push, hits).state;
  assert.ok(ledge.units[1].y === 2 && ledge.units[1].hp < 22);
  const pit = until(arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4], ['gnasher', 1, 0, 0]], { '3,3': { k: 'pit' } }), push, hits).state;
  assert.equal(pit.units[1].dead, true);
  const hero = arena([['brute', 1, 3, 5], ['bulwark', 0, 3, 4], ['prowler', 0, 0, 9]], { '3,3': { k: 'pit' } });
  const r = until(hero, { t: 'use', a: 'bash', x: 3, y: 4 }, hits).state.units[1];
  assert.ok(!r.dead && r.y === 4 && r.hp < r.max);
  const boss = until(arena([['bulwark', 0, 3, 5], ['warden', 1, 3, 4]], { '3,3': { k: 'pit' } }), push, hits).state;
  assert.equal(boss.units[1].dead, false);
});

test('barrels chain, oil burns along and lightning runs through water', () => {
  const s = arena([['sparkwright', 0, 3, 8], ['brute', 1, 2, 3], ['brute', 1, 5, 3]],
    { '3,3': { o: 'barrel' }, '4,3': { o: 'barrel' }, '2,4': { s: 'oil' }, '1,4': { s: 'oil' }, '1,5': { s: 'oil' } });
  const before = preview(s, 'bolt', 3, 3);
  assert.ok(before.notes.includes('Barrel explodes'));
  const { state, events } = use(s, 'bolt', 3, 3);
  assert.equal(events.filter((e) => e.e === 'explode').length, 2);
  assert.ok([4, 5].every((y) => state.tiles[idx(1, y)].s === 'fire'), 'fire spreads beyond the blast');
  assert.ok(state.units[1].hp < 22 && state.units[2].hp < 22);

  const wet = arena([['sparkwright', 0, 3, 8], ['brute', 1, 3, 4], ['brute', 1, 5, 4]],
    { '3,4': { s: 'water' }, '4,4': { s: 'water' }, '5,4': { s: 'water' } });
  const zap = until(wet, { t: 'use', a: 'arc', x: 3, y: 4 }, hits);
  assert.ok(zap.events.some((e) => e.e === 'zap'));
  assert.ok(zap.state.units[2].hp < 22, 'the wet neighbour is hit too');
  assert.ok(zap.events.some((e) => e.e === 'status' && e.id === 2 && e.s === 'stun'));
});

test('downed heroes can be helped up, and die if nobody comes in time', () => {
  const s = arena([['bulwark', 0, 3, 5], ['prowler', 0, 3, 4], ['brute', 1, 7, 0]]);
  Object.assign(s.units[1], { hp: 0, down: 3 });
  const up = use(s, 'aid', 3, 4).state.units[1];
  assert.equal(up.down, null);
  assert.equal(up.hp, Math.round(up.max * 0.3));
  let t = s;
  for (let i = 0; i < 40 && !t.units[1].dead; i++) t = step(t, { t: 'end' }).state;
  assert.equal(t.units[1].dead, true);
  assert.ok(t.round >= 3, 'it takes three of their turns');
});

test('leaving a foe gives it one free swing, and hiding avoids it', () => {
  const s = arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]]);
  const r = step(s, { t: 'move', x: 3, y: 7 });
  assert.equal(r.events.filter((e) => e.e === 'opportunity').length, 1);
  assert.equal(r.events.filter((e) => e.e === 'roll').length, 1);
  const hidden = arena([['prowler', 0, 3, 5], ['brute', 1, 3, 4]]);
  const faded = use(hidden, 'vanish', 3, 5).state;
  assert.equal(step(faded, { t: 'move', x: 3, y: 7 }).events.some((e) => e.e === 'opportunity'), false);
});

test('conditions: stun skips a turn, burning hurts, slow halves movement, blessing helps', () => {
  const base = arena([['bulwark', 0, 3, 8], ['brute', 1, 3, 1]]);
  base.order = [0, 1];
  base.turn = 0;
  const next = (st) => {
    const s = { ...base, units: base.units.map((u) => ({ ...u, st: u.id === 1 ? st : {} })) };
    return step(s, { t: 'end' });
  };
  assert.equal(active(next({ stun: 1 }).state).id, 0, 'the stunned foe is skipped');
  assert.ok(next({ burn: 2 }).state.units[1].hp < 22);
  assert.equal(next({ slow: 1 }).state.move, 2);
  const blessed = arena([['bulwark', 0, 3, 5], ['brute', 1, 3, 4]]);
  const plain = attackInfo(blessed, blessed.units[0], 'hack', blessed.units[1]).bonus;
  blessed.units[0].st.bless = 3;
  assert.equal(attackInfo(blessed, blessed.units[0], 'hack', blessed.units[1]).bonus, plain + 2);
});

test('illegal actions are refused and the state is never changed in place', () => {
  const s = arena([['bulwark', 0, 3, 8], ['brute', 1, 3, 1]]);
  const copy = JSON.stringify(s);
  assert.equal(step(s, { t: 'use', a: 'hack', x: 3, y: 1 }), null);
  assert.equal(step(s, { t: 'use', a: 'bloom', x: 3, y: 1 }), null);
  assert.equal(step(s, { t: 'move', x: 3, y: 1 }), null);
  assert.equal(step(s, { t: 'nope' }), null);
  step(s, { t: 'move', x: 3, y: 6 });
  assert.equal(JSON.stringify(s), copy);
});

/** Lets the game's AI play both sides to the end. */
function fight(state) {
  for (let n = 0; n < 1500; n++) {
    if (state.over) return state;
    const action = decide(state);
    const r = step(state, action);
    assert.ok(r, `the AI chose an illegal action ${JSON.stringify(action)}`);
    state = r.state;
  }
  throw new Error('the fight never ended');
}

test('the same seed and actions give the same state', () => {
  const play = () => {
    const run = newRun('SAME22', [['bulwark', 'prowler'], ['sparkwright', 'lampkeeper']]);
    return JSON.stringify(fight(run.battle));
  };
  assert.equal(play(), play());
});

test('codes can be typed loosely and bad ones are refused', () => {
  assert.equal(readCode(' k7q-f2m '), 'K7QF2M');
  assert.equal(showCode('K7QF2M'), 'K7Q-F2M');
  assert.equal(readCode('K7Q'), null);
  assert.equal(readCode('O0I1ll'), null);
});

test('generator: connected maps, safe fair spawns and a growing budget over 600 seeds', () => {
  const bosses = new Set();
  const spent = [0, 0, 0, 0, 0];
  for (let i = 0; i < 600; i++) {
    for (let f = 0; f < FIGHTS; f++) {
      const g = dungeonFight(code(i), f);
      assert.ok(connected(g.tiles), `connected ${code(i)} ${f}`);
      const everyone = [...g.heroes, ...g.enemies, ...g.pending];
      assert.equal(new Set(everyone.map((u) => idx(u.x, u.y))).size, everyone.length, 'nobody shares a tile');
      for (const u of everyone) {
        const t = g.tiles[idx(u.x, u.y)];
        assert.ok(t.k === 'floor' && !t.o && !t.s, 'no spawn on a hazard');
      }
      for (const h of g.heroes) {
        assert.ok(g.enemies.every((e) => dist(e, h) >= 6), 'no instant death');
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) {
          const t = g.tiles[idx(h.x + dx, h.y + dy)];
          assert.ok(t.k !== 'pit' && t.o !== 'barrel', 'no hazard beside a hero');
        }
      }
      const boss = g.enemies.filter((e) => ENEMIES[e.type].boss);
      assert.equal(boss.length, f === FIGHTS - 1 ? 1 : 0);
      if (boss.length) bosses.add(boss[0].type);
      const cost = g.enemies.filter((e) => !ENEMIES[e.type].boss).reduce((n, e) => n + costOf(e), 0);
      assert.ok(cost <= BUDGET[f] && cost >= BUDGET[f] - 5, `budget ${cost} in fight ${f}`);
      spent[f] += cost;
      if (g.twist === 'shrine') assert.ok(g.tiles.some((t) => t.o === 'shrine'));
    }
  }
  assert.deepEqual([...bosses].sort(), [...BOSSES].sort());
  assert.ok(spent[0] < spent[1] && spent[1] < spent[2] && spent[2] < spent[3]);
});

test('duel maps are point symmetric and connected over 600 seeds', () => {
  for (let i = 0; i < 600; i++) {
    const m = duelMap(code(i));
    assert.ok(connected(m.tiles));
    for (let n = 0; n < W * H; n++) assert.deepEqual(m.tiles[n], m.tiles[W * H - 1 - n]);
    m.spawns[0].forEach((p, k) => {
      assert.deepEqual(m.spawns[1][k], { x: W - 1 - p.x, y: H - 1 - p.y });
      assert.ok(m.spawns[1].every((q) => dist(p, q) >= 6));
    });
  }
});

test('rewards: three cards per player, for their own heroes, the same for the same seed', () => {
  const heroes = party('REW222', [['bulwark', 'prowler'], ['sparkwright', 'lampkeeper']]);
  for (let f = 0; f < 4; f++) {
    for (const p of [0, 1]) {
      const cards = rewardsFor('REW222', f, p, heroes);
      assert.equal(cards.length, 3);
      assert.ok(cards.every((c) => heroes[c.hero].owner === p && c.title && c.text));
      assert.deepEqual(rewardsFor('REW222', f, p, heroes), cards);
    }
  }
});

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), data };
}

test('a run survives saving and loading, mid fight and at the reward screen', () => {
  const store = memory();
  const run = newRun('SAVE22', [['bulwark', 'lampkeeper'], ['prowler', 'sparkwright']]);
  for (let i = 0; i < 12; i++) run.battle = step(run.battle, decide(run.battle)).state;
  saveRun(run, store);
  const loaded = loadRun(store);
  assert.deepEqual(loaded, JSON.parse(JSON.stringify(run)));
  assert.equal(JSON.stringify(fight(loaded.battle)), JSON.stringify(fight(run.battle)));
  run.battle = fight(run.battle);
  settle(run);
  assert.equal(run.phase, 'reward');
  saveRun(run, store);
  assert.deepEqual(offers(loadRun(store), 0), offers(run, 0));
  assert.deepEqual(choose(run, 0, 0), []);
  assert.equal(choose(run, 0, 1), null, 'one pick each');
  assert.ok(choose(run, 1, 2));
  assert.equal(run.fight, 1);
  run.phase = 'won';
  saveRun(run, store);
  assert.equal(store.data.size, 0, 'a finished run is cleared');
});

test('corrupt or tampered saves are ignored', () => {
  const run = newRun('BAD222', [['bulwark', 'lampkeeper'], ['prowler', 'sparkwright']]);
  const broken = (change) => {
    const copy = JSON.parse(JSON.stringify(run));
    change(copy);
    return parseSave(JSON.stringify(copy));
  };
  assert.ok(broken(() => {}));
  for (const change of [
    (r) => { r.v = 99; }, (r) => { r.fight = 7; }, (r) => { r.code = '<img>'; }, (r) => { r.heroes.pop(); },
    (r) => { r.heroes[0].cls = 'constructor'; }, (r) => { r.battle.tiles.pop(); }, (r) => { r.battle.units[0].abil = ['__proto__']; },
    (r) => { r.battle.units[1].x = 99; }, (r) => { r.battle.turn = -3; }, (r) => { r.battle.twist = 'x'; }, (r) => { r.battle = null; },
  ]) assert.equal(broken(change), null, change.toString());
  for (const text of ['', 'null', '{', '[1]', '"x"']) assert.equal(parseSave(text), null);
  assert.equal(loadRun({ getItem: () => { throw new Error('blocked'); } }), null);
  saveRun(run, { setItem: () => { throw new Error('full'); } });
  assert.equal(SAVE_KEY, 'two-player-names:dungeon');
});

test('every fight ends, on random maps, bosses and twists', () => {
  const dice = stream('termination');
  for (let i = 0; i < 40; i++) {
    const run = newRun(code(2000 + i), [[KINDS[i % 4], KINDS[(i + 1) % 4]], [KINDS[(i + 2) % 4], KINDS[(i + 3) % 4]]]);
    run.fight = i % FIGHTS;
    const g = dungeonFight(run.code, run.fight);
    const units = [...run.battle.units.slice(0, 4), ...g.enemies.map((e, k) => makeUnit(4 + k, e.type, { side: 1, x: e.x, y: e.y, traits: e.traits }))];
    const s = fight(createBattle({ tiles: g.tiles, units, twist: g.twist, pending: g.pending, seed: dice.rng + i }).state);
    assert.ok(s.round <= s.hard + 1);
  }
  // Two sides that cannot reach each other are still finished off by the closing floor.
  const tiles = {};
  for (let x = 0; x < W; x++) tiles[`${x},5`] = { k: 'wall' };
  const apart = arena([['bulwark', 0, 3, 8], ['brute', 1, 3, 1]], tiles);
  assert.ok(fight(apart).over);
});

test('balance: a sensible party wins the dungeon 50 to 75% of the time, with every pair of classes viable', () => {
  let wins = 0;
  let total = 0;
  for (let a = 0; a < 4; a++) {
    for (let b = a + 1; b < 4; b++) {
      const pair = [KINDS[a], KINDS[b]];
      let won = 0;
      const n = 30;
      for (let i = 0; i < n; i++) {
        const run = newRun(code(i + (a * 4 + b) * 97), [pair, pair]);
        while (run.phase !== 'won' && run.phase !== 'lost') {
          run.battle = fight(run.battle);
          settle(run);
          if (run.phase === 'reward') for (const p of [0, 1]) choose(run, p, i % 3);
        }
        if (run.phase === 'won') won++;
      }
      assert.ok(won / n >= 0.35, `${pair.join(' + ')} wins only ${won} of ${n}`);
      wins += won;
      total += n;
    }
  }
  assert.ok(wins / total >= 0.5 && wins / total <= 0.75, `dungeon win rate ${wins / total}`);
});

test('balance: in a duel with equal teams neither side and neither order of play is favoured', () => {
  let blue = 0;
  let first = 0;
  let decided = 0;
  for (let i = 0; i < 400; i++) {
    const team = [KINDS[i % 4], KINDS[(i >> 2) % 4], KINDS[(i >> 4) % 4]];
    const duel = newDuel(code(i), [team, team]);
    const s = fight(duel.state);
    if (s.over.winner === -1) continue;
    decided++;
    if (s.over.winner === 0) blue++;
    if (s.over.winner === duel.state.first) first++;
  }
  assert.ok(decided > 350);
  assert.ok(blue / decided > 0.45 && blue / decided < 0.55, `blue ${blue / decided}`);
  assert.ok(first / decided > 0.45 && first / decided < 0.55, `first ${first / decided}`);
});

test('every ability is described and the menu entry has short instructions without em dashes', () => {
  for (const c of Object.values(CLASSES)) assert.ok(c.abil.length === 4 && c.abil.every((a) => ABILITIES[a].text));
  for (const e of Object.values(ENEMIES)) assert.ok(e.abil.every((a) => ABILITIES[a]));
  assert.ok(menu.help.length >= 3 && menu.help.length <= 6);
  assert.ok(menu.help.every((l) => l.length > 10 && l.length < 180));
  const dir = new URL('../js/dungeon/', import.meta.url);
  for (const f of readdirSync(dir)) assert.ok(!readFileSync(new URL(f, dir), 'utf8').includes('\u2014'), f);
});
