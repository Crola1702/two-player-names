// Block Rush: each phone simulates its own well. Only junk rows and a picture of the well travel.
import { twoPhoneGame } from '../duo.js';
import { COLORS, NAMES, sfx } from '../engine.js';

export const COLS = 10;
export const HIDDEN = 2; // spawn rows above the visible 20
export const ROWS = 20 + HIDDEN;
export const JUNK = 8;
/** Rows sent for clearing 0, 1, 2, 3 or 4 lines at once. */
export const ATTACK = [0, 0, 1, 2, 4];
const LOCK = 0.5;
const RESETS = 15;
const WARN = 1; // junk waits this long, so it can still be cancelled
const SUDDEN = 150;
const READY = 2;

const shape = (...rows) => rows.map((r) => [...r].map(Number));
/** The seven four-cell shapes, in square boxes so they rotate in place. Index + 1 is the cell value. */
export const SHAPES = [
  shape('0000', '1111', '0000', '0000'), shape('11', '11'), shape('010', '111', '000'), shape('011', '110', '000'),
  shape('110', '011', '000'), shape('100', '111', '000'), shape('001', '111', '000'),
];
export const HUES = ['', '#ff8a5b', '#a99bff', '#2ec4a6', '#e86fc0', '#c5d152', '#d9a066', '#7fb2d9', '#6d7088'];

export const turned = (m) => m.map((row, y) => row.map((_, x) => m[m.length - 1 - x][y]));

/** Deals piece ids 1..7, each exactly once per bag of seven. */
export function makeBag(random) {
  let bag = [];
  return () => {
    if (!bag.length) {
      bag = [1, 2, 3, 4, 5, 6, 7];
      for (let i = 6; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop();
  };
}

export const cells = ({ m, x, y }) => m.flatMap((row, dy) => row.flatMap((v, dx) => (v ? [[x + dx, y + dy]] : [])));
export const fits = (board, piece) => cells(piece).every(([x, y]) => x >= 0 && x < COLS && y >= 0 && y < ROWS && !board[y][x]);
const emptyRow = () => Array(COLS).fill(0);

export function createWell(random, hole = () => Math.floor(Math.random() * COLS)) {
  const bag = makeBag(random);
  const w = { board: Array.from({ length: ROWS }, emptyRow), next: [bag(), bag(), bag()], bag, hole, hold: 0, held: false, pending: [], out: 0, lines: 0, over: false };
  spawn(w);
  return w;
}

function spawn(w, id) {
  if (!id) {
    id = w.next.shift();
    w.next.push(w.bag());
  }
  const m = SHAPES[id - 1];
  w.piece = { id, m, x: Math.floor((COLS - m.length) / 2), y: 1 };
  if (!fits(w.board, w.piece)) w.piece.y = 0;
  if (!fits(w.board, w.piece)) w.over = true;
  w.fall = 0;
  w.rest = 0;
  w.resets = 0;
}

function place(w, change) {
  const piece = { ...w.piece, ...change };
  if (w.over || !fits(w.board, piece)) return false;
  w.piece = piece;
  return true;
}
/** A successful shift or turn postpones locking, a limited number of times. */
const nudged = (w, ok) => {
  if (ok && w.rest && w.resets < RESETS) { w.rest = 0; w.resets++; }
  return ok;
};
export const shift = (w, dx) => nudged(w, place(w, { x: w.piece.x + dx }));
/** Clockwise, nudging away from walls and floor when the turned shape does not fit. */
export function rotate(w) {
  const m = turned(w.piece.m);
  const { x, y } = w.piece;
  return nudged(w, [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [-2, 0], [2, 0], [0, -2]]
    .some(([dx, dy]) => place(w, { m, x: x + dx, y: y + dy })));
}
export function ghost(w) {
  const piece = { ...w.piece };
  while (fits(w.board, { ...piece, y: piece.y + 1 })) piece.y++;
  return piece;
}
export function hold(w) {
  if (w.over || w.held) return false;
  const { id } = w.piece;
  spawn(w, w.hold);
  w.hold = id;
  w.held = true;
  return true;
}

export function clearLines(board) {
  const kept = board.filter((row) => row.some((v) => !v));
  const n = board.length - kept.length;
  board.splice(0, board.length, ...Array.from({ length: n }, emptyRow), ...kept);
  return n;
}
/** Clears first eat the junk on its way (oldest first). Returns what is left to send. */
export function cancel(pending, attack) {
  while (attack && pending.length) {
    const used = Math.min(attack, pending[0].k);
    attack -= used;
    pending[0].k -= used;
    if (!pending[0].k) pending.shift();
  }
  return attack;
}
/** Pushes k junk rows with one shared hole up from the floor. True if blocks left the top. */
export function addJunk(board, k, hole) {
  const lost = board.splice(0, k).some((row) => row.some(Boolean));
  for (let i = 0; i < k; i++) board.push(emptyRow().map((_, x) => (x === hole ? 0 : JUNK)));
  return lost;
}

export function lockPiece(w) {
  const spots = cells(w.piece);
  for (const [x, y] of spots) w.board[y][x] = w.piece.id;
  if (spots.every(([, y]) => y < HIDDEN)) { w.over = true; return; }
  const n = clearLines(w.board);
  w.lines += n;
  if (n) w.out += cancel(w.pending, ATTACK[n]);
  else {
    while (w.pending.length && w.pending[0].age >= WARN) if (addJunk(w.board, w.pending.shift().k, w.hole())) w.over = true;
    if (w.over) return;
  }
  w.held = false;
  spawn(w);
}
export function drop(w) {
  if (w.over) return;
  w.piece = ghost(w);
  lockPiece(w);
}

/** Seconds per row: 0.8 at the start, 15% faster every 20 seconds. */
export const gravity = (time) => Math.max(0.07, 0.8 * 0.85 ** Math.floor(time / 20));
/** Seconds between the extra junk rows of sudden death, shrinking until nobody can keep up. */
export const suddenGap = (time) => Math.max(0.25, 6 * 0.9 ** ((time - SUDDEN) / 4));

export function tickWell(w, dt, time, soft) {
  if (w.over) return;
  for (const p of w.pending) p.age += dt;
  if (!fits(w.board, { ...w.piece, y: w.piece.y + 1 })) {
    w.rest += dt;
    if (w.rest >= LOCK) lockPiece(w);
    return;
  }
  w.rest = 0;
  const step = soft ? Math.min(0.045, gravity(time)) : gravity(time);
  w.fall += dt;
  while (w.fall >= step && place(w, { y: w.piece.y + 1 })) w.fall -= step;
}

/** 200 digits of the visible well, the falling piece included. */
export function picture(w) {
  const board = w.board.map((row) => [...row]);
  if (!w.over) for (const [x, y] of cells(w.piece)) board[y][x] = w.piece.id;
  return board.slice(HIDDEN).map((row) => row.join('')).join('');
}

export function createMatch({ mine, random, send, end, hole }) {
  const well = createWell(random, hole);
  const s = { well, time: -READY, rival: '0'.repeat(200), rivalJunk: 0 };
  let sent = 0;
  let got = 0;
  let shown = '';
  let wait = 0;
  let sudden = SUDDEN;
  let over = false;

  function flush() {
    if (well.out) {
      send({ t: 'junk', id: ++sent, k: well.out });
      well.out = 0;
      sfx('shot');
    }
    if (well.over && !over) {
      over = true;
      sfx('boom');
      end(1 - mine, `${NAMES[mine]} topped out`);
    }
  }
  const junkTotal = () => well.pending.reduce((n, p) => n + p.k, 0);

  return {
    state: s,
    junkTotal,
    act(name) {
      if (s.time < 0 || well.over) return;
      if (name === 'left') shift(well, -1);
      else if (name === 'right') shift(well, 1);
      else if (name === 'rotate') rotate(well);
      else if (name === 'drop') { drop(well); sfx('tap'); }
      else if (name === 'hold') hold(well);
      flush();
    },
    tick(dt, soft) {
      s.time += dt;
      if (s.time < 0) return;
      tickWell(well, dt, s.time, soft);
      if (s.time >= sudden && !well.over) {
        sudden = s.time + suddenGap(s.time);
        const lost = addJunk(well.board, 1, well.hole());
        // The falling piece rides up with the stack.
        while (well.piece.y > 0 && !fits(well.board, well.piece)) well.piece = { ...well.piece, y: well.piece.y - 1 };
        if (lost || !fits(well.board, well.piece)) well.over = true;
      }
      flush();
      wait -= dt;
      if (wait <= 0) {
        const now = picture(well) + junkTotal();
        if (now !== shown) {
          shown = now;
          wait = 0.15;
          send({ t: 'well', g: picture(well), q: Math.min(99, junkTotal()) }, true);
        }
      }
    },
    message(m) {
      if (m.t === 'junk') {
        if (!Number.isInteger(m.id) || m.id <= got || !Number.isInteger(m.k) || m.k < 1 || m.k > ATTACK[4] || junkTotal() + m.k > 40) return;
        got = m.id;
        well.pending.push({ k: m.k, age: 0 });
        sfx('hit');
      } else if (m.t === 'well') {
        if (typeof m.g !== 'string' || !/^[0-8]{200}$/.test(m.g) || !Number.isInteger(m.q) || m.q < 0 || m.q > 99) return;
        s.rival = m.g;
        s.rivalJunk = m.q;
      }
    },
  };
}

const css = `
.br { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 6px; padding: 6px; }
.br-view { flex: 1; min-height: 0; position: relative; }
.br-pad { flex: none; display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 58px; gap: 8px; grid-template-areas: 'left right turn turn' 'soft soft hold drop'; }
.br-pad button { font-size: 24px; font-weight: 900; border-bottom: 5px solid #0007; }
.br-pad button.on { transform: translateY(2px); border-bottom-width: 3px; filter: brightness(1.6); }
@media (max-height: 700px) { .br-pad { grid-auto-rows: 50px; gap: 6px; } }
`;
const PAD = [['left', '◀', 'Move left'], ['right', '▶', 'Move right'], ['rotate', '↻', 'Rotate'], ['soft', '▼', 'Soft drop'], ['hold', 'Hold', 'Hold piece'], ['drop', '⤓', 'Hard drop']];
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'rotate', ArrowDown: 'soft', Space: 'drop', KeyC: 'hold', ShiftLeft: 'hold' };
const REPEAT = new Set(['left', 'right']);
const DELAY = 0.17;
const RATE = 0.05;

function create(api) {
  const { mine } = api;
  api.el.innerHTML = `<div class="br"><div class="br-view"><canvas aria-label="Your well, next pieces and your rival's well"></canvas></div>
    <div class="br-pad">${PAD.map(([id, label, name]) => `<button data-id="${id}" style="grid-area:${id === 'rotate' ? 'turn' : id}" aria-label="${name}">${label}</button>`).join('')}</div></div>`;
  const view = api.el.querySelector('.br-view');
  const canvas = view.firstChild;
  const g = canvas.getContext('2d');
  const match = createMatch({ mine, random: api.random, send: api.send, end: api.end });
  const s = match.state;
  const well = s.well;
  const life = new AbortController();
  const opt = { signal: life.signal };
  const held = new Map(); // pointer id or key -> { id, t }
  let frozen = false;
  let swipe = null;
  let cell = 20;
  let raf = 0;
  let last = 0;

  const light = () => api.el.querySelectorAll('.br-pad button').forEach((b) => b.classList.toggle('on', [...held.values()].some((h) => h.id === b.dataset.id)));
  const release = () => { held.clear(); swipe = null; light(); };
  const press = (key, id) => {
    if (frozen || held.has(key)) return;
    held.set(key, { id, t: DELAY });
    if (id !== 'soft') match.act(id);
    light();
  };
  const lift = (key) => { if (held.delete(key)) light(); };
  for (const b of api.el.querySelectorAll('.br-pad button')) {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      press(e.pointerId, b.dataset.id);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, (e) => lift(e.pointerId));
  }
  addEventListener('keydown', (e) => {
    const id = KEYS[e.code];
    if (!id || e.target.closest?.('.duo-panel, #help')) return;
    e.preventDefault();
    if (!e.repeat) press(e.code, id);
  }, opt);
  addEventListener('keyup', (e) => lift(e.code), opt);
  addEventListener('blur', release, opt);

  // On the well itself: drag sideways to move, tap to rotate, flick down to drop.
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (frozen || swipe) return;
    canvas.setPointerCapture?.(e.pointerId);
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, t: e.timeStamp };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (swipe?.id !== e.pointerId || Math.abs(e.clientY - swipe.y) > Math.abs(e.clientX - swipe.x0) + cell) return;
    for (; Math.abs(e.clientX - swipe.x) >= cell; swipe.x += Math.sign(e.clientX - swipe.x) * cell) match.act(e.clientX > swipe.x ? 'right' : 'left');
  });
  canvas.addEventListener('pointerup', (e) => {
    if (swipe?.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x0;
    const dy = e.clientY - swipe.y;
    const quick = e.timeStamp - swipe.t < 300;
    if (quick && dy > cell * 2 && dy > Math.abs(dx) * 1.5) match.act('drop');
    else if (quick && Math.hypot(dx, dy) < 12) match.act('rotate');
    swipe = null;
  });
  for (const type of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (e) => { if (swipe?.id === e.pointerId) swipe = null; });

  function block(x, y, size, v, alpha = 1) {
    g.globalAlpha = alpha;
    g.fillStyle = HUES[v];
    g.beginPath();
    g.roundRect(x + 0.5, y + 0.5, size - 1, size - 1, size * 0.3);
    g.fill();
    g.fillStyle = v === JUNK ? '#0005' : '#fff6';
    g.beginPath();
    g.arc(x + size * (v === JUNK ? 0.5 : 0.33), y + size * (v === JUNK ? 0.5 : 0.33), size * 0.13, 0, 7);
    g.fill();
    g.globalAlpha = 1;
  }
  function label(str, x, y, color = '#fff', size = 14, align = 'left') {
    g.font = `900 ${size}px system-ui, sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'top';
    g.fillStyle = color;
    g.fillText(str, x, y);
  }
  function frameBox(x, y, w, h, color) {
    g.fillStyle = '#05060f';
    g.fillRect(x, y, w, h);
    g.lineWidth = 2;
    g.strokeStyle = color;
    g.strokeRect(x - 1, y - 1, w + 2, h + 2);
  }
  function small(id, x, y, size) {
    if (!id) return;
    const spots = cells({ m: SHAPES[id - 1], x: 0, y: 0 });
    const top = Math.min(...spots.map(([, cy]) => cy));
    for (const [cx, cy] of spots) block(x + cx * size, y + (cy - top) * size, size, id);
  }

  function draw() {
    const W = view.clientWidth;
    const H = view.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    cell = Math.max(4, Math.floor(Math.min((H - 4) / 20, (W - 116) / 10)));
    const x0 = 10;
    const y0 = Math.max(2, Math.floor((H - cell * 20) / 2));
    const me = COLORS[mine];
    frameBox(x0, y0, cell * 10, cell * 20, me);
    well.board.slice(HIDDEN).forEach((row, y) => row.forEach((v, x) => v && block(x0 + x * cell, y0 + y * cell, cell, v)));
    if (!well.over) {
      const spots = (p, alpha) => cells(p).forEach(([x, y]) => y >= HIDDEN && block(x0 + x * cell, y0 + (y - HIDDEN) * cell, cell, p.id, alpha));
      spots(ghost(well), 0.25);
      spots(well.piece);
    }
    const junk = match.junkTotal();
    if (junk) { // a striped meter beside the well
      const h = Math.min(20, junk) * cell;
      g.fillStyle = '#ffe36b';
      for (let y = 0; y < h; y += 8) g.fillRect(2, y0 + cell * 20 - y - 6, 5, 6);
    }

    const sx = x0 + cell * 10 + 12;
    const side = W - sx - 2;
    const mini = Math.max(2, Math.floor(Math.min(side / 10, (H - 170) / 20, 11)));
    label(`RIVAL ${mine ? '●' : '■'}`, sx, y0, COLORS[1 - mine]);
    frameBox(sx, y0 + 20, mini * 10, mini * 20, COLORS[1 - mine]);
    [...s.rival].forEach((v, i) => v !== '0' && block(sx + (i % 10) * mini, y0 + 20 + Math.floor(i / 10) * mini, mini, Number(v)));
    let y = y0 + 26 + mini * 20;
    if (s.rivalJunk) label(`Incoming ${s.rivalJunk}`, sx, y);
    y += 20;
    const size = Math.max(6, Math.floor(Math.min(12, side / 9)));
    label('NEXT', sx, y);
    label('HOLD', sx + side / 2, y);
    well.next.forEach((id, i) => small(id, sx, y + 20 + i * size * 2.6, size));
    small(well.hold, sx + side / 2, y + 20, size);

    const cx = x0 + cell * 5;
    const banner = (str, sub) => {
      g.fillStyle = '#000b';
      g.fillRect(x0, y0 + cell * 7, cell * 10, cell * 5);
      label(str, cx, y0 + cell * 8, '#ffe36b', 24, 'center');
      label(sub, cx, y0 + cell * 8 + 34, '#fff', 14, 'center');
    };
    if (s.time < 0) banner(String(Math.ceil(-s.time)), `You are ${mine ? 'RED ■' : 'BLUE ●'}`);
    else if (frozen) banner('PAUSED', 'Waiting for rival');
    else if (junk) label(`▲ ${junk} junk coming`, cx, y0 + 4, '#ffe36b', 14, 'center');
    else if (s.time >= SUDDEN) label('SUDDEN DEATH', cx, y0 + 4, '#ffe36b', 14, 'center');
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!frozen) {
      let soft = false;
      for (const h of held.values()) {
        if (h.id === 'soft') soft = true;
        else if (REPEAT.has(h.id)) {
          h.t -= dt;
          if (h.t <= 0) { h.t += RATE; match.act(h.id); }
        }
      }
      match.tick(dt, soft);
    }
    draw();
  }
  raf = requestAnimationFrame(frame);

  return {
    message: match.message,
    freeze(on) { frozen = on; release(); },
    destroy() {
      cancelAnimationFrame(raf);
      life.abort();
    },
  };
}

export default twoPhoneGame({
  id: 'blockrush',
  name: 'Block Rush',
  icon: '🧱',
  rule: 'Stack blocks, clear lines and bury your rival in junk rows.',
  control: 'Buttons, or drag, tap and flick on your well.',
  help: [
    '◀ ▶ move, ↻ rotates, ▼ drops faster, ⤓ drops at once. Hold saves a piece for later, once per drop.',
    'On your well you can drag sideways to move, tap to rotate and flick down to drop.',
    'Both players get the same pieces. Clearing 2, 3 or 4 lines at once sends 1, 2 or 4 junk rows.',
    'Junk waits a second: your own clears cancel it. Otherwise it rises when a piece lands without clearing.',
    'It gets faster all the time. After 150 seconds sudden death adds junk to both wells.',
    'The first one to fill the well loses.',
  ],
}, { version: 1, css, create });
