// HUD, role cards, map, sounds and styles of Hedge Hunt, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import {
  CARD, centre, edgeAt, EDGES, EXIT, EXPLORER, GATHER, HALF, PLAY, PING_FLARE, PING_RELIC, PLAY_TICKS, REVEAL, ROOTS_COOL,
  RULES, STAMINA, VERSION, WAKE, WALL, count, explorer, tell,
} from './sim.js';
import { createView, COLORS } from './render.js';

const HEART = [0, 1.5, 0.95, 0.55]; // seconds between beats
const PING_SHOWN = 240; // ticks

const HUD = `<div class="hh-veil"></div><div class="hh-daze"></div>
  <div class="hh-role"><b></b><span></span></div><canvas class="hh-map" width="208" height="208" aria-label="Map of the maze"></canvas>
  <div class="hh-top"><span class="hh-time"></span><span class="hh-relics"></span></div>
  <div class="hh-msg" role="status"></div>
  <div class="hh-noise"><i>▲</i><span></span></div>
  <div class="hh-gather"><i></i></div>
  <div class="hh-heart" aria-label="Heartbeat"><b>♥</b><span></span></div>
  <div class="hh-breath"><i></i><span>breath</span></div>
  <div class="hh-card" role="status"><small></small><h3></h3><p></p><p></p><b></b></div>`;

const CSS = `
.d3 .d3-count:not([data-n="wait"]) { display: none; }
.hh-veil { inset: -60px; opacity: 0; transition: opacity .4s; background: radial-gradient(ellipse at center, #0000 40%, #7a0b26 100%); }
.hh-daze { inset: -60px; opacity: 0; transition: opacity .5s; background: #fff4c8; }
.hh-role { left: 8px; top: 6px; display: flex; gap: 6px; align-items: center; background: #0b0c1ac0; border-radius: 12px; padding: 3px 10px 3px 4px; font-size: 14px; }
.hh-role b { width: 26px; height: 26px; display: grid; place-items: center; border: 2px solid #fff; border-radius: 50%; }
.hh-role.p2 b { border-radius: 5px; }
#play .hh-map { inset: 44px auto auto 8px; width: 104px; height: 104px; background: #0b0c1aa0; border-radius: 10px; }
.hh-top { left: 50%; top: 6px; transform: translateX(-50%); background: #0b0c1ac0; border-radius: 10px; padding: 3px 12px; font-size: 17px; white-space: nowrap; font-variant-numeric: tabular-nums; display: flex; gap: 12px; }
.hh-relics { color: #ffd45c; letter-spacing: 2px; }
.hh-msg { left: 0; right: 0; top: 40px; margin: auto; width: fit-content; max-width: 56%; text-align: center; font-size: 17px; font-weight: 900; background: #000c; border-radius: 10px; padding: 4px 12px; }
.hh-msg:empty { display: none; }
.hh-noise { left: 50%; top: 50%; width: 0; height: 0; display: none; }
.hh-noise i { position: absolute; left: -16px; top: -110px; width: 32px; height: 32px; line-height: 32px; text-align: center; font-style: normal; font-size: 26px; color: #ffb53a; transform-origin: 16px 110px; }
.hh-noise span { position: absolute; left: -90px; width: 180px; top: -50px; text-align: center; font-size: 13px; color: #ffd9a0; }
.hh-gather { left: 50%; top: 62%; width: 130px; height: 12px; margin-left: -65px; background: #0b0c1ac0; border: 2px solid #fff; border-radius: 8px; overflow: hidden; display: none; }
.hh-gather i { display: block; height: 100%; background: #ffd45c; }
.hh-heart { left: 50%; bottom: 8px; transform: translateX(-50%); display: flex; gap: 6px; align-items: center; background: #0b0c1ac0; border-radius: 14px; padding: 2px 12px; font-size: 14px; white-space: nowrap; }
.hh-heart b { font-size: 24px; color: #9aa3c8; display: inline-block; transition: transform .12s; }
.hh-heart.near b { color: #ff7a8a; }
.hh-heart b.thump { transform: scale(1.35); }
.hh-breath { right: calc(136px + var(--r, 0px)); bottom: 26px; width: 74px; text-align: center; font-size: 12px; }
.hh-breath i { display: block; height: 9px; border-radius: 6px; border: 1px solid #fff; background: linear-gradient(#7dffa0, #7dffa0) left / var(--w, 100%) 100% no-repeat #0b0c1ac0; }
.hh-breath.tired i { background-image: linear-gradient(#ffae42, #ffae42); }
#play .hh-card { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(440px, calc(100% - 232px)); background: #0b0c1aee; border: 3px solid #fff; border-radius: 16px; padding: 10px 16px; text-align: center; display: none; }
#play .hh-card.on { display: block; }
.hh-card small { font-size: 13px; opacity: .8; }
.hh-card h3 { margin: 2px 0 6px; font-size: 22px; font-weight: 900; color: #ffe36b; }
.hh-card p { margin: 4px 0; font-size: 14px; line-height: 1.35; font-weight: 700; }
.hh-card p:empty { display: none; }
.hh-card b { display: block; font-size: 24px; }
.hh-card b:empty { display: none; }
#play .d3 button.d3-run { right: calc(20px + var(--r)); bottom: calc(18px + var(--b)); width: 104px; height: 104px; font-size: 21px; background: #2f8f54cc; }
#play .d3 button.d3-flare { right: calc(30px + var(--r)); bottom: calc(136px + var(--b)); width: 80px; height: 80px; background: #c07a10d8; white-space: pre-line; line-height: 1.15; }
#play .d3 button.d3-roots { right: calc(22px + var(--r)); bottom: calc(24px + var(--b)); width: 104px; height: 104px; background: #7a4a2ad8; white-space: pre-line; line-height: 1.15; }
#play .d3 button.d3-btn.wait { filter: grayscale(.8) brightness(.65); }
#play .d3 .hh-is-beast button.d3-run, #play .d3 .hh-is-beast button.d3-flare, #play .d3 .hh-is-explorer button.d3-roots { display: none; }
`;

const CARDS = {
  explorer: ['YOU ARE THE EXPLORER', 'Stand by each of the 4 relics to draw it into your lantern, then leave by the gate.', 'A faster heartbeat means the beast is near. RUN, or FLARE when you see it. Running is loud.'],
  beast: ['YOU ARE THE BEAST', 'Catch the explorer. You are fast in a straight line and slow to turn.', 'Follow the glowing footprints and the noises. ROOTS block the passage in front of you.'],
};
const ENDS = { caught: 'Caught by the beast!', out: 'Out through the gate!', time: "Time's up!" };

/** The walls, drawn once. */
function plan(maze) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 208;
  const k = 200 / (HALF * 2);
  const at = (x, z) => [104 + x * k, 104 + z * k];
  const c = canvas.getContext('2d');
  c.strokeStyle = '#8fc79a';
  c.lineWidth = Math.max(3, WALL * k);
  c.lineCap = 'round';
  c.beginPath();
  for (let e = 0; e < EDGES; e++) {
    if (!maze.walls[e]) continue;
    const { x, z, across } = edgeAt(e);
    c.moveTo(...at(x - (across ? 1.5 : 0), z - (across ? 0 : 1.5)));
    c.lineTo(...at(x + (across ? 1.5 : 0), z + (across ? 0 : 1.5)));
  }
  c.stroke();
  return { canvas, at };
}

function view({ THREE, hud, mine, calm, solo, aim }) {
  const box = hud.parentElement;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const role = $('.hh-role');
  const time = $('.hh-time');
  const relics = $('.hh-relics');
  const msg = $('.hh-msg');
  const noise = $('.hh-noise');
  const gather = $('.hh-gather');
  const heart = $('.hh-heart');
  const breath = $('.hh-breath');
  const veil = $('.hh-veil');
  const daze = $('.hh-daze');
  const card = $('.hh-card');
  const [small, h3, p1, p2, big] = ['small', 'h3', 'p', 'p + p', 'b'].map((s) => card.querySelector(s));
  const map = $('.hh-map').getContext('2d');
  const flare = box.querySelector('.d3-flare');
  const roots = box.querySelector('.d3-roots');
  role.classList.toggle('p2', mine === 1);
  role.firstChild.textContent = mine + 1;
  role.firstChild.style.background = `#${COLORS[mine].toString(16)}`;
  const scene = createView(THREE, { mine, calm });
  let walls = null;
  let state = null;
  let was = '';
  let said = 0;
  let ended = 'time';
  let beat = 0;
  let thumped = 0;
  let heard = 0;
  let mapWait = 0;
  const rival = solo ? 'The bot' : 'Your rival';

  const say = (text, seconds = 2) => {
    put(msg, text);
    said = seconds;
  };
  const toggle = (node, name, on) => { if (node.classList.contains(name) !== on) node.classList.toggle(name, on); };
  const style = (node, name, value) => { if (node.style[name] !== value) node.style[name] = value; };

  function drawMap(pose, exploring) {
    map.clearRect(0, 0, 208, 208);
    map.drawImage(walls.canvas, 0, 0);
    const [ex, ey] = walls.at(centre(EXIT).x, -HALF);
    map.fillStyle = state.got === 15 ? '#7dffb0' : '#8890a8';
    map.fillRect(ex - 11, ey, 22, 9);
    map.fillStyle = '#ffd45c';
    state.maze.relics.forEach((c, i) => {
      if (state.got & (1 << i)) return;
      const [x, y] = walls.at(centre(c).x, centre(c).z);
      map.beginPath();
      for (const [dx, dy] of [[0, -9], [8, 0], [0, 9], [-8, 0]]) map.lineTo(x + dx, y + dy);
      map.fill();
    });
    const root = exploring ? state.bodies[mine].wall : state.root;
    if (root) {
      const { x, z, across } = edgeAt(root - 1);
      map.strokeStyle = '#d8894a';
      map.lineWidth = 9;
      map.beginPath();
      map.moveTo(...walls.at(x - (across ? 1.2 : 0), z - (across ? 0 : 1.2)));
      map.lineTo(...walls.at(x + (across ? 1.2 : 0), z + (across ? 0 : 1.2)));
      map.stroke();
    }
    const q = state.ping;
    if (!exploring && q && q.age < PING_SHOWN) {
      const [x, y] = walls.at(q.x, q.z);
      map.strokeStyle = `rgba(255,181,58,${1 - q.age / PING_SHOWN})`;
      map.lineWidth = 4;
      for (const r of [7, 15]) {
        map.beginPath();
        map.arc(x, y, r, 0, 7);
        map.stroke();
      }
    }
    // Only this player is ever on the map.
    const [x, y] = walls.at(pose.x, pose.z);
    map.save();
    map.translate(x, y);
    map.rotate(-pose.yaw);
    map.fillStyle = `#${COLORS[mine].toString(16)}`;
    map.strokeStyle = '#fff';
    map.lineWidth = 3;
    map.beginPath();
    map.moveTo(0, -13);
    map.lineTo(9, 9);
    map.lineTo(-9, 9);
    map.closePath();
    map.fill();
    map.stroke();
    map.restore();
  }

  return {
    scene: scene.scene,
    camera: scene.camera,
    event(e) {
      if (!state) return;
      const exploring = state.bodies[mine].role === EXPLORER;
      if (e.k === 'go') {
        sfx('go');
        say(exploring ? 'Find the relics' : 'Wake up...', 2);
      } else if (e.k === 'relic') {
        tone(exploring ? 780 : 520, 0.25, 'triangle', 0.18, 0, 500);
        if (e.n === 4) say(exploring ? 'The gate is open! Go north' : 'The gate is open! Guard it', 3);
        else say(exploring ? `Relic ${e.n} of 4` : `A relic was taken: ${e.n} of 4`);
      } else if (e.k === 'flare') {
        tone(1200, 0.3, 'sine', 0.2, 0, -900);
        const me = state.bodies[mine];
        scene.flare(me.x - Math.sin(me.yaw), me.z - Math.cos(me.yaw));
        say(e.hit ? 'Dazzled it! Run' : 'Your flare found nothing', 2);
      } else if (e.k === 'dazzled') {
        tone(1500, 0.4, 'sine', 0.14, 0, -1000);
        say('Dazzled by a flare!', 1.8);
      } else if (e.k === 'roots') {
        tone(120, 0.4, 'sawtooth', 0.12, 0, -60);
        say('Roots block the passage', 1.6);
      } else if (e.k === 'rustle') {
        tone(150, 0.35, 'sawtooth', 0.14, 0, -80);
        say('Roots block a passage!', 2);
      } else if (e.k === 'end') {
        ended = e.how;
        if (ended === 'caught') {
          tone(90, 0.5, 'sawtooth', 0.2, 0, -40);
          sfx('hit');
        } else sfx('good');
      }
    },
    draw(now, poses, dt) {
      state = now;
      walls ||= plan(state.maze);
      const me = state.bodies[mine];
      const exploring = me.role === EXPLORER;
      const key = `${state.half} ${me.role}`;
      if (key !== was) {
        was = key;
        toggle(box, 'hh-is-explorer', exploring);
        toggle(box, 'hh-is-beast', !exploring);
        put(role.lastChild, exploring ? 'EXPLORER' : 'BEAST');
        heart.hidden = breath.hidden = !exploring;
        put(msg, '');
        said = beat = 0;
        heard = 0;
      }
      // Each half starts looking the way the body was put.
      if (state.phase === CARD) aim(me.yaw);
      scene.draw(state, poses, dt);

      const playing = state.phase === PLAY;
      if (state.phase !== REVEAL) put(time, `${state.half + 1}/2 · ${Math.ceil((playing ? state.timer : PLAY_TICKS) / 60)}s`);
      put(relics, '◆'.repeat(count(state.got)) + '◇'.repeat(4 - count(state.got)));

      const level = playing && exploring ? state.beat : 0;
      style(veil, 'opacity', String([0, 0.15, 0.35, 0.55][level]));
      toggle(heart, 'near', level > 1);
      put(heart.lastChild, ['all quiet', 'something stirs', 'it is near', 'very near!'][level]);
      beat -= dt;
      if (level && beat <= 0) {
        beat = HEART[level];
        tone(64, 0.11, 'sine', 0.3);
        tone(52, 0.13, 'sine', 0.24, 0, -12);
        thumped = 0.15;
      }
      thumped -= dt;
      toggle(heart.firstChild, 'thump', !calm && thumped > 0);

      if (exploring) {
        const wide = `${Math.round((me.stam / STAMINA) * 100)}%`;
        if (breath.style.getPropertyValue('--w') !== wide) breath.style.setProperty('--w', wide);
        toggle(breath, 'tired', me.tired === 1);
        put(flare, `FLARE\n${'●'.repeat(me.flares)}${'○'.repeat(Math.max(0, 2 - me.flares))}`);
        toggle(flare, 'wait', !me.flares);
      } else {
        const cool = Math.ceil(me.cool / 60);
        put(roots, me.cool > 0 ? `ROOTS\n${Math.min(cool, ROOTS_COOL / 60)}s` : 'ROOTS');
        toggle(roots, 'wait', me.cool > 0);
        if (playing && state.timer > PLAY_TICKS - WAKE) say('You are waking up...', 0.2);
      }
      style(daze, 'opacity', !exploring && playing && me.stun > 0 && state.timer <= PLAY_TICKS - WAKE ? (calm ? '0.4' : '0.65') : '0');

      style(gather, 'display', playing && exploring && state.gather ? 'block' : 'none');
      style(gather.firstChild, 'width', `${Math.round((state.gather / GATHER) * 100)}%`);

      const q = !exploring && playing ? state.ping : null;
      if (q && q.n !== heard) {
        heard = q.n;
        tone(q.kind === PING_RELIC ? 660 : q.kind === PING_FLARE ? 440 : 300, 0.18, 'square', 0.1);
      }
      const fresh = !!q && q.age < PING_SHOWN;
      style(noise, 'display', fresh ? 'block' : 'none');
      if (fresh) {
        const pose = poses[mine];
        const turn = pose.yaw - Math.atan2(-(q.x - pose.x), -(q.z - pose.z));
        style(noise.firstChild, 'transform', `rotate(${turn.toFixed(2)}rad)`);
        put(noise.lastChild, `${['', 'footsteps', 'a relic!', 'a flare'][q.kind]} ${Math.round(Math.hypot(q.x - pose.x, q.z - pose.z))} m`);
      }

      // The last half's card leaves before the result comes up.
      const showing = state.phase === CARD || (state.phase === REVEAL && !(state.half && state.timer < 6));
      toggle(card, 'on', showing);
      if (state.phase === CARD) {
        const [title, one, two] = CARDS[exploring ? 'explorer' : 'beast'];
        put(small, `Half ${state.half + 1} of 2${state.half ? ', roles swapped' : ''}`);
        put(h3, title);
        put(p1, one);
        put(p2, two);
        put(big, Math.ceil(state.timer / 60));
      } else if (state.phase === REVEAL) {
        const who = explorer(state);
        const score = state.scores[who];
        put(small, `Half ${state.half + 1} of 2`);
        put(h3, ENDS[ended]);
        put(p1, score ? `${who === mine ? 'You' : rival}: ${tell(score)}.` : '');
        put(p2, state.half ? '' : 'Now you swap roles, in the same maze.');
        put(big, '');
      }

      said -= dt;
      if ((said <= 0 || showing) && msg.textContent) put(msg, '');

      mapWait -= dt;
      if (mapWait <= 0) {
        mapWait = 0.08;
        drawMap(poses[mine], exploring);
      }
    },
  };
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  rules: RULES,
  view,
  controls: {
    stick: true,
    look: true,
    buttons: [
      { id: 'run', label: 'RUN', keys: ['ShiftLeft', 'ShiftRight'] },
      { id: 'flare', label: 'FLARE', keys: ['Space'] },
      { id: 'roots', label: 'ROOTS', keys: ['Space'] },
    ],
  },
  css: CSS,
}).launch(root, hooks);
