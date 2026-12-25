// HUD, role cards, sounds and styles of Balcony Watch, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { aimed, CARD, COOLDOWN, count, hider, INF, NOTHING, PITCH, PLAY, REVEAL, RULES, SPOTS, tell, VERSION, WATCH, YAW_MAX } from './sim.js';
import { createView } from './render.js';

const LOOK = 0.0045; // radians per pixel of drag, a third of it through the zoomed scope

const HUD = `<div class="sn-scope"></div><div class="sn-cross"><i></i></div>
  <div class="sn-role"><b></b><span></span></div><div class="sn-time"></div>
  <ul class="sn-jobs"></ul><div class="sn-shots"><b></b><span></span></div>
  <div class="sn-msg" role="status"></div><div class="sn-card" role="status"><small></small><h3></h3><p></p><p></p><b></b></div>`;

const CSS = `
.d3 .d3-count:not([data-n="wait"]) { display: none; }
.sn-role { left: 8px; top: 6px; display: flex; gap: 6px; align-items: center; background: #0b0c1ac0; border-radius: 12px; padding: 4px 10px 4px 5px; font-size: 14px; }
.sn-role b { width: 26px; height: 26px; display: grid; place-items: center; border: 2px solid #fff; border-radius: 50%; }
.sn-role.p2 b { border-radius: 5px; }
.sn-time { left: 50%; top: 6px; transform: translateX(-50%); background: #0b0c1ac0; border-radius: 10px; padding: 3px 12px; font-size: 17px; white-space: nowrap; font-variant-numeric: tabular-nums; }
#play .sn-jobs { left: 8px; top: 46px; list-style: none; margin: 0; padding: 4px 9px; background: #0b0c1ab0; border-radius: 10px; font-size: 13px; line-height: 1.5; }
.sn-jobs li.done { opacity: .6; text-decoration: line-through; }
.sn-jobs li.go { color: #7dffa0; }
.sn-shots[hidden] { display: none; }
.sn-shots { left: 8px; top: 46px; background: #0b0c1ab0; border-radius: 10px; padding: 5px 10px; font-size: 14px; display: flex; flex-direction: column; gap: 2px; }
.sn-shots b { font-size: 19px; letter-spacing: 3px; }
.sn-msg { left: 0; right: 0; top: 40px; margin: auto; width: fit-content; max-width: 56%; text-align: center; font-size: 17px; font-weight: 900; background: #000c; border-radius: 10px; padding: 4px 12px; }
.sn-msg:empty { display: none; }
#play .sn-card { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(430px, 72%); background: #0b0c1aee; border: 3px solid #fff; border-radius: 16px; padding: 10px 16px; text-align: center; display: none; }
#play .sn-card.on { display: block; }
#play .sn-card.end { top: auto; bottom: 8px; transform: translateX(-50%); }
.sn-card small { font-size: 13px; opacity: .8; }
.sn-card h3 { margin: 2px 0 6px; font-size: 22px; font-weight: 900; color: #ffe36b; }
.sn-card p { margin: 4px 0; font-size: 14px; line-height: 1.35; font-weight: 700; }
.sn-card p:empty { display: none; }
.sn-card b { display: block; font-size: 26px; }
.sn-card.end b { display: none; }
.sn-cross, .sn-scope { display: none; }
.sn-watch .sn-cross { display: block; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #000a; }
.sn-cross::before, .sn-cross::after { content: ''; position: absolute; left: 50%; top: -9px; bottom: -9px; width: 2px; margin-left: -1px; background: linear-gradient(#fff 0 13px, #0000 13px calc(100% - 13px), #fff calc(100% - 13px)); }
.sn-cross::after { transform: rotate(90deg); }
.sn-cross i { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: #ff2fb0; }
.sn-cross.on { border-color: #ffe36b; border-width: 4px; margin: -25px; }
.sn-watch .sn-scope.on { display: block; inset: 0; background: radial-gradient(circle at center, #0000 0 34vmin, #000 35vmin, #000c 36vmin, #000a 100%); }
#play .d3 button.d3-use { right: calc(22px + var(--r)); bottom: calc(22px + var(--b)); width: 108px; height: 108px; font-size: 22px; background: #2f9e5ecc; }
#play .d3 button.d3-fire { right: calc(20px + var(--r)); bottom: calc(20px + var(--b)); width: 98px; height: 98px; font-size: 20px; background: #b02a86d8; }
#play .d3 button.d3-zoom { right: calc(32px + var(--r)); bottom: calc(136px + var(--b)); width: 76px; height: 76px; }
#play .d3 button.d3-fire.wait { filter: grayscale(.8) brightness(.7); }
#play .d3 .sn-watch button.d3-use, #play .d3 .sn-watch .d3-stick, #play .d3 .sn-inf button.d3-fire, #play .d3 .sn-inf button.d3-zoom { display: none; }
`;

const ROLES = {
  [INF]: ['YOU ARE THE INFILTRATOR', 'Stand on a ringed spot and press USE. Do all four jobs, then leave by the green arch.', 'You are the robot under your number. Walk and stop like the others.'],
  [WATCH]: ['YOU ARE THE WATCHER', 'One robot is your rival. Drag to look, ZOOM, then FIRE paint at it. Three shots, a miss jams the scope.', 'A lamp lights beside a spot a few seconds after your rival finishes its job there.'],
};
const ENDS = { tag: 'Tagged with paint!', out: 'Out through the arch!', time: "Time's up!" };

function view({ THREE, hud, mine, calm, solo, act, aim }, controls) {
  const scene = createView(THREE, { mine, calm });
  const box = hud.parentElement;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const role = $('.sn-role');
  const time = $('.sn-time');
  const jobs = $('.sn-jobs');
  const shots = $('.sn-shots');
  const msg = $('.sn-msg');
  const card = $('.sn-card');
  const cross = $('.sn-cross');
  const scope = $('.sn-scope');
  const [small, h3, p1, p2, big] = ['small', 'h3', 'p', 'p + p', 'b'].map((s) => card.querySelector(s));
  const items = SPOTS.map(() => jobs.appendChild(document.createElement('li')));
  const fire = box.querySelector('.d3-fire');
  role.classList.toggle('p2', mine === 1);
  role.firstChild.textContent = mine + 1;
  role.firstChild.style.background = mine ? '#ff4d5e' : '#3b9dff';
  let was = '';
  let said = 0;
  let ended = 'time';
  const rival = solo ? 'the bot' : 'your rival';

  const say = (text, seconds = 2) => {
    put(msg, text);
    said = seconds;
  };
  const toggle = (node, name, on) => { if (node.classList.contains(name) !== on) node.classList.toggle(name, on); };

  return {
    scene: scene.scene,
    camera: scene.camera,
    event(e) {
      const state = this.state;
      if (!state) return;
      const hiding = state.bodies[mine].role === INF;
      if (e.k === 'go') {
        sfx('go');
        say(hiding ? 'Blend in...' : 'Find the player', 1.5);
      } else if (e.k === 'task') {
        sfx('good');
        say(count(state.done | (1 << e.s)) >= 4 ? 'All done! Leave by the arch' : 'Job done. Walk away, the lamp will light', 2.5);
      } else if (e.k === 'lamp') {
        tone(1180, 0.5, 'sine', 0.12);
        say(hiding ? 'A lamp lit!' : `A lamp lit: ${SPOTS[e.s].name} (${'ABCD'[e.s]})`, 2.5);
      } else if (e.k === 'shot') {
        tone(220, 0.18, 'square', 0.14, 0, -160);
        tone(90, 0.25, 'sawtooth', 0.1, 0.05);
        scene.splash(e.d);
        if (!e.hit) say(hiding ? 'Missed! The scope is jammed' : 'Miss! Scope jammed', 2.5);
      } else if (e.k === 'end') ended = e.how;
    },
    draw(state, poses, dt) {
      this.state = state;
      const me = state.bodies[mine];
      const hiding = me.role === INF;
      const watching = !hiding;
      const key = `${state.half} ${me.role}`;
      if (key !== was) {
        was = key;
        // New half: the other set of controls.
        aim(0);
        controls.stick = hiding;
        toggle(box, 'sn-inf', hiding);
        toggle(box, 'sn-watch', watching);
        put(role.lastChild, hiding ? 'INFILTRATOR' : 'WATCHER');
        jobs.hidden = watching;
        shots.hidden = hiding;
        put(msg, '');
        said = 0;
      }
      controls.sens = me.zoom ? LOOK / 3 : LOOK;
      scene.draw(state, poses, dt);

      let seen = -1;
      if (watching) {
        seen = aimed(poses, me.yaw, me.pitch);
        act(seen < 0 ? NOTHING : seen + 1);
      }
      toggle(cross, 'on', seen >= 0);
      toggle(scope, 'on', watching && me.zoom === 1);
      toggle(fire, 'wait', state.reload > 0 || state.shots === 0);

      put(time, `Half ${state.half + 1}/2 · ${state.phase === PLAY ? Math.ceil(state.timer / 60) : 100}s`);
      if (hiding) {
        items.forEach((li, i) => {
          const done = !!((state.done >> i) & 1);
          put(li, `${'ABCD'[i]} ${SPOTS[i].name}${done ? ' ✓' : ''}`);
          toggle(li, 'done', done);
          toggle(li, 'go', state.done === 15 && i === 0);
        });
        if (state.done === 15) {
          put(items[0], 'Now leave by the arch');
          toggle(items[0], 'done', false);
          items.forEach((li, i) => { li.hidden = i > 0; });
        } else items.forEach((li) => { li.hidden = false; });
      } else {
        put(shots.firstChild, '●'.repeat(state.shots) + '○'.repeat(3 - state.shots));
        put(shots.lastChild, state.shots === 0 ? 'No paint left' : state.reload > COOLDOWN ? `Jammed ${Math.ceil(state.reload / 60)}s` : `Lamps lit ${count(state.lamps)}/4`);
      }

      // The last half card leaves before the result comes up.
      const showing = state.phase === CARD || (state.phase === REVEAL && !(state.half && state.timer < 6));
      toggle(card, 'on', showing);
      toggle(card, 'end', state.phase === REVEAL);
      if (state.phase === CARD) {
        const [title, one, two] = ROLES[me.role] || ROLES[WATCH];
        put(small, `Half ${state.half + 1} of 2${state.half ? `, roles swapped` : ''}`);
        put(h3, title);
        put(p1, one);
        put(p2, two);
        put(big, Math.ceil(state.timer / 60));
      } else if (state.phase === REVEAL) {
        const inf = hider(state);
        const score = state.scores[inf];
        put(small, `Half ${state.half + 1} of 2`);
        put(h3, ENDS[ended]);
        put(p1, score ? `${inf === mine ? 'You' : rival[0].toUpperCase() + rival.slice(1)}: ${tell(score)}.` : '');
        put(p2, inf === mine ? 'Your robot is marked ! for all to see.' : 'The robot marked ! was the player.');
      }
      said -= dt;
      if ((said <= 0 || showing) && msg.textContent) put(msg, '');
    },
  };
}

export const launch = (root, hooks) => {
  // One object for the round: the view flips the stick and the look speed as the roles change.
  let controls;
  return duo3d(def, {
    version: VERSION,
    rules: RULES,
    view: (api) => view(api, controls),
    controls: () => (controls = {
      stick: true,
      look: true,
      sens: LOOK,
      yaw: YAW_MAX,
      pitch: PITCH,
      buttons: [
        { id: 'use', label: 'USE', keys: ['Space', 'KeyE'] },
        { id: 'zoom', label: 'ZOOM', keys: ['KeyZ', 'ShiftLeft'] },
        { id: 'fire', label: 'FIRE', keys: ['Enter', 'KeyF'] },
      ],
    }),
    css: CSS,
  }).launch(root, hooks);
};
