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
// ---------- offscreen cache ----------
const stamps = new Map(); // id -> canvas, least recently used first
const BUDGET = 4_000_000; // pixels, 16 MB of RGBA
let stampPixels = 0;

function drop(id, c) {
  stamps.delete(id);
  stampPixels -= c.width * c.height;
  c.width = c.height = 0; // iOS frees the memory only then
}
export function clearStamps() {
  for (const [id, c] of stamps) drop(id, c);
}
/**
 * Canvas for `key` at the pixel scale of g; paint(c) runs once, in logical units 0..w, 0..h.
 * `key` must name everything that changes the art. Draw the result at once: a later call may evict it.
 * `opaque` drops the alpha channel, which makes a full-screen picture cheaper to draw.
 */
export function cached(g, key, w, h, paint, opaque = false) {
  const t = g.getTransform();
  // The longer axis, so a flip or squash along one axis does not repaint on every frame.
  const scale = Math.max(Math.hypot(t.a, t.b), Math.hypot(t.c, t.d));
  const limit = Math.min(BUDGET, g.canvas?.width * g.canvas?.height || BUDGET);
  const k = Math.min(scale, Math.sqrt(limit / (w * h)));
  const id = `${key}|${w}|${h}|${k.toFixed(2)}`;
  let c = stamps.get(id);
  if (c) {
    stamps.delete(id);
    stamps.set(id, c);
    return c;
  }
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * k));
  c.height = Math.max(1, Math.ceil(h * k));
  const cg = c.getContext('2d', { alpha: !opaque });
  cg.scale(c.width / w, c.height / h); // fills the rounded-up canvas, so a full layer has no soft edge
  paint(cg);
  stamps.set(id, c);
  stampPixels += c.width * c.height;
  for (const [old, o] of stamps) {
    if (stampPixels <= BUDGET || o === c) break;
    drop(old, o);
  }
  return c;
}
/** Draws the cached art centred on x, y. */
export function stamp(g, key, x, y, w, h, paint, rot = 0, opaque = false) {
  const img = cached(g, key, w, h, paint, opaque);
  if (!rot) return g.drawImage(img, x - w / 2, y - h / 2, w, h);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.drawImage(img, -w / 2, -h / 2, w, h);
  g.restore();
}
/** A cached full-width picture from the top of the playfield. Pass `opaque` if paint covers every pixel. */
export function layer(g, key, h, paint, opaque = false) {
  // It maps almost 1:1 onto the screen, where filtering shows nothing but costs ~8x in software raster.
  const smooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  stamp(g, key, W / 2, h / 2, W, h, paint, 0, opaque);
  g.imageSmoothingEnabled = smooth;
}

/** Vertical gradient, an optional low-contrast motif and a vignette. Call it inside layer(). */
export function backdrop(c, w, h, top, bottom, motif) {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  if (motif) {
    c.save();
    motif(c);
    c.restore();
  }
  const far = Math.hypot(w, h) / 2;
  const edge = c.createRadialGradient(w / 2, h / 2, far * 0.5, w / 2, h / 2, far);
  edge.addColorStop(0, '#0000');
  edge.addColorStop(1, '#0006');
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
}

/** Round sprite of one colour, solid up to `core` of its radius and fading out after it. */
function soft(g, x, y, r, color, core) {
  const img = cached(g, `soft|${color}|${core}`, 64, 64, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, 64, 64);
    const fade = c.createRadialGradient(32, 32, 32 * core, 32, 32, 32);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, '#0000');
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = fade;
    c.fillRect(0, 0, 64, 64);
  });
  g.drawImage(img, x - r, y - r, r * 2, r * 2);
}
/** Contact shadow under a body of radius r. */
export function shadow(g, x, y, r, alpha = 0.35) {
  const before = g.globalAlpha;
  g.globalAlpha = before * alpha;
  soft(g, x, y, r * 1.15, '#000', 0.65);
  g.globalAlpha = before;
}
export const glow = (g, x, y, r, color) => soft(g, x, y, r, color, 0);

// ---------- text and players ----------
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EMOJI = /^\p{Extended_Pictographic}\uFE0F?$/u;

function write(g, str, x, y, size, color) {
  g.font = `900 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, x, y);
}
export function text(g, str, x, y, size = 16, color = '#fff', rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (EMOJI.test(str)) {
    // Colour emoji are slow to rasterise: paint once per size step, in a box with room to spare.
    const b = Math.max(4, Math.ceil(size / 4) * 4);
    const img = cached(g, `e|${str}|${color}|${b}`, b * 1.5, b * 1.5, (c) => write(c, str, b * 0.75, b * 0.75, b, color));
    g.drawImage(img, -size * 0.75, -size * 0.75, size * 1.5, size * 1.5);
  } else write(g, str, 0, 0, size, color);
  g.restore();
}

/** Body of radius R centred on 0, 0, lit from above as its owner sees it. */
function paintAvatar(c, R, p) {
  const shape = (dy) => {
    c.beginPath();
    if (p) c.roundRect(-R * 0.9, dy - R * 0.9, R * 1.8, R * 1.8, R * 0.25);
    else c.arc(0, dy, R, 0, 7);
  };
  c.save();
  if (p) c.rotate(Math.PI);
  shape(0);
  c.clip();
  c.fillStyle = COLORS[p];
  c.fillRect(-R, -R, R * 2, R * 2);
  c.fillStyle = '#0005';
  c.fillRect(-R, -R, R * 2, R * 2);
  shape(-Math.min(2.5, R * 0.25));
  c.fillStyle = COLORS[p];
  c.fill();
  disc(c, 0, -R * 0.1, R * 0.62, '#ffffff26');
  c.restore();
  c.save();
  if (p) c.rotate(Math.PI);
  shape(0);
  c.lineWidth = 2;
  c.strokeStyle = '#fff';
  c.stroke();
  c.restore();
  text(c, String(p + 1), 0, 1, R * 1.1, '#fff', p ? Math.PI : 0);
}
/**
 * Players differ by shape (circle vs square) and number, not only by colour.
 * dx, dy: unit direction of movement (the eyes follow it). squash: -0.12..0.12. lift: height of a jump.
 */
export function avatar(g, x, y, r, p, { dx = 0, dy = 0, squash = 0, lift = 0 } = {}) {
  const R = Math.max(1, Math.round(r));
  const size = R * 2 + 4; // room for the outline
  // The ground is below as the owner sees it.
  shadow(g, x, y + (p ? -lift : lift), r * (1 - Math.min(0.5, lift / (r * 4 || 1))));
  const body = cached(g, `av|${p}|${R}`, size, size, (c) => {
    c.translate(size / 2, size / 2);
    paintAvatar(c, R, p);
  });
  const s = squash && !reducedMotion() ? clamp(squash, -0.12, 0.12) : 0;
  const d = (size * r) / R;
  g.save();
  g.translate(x, y);
  if (s) g.scale(1 + s, 1 - s);
  g.drawImage(body, -d / 2, -d / 2, d, d);
  if (r >= 12) {
    const top = (p ? 1 : -1) * r * 0.6;
    for (const side of [-1, 1]) disc(g, side * r * 0.3 + dx * 1.5, top + dy * 1.5, r * 0.11, '#0b0c1a');
  }
  g.restore();
  // Callers may rely on the styles the old immediate drawing left behind.
  g.lineWidth = 2;
  g.strokeStyle = '#fff';
  g.fillStyle = COLORS[p];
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

// ---------- particles ----------
const MAX_PARTICLES = 150;
const RING = 0.35; // seconds
function drawParticle(g, q) {
  const { x, y, life, color } = q;
  if (!q.kind || q.kind === 'dot') return disc(g, x, y, 1 + life * 4, color);
  g.fillStyle = g.strokeStyle = color;
  g.beginPath();
  if (q.kind === 'chip') { // spinning square
    const s = 2 + life * 4;
    const u = Math.cos(life * 12) * s;
    const v = Math.sin(life * 12) * s;
    g.moveTo(x + u, y + v);
    g.lineTo(x - v, y + u);
    g.lineTo(x - u, y - v);
    g.lineTo(x + v, y - u);
    return g.fill();
  }
  if (q.kind === 'spark') {
    g.lineWidth = 2;
    g.moveTo(x, y);
    g.lineTo(x - q.vx * 0.06, y - q.vy * 0.06);
  } else {
    g.lineWidth = 1 + life * 8;
    g.arc(x, y, 6 + (1 - life / RING) * 40, 0, 7);
  }
  g.stroke();
}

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
    /** kind: 'dot', 'spark', 'chip' or 'ring' (one circle, n is ignored). */
    burst(x, y, color, n = 10, kind = 'dot') {
      if (kind === 'ring') {
        if (parts.length < MAX_PARTICLES) parts.push({ x, y, vx: 0, vy: 0, life: RING, color, kind });
        return;
      }
      for (let i = 0; i < n; i++) {
        const a = rand(0, 7);
        const v = rand(30, 160);
        const q = { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.25, 0.7), color, kind };
        if (parts.length < MAX_PARTICLES) parts.push(q); // the random numbers are drawn either way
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
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : (dirty = true)), opt);
  // A browser may throw canvas memory away while the app is in the background.
  canvas.addEventListener('contextrestored', () => { clearStamps(); dirty = true; });

  let maxDpr = 2;
  let dirty = true; // the canvas has to be painted again even if nothing moves
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, maxDpr);
    const w = field.clientWidth;
    const h = field.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const s = Math.min(w / W, h / H) || 1;
    if (view.dpr * view.s !== dpr * s) clearStamps();
    view = { s, x: (w - W * s) / 2, y: (h - H * s) / 2, dpr };
    // The default background (style.css) lies behind the playfield only.
    canvas.style.backgroundSize = `${W * s}px ${H * s}px`;
    canvas.style.backgroundPosition = `${view.x}px ${view.y}px`;
    dirty = true;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(field);
  resize();

  game = def.create(api);
  sfx('tap');

  // Quality fallback: two slow stretches of 90 frames lower the resolution, once, for this game.
  let spent = 0;
  let frames = 0;
  let slow = 0;

  function countdown() {
    g.fillStyle = 'rgba(10,10,25,.55)';
    g.fillRect(0, 0, W, H);
    const n = Math.ceil(count);
    const t = n - count; // 0..1 through this second
    const pop = reducedMotion() ? 1 : 1 + 0.3 * Math.max(0, 1 - t * 5) ** 2;
    for (const p of [0, 1]) {
      const y = H * (p ? 0.28 : 0.72);
      const from = p ? Math.PI / 2 : -Math.PI / 2;
      disc(g, W / 2, y, 52, '#000c');
      g.lineWidth = 5;
      g.strokeStyle = COLORS[p];
      g.beginPath();
      g.arc(W / 2, y, 46, from, from + t * Math.PI * 2);
      g.stroke();
      text(g, String(n), W / 2, y, 64 * pop, COLORS[p], p ? Math.PI : 0);
      avatar(g, W / 2, y + (p ? 66 : -66), 12, p);
    }
  }

  function frame(now) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const gap = last ? now - last : 0;
    const dt = clamp(gap / 1000, 0, 1 / 30);
    last = now;
    // Nothing moves while paused or under the result, so the canvas keeps its last picture.
    if (!dirty && (paused || (ended && endTimer <= 0 && !parts.length && !shake))) return;
    if (gap && !paused && count <= 0 && !ended) {
      spent += gap;
      if (++frames === 90) {
        slow = spent > 22 * frames ? slow + 1 : 0;
        spent = frames = 0;
        if (slow === 2 && maxDpr === 2) { maxDpr = 1.5; resize(); }
      }
    }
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
        if (q.kind === 'chip') q.vy += 400 * dt;
        q.life -= dt;
        if (q.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); }
      }
      shake = Math.max(0, shake - 30 * dt);
    }
    dirty = false;
    const { s, x, y, dpr } = view;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // An `opaque` game paints the whole playfield itself. Any other one shows the CSS background,
    // which costs nothing per frame, unlike blitting a full-screen picture.
    if (!def.opaque) g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * x, dpr * y);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    if (def.opaque && shake) { // the shaken picture uncovers its edges
      g.fillStyle = BG;
      g.fillRect(0, 0, W, H);
    }
    if (shake) g.translate(rand(-shake, shake), rand(-shake, shake));
    game.draw(g);
    for (const q of parts) drawParticle(g, q);
    if (count > 0) countdown();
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
      clearStamps();
      ctx?.resume().catch(() => {});
      root.innerHTML = '';
    },
  };
}
