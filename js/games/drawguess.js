// Draw & Guess on two phones. The drawer's phone owns the secret word, the clock and the judging:
// the other phone only ever gets the masked hint until the turn is over.
import { twoPhoneGame } from '../duo.js';
import { COLORS, NAMES, sfx, winnerOf } from '../engine.js';
import WORDS from './drawguess-words.js';

export const TURNS = 6; // three each
export const TURN = 70;
export const PICK = 20;
export const REVEAL = 5;
export const INKS = [['Black', '#1c1c28'], ['Red', '#e5383b'], ['Blue', '#2a6fdb'], ['Green', '#23964f'], ['Yellow', '#f5b700'], ['Brown', '#8d5a2b']];
export const SIZES = [7, 18, 45]; // in paper units (the paper is 1000 x 1000)
const FLUSH = 0.06;
const BATCH = 200; // numbers per message
const MAX_NUMBERS = 20000;
const MAX_STROKES = 600;

/** Lower case, no accents (the ñ is a letter and stays), no leading article, single spaces. */
export function normalise(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/(n\u0303)|\p{M}/gu, (_, enye) => enye || '').normalize('NFC')
    .trim().replace(/\s+/g, ' ').replace(/^(el|la|los|las|un|una|unos|unas) (?=.)/, '');
}

/** 'right', 'close' (one letter added, missing, wrong or swapped) or 'no'. */
export function judge(guess, word) {
  const a = normalise(guess);
  const b = normalise(word);
  if (a === b) return 'right';
  if (b.length < 3 || Math.abs(a.length - b.length) > 1) return 'no';
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (s, k) => s.slice(i + k);
  const slip = a.length > b.length ? rest(a, 1) === rest(b, 0)
    : a.length < b.length ? rest(a, 0) === rest(b, 1)
      : rest(a, 1) === rest(b, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
  return slip ? 'close' : 'no';
}

/** [guesser, drawer] points: faster is better, and the drawer gets half. */
export function points(left, solved) {
  const g = solved ? 40 + Math.round((60 * left) / TURN) : 0;
  return [g, Math.round(g / 2)];
}

export const drawerOf = (round, turn) => (round - 1 + turn) % 2;

/** Letter slots. One letter shows after 40% of the time and another after 70%, never more than half. */
export function mask(word, spent, order) {
  const shown = order.slice(0, Math.min(Math.floor(order.length / 2), spent >= 0.7 ? 2 : spent >= 0.4 ? 1 : 0));
  return [...word].map((c, i) => (c === ' ' || shown.includes(i) ? c : '_')).join('');
}

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isWord = (s) => typeof s === 'string' && /^[a-záéíóúüñ_ ]{1,24}$/.test(s);
export const validInk = (m) => int(m.s, 0, MAX_STROKES - 1) && int(m.c, 0, INKS.length - 1) && int(m.w, 0, SIZES.length - 1)
  && Array.isArray(m.p) && m.p.length >= 2 && m.p.length <= BATCH && m.p.length % 2 === 0 && m.p.every((v) => int(v, 0, 1000));

export function createMatch({ mine, round, send, end, random = Math.random, onChange = () => {}, onInk = () => {} }) {
  const used = new Set();
  const s = { turn: -1, scores: [0, 0], strokes: [] };
  let order = [];
  let pending = null;
  let flushIn = 0;
  let numbers = 0;
  let second = 0;
  let over = false;
  const drawing = () => s.drawer === mine;

  function deal() {
    const free = WORDS.filter((w) => !used.has(w));
    return Array.from({ length: 3 }, () => free.splice(Math.floor(random() * free.length), 1)[0]);
  }
  function startTurn(turn) {
    Object.assign(s, { turn, drawer: drawerOf(round, turn), phase: 'pick', left: PICK, word: null, hint: '', result: null,
      strokes: [], skips: [false, false], guess: '', feedback: '' });
    pending = null;
    numbers = 0;
    s.words = drawing() ? deal() : [];
    onInk();
    onChange();
  }
  function flush() {
    if (pending) send({ t: 'ink', turn: s.turn, ...pending });
    pending = null;
  }
  const sendHint = (t) => send({ t, turn: s.turn, left: Math.ceil(s.left), mask: s.hint });

  function pick(i) {
    if (s.phase !== 'pick' || !drawing() || !s.words[i]) return;
    s.word = s.words[i];
    order = [...s.word].map((c, k) => [c === ' ' ? 2 : random(), k]).filter(([r]) => r < 2).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
    s.phase = 'draw';
    s.left = TURN;
    second = TURN;
    s.hint = mask(s.word, 0, order);
    sendHint('go');
    onChange();
  }

  function show(word, left, solved) {
    s.phase = 'reveal';
    s.left = REVEAL;
    used.add(word);
    const [guesser, drawer] = points(left, solved);
    s.scores[1 - s.drawer] += guesser;
    s.scores[s.drawer] += drawer;
    s.result = { word, solved, gain: s.drawer === mine ? [drawer, guesser] : [guesser, drawer] };
    pending = null;
    sfx(solved ? 'good' : 'bad');
    onChange();
  }
  /** Drawer only: ends the turn and tells the guesser the word. */
  function reveal(solved) {
    flush();
    const left = Math.max(0, Math.ceil(s.left));
    send({ t: 'reveal', turn: s.turn, word: s.word, left, solved });
    show(s.word, left, solved);
  }

  function addInk({ s: id, c, w, p }) {
    let stroke = s.strokes.at(-1);
    if (numbers + p.length > MAX_NUMBERS || (stroke?.s !== id && s.strokes.length >= MAX_STROKES)) return false;
    if (stroke?.s !== id) s.strokes.push(stroke = { s: id, c, w, p: [] });
    stroke.p.push(...p);
    numbers += p.length;
    onInk();
    return true;
  }
  /** x and y are paper units, 0..1000. `fresh` starts a new stroke. */
  function pen(c, w, x, y, fresh) {
    if (s.phase !== 'draw' || !drawing()) return;
    const last = s.strokes.at(-1);
    if (!fresh && !last) return;
    const id = fresh ? (last ? last.s + 1 : 0) : last.s;
    const point = [x, y].map((v) => Math.round(Math.max(0, Math.min(1000, v))));
    const ink = fresh ? { s: id, c, w, p: point } : { s: id, c: last.c, w: last.w, p: point };
    if (!addInk(ink)) return;
    if (pending && (pending.s !== id || pending.p.length >= BATCH)) flush();
    if (pending) pending.p.push(...point);
    else pending = { ...ink, p: [...point] };
  }
  function edit(t) {
    if (t === 'clear') s.strokes = [];
    else s.strokes.pop();
    numbers = s.strokes.reduce((n, k) => n + k.p.length, 0);
    onInk();
  }
  function erase(t) { // 'undo' or 'clear'
    if (s.phase !== 'draw' || !drawing()) return;
    flush();
    send({ t, turn: s.turn });
    edit(t);
  }

  /** A turn is skipped, with no points for anyone, only when both players ask for it. */
  function skipped(who) {
    s.skips[who] = true;
    if (drawing() && s.skips[0] && s.skips[1]) reveal(false);
    else onChange();
  }
  function skip() {
    if (s.phase !== 'draw' || s.skips[mine]) return;
    send({ t: 'skip', turn: s.turn });
    skipped(mine);
  }

  function guess(text) {
    const said = String(text).trim().slice(0, 24);
    if (s.phase !== 'draw' || drawing() || !said) return;
    s.guess = said;
    s.feedback = '';
    send({ t: 'guess', turn: s.turn, text: said });
    onChange();
  }

  function tick(dt) {
    if (over) return;
    s.left -= dt;
    if (s.phase === 'pick') {
      if (drawing() && s.left <= 0) pick(0);
    } else if (s.phase === 'draw') {
      if (!drawing()) return;
      flushIn -= dt;
      if (flushIn <= 0) { flush(); flushIn = FLUSH; }
      if (s.left <= 0) reveal(false);
      else if (Math.ceil(s.left) < second) {
        second = Math.ceil(s.left);
        s.hint = mask(s.word, 1 - s.left / TURN, order);
        sendHint('tick');
        onChange();
      }
    } else if (drawing() && s.left <= 0) {
      if (s.turn + 1 < TURNS) {
        send({ t: 'next', turn: s.turn + 1 });
        startTurn(s.turn + 1);
      } else {
        over = true;
        end(winnerOf(...s.scores), `Blue ${s.scores[0]} points, Red ${s.scores[1]} points`);
      }
    }
  }

  function message(m) {
    if (m.t === 'next') {
      if (s.phase === 'reveal' && !drawing() && m.turn === s.turn + 1 && m.turn < TURNS) startTurn(m.turn);
      return;
    }
    if (m.turn !== s.turn) return;
    if (m.t === 'skip') {
      if (s.phase === 'draw') skipped(1 - mine);
      return;
    }
    if (drawing()) {
      if (m.t !== 'guess' || s.phase !== 'draw' || typeof m.text !== 'string' || !m.text.trim() || m.text.length > 24) return;
      const verdict = judge(m.text, s.word);
      s.guess = m.text.trim();
      s.feedback = verdict;
      if (verdict === 'right') reveal(true);
      else { send({ t: 'said', turn: s.turn, close: verdict === 'close' }); onChange(); }
      return;
    }
    const hinted = () => int(m.left, 0, TURN) && typeof m.mask === 'string' && isWord(m.mask);
    if ((m.t === 'go' && s.phase === 'pick') || (m.t === 'tick' && s.phase === 'draw')) {
      if (!hinted()) return;
      s.phase = 'draw';
      s.left = m.left;
      s.hint = m.mask;
      onChange();
    } else if (s.phase !== 'draw') return;
    else if (m.t === 'ink') { if (validInk(m)) addInk(m); }
    else if (m.t === 'undo' || m.t === 'clear') edit(m.t);
    else if (m.t === 'said' && typeof m.close === 'boolean') {
      s.feedback = m.close ? 'close' : 'no';
      if (m.close) sfx('tap');
      onChange();
    } else if (m.t === 'reveal' && isWord(m.word) && int(m.left, 0, TURN) && typeof m.solved === 'boolean') show(m.word, m.left, m.solved);
  }

  startTurn(0);
  return { state: s, pick, pen, erase, skip, guess, tick, message };
}

const css = `
.dg { position: absolute; left: 0; right: 0; top: 0; height: 100%; display: flex; flex-direction: column; gap: 4px; padding: 4px 6px 6px; text-align: center; }
.dg-top { display: flex; justify-content: space-between; font-size: 14px; font-weight: 800; }
.dg-hint { font-size: 18px; font-weight: 900; min-height: 26px; line-height: 26px; white-space: pre-wrap; }
.dg-stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
.dg-paper { position: relative; background: #fff; border-radius: 8px; overflow: hidden; }
.dg-cover { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 10px; align-items: center; justify-content: center; padding: 10px; background: #14162ee8; font-size: 16px; font-weight: 800; overflow: hidden; }
.dg-cover button { min-height: 48px; width: min(80%, 240px); font-size: 18px; font-weight: 800; background: #2fbf71; }
.dg-cover strong { font-size: 30px; }
.dg-feed { font-size: 15px; font-weight: 700; min-height: 20px; line-height: 20px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.dg-row { display: flex; gap: 6px; justify-content: center; margin-top: 6px; }
.dg-row button { min-width: 44px; min-height: 44px; font-size: 14px; font-weight: 800; padding: 0 8px; }
.dg-row .ink { width: 46px; border: 3px solid #fff5; font-size: 20px; text-shadow: 0 0 3px #000; }
.dg-row button[aria-pressed="true"] { border: 3px solid #fff; background-clip: padding-box; outline: 3px solid #2fbf71; outline-offset: -6px; }
.dg-row i { display: block; margin: auto; border-radius: 50%; background: #fff; }
.dg-guess { display: flex; gap: 6px; }
.dg-guess input { flex: 1; min-width: 0; min-height: 46px; font: 700 18px system-ui, sans-serif; border: 0; border-radius: 10px; padding: 0 12px; background: #fff; color: #000; user-select: text; -webkit-user-select: text; }
.dg-guess button { min-width: 76px; min-height: 46px; font-weight: 800; background: #2fbf71; }
.dg.kb .dg-hint { font-size: 16px; min-height: 22px; line-height: 22px; }
.dg.kb .dg-skip { display: none; }
`;

function create(api) {
  const { mine } = api;
  api.el.innerHTML = `<div class="dg"><div class="dg-top"><span></span><span></span><span></span></div><div class="dg-hint"></div>
    <div class="dg-stage"><div class="dg-paper"><canvas aria-label="Drawing paper"></canvas><div class="dg-cover" hidden></div></div></div>
    <div class="dg-feed" role="status"></div><div class="dg-tools"></div></div>`;
  const $ = (q) => api.el.querySelector(q);
  const root = $('.dg');
  const top = root.querySelector('.dg-top').children;
  const [hint, stage, paper, canvas, cover, feed, tools] = ['.dg-hint', '.dg-stage', '.dg-paper', 'canvas', '.dg-cover', '.dg-feed', '.dg-tools'].map($);
  const g = canvas.getContext('2d');
  const life = new AbortController();
  const opt = { signal: life.signal };
  let colour = 0;
  let size = 1;
  let finger = null;
  let frozen = false;
  let built = '';
  let dirty = true;
  let changed = true;
  let raf = 0;
  let last = 0;

  const match = createMatch({
    mine, round: api.round, send: api.send, end: api.end,
    onChange: () => { changed = true; },
    onInk: () => { dirty = true; },
  });
  const s = match.state;

  const el = (tag, props, parent) => parent.appendChild(Object.assign(document.createElement(tag), props));
  // On pointerdown, because Chrome sends no click for the first tap after a drag (a stroke), and it keeps
  // the keyboard open. `click` still covers a real keyboard.
  const button = (parent, label, run, props) => {
    const b = el('button', { type: 'button', textContent: label, ...props }, parent);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!frozen) run(); });
    b.addEventListener('click', (e) => { if (!frozen && e.detail === 0) run(); });
    return b;
  };
  const mark = () => tools.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(b.dataset.k === 'c' ? colour : size)));

  function build() {
    tools.textContent = '';
    cover.textContent = '';
    cover.hidden = s.phase === 'draw';
    finger = null;
    const me = s.drawer === mine;
    const rival = `${NAMES[1 - mine]} ${mine ? '●' : '■'}`;
    if (s.phase === 'pick') {
      el('p', { textContent: me ? 'Your turn to draw. Pick a word:' : `${rival} is picking a word...` }, cover);
      s.words.forEach((w, i) => button(cover, w, () => match.pick(i)));
    } else if (s.phase === 'reveal') {
      const { word, solved, gain } = s.result;
      el('p', { textContent: solved ? 'Guessed! The word was' : 'Not guessed. The word was' }, cover);
      el('strong', { textContent: word }, cover);
      el('p', { textContent: `You +${gain[0]}, rival +${gain[1]}` }, cover);
    } else if (me) {
      const inks = el('div', { className: 'dg-row' }, tools);
      INKS.forEach(([name, hex], i) => {
        const b = button(inks, '', () => { colour = i; mark(); }, { className: 'ink', ariaLabel: name });
        b.style.background = hex;
        Object.assign(b.dataset, { k: 'c', v: i });
        b.setAttribute('aria-pressed', 'false');
      });
      const rest = el('div', { className: 'dg-row' }, tools);
      SIZES.forEach((_, i) => {
        const b = button(rest, '', () => { size = i; mark(); }, { ariaLabel: ['Thin pen', 'Medium pen', 'Thick pen'][i] });
        const dot = el('i', {}, b);
        dot.style.width = dot.style.height = `${6 + i * 8}px`;
        Object.assign(b.dataset, { k: 'w', v: i });
        b.setAttribute('aria-pressed', 'false');
      });
      button(rest, 'Undo', () => match.erase('undo'));
      button(rest, 'Clear', () => match.erase('clear'));
      button(rest, 'Skip', () => match.skip(), { className: 'skip' });
      mark();
    } else {
      const form = el('form', { className: 'dg-guess' }, tools);
      const input = el('input', { type: 'text', maxLength: 24, placeholder: 'Your guess (Spanish)', autocomplete: 'off', spellcheck: false, enterKeyHint: 'send' }, form);
      input.setAttribute('autocapitalize', 'none');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('aria-label', 'Your guess');
      el('button', { textContent: 'Guess' }, form).addEventListener('pointerdown', (e) => e.preventDefault());
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (frozen) return;
        match.guess(input.value);
        input.value = '';
      });
      const row = el('div', { className: 'dg-row dg-skip' }, tools);
      button(row, 'Skip turn', () => match.skip(), { className: 'skip' });
    }
  }

  function update() {
    const key = `${s.turn}${s.phase}`;
    if (key !== built) { built = key; build(); }
    const me = s.drawer === mine;
    top[0].textContent = `Turn ${s.turn + 1}/${TURNS}`;
    top[1].textContent = `You ${s.scores[mine]} · Rival ${s.scores[1 - mine]}`;
    hint.textContent = s.phase !== 'draw' ? '' : me ? `Draw: ${s.word}`
      : `${[...s.hint].join(' ')}  (${s.hint.replaceAll(' ', '').length})`;
    feed.textContent = s.phase !== 'draw' ? ''
      : me ? (s.guess ? `Rival says "${s.guess}"${s.feedback === 'close' ? ' (close!)' : ''}` : 'Draw it. No letters or numbers!')
        : s.feedback === 'close' ? `"${s.guess}" is close!` : s.feedback === 'no' ? `Not "${s.guess}"` : 'What is it?';
    const skipButton = tools.querySelector('.skip');
    if (skipButton) {
      skipButton.textContent = s.skips[mine] ? 'Skip asked' : s.skips[1 - mine] ? 'Agree skip' : 'Skip';
      if (!me && !s.skips[0] && !s.skips[1]) skipButton.textContent = 'Skip turn';
      if (s.skips[1 - mine] && !s.skips[mine]) feed.textContent = 'Rival wants to skip. Tap "Agree skip".';
    }
  }

  function paint() {
    const k = canvas.width / 1000;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, 1000, 1000);
    g.lineCap = g.lineJoin = 'round';
    for (const { c, w, p } of s.strokes) {
      g.strokeStyle = INKS[c][1];
      g.lineWidth = SIZES[w];
      g.beginPath();
      g.moveTo(p[0], p[1]);
      for (let i = 0; i < p.length; i += 2) g.lineTo(p[i] + 0.01, p[i + 1]);
      g.stroke();
    }
  }

  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 1000];
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (frozen || finger !== null) return;
    finger = e.pointerId;
    canvas.setPointerCapture?.(finger);
    match.pen(colour, size, ...at(e), true);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === finger && !frozen) match.pen(colour, size, ...at(e), false);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => { if (e.pointerId === finger) finger = null; });
  }
  addEventListener('blur', () => { finger = null; }, opt);

  // The on-screen keyboard covers the page without resizing it: keep everything in the visible part.
  function fit() {
    const box = api.el.getBoundingClientRect();
    const vv = window.visualViewport;
    const from = Math.max(0, (vv?.offsetTop ?? 0) - box.top);
    const to = Math.min(box.bottom, vv ? vv.offsetTop + vv.height : innerHeight);
    const height = Math.max(180, to - box.top - from);
    root.style.top = `${from}px`;
    root.style.height = `${height}px`;
    root.classList.toggle('kb', height < 420);
  }
  window.visualViewport?.addEventListener('resize', fit, opt);
  window.visualViewport?.addEventListener('scroll', fit, opt);
  addEventListener('resize', fit, opt);
  const observer = new ResizeObserver(() => {
    const side = Math.max(0, Math.floor(Math.min(stage.clientWidth, stage.clientHeight)));
    paper.style.width = paper.style.height = `${side}px`;
    canvas.width = canvas.height = Math.max(1, Math.round(side * Math.min(devicePixelRatio || 1, 2.5)));
    dirty = true;
  });
  observer.observe(stage);
  fit();

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (!frozen) match.tick(dt);
    if (changed) { changed = false; update(); }
    const clock = s.phase === 'reveal' ? '' : `⏱ ${Math.max(0, Math.ceil(s.left))}`;
    if (top[2].textContent !== clock) top[2].textContent = clock;
    if (dirty) { dirty = false; paint(); }
  }
  raf = requestAnimationFrame(frame);

  return {
    message: match.message,
    freeze(on) { frozen = on; finger = null; },
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      life.abort();
    },
  };
}

export default twoPhoneGame({
  id: 'drawguess',
  name: 'Draw & Guess',
  icon: '🎨',
  rule: 'One draws, the other guesses a Spanish word, live on two phones.',
  control: 'Draw with a finger or type your guess.',
  help: [
    'Take turns, three each. The drawer picks one of 3 Spanish words and draws it in 70 seconds.',
    'The guesser types answers. Capitals, accents and "el, la, un, una" do not matter.',
    'One letter wrong shows "close!". Letters of the word appear as time runs out.',
    'Faster guesses score more (40 to 100). The drawer gets half of that. Most points wins.',
    'Stuck? If both players tap Skip, the turn ends and nobody scores.',
  ],
}, { version: 1, css, create });
