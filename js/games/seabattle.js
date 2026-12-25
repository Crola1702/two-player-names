// Sea Battle for two phones: hidden 8x8 fleets, a promise (salted hash) of each fleet before the
// first shot, and a checked reveal at the end. Also home of the small helpers Liar's Dice reuses.
import { twoPhoneGame } from '../duo.js';
import { sfx } from '../engine.js';

export const N = 8;
export const FLEET = [4, 3, 3, 2];
const CELLS = N * N;
const PLACE_TIME = 60;
const SHOT_TIME = 30;
const DONE_TIME = 20;

// ---------- secrets ----------
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomHex = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const isHex = (v, length) => typeof v === 'string' && v.length === length && /^[0-9a-f]+$/.test(v);
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
export const commitment = (secret, salt) => sha256(`${salt}|${secret}`);
const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** Runs jobs one after another, so a message never overtakes the hashing of an earlier one. */
export function queue(changed) {
  let chain = Promise.resolve();
  const run = (job) => { chain = chain.then(job).then(changed).catch((e) => console.error(e)); };
  return { run, idle: () => chain };
}

/**
 * One countdown for whatever this phone owes next. `due()` returns [key, seconds, act] or null;
 * a new key restarts the count. Stands still while frozen or in the background.
 */
export function turnClock(due, show) {
  let key = null;
  let left = 0;
  let frozen = false;
  const tick = (step) => {
    const next = due();
    if (!next) { key = null; return show(''); }
    if (next[0] !== key) [key, left] = next;
    else if (!frozen && !document.hidden) left -= step;
    if (left <= 0) { key = null; next[2](); return undefined; }
    return show(`${Math.ceil(left)}s`);
  };
  const timer = setInterval(() => tick(0.25), 250);
  return { sync: () => tick(0), freeze: (on) => { frozen = on; }, destroy: () => clearInterval(timer) };
}

// ---------- rules ----------
/** Cells of a ship {x, y, len, v}; v means vertical. */
export const cellsOf = ({ x, y, len, v }) => Array.from({ length: len }, (_, i) => (v ? (y + i) * N + x : y * N + x + i));

export function validFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return false;
  const used = new Set();
  return ships.every((s, i) => {
    if (!s || s.len !== FLEET[i] || typeof s.v !== 'boolean') return false;
    if (![s.x, s.y].every((n) => Number.isInteger(n) && n >= 0) || (s.v ? s.x : s.x + s.len - 1) >= N || (s.v ? s.y + s.len - 1 : s.y) >= N) return false;
    return cellsOf(s).every((c) => !used.has(c) && used.add(c));
  });
}

export function randomFleet(rnd = secureRandom) {
  for (;;) {
    const ships = FLEET.map((len) => {
      const v = rnd() < 0.5;
      return { x: Math.floor(rnd() * (v ? N : N - len + 1)), y: Math.floor(rnd() * (v ? N - len + 1 : N)), len, v };
    });
    if (validFleet(ships)) return ships;
  }
}

const replace = (ships, i, ship) => ships.map((s, j) => (j === i ? ship : s));
const inside = (s) => ({ ...s, x: Math.max(0, Math.min(N - (s.v ? 1 : s.len), s.x)), y: Math.max(0, Math.min(N - (s.v ? s.len : 1), s.y)) });

/** Ship `i` moved to (x, y), kept on the board. Null if that would overlap. */
export function moveShip(ships, i, x, y) {
  const next = replace(ships, i, inside({ ...ships[i], x, y }));
  return validFleet(next) ? next : null;
}

/** Ship `i` turned around the tapped cell, or at the nearest free spot. */
export function rotateShip(ships, i, cell = cellsOf(ships[i])[0]) {
  const s = ships[i];
  const cx = cell % N;
  const cy = Math.floor(cell / N);
  const at = cellsOf(s).indexOf(cell);
  const want = inside({ ...s, v: !s.v, x: s.v ? cx - at : cx, y: s.v ? cy : cy - at });
  const spots = Array.from({ length: CELLS }, (_, c) => [c % N, Math.floor(c / N)])
    .sort((a, b) => Math.hypot(a[0] - want.x, a[1] - want.y) - Math.hypot(b[0] - want.x, b[1] - want.y));
  for (const [x, y] of spots) {
    const next = replace(ships, i, { ...want, x, y });
    if (validFleet(next)) return next;
  }
  return ships;
}

/** `shots` includes `cell`. Returns { hit, sunk: cells of the ship just sunk, or null }. */
export function resolveShot(ships, shots, cell) {
  const ship = ships.map(cellsOf).find((cells) => cells.includes(cell));
  return { hit: Boolean(ship), sunk: ship?.every((c) => shots.has(c)) ? ship : null };
}

export const allSunk = (ships, shots) => ships.every((s) => cellsOf(s).every((c) => shots.has(c)));

/** A "sunk" claim: a straight ship of a length still afloat, made of hits, including this shot. */
function validSunk(cells, cell, hits, afloat) {
  if (!Array.isArray(cells) || !afloat.includes(cells.length) || !cells.every((c) => Number.isInteger(c) && c >= 0 && c < CELLS)) return false;
  const step = cells[1] - cells[0];
  return cells.includes(cell) && (step === N || (step === 1 && Math.floor(cells[0] / N) === Math.floor(cells.at(-1) / N)))
    && cells.every((c, i) => c === cells[0] + i * step && hits.get(c));
}

/** True if the revealed fleet agrees with every answer the rival gave. */
export function honest(ships, answers, sunk) {
  if (!validFleet(ships)) return false;
  const shots = new Set();
  const claimed = [];
  for (const [cell, hit] of answers) {
    shots.add(cell);
    const real = resolveShot(ships, shots, cell);
    if (real.hit !== hit) return false;
    if (real.sunk) claimed.push(real.sunk.join());
  }
  return claimed.sort().join(';') === sunk.map((s) => s.join()).sort().join(';');
}

/**
 * One phone's side of a round. Messages: commit {h}, shot {c}, answer {c, hit, sunk},
 * reveal {f, salt}, done {}. The shooter of a hit shoots again.
 */
export function seaClient({ mine, round, send, end, changed = () => {} }) {
  const s = {
    phase: 'place', turn: (round - 1) % 2, ships: randomFleet(),
    shots: new Map(), incoming: new Map(), sunk: [], lost: [], pending: null, last: null,
    rival: null, winner: null, done: [false, false],
  };
  const salt = randomHex();
  let fleet = '';
  let rivalHash = null;
  let sent = false;
  const q = queue(changed);

  const start = () => { if (sent && rivalHash && s.phase === 'wait') s.phase = 'battle'; };
  const over = (winner) => {
    s.phase = 'reveal';
    s.winner = winner;
    send({ t: 'sea-reveal', f: fleet, salt });
  };
  const finish = () => { if (!mine && s.done[0] && s.done[1]) end(s.winner, 'The whole fleet was sunk.'); };

  function ready() {
    if (s.phase !== 'place') return;
    s.phase = 'wait';
    fleet = JSON.stringify(s.ships);
    q.run(async () => {
      send({ t: 'sea-commit', h: await commitment(fleet, salt) });
      sent = true;
      start();
    });
  }

  function shoot(c) {
    if (s.phase !== 'battle' || s.turn !== mine || s.pending !== null || !Number.isInteger(c) || c < 0 || c >= CELLS || s.shots.has(c)) return false;
    s.pending = c;
    send({ t: 'sea-shot', c });
    changed();
    return true;
  }

  function done() {
    if (s.phase !== 'reveal' || !s.rival || s.done[mine]) return;
    s.done[mine] = true;
    send({ t: 'sea-done' });
    finish();
    changed();
  }

  async function handle(m) {
    if (m.t === 'sea-commit') {
      if (!rivalHash && isHex(m.h, 64)) { rivalHash = m.h; start(); }
    } else if (m.t === 'sea-shot') {
      const { c } = m;
      if (s.phase !== 'battle' || s.turn === mine || !Number.isInteger(c) || c < 0 || c >= CELLS || s.incoming.has(c)) return;
      const shots = new Set(s.incoming.keys()).add(c);
      const { hit, sunk } = resolveShot(s.ships, shots, c);
      s.incoming.set(c, hit);
      if (sunk) s.lost.push(sunk);
      s.last = { by: 1 - mine, c, hit, sunk: sunk?.length || 0 };
      send({ t: 'sea-answer', c, hit, sunk });
      if (!hit) s.turn = mine;
      if (allSunk(s.ships, shots)) over(1 - mine);
    } else if (m.t === 'sea-answer') {
      const { c, hit, sunk } = m;
      if (s.phase !== 'battle' || s.pending !== c || typeof hit !== 'boolean') return;
      const hits = new Map(s.shots).set(c, hit);
      const afloat = [...FLEET];
      for (const ship of s.sunk) afloat.splice(afloat.indexOf(ship.length), 1);
      if (sunk !== null && !(hit && validSunk(sunk, c, hits, afloat) && !s.sunk.flat().some((x) => sunk.includes(x)))) return;
      s.pending = null;
      s.shots = hits;
      if (sunk) s.sunk.push([...sunk]);
      s.last = { by: mine, c, hit, sunk: sunk?.length || 0 };
      if (!hit) s.turn = 1 - mine;
      if (s.sunk.length === FLEET.length) over(mine);
      else if (s.shots.size === CELLS) end(mine, 'The rival hid its ships: no answer added up.');
    } else if (m.t === 'sea-reveal') {
      if (s.phase !== 'reveal' || s.rival || typeof m.f !== 'string' || m.f.length > 300 || !isHex(m.salt, 32)) return;
      let ships = null;
      try { ships = JSON.parse(m.f); } catch { /* caught by the check below */ }
      if (await commitment(m.f, m.salt) !== rivalHash || !honest(ships, s.shots, s.sunk)) {
        end(mine, 'The rival\'s fleet does not match its promise or its answers.');
      } else s.rival = ships;
    } else if (m.t === 'sea-done') {
      if (s.phase !== 'reveal' || s.done[1 - mine]) return;
      s.done[1 - mine] = true;
      finish();
    }
  }

  /** The move made when time runs out. */
  function auto() {
    if (s.phase === 'place') ready();
    else if (s.phase === 'reveal') done();
    else {
      const open = Array.from({ length: CELLS }, (_, c) => c).filter((c) => !s.shots.has(c));
      shoot(open[Math.floor(secureRandom() * open.length)]);
    }
    changed();
  }

  return { state: s, ready, shoot, done, auto, message: (m) => q.run(() => handle(m)), idle: q.idle };
}

// ---------- screen ----------
const CSS = `
.sb { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: space-evenly; gap: 6px; padding: 6px 8px; font-size: 14px; text-align: center; }
.sb { --own: var(--blue); --foe: var(--red); }
.sb.guest { --own: var(--red); --foe: var(--blue); }
.sb-status { font-size: 17px; font-weight: 900; min-height: 22px; }
.sb-board { display: grid; grid-template: repeat(8, minmax(0, 1fr)) / repeat(8, minmax(0, 1fr)); gap: 2px; padding: 3px; aspect-ratio: 1; border-radius: 8px; background: #0e2f4a; border: 2px solid var(--foe); }
.sb-board.own { border-color: var(--own); }
.sb-main { width: min(calc(100vw - 16px), calc(100dvh - 330px), 440px); }
.sb-board i { position: relative; display: grid; place-items: center; background: #1a5378; border-radius: 3px; font-style: normal; font-weight: 900; font-size: 22px; line-height: 1; min-width: 0; min-height: 0; overflow: hidden; }
.sb-board i.ship { background: var(--own); border-radius: 0; box-shadow: inset 0 0 0 3px #ffffff30; }
.sb-board i.foe { background: var(--foe); }
.sb-board i.first { border-radius: 45% 0 0 45%; }
.sb-board i.last { border-radius: 0 45% 45% 0; }
.sb-board i.first.up { border-radius: 45% 45% 0 0; }
.sb-board i.last.up { border-radius: 0 0 45% 45%; }
.sb-board i.miss::after { content: ''; width: 28%; height: 28%; border-radius: 50%; background: #cfe6ff; }
.sb-board i.hit::after { content: '\\2715'; color: #fff; text-shadow: 0 0 4px #000, 0 0 2px #000; }
.sb-board i.hit { background: #c26a12; }
.sb-board i.sunk { background: #26262e; box-shadow: inset 0 0 0 2px #ffb020; }
.sb-board i.aim { box-shadow: inset 0 0 0 4px #ffe36b; }
.sb-board i.new { outline: 3px solid #fff; outline-offset: -2px; animation: sb-pop .5s ease-out; }
@keyframes sb-pop { from { transform: scale(1.7); filter: brightness(2.2); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .sb-board i.new { animation: none; } }
.sb-side { display: flex; align-items: center; justify-content: center; gap: 12px; width: 100%; }
.sb-side .sb-board { width: min(33vw, 130px); flex: none; }
.sb-side .sb-board i { font-size: 11px; gap: 1px; }
.sb-side figure { display: flex; flex-direction: column; align-items: center; gap: 2px; font-weight: 800; }
.sb-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; line-height: 1.3; }
.sb-info s { opacity: .55; }
.sb-info span { display: inline-block; margin: 0 3px; letter-spacing: -1px; white-space: nowrap; }
.sb-actions { display: flex; gap: 10px; width: 100%; max-width: 360px; }
.sb-actions button { flex: 1; min-height: 48px; font-size: 16px; font-weight: 900; }
.sb-actions .big { background: #2fbf71; }
.sb-actions button:disabled { opacity: .35; }
.sb.over .sb-main { width: min(78vw, 34dvh, 300px); }
.sb.over .sb-side { flex-direction: column; gap: 6px; }
.sb.over .sb-info { flex: none; }
.sb.over .sb-side .sb-board { width: min(60vw, 26dvh, 230px); }
.sb.over figcaption { font-size: 14px; }
`;

function create(api) {
  const { el, mine } = api;
  el.innerHTML = `<div class="sb ${mine ? 'guest' : 'host'}">
    <p class="sb-status" role="status"></p>
    <figure><figcaption></figcaption><div class="sb-board sb-main" role="grid" aria-label="Sea"></div></figure>
    <div class="sb-side"><figure><figcaption></figcaption><div class="sb-board own" role="img" aria-label="Your fleet"></div></figure><div class="sb-info"></div></div>
    <div class="sb-actions"><button></button><button class="big"></button></div></div>`;
  const root = el.firstChild;
  const [status] = root.children;
  const [mainCap, ownCap] = root.querySelectorAll('figcaption');
  const [main, own] = root.querySelectorAll('.sb-board');
  const info = root.querySelector('.sb-info');
  const [second, primary] = root.querySelectorAll('.sb-actions button');
  for (const board of [main, own]) for (let c = 0; c < CELLS; c++) board.appendChild(document.createElement('i')).dataset.c = c;
  mainCap.style.fontWeight = '800';

  let aim = null;
  let drag = null;
  let seen = null;
  let clock = null;
  let time = '';
  const client = seaClient({ mine, round: api.round, send: api.send, end: api.end, changed: () => { render(); clock?.sync(); } });
  const s = client.state;

  function paint(board, { ships = [], shots = new Map(), sunk = [], foe = false, mark = null, newest = null }) {
    const cls = Array(CELLS).fill('');
    for (const ship of ships) {
      cellsOf(ship).forEach((c, i) => {
        cls[c] = `ship${foe ? ' foe' : ''}${i === 0 ? ' first' : ''}${i === ship.len - 1 ? ' last' : ''}${ship.v ? ' up' : ''}`;
      });
    }
    for (const [c, hit] of shots) cls[c] += hit ? ' hit' : ' miss';
    for (const c of sunk.flat()) cls[c] += ' sunk';
    if (mark !== null) cls[mark] += ' aim';
    if (newest !== null) cls[newest] += ' new';
    [...board.children].forEach((cell, c) => { if (cell.className !== cls[c]) cell.className = cls[c]; });
  }

  const fleetLeft = (sunk) => {
    const gone = sunk.map((x) => x.length);
    return FLEET.map((len) => {
      const i = gone.indexOf(len);
      if (i >= 0) gone.splice(i, 1);
      return `<span>${i >= 0 ? `<s>${'□'.repeat(len)}</s>` : '■'.repeat(len)}</span>`;
    }).join(' ');
  };
  const lastText = () => {
    const l = s.last;
    if (!l) return 'A hit shoots again.';
    const who = l.by === mine ? 'You' : 'Rival';
    if (l.sunk) return `<b>${who} sank a ${l.sunk}-ship!</b>`;
    return `<b>${who}: ${l.hit ? 'HIT, again!' : 'miss'}</b>`;
  };

  function render() {
    const placing = s.phase === 'place' || s.phase === 'wait';
    const mineTurn = s.turn === mine;
    root.classList.toggle('over', s.phase === 'reveal');
    root.querySelector('.sb-side').hidden = placing;
    second.hidden = !(s.phase === 'place');
    primary.hidden = s.phase === 'wait';
    second.textContent = 'Shuffle';
    const last = s.last;
    if (placing) {
      mainCap.textContent = `Your fleet ${mine ? '■' : '●'}`;
      main.classList.add('own');
      paint(main, { ships: s.ships });
      primary.textContent = 'Ready';
      primary.disabled = false;
      status.textContent = s.phase === 'wait' ? 'Waiting for your rival...' : `Drag to move, tap to turn ${time}`;
    } else if (s.phase === 'battle') {
      mainCap.textContent = 'Rival waters';
      ownCap.textContent = `You ${mine ? '■' : '●'}`;
      main.classList.remove('own');
      paint(main, { shots: s.shots, sunk: s.sunk, mark: aim, newest: last?.by === mine ? last.c : null });
      paint(own, { ships: s.ships, shots: s.incoming, sunk: s.lost, newest: last && last.by !== mine ? last.c : null });
      status.textContent = mineTurn ? `Your shot ${time}` : 'Rival is aiming...';
      info.innerHTML = `<p>${lastText()}</p><p>Rival ships<br>${fleetLeft(s.sunk)}</p><p>Your ships<br>${fleetLeft(s.lost)}</p>`;
      primary.textContent = aim === null ? 'Pick a square' : 'Fire!';
      primary.disabled = !mineTurn || aim === null || s.pending !== null;
    } else {
      mainCap.textContent = 'Rival fleet';
      ownCap.textContent = `Your fleet ${mine ? '■' : '●'}`;
      main.classList.remove('own');
      paint(main, { ships: s.rival || [], shots: s.shots, sunk: s.sunk, foe: true });
      paint(own, { ships: s.ships, shots: s.incoming, sunk: s.lost });
      status.textContent = s.winner === mine ? 'You sank them all!' : 'Your fleet is gone';
      info.innerHTML = `<p>${s.rival ? 'Both fleets checked.' : 'Checking...'}</p>`;
      primary.textContent = s.done[mine] ? 'Waiting...' : `Continue ${time}`;
      primary.disabled = !s.rival || s.done[mine];
    }
    if (last !== seen) {
      seen = last;
      if (last) sfx(last.sunk ? 'boom' : last.hit ? 'hit' : 'shot');
    }
  }

  const cellAt = (e) => {
    const r = main.getBoundingClientRect();
    const at = (v, start, size) => Math.max(0, Math.min(N - 1, Math.floor(((v - start) / size) * N)));
    return { x: at(e.clientX, r.left, r.width), y: at(e.clientY, r.top, r.height) };
  };
  main.addEventListener('pointerdown', (e) => {
    const { x, y } = cellAt(e);
    const c = y * N + x;
    if (s.phase === 'battle' && s.turn === mine && !s.shots.has(c)) { aim = c; sfx('tap'); render(); }
    if (s.phase !== 'place' || drag) return;
    const i = s.ships.findIndex((ship) => cellsOf(ship).includes(c));
    if (i < 0) return;
    drag = { id: e.pointerId, i, c, dx: x - s.ships[i].x, dy: y - s.ships[i].y, moved: false };
    main.setPointerCapture?.(e.pointerId);
  });
  main.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId || s.phase !== 'place') return;
    const { x, y } = cellAt(e);
    if (y * N + x !== drag.c) drag.moved = true;
    const next = drag.moved && moveShip(s.ships, drag.i, x - drag.dx, y - drag.dy);
    if (next) { s.ships = next; render(); }
  });
  main.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved && s.phase === 'place') { s.ships = rotateShip(s.ships, drag.i, drag.c); sfx('tap'); render(); }
    drag = null;
  });
  main.addEventListener('pointercancel', () => { drag = null; });
  second.addEventListener('click', () => { if (s.phase === 'place') { s.ships = randomFleet(); sfx('tap'); render(); } });
  primary.addEventListener('click', () => {
    if (s.phase === 'place') client.ready();
    else if (s.phase === 'reveal') client.done();
    else if (aim !== null && client.shoot(aim)) aim = null;
    render();
  });

  clock = turnClock(() => {
    if (s.phase === 'place') return ['place', PLACE_TIME, client.auto];
    if (s.phase === 'battle' && s.turn === mine && s.pending === null) return [`shot${s.shots.size}`, SHOT_TIME, () => { aim = null; client.auto(); }];
    if (s.phase === 'reveal' && s.rival && !s.done[mine]) return ['done', DONE_TIME, client.auto];
    return null;
  }, (t) => { if (t !== time) { time = t; render(); } });
  render();
  clock.sync();

  return { message: client.message, freeze: clock.freeze, destroy: clock.destroy };
}

export default twoPhoneGame({
  id: 'seabattle',
  name: 'Sea Battle',
  icon: '🚢',
  rule: 'Hide your fleet, then take turns firing at your rival\'s.',
  control: 'Drag ships to place them. Tap a square, then Fire.',
  help: [
    'Drag a ship to move it, tap it to turn it, or shuffle. You have 60 seconds.',
    'Each fleet has ships of 4, 3, 3 and 2 squares on an 8 by 8 sea. Ships may touch.',
    'Tap a square in the rival\'s waters, then Fire. A hit shoots again, a miss passes.',
    'After 30 seconds without firing, a random square is fired for you.',
    'Sink all four ships to win. Then both fleets are revealed and checked.',
  ],
}, { version: 1, css: CSS, create });
