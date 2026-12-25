// The screen of Tick Talk: the device (3D) for one player, the manual (HTML) for the other,
// both with a switch when practising alone, all plugged into the shared 3D base.
import { sfx, tone } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { paintModule, rune, SIZE } from './art.js';
import { createDevice } from './render.js';
import { clock, code, COLOURS, MAX_STRIKES, pages, RULES, SYMBOLS, TPS, VERSION } from './sim.js';

const CSS = `
.bb-top { left: 8px; right: 68px; top: 8px; display: flex; gap: 8px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px 10px; min-height: 44px; }
.bb-top b { font: 900 24px monospace; }
.bb-top b.low { color: #ffd23f; }
.bb-top i { font-style: normal; font-size: 18px; letter-spacing: 2px; white-space: nowrap; }
.bb-top span { margin-left: auto; font-size: 13px; text-align: right; line-height: 1.2; }
.bb-hint { left: 8px; right: 8px; top: 62px; text-align: center; font-size: 15px; pointer-events: none; }
.bb-hint.over { top: auto; bottom: 90px; background: #000d; border-radius: 12px; padding: 8px; }
.bb-bar { left: 8px; right: 8px; bottom: 10px; display: flex; gap: 8px; justify-content: center; }
#play .d3 .bb-bar button { pointer-events: auto; flex: 1; max-width: 220px; min-height: 52px; font-size: 16px; font-weight: 900; color: #fff; background: #1b1d3ae8; border: 2px solid #ffffffa0; border-radius: 14px; touch-action: none; }
.d3-hud > [hidden], #play .d3 .bb-bar button[hidden] { display: none; }
.bb-man { left: 0; right: 0; top: 58px; bottom: 0; display: flex; flex-direction: column; pointer-events: auto; background: #f4efe2; color: #1d1b2e; text-shadow: none; font-weight: 500; }
.bb-man.alone { bottom: 72px; }
/* Both axes: on a turned screen the page scrolls sideways as the browser sees it. */
#play .d3 .bb-man, #play .d3 .bb-man * { touch-action: pan-x pan-y; }
.bb-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 6px; background: #2b2e44; }
#play .d3 .bb-tabs button { min-height: 40px; padding: 0; font-size: 15px; font-weight: 800; color: #fff; background: #454b86; border: 0; border-radius: 8px; }
#play .d3 .bb-tabs button[aria-selected="true"] { background: #ffd23f; color: #14152c; }
.bb-page { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 14px 20px; font-size: 16px; line-height: 1.45; }
.bb-page p { margin: 0 0 8px; }
.bb-page ol { margin: 0 0 8px; padding-left: 24px; }
.bb-page li { margin-bottom: 8px; }
#play .d3 .bb-page canvas { position: static; float: right; width: 96px; height: 96px; margin: 0 0 6px 10px; }
.bb-page table { clear: both; width: 100%; border-collapse: collapse; margin: 0 0 10px; }
.bb-page th, .bb-page td { border: 1px solid #b8ad90; padding: 4px 6px; text-align: left; vertical-align: top; }
.bb-page th { background: #e4dcc4; }
.bb-chip { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; font-weight: 800; }
.bb-chip i { font-style: normal; display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; border: 2px solid #14152c; color: #14152c; font-size: 12px; line-height: 1; }
.bb-chip svg { width: 26px; height: 26px; fill: none; stroke: #14152c; stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; }
.bb-fx { inset: 0; overflow: hidden; pointer-events: none; }
.bb-fx span { position: absolute; left: 50%; top: 45%; width: 12px; height: 18px; animation: bb-fly 1.4s ease-out forwards; }
.bb-fx.puff span { width: 70px; height: 70px; margin: -35px; border-radius: 50%; background: #b9bccf; opacity: .9; animation-name: bb-puff; }
.bb-fx p { position: absolute; left: 0; right: 0; top: 34%; text-align: center; font-size: 44px; font-weight: 900; text-shadow: 0 3px 8px #000, 0 0 3px #000; z-index: 1; }
@keyframes bb-fly { to { transform: translate(var(--x), var(--y)) rotate(540deg); opacity: 0; } }
@keyframes bb-puff { to { transform: translate(var(--x), var(--y)) scale(1.8); opacity: 0; } }
.d3 .d3-count { top: 40%; }
.d3 .d3-count.small { font-size: 18px; }
`;

const HUD = `<div class="bb-top"><b>-:--</b><i></i><span></span></div>
  <div class="bb-man" hidden><div class="bb-tabs" role="tablist"></div><div class="bb-page"></div></div>
  <div class="bb-hint" role="status"></div><div class="bb-bar"></div><div class="bb-fx"></div>`;

const SVG = 'http://www.w3.org/2000/svg';
/** Appends text to a node, drawing {c0} as a colour with its letter and {s0} as a rune with its name. */
function rich(node, text) {
  text.split(/(\{[cs]\d\})/).forEach((part) => {
    const token = /^\{([cs])(\d)\}$/.exec(part);
    if (!token) return node.append(part);
    const chip = document.createElement('span');
    chip.className = 'bb-chip';
    if (token[1] === 'c') {
      const colour = COLOURS[token[2]];
      const dot = document.createElement('i');
      dot.textContent = colour.letter;
      dot.style.background = colour.hex;
      chip.append(dot, colour.name);
    } else {
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', SYMBOLS[token[2]].d);
      svg.append(path);
      chip.append(svg, SYMBOLS[token[2]].name);
    }
    return node.append(chip);
  });
  return node;
}

/** Fixed examples for the pictures in the manual: they show what a module looks like, not this device. */
const SAMPLES = {
  wires: { k: 'wires', w: [2, 0, 4, 1], cut: -1 },
  keys: { k: 'keys', sym: [0, 5, 7, 9], col: [1, 2, 4, 0], done: [] },
  dial: { k: 'dial', lamp: 2, pos: 3 },
  switches: { k: 'switches', lamps: 5, up: 3 },
  beacon: { k: 'beacon', seq: [0, 1, 2], done: [] },
};

function fill(page, data) {
  page.textContent = '';
  if (SAMPLES[data.id]) {
    const art = document.createElement('canvas');
    art.width = art.height = 192;
    art.setAttribute('aria-hidden', 'true');
    const c = art.getContext('2d');
    c.scale(192 / SIZE, 192 / SIZE);
    paintModule(c, SAMPLES[data.id], { flash: data.id === 'beacon' ? 0 : -1 });
    page.append(art);
  }
  for (const [kind, a, b] of data.blocks) {
    const node = page.appendChild(document.createElement(kind));
    if (kind === 'p') rich(node, a);
    else if (kind === 'ol') for (const line of a) rich(node.appendChild(document.createElement('li')), line);
    else {
      for (const [row, tag] of [[a, 'th'], ...b.map((r) => [r, 'td'])]) {
        const tr = node.appendChild(document.createElement('tr'));
        for (const cell of row) rich(tr.appendChild(document.createElement(tag)), cell);
      }
    }
  }
  page.scrollTop = 0;
}

function view({ THREE, hud, mine, round, solo, calm, act }) {
  const device = createDevice(THREE, { calm });
  const el = hud.parentElement;
  const abort = new AbortController();
  const opt = { signal: abort.signal };
  const defuser = solo || (round - 1) % 2 === mine;
  const expert = solo || !defuser;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const time = $('.bb-top b');
  const marks = $('.bb-top i');
  const info = $('.bb-top span');
  const man = $('.bb-man');
  const tabs = $('.bb-tabs');
  const page = $('.bb-page');
  const hint = $('.bb-hint');
  const bar = $('.bb-bar');
  const fx = $('.bb-fx');
  man.classList.toggle('alone', solo);
  let reading = !defuser; // the manual is on screen
  let pages_ = null;
  let tab = 0;
  let dev = null;
  let last = null; // the state, for taps
  let beeped = -1;
  let flashed = 0; // seconds a message stays
  let message = '';

  /** A button that acts on release: a click can be lost right after a scroll. */
  function button(parent, text, run) {
    const b = parent.appendChild(document.createElement('button'));
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('pointerup', run);
    b.addEventListener('click', (e) => e.detail === 0 && run());
    return b;
  }
  // Fingers on the manual and the buttons are not for the 3D view or the shared controls.
  for (const node of [man, bar]) node.addEventListener('pointerdown', (e) => e.stopPropagation());

  const left = button(bar, '◄ Turn', () => device.quarter(-1));
  const back = button(bar, '◄ Back', () => device.close());
  const swap = solo ? button(bar, 'Read manual', () => { reading = !reading; layout(); }) : null;
  const right = button(bar, 'Turn ►', () => device.quarter(1));

  const show = (node, on) => { if (node.hidden === on) node.hidden = !on; };
  function layout() {
    show(man, reading && !!pages_);
    const onDevice = !reading && defuser;
    show(left, onDevice && device.focus < 0);
    show(right, onDevice && device.focus < 0);
    show(back, onDevice && device.focus >= 0);
    if (swap) put(swap, reading ? 'Back to device' : 'Read manual');
  }

  function book(rules) {
    pages_ = pages(rules);
    pages_.forEach((data, i) => {
      const b = button(tabs, data.title, () => open(i));
      b.setAttribute('role', 'tab');
    });
    open(0);
    layout();
  }
  function open(i) {
    tab = i;
    [...tabs.children].forEach((b, n) => b.setAttribute('aria-selected', n === tab));
    fill(page, pages_[tab]);
  }

  // Drag turns the device; a tap opens a module, then works its parts.
  let finger = null;
  const local = (e) => {
    const r = el.getBoundingClientRect();
    return el.closest('.d3').classList.contains('rot') ? { x: e.clientY - r.top, y: r.right - e.clientX } : { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  el.addEventListener('pointerdown', (e) => {
    if (finger || !defuser || reading) return;
    const p = local(e);
    finger = { id: e.pointerId, ...p, ox: p.x, oy: p.y, moved: false };
  }, opt);
  el.addEventListener('pointermove', (e) => {
    if (finger?.id !== e.pointerId) return;
    const p = local(e);
    if (Math.hypot(p.x - finger.ox, p.y - finger.oy) > 10) finger.moved = true;
    if (finger.moved) device.turn((p.x - finger.x) * 0.012, (p.y - finger.y) * 0.008);
    Object.assign(finger, p);
  }, opt);
  el.addEventListener('pointercancel', (e) => { if (finger?.id === e.pointerId) finger = null; }, opt);
  el.addEventListener('pointerup', (e) => {
    if (finger?.id !== e.pointerId) return;
    const { moved } = finger;
    const p = local(e);
    finger = null;
    if (moved || !dev || last.end || last.tick < 0) return;
    const hit = device.tap((p.x / el.clientWidth) * 2 - 1, 1 - (p.y / el.clientHeight) * 2);
    if (!hit) return;
    if (device.focus !== hit.n) {
      device.open(hit.n);
      tone(520, 0.06, 'triangle', 0.08);
    } else if (!((last.done >> hit.n) & 1)) {
      const part = device.partOf(dev, hit);
      if (part === null) return;
      act(code(hit.n, part));
      tone(300, 0.05, 'square', 0.07);
    }
    layout();
  }, opt);

  function ending(win) {
    put(hint, '');
    fx.textContent = '';
    fx.classList.toggle('puff', !win);
    fx.appendChild(document.createElement('p')).textContent = win ? 'DEFUSED!' : 'PUFF!';
    if (!calm) {
      for (let i = 0; i < (win ? 40 : 18); i++) {
        const bit = fx.appendChild(document.createElement('span'));
        const angle = (i / (win ? 40 : 18)) * Math.PI * 2;
        const far = 80 + (i % 5) * 45;
        bit.style.setProperty('--x', `${Math.round(Math.cos(angle) * far)}px`);
        bit.style.setProperty('--y', `${Math.round(Math.sin(angle) * far * 1.4)}px`);
        if (win) bit.style.background = COLOURS[i % COLOURS.length].hex;
      }
    }
    if (win) sfx('win');
    else {
      device.boom();
      tone(160, 0.6, 'sawtooth', 0.2, 0, -110);
    }
  }

  layout();
  return {
    scene: device.scene,
    camera: device.camera,
    event(e) {
      if (e.k === 'end') return ending(e.win === 1);
      if (e.k === 'turn') return tone(420, 0.05, 'triangle', 0.1);
      if (e.k === 'good') return tone(640, 0.08, 'triangle', 0.14);
      if (e.k === 'solved') {
        sfx('good');
        message = 'Module done!';
        if (defuser) device.close();
      } else {
        sfx('hit');
        message = 'Mistake! The clock runs faster.';
        if (navigator.vibrate && defuser && !calm) navigator.vibrate(120);
      }
      flashed = 1.8;
      return layout();
    },
    draw(state, poses, dt) {
      last = state;
      // The other player's half is never drawn, even on the host, which has both.
      dev = defuser ? state.dev : null;
      if (expert && !pages_ && state.man) book(state.man);
      const count = state.dev?.mods.length ?? state.count;
      const running = count !== undefined && state.tick >= 0;
      const text = running ? clock(state.left) : '-:--';
      put(time, text);
      const low = running && state.left < 30 * TPS;
      if (time.classList.contains('low') !== low) time.classList.toggle('low', low);
      const strikes = Math.min(MAX_STRIKES, state.strikes);
      put(marks, '✖'.repeat(strikes) + '○'.repeat(MAX_STRIKES - strikes));
      let solved = 0;
      for (let i = 0; i < 5; i++) solved += (state.done >> i) & 1;
      put(info, `${solo ? 'PRACTICE' : defuser ? 'DEVICE' : 'MANUAL'}${running ? ` · ${solved}/${count} done` : ''}`);
      const second = Math.ceil(state.left / TPS);
      if (running && !state.end && second <= 10 && second !== beeped) {
        beeped = second;
        tone(second % 2 ? 1000 : 800, 0.08, 'square', 0.1);
      }
      flashed -= dt;
      let tip = '';
      if (state.tick < 0) tip = solo ? 'You have both: the device and the manual.' : defuser ? 'You hold the DEVICE. Tell your partner what you see.' : 'You have the MANUAL. Do not show your screen.';
      else if (flashed > 0) tip = message;
      else if (defuser && !reading && !state.end) tip = device.focus < 0 ? 'Drag to turn. Tap a module to open it.' : 'Tap a part. Back to leave.';
      put(hint, tip);
      const over = reading && state.tick >= 0;
      if (hint.classList.contains('over') !== over) hint.classList.toggle('over', over);
      show(hint, !over || tip !== '');
      if (dev) device.set(dev, state, text);
      device.update(dt, count);
      layout();
    },
    dispose() {
      abort.abort();
      device.scene.background.dispose();
    },
  };
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  rules: RULES,
  view,
  orientation: 'portrait',
  coop: true,
  controls: {},
  css: CSS,
  note: () => 'Two phones: one of you has the device, the other the manual. Practise alone: both on this phone, with a button to switch.',
}).launch(root, hooks);
