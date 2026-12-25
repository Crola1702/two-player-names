// Shared engine: canvas loop, per-player controls, pointer input, effects and sound.
export const W = 360;
export const COLORS = ['#3b9dff', '#ff4d5e'];
export const NAMES = ['BLUE', 'RED'];
export const BG = '#12132a';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const winnerOf = (a, b) => (a > b ? 0 : b > a ? 1 : -1);

export function disc(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, 7);
  g.fill();
}
/** Pushes a circle out of an [x, y, w, h] rectangle. Returns the surface normal, or null if clear. */
export function bump(o, r, [x, y, w, h]) {
  const dx = o.x - clamp(o.x, x, x + w);
  const dy = o.y - clamp(o.y, y, y + h);
  const d = Math.hypot(dx, dy);
  if (d >= r) return null;
  if (d) {
    o.x += (dx / d) * (r - d);
    o.y += (dy / d) * (r - d);
    return [dx / d, dy / d];
  }
  // Centre inside: leave through the nearest side.
  const [gap, nx, ny] = [[o.x - x, -1, 0], [x + w - o.x, 1, 0], [o.y - y, 0, -1], [y + h - o.y, 0, 1]].sort((a, b) => a[0] - b[0])[0];
  o.x += nx * (gap + r);
  o.y += ny * (gap + r);
  return [nx, ny];
}
export function box(g, x, y, w, h, color, radius = 6) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.fill();
}
export function text(g, str, x, y, size = 16, color = '#fff', rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.font = `900 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, 0, 0);
  g.restore();
}
/** Players differ by shape (circle vs square) and number, not only by colour. */
export function avatar(g, x, y, r, p) {
  g.lineWidth = 2;
  g.strokeStyle = '#fff';
  g.fillStyle = COLORS[p];
  g.beginPath();
  if (p) g.roundRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, r * 0.25);
  else g.arc(x, y, r, 0, 7);
  g.fill();
  g.stroke();
  text(g, String(p + 1), x, y + 1, r * 1.1, '#fff', p ? Math.PI : 0);
}

// ---------- sound ----------
let ctx = null;
let muted = false;
export const setMuted = (m) => { muted = m; };
export const isMuted = () => muted;
export const audio = () => ctx;
export function unlockAudio() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
export function tone(freq, dur = 0.1, type = 'square', vol = 0.08, when = 0, slide = 0) {
  if (!ctx || muted || ctx.state !== 'running') return;
  const t = Math.max(ctx.currentTime, when);
  const o = ctx.createOscillator();
  const a = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  a.gain.setValueAtTime(vol, t);
  a.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(a).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}
const SFX = {
  tap: [440, 0.05, 'square'],
  good: [660, 0.12, 'triangle', 0.15, 0, 330],
  bad: [160, 0.2, 'sawtooth', 0.08, 0, -80],
  boom: [90, 0.35, 'sawtooth', 0.18, 0, -60],
  shot: [320, 0.08, 'square', 0.06, 0, -220],
  hit: [200, 0.12, 'square', 0.1, 0, -100],
  go: [880, 0.25, 'square', 0.1],
  win: [523, 0.4, 'triangle', 0.2, 0, 520],
};
export const sfx = (name) => tone(...SFX[name]);

/**
 * Call when a button acts on pointerup: the browser still sends a click for that touch, and it would
 * land on whatever the new screen shows under the finger.
 */
export function swallowClick() {
  const stop = (e) => {
    if (e.detail === 0) return; // keyboard
    e.preventDefault();
    e.stopImmediatePropagation();
    done();
  };
  const done = () => { clearTimeout(timer); removeEventListener('click', stop, true); };
  const timer = setTimeout(done, 400);
  addEventListener('click', stop, true);
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- game runner ----------
const KEYS = [
  { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'act' },
  { KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'act' },
];

export function runGame(def, root, { onEnd, onPause }) {
  const controls = def.controls || [];
  const bar = (p) => `<div class="bar p${p + 1}${controls.length ? '' : ' slim'}">
    <div class="status"><b>${p ? '■' : '●'} ${NAMES[p]}</b><span></span>${p ? '' : '<button class="pause" aria-label="Pause game">II</button>'}</div>
    <div class="pad">${controls.map((c) => (c === 'stick'
      ? `<div class="stick" role="application" aria-label="Player ${p + 1} joystick"><i></i></div>`
      : `<button class="btn" data-id="${c.id}" aria-label="Player ${p + 1} ${c.aria}">${c.label}</button>`)).join('')}</div></div>`;
  root.innerHTML = `${bar(1)}<div class="field"><canvas aria-label="${def.name} playfield"></canvas></div>${bar(0)}`;

  const canvas = root.querySelector('canvas');
  const g = canvas.getContext('2d');
  const bars = [root.querySelector('.p1'), root.querySelector('.p2')];
  const abort = new AbortController();
  const opt = { signal: abort.signal };
  const field = canvas.parentElement;
  const H = clamp(Math.round((W * field.clientHeight) / field.clientWidth) || 400, 360, 760);
  let view = { s: 1, x: 0, y: 0 };

  const sticks = [{ x: 0, y: 0, id: null }, { x: 0, y: 0, id: null }];
  const held = [new Map(), new Map()]; // button id -> Set of pointer ids / keys
  const canvasPointers = new Set();
  const parts = [];
  let shake = 0;
  let paused = false;
  let dead = false;
  let count = 3;
  let ended = null;
  let endTimer = 0;
  let last = 0;
  let raf = 0;
  let game;

  const api = {
    W,
    H,
    stick(p) {
      const s = sticks[p];
      if (s.id !== null) return s;
      const h = (k) => (held[p].get(k)?.size ? 1 : 0);
      const x = h('right') - h('left');
      const y = h('down') - h('up');
      const m = Math.hypot(x, y) || 1;
      return { x: x / m, y: y / m };
    },
    held: (p, id) => !!held[p].get(id)?.size,
    status(p, s) {
      const el = bars[p].querySelector('span');
      if (el.textContent !== s) el.textContent = s;
    },
    end(winner, detail = '') {
      if (!ended) {
        ended = { winner, detail };
        endTimer = 0.9;
        sfx('win');
      }
    },
    sfx,
    shake(n) { if (!reducedMotion()) shake = Math.max(shake, n); },
    burst(x, y, color, n = 10) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, 7);
        const v = rand(30, 160);
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.25, 0.7), color });
      }
    },
  };

  const releaseAll = () => {
    for (const p of [0, 1]) {
      sticks[p].id = null;
      sticks[p].x = sticks[p].y = 0;
      held[p].forEach((set) => set.clear());
      const knob = bars[p].querySelector('.stick i');
      if (knob) knob.style.transform = '';
      bars[p].querySelectorAll('.btn').forEach((b) => b.classList.remove('on'));
    }
    for (const id of canvasPointers) game?.up?.({ id, cancelled: true });
    canvasPointers.clear();
  };

  const press = (p, id, key, t) => {
    if (!held[p].has(id)) held[p].set(id, new Set());
    const set = held[p].get(id);
    const first = !set.size;
    set.add(key);
    // Keyboard directions also drive the stick, so only real buttons are reported as presses.
    if (first && !paused && count <= 0 && !ended && controls.some((c) => c.id === id)) game.press?.(p, id, t);
  };
  const release = (p, id, key) => held[p].get(id)?.delete(key);

  for (const p of [0, 1]) {
    bars[p].querySelectorAll('.btn').forEach((b) => {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture?.(e.pointerId);
        b.classList.add('on');
        press(p, b.dataset.id, e.pointerId, e.timeStamp);
      });
      const up = (e) => {
        release(p, b.dataset.id, e.pointerId);
        if (!held[p].get(b.dataset.id)?.size) b.classList.remove('on');
      };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, up);
    });
    const stick = bars[p].querySelector('.stick');
    if (!stick) continue;
    const knob = stick.firstChild;
    const s = sticks[p];
    // Screen coordinates on purpose: the thumb direction is the direction on the shared arena.
    const move = (e) => {
      if (e.pointerId !== s.id) return;
      const r = stick.getBoundingClientRect();
      let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.35);
      let y = (e.clientY - r.top - r.height / 2) / (r.height * 0.35);
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      s.x = m < 0.2 ? 0 : x;
      s.y = m < 0.2 ? 0 : y;
      const flip = p ? -1 : 1; // the P2 bar is rotated, so the knob offset is mirrored
      knob.style.transform = `translate(${x * flip * r.width * 0.28}px, ${y * flip * r.height * 0.28}px)`;
    };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (s.id !== null) return;
      s.id = e.pointerId;
      stick.setPointerCapture?.(e.pointerId);
      move(e);
    });
    stick.addEventListener('pointermove', move);
    const up = (e) => {
      if (e.pointerId !== s.id) return;
      s.id = null;
      s.x = s.y = 0;
      knob.style.transform = '';
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(type, up);
  }

  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { id: e.pointerId, t: e.timeStamp, x: (e.clientX - r.left - view.x) / view.s, y: (e.clientY - r.top - view.y) / view.s };
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // Games with `early` let a finger settle on the screen during the countdown.
    if (paused || (count > 0 && !def.early) || ended) return;
    canvas.setPointerCapture?.(e.pointerId);
    canvasPointers.add(e.pointerId);
    game.down?.(point(e));
  });
  canvas.addEventListener('pointermove', (e) => canvasPointers.has(e.pointerId) && game.move?.(point(e)));
  const canvasUp = (cancelled) => (e) => {
    if (canvasPointers.delete(e.pointerId)) game.up?.({ ...point(e), cancelled });
  };
  canvas.addEventListener('pointerup', canvasUp(false));
  canvas.addEventListener('pointercancel', canvasUp(true));

  addEventListener('keydown', (e) => {
    for (const p of [0, 1]) {
      const k = KEYS[p][e.code];
      if (!k) continue;
      e.preventDefault();
      if (e.repeat) return;
      const action = controls.find((c) => c.id && !['left', 'up', 'right'].includes(c.id))?.id;
      if (k === 'act') { if (action) press(p, action, e.code, e.timeStamp); }
      else press(p, k, e.code, e.timeStamp);
    }
  }, opt);
  addEventListener('keyup', (e) => {
    for (const p of [0, 1]) {
      const k = KEYS[p][e.code];
      if (k) held[p].forEach((set) => set.delete(e.code));
    }
  }, opt);
  addEventListener('blur', releaseAll, opt);
  root.addEventListener('contextmenu', (e) => e.preventDefault(), opt);

  const pause = () => {
    if (paused || dead || (ended && endTimer <= 0)) return;
    paused = true;
    releaseAll();
    ctx?.suspend().catch(() => {});
    onPause();
  };
  // pointerdown also fires for a second finger, which `click` does not. Click covers the keyboard.
  const pauseButton = root.querySelector('.pause');
  pauseButton.addEventListener('pointerdown', (e) => {
    // Browsers snap a nearby touch onto a button: a tap at the edge of the playfield must not pause.
    const r = pauseButton.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) pause();
  });
  pauseButton.addEventListener('click', (e) => e.detail === 0 && pause());
  document.addEventListener('visibilitychange', () => document.hidden && pause(), opt);

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    const w = field.clientWidth;
    const h = field.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const s = Math.min(w / W, h / H) || 1;
    view = { s, x: (w - W * s) / 2, y: (h - H * s) / 2, dpr };
  };
  const observer = new ResizeObserver(resize);
  observer.observe(field);
  resize();

  game = def.create(api);
  sfx('tap');

  function frame(now) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const dt = last ? clamp((now - last) / 1000, 0, 1 / 30) : 0;
    last = now;
    if (!paused) {
      if (count > 0) {
        const before = Math.ceil(count);
        count -= dt;
        if (count <= 0) sfx('go');
        else if (Math.ceil(count) !== before) sfx('tap');
      } else if (!ended) {
        game.update(dt);
      } else if (endTimer > 0) {
        endTimer -= dt;
        if (endTimer <= 0) { releaseAll(); onEnd(ended); }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i];
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.life -= dt;
        if (q.life <= 0) parts.splice(i, 1);
      }
      shake = Math.max(0, shake - 30 * dt);
    }
    const { s, x, y, dpr } = view;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * x, dpr * y);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    g.fillStyle = BG;
    g.fillRect(0, 0, W, H);
    if (shake) g.translate(rand(-shake, shake), rand(-shake, shake));
    game.draw(g);
    for (const q of parts) disc(g, q.x, q.y, 1 + q.life * 4, q.color);
    if (count > 0) {
      g.fillStyle = 'rgba(10,10,25,.55)';
      g.fillRect(0, 0, W, H);
      const n = String(Math.ceil(count));
      text(g, n, W / 2, H * 0.72, 80, COLORS[0]);
      text(g, n, W / 2, H * 0.28, 80, COLORS[1], Math.PI);
    }
    g.restore();
  }
  raf = requestAnimationFrame(frame);

  return {
    resume() {
      paused = false;
      last = 0;
      ctx?.resume().catch(() => {});
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      abort.abort();
      ctx?.resume().catch(() => {});
      root.innerHTML = '';
    },
  };
}
