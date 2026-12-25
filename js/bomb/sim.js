// Tick Talk rules (no DOM): a device and its manual, both made up anew by the host for every match.
// The defuser's phone only ever gets the device, the expert's only the manual (see save()).
// duo3d.js describes the contract.
export const VERSION = 1;
export const TPS = 60;
export const ENDING = 100; // ticks of puff or confetti before the result
export const MAX_STRIKES = 3;
export const SPEED = [1, 1.25, 1.5]; // clock speed by strikes

export const COLOURS = [
  { name: 'Red', letter: 'R', hex: '#e5484d' },
  { name: 'Yellow', letter: 'Y', hex: '#ffd23f' },
  { name: 'Green', letter: 'G', hex: '#3fbf5a' },
  { name: 'Blue', letter: 'B', hex: '#4f8dff' },
  { name: 'White', letter: 'W', hex: '#f2f2f2' },
];
export const PADS = [0, 1, 3]; // the beacon's colours
/** Rune marks: line drawings in a 100 by 100 box, for canvas Path2D and SVG alike. */
export const SYMBOLS = [
  { name: 'Fork', d: 'M50 92V50M22 12v22q0 16 28 16t28-16V12M50 12v38' },
  { name: 'Kite', d: 'M50 8L80 40 50 72 20 40ZM50 72q-12 10 0 18t14 2' },
  { name: 'Hook', d: 'M66 10v52q0 26-22 26T22 66M66 10L48 26' },
  { name: 'Ladder', d: 'M28 8v84M72 8v84M28 28h44M28 50h44M28 72h44' },
  { name: 'Drop', d: 'M50 8C62 34 80 48 80 64a30 28 0 0 1-60 0C20 48 38 34 50 8Z' },
  { name: 'Moon', d: 'M64 10a42 42 0 1 0 26 62C54 80 36 38 64 10Z' },
  { name: 'Tent', d: 'M8 86L50 14l42 72ZM50 86V52' },
  { name: 'Eye', d: 'M6 50q44-48 88 0q-44 48-88 0ZM50 38a12 12 0 1 0 .1 0' },
  { name: 'Snail', d: 'M54 52a8 8 0 1 1-10-8a20 20 0 1 1-6 36a32 32 0 1 1 52-30v34' },
  { name: 'Crown', d: 'M14 80V22l20 28 16-36 16 36 20-28v58Z' },
];
export const KINDS = ['wires', 'keys', 'dial', 'switches', 'beacon'];
export const TITLES = { wires: 'Wires', keys: 'Runes', dial: 'Dial', switches: 'Switches', beacon: 'Beacon' };
const LETTERS = 'ACDEFHKLMNPRTUX';
const VOWELS = /[AEU]/;

const int = (rnd, n) => Math.floor(rnd() * n);
const pick = (rnd, list) => list[int(rnd, list.length)];
export function shuffle(rnd, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(rnd, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const settings = (level) => ({
  modules: Math.min(5, 3 + level),
  wires: Math.min(5, 3 + level), // or one more
  seconds: level < 3 ? 240 + level * 30 : Math.max(240, 300 - (level - 2) * 20),
});

// ---------- conditions ----------
/** A yes or no fact about the casing. Wire conditions also look at the wires. */
export function holds(c, dev, wires) {
  const digit = Number(dev.serial.at(-1));
  if (c.k === 'odd') return digit % 2 === 1;
  if (c.k === 'even') return digit % 2 === 0;
  if (c.k === 'vowel') return VOWELS.test(dev.serial);
  if (c.k === 'batt') return dev.batt >= c.n;
  const count = wires.filter((w) => w === c.c).length;
  if (c.k === 'none') return count === 0;
  if (c.k === 'many') return count >= 2;
  return wires.at(-1) === c.c; // 'last'
}

const casing = (rnd) => pick(rnd, [{ k: 'odd' }, { k: 'even' }, { k: 'vowel' }, { k: 'batt', n: 2 }, { k: 'batt', n: 3 }]);

// ---------- the answers ----------
export function wireToCut(rule, dev, wires) {
  const { do: act } = rule.list.find((r) => holds(r.if, dev, wires)) || { do: rule.else };
  if (act.a === 'first') return wires.indexOf(act.c);
  if (act.a === 'last') return wires.lastIndexOf(act.c);
  return act.n ? act.n - 1 : wires.length - 1;
}
const keyValue = (rule, m, i) => rule.sym[m.sym[i]] + rule.col[m.col[i]];
export function keyOrder(rule, dev, m) {
  const down = holds(rule.flip, dev);
  return [0, 1, 2, 3].sort((a, b) => (down ? -1 : 1) * (keyValue(rule, m, a) - keyValue(rule, m, b)));
}
export const dialTarget = (rule, dev, m) => (rule.base[m.lamp] + Number(dev.serial.at(-1)) + (holds(rule.if, dev) ? rule.add : 0)) % 10;
/** Bit i set: switch i must be up. */
export function switchTarget(rule, dev, m) {
  return rule.rows.reduce((mask, row, i) => {
    const v = (m.lamps >> i) & 1 ? row.lit : row.dark;
    const up = v.v === 'up' || (v.v === 'if' && holds(v.c, dev));
    return mask | (up << i);
  }, 0);
}
/** Pad indexes (0 to 2) in the order to press them. */
export function beaconOrder(rule, dev, m) {
  const sign = holds(rule.least, dev) ? 1 : -1;
  const count = (p) => m.seq.filter((x) => x === p).length;
  return [0, 1, 2].sort((a, b) => sign * (count(a) - count(b)) || rule.rank.indexOf(a) - rule.rank.indexOf(b));
}

// ---------- the manual's rules ----------
export function makeRules(rnd, level) {
  // Wire lines: a condition that names a colour may ask for that colour, so it is always there.
  const lines = [];
  const used = new Set();
  const wanted = level ? 4 : 3;
  while (lines.length < wanted) {
    const c = int(rnd, COLOURS.length);
    const cond = pick(rnd, [casing(rnd), { k: 'none', c }, { k: 'many', c }, { k: 'last', c }]);
    // Casing conditions may not repeat or be opposites of each other, or a later line could never be used.
    const key = cond.c === undefined ? (cond.k === 'even' ? 'odd' : cond.k) : `${cond.k}${cond.c}`;
    if (used.has(key)) continue;
    used.add(key);
    const byColour = cond.k === 'many' || cond.k === 'last';
    lines.push({ if: cond, do: byColour && rnd() < 0.7 ? { a: pick(rnd, ['first', 'last']), c: cond.c } : { a: 'pos', n: int(rnd, 4) } });
  }
  const values = shuffle(rnd, [...Array(19).keys()].map((n) => n + 1));
  const sw = () => {
    const v = pick(rnd, level ? ['up', 'down', 'if', 'if'] : ['up', 'down', 'if']);
    return v === 'if' ? { v, c: casing(rnd) } : { v };
  };
  return {
    wires: { list: lines, else: { a: 'pos', n: int(rnd, 4) } },
    keys: { sym: values.slice(0, SYMBOLS.length), col: shuffle(rnd, [0, 2, 4, 6, 8]), flip: casing(rnd) },
    dial: { base: shuffle(rnd, [...Array(10).keys()]).slice(0, COLOURS.length), if: casing(rnd), add: 2 + int(rnd, 4) },
    switches: {
      rows: [0, 1, 2, 3].map(() => {
        const lit = sw();
        let dark = sw();
        while (lit.v !== 'if' && dark.v === lit.v) dark = sw(); // the lamp must matter
        return { lit, dark };
      }),
    },
    beacon: { rank: shuffle(rnd, [0, 1, 2]), least: casing(rnd) },
  };
}

// ---------- the device ----------
export function makeModule(rnd, kind, rules, dev, level) {
  if (kind === 'wires') {
    const n = settings(level).wires + int(rnd, 2);
    return { k: kind, w: Array.from({ length: Math.min(6, n) }, () => int(rnd, COLOURS.length)), cut: -1 };
  }
  if (kind === 'keys') {
    for (;;) {
      const m = { k: kind, sym: shuffle(rnd, [...SYMBOLS.keys()]).slice(0, 4), col: shuffle(rnd, [...COLOURS.keys()]).slice(0, 4), done: [] };
      if (new Set([0, 1, 2, 3].map((i) => keyValue(rules.keys, m, i))).size === 4) return m;
    }
  }
  if (kind === 'dial') {
    const m = { k: kind, lamp: int(rnd, COLOURS.length), pos: 0 };
    m.pos = (dialTarget(rules.dial, dev, m) + 1 + int(rnd, 9)) % 10;
    return m;
  }
  if (kind === 'switches') {
    const m = { k: kind, lamps: int(rnd, 16), up: 0 };
    m.up = switchTarget(rules.switches, dev, m) ^ (1 + int(rnd, 15));
    return m;
  }
  const flashes = 6 + Math.min(level, 2);
  return { k: kind, seq: shuffle(rnd, [0, 1, 2, ...Array.from({ length: flashes - 3 }, () => int(rnd, 3))]), done: [] };
}

export function makeMatch(rnd, level) {
  const rules = makeRules(rnd, level);
  const dev = {
    serial: `${pick(rnd, LETTERS)}${pick(rnd, LETTERS)}${int(rnd, 10)}${pick(rnd, LETTERS)}${int(rnd, 10)}`,
    batt: int(rnd, 5),
    mods: [],
  };
  dev.mods = shuffle(rnd, KINDS).slice(0, settings(level).modules).map((k) => makeModule(rnd, k, rules, dev, level));
  return { rules, dev };
}

// ---------- the match ----------
export const code = (module, part) => 1 + module * 16 + part;
export const OK = 8; // dial and switches: confirm
export const DOWN = 0; // dial parts
export const UP = 1;

let wins = 0; // in a row of rematches on this phone: the host's count sets the level

export function create(random, round = 1) {
  if (round === 1) wins = 0;
  const body = () => ({ x: 0, y: 0, z: 0, yaw: 0, act: 0 });
  return {
    bodies: [body(), body()], events: [], over: null,
    defuser: (round - 1) % 2, level: wins, solo: false,
    dev: null, man: null, // made at the first tick, with the host's own randomness
    left: 0, total: 0, strikes: 0, done: 0, end: 0, endIn: 0,
  };
}

/** The only thing a command does: leave the tapped part for step(). */
export function control(state, i, cmd) {
  if (cmd.a) state.bodies[i].act = cmd.a;
}

/** Applies one tap. 'good', 'bad', 'solved', 'turn' or null. */
export function apply(state, a) {
  const n = (a - 1) >> 4;
  const part = (a - 1) & 15;
  const m = state.dev.mods[n];
  if (!m || (state.done >> n) & 1) return null;
  const rule = state.man[m.k];
  const solved = () => { state.done |= 1 << n; return 'solved'; };
  const strike = () => { state.strikes++; if (m.done) m.done = []; return 'bad'; };
  if (m.k === 'wires') {
    if (part >= m.w.length) return null;
    if (part !== wireToCut(rule, state.dev, m.w)) return strike();
    m.cut = part;
    return solved();
  }
  if (m.k === 'keys' || m.k === 'beacon') {
    const order = m.k === 'keys' ? keyOrder(rule, state.dev, m) : beaconOrder(rule, state.dev, m);
    if (part >= order.length || m.done.includes(part)) return null;
    if (part !== order[m.done.length]) return strike();
    m.done.push(part);
    return m.done.length === order.length ? solved() : 'good';
  }
  if (m.k === 'dial') {
    if (part === OK) return m.pos === dialTarget(rule, state.dev, m) ? solved() : strike();
    if (part !== DOWN && part !== UP) return null;
    m.pos = (m.pos + (part === UP ? 1 : 9)) % 10;
    return 'turn';
  }
  if (part === OK) return m.up === switchTarget(rule, state.dev, m) ? solved() : strike();
  if (part > 3) return null;
  m.up ^= 1 << part;
  return 'turn';
}

function finish(state, win) {
  state.end = win ? 1 : 2;
  state.endIn = ENDING;
  state.events.push({ k: 'end', win: win ? 1 : 0 });
}

export const clock = (ticks) => {
  const s = Math.max(0, Math.ceil(ticks / TPS));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function step(state) {
  if (!state.dev) {
    const match = makeMatch(state.random, state.level);
    state.dev = match.dev;
    state.man = match.rules;
    state.left = state.total = settings(state.level).seconds * TPS;
  }
  state.bodies.forEach((body, i) => {
    const a = body.act;
    body.act = 0;
    // Only the defuser touches the device; alone, that is player 0.
    if (!a || state.end || i !== (state.solo ? 0 : state.defuser)) return;
    const result = apply(state, a);
    if (result) state.events.push({ k: result, m: (a - 1) >> 4 });
  });
  if (state.end) {
    if (--state.endIn <= 0 && !state.over) {
      const win = state.end === 1;
      if (win) wins++;
      const detail = win ? `Defused with ${clock(state.left)} left. Level ${state.level + 1} cleared.`
        : state.strikes >= MAX_STRIKES ? 'Three mistakes. Puff!' : 'Time is up. Puff!';
      state.over = { winner: win ? 1 : 0, detail };
    }
    return;
  }
  if (state.done === (1 << state.dev.mods.length) - 1) return finish(state, true);
  state.left -= SPEED[Math.min(state.strikes, 2)];
  if (state.strikes >= MAX_STRIKES || state.left <= 0) {
    state.left = Math.max(0, state.left);
    finish(state, false);
  }
}

/** Everyone gets the clock and the score; then the device or the manual, never both. */
export function save(state, i) {
  if (!state.dev) return { w: 0 };
  const g = { w: 1, t: Math.ceil(state.left), s: state.strikes, d: state.done, e: state.end, lv: state.level, n: state.dev.mods.length };
  if (i === state.defuser) g.dev = state.dev;
  else g.man = state.man;
  return g;
}

// ---------- checks on everything the guest is sent ----------
const num = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const list = (v, length, a, b) => Array.isArray(v) && v.length === length && v.every((x) => num(x, a, b));
const obj = (v) => !!v && typeof v === 'object';
const isCond = (c) => obj(c) && (['odd', 'even', 'vowel'].includes(c.k) || (c.k === 'batt' && num(c.n, 1, 4))
  || (['none', 'many', 'last'].includes(c.k) && num(c.c, 0, 4)));
const isDo = (d) => obj(d) && ((d.a === 'pos' && num(d.n, 0, 3)) || ((d.a === 'first' || d.a === 'last') && num(d.c, 0, 4)));
const isSwitch = (v) => obj(v) && (v.v === 'up' || v.v === 'down' || (v.v === 'if' && isCond(v.c)));

export function validRules(r) {
  return obj(r) && obj(r.wires) && Array.isArray(r.wires.list) && num(r.wires.list.length, 1, 6)
    && r.wires.list.every((l) => obj(l) && isCond(l.if) && isDo(l.do)) && isDo(r.wires.else)
    && obj(r.keys) && list(r.keys.sym, SYMBOLS.length, 0, 99) && list(r.keys.col, COLOURS.length, 0, 99) && isCond(r.keys.flip)
    && obj(r.dial) && list(r.dial.base, COLOURS.length, 0, 9) && isCond(r.dial.if) && num(r.dial.add, 0, 9)
    && obj(r.switches) && Array.isArray(r.switches.rows) && r.switches.rows.length === 4
    && r.switches.rows.every((row) => obj(row) && isSwitch(row.lit) && isSwitch(row.dark))
    && obj(r.beacon) && list(r.beacon.rank, 3, 0, 2) && isCond(r.beacon.least);
}

const pressed = (v, parts) => Array.isArray(v) && v.length <= parts && v.every((x) => num(x, 0, parts - 1));
const MODULE = {
  wires: (m) => Array.isArray(m.w) && num(m.w.length, 3, 6) && m.w.every((c) => num(c, 0, 4)) && num(m.cut, -1, 5),
  keys: (m) => list(m.sym, 4, 0, SYMBOLS.length - 1) && list(m.col, 4, 0, 4) && pressed(m.done, 4),
  dial: (m) => num(m.lamp, 0, 4) && num(m.pos, 0, 9),
  switches: (m) => num(m.lamps, 0, 15) && num(m.up, 0, 15),
  beacon: (m) => Array.isArray(m.seq) && num(m.seq.length, 3, 12) && m.seq.every((c) => num(c, 0, 2)) && pressed(m.done, 3),
};
export function validDevice(d) {
  return obj(d) && typeof d.serial === 'string' && /^[A-Z0-9]{5}$/.test(d.serial) && num(d.batt, 0, 4)
    && Array.isArray(d.mods) && num(d.mods.length, 1, 5) && d.mods.every((m) => obj(m) && KINDS.includes(m.k) && MODULE[m.k](m));
}

export function load(state, g) {
  if (!obj(g)) return false;
  if (g.w === 0) return true;
  if (g.w !== 1 || !num(g.t, 0, 1e6) || !num(g.s, 0, 9) || !num(g.d, 0, 31) || !num(g.e, 0, 2) || !num(g.lv, 0, 999) || !num(g.n, 1, 5)) return false;
  const defuser = state.defuser === 1; // load() only runs on the guest
  if (defuser ? !validDevice(g.dev) : !validRules(g.man)) return false;
  Object.assign(state, { left: g.t, strikes: g.s, done: g.d, end: g.e, level: g.lv, count: g.n });
  if (defuser) state.dev = g.dev;
  else state.man = g.man;
  return true;
}

export function event(e) {
  if (e.k === 'end') return e.win === 0 || e.win === 1;
  return ['good', 'bad', 'solved', 'turn'].includes(e.k) && num(e.m, 0, 4);
}

/** Alone on one phone there is no partner: the "bot" only marks the match as solo. */
const bot = () => (state) => {
  state.solo = true;
  return { x: 0, y: 0, yaw: 0, pitch: 0, b: 0, a: 0 };
};

export const RULES = { countdown: 180, fields: ['x', 'y', 'z', 'yaw'], create, control, step, save, load, event, bot };

// ---------- the manual ----------
// Plain blocks of short sentences. {c0} is a colour and {s0} a rune, drawn with their names.
const batteries = (n) => `there are ${n} or more batteries`;
export function say(c) {
  if (c.k === 'odd' || c.k === 'even') return `the serial number ends in an ${c.k} digit`;
  if (c.k === 'vowel') return 'the serial number has a vowel (A, E or U)';
  if (c.k === 'batt') return batteries(c.n);
  if (c.k === 'none') return `there is no {c${c.c}} wire`;
  if (c.k === 'many') return `there are 2 or more {c${c.c}} wires`;
  return `the last wire is {c${c.c}}`;
}
const PLACE = ['last', 'first', 'second', 'third'];
const cut = (d) => (d.a === 'pos' ? `cut the ${PLACE[d.n]} wire` : `cut the ${d.a} {c${d.c}} wire`);
const sw = (v) => (v.v === 'if' ? `UP if ${say(v.c)}, else DOWN` : v.v.toUpperCase());

export function pages(r) {
  return [
    { id: 'start', title: 'Start', blocks: [
      ['p', 'You have the manual. Your partner has the device. Do not look at each other\'s screen.'],
      ['p', 'Ask: what modules do you see? Then open that tab.'],
      ['p', 'Many rules need the casing. Ask your partner to turn the device: the SERIAL NUMBER is on one side, the BATTERIES are on the other.'],
      ['p', 'Vowels in a serial number are A, E and U. Its last character is always a digit.'],
      ['p', 'Three mistakes and it goes puff. Each mistake makes the clock faster.'],
    ] },
    { id: 'wires', title: TITLES.wires, blocks: [
      ['p', 'Ask for the wire colours from top to bottom. Cut ONE wire.'],
      ['p', 'Read the lines in order. Use only the first line that is true.'],
      ['ol', [...r.wires.list.map((l) => `If ${say(l.if)}, ${cut(l.do)}.`), `Otherwise, ${cut(r.wires.else)}.`]],
    ] },
    { id: 'keys', title: TITLES.keys, blocks: [
      ['p', 'There are 4 buttons. Each has a rune and a colour.'],
      ['p', 'Button number = rune number + colour number.'],
      ['p', `Press all 4 from the LOWEST number to the highest. But if ${say(r.keys.flip)}, from the HIGHEST to the lowest.`],
      ['table', ['Rune', 'Number'], r.keys.sym.map((v, i) => [`{s${i}}`, String(v)])],
      ['table', ['Colour', 'Number'], r.keys.col.map((v, i) => [`{c${i}}`, String(v)])],
    ] },
    { id: 'dial', title: TITLES.dial, blocks: [
      ['p', 'Ask for the lamp colour. Start with its number.'],
      ['table', ['Lamp', 'Number'], r.dial.base.map((v, i) => [`{c${i}}`, String(v)])],
      ['p', 'Add the last digit of the serial number.'],
      ['p', `If ${say(r.dial.if)}, add ${r.dial.add} more.`],
      ['p', 'Keep only the last digit of the total (14 becomes 4). Turn the dial to it, then press OK.'],
    ] },
    { id: 'switches', title: TITLES.switches, blocks: [
      ['p', 'Ask which lamps are lit. Set all 4 switches, then press OK. Switch 1 is on the left.'],
      ['table', ['Switch', 'Lamp lit', 'Lamp dark'], r.switches.rows.map((row, i) => [String(i + 1), sw(row.lit), sw(row.dark)])],
    ] },
    { id: 'beacon', title: TITLES.beacon, blocks: [
      ['p', 'A lamp flashes, stops for a moment, and starts again. Count the flashes of each colour in one round.'],
      ['p', `Press each of the 3 colour pads once: the colour with the MOST flashes first. But if ${say(r.beacon.least)}, the colour with the FEWEST first.`],
      ['p', `Two colours tie? The one higher in this list goes first: ${r.beacon.rank.map((p) => `{c${PADS[p]}}`).join(', ')}.`],
    ] },
  ];
}
