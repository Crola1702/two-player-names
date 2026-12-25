// HUD, role cards, sounds and styles of Toybox Hideout, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { CARD, CONTROLS, HIDE, HIDER, KINDS, REVEAL, RULES, SEEK, STEP, TIMES, VERSION } from './sim.js';
import { createView } from './render.js';

const HUD = `<div class="pp-cover"></div>
  <div class="pp-role"><b></b><span></span></div><div class="pp-time"></div>
  <div class="pp-sub"></div><div class="pp-cross"></div><div class="pp-name"></div>
  <div class="pp-dir" aria-hidden="true"><i></i></div><div class="pp-msg" role="status"></div>
  <div class="pp-card" role="status"><small></small><h3></h3><p></p><p></p><b></b></div>`;

const CSS = `
.d3 .d3-count:not([data-n="wait"]) { display: none; }
.pp-cover { inset: -90px; background: #12132a; display: none; }
.pp-cover.on { display: block; }
.pp-role { left: 8px; top: 6px; display: flex; gap: 6px; align-items: center; background: #0b0c1ac8; border-radius: 12px; padding: 4px 10px 4px 5px; font-size: 14px; }
.pp-role b { width: 26px; height: 26px; display: grid; place-items: center; border: 2px solid #fff; border-radius: 50%; background: #3b9dff; }
.pp-role.p2 b { border-radius: 5px; background: #ff4d5e; }
.pp-time { left: 50%; top: 6px; transform: translateX(-50%); background: #0b0c1ac8; border-radius: 10px; padding: 3px 12px; font-size: 18px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pp-sub { left: 8px; top: 46px; background: #0b0c1ab0; border-radius: 10px; padding: 3px 9px; font-size: 13px; }
.pp-sub:empty, .pp-name:empty, .pp-msg:empty { display: none; }
.pp-cross { left: 50%; top: 50%; width: 26px; height: 26px; margin: -15px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #000a; display: none; }
.pp-cross.on { border-color: #ffe36b; border-width: 4px; width: 30px; height: 30px; margin: -19px; }
.pp-name { left: 50%; top: calc(50% + 24px); transform: translateX(-50%); font-size: 13px; white-space: nowrap; }
.pp-msg { left: 0; right: 0; top: 42px; margin: auto; width: fit-content; max-width: 56%; text-align: center; font-size: 18px; font-weight: 900; background: #000c; border-radius: 10px; padding: 4px 12px; }
.pp-dir { left: 50%; top: 50%; width: 0; height: 0; display: none; }
.pp-dir.on { display: block; }
.pp-dir i { position: absolute; left: -34px; top: -112px; width: 68px; height: 26px; border-top: 9px solid #ffe36b; border-radius: 50%; filter: drop-shadow(0 1px 3px #000); }
.pp-dir i::after { content: '♪'; position: absolute; left: 27px; top: 2px; font: 900 24px system-ui, sans-serif; color: #ffe36b; }
#play .pp-card { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(440px, 74%); background: #0b0c1aee; border: 3px solid #fff; border-radius: 16px; padding: 10px 16px; text-align: center; display: none; }
#play .pp-card.on { display: block; }
#play .pp-card.end { top: auto; bottom: 8px; transform: translateX(-50%); }
.pp-card small { font-size: 13px; opacity: .8; }
.pp-card h3 { margin: 2px 0 6px; font-size: 22px; font-weight: 900; color: #ffe36b; }
.pp-card p { margin: 4px 0; font-size: 14px; line-height: 1.35; font-weight: 700; }
.pp-card p:empty, .pp-card b:empty { display: none; }
.pp-card b { display: block; font-size: 26px; }
#play .d3 button.d3-tag { right: calc(22px + var(--r)); bottom: calc(26px + var(--b)); width: 108px; height: 108px; font-size: 24px; background: #b0672ad8; }
#play .d3 button.d3-tag.wait { filter: grayscale(.8) brightness(.7); }
#play .d3 button.d3-lock { right: calc(18px + var(--r)); bottom: calc(18px + var(--b)); width: 92px; height: 92px; font-size: 18px; background: #2f7f9ee0; }
#play .d3 button.d3-copy { right: calc(20px + var(--r)); bottom: calc(126px + var(--b)); width: 80px; height: 80px; font-size: 17px; background: #2f9e5ee0; }
#play .d3 button.d3-turn { right: calc(128px + var(--r)); bottom: calc(18px + var(--b)); width: 74px; height: 74px; }
#play .d3 button.d3-decoy { right: calc(118px + var(--r)); bottom: calc(110px + var(--b)); width: 70px; height: 70px; font-size: 14px; }
#play .d3 button.d3-decoy.wait { opacity: .35; }
#play .d3 .pp-seeker button:is(.d3-copy, .d3-turn, .d3-lock, .d3-decoy), #play .d3 .pp-hider button.d3-tag { display: none; }
#play .d3 .pp-blind button.d3-btn, #play .d3 .pp-blind .d3-stick { display: none; }
`;

const TEXT = [
  ['YOU HIDE', 'Stand next to a toy and press COPY to become one like it. Line up with TURN, then LOCK.', 'You whistle every few seconds. DECOY leaves a copy that takes your next two.'],
  ['YOU SEEK', 'One toy is your rival. Drag to look, aim and press TAG.', 'A wrong toy stuns you. An arrow shows roughly where each whistle came from.'],
];
const ARROW = Math.PI / 4;

function view({ THREE, hud, mine, calm, solo, aim }) {
  let scene = null;
  let state = null;
  const holder = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera();
  const box = hud.parentElement;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const role = $('.pp-role');
  const [time, sub, cross, name, dir, msg, card, cover] = ['.pp-time', '.pp-sub', '.pp-cross', '.pp-name', '.pp-dir', '.pp-msg', '.pp-card', '.pp-cover'].map($);
  const [small, h3, p1, p2, big] = ['small', 'h3', 'p', 'p + p', 'b'].map((s) => card.querySelector(s));
  role.classList.toggle('p2', mine === 1);
  put(role.firstChild, mine + 1);
  const rival = solo ? 'Bot' : 'Rival';
  let was = '';
  let said = 0;
  let pointing = 0;
  let sector = 0;
  let turned = '';
  let ended = 'time';
  let buttons = null;

  const say = (text, seconds = 2) => {
    put(msg, text);
    said = seconds;
  };
  const toggle = (node, cls, on) => { if (node.classList.contains(cls) !== on) node.classList.toggle(cls, on); };
  const whistleSound = (volume) => {
    tone(1300, 0.18, 'sine', volume, 0, 700);
    tone(2000, 0.3, 'sine', volume, 0.2, -500);
  };

  function events(e) {
    const hiding = state.bodies[mine].role === HIDER;
    if (e.k === 'go') {
      sfx('go');
      say(hiding ? 'Here they come. Hold still!' : 'Find them!', 2);
    } else if (e.k === 'whistle') {
      sector = e.s;
      pointing = 2.6;
      whistleSound(0.14);
      say('A whistle!', 1.6);
    } else if (e.k === 'whistled') {
      whistleSound(0.05);
      say(e.d ? 'Your decoy whistled' : 'You whistled!', 1.6);
    } else if (e.k === 'miss') {
      scene.fire();
      tone(260, 0.1, 'square', 0.08, 0, -90);
    } else if (e.k === 'wrong') {
      scene.burst(e.x, e.z, false);
      if (!hiding) scene.fire();
      tone(140, 0.35, 'sawtooth', 0.12, 0, -60);
      say(hiding ? (e.d ? 'They fell for your decoy!' : 'They tagged the wrong toy!') : e.d ? 'A decoy! Stunned' : 'Just a toy. Stunned', 2.4);
    } else if (e.k === 'found' || e.k === 'time') {
      ended = e.k;
      scene.show(e.x, e.z);
      if (e.k === 'found') {
        scene.burst(e.x, e.z, true);
        sfx('boom');
      }
      sfx('good');
    } else if (e.k === 'decoy') {
      sfx('good');
      say('Decoy down. Now slip away', 2);
    } else if (e.k === 'nospace') say('No room for a decoy there', 1.6);
  }

  const shell = {
    scene: holder,
    camera: eye,
    event(e) { if (scene) events(e); },
    draw(now, poses, dt) {
      if (!scene) {
        state = now;
        scene = createView(THREE, { mine, calm, room: state.room });
        shell.scene = scene.scene;
        scene.camera.aspect = eye.aspect;
        scene.camera.updateProjectionMatrix();
        shell.camera = scene.camera;
        buttons = Object.fromEntries(CONTROLS.buttons.map((b) => [b.id, box.querySelector(`.d3-${b.id}`)]));
      }
      const me = state.bodies[mine];
      const hiding = me.role === HIDER;
      const key = `${state.half} ${me.role}`;
      if (key !== was) {
        was = key;
        // New half: the look starts straight again, with the other set of controls.
        aim(0);
        toggle(box, 'pp-hider', hiding);
        toggle(box, 'pp-seeker', !hiding);
        put(role.lastChild, hiding ? 'HIDER' : 'SEEKER');
        pointing = 0;
        put(msg, '');
        said = 0;
      }
      const target = scene.draw(state, poses, dt);

      const phase = state.phase;
      const blind = !hiding && (phase === CARD || phase === HIDE);
      toggle(cover, 'on', blind);
      toggle(box, 'pp-blind', blind || phase === REVEAL || phase === CARD);
      const left = Math.ceil(state.timer / 60);
      put(time, `Half ${state.half + 1}/2 · ${phase === SEEK ? left : phase === HIDE ? `hide ${left}` : TIMES[SEEK] / 60}`);
      let note = '';
      if (hiding && phase === HIDE) note = `${KINDS[me.type].name} · seeker comes in ${left}`;
      else if (hiding && phase === SEEK) note = `${KINDS[me.type].name}${me.lock ? ', locked' : ''} · whistle in ${Math.ceil(state.next / 60)}`;
      else if (!hiding && phase === SEEK) note = me.stun > 0 ? `Stunned ${Math.ceil(me.stun / 60)}` : 'Which toy is alive?';
      put(sub, note);
      toggle(card, 'on', phase === CARD || (phase === REVEAL && !(state.half && state.timer < 6)) || (blind && phase === HIDE));
      toggle(card, 'end', phase === REVEAL);
      if (phase === CARD) {
        const [title, one, two] = TEXT[me.role];
        put(small, `Half ${state.half + 1} of 2${state.half ? ', roles swapped' : ''}`);
        put(h3, title);
        put(p1, one);
        put(p2, two);
        put(big, left);
      } else if (blind) {
        put(small, `Half ${state.half + 1} of 2 · no peeking`);
        put(h3, 'EYES SHUT');
        put(p1, `${rival} is picking a toy and a spot.`);
        put(p2, 'Turn up the sound and listen for whistles.');
        put(big, left);
      } else if (phase === REVEAL) {
        const side = hiding ? mine : 1 - mine;
        put(small, `Half ${state.half + 1} of 2`);
        put(h3, ended === 'found' ? 'FOUND!' : "TIME'S UP!");
        put(p1, `${side === mine ? 'You' : rival} stayed hidden for ${state.scores[side]} seconds.`);
        put(p2, state.half ? '' : 'Now swap roles.');
        put(big, '');
      }

      const seeking = !hiding && phase === SEEK;
      const aimedAt = seeking && target >= 0 ? KINDS[state.list[target][0]].name : '';
      if (cross.style.display !== (seeking ? 'block' : 'none')) cross.style.display = seeking ? 'block' : 'none';
      toggle(cross, 'on', !!aimedAt);
      put(name, aimedAt);
      toggle(buttons.tag, 'wait', me.stun > 0 || me.cool > 0);
      toggle(buttons.decoy, 'wait', !me.decoy);
      put(buttons.lock, me.lock ? 'FREE' : 'LOCK');

      pointing -= dt;
      const on = seeking && pointing > 0;
      toggle(dir, 'on', on);
      if (on) {
        const turn = `rotate(${Math.round(((me.yaw - sector * ARROW) * 180) / Math.PI / 3) * 3}deg)`;
        if (turn !== turned) dir.style.transform = turned = turn;
      }
      said -= dt;
      if ((said <= 0 || phase === CARD) && msg.textContent) put(msg, '');
    },
  };
  return shell;
}

export const launch = (root, hooks) => duo3d(def, {
  version: VERSION,
  rules: RULES,
  view,
  controls: CONTROLS,
  css: CSS,
}).launch(root, hooks);
