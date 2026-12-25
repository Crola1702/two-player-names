import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIRE, ICE, recognise, SHIELD, STORM, toLocal, WAVE } from '../js/wizards/glyph.js';
import * as W from '../js/wizards/sim.js';
import { createBot } from '../js/wizards/bot.js';
import def from '../js/wizards/index.js';
import { createGuest, createHost, DT, sanitize } from '../js/duo3d-sync.js';
import { MAX_MESSAGE } from '../js/net.js';

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const NAMES = ['none', 'fire', 'ice', 'shield', 'storm', 'wave'];

// Ideal shapes in a unit box, y down. Each is a list of corners.
const SHAPES = {
  [FIRE]: () => [[0, 1], [0, 0]],
  [WAVE]: (r) => (r() < 0.5 ? [[0, 0], [1, 0]] : [[1, 0], [0, 0]]),
  [ICE]: (r) => {
    const tip = 0.35 + r() * 0.3;
    const v = [[0, r() * 0.2], [tip, 1], [1, r() * 0.2]];
    return r() < 0.5 ? v : v.reverse();
  },
  [STORM]: (r) => {
    const z = [
      [[0, 0], [1, 0], [0, 1], [1, 1]], // Z
      [[0.7, 0], [0.1, 0.55], [0.85, 0.45], [0.25, 1]], // bolt
      [[0, 0.8], [0.33, 0], [0.66, 0.8], [1, 0]], // N shaped teeth
      [[0, 0], [0.25, 0.7], [0.5, 0], [0.75, 0.7], [1, 0]], // W
    ][Math.floor(r() * 4)];
    return r() < 0.3 ? z.slice().reverse() : z;
  },
  [SHIELD]: (r) => {
    const start = r() * 7;
    const way = r() < 0.5 ? -1 : 1;
    const sweep = 5.6 + r() * 1.6; // from a little open to overshooting
    return Array.from({ length: 30 }, (_, i) => {
      const a = start + (way * sweep * i) / 29;
      return [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5];
    });
  },
};

/** A sloppy thumb: random size, squash, tilt, speed, jitter, wobble and a hook at the ends. */
function stroke(shape, r) {
  const gauss = () => (r() + r() + r() - 1.5) * 0.67;
  const size = 70 + r() * 230;
  const sx = 0.7 + r() * 0.6;
  const sy = 0.7 + r() * 0.6;
  const tilt = (r() - 0.5) * 0.42;
  const corners = SHAPES[shape](r).map(([x, y]) => [(x - 0.5 + (shape === SHIELD ? 0 : gauss() * 0.08)) * size * sx, (y - 0.5 + (shape === SHIELD ? 0 : gauss() * 0.08)) * size * sy]);
  const points = [];
  const bow = gauss() * 0.07 * size;
  const wobble = [r() * 7, 0.01 + r() * 0.02];
  let t = 0;
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1];
    const [bx, by] = corners[i];
    const d = Math.hypot(bx - ax, by - ay) || 1;
    let s = 0;
    while (s < 1) {
      const bend = shape === SHIELD ? 0 : Math.sin(s * Math.PI) * bow;
      const shake = Math.sin((t += 0.6) * 0.9 + wobble[0]) * wobble[1] * size;
      const nx = -(by - ay) / d;
      const ny = (bx - ax) / d;
      points.push([ax + (bx - ax) * s + nx * (bend + shake) + gauss() * 2.5, ay + (by - ay) * s + ny * (bend + shake) + gauss() * 2.5]);
      s += (4 + r() * 16) / d; // uneven speed
    }
  }
  points.push(corners.at(-1));
  if (r() < 0.3) { // lift-off flick
    const [x, y] = points.at(-1);
    points.push([x + gauss() * 0.14 * size, y + gauss() * 0.14 * size]);
  }
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return points.map(([x, y]) => ({ x: 400 + x * cos - y * sin, y: 200 + x * sin + y * cos }));
}

test('each glyph is recognised from sloppy strokes, and rarely taken for another', (t) => {
  const r = seeded(11);
  const n = 1000;
  const table = [FIRE, ICE, SHIELD, STORM, WAVE].map((shape) => {
    const got = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) got[recognise(stroke(shape, r))]++;
    t.diagnostic(`${NAMES[shape]}: ${got.map((c, k) => `${NAMES[k]} ${(c / n * 100).toFixed(1)}%`).join(', ')}`);
    return { shape, got };
  });
  for (const { shape, got } of table) {
    assert.ok(got[shape] / n > 0.95, `${NAMES[shape]} ${got}`);
    assert.ok((n - got[shape] - got[0]) / n < 0.02, `${NAMES[shape]} cast as another spell ${got}`);
  }
});

test('taps, swipes down, diagonals and scribbles fizzle', () => {
  const line = (ax, ay, bx, by) => Array.from({ length: 12 }, (_, i) => ({ x: ax + ((bx - ax) * i) / 11, y: ay + ((by - ay) * i) / 11 }));
  assert.equal(recognise([]), 0);
  assert.equal(recognise([{ x: 1, y: 1 }]), 0);
  assert.equal(recognise(line(10, 10, 20, 20)), 0);
  assert.equal(recognise(line(100, 100, 100, 300)), 0, 'down');
  assert.equal(recognise(line(100, 300, 300, 100)), 0, 'diagonal');
  assert.equal(recognise([...line(0, 200, 100, 0), ...line(100, 0, 200, 200)]), 0, 'a caret is not a V');
  const r = seeded(5);
  let cast = 0;
  for (let i = 0; i < 500; i++) if (recognise(Array.from({ length: 12 }, () => ({ x: r() * 300, y: r() * 300 })))) cast++;
  assert.ok(cast < 75, `${cast} of 500 random scribbles cast something`);
});

test('a screen drawn a quarter turn gives the same shapes', () => {
  const rect = { left: 0, top: 0, right: 390, bottom: 844 };
  // Where a local point lands on the glass when the element is rotated 90 degrees clockwise.
  const glass = (p) => ({ cx: rect.right - p.y, cy: rect.top + p.x });
  const r = seeded(3);
  for (const shape of [FIRE, ICE, SHIELD, STORM, WAVE]) {
    for (let i = 0; i < 50; i++) {
      const points = stroke(shape, r);
      const back = points.map((p) => { const g = glass(p); return toLocal(g.cx, g.cy, rect, true); });
      assert.equal(recognise(back), recognise(points));
    }
  }
});

// ---------- rules ----------
const cmd = (seq, o = {}) => sanitize({ seq, x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0, ...o });
const word = (spell, nonce = 1) => (nonce << 3) | spell;
const match = (seed = 1) => {
  const state = W.RULES.create(seeded(seed));
  state.random = seeded(seed * 31 + 5);
  state.tick = 0;
  return state;
};
const fresh = () => {
  const state = W.RULES.create(seeded(1));
  const host = createHost(W.RULES, state);
  state.tick = 0;
  let seq = 0;
  const events = [];
  const play = (ticks, a = {}, b = {}) => {
    for (let i = 0; i < ticks && !state.over; i++) {
      seq++;
      host.step(cmd(seq, a), cmd(seq, b));
      events.push(...state.events.splice(0));
    }
    return events;
  };
  return { state, play, events };
};
const has = (events, k, o = {}) => events.some((e) => e.k === k && Object.entries(o).every(([key, v]) => e[key] === v));

test('a fire bolt hits a wizard who stands still, and misses one who strafes', () => {
  let m = fresh();
  m.play(150, { a: word(W.FIRE) });
  assert.equal(m.state.bodies[1].hp, W.HP - W.SPELLS[W.FIRE].damage);
  assert.equal(m.state.bodies[0].mana < 100, true);
  m = fresh();
  m.play(150, { a: word(W.FIRE) }, { x: 1 });
  assert.equal(m.state.bodies[1].hp, W.HP);
});

test('a shield throws fire back and stops ice, but not a storm, and a wave breaks it', () => {
  const at = (spell, wait) => {
    const m = fresh();
    m.play(wait, { a: word(spell) });
    m.play(200, { a: word(spell) }, { a: word(W.SHIELD) });
    return m;
  };
  let m = at(W.FIRE, 65);
  assert.ok(has(m.events, 'reflect', { to: 1 }));
  assert.equal(m.state.bodies[1].hp, W.HP);
  assert.equal(m.state.bodies[0].hp, W.HP - W.SPELLS[W.FIRE].damage, 'its own bolt comes back');
  m = at(W.ICE, 80);
  assert.ok(has(m.events, 'block', { to: 1 }));
  assert.equal(m.state.bodies[1].hp, W.HP);
  m = at(W.STORM, 40);
  assert.equal(m.state.bodies[1].hp, W.HP - W.SPELLS[W.STORM].damage);
  m = at(W.WAVE, 90);
  assert.ok(has(m.events, 'break', { to: 1 }));
  assert.equal(m.state.bodies[1].hp, W.HP - W.SPELLS[W.WAVE].damage);
});

test('a wave is jumped or stepped round, a storm is walked out of, ice slows and fire burns it', () => {
  let m = fresh();
  m.play(115, { a: word(W.WAVE) });
  m.play(60, { a: word(W.WAVE) }, { b: W.JUMP });
  assert.equal(m.state.bodies[1].hp, W.HP, 'jumped');
  m = fresh();
  m.play(200, { a: word(W.WAVE) }, { x: 1 });
  assert.equal(m.state.bodies[1].hp, W.HP, 'stepped aside');
  m = fresh();
  m.play(100, { a: word(W.STORM) }, { x: -1 });
  assert.equal(m.state.bodies[1].hp, W.HP);
  m = fresh();
  m.play(150, { a: word(W.ICE) });
  assert.ok(m.state.bodies[1].slow > 0);
  m = fresh();
  m.play(1, { a: word(W.ICE) });
  m.play(150, { a: word(W.ICE) }, { a: word(W.FIRE) });
  assert.ok(has(m.events, 'clash'));
  assert.equal(m.state.bodies[0].hp + m.state.bodies[1].hp, W.HP * 2);
});

test('mana stops spamming', () => {
  const m = fresh();
  let n = 0;
  let casts = 0;
  for (let i = 0; i < 600; i++) {
    m.play(1, { a: word(W.FIRE, (n = (n % 3) + 1)) }, { x: 1 });
  }
  casts = m.events.filter((e) => e.k === 'cast').length;
  assert.ok(casts >= 6 && casts <= (60 + 10 * W.REGEN) / 20, `${casts} casts in 10 s`);
});

test('three rounds win the match, with fresh wizards in between', () => {
  const m = fresh();
  for (let r = 0; r < 3; r++) {
    assert.equal(m.state.over, null);
    m.state.bodies[1].hp = 1;
    m.play(160, { a: word(W.FIRE, r + 1) });
    assert.equal(m.state.bodies[0].wins, r + 1);
    if (r < 2) {
      m.play(230);
      assert.equal(m.state.round, r + 2);
      assert.equal(m.state.bodies[1].hp, W.HP);
    }
  }
  assert.equal(m.state.over.winner, 0);
  assert.match(m.state.over.detail, /Blue 1 wins the duel, 3 rounds to 0/);
});

test('a round ends on time, and seven drawn rounds end the match', () => {
  const m = fresh();
  m.play(W.LIMIT * 60 * 8 + 3000);
  assert.equal(m.state.round, W.MOST);
  assert.equal(m.state.over.winner, -1);
});

test('the guest is judged by what it saw: a wave jumped on its own screen is jumped', () => {
  // The guest's picture is 18 ticks old, so its jump reaches the host that much late.
  const late = (seen) => {
    const m = fresh();
    m.play(1, { a: word(W.WAVE) });
    const lagWord = () => (seen ? ((m.state.tick - 12) & 2047) << 5 : 0);
    for (let i = 1; i < 200; i++) m.play(1, { a: word(W.WAVE) }, { a: lagWord(), b: i > 138 && i < 150 ? W.JUMP : 0 });
    return m.state.bodies[1].hp;
  };
  assert.equal(late(true), W.HP);
  assert.ok(late(false) < W.HP);
  // The claim is bounded.
  const state = match();
  state.tick = 1000;
  state.bodies[1].seen = 1;
  assert.equal(W.lagOf(state, 1), W.MAX_LAG);
  assert.equal(W.lagOf(state, 0), 0);
});

test('load and event refuse hostile data, and messages stay small', () => {
  const state = match();
  assert.ok(W.load(state, W.save(state)));
  const s = [1, 0, 1, 0, 0, 0, 1, 5, 0];
  assert.ok(W.load(state, { r: 1, t: 0, p: 0, s: [s] }));
  for (const g of [null, {}, { r: 0, t: 0, p: 0, s: [] }, { r: 1, t: 0, p: 0, s: [[1]] }, { r: 1, t: 0, p: 0, s: [s.with(0, 3)] },
    { r: 1, t: 0, p: 0, s: [s.with(3, 1e9)] }, { r: 1, t: 0, p: 0, s: Array(13).fill(s) }, { r: 1, t: '0', p: 0, s: [] }]) assert.equal(W.load(state, g), false, JSON.stringify(g));
  for (const e of [{ k: 'cast', by: 0, s: 1 }, { k: 'hit', to: 1, s: 5 }, { k: 'reflect', to: 0 }, { k: 'strike', x: 1, z: 2 }, { k: 'round', w: -1 }]) assert.ok(W.event(e));
  for (const e of [{}, { k: 'cast', by: 2, s: 1 }, { k: 'hit', to: 1, s: '<b>' }, { k: 'strike', x: 'a', z: 0 }, { k: 'round', w: 3 }]) assert.equal(W.event(e), false);
  state.bodies.forEach((p) => W.RULES.fields.forEach((f) => { p[f] = -12345.678; }));
  state.spells = Array.from({ length: 12 }, () => ({ k: 4, by: 1, c: 999, x: -12.34, z: -12.34, dx: -0.123, dz: -0.123, born: 99999999, r: 1 }));
  const host = createHost(W.RULES, state);
  assert.ok(JSON.stringify(host.snapshot()).length < 1500);
  assert.ok(JSON.stringify({ t: 'd3-e', e: Array.from({ length: 30 }, () => ({ k: 'strike', x: -12.34, z: -12.34 })) }).length < MAX_MESSAGE);
  assert.equal(def.id, 'wizards');
});

test('replaying the same commands predicts the same wizard', () => {
  const random = seeded(9);
  const a = match(3);
  const b = match(3);
  for (let i = 1; i < 2000; i++) {
    const c = cmd(i, { x: random() * 2 - 1, y: random() * 2 - 1, b: Math.floor(random() * 2), a: Math.floor(random() * 65536) });
    W.control(a, 1, c);
    W.control(b, 1, c);
  }
  assert.deepEqual(a.bodies[1], b.bodies[1]);
});

/**
 * Bot against bot through the real host and guest: the guest bot sees what the guest phone would,
 * `lag` ticks late each way, with lost packets.
 */
function netMatch(seed, lag, { loss = 0.02, compensate = true } = {}) {
  const state = match(seed);
  const view = W.RULES.create(seeded(seed));
  const host = createHost(W.RULES, state);
  const guest = createGuest(W.RULES, view);
  const mix = (n) => seeded(((n * 2654435761) % 2147483646) + 1);
  const bots = [createBot(0, mix(seed * 2)), createBot(1, mix(seed * 2 + 1))];
  const drop = seeded(seed * 7 + 11);
  const down = [];
  const up = [];
  const stats = { hits: [0, 0], cast: {}, hit: {}, rounds: 0, reflect: 0, broke: 0, block: 0, clash: 0 };
  for (let seq = 1; !state.over && seq < 60 * 600; seq++) {
    while (up[0]?.at <= seq) host.receive(up.shift().m);
    while (down[0]?.at <= seq) guest.receive(down.shift().m);
    host.step(cmd(seq, bots[0](state)), lag === null ? cmd(seq, bots[1](state)) : null);
    for (const e of state.events.splice(0)) {
      if (e.k === 'hit') { stats.hits[1 - e.to]++; stats.hit[e.s] = (stats.hit[e.s] || 0) + 1; }
      else if (e.k === 'cast') stats.cast[e.s] = (stats.cast[e.s] || 0) + 1;
      else if (e.k === 'round') stats.rounds++;
      else if (e.k === 'break') stats.broke++;
      else if (e.k in stats) stats[e.k]++;
    }
    if (lag === null) continue;
    if (seq % 2 === 0 && drop() >= loss) down.push({ at: seq + lag, m: structuredClone(host.snapshot()) });
    guest.tick();
    const c = bots[1](view);
    if (compensate && view.tick > 0) c.a = (c.a & 31) | ((view.tick & 2047) << 5);
    const sent = cmd(seq, guest.ready ? c : {});
    guest.predict(sent);
    if (seq % 2 === 0 && drop() >= loss) up.push({ at: seq + lag, m: structuredClone(guest.packet()) });
  }
  return { state, stats };
}

function series(n, lag, options) {
  const wins = [0, 0, 0];
  const total = { hits: [0, 0], cast: {}, hit: {}, rounds: 0, reflect: 0, broke: 0, block: 0, clash: 0 };
  const times = [];
  for (let seed = 1; seed <= n; seed++) {
    const r = netMatch(seed, lag, options);
    assert.ok(r.state.over, `seed ${seed} never ended`);
    const w = r.state.over.winner;
    wins[w < 0 ? 2 : w]++;
    times.push(r.state.tick * DT);
    for (const [k, v] of Object.entries(r.stats)) {
      if (k === 'hits') v.forEach((c, i) => { total.hits[i] += c; });
      else if (typeof v === 'number') total[k] += v;
      else for (const [s, c] of Object.entries(v)) total[k][s] = (total[k][s] || 0) + c;
    }
  }
  times.sort((a, b) => a - b);
  return { wins, ...total, median: times[n >> 1], p10: times[Math.floor(n / 10)], p90: times[Math.floor(n * 0.9)], min: times[0], max: times.at(-1) };
}

test('300 bot matches: two to four minutes, no side favoured, every spell matters', (t) => {
  const r = series(300, null);
  t.diagnostic(JSON.stringify(r));
  assert.ok(r.median > 90 && r.median < 210, `${r.median}`);
  assert.ok(r.max <= W.MOST * (W.LIMIT + 4) + 5, `${r.max}`);
  assert.ok(Math.abs(r.wins[0] - r.wins[1]) < 45, `${r.wins}`);
  for (const spell of [W.FIRE, W.ICE, W.STORM, W.WAVE]) assert.ok(r.hit[spell] / r.cast[spell] > 0.05 && r.hit[spell] / r.cast[spell] < 0.8, `spell ${spell}`);
});

test('a guest that sees the past fares as well as the host', (t) => {
  for (const lag of [3, 7]) {
    const fair = series(80, lag);
    const unfair = series(80, lag, { compensate: false });
    const share = (r) => r.hits[1] / (r.hits[0] + r.hits[1]);
    t.diagnostic(`lag ${lag}: with ${share(fair).toFixed(3)} ${fair.wins}, without ${share(unfair).toFixed(3)} ${unfair.wins}`);
    assert.ok(share(fair) > 0.45 && share(fair) < 0.55, `${share(fair)}`);
  }
});
