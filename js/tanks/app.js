// HUD, sounds and styles of the tank duel, plugged into the shared 3D base.
import { tone, sfx } from '../engine.js';
import { duo3d, put } from '../duo3d.js';
import def from './index.js';
import { CONTROLS, HP, KILLS, LIMIT, MAPS, MINE_WAIT, PICKUPS, RAPID_RELOAD, RELOAD, RULES, VERSION, ZONES } from './sim.js';
import { createView } from './render.js';

const HUD = `<div class="tk-side tk-me"><b></b><div class="tk-hp" role="img"><i></i><span></span></div></div>
  <div class="tk-top"><div class="tk-score"><b class="tk-p1"></b><span class="tk-time"></span><b class="tk-p2"></b></div></div>
  <div class="tk-side tk-rival"><b></b><div class="tk-hp" role="img"><i></i><span></span></div></div>
  <div class="tk-arrow" aria-hidden="true"><i></i></div><div class="tk-msg" role="status"></div><div class="tk-hurt"></div>`;

const CSS = `
.tk-side { display: flex; gap: 6px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px 8px 4px 4px; top: 6px; }
.tk-me { left: 8px; }
.tk-rival { left: 8px; top: 50px; transform: scale(.82); transform-origin: 0 0; }
.tk-side b { width: 30px; height: 30px; display: grid; place-items: center; font-size: 17px; border: 2px solid #fff; border-radius: 50%; }
.tk-side.tk-p2 b { border-radius: 6px; }
.tk-side.tk-p1 b, .tk-score .tk-p1 { background: #3b9dff; }
.tk-side.tk-p2 b, .tk-score .tk-p2 { background: #ff4d5e; }
.tk-hp { position: relative; width: 104px; height: 20px; border-radius: 5px; overflow: hidden; background: #000a; }
.tk-hp i { position: absolute; inset: 0; background: #2fbf71; transform-origin: 0 0; }
.tk-hp.low i { background: repeating-linear-gradient(45deg, #ff8a1f 0 6px, #d8660a 6px 12px); }
.tk-hp span { position: relative; display: block; text-align: center; font-size: 13px; line-height: 20px; }
.tk-top { left: 0; right: 0; top: 6px; display: flex; justify-content: center; }
.tk-score { display: flex; gap: 8px; align-items: center; background: #0b0c1ab0; border-radius: 12px; padding: 4px; font-variant-numeric: tabular-nums; }
.tk-score b { min-width: 34px; height: 32px; display: grid; place-items: center; font-size: 20px; border: 2px solid #fff; border-radius: 50%; }
.tk-score .tk-p2 { border-radius: 6px; }
.tk-time { font-size: 17px; min-width: 44px; text-align: center; }
.tk-msg { left: 0; right: 0; top: 50px; text-align: center; font-size: 22px; font-weight: 900; color: #ffe36b; text-shadow: 0 2px 4px #000, 0 0 8px #000; }
.tk-msg.bad { color: #ff9a8f; }
.tk-arrow { left: 50%; top: 50%; width: 0; height: 0; }
.tk-arrow i { position: absolute; left: -13px; top: -118px; border: 13px solid transparent; border-top: 0; border-bottom: 22px solid #fff; filter: drop-shadow(0 1px 3px #000); }
.tk-hurt { inset: 0; opacity: 0; transition: opacity .4s; box-shadow: inset 0 0 60px 18px #ff2b2b; }
.tk-hurt.on { opacity: .8; transition: none; }
.d3 .d3-count { top: 24%; }
.d3 .d3-count.small { top: 34%; }
.d3-count[data-n="3"]::after, .d3-count[data-n="2"]::after, .d3-count[data-n="1"]::after {
  content: 'First to ${KILLS} kills. Drive left, drag right to aim.'; display: block; font-size: 16px; }
#play .d3 button.d3-fire { right: calc(18px + var(--r)); bottom: calc(30px + var(--b)); width: 104px; height: 104px; font-size: 20px; border-width: 3px;
  --load: 1turn; background: conic-gradient(#e2571fe0 var(--load), #1b1d3ae0 0); }
#play .d3 button.d3-mine { right: calc(142px + var(--r)); bottom: calc(18px + var(--b)); }
#play .d3 button.d3-mine.wait { opacity: .6; }
`;

function view({ THREE, hud, mine, calm, solo, aim }) {
  // The base makes the state: the view reads it from the first draw.
  let state = null;
  let scene = null;
  const holder = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera();
  const box = hud.parentElement;
  hud.innerHTML = HUD;
  const $ = (s) => hud.querySelector(s);
  const panel = (root, side) => {
    root.classList.add(side ? 'tk-p2' : 'tk-p1');
    put(root.querySelector('b'), side + 1);
    const bar = root.querySelector('.tk-hp');
    return { bar, fill: bar.querySelector('i'), label: bar.querySelector('span'), hp: -1 };
  };
  const mineBar = panel($('.tk-me'), mine);
  const rivalBar = panel($('.tk-rival'), 1 - mine);
  const scores = [$('.tk-score .tk-p1'), $('.tk-score .tk-p2')];
  const time = $('.tk-time');
  const msg = $('.tk-msg');
  const hurtBox = $('.tk-hurt');
  const arrow = $('.tk-arrow');
  const rival = solo ? 'Bot' : 'Rival';
  let said = 0;
  let hurtFor = 0;
  let load = -1;
  let mineText = '';
  let shots = 0;
  let turned = 999;
  arrow.hidden = true;
  let fire = null;
  let drop = null;

  const say = (text, seconds = 1.4, bad = false) => {
    put(msg, text);
    msg.classList.toggle('bad', bad);
    said = seconds;
  };

  function health(ui, k) {
    const hp = k.dead > 0 ? 0 : k.hp;
    if (hp === ui.hp) return;
    ui.hp = hp;
    ui.fill.style.transform = `scaleX(${hp / HP})`;
    ui.bar.classList.toggle('low', hp <= 34);
    ui.bar.setAttribute('aria-label', `${hp} armour`);
    put(ui.label, hp);
  }

  const events = (e) => {
    if (e.k === 'fire') {
      if (e.by !== mine) {
        const k = state.bodies[e.by];
        scene.fired(e.by, k.x, k.z, k.turret);
        tone(110, 0.22, 'sawtooth', 0.09, 0, -60);
      }
    } else if (e.k === 'boom') {
      scene.burst(e.x, 1.1, e.z, 0xffb347, 6, 3.5, 0.5, 0.3);
      if (e.by === mine) scene.endShot(e.n);
      tone(150, 0.08, 'square', 0.05, 0, -90);
    } else if (e.k === 'hit') {
      const where = ZONES[e.w];
      if (e.to === mine) {
        scene.bump(0.5 + e.d / 60);
        hurtFor = 0.25;
        say(e.w === 3 ? `Mine! -${e.d}` : e.w === 2 ? `Hit in the REAR -${e.d}` : `Hit on the ${where.toLowerCase()} -${e.d}`, 1.3, true);
        sfx('hit');
      } else {
        say(e.w === 3 ? `Your mine got them! ${e.d}` : e.w === 2 ? `REAR HIT! ${e.d}` : e.w === 0 ? `Front armour, only ${e.d}` : `Side hit ${e.d}`, 1.3);
        sfx(e.w === 2 ? 'good' : 'tap');
      }
      const k = state.bodies[e.to];
      scene.burst(k.x, 1.2, k.z, e.w === 0 ? 0xe8ecff : 0xffa21f, e.w === 2 ? 14 : 7, 5, 0.4, 0.4);
    } else if (e.k === 'kill') {
      scene.burst(e.x, 1, e.z, 0xff8a1f, 24, 7, 1.1, 0.7);
      scene.burst(e.x, 1, e.z, 0x39405a, 14, 5, 0.7, 1.1);
      scene.bump(0.8);
      sfx('boom');
      say(e.to === mine ? 'Wrecked! Back in a moment.' : `${rival} wrecked!`, 2, e.to === mine);
    } else if (e.k === 'spawn') {
      if (e.by === mine) {
        aim(e.yaw);
        scene.face(e.yaw);
      }
      scene.burst(e.x, 1, e.z, 0x9ff3ff, 10, 3, 0.5, 0.5);
    } else if (e.k === 'break') {
      scene.burst(e.x, 0.8, e.z, 0xc28d4b, 14, 5, 0.6, 0.7);
      tone(200, 0.15, 'sawtooth', 0.09, 0, -120);
    } else if (e.k === 'mine') {
      scene.burst(e.x, 0.4, e.z, 0xffb347, 20, 6, 0.9, 0.5);
      sfx('boom');
    } else if (e.k === 'drop') {
      if (e.by === mine) say('Mine down', 0.8);
      tone(e.by === mine ? 500 : 300, 0.08, 'square', 0.06);
    } else if (e.k === 'pick') {
      const repair = PICKUPS[e.t].kind === 'repair';
      if (e.by === mine) {
        say(repair ? 'Repaired!' : 'Rapid fire!', 1.2);
        sfx('good');
      } else say(`${rival} got the ${repair ? 'repair' : 'rapid fire'}`, 1.2, true);
    }
  };

  const shell = {
    scene: holder,
    camera: eye,
    event(e) { if (scene) events(e); },
    draw(now, poses, dt) {
      if (!scene) {
        state = now;
        scene = createView(THREE, { mine, calm, state });
        shell.scene = scene.scene;
        scene.camera.aspect = eye.aspect;
        scene.camera.updateProjectionMatrix();
        shell.camera = scene.camera;
        aim(state.bodies[mine].turret);
        say(`${MAPS[state.map].name}: you are ${mine ? 'RED ■ 2' : 'BLUE ● 1'}`, 3);
      }
      const me = state.bodies[mine];
      if (me.shots > shots) {
        shots = me.shots;
        scene.fired(mine, poses[mine].x, poses[mine].z, me.turret);
        scene.bump(0.25);
        tone(130, 0.25, 'sawtooth', 0.14, 0, -80);
      }
      scene.draw(poses, dt);
      health(mineBar, me);
      health(rivalBar, state.bodies[1 - mine]);
      for (let i = 0; i < 2; i++) put(scores[i], state.bodies[i].kills);
      const left = Math.max(0, Math.ceil(LIMIT - Math.max(0, state.tick) / 60));
      put(time, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);

      fire ||= box.querySelector('.d3-fire');
      drop ||= box.querySelector('.d3-mine');
      const full = me.rapid > 0 ? RAPID_RELOAD : RELOAD;
      const ready = Math.round(Math.max(0, 1 - me.reload / full) * 16);
      if (ready !== load) {
        load = ready;
        fire.style.setProperty('--load', `${ready / 16}turn`);
      }
      put(fire, me.rapid > 0 ? 'RAPID' : 'FIRE');
      const wait = Math.min(MINE_WAIT, Math.ceil(me.wait));
      const label = wait ? `${wait}` : 'MINE';
      if (label !== mineText) {
        mineText = label;
        drop.textContent = label;
        drop.classList.toggle('wait', wait > 0);
      }

      // Points to a rival that is out of the picture.
      const p = poses[mine];
      const q = poses[1 - mine];
      let angle = Math.atan2(p.x - q.x, p.z - q.z) - me.turret;
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      const off = state.bodies[1 - mine].dead <= 0 && Math.abs(angle) > 0.95;
      const deg = off ? Math.round((-angle * 180) / Math.PI / 4) * 4 : 999;
      if (deg !== turned) {
        turned = deg;
        arrow.hidden = !off;
        if (off) arrow.style.transform = `rotate(${deg}deg)`;
      }

      if (hurtFor > 0) hurtFor -= dt;
      hurtBox.classList.toggle('on', hurtFor > 0 && !calm);
      said -= dt;
      if (said <= 0 && msg.textContent) put(msg, '');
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
