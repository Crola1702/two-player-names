// HUD, sounds and styles of the kart race, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { clock, CONTROLS, ITEM_NAMES, LAPS, LENGTH, RULES, VERSION } from './sim.js';
import { createView, COLORS } from './render.js';
import { TRACK } from './track.js';

const BEST = 'two-player-names:karts-best';
const ICONS = ['', '»', '◎', '●', '◆'];

function best(value) {
  try {
    if (value) localStorage.setItem(BEST, value.toFixed(1));
    return Number(localStorage.getItem(BEST)) || 0;
  } catch { return value || 0; }
}

const HUD = `<div class="kt-place"><b></b><span><i class="kt-lap"></i><i class="kt-gap"></i></span></div>
  <div class="kt-time"></div><canvas class="kt-map" width="200" height="200" aria-label="Track map"></canvas>
  <div class="kt-msg" role="status"></div><div class="kt-boost"></div>`;

const CSS = `
.kt-place { left: 8px; top: 6px; display: flex; gap: 8px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px 12px 4px 6px; }
.kt-place b { min-width: 46px; height: 38px; display: grid; place-items: center; font-size: 19px; font-weight: 900; border: 2px solid #fff; border-radius: 50%; }
.kt-place.p2 b { border-radius: 6px; }
.kt-place span { display: flex; flex-direction: column; font-size: 14px; white-space: nowrap; }
.kt-place i { font-style: normal; }
.kt-gap { font-size: 12px; opacity: .85; }
.kt-time { left: 50%; top: 8px; transform: translateX(-50%); background: #0b0c1ab0; border-radius: 10px; padding: 3px 12px; font-size: 16px; font-variant-numeric: tabular-nums; }
#play .kt-map { inset: 60px auto auto 8px; width: 100px; height: 100px; background: #0b0c1a70; border-radius: 12px; }
.kt-msg { left: 0; right: 0; top: 46px; text-align: center; font-size: 22px; font-weight: 900; color: #ffe36b; }
.kt-msg.bad { color: #fff; font-size: 26px; text-shadow: 0 0 6px #c0182a, 0 2px 4px #000; }
.kt-boost { inset: 0; opacity: 0; transition: opacity .15s; background: repeating-conic-gradient(from 0deg at 50% 50%, #ffffff00 0 5deg, #ffffff38 6deg, #ffffff00 7deg 11deg);
  -webkit-mask-image: radial-gradient(ellipse at center, #0000 42%, #000 78%); mask-image: radial-gradient(ellipse at center, #0000 42%, #000 78%); }
.kt-boost.on { opacity: 1; }
.d3 .d3-count { top: 13%; font-size: 52px; }
.d3-count[data-n]::after { content: ''; display: block; width: 156px; height: 52px; margin: 2px auto; border-radius: 26px; background-color: #14172acc; background-repeat: no-repeat;
  background-image: radial-gradient(circle at 30px 26px, var(--a) 17px, #0000 18px), radial-gradient(circle at 78px 26px, var(--b2) 17px, #0000 18px), radial-gradient(circle at 126px 26px, var(--c) 17px, #0000 18px);
  --a: #4a1c28; --b2: #4a1c28; --c: #4a1c28; }
.d3-count[data-n="3"]::after { --a: #ff4636; }
.d3-count[data-n="2"]::after { --a: #ff4636; --b2: #ff4636; }
.d3-count[data-n="1"]::after { --a: #ff4636; --b2: #ff4636; --c: #ff4636; }
.d3-count[data-n="go"]::after { --a: #4be36b; --b2: #4be36b; --c: #4be36b; }
.d3-count[data-n="wait"]::after, .d3-count[data-n=""]::after { display: none; }
#play .d3 button.d3-drift { right: calc(16px + var(--r)); bottom: calc(22px + var(--b)); width: 96px; height: 96px; font-size: 18px; background: #6a48d8cc; }
#play .d3 button.d3-brake { right: calc(132px + var(--r)); bottom: calc(14px + var(--b)); }
#play .d3 button.d3-item { right: calc(34px + var(--r)); bottom: calc(138px + var(--b)); width: 76px; height: 76px; font-size: 13px; white-space: pre-line; line-height: 1.1; }
#play .d3 button.d3-item.full { background: #d98a00e8; border-color: #fff; }
`;

/** The track outline, drawn once; karts are placed over a copy of it. */
function outline() {
  const xs = TRACK.map((p) => p.x);
  const zs = TRACK.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const k = 180 / Math.max(x1 - x0, z1 - z0);
  const at = (x, z) => [100 + (x - (x0 + x1) / 2) * k, 100 + (z - (z0 + z1) / 2) * k];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 200;
  const g = canvas.getContext('2d');
  g.lineJoin = 'round';
  g.beginPath();
  TRACK.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p.x, p.z)));
  g.closePath();
  for (const [width, color] of [[15, '#0b0c1a'], [9, '#c9cde6']]) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  const [x, y] = at(TRACK[0].x, TRACK[0].z);
  g.fillStyle = '#ffc53d';
  g.fillRect(x - 3, y - 10, 6, 20);
  return { canvas, at };
}

function view({ THREE, hud, mine, calm, solo }) {
  const scene = createView(THREE, { mine, calm });
  const box = hud.parentElement;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const place = $('.kt-place');
  const rank = place.querySelector('b');
  const lap = $('.kt-lap');
  const gap = $('.kt-gap');
  const time = $('.kt-time');
  const msg = $('.kt-msg');
  const lines = $('.kt-boost');
  const map = $('.kt-map').getContext('2d');
  const track = outline();
  let item = null; // the ITEM button, made by the base
  let held = -1;
  let said = 0; // seconds the message stays
  let mapWait = 0;
  let record = best();
  place.classList.toggle('p2', mine === 1);
  rank.style.background = `#${COLORS[mine].toString(16)}`;
  const rivalName = solo ? 'the bot' : 'your rival';

  const say = (text, seconds = 1.4) => {
    put(msg, text);
    msg.classList.remove('bad');
    said = seconds;
  };

  return {
    scene: scene.scene,
    camera: scene.camera,
    event(e) {
      if (e.k === 'pick') {
        say(`${ITEM_NAMES[e.item]}!`, 1);
        tone(720, 0.12, 'triangle', 0.14, 0, 360);
      } else if (e.k === 'use') {
        if (e.by !== mine) say(`${rivalName === 'the bot' ? 'Bot' : 'Rival'} used ${ITEM_NAMES[e.item]}`, 1);
        tone(300, 0.15, 'sawtooth', 0.1, 0, -120);
      } else if (e.k === 'hit') {
        if (e.to === mine) {
          scene.bump(1);
          sfx('hit');
          say('Spun out!', 1);
        } else if (e.by === mine) {
          sfx('good');
          say(`You got ${rivalName}!`);
        }
      } else if (e.k === 'block' && e.to === mine) {
        say('Shield held!', 1);
        tone(900, 0.2, 'sine', 0.14);
      } else if (e.k === 'bump') {
        scene.bump(0.4);
        tone(110, 0.08, 'square', 0.12);
      } else if (e.k === 'lap' && e.by === mine) {
        const seconds = e.ticks / 60;
        const record0 = record;
        // The first lap includes the run up to the line, a few metres longer than the others.
        if (!record || seconds < record) record = best(seconds);
        const fresh = record !== record0;
        if (e.lap < LAPS) say(e.lap === LAPS - 1 ? `Last lap! ${seconds.toFixed(1)} s` : `${seconds.toFixed(1)} s${fresh ? ', best lap!' : ''}`, 2);
        tone(660, 0.1, 'triangle', 0.16);
        tone(990, 0.15, 'triangle', 0.16, 0.1);
      }
    },
    draw(state, poses, dt) {
      scene.draw(state, poses, dt);
      const me = state.bodies[mine];
      const rival = state.bodies[1 - mine];
      const lead = me.dist - rival.dist;
      put(rank, lead >= 0 ? '1st' : '2nd');
      put(lap, `LAP ${Math.min(LAPS, Math.floor(Math.max(0, me.dist) / LENGTH) + 1)}/${LAPS}`);
      put(gap, `${Math.round(Math.abs(lead))} m ${lead >= 0 ? 'ahead' : 'behind'}`);
      put(time, clock(state.tick));
      if (me.item !== held) {
        held = me.item;
        item ||= box.querySelector('.d3-item');
        item.textContent = held ? `${ICONS[held]}\n${ITEM_NAMES[held]}` : 'ITEM';
        item.classList.toggle('full', held > 0);
      }
      if (me.wrong > 40) {
        put(msg, 'WRONG WAY');
        msg.classList.add('bad');
        said = 0.1;
      } else {
        said -= dt;
        if (said <= 0 && msg.textContent) put(msg, '');
      }
      const fast = me.boost > 0 && !calm;
      if (lines.classList.contains('on') !== fast) lines.classList.toggle('on', fast);

      mapWait -= dt;
      if (mapWait > 0) return;
      mapWait = 0.1;
      map.clearRect(0, 0, 200, 200);
      map.drawImage(track.canvas, 0, 0);
      for (const i of [1 - mine, mine]) {
        const [x, y] = track.at(poses[i].x, poses[i].z);
        map.fillStyle = `#${COLORS[i].toString(16)}`;
        map.strokeStyle = '#fff';
        map.lineWidth = 3;
        map.beginPath();
        if (i) map.rect(x - 9, y - 9, 18, 18);
        else map.arc(x, y, 10, 0, Math.PI * 2);
        map.fill();
        map.stroke();
      }
    },
  };
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  rules: RULES,
  view,
  controls: CONTROLS,
  css: CSS,
  note: () => (best() ? `Your best lap: ${best().toFixed(1)} s` : ''),
}).launch(root, hooks);
