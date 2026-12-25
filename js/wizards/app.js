// HUD, glyph drawing, sounds and styles of the wizard duel, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { DT, duo3d, put } from '../duo3d.js';
import def from './index.js';
import { MIN_LENGTH, recognise, toLocal } from './glyph.js';
import {
  aimAt, canCast, CONTROLS, FIRE, HP, ICE, LIMIT, MANA, ROUNDS, RULES, SHIELD, SPELLS, STORM, VERSION, WAVE,
} from './sim.js';
import { createView } from './render.js';

const PATHS = ['', 'M12 21V3', 'M3 4L12 21L21 4', 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0', 'M4 4H19L5 20H20', 'M3 12H21'];
const COLOR = ['', '#ffb020', '#8fe4ff', '#e8fdff', '#ffe36b', '#d7a8ff'];
const SHORT = ['', 'Fire', 'Ice', 'Shield', 'Storm', 'Wave'];
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[k]}"/>${k === FIRE ? '<path d="M6 9L12 3L18 9"/>' : ''}</svg>`;

const bar = (kind, label) => `<i class="wz-bar wz-${kind}" role="img" aria-label="${label}"><i></i><span></span></i>`;
const HUD = `<div class="wz-side wz-me"><b></b><div>${bar('hp', 'Health')}${bar('mana', 'Mana')}</div></div>
  <div class="wz-side wz-rival"><b></b><div>${bar('hp', 'Rival health')}${bar('mana', 'Rival mana')}</div></div>
  <div class="wz-top" role="status"><span class="wz-pips"></span><i class="wz-time"></i><span class="wz-pips"></span></div>
  <div class="wz-flash" role="status"></div><div class="wz-warn"></div><div class="wz-banner" role="status"></div>
  <ul class="wz-legend">${[1, 2, 3, 4, 5].map((k) => `<li style="--c:${COLOR[k]}" aria-label="${SPELLS[k].name}: ${SPELLS[k].cost} mana">${icon(k)}<b>${SHORT[k]}</b></li>`).join('')}</ul>
  <div class="wz-hurt"></div>`;

const CSS = `
.wz-side { display: flex; gap: 6px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px 6px; top: 6px; }
.wz-me { left: 8px; }
.wz-rival { right: 68px; flex-direction: row-reverse; }
.wz-side > b { width: 28px; height: 28px; display: grid; place-items: center; font-size: 16px; border: 2px solid #fff; border-radius: 50%; background: #3b9dff; }
.wz-side.wz-p2 > b { border-radius: 5px; background: #ff4d5e; }
.wz-side > div { display: flex; flex-direction: column; gap: 3px; }
.wz-bar { position: relative; display: block; width: 108px; height: 15px; border-radius: 4px; overflow: hidden; background: #000a; font-style: normal; }
.wz-bar > i { position: absolute; inset: 0; background: #2f9e62; transform-origin: 0 0; }
.wz-mana { height: 12px; }
.wz-mana > i { background: #5b57d6; }
.wz-bar span { position: relative; display: block; text-align: center; font-size: 11px; line-height: 15px; }
.wz-mana span { line-height: 12px; font-size: 10px; }
.wz-rival .wz-bar { width: 86px; }
.wz-top { left: 50%; top: 6px; transform: translateX(-50%); display: flex; gap: 6px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px 8px; white-space: nowrap; }
.wz-time { font-style: normal; min-width: 24px; text-align: center; font-size: 16px; font-variant-numeric: tabular-nums; }
.wz-pips { display: flex; gap: 3px; }
.wz-pips i { width: 12px; height: 12px; border: 2px solid #3b9dff; border-radius: 50%; }
.wz-pips:last-child i { border-color: #ff4d5e; border-radius: 2px; }
.wz-pips:first-child i.on { background: #3b9dff; }
.wz-pips:last-child i.on { background: #ff4d5e; }
.wz-flash, .wz-warn, .wz-banner { left: 0; right: 0; text-align: center; font-weight: 900; white-space: nowrap; }
.wz-flash { top: 37%; font-size: 24px; text-shadow: 0 0 4px #000, 0 2px 4px #000; }
.wz-flash svg { width: 28px; height: 28px; vertical-align: -6px; margin-right: 8px; }
.wz-flash svg path, .wz-legend path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.wz-warn { top: 48%; font-size: 26px; color: #fff; text-shadow: 0 0 6px #b00, 0 2px 4px #000; }
.wz-banner { top: 22%; font-size: 30px; color: #ffe36b; text-shadow: 0 0 6px #000, 0 2px 6px #000; }
.wz-legend { left: 8px; top: 50px; display: flex; gap: 3px; margin: 0; padding: 3px; list-style: none; background: #0b0c1ac0; border-radius: 10px; }
.wz-legend li { width: 40px; display: flex; flex-direction: column; align-items: center; color: var(--c); }
.wz-legend li.dry { opacity: .35; }
.wz-legend svg { width: 24px; height: 24px; }
.wz-legend b { font-size: 9px; white-space: nowrap; color: #fff; }
.wz-hurt { inset: 0; opacity: 0; box-shadow: inset 0 0 55px 16px #ff5b2e; transition: opacity .3s; }
.wz-hurt.on { opacity: .8; transition: none; }
.d3 .duo-game > canvas.wz-ink { pointer-events: none; }
.d3 .d3-count { top: 36%; }
.d3 .d3-count.small { top: 44%; }
.d3-count[data-n="3"]::after, .d3-count[data-n="2"]::after, .d3-count[data-n="1"]::after {
  content: 'Draw on the right to cast. First to ${ROUNDS} rounds.'; display: block; font-size: 17px; }
#play .d3 button.d3-jump { right: calc(14px + var(--r)); bottom: calc(14px + var(--b)); width: 76px; height: 76px; background: #2a2f5ee0; }
`;

function view({ THREE, hud, mine, calm, solo, act }) {
  const scene = createView(THREE, { mine, calm });
  const el = hud.parentElement;
  const abort = new AbortController();
  const opt = { signal: abort.signal };
  hud.innerHTML = HUD;
  const $ = (q) => hud.querySelector(q);
  const panel = (root, i) => {
    root.classList.add(i ? 'wz-p2' : 'wz-p1');
    root.querySelector('b').textContent = i + 1;
    return [...root.querySelectorAll('.wz-bar')].map((node) => ({ node, fill: node.firstChild, label: node.lastChild, v: -1 }));
  };
  const bars = [panel($('.wz-me'), mine), panel($('.wz-rival'), 1 - mine)];
  const pips = [...hud.querySelectorAll('.wz-pips')];
  for (const p of pips) p.innerHTML = '<i></i>'.repeat(ROUNDS);
  const time = $('.wz-time');
  const flash = $('.wz-flash');
  const warn = $('.wz-warn');
  const banner = $('.wz-banner');
  const hurtBox = $('.wz-hurt');
  const legend = [...hud.querySelectorAll('.wz-legend li')];
  const name = (i) => (i ? 'Red 2' : 'Blue 1');

  // The glyph is drawn on a canvas of its own, over the 3D one.
  const ink = document.createElement('canvas');
  ink.className = 'wz-ink';
  el.insertBefore(ink, hud);
  const pen = ink.getContext('2d');
  let stroke = null; // { id, points }
  let fade = 0;
  let inkColor = '#fff';

  let state = null;
  let poses = null;
  let word = 0; // the last cast, sent in every command
  let nonce = 0;
  let casts = null;
  let flashFor = 0;
  let bannerFor = 0;
  let hurtFor = 0;
  let round = 1;
  let clock = null;
  let ghosts = []; // guest only: our own spells, shown before the host says so

  const say = (k, text, color) => {
    flash.innerHTML = k ? icon(k) : '';
    flash.append(text);
    flash.style.color = color || COLOR[k];
    flashFor = 1.1;
  };
  const announce = (text, seconds) => {
    put(banner, text);
    bannerFor = seconds;
  };
  const send = () => act((mine && state && state.tick > 0 ? (state.tick & 2047) << 5 : 0) | word);

  function cast(spell) {
    if (!state || state.tick < 0 || state.over) return;
    const me = state.bodies[mine];
    if (!canCast(me, spell)) {
      if (me.still > 0) say(0, 'Wait...', '#cdd4ff');
      else if (me.stun > 0) say(0, 'Stunned!', '#ffe36b');
      else if (me.mana < SPELLS[spell].cost) say(spell, 'No mana yet', '#aab0d8');
      else say(spell, 'Too soon', '#aab0d8');
      return;
    }
    nonce = (nonce % 3) + 1;
    word = (nonce << 3) | spell;
    send();
  }

  const rotated = () => !!el.closest('.d3')?.classList.contains('rot');
  const local = (e) => toLocal(e.clientX, e.clientY, el.getBoundingClientRect(), rotated());
  el.addEventListener('pointerdown', (e) => {
    if (stroke || e.target.closest('button')) return;
    const p = local(e);
    if (p.x < el.clientWidth * 0.45) return; // the stick's side
    stroke = { id: e.pointerId, points: [p] };
    fade = 0;
  }, opt);
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stroke?.id || stroke.points.length > 600) return;
    stroke.points.push(local(e));
  }, opt);
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== stroke?.id) return;
    stroke.points.push(local(e));
    const points = stroke.points;
    stroke = null;
    const spell = recognise(points);
    let length = 0;
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (length < MIN_LENGTH) return paint([]);
    inkColor = spell ? COLOR[spell] : '#8d90a8';
    fade = 0.35;
    paint(points);
    if (spell) cast(spell);
    else {
      say(0, 'Fizzle... try again', '#aab0d8');
      tone(220, 0.12, 'sine', 0.06, 0, -80);
    }
    return undefined;
  }, opt);
  el.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== stroke?.id) return;
    stroke = null;
    paint([]);
  }, opt);
  addEventListener('keydown', (e) => {
    const k = /^(Digit|Numpad)([1-5])$/.exec(e.code)?.[2];
    if (k && !e.repeat) cast(+k);
  }, opt);

  function paint(points) {
    pen.clearRect(0, 0, ink.width, ink.height);
    if (points.length < 2) return;
    pen.lineCap = pen.lineJoin = 'round';
    for (const [width, color] of [[14, '#0008'], [8, inkColor], [2, '#fff']]) {
      pen.lineWidth = width;
      pen.strokeStyle = color;
      pen.beginPath();
      pen.moveTo(points[0].x, points[0].y);
      for (const p of points) pen.lineTo(p.x, p.y);
      pen.stroke();
    }
  }

  function gauge(ui, value, max) {
    const v = Math.round(value);
    if (v === ui.v) return;
    ui.v = v;
    ui.fill.style.transform = `scaleX(${v / max})`;
    ui.node.setAttribute('aria-valuetext', v);
    put(ui.label, v);
  }

  const target = (k, me, them, was) => {
    const at = { k, x: me.x, z: me.z, dx: 0, dz: mine ? 1 : -1 };
    if (k === STORM) Object.assign(at, { x: them.x, z: them.z });
    else if (k === WAVE) at.x = them.x;
    else Object.assign(at, aimAt(me, them, was, SPELLS[k].speed));
    return at;
  };
  const history = []; // where the rival was, to lead our own ghosts as the host will

  /** What to draw: the host's spells, and for the guest its own ones from the moment they are cast. */
  function shots(dt) {
    const now = state.tick - (mine ? 6 : 0); // the guest sees the rival 6 ticks behind
    clock = clock === null || Math.abs(now - clock) > 12 ? now : clock + Math.min(dt * 60, 6) + (now - clock) * 0.05;
    const out = [];
    const me = poses[mine];
    for (const s of state.spells) {
      const spec = SPELLS[s.k];
      if (mine && s.by === mine && !s.r) continue;
      const age = Math.max(0, (clock - s.born) * DT);
      if (mine && clock < s.born) continue;
      const d = (spec.speed || 0) * age;
      const q = { k: s.k, x: s.x + s.dx * d, z: s.z + s.dz * d, dx: s.dx, dz: s.dz, t: s.k === STORM ? age / spec.delay : 0 };
      // Ours arrives on the host later than our screen shows: stop drawing it once it is past us.
      if (mine && s.by !== mine && (s.k === FIRE || s.k === ICE) && (q.z - me.z) * s.dz > 0 && Math.abs(q.x - me.x) < spec.reach) continue;
      out.push(q);
    }
    ghosts = ghosts.filter((g) => {
      g.t += dt;
      const real = state.spells.find((s) => s.by === mine && !s.r && s.c === g.c && s.k === g.k);
      if (real) {
        if (!g.seen) Object.assign(g, { seen: true, late: Math.min(0.6, g.t + 0.1), x: real.x, z: real.z, dx: real.dx, dz: real.dz });
      } else if (g.seen || g.t > 1) return false;
      // Flown a little slowly, so it arrives when the host's verdict does.
      const age = (g.t * g.flight) / (g.flight + g.late);
      const d = (SPELLS[g.k].speed || 0) * age;
      out.push({ k: g.k, x: g.x + g.dx * d, z: g.z + g.dz * d, dx: g.dx, dz: g.dz, t: g.k === STORM ? age / g.flight : 0 });
      return true;
    });
    return out;
  }

  function mineCast(me) {
    const k = me.last;
    say(k, SPELLS[k].name);
    scene.casting(mine);
    spellSound(k);
    if (!mine || k === SHIELD) return;
    const them = poses[1 - mine];
    const from = poses[mine];
    const flight = SPELLS[k].delay || Math.hypot(them.x - from.x, them.z - from.z) / SPELLS[k].speed;
    ghosts.push({ ...target(k, from, them, history[0] || them), c: me.casts, t: 0, late: 0.2, flight, seen: false });
  }

  function spellSound(k, soft = 1) {
    if (k === FIRE) tone(180, 0.3, 'sawtooth', 0.1 * soft, 0, 260);
    else if (k === ICE) tone(1400, 0.25, 'triangle', 0.14 * soft, 0, -700);
    else if (k === SHIELD) tone(330, 0.35, 'sine', 0.18 * soft, 0, 330);
    else if (k === STORM) tone(90, 0.6, 'square', 0.05 * soft, 0, 500);
    else tone(70, 0.5, 'sawtooth', 0.16 * soft, 0, -30);
  }

  function event(e) {
    if (!poses) return;
    if (e.k === 'cast') {
      if (e.by === mine) return;
      scene.casting(e.by);
      spellSound(e.s, 0.6);
    } else if (e.k === 'hit') {
      const p = poses[e.to];
      scene.burst(p.x, 1.6, p.z, e.s === ICE ? 0xbff6ff : e.s === FIRE ? 0xff8a1f : 0xfff6b8, 18, 5, 0.3, 0.55);
      if (e.to === mine) {
        hurtFor = 0.3;
        scene.bump(0.6);
        sfx('hit');
      } else {
        say(e.s, `HIT ${SPELLS[e.s].damage}!`, '#7fd86b');
        sfx('good');
      }
    } else if (e.k === 'block') {
      const p = poses[e.to];
      scene.burst(p.x, 1.6, p.z, 0xe8fdff, 8, 4, 0.2, 0.4);
      tone(520, 0.12, 'sine', 0.12);
    } else if (e.k === 'reflect') {
      const p = poses[e.to];
      scene.burst(p.x, 1.6, p.z, 0xffffff, 12, 5, 0.25, 0.4);
      say(SHIELD, e.to === mine ? 'REFLECTED!' : 'It bounces back!');
      tone(700, 0.2, 'triangle', 0.18, 0, 500);
    } else if (e.k === 'break') {
      const p = poses[e.to];
      scene.burst(p.x, 1.8, p.z, 0xbff6ff, 24, 7, 0.3, 0.7);
      say(WAVE, e.to === mine ? 'Shield broken!' : 'You broke the shield!');
      sfx('boom');
    } else if (e.k === 'clash') {
      scene.burst(e.x, 1.5, e.z, 0xffffff, 14, 5, 0.3, 0.5);
      tone(900, 0.15, 'square', 0.05, 0, -600);
    } else if (e.k === 'strike') {
      scene.strike(e.x, e.z);
      sfx('boom');
    } else if (e.k === 'round') {
      announce(e.w < 0 ? 'Round drawn' : e.w === mine ? 'Round won!' : `Round to ${solo ? 'the bot' : name(e.w)}`, 2.3);
      if (e.w >= 0) {
        const p = poses[1 - e.w];
        scene.burst(p.x, 1.5, p.z, 0xffffff, 30, 7, 0.35, 0.9);
        sfx(e.w === mine ? 'win' : 'bad');
      }
      ghosts = [];
    }
  }

  return {
    scene: scene.scene,
    camera: scene.camera,
    event,
    resize() {
      ink.width = el.clientWidth;
      ink.height = el.clientHeight;
      stroke = null;
    },
    draw(now, all, dt) {
      if (!state) announce(`You are ${mine ? 'RED \u25a0 2' : 'BLUE \u25cf 1'}`, 3);
      state = now;
      poses = all;
      send();
      const me = state.bodies[mine];
      if (casts !== null && me.casts !== casts && (me.casts - casts + 1000) % 1000 < 500) {
        casts = me.casts;
        mineCast(me);
      }
      casts ??= me.casts;
      history.push({ x: all[1 - mine].x, z: all[1 - mine].z, at: state.tick });
      while (history.length > 1 && history[0].at < state.tick - 8) history.shift();

      const list = shots(dt);
      scene.draw(state, all, list, dt);

      for (let n = 0; n < 2; n++) {
        const p = state.bodies[n ? 1 - mine : mine];
        gauge(bars[n][0], p.hp, HP);
        gauge(bars[n][1], p.mana, MANA);
      }
      for (let i = 0; i < 2; i++) {
        const wins = state.bodies[i].wins;
        for (let k = 0; k < ROUNDS; k++) pips[i].children[k].classList.toggle('on', k < wins);
        pips[i].setAttribute('aria-label', `${name(i)}: ${wins} rounds`);
      }
      put(time, Math.max(0, Math.min(LIMIT, Math.ceil(LIMIT - (state.tick - state.start) * DT))));
      legend.forEach((li, i) => li.classList.toggle('dry', me.mana < SPELLS[i + 1].cost));

      if (state.round !== round) {
        round = state.round;
        announce(`Round ${round}`, 1.2);
      }
      let danger = '';
      const p = all[mine];
      for (const q of list) {
        const toward = mine ? q.dz < 0 : q.dz > 0;
        if (q.k === STORM && Math.hypot(q.x - p.x, q.z - p.z) < SPELLS[STORM].reach) danger = 'MOVE!';
        else if (q.k === WAVE && toward && Math.abs(q.x - p.x) < SPELLS[WAVE].reach && (p.z - q.z) * q.dz > 0 && Math.abs(p.z - q.z) < 12) danger = 'JUMP!';
      }
      put(warn, danger);

      flashFor -= dt;
      if (flashFor <= 0 && flash.firstChild) flash.textContent = '';
      bannerFor -= dt;
      if (bannerFor <= 0 && banner.textContent) put(banner, '');
      hurtFor -= dt;
      hurtBox.classList.toggle('on', hurtFor > 0 && !calm);

      if (stroke) {
        inkColor = '#cdd4ff';
        paint(stroke.points);
      } else if (fade > 0) {
        fade -= dt;
        if (fade <= 0) paint([]);
      }
    },
    dispose() {
      abort.abort();
      ink.remove();
    },
  };
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  rules: RULES,
  view,
  controls: CONTROLS,
  css: CSS,
}).launch(root, hooks);
